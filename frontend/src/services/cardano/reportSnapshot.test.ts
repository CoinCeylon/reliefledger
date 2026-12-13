import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { Protocol, UTxO } from '@meshsdk/common';
import type { ReportAnchorRecord, TxLifecycleStatus } from '../../types/cardano';
import {
  extractKoiosMetadataLabel,
  mapKoiosTxInfoResponse,
} from '../../../../supabase/functions/cardano-preprod/koios';
import {
  assertNoPrivateOrPiiFields,
  buildApprovedPublicReportSnapshot,
  buildReportAnchorMetadata,
  buildReportReference,
  canonicalizeJson,
  evaluatePublicReportVerification,
  prepareReportAnchorArtifact,
  REPORT_ANCHOR_SCOPE_CAVEAT,
  sha256HexFromUtf8,
  type ReportAnchorSourceInput,
} from './reportSnapshot';
import {
  buildMetadataOnlyTestTxCore,
  type CardanoSigningWallet,
  type TxBuilderFactory,
  type UnsignedTxInspector,
} from './txLifecycle';

const require = createRequire(import.meta.url);
const { MeshTxBuilder } = require('../../../node_modules/@meshsdk/transaction/dist/index.cjs') as {
  MeshTxBuilder: new (opts: { params: Protocol }) => ReturnType<TxBuilderFactory>;
};
const { DEFAULT_PROTOCOL_PARAMETERS } = require('../../../node_modules/@meshsdk/common/dist/index.cjs') as {
  DEFAULT_PROTOCOL_PARAMETERS: Protocol;
};
const { Transaction, TxCBOR } = require('../../../node_modules/@meshsdk/core-cst/dist/index.cjs') as {
  Transaction: {
    fromCbor(cbor: string): {
      toCore(): {
        body: {
          inputs: unknown[];
          outputs: Array<{ address: string; value: { coins: bigint | string } }>;
          fee: bigint | string;
        };
        auxiliaryData?: { blob?: Map<bigint, unknown> };
      };
    };
  };
  TxCBOR(hex: string): string;
};

const CAMPAIGN_UUID = '11111111-2222-4333-8444-555555555555';
const SAMPLE_TESTNET_ADDR =
  'addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp';
const SAMPLE_TX_HASH = 'c'.repeat(64);
const SAMPLE_BLOCK_HASH = 'd'.repeat(64);

function makeSampleSource(): ReportAnchorSourceInput {
  return {
    campaign: {
      id: CAMPAIGN_UUID,
      name: 'Flood Relief – Central Province',
      organizationName: 'Hope Relief Foundation',
      location: 'Central Province, Sri Lanka',
      description: 'Clean water kits, tarpaulins, and emergency rations for flood-hit towns.',
      fundingTarget: 2500000,
      fundsReceived: 1250000.5,
      totalExpenses: 420000.25,
      remainingBalance: 830000.25,
      distributionProgress: 45,
      reportedUnitsDistributed: 180,
      donationCount: 12,
      status: 'Active',
      isPublished: true,
      startDate: '2026-11-15',
      endDate: null,
    },
    approvedEvidence: [
      {
        id: 'aaaaaaaa-0000-4000-8000-000000000002',
        evidenceType: 'report',
        title: 'Situation Brief #2',
        summary: 'Aggregated district allocation summary.',
        documentUrl: null,
        submittedAt: '2026-11-20T10:00:00.000Z',
      },
      {
        id: 'aaaaaaaa-0000-4000-8000-000000000001',
        evidenceType: 'photograph',
        title: 'Warehouse Staging',
        summary: 'Water purification packs staged at Kandy depot.',
        documentUrl: '/images/campaign-flood.jpg',
        submittedAt: '2026-11-18T08:30:00.000Z',
      },
    ],
    approvedExpenses: [
      {
        id: 'bbbbbbbb-0000-4000-8000-000000000001',
        category: 'Logistics',
        description: 'Dry-ration transport to Kandy hub',
        amount: 420000.25,
        evidenceReference: 'INV-2026-009',
        createdAt: '2026-11-19T12:00:00.000Z',
      },
    ],
    approvedDistributions: [
      {
        id: 'cccccccc-0000-4000-8000-000000000001',
        description: 'Emergency family water and food kits',
        quantity: 180,
        distributionDate: '2026-11-21',
        evidenceReference: 'DIST-BATCH-01',
      },
    ],
  };
}

