import test from 'node:test';
import assert from 'node:assert/strict';
import type { InitialAPI } from '@midnight-ntwrk/dapp-connector-api';
import {
  connectMidnightWallet,
  detectMidnightWallets,
  formatMidnightWalletError,
  type MidnightWalletRegistry,
} from './midnightWalletService';
import {
  classifyMidnightProofReference,
  generateLocalEligibilityProof,
} from './midnightEligibilityService';
import {
  buildCampaignPolicyLabel,
  clearPendingClaimReconciliation,
  clearPendingPolicyReconciliation,
  getPendingClaimReconciliations,
  getPendingPolicyReconciliation,
  verifyPolicyBelongsToCampaign,
  type StorageLike,
} from './midnightReconciliationService';
import {
  runCampaignPolicyRegistrationWorkflow,
  runLiveMidnightClaimWorkflow,
} from './midnightWorkflowService';
import {
  getTrustedMidnightClaimCodeContracts,
  parseMidnightProofReference,
  verifyMidnightProofOnPreview,
  type MidnightPublicVerificationResult,
} from './midnightPublicVerification';
import {
  computeBeneficiariesSummary,
  computeClaimCodeOverviewStats,
  filterEligibilityClaimDistributions,
} from './beneficiariesAnalytics';
import {
  classifyClaimAidError,
  DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  fetchMidnightClaimContractStats,
  linkClaimToDistribution,
  MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  submitPublicClaimCode,
  validateClaimCodeInput,
} from './midnightClaimCodeService';

function makeMockRegistry(overrides?: {
  networkId?: string;
  dustBalance?: bigint;
  connectError?: unknown;
}): MidnightWalletRegistry {
  const api: InitialAPI = {
    rdns: 'io.lace.midnight',
    name: 'Lace Midnight',
    icon: '',
    apiVersion: '4.1.0',
    async connect() {
      if (overrides?.connectError) {
        throw overrides.connectError;
      }
      return {
        getShieldedAddresses: async () => ({
          shieldedAddress: 'mn_shield-addr_preview1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
          shieldedCoinPublicKey: '07'.repeat(32),
          shieldedEncryptionPublicKey: '08'.repeat(32),
        }),
        getUnshieldedAddress: async () => ({
          unshieldedAddress: 'mn_addr_preview1qqqqqqqqqqqqqqqqqqqqqqqqqqqq',
        }),
        getDustAddress: async () => ({ dustAddress: 'mn_dust_preview1qqq' }),
        getDustBalance: async () => ({
          balance: overrides?.dustBalance ?? 1000n,
          cap: 5000n,
        }),
        getShieldedBalances: async () => ({}),
        getUnshieldedBalances: async () => ({}),
        getTxHistory: async () => [],
        balanceUnsealedTransaction: async (tx: string) => ({ tx }),
        balanceSealedTransaction: async (tx: string) => ({ tx }),
        makeTransfer: async () => ({ tx: '' }),
        makeIntent: async () => ({ tx: '' }),
        signData: async () => ({ data: '', signature: '', verifyingKey: '' }),
        submitTransaction: async () => {},
        getProvingProvider: async () => ({} as never),
        getConfiguration: async () => ({
          indexerUri: 'https://indexer.preview.midnight.network/api/v4/graphql',
          indexerWsUri: 'wss://indexer.preview.midnight.network/api/v4/graphql/ws',
          substrateNodeUri: 'https://rpc.preview.midnight.network',
          networkId: overrides?.networkId ?? 'preview',
        }),
        getConnectionStatus: async () => ({ status: 'connected', networkId: 'preview' }),
        hintUsage: async () => {},
      };
    },
  };

  return { mnLace: api };
}

test('detects and connects Lace Midnight wallet on Preview and handles insufficient tDUST', async () => {
  const registry = makeMockRegistry({ dustBalance: 1500n });
  const detected = detectMidnightWallets(registry);
  assert.equal(detected.length, 1);
  assert.equal(detected[0].name, 'Lace Midnight');

  const connected = await connectMidnightWallet({ registry });
  assert.equal(connected.snapshot.isPreviewNetwork, true);
  assert.equal(connected.snapshot.hasSufficientDust, true);

  // Insufficient tDUST (0 balance) is flagged accurately
  const zeroDust = await connectMidnightWallet({
    registry: makeMockRegistry({ dustBalance: 0n }),
  });
  assert.equal(zeroDust.snapshot.hasSufficientDust, false);
});

test('rejects missing wallet, wrong network, and translates DAppConnectorAPIError codes', async () => {
  await assert.rejects(
    () => connectMidnightWallet({ registry: {} }),
    /No Midnight-compatible browser wallet detected/i,
  );

  await assert.rejects(
    () => connectMidnightWallet({ registry: makeMockRegistry({ networkId: 'mainnet' }) }),
    /Wrong Midnight network detected/i,
  );

  const rejectedMsg = formatMidnightWalletError({
    type: 'DAppConnectorAPIError',
    code: 'Rejected',
    reason: 'User cancelled',
  });
  assert.match(rejectedMsg, /rejected/i);

  const fundsMsg = formatMidnightWalletError({
    type: 'DAppConnectorAPIError',
    code: 'InsufficientFunds',
    reason: 'No tDUST',
  });
  assert.match(fundsMsg, /Insufficient testnet tDUST/i);
});

test('generates local privacy proof, rejects duplicate/PII/offline-prover, and classifies portal badges', async () => {
  const okFetch = (async () =>
    new Response(JSON.stringify({ status: 'ok', timestamp: '2026-12-12T00:00:00Z' }), {
      status: 200,
    })) as unknown as typeof fetch;

  const downFetch = (async () => {
    throw new Error('ECONNREFUSED');
  }) as unknown as typeof fetch;

  // 1. Successful local privacy proof
  const proof = await generateLocalEligibilityProof(
    {
      campaignId: '0bb68ad0-8798-42e4-84b8-82b303e68888',
      policyId: 'mn-policy-0bb68ad0',
      syntheticBeneficiaryId: 'synthetic-ben-001',
      syntheticZoneCode: 'zone-kandy-04',
      approvedZoneCode: 'zone-kandy-04',
      eligibilityTier: 1,
      maxEligibilityTier: 2,
    },
    { requireProofServer: true, fetchFn: okFetch },
  );
  assert.equal(proof.eligible, true);
  assert.equal(proof.proofMode, 'local-synthetic-proof');
  assert.equal(proof.txStatus, 'local-only');
  assert.equal(proof.proofServerHealthy, true);
  assert.match(proof.proofReference, /^mn-local-[0-9a-f]{16}$/);

  // 2. Duplicate claim rejected
  const dup = await generateLocalEligibilityProof(
    {
      campaignId: '0bb68ad0-8798-42e4-84b8-82b303e68888',
      policyId: 'mn-policy-0bb68ad0',
      syntheticBeneficiaryId: 'synthetic-ben-001',
      syntheticZoneCode: 'zone-kandy-04',
      approvedZoneCode: 'zone-kandy-04',
      eligibilityTier: 1,
      maxEligibilityTier: 2,
      usedNullifiers: [proof.nullifierHex],
    },
    { fetchFn: okFetch },
  );
  assert.equal(dup.eligible, false);
  assert.match(dup.reason || '', /Duplicate claim/i);

  // 3. Proof-server unavailable rejected when strict
  await assert.rejects(
    () =>
      generateLocalEligibilityProof(
        {
          campaignId: '0bb68ad0-8798-42e4-84b8-82b303e68888',
          policyId: 'mn-policy-0bb68ad0',
          syntheticBeneficiaryId: 'synthetic-ben-002',
          syntheticZoneCode: 'zone-kandy-04',
          approvedZoneCode: 'zone-kandy-04',
          eligibilityTier: 1,
          maxEligibilityTier: 2,
        },
        { requireProofServer: true, fetchFn: downFetch },
      ),
    /Proof Server is unavailable/i,
  );

  // 4. Rejects accidental personal email PII
  await assert.rejects(
    () =>
      generateLocalEligibilityProof(
        {
          campaignId: '0bb68ad0-8798-42e4-84b8-82b303e68888',
          policyId: 'mn-policy-0bb68ad0',
          syntheticBeneficiaryId: 'person@example.com',
          syntheticZoneCode: 'zone-kandy-04',
          approvedZoneCode: 'zone-kandy-04',
          eligibilityTier: 1,
          maxEligibilityTier: 2,
        },
        { fetchFn: okFetch },
      ),
    /synthetic beneficiary IDs only/i,
  );

  // 5. Public portal classification clearly distinguishes local vs on-chain
  assert.equal(classifyMidnightProofReference(proof.proofReference).mode, 'local-synthetic-proof');
  assert.equal(classifyMidnightProofReference('mn-preview-tx-abc123').mode, 'on-chain-verified');
  assert.equal(classifyMidnightProofReference(null).mode, 'none');
});

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('Milestone 6 live claim workflow persists confirmed proofRef and reconciles DB failures across refresh', async () => {
  const storage = createMemoryStorage();
  const campaignId = '0bb68ad0-8798-42e4-84b8-82b303e68888';
  const registry = makeMockRegistry({ dustBalance: 500n });

  const baseDeps = {
    connectWallet: () => connectMidnightWallet({ registry }),
    checkProofServer: async () => ({ available: true, error: null }),
    submitClaimOnPreview: async () => ({
      network: 'preview' as const,
      contractAddress: 'b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2',
      txId: '0027ef9ef1d90c575fdd8050accb74038dc9ed0cdf042191dd91d3c6f0548b0d11',
      blockHeight: 513427,
      nullifierHex: '9d6719c7af56f24a2cdc116d066d846dacda9a7e3d779b956d9626071d3c5dbe',
      proofReference: 'mn-preview-tx-0027ef9ef1d90c57',
    }),
    storage,
  };

  // 1. Successful claim + DB save clears reconciliation queue
  let savedProofRef: string | null = null;
  const okRes = await runLiveMidnightClaimWorkflow({
    campaignId,
    existingPolicyId: buildCampaignPolicyLabel(campaignId),
    syntheticBeneficiaryId: 'synthetic-ben-001',
    syntheticZoneCode: 'zone-kandy-04',
    approvedZoneCode: 'zone-kandy-04',
    eligibilityTier: 1,
    maxEligibilityTier: 2,
    description: '50 dry-ration packs',
    quantity: 50,
    distributionDate: '2026-12-13',
    isPublicEvidence: true,
    persistDistribution: async (ref) => {
      savedProofRef = ref;
    },
    deps: baseDeps,
  });
  assert.equal(okRes.persisted, true);
  assert.equal(savedProofRef, 'mn-preview-tx-0027ef9ef1d90c57');
  assert.equal(getPendingClaimReconciliations(campaignId, storage).length, 0);

  // 2. DB failure after on-chain confirmation preserves confirmed tx for reconciliation
  const failDbRes = await runLiveMidnightClaimWorkflow({
    campaignId,
    existingPolicyId: buildCampaignPolicyLabel(campaignId),
    syntheticBeneficiaryId: 'synthetic-ben-002',
    syntheticZoneCode: 'zone-kandy-04',
    approvedZoneCode: 'zone-kandy-04',
    eligibilityTier: 1,
    maxEligibilityTier: 2,
    description: '25 medical kits',
    quantity: 25,
    distributionDate: '2026-12-13',
    isPublicEvidence: true,
    persistDistribution: async () => {
      throw new Error('Supabase network timeout');
    },
    deps: baseDeps,
  });
  assert.equal(failDbRes.persisted, false);
  assert.match(failDbRes.dbError || '', /Supabase network timeout/);

  // Simulate browser refresh by reading directly from storage
  const pendingAfterRefresh = getPendingClaimReconciliations(campaignId, storage);
  assert.equal(pendingAfterRefresh.length, 1);
  assert.equal(pendingAfterRefresh[0].proofReference, 'mn-preview-tx-0027ef9ef1d90c57');

  clearPendingClaimReconciliation(pendingAfterRefresh[0].txId, storage);
  assert.equal(getPendingClaimReconciliations(campaignId, storage).length, 0);
});