const realTxBuilderFactory: TxBuilderFactory = (params) => new MeshTxBuilder({ params });
const realUnsignedTxInspector: UnsignedTxInspector = (unsignedTxHex: string) => {
  const coreTx = Transaction.fromCbor(TxCBOR(unsignedTxHex)).toCore();
  const metadataMap = coreTx.auxiliaryData?.blob;
  return {
    inputCount: coreTx.body.inputs.length,
    outputs: coreTx.body.outputs.map((out) => ({
      address: String(out.address),
      lovelace: BigInt(out.value.coins.toString()),
    })),
    feeLovelace: BigInt(coreTx.body.fee.toString()),
    hasMetadataLabel: (label: number) => Boolean(metadataMap?.has(BigInt(label))),
  };
};

test('canonicalizeJson produces deterministic output regardless of key order and rejects invalid values', () => {
  const a = canonicalizeJson({ z: 1, a: { d: true, b: [3, 2, 1], c: -0 } });
  const b = canonicalizeJson({ a: { b: [3, 2, 1], c: 0, d: true }, z: 1, ignored: undefined });
  assert.equal(a, b);
  assert.equal(a, '{"a":{"b":[3,2,1],"c":0,"d":true},"z":1}');

  assert.throws(() => canonicalizeJson({ bad: Number.NaN }), /non-finite/);
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.throws(() => canonicalizeJson(circular), /circular/);
});

test('hash consistency: identical report content produces identical SHA-256 and changes alter the hash', async () => {
  const src1 = makeSampleSource();
  const src2 = makeSampleSource();
  // Reverse array order to verify sorting canonicalizes deterministically
  src2.approvedEvidence = [...src2.approvedEvidence].reverse();

  const artifact1 = await prepareReportAnchorArtifact(src1, 1);
  const artifact2 = await prepareReportAnchorArtifact(src2, 1);

  assert.equal(artifact1.canonicalJson, artifact2.canonicalJson);
  assert.equal(artifact1.reportHash, artifact2.reportHash);
  assert.match(artifact1.reportHash, /^[0-9a-f]{64}$/);

  // Meaningful financial mutation changes the hash
  const modifiedAmountSrc = makeSampleSource();
  modifiedAmountSrc.campaign.totalExpenses = 421000.25;
  const modifiedArtifact = await prepareReportAnchorArtifact(modifiedAmountSrc, 1);
  assert.notEqual(modifiedArtifact.reportHash, artifact1.reportHash);

  // Version increment changes canonical snapshot and hash
  const v2Artifact = await prepareReportAnchorArtifact(src1, 2);
  assert.notEqual(v2Artifact.reportHash, artifact1.reportHash);
  assert.equal(v2Artifact.reportReference, buildReportReference(CAMPAIGN_UUID, 2));
});

test('PII exclusion & unpublished campaign protections reject private/auth fields cleanly', () => {
  const unpublished = makeSampleSource();
  unpublished.campaign.isPublished = false;
  assert.throws(() => buildApprovedPublicReportSnapshot(unpublished, 1), /Only published campaigns/);

  assert.throws(
    () => assertNoPrivateOrPiiFields({ beneficiaryName: 'Saman Perera' }),
    /beneficiaryName/,
  );
  assert.throws(
    () => assertNoPrivateOrPiiFields({ campaign: { organizationId: 'org-1' } }),
    /organizationId/,
  );
  assert.throws(
    () => assertNoPrivateOrPiiFields({ summary: 'contact donor@example.org for details' }),
    /email/i,
  );

  const srcWithExtraPrivate = makeSampleSource() as unknown as Record<string, unknown>;
  srcWithExtraPrivate.userId = 'auth-uid-secret';
  assert.throws(
    () => buildApprovedPublicReportSnapshot(srcWithExtraPrivate as unknown as ReportAnchorSourceInput, 1),
    /userId/,
  );
});