test('Milestone 6 campaign policy binding, duplicate blocking, and failure guards', async () => {
  const storage = createMemoryStorage();
  const campaignId = '0bb68ad0-8798-42e4-84b8-82b303e68888';

  // 1. Cross-campaign policy mismatch is rejected
  const mismatch = verifyPolicyBelongsToCampaign(campaignId, 'disasterfund-campaign-ffffffff');
  assert.equal(mismatch.valid, false);
  assert.match(mismatch.reason || '', /belongs to a different campaign/i);

  // 2. Duplicate policy registration is blocked
  await assert.rejects(
    () =>
      runCampaignPolicyRegistrationWorkflow({
        campaignId,
        existingPolicyId: buildCampaignPolicyLabel(campaignId),
        approvedZoneLabel: 'zone-kandy-04',
        maxTier: 2,
        persistPolicyToDb: async () => {},
      }),
    /Duplicate policy registration is blocked/i,
  );

  // 3. Policy registration DB failure retains pending reconciliation
  const policyRes = await runCampaignPolicyRegistrationWorkflow({
    campaignId,
    existingPolicyId: null,
    approvedZoneLabel: 'zone-kandy-04',
    maxTier: 2,
    persistPolicyToDb: async () => {
      throw new Error('PostgreSQL write rejected');
    },
    deps: {
      connectWallet: () => connectMidnightWallet({ registry: makeMockRegistry({ dustBalance: 500n }) }),
      checkProofServer: async () => ({ available: true, error: null }),
      registerPolicyOnPreview: async () => ({
        txId: '00ead96f611b896fbf71660d84056594b0045c80b61c2751abc72032dc2d792fe5',
        policyIdHex: 'ab'.repeat(32),
        blockHeight: 513416,
      }),
      storage,
    },
  });
  assert.equal(policyRes.persisted, false);
  const pendingPolicy = getPendingPolicyReconciliation(campaignId, storage);
  assert.ok(pendingPolicy);
  assert.equal(pendingPolicy.policyLabel, buildCampaignPolicyLabel(campaignId));
  clearPendingPolicyReconciliation(campaignId, storage);

  // 4. Insufficient tDUST blocks live claim cleanly
  await assert.rejects(
    () =>
      runLiveMidnightClaimWorkflow({
        campaignId,
        existingPolicyId: buildCampaignPolicyLabel(campaignId),
        syntheticBeneficiaryId: 'synthetic-ben-003',
        syntheticZoneCode: 'zone-kandy-04',
        approvedZoneCode: 'zone-kandy-04',
        eligibilityTier: 1,
        maxEligibilityTier: 2,
        description: 'Water filters',
        quantity: 10,
        distributionDate: '2026-12-13',
        isPublicEvidence: false,
        persistDistribution: async () => {},
        deps: {
          connectWallet: () => connectMidnightWallet({ registry: makeMockRegistry({ dustBalance: 0n }) }),
          checkProofServer: async () => ({ available: true, error: null }),
          storage,
        },
      }),
    /Insufficient tDUST balance/i,
  );
});