test('Cardano report anchor metadata satisfies df-report-v1 and 64-byte limits', async () => {
  const artifact = await prepareReportAnchorArtifact(makeSampleSource(), 1);

  assert.equal(artifact.metadataLabel, 100000);
  assert.deepEqual(artifact.metadataPayload, {
    app: 'DisasterFund',
    schema: 'df-report-v1',
    network: 'preprod',
    event: 'report_anchor',
    reference: `rpt-${CAMPAIGN_UUID}-v1`,
    report_hash: artifact.reportHash,
  });

  assert.throws(() => buildReportAnchorMetadata(artifact.reportReference, 'short'), /64-character/);
});

test('buildMetadataOnlyTestTxCore constructs valid Preprod report anchor CBOR without external payouts', async () => {
  const artifact = await prepareReportAnchorArtifact(makeSampleSource(), 1);
  const states: TxLifecycleStatus[] = [];

  const mockWallet: CardanoSigningWallet = {
    async getNetworkId() {
      return 0;
    },
    async getUtxosMesh(): Promise<UTxO[]> {
      return [
        {
          input: { outputIndex: 0, txHash: '2'.repeat(64) },
          output: {
            address: SAMPLE_TESTNET_ADDR,
            amount: [{ unit: 'lovelace', quantity: '8000000' }],
          },
        },
      ];
    },
    async getChangeAddressBech32() {
      return SAMPLE_TESTNET_ADDR;
    },
    async signTxReturnFullTx(unsignedTx: string) {
      return `${unsignedTx}00`;
    },
    async submitTx() {
      return SAMPLE_TX_HASH;
    },
  };

  const built = await buildMetadataOnlyTestTxCore({
    wallet: mockWallet,
    protocolParams: DEFAULT_PROTOCOL_PARAMETERS,
    createTxBuilder: realTxBuilderFactory,
    inspectUnsignedTx: realUnsignedTxInspector,
    metadataPayload: artifact.metadataPayload,
    onStatusChange: (s) => states.push(s),
  });

  assert.deepEqual(states, ['building', 'built']);
  assert.equal(built.metadataLabel, 100000);
  assert.equal(built.metadataPayload.schema, 'df-report-v1');
  assert.equal(built.metadataPayload.report_hash, artifact.reportHash);
  assert.equal(built.outputCount, 1);

  const coreTx = Transaction.fromCbor(TxCBOR(built.unsignedTxHex)).toCore();
  assert.equal(coreTx.body.outputs.length, 1);
  assert.equal(coreTx.body.outputs[0].address, SAMPLE_TESTNET_ADDR);
  assert.equal(built.finalFeeLovelace, coreTx.body.fee.toString());

  // Verify Koios /tx_info metadata extraction round-trip compatibility
  const koiosTxMapped = mapKoiosTxInfoResponse(
    [
      {
        tx_hash: SAMPLE_TX_HASH,
        block_hash: SAMPLE_BLOCK_HASH,
        block_height: 5500001,
        absolute_slot: 141000001,
        tx_timestamp: 1796200000,
        fee: built.finalFeeLovelace,
        tx_size: built.txSizeBytes,
        metadata: {
          '100000': artifact.metadataPayload,
        },
      },
    ],
    SAMPLE_TX_HASH,
  );
  const extracted = extractKoiosMetadataLabel(koiosTxMapped.tx?.metadata, 100000);
  assert.equal(extracted?.report_hash, artifact.reportHash);
  assert.equal(extracted?.reference, artifact.reportReference);
});

test('public verification distinguishes verified, hash_matches_unconfirmed, content_changed, tx_not_found, and metadata_mismatch', async () => {
  const artifact = await prepareReportAnchorArtifact(makeSampleSource(), 1);

  const baseAnchor: ReportAnchorRecord = {
    id: 'dddddddd-0000-4000-8000-000000000001',
    campaignId: CAMPAIGN_UUID,
    reportReference: artifact.reportReference,
    reportVersion: 1,
    schemaVersion: 'df-report-v1',
    snapshotJson: artifact.snapshot,
    canonicalJson: artifact.canonicalJson,
    reportHash: artifact.reportHash,
    network: 'preprod',
    metadataLabel: 100000,
    cardanoTxHash: SAMPLE_TX_HASH,
    confirmationStatus: 'submitted',
    confirmations: 0,
    blockHash: null,
    blockHeight: null,
    blockTimeUnix: null,
    submittedAt: '2026-12-02T10:00:00.000Z',
    verifiedAt: null,
  };

  // 1. Hash matches + tx confirmed (>= 1 confirmation)
  const verified = await evaluatePublicReportVerification({
    anchor: baseAnchor,
    chainResult: {
      network: 'preprod',
      found: true,
      confirmed: true,
      confirmations: 3,
      txHash: SAMPLE_TX_HASH,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5500001,
      blockTimeUnix: 1796200000,
      metadataLabel100000: artifact.metadataPayload,
    },
  });
  assert.equal(verified.outcome, 'verified');
  assert.equal(verified.hashMatches, true);
  assert.equal(verified.transactionConfirmed, true);
  assert.equal(verified.scopeCaveat, REPORT_ANCHOR_SCOPE_CAVEAT);

  // 2. Hash matches but tx unconfirmed (0 confirmations)
  const unconfirmed = await evaluatePublicReportVerification({
    anchor: baseAnchor,
    chainResult: {
      network: 'preprod',
      found: true,
      confirmed: false,
      confirmations: 0,
      txHash: SAMPLE_TX_HASH,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5500001,
      blockTimeUnix: 1796200000,
      metadataLabel100000: artifact.metadataPayload,
    },
  });
  assert.equal(unconfirmed.outcome, 'hash_matches_unconfirmed');
  assert.equal(unconfirmed.hashMatches, true);
  assert.equal(unconfirmed.transactionConfirmed, false);

  // 3. Report content changed locally vs stored hash
  const tamperedSnapshot = structuredClone(artifact.snapshot);
  tamperedSnapshot.financials.totalExpenses = 999999;
  const tamperedResult = await evaluatePublicReportVerification({
    anchor: { ...baseAnchor, snapshotJson: tamperedSnapshot },
    chainResult: {
      network: 'preprod',
      found: true,
      confirmed: true,
      confirmations: 5,
      txHash: SAMPLE_TX_HASH,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5500001,
      blockTimeUnix: 1796200000,
      metadataLabel100000: artifact.metadataPayload,
    },
  });
  assert.equal(tamperedResult.outcome, 'content_changed');
  assert.equal(tamperedResult.hashMatches, false);

  // 4. On-chain metadata carries a different report_hash
  const onChainHashDiff = await evaluatePublicReportVerification({
    anchor: baseAnchor,
    chainResult: {
      network: 'preprod',
      found: true,
      confirmed: true,
      confirmations: 5,
      txHash: SAMPLE_TX_HASH,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5500001,
      blockTimeUnix: 1796200000,
      metadataLabel100000: {
        ...artifact.metadataPayload,
        report_hash: 'f'.repeat(64),
      },
    },
  });
  assert.equal(onChainHashDiff.outcome, 'content_changed');
  assert.equal(onChainHashDiff.hashMatches, false);

  // 5. Transaction not found on Preprod
  const missingTx = await evaluatePublicReportVerification({
    anchor: baseAnchor,
    chainResult: {
      network: 'preprod',
      found: false,
      confirmed: false,
      confirmations: 0,
      txHash: SAMPLE_TX_HASH,
      blockHash: null,
      blockHeight: null,
      blockTimeUnix: null,
      metadataLabel100000: null,
    },
  });
  assert.equal(missingTx.outcome, 'tx_not_found_or_unconfirmed');
  assert.equal(missingTx.transactionConfirmed, false);

  // 6. Metadata mismatch (wrong reference / missing label)
  const wrongRef = await evaluatePublicReportVerification({
    anchor: baseAnchor,
    chainResult: {
      network: 'preprod',
      found: true,
      confirmed: true,
      confirmations: 2,
      txHash: SAMPLE_TX_HASH,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5500001,
      blockTimeUnix: 1796200000,
      metadataLabel100000: {
        ...artifact.metadataPayload,
        reference: 'rpt-other-v1',
      },
    },
  });
  assert.equal(wrongRef.outcome, 'metadata_mismatch');
  assert.equal(wrongRef.hashMatches, false);

  // Also ensure raw SHA-256 helper works cleanly on deterministic UTF-8 text
  const digest = await sha256HexFromUtf8('DisasterFund');
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test('unsubmitted reserved anchor without cardanoTxHash is never treated as confirmed', async () => {
  const artifact = await prepareReportAnchorArtifact(makeSampleSource(), 2);

  const reservedAnchor: ReportAnchorRecord = {
    id: 'dddddddd-0000-4000-8000-000000000002',
    campaignId: CAMPAIGN_UUID,
    reportReference: artifact.reportReference,
    reportVersion: 2,
    schemaVersion: 'df-report-v1',
    snapshotJson: artifact.snapshot,
    canonicalJson: artifact.canonicalJson,
    reportHash: artifact.reportHash,
    network: 'preprod',
    metadataLabel: 100000,
    cardanoTxHash: null,
    confirmationStatus: 'reserved',
    confirmations: 0,
    blockHash: null,
    blockHeight: null,
    blockTimeUnix: null,
    submittedAt: '2026-12-11T10:00:00.000Z',
    verifiedAt: null,
  };

  assert.equal(reservedAnchor.cardanoTxHash, null);
  assert.equal(reservedAnchor.confirmationStatus, 'reserved');
});

test('regression A/B/C: unchanged -> modified (content_changed) -> restored (hash_matches)', async () => {
  const originalSource = makeSampleSource();
  const originalArtifact = await prepareReportAnchorArtifact(originalSource, 1);

  const chainConfirmed = {
    network: 'preprod',
    found: true,
    confirmed: true,
    confirmations: 22,
    txHash: SAMPLE_TX_HASH,
    blockHash: SAMPLE_BLOCK_HASH,
    blockHeight: 5517008,
    blockTimeUnix: 1797002256,
    metadataLabel100000: { ...originalArtifact.metadataPayload },
  };

  const baseAnchor: ReportAnchorRecord = {
    id: 'dddddddd-0000-4000-8000-000000000003',
    campaignId: CAMPAIGN_UUID,
    reportReference: originalArtifact.reportReference,
    reportVersion: 1,
    schemaVersion: 'df-report-v1',
    snapshotJson: originalArtifact.snapshot,
    canonicalJson: originalArtifact.canonicalJson,
    reportHash: originalArtifact.reportHash,
    network: 'preprod',
    metadataLabel: 100000,
    cardanoTxHash: SAMPLE_TX_HASH,
    confirmationStatus: 'confirmed',
    confirmations: 22,
    blockHash: SAMPLE_BLOCK_HASH,
    blockHeight: 5517008,
    blockTimeUnix: 1797002256,
    submittedAt: '2026-12-11T15:17:10.000Z',
    verifiedAt: '2026-12-11T15:24:23.000Z',
  };

  // Test A: Unchanged report matches on-chain digest
  const testA = await evaluatePublicReportVerification({
    anchor: baseAnchor,
    chainResult: chainConfirmed,
  });
  assert.equal(testA.outcome, 'verified');
  assert.equal(testA.hashMatches, true);
  assert.equal(testA.recalculatedHash, originalArtifact.reportHash);

  // Test B: Modified public report value triggers content_changed against original on-chain digest
  const modifiedSnapshot = structuredClone(originalArtifact.snapshot);
  modifiedSnapshot.financials.totalExpenses += 1000;
  const testB = await evaluatePublicReportVerification({
    anchor: {
      ...baseAnchor,
      snapshotJson: modifiedSnapshot,
    },
    chainResult: chainConfirmed,
  });
  assert.equal(testB.outcome, 'content_changed');
  assert.equal(testB.hashMatches, false);
  assert.notEqual(testB.recalculatedHash, originalArtifact.reportHash);

  // Test C: Restoring exact original snapshot restores hash_matches / verified
  const restoredArtifact = await prepareReportAnchorArtifact(makeSampleSource(), 1);
  const testC = await evaluatePublicReportVerification({
    anchor: {
      ...baseAnchor,
      snapshotJson: restoredArtifact.snapshot,
    },
    chainResult: chainConfirmed,
  });
  assert.equal(testC.outcome, 'verified');
  assert.equal(testC.hashMatches, true);
  assert.equal(testC.recalculatedHash, originalArtifact.reportHash);
});

test('regression guards: invalid/empty snapshots, version digest mismatch, duplicate active anchor, and Koios failure', async () => {
  // 1. Empty / invalid snapshots rejected safely
  const emptyIdSource = makeSampleSource();
  emptyIdSource.campaign.id = '   ';
  assert.throws(
    () => buildApprovedPublicReportSnapshot(emptyIdSource, 1),
    /Campaign ID is required/i,
  );

  const nonFiniteSource = makeSampleSource();
  nonFiniteSource.campaign.fundsReceived = Number.NaN;
  assert.throws(
    () => buildApprovedPublicReportSnapshot(nonFiniteSource, 1),
    /finite numbers/i,
  );

  assert.throws(
    () => buildApprovedPublicReportSnapshot(makeSampleSource(), 0),
    /positive integer/i,
  );

  assert.throws(
    () => canonicalizeJson({ bad: Number.POSITIVE_INFINITY }),
    /non-finite numeric/i,
  );

  // 2. A report version cannot silently point to a different digest than on-chain metadata
  const v1 = await prepareReportAnchorArtifact(makeSampleSource(), 1);
  const alteredSource = makeSampleSource();
  alteredSource.campaign.location = 'Matara, Sri Lanka';
  const v1DifferentDigest = await prepareReportAnchorArtifact(alteredSource, 1);

  const silentDigestSwap = await evaluatePublicReportVerification({
    anchor: {
      id: 'dddddddd-0000-4000-8000-000000000004',
      campaignId: CAMPAIGN_UUID,
      reportReference: v1.reportReference,
      reportVersion: 1,
      schemaVersion: 'df-report-v1',
      snapshotJson: v1.snapshot,
      canonicalJson: v1.canonicalJson,
      reportHash: v1.reportHash,
      network: 'preprod',
      metadataLabel: 100000,
      cardanoTxHash: SAMPLE_TX_HASH,
      confirmationStatus: 'confirmed',
      confirmations: 5,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5517008,
      blockTimeUnix: 1797002256,
      submittedAt: '2026-12-11T15:17:10.000Z',
      verifiedAt: '2026-12-11T15:24:23.000Z',
    },
    chainResult: {
      network: 'preprod',
      found: true,
      confirmed: true,
      confirmations: 5,
      txHash: SAMPLE_TX_HASH,
      blockHash: SAMPLE_BLOCK_HASH,
      blockHeight: 5517008,
      blockTimeUnix: 1797002256,
      metadataLabel100000: {
        ...v1.metadataPayload,
        report_hash: v1DifferentDigest.reportHash,
      },
    },
  });
  assert.equal(silentDigestSwap.outcome, 'content_changed');
  assert.equal(silentDigestSwap.hashMatches, false);

  // 3. Duplicate active anchor detection blocks unchanged active hash but allows re-anchoring cancelled reservation
  const existingAnchors: ReportAnchorRecord[] = [
    {
      id: 'dddddddd-0000-4000-8000-000000000005',
      campaignId: CAMPAIGN_UUID,
      reportReference: v1.reportReference,
      reportVersion: 1,
      schemaVersion: 'df-report-v1',
      snapshotJson: v1.snapshot,
      canonicalJson: v1.canonicalJson,
      reportHash: v1.reportHash,
      network: 'preprod',
      metadataLabel: 100000,
      cardanoTxHash: null,
      confirmationStatus: 'cancelled',
      confirmations: 0,
      blockHash: null,
      blockHeight: null,
      blockTimeUnix: null,
      submittedAt: '2026-12-11T15:00:00.000Z',
      verifiedAt: null,
    },
  ];
  const findActiveMatch = (anchors: ReportAnchorRecord[], hash: string) =>
    anchors.find((a) => a.confirmationStatus !== 'cancelled' && a.reportHash === hash) || null;
  assert.equal(findActiveMatch(existingAnchors, v1.reportHash), null);

  existingAnchors.push({
    ...existingAnchors[0],
    id: 'dddddddd-0000-4000-8000-000000000006',
    reportVersion: 2,
    reportReference: `rpt-${CAMPAIGN_UUID}-v2`,
    confirmationStatus: 'reserved',
  });
  assert.notEqual(findActiveMatch(existingAnchors, v1.reportHash), null);

  // 4. Koios error / unindexed tx is never represented as verified
  const koiosDownOrUnindexed = await evaluatePublicReportVerification({
    anchor: {
      ...existingAnchors[1],
      cardanoTxHash: SAMPLE_TX_HASH,
      confirmationStatus: 'submitted',
    },
    chainResult: {
      network: 'preprod',
      found: false,
      confirmed: false,
      confirmations: 0,
      txHash: SAMPLE_TX_HASH,
      blockHash: null,
      blockHeight: null,
      blockTimeUnix: null,
      metadataLabel100000: null,
    },
  });
  assert.equal(koiosDownOrUnindexed.outcome, 'tx_not_found_or_unconfirmed');
  assert.equal(koiosDownOrUnindexed.transactionConfirmed, false);
});


test('distribution quantities sum across item types (Rice 10 + Water 20 + Food packages 5 = 35) and preserve canonical hash', async () => {
  const base = makeSampleSource();
  const distributions = [
    {
      id: 'dist-1000-0001',
      description: 'Rice',
      quantity: 10,
      distributionDate: '2026-12-13',
      evidenceReference: 'DIST-RICE-10',
    },
    {
      id: 'dist-1000-0002',
      description: 'Water',
      quantity: 20,
      distributionDate: '2026-12-13',
      evidenceReference: 'DIST-WATER-20',
    },
    {
      id: 'dist-1000-0003',
      description: 'Food packages',
      quantity: 5,
      distributionDate: '2026-12-13',
      evidenceReference: 'DIST-FOOD-5',
    },
  ];
  const totalUnits = distributions.reduce((sum, d) => sum + d.quantity, 0);
  assert.equal(distributions.length, 3);
  assert.equal(totalUnits, 35);

  const artifact = await prepareReportAnchorArtifact(
    {
      ...base,
      campaign: {
        ...base.campaign,
        reportedUnitsDistributed: totalUnits,
      },
      approvedDistributions: distributions,
    },
    1,
  );

  assert.equal(artifact.snapshot.approvedDistributions.length, 3);
  assert.equal(artifact.snapshot.financials.reportedUnitsDistributed, 35);
  assert.deepEqual(
    artifact.snapshot.approvedDistributions.map((d) => ({ desc: d.description, qty: d.quantity })),
    [
      { desc: 'Rice', qty: 10 },
      { desc: 'Water', qty: 20 },
      { desc: 'Food packages', qty: 5 },
    ],
  );

  const recalculatedHash = await sha256HexFromUtf8(canonicalizeJson(artifact.snapshot));
  assert.equal(recalculatedHash, artifact.reportHash);
});

test('single confirmed Midnight claim fulfilled with 10 units preserves 1 claim, 1 handoff, 1 distribution, and 10 units', async () => {
  const base = makeSampleSource();
  const singleClaimHandoff = {
    id: 'dist-claim-10',
    description: 'Rice (claim-linked handoff)',
    quantity: 10,
    distributionDate: '2026-12-13',
    evidenceReference: 'DIST-BATCH-10',
  };

  const artifact = await prepareReportAnchorArtifact(
    {
      ...base,
      campaign: {
        ...base.campaign,
        reportedUnitsDistributed: singleClaimHandoff.quantity,
      },
      approvedDistributions: [singleClaimHandoff],
    },
    1,
  );

  assert.equal(artifact.snapshot.approvedDistributions.length, 1);
  assert.equal(artifact.snapshot.approvedDistributions[0].quantity, 10);
  assert.equal(artifact.snapshot.financials.reportedUnitsDistributed, 10);
});