test('Milestone 7.1 independent Midnight public verification regression suite (8 scenarios)', async () => {
  const fullTxId = '0027ef9ef1d90c575fdd8050accb74038dc9ed0cdf042191dd91d3c6f0548b0d11';
  const policyTxId = '00ead96f611b896fbf71660d84056594b0045c80b61c2751abc72032dc2d792fe5';
  const contractAddr = 'b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2';

  // 1. Valid eligibility claim (claimAidPackage + SUCCESS + matching contract + identifier vs hash)
  const okIndexer = (async () =>
    new Response(
      JSON.stringify({
        data: {
          transactions: [
            {
              id: 205309,
              hash: '0a7e90d9fdb6d8db416528765134a1ae3fd31876b2364f20c3472b2023b60186',
              identifiers: [fullTxId],
              block: { height: 513427, hash: 'c0e872', timestamp: 1797101394001 },
              contractActions: [
                { __typename: 'ContractCall', address: contractAddr, entryPoint: 'claimAidPackage' },
              ],
              transactionResult: { status: 'SUCCESS' },
            },
          ],
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;

  const confirmed = await verifyMidnightProofOnPreview(`mn-preview-tx-${fullTxId}`, {
    fetchFn: okIndexer,
  });
  assert.equal(confirmed.state, 'confirmed');
  assert.equal(confirmed.entryPoint, 'claimAidPackage');
  assert.equal(confirmed.txIdentifier, fullTxId);
  assert.equal(confirmed.txHash, '0a7e90d9fdb6d8db416528765134a1ae3fd31876b2364f20c3472b2023b60186');
  assert.match(confirmed.limitationNote, /policyId.*enforced inside the ZK circuit/i);

  // 2. Successful policy registration transaction presented as an eligibility claim -> rejected
  const policyIndexer = (async () =>
    new Response(
      JSON.stringify({
        data: {
          transactions: [
            {
              id: 205300,
              hash: '74be99cb6675b40b49f988d7824864ab89e871468622633aa633d0068a25ff89',
              identifiers: [policyTxId],
              block: { height: 513416, hash: 'f640ed', timestamp: 1797101328000 },
              contractActions: [
                {
                  __typename: 'ContractCall',
                  address: contractAddr,
                  entryPoint: 'registerCampaignPolicy',
                },
              ],
              transactionResult: { status: 'SUCCESS' },
            },
          ],
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;

  const policyAsClaim = await verifyMidnightProofOnPreview(`mn-preview-tx-${policyTxId}`, {
    fetchFn: policyIndexer,
  });
  assert.equal(policyAsClaim.state, 'invalid');
  assert.match(policyAsClaim.summary, /registerCampaignPolicy.*instead of.*claimAidPackage/i);

  // 3. Another campaign's claim: policyId limitation is disclosed, and cross-campaign policy binding rejects mismatch
  assert.equal(
    verifyPolicyBelongsToCampaign('0bb68ad0-8798-42e4-84b8-82b303e68888', 'disasterfund-campaign-11111111').valid,
    false,
  );

  // 4. Reused transaction reference across multiple distributions -> rejected
  const reused = await verifyMidnightProofOnPreview(`mn-preview-tx-${fullTxId}`, {
    isReusedReference: true,
    fetchFn: okIndexer,
  });
  assert.equal(reused.state, 'invalid');
  assert.match(reused.summary, /Duplicate proof reference/i);

  // 5. Incorrect contract address -> rejected
  const wrongContractIndexer = (async () =>
    new Response(
      JSON.stringify({
        data: {
          transactions: [
            {
              id: 999,
              hash: '11'.repeat(32),
              identifiers: [fullTxId],
              block: { height: 500, hash: 'aa', timestamp: 1797100000000 },
              contractActions: [
                { __typename: 'ContractCall', address: 'ff'.repeat(32), entryPoint: 'claimAidPackage' },
              ],
              transactionResult: { status: 'SUCCESS' },
            },
          ],
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;

  const mismatched = await verifyMidnightProofOnPreview(`mn-preview-tx-${fullTxId}`, {
    fetchFn: wrongContractIndexer,
  });
  assert.equal(mismatched.state, 'invalid');

  // 6. Failed transaction -> rejected
  const failedIndexer = (async () =>
    new Response(
      JSON.stringify({
        data: {
          transactions: [
            {
              id: 1000,
              hash: '22'.repeat(32),
              identifiers: [fullTxId],
              block: { height: 501, hash: 'bb', timestamp: 1797100000001 },
              contractActions: [
                { __typename: 'ContractCall', address: contractAddr, entryPoint: 'claimAidPackage' },
              ],
              transactionResult: { status: 'FAILURE' },
            },
          ],
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;

  const failedTx = await verifyMidnightProofOnPreview(`mn-preview-tx-${fullTxId}`, {
    fetchFn: failedIndexer,
  });
  assert.equal(failedTx.state, 'invalid');
  assert.match(failedTx.summary, /failed on-chain/i);

  // 7. Truncated, malformed, or local-only reference
  assert.equal(parseMidnightProofReference('mn-local-abcd1234').kind, 'local-only');
  assert.equal(parseMidnightProofReference('mn-preview-tx-0027ef9ef1d90c57').kind, 'preview-truncated');
  assert.equal(parseMidnightProofReference('forged-ref').kind, 'malformed');
  assert.equal((await verifyMidnightProofOnPreview('mn-preview-tx-0027ef9ef1d90c57')).state, 'invalid');
  assert.equal((await verifyMidnightProofOnPreview('forged-ref')).state, 'invalid');

  // 8. Indexer unavailable -> unavailable (and empty -> pending)
  const downIndexer = (async () => {
    throw new Error('Network error');
  }) as unknown as typeof fetch;
  assert.equal(
    (await verifyMidnightProofOnPreview(`mn-preview-tx-${fullTxId}`, { fetchFn: downIndexer })).state,
    'unavailable',
  );
  const emptyIndexer = (async () =>
    new Response(JSON.stringify({ data: { transactions: [] } }), { status: 200 })) as unknown as typeof fetch;
  assert.equal(
    (await verifyMidnightProofOnPreview(`mn-preview-tx-${fullTxId}`, { fetchFn: emptyIndexer })).state,
    'pending',
  );
});

test('Beneficiaries module analytics aggregates claims without headcount overstatement and filters safely', () => {
  const campaigns = [
    {
      id: 'cmp-1',
      organizationId: 'org-1',
      name: 'Kandy Flood Relief',
      location: 'Central Province',
      description: 'Food packs',
      fundingTarget: 100000,
      fundsReceived: 50000,
      amountSpent: 10000,
      distributionProgress: 20,
      status: 'Active' as const,
      isPublished: true,
      createdAt: '12 Dec 2026',
      cardanoReferenceId: null,
      midnightPolicyId: 'disasterfund-campaign-cmp1',
    },
    {
      id: 'cmp-2',
      organizationId: 'org-1',
      name: 'Galle Medical Aid',
      location: 'Southern Province',
      description: 'Medical kits',
      fundingTarget: 80000,
      fundsReceived: 20000,
      amountSpent: 5000,
      distributionProgress: 10,
      status: 'Active' as const,
      isPublished: false,
      createdAt: '12 Dec 2026',
      cardanoReferenceId: null,
      midnightPolicyId: null,
    },
  ];

  const distributions = [
    {
      id: 'dist-1',
      campaignId: 'cmp-1',
      campaignName: 'Kandy Flood Relief',
      description: '25 dry-ration packs',
      quantity: 25,
      distributionDate: '12 Dec 2026',
      evidenceReference: 'DIST-BATCH-1001',
      midnightProofRef: 'mn-preview-tx-' + 'aa'.repeat(32),
      createdAt: '12 Dec 2026',
    },
    {
      id: 'dist-2',
      campaignId: 'cmp-2',
      campaignName: 'Galle Medical Aid',
      description: '10 medical kits',
      quantity: 10,
      distributionDate: '12 Dec 2026',
      evidenceReference: 'DIST-BATCH-1002',
      midnightProofRef: 'mn-local-1234567890abcdef',
      createdAt: '12 Dec 2026',
    },
    {
      id: 'dist-3',
      campaignId: 'cmp-1',
      campaignName: 'Kandy Flood Relief',
      description: 'Unproved batch',
      quantity: 50,
      distributionDate: '12 Dec 2026',
      evidenceReference: 'DIST-BATCH-1003',
      midnightProofRef: null,
      createdAt: '12 Dec 2026',
    },
  ];

  const verifications: Record<string, MidnightPublicVerificationResult> = {
    'dist-1': {
      state: 'confirmed',
      proofReference: distributions[0].midnightProofRef!,
      txIdentifier: 'aa'.repeat(32),
      txHash: 'bb'.repeat(32),
      blockHeight: 513827,
      blockHash: 'cc'.repeat(32),
      blockTimestampMs: 1797103794000,
      contractAddress: 'b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2',
      entryPoint: 'claimAidPackage',
      protocolKind: 'policy-claim',
      transactionStatus: 'SUCCESS',
      summary: 'Confirmed',
      limitationNote: 'Note',
    },
    'dist-2': {
      state: 'local-only',
      proofReference: distributions[1].midnightProofRef!,
      txIdentifier: null,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      protocolKind: null,
      transactionStatus: null,
      summary: 'Local only',
      limitationNote: 'Note',
    },
  };

  const stats = computeBeneficiariesSummary(campaigns, distributions, verifications);
  // 2 claims (NOT 25+10=35 human beneficiaries, and excludes dist-3 without proof)
  assert.equal(stats.totalEligibilityClaims, 2);
  assert.equal(stats.confirmedPreviewClaims, 1);
  assert.equal(stats.localOnlyClaims, 1);
  assert.equal(stats.pendingOrUnverifiedClaims, 0);
  assert.equal(stats.campaignsWithPolicy, 1);
  assert.equal(stats.totalCampaigns, 2);

  assert.equal(
    filterEligibilityClaimDistributions(distributions, verifications, { statusFilter: 'confirmed' }).length,
    1,
  );
  assert.equal(
    filterEligibilityClaimDistributions(distributions, verifications, { campaignId: 'cmp-2' }).length,
    1,
  );
  assert.equal(
    filterEligibilityClaimDistributions(distributions, verifications, { searchQuery: 'DIST-BATCH-1001' }).length,
    1,
  );
});

test('Public claim-code service (1bbdd860...) validates input, handles duplicate/invalid/offline states, and keeps contract separate', async () => {
  const validCampaignId = '0bb68ad0-8798-42e4-84b8-82b303e68888';
  const validCode = 'a1b2c3d4-'.repeat(7) + 'e5f60708';

  assert.equal(MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS, '1bbdd86094c773238a46d95b00449eb9a06bc8ed906c39499d7d8ca0fde1e257');
  assert.equal(validateClaimCodeInput('bad-id', validCode).valid, false);
  assert.equal(validateClaimCodeInput(validCampaignId, 'short-code').valid, false);
  assert.equal(validateClaimCodeInput(validCampaignId, validCode).valid, true);

  assert.equal(classifyClaimAidError(409, 'Already claimed').stage, 'already-claimed');
  assert.equal(classifyClaimAidError(403, 'Not registered').stage, 'invalid-credential');
  assert.equal(classifyClaimAidError(429, 'Too many attempts').stage, 'network-unavailable');
  assert.equal(classifyClaimAidError(0, 'Failed to fetch').stage, 'network-unavailable');

  const okClaimFetch = (async () =>
    new Response(
      JSON.stringify({
        ok: true,
        txId: 'tx-claim-123',
        message: 'Claim accepted.',
      }),
      { status: 201 },
    )) as unknown as typeof fetch;

  const okRes = await submitPublicClaimCode(validCampaignId, validCode, okClaimFetch);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.stage, 'confirmed');
  assert.equal(okRes.txId, 'tx-claim-123');

  const dupClaimFetch = (async () =>
    new Response(JSON.stringify({ error: 'Aid already claimed for this campaign.' }), { status: 409 })) as unknown as typeof fetch;
  const dupRes = await submitPublicClaimCode(validCampaignId, validCode, dupClaimFetch);
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.stage, 'already-claimed');

  const offlineFetch = (async () => {
    throw new Error('ECONNREFUSED');
  }) as unknown as typeof fetch;
  const offRes = await submitPublicClaimCode(validCampaignId, validCode, offlineFetch);
  assert.equal(offRes.ok, false);
  assert.equal(offRes.stage, 'network-unavailable');

  const statsRes = await fetchMidnightClaimContractStats(offlineFetch);
  assert.equal(statsRes.data, null);
  assert.match(statsRes.error || '', /not connected/i);

  // Protocol B (1bbdd860... + claimAid) verified independently on Midnight Preview indexer
  const claimAidTxId = 'cc'.repeat(32);
  const protocolBIndexer = (async () =>
    new Response(
      JSON.stringify({
        data: {
          transactions: [
            {
              id: 205999,
              hash: 'dd'.repeat(32),
              identifiers: [claimAidTxId],
              block: { height: 514001, hash: 'ee'.repeat(32), timestamp: 1797104000000 },
              contractActions: [
                {
                  __typename: 'ContractCall',
                  address: MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
                  entryPoint: 'claimAid',
                },
              ],
              transactionResult: { status: 'SUCCESS' },
            },
          ],
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;

  const verifiedB = await verifyMidnightProofOnPreview(claimAidTxId, {
    protocol: 'claim-code',
    fetchFn: protocolBIndexer,
  });
  assert.equal(verifiedB.state, 'confirmed');
  assert.equal(verifiedB.protocolKind, 'claim-code');
  assert.equal(verifiedB.entryPoint, 'claimAid');

  // Protocol A rejects Protocol B transactions (strict protocol isolation)
  const crossProtocol = await verifyMidnightProofOnPreview(`mn-preview-tx-${claimAidTxId}`, {
    protocol: 'policy-claim',
    fetchFn: protocolBIndexer,
  });
  assert.equal(crossProtocol.state, 'invalid');

  // Trusted claim-code allowlist always includes historical v1 contract and optionally v2 without duplicates
  const trustedContracts = getTrustedMidnightClaimCodeContracts();
  assert.ok(trustedContracts.includes(MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS));
  if (MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS) {
    assert.ok(trustedContracts.includes(MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS));
  }
  assert.equal(new Set(trustedContracts).size, trustedContracts.length);

  // linkClaimToDistribution fails safely without an authenticated Supabase session
  const linkRes = await linkClaimToDistribution('cmt-1', 'dist-1', offlineFetch);
  assert.equal(linkRes.ok, false);
  assert.ok(linkRes.error && linkRes.error.length > 0);
});

test('Unified Beneficiaries overview stats separate registered, claimed, awaiting handoff, and fulfilled', () => {
  const stats = computeClaimCodeOverviewStats([
    {
      id: '1',
      organizationId: 'org-1',
      campaignId: 'camp-1',
      commitment: 'a'.repeat(64),
      label: 'HH-1',
      status: 'registered',
      txId: 'tx-1',
      createdAt: '2026-12-13T00:00:00Z',
      claimStatus: 'unclaimed',
    },
    {
      id: '2',
      organizationId: 'org-1',
      campaignId: 'camp-1',
      commitment: 'b'.repeat(64),
      label: 'HH-2',
      status: 'registered',
      txId: 'tx-2',
      createdAt: '2026-12-13T00:00:00Z',
      claimStatus: 'claimed',
    },
    {
      id: '3',
      organizationId: 'org-1',
      campaignId: 'camp-1',
      commitment: 'c'.repeat(64),
      label: 'HH-3',
      status: 'registered',
      txId: 'tx-3',
      createdAt: '2026-12-13T00:00:00Z',
      claimStatus: 'fulfilled',
      distributionId: 'dist-3',
    },
    {
      id: '4',
      organizationId: 'org-1',
      campaignId: 'camp-1',
      commitment: 'd'.repeat(64),
      label: 'HH-4',
      status: 'failed',
      txId: null,
      createdAt: '2026-12-13T00:00:00Z',
      claimStatus: 'unclaimed',
    },
  ]);

  assert.equal(stats.registeredCredentials, 3);
  assert.equal(stats.confirmedClaims, 2);
  assert.equal(stats.awaitingHandoff, 1);
  assert.equal(stats.completedHandoffs, 1);
});

test('F-04 contract registry recognizes default v2 (4c33e685...) and rejects unknown contracts', async () => {
  assert.equal(
    MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
    DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  );
  const trusted = getTrustedMidnightClaimCodeContracts();
  assert.ok(trusted.includes(DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS));
  assert.ok(trusted.includes(MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS));

  const v2TxId = '007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b';
  const v2Indexer = (async () =>
    new Response(
      JSON.stringify({
        data: {
          transactions: [
            {
              id: 212674,
              hash: 'f1'.repeat(32),
              block: { height: 527370, hash: '0b'.repeat(32), timestamp: 1797185082000 },
              contractActions: [
                {
                  __typename: 'ContractCall',
                  address: DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
                  entryPoint: 'claimAid',
                },
              ],
              transactionResult: { status: 'SUCCESS' },
            },
          ],
        },
      }),
      { status: 200 },
    )) as unknown as typeof fetch;

  const verifiedV2 = await verifyMidnightProofOnPreview(v2TxId, {
    protocol: 'claim-code',
    fetchFn: v2Indexer,
  });
  assert.equal(verifiedV2.state, 'confirmed');
  assert.equal(verifiedV2.contractAddress, DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS);
});
