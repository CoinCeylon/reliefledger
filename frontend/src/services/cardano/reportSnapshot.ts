import type {
  ApprovedPublicDistributionSnapshot,
  ApprovedPublicEvidenceSnapshot,
  ApprovedPublicExpenseSnapshot,
  ApprovedPublicReportSnapshot,
  PublicReportVerificationResult,
  ReportAnchorMetadataPayload,
  ReportAnchorRecord,
} from '../../types/cardano';
import {
  CARDANO_METADATA_MAX_BYTES,
  DISASTERFUND_TEST_METADATA_LABEL,
  getCardanoScanPreprodTxUrl,
  getUtf8ByteLength,
  validateCardanoMetadata,
  validateMetadataLabel,
} from './txValidation';

export const REPORT_SCHEMA_VERSION = 'df-report-v1' as const;
export const REPORT_ANCHOR_EVENT = 'report_anchor' as const;
export const REPORT_ANCHOR_NETWORK = 'preprod' as const;

export const REPORT_ANCHOR_SCOPE_CAVEAT =
  'Cryptographic hash verification confirms this approved public report snapshot matches the SHA-256 digest recorded on Cardano Preprod and has not been altered since anchoring. It does not prove that the underlying real-world expenses or physical aid deliveries were truthful.';

const FORBIDDEN_PRIVATE_OR_PII_KEY_RE =
  /^(organization_?id|user_?id|created_?by|anchored_?by|email|phone|mobile|nic|passport|beneficiar.*|donor_?email|donor_?name|password|secret|token|access_?token|public_?idempotency_?key|internal_?notes?)$/i;

const EMAIL_VALUE_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

export interface ReportAnchorSourceInput {
  campaign: {
    id: string;
    name: string;
    organizationName: string;
    location: string;
    description: string;
    fundingTarget: number;
    fundsReceived: number;
    totalExpenses: number;
    remainingBalance?: number;
    distributionProgress: number;
    reportedUnitsDistributed: number;
    donationCount: number;
    status: string;
    isPublished: boolean;
    startDate?: string | null;
    endDate?: string | null;
  };
  approvedEvidence: ApprovedPublicEvidenceSnapshot[];
  approvedExpenses: ApprovedPublicExpenseSnapshot[];
  approvedDistributions: ApprovedPublicDistributionSnapshot[];
}

export interface PreparedReportAnchorArtifact {
  reportVersion: number;
  reportReference: string;
  snapshot: ApprovedPublicReportSnapshot;
  canonicalJson: string;
  reportHash: string;
  metadataLabel: number;
  metadataPayload: ReportAnchorMetadataPayload;
}

export interface PublicChainAnchorResponse {
  network: string;
  found: boolean;
  confirmed: boolean;
  confirmations: number;
  txHash: string;
  blockHash: string | null;
  blockHeight: number | null;
  blockTimeUnix: number | null;
  metadataLabel100000: Record<string, unknown> | null;
}

function roundTwoDecimals(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error('Report financial metrics must be finite numbers.');
  }
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Generates the stable Cardano-compatible report reference (`<= 64` UTF-8 bytes)
 * binding a published campaign UUID and positive integer report version.
 */
export function buildReportReference(campaignId: string, reportVersion: number): string {
  const cleanId = campaignId.trim().toLowerCase();
  if (!cleanId) {
    throw new Error('Campaign ID is required to build a report reference.');
  }
  if (!Number.isInteger(reportVersion) || reportVersion < 1) {
    throw new Error('Report version must be a positive integer.');
  }

  const ref = `rpt-${cleanId}-v${reportVersion}`;
  const bytes = getUtf8ByteLength(ref);
  if (bytes > CARDANO_METADATA_MAX_BYTES) {
    throw new Error(
      `Report reference "${ref}" is ${bytes} UTF-8 bytes, exceeding Cardano's 64-byte metadata limit.`,
    );
  }
  return ref;
}

/**
 * Recursively rejects private internal DB keys, authentication fields, or obvious PII
 * before serializing or hashing any public report snapshot.
 */
export function assertNoPrivateOrPiiFields(
  value: unknown,
  path: string = 'snapshot',
  seen: Set<object> = new Set(),
): void {
  if (value === null || value === undefined) {
    return;
  }

  if (typeof value === 'string') {
    if (EMAIL_VALUE_RE.test(value.trim())) {
      throw new Error(
        `Public report snapshot rejected at ${path}: personal email identifiers are forbidden in public snapshots.`,
      );
    }
    return;
  }

  if (typeof value !== 'object') {
    return;
  }

  if (seen.has(value)) {
    throw new Error(`Circular reference detected at ${path}.`);
  }
  seen.add(value);

  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoPrivateOrPiiFields(item, `${path}[${idx}]`, seen));
    seen.delete(value);
    return;
  }

  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_PRIVATE_OR_PII_KEY_RE.test(key)) {
      throw new Error(
        `Public report snapshot rejected forbidden private/PII field "${key}" at ${path}.${key}.`,
      );
    }
    assertNoPrivateOrPiiFields(entry, `${path}.${key}`, seen);
  }

  seen.delete(value);
}

/**
 * Deterministic, locale-independent canonical JSON serializer:
 * - Sorts object keys recursively by UTF-16 code units (`<` / `>`)
 * - Omits `undefined` object properties
 * - Preserves array element order
 * - Rejects non-finite numbers (`NaN`, `Infinity`), functions, symbols, and circular refs
 */
export function canonicalizeJson(value: unknown, seen: Set<object> = new Set()): string {
  const normalize = (node: unknown): unknown => {
    if (node === null) {
      return null;
    }

    if (typeof node === 'boolean' || typeof node === 'string') {
      return node;
    }

    if (typeof node === 'number') {
      if (!Number.isFinite(node)) {
        throw new Error('Cannot canonicalize non-finite numeric value.');
      }
      return Object.is(node, -0) ? 0 : node;
    }

    if (typeof node === 'bigint') {
      return node.toString();
    }

    if (typeof node === 'function' || typeof node === 'symbol' || node === undefined) {
      throw new Error(`Unsupported value type "${typeof node}" in canonical JSON.`);
    }

    if (typeof node === 'object') {
      if (seen.has(node)) {
        throw new Error('Cannot canonicalize circular object reference.');
      }
      seen.add(node);

      if (Array.isArray(node)) {
        const arr = node.map((item) => (item === undefined ? null : normalize(item)));
        seen.delete(node);
        return arr;
      }

      const sortedKeys = Object.keys(node as Record<string, unknown>).sort(compareCodeUnits);
      const out: Record<string, unknown> = {};
      for (const key of sortedKeys) {
        const rawVal = (node as Record<string, unknown>)[key];
        if (rawVal === undefined) {
          continue;
        }
        out[key] = normalize(rawVal);
      }

      seen.delete(node);
      return out;
    }

    return node;
  };

  return JSON.stringify(normalize(value));
}

/**
 * Calculates lowercase 64-character hexadecimal SHA-256 digest of a UTF-8 string
 * using standard Web Crypto (`crypto.subtle.digest`).
 */
export async function sha256HexFromUtf8(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment.');
  }

  const encoded = new TextEncoder().encode(input);
  const digestBuffer = await subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digestBuffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Builds an explicit, deterministic, zero-PII approved public campaign report snapshot.
 */
export function buildApprovedPublicReportSnapshot(
  source: ReportAnchorSourceInput,
  reportVersion: number,
): ApprovedPublicReportSnapshot {
  if (!source.campaign.isPublished) {
    throw new Error(
      'Only published campaigns approved for the Public Transparency Portal can be snapshotted and anchored.',
    );
  }

  // Validate raw source collections contain zero forbidden private/PII keys before projection
  assertNoPrivateOrPiiFields(source, 'source');

  const campaignId = source.campaign.id.trim().toLowerCase();
  const reportReference = buildReportReference(campaignId, reportVersion);

  const fundsReceived = roundTwoDecimals(source.campaign.fundsReceived);
  const totalExpenses = roundTwoDecimals(source.campaign.totalExpenses);
  const remainingBalance =
    source.campaign.remainingBalance !== undefined
      ? roundTwoDecimals(source.campaign.remainingBalance)
      : roundTwoDecimals(fundsReceived - totalExpenses);

  const sortedEvidence: ApprovedPublicEvidenceSnapshot[] = [...source.approvedEvidence]
    .map((ev) => ({
      id: ev.id.trim().toLowerCase(),
      evidenceType: ev.evidenceType.trim(),
      title: ev.title.trim(),
      summary: ev.summary.trim(),
      documentUrl: ev.documentUrl ? ev.documentUrl.trim() : null,
      submittedAt: ev.submittedAt.trim(),
    }))
    .sort((a, b) => compareCodeUnits(a.submittedAt, b.submittedAt) || compareCodeUnits(a.id, b.id));

  const sortedExpenses: ApprovedPublicExpenseSnapshot[] = [...source.approvedExpenses]
    .map((ex) => ({
      id: ex.id.trim().toLowerCase(),
      category: ex.category.trim(),
      description: ex.description.trim(),
      amount: roundTwoDecimals(ex.amount),
      evidenceReference: ex.evidenceReference ? ex.evidenceReference.trim() : null,
      createdAt: ex.createdAt.trim(),
    }))
    .sort((a, b) => compareCodeUnits(a.createdAt, b.createdAt) || compareCodeUnits(a.id, b.id));

  const sortedDistributions: ApprovedPublicDistributionSnapshot[] = [...source.approvedDistributions]
    .map((ds) => ({
      id: ds.id.trim().toLowerCase(),
      description: ds.description.trim(),
      quantity: roundTwoDecimals(ds.quantity),
      distributionDate: ds.distributionDate.trim(),
      evidenceReference: ds.evidenceReference ? ds.evidenceReference.trim() : null,
    }))
    .sort(
      (a, b) =>
        compareCodeUnits(a.distributionDate, b.distributionDate) || compareCodeUnits(a.id, b.id),
    );

  const snapshot: ApprovedPublicReportSnapshot = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    reportReference,
    campaignId,
    reportVersion,
    campaign: {
      name: source.campaign.name.trim(),
      organizationName: source.campaign.organizationName.trim(),
      location: source.campaign.location.trim(),
      description: source.campaign.description.trim(),
      status: source.campaign.status.trim(),
      isPublished: true,
      startDate: source.campaign.startDate ? source.campaign.startDate.trim() : null,
      endDate: source.campaign.endDate ? source.campaign.endDate.trim() : null,
    },
    financials: {
      currency: 'LKR',
      fundingTarget: roundTwoDecimals(source.campaign.fundingTarget),
      fundsReceived,
      totalExpenses,
      remainingBalance,
      donationCount: Math.max(0, Math.trunc(source.campaign.donationCount)),
      distributionProgress: roundTwoDecimals(source.campaign.distributionProgress),
      reportedUnitsDistributed: roundTwoDecimals(source.campaign.reportedUnitsDistributed),
    },
    approvedEvidence: sortedEvidence,
    approvedExpenses: sortedExpenses,
    approvedDistributions: sortedDistributions,
  };

  assertNoPrivateOrPiiFields(snapshot, 'snapshot');
  return snapshot;
}

/**
 * Constructs and validates the Cardano Preprod label `100000` metadata payload
 * for anchoring a SHA-256 report snapshot digest.
 */
export function buildReportAnchorMetadata(
  reportReference: string,
  reportHash: string,
): ReportAnchorMetadataPayload {
  const cleanHash = reportHash.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleanHash)) {
    throw new Error('report_hash must be a 64-character lowercase hexadecimal SHA-256 digest.');
  }

  const payload: ReportAnchorMetadataPayload = {
    app: 'DisasterFund',
    schema: REPORT_SCHEMA_VERSION,
    network: REPORT_ANCHOR_NETWORK,
    event: REPORT_ANCHOR_EVENT,
    reference: reportReference.trim(),
    report_hash: cleanHash,
  };

  validateMetadataLabel(DISASTERFUND_TEST_METADATA_LABEL);
  const check = validateCardanoMetadata(payload);
  if (!check.valid) {
    throw new Error(`Invalid Cardano report anchor metadata: ${check.errors.join(' ')}`);
  }

  return payload;
}

/**
 * Produces the complete canonical snapshot, SHA-256 digest, and validated Cardano metadata payload.
 */
export async function prepareReportAnchorArtifact(
  source: ReportAnchorSourceInput,
  reportVersion: number,
): Promise<PreparedReportAnchorArtifact> {
  const snapshot = buildApprovedPublicReportSnapshot(source, reportVersion);
  const canonicalJson = canonicalizeJson(snapshot);
  const reportHash = await sha256HexFromUtf8(canonicalJson);
  const metadataPayload = buildReportAnchorMetadata(snapshot.reportReference, reportHash);

  return {
    reportVersion,
    reportReference: snapshot.reportReference,
    snapshot,
    canonicalJson,
    reportHash,
    metadataLabel: DISASTERFUND_TEST_METADATA_LABEL,
    metadataPayload,
  };
}

/**
 * Recalculates the canonical JSON + SHA-256 hash of any stored snapshot and evaluates
 * full cryptographic integrity & on-chain confirmation status against Koios Preprod results.
 */
export async function evaluatePublicReportVerification(params: {
  anchor: ReportAnchorRecord;
  chainResult: PublicChainAnchorResponse;
}): Promise<PublicReportVerificationResult> {
  const { anchor, chainResult } = params;
  const effectiveTxHash = anchor.cardanoTxHash || chainResult.txHash;
  const explorerUrl = getCardanoScanPreprodTxUrl(effectiveTxHash);
  const storedHash = anchor.reportHash.trim().toLowerCase();

  assertNoPrivateOrPiiFields(anchor.snapshotJson, 'publicSnapshot');
  const recalculatedCanonical = canonicalizeJson(anchor.snapshotJson);
  const recalculatedHash = await sha256HexFromUtf8(recalculatedCanonical);

  const rawMeta = chainResult.metadataLabel100000;
  const onChainHash =
    rawMeta && typeof rawMeta.report_hash === 'string'
      ? rawMeta.report_hash.trim().toLowerCase()
      : null;
  const onChainReference =
    rawMeta && typeof rawMeta.reference === 'string' ? rawMeta.reference.trim() : null;
  const onChainSchema =
    rawMeta && typeof rawMeta.schema === 'string' ? rawMeta.schema.trim() : null;
  const onChainEvent =
    rawMeta && typeof rawMeta.event === 'string' ? rawMeta.event.trim() : null;

  // 1. Check whether the stored snapshot itself diverges from the stored hash
  if (recalculatedHash !== storedHash) {
    return {
      outcome: 'content_changed',
      hashMatches: false,
      transactionConfirmed: chainResult.found && chainResult.confirmed,
      recalculatedHash,
      storedHash,
      onChainHash,
      onChainReference,
      confirmations: chainResult.confirmations,
      blockHeight: chainResult.blockHeight,
      blockTimeUnix: chainResult.blockTimeUnix,
      explorerUrl,
      summary:
        'Report content changed: the recalculated SHA-256 digest of the public snapshot does not match the recorded anchor hash.',
      scopeCaveat: REPORT_ANCHOR_SCOPE_CAVEAT,
    };
  }

  // 2. Transaction not yet indexed on Preprod
  if (!chainResult.found) {
    return {
      outcome: 'tx_not_found_or_unconfirmed',
      hashMatches: true,
      transactionConfirmed: false,
      recalculatedHash,
      storedHash,
      onChainHash: null,
      onChainReference: null,
      confirmations: 0,
      blockHeight: null,
      blockTimeUnix: null,
      explorerUrl,
      summary:
        'Local snapshot hash matches stored digest, but the Cardano Preprod transaction was not found on-chain yet (mempool or invalid hash).',
      scopeCaveat: REPORT_ANCHOR_SCOPE_CAVEAT,
    };
  }

  // 3. Validate expected label 100000 structure (`df-report-v1` / `report_anchor` / `reference`)
  if (
    !rawMeta ||
    onChainSchema !== REPORT_SCHEMA_VERSION ||
    onChainEvent !== REPORT_ANCHOR_EVENT ||
    !onChainHash ||
    onChainReference !== anchor.reportReference
  ) {
    return {
      outcome: 'metadata_mismatch',
      hashMatches: false,
      transactionConfirmed: chainResult.confirmed,
      recalculatedHash,
      storedHash,
      onChainHash,
      onChainReference,
      confirmations: chainResult.confirmations,
      blockHeight: chainResult.blockHeight,
      blockTimeUnix: chainResult.blockTimeUnix,
      explorerUrl,
      summary:
        'On-chain transaction was located on Preprod, but its label 100000 metadata does not match this report reference or df-report-v1 schema.',
      scopeCaveat: REPORT_ANCHOR_SCOPE_CAVEAT,
    };
  }

  // 4. Compare recalculated SHA-256 hash against the immutable on-chain digest
  if (onChainHash !== recalculatedHash) {
    return {
      outcome: 'content_changed',
      hashMatches: false,
      transactionConfirmed: chainResult.confirmed,
      recalculatedHash,
      storedHash,
      onChainHash,
      onChainReference,
      confirmations: chainResult.confirmations,
      blockHeight: chainResult.blockHeight,
      blockTimeUnix: chainResult.blockTimeUnix,
      explorerUrl,
      summary:
        'Report content changed: the recalculated SHA-256 digest does not match the digest anchored inside the Cardano Preprod transaction.',
      scopeCaveat: REPORT_ANCHOR_SCOPE_CAVEAT,
    };
  }

  // 5. Hash matches on-chain metadata, distinguish unconfirmed vs confirmed (>= 1 block)
  if (!chainResult.confirmed || chainResult.confirmations < 1) {
    return {
      outcome: 'hash_matches_unconfirmed',
      hashMatches: true,
      transactionConfirmed: false,
      recalculatedHash,
      storedHash,
      onChainHash,
      onChainReference,
      confirmations: chainResult.confirmations,
      blockHeight: chainResult.blockHeight,
      blockTimeUnix: chainResult.blockTimeUnix,
      explorerUrl,
      summary:
        'Hash matches the Cardano metadata payload, but the transaction does not have >= 1 block confirmation yet.',
      scopeCaveat: REPORT_ANCHOR_SCOPE_CAVEAT,
    };
  }

  return {
    outcome: 'verified',
    hashMatches: true,
    transactionConfirmed: true,
    recalculatedHash,
    storedHash,
    onChainHash,
    onChainReference,
    confirmations: chainResult.confirmations,
    blockHeight: chainResult.blockHeight,
    blockTimeUnix: chainResult.blockTimeUnix,
    explorerUrl,
    summary:
      'Hash matches and transaction is confirmed on Cardano Preprod. The public report snapshot matches its on-chain SHA-256 digest.',
    scopeCaveat: REPORT_ANCHOR_SCOPE_CAVEAT,
  };
}


export const REPORT_SCHEMA_VERSION_V2 = 'df-report-v2' as const;

export interface ApprovedPublicReportSnapshotV2 extends ApprovedPublicReportSnapshot {
  schemaVersion: 'df-report-v1';
  extendedSchemaVersion: typeof REPORT_SCHEMA_VERSION_V2;
  accountability: {
    procurementExpenditure: number;
    nonProcurementExpenditure: number;
    distributedAidValue: number;
    remainingInventoryValue: number;
    confirmedClaims: number;
    recordedHandoffs: number;
    acknowledgedHandoffs: number;
    reportedDiscrepancies: number;
  };
  procurementLineItems: Array<{
    itemName: string;
    unit: string;
    purchasedQuantity: number;
    unitPrice: number;
    totalCost: number;
    distributedQuantity: number;
    remainingQuantity: number;
  }>;
  approvedInvoiceFingerprints: Array<{
    id: string;
    documentType: string;
    publicSha256: string;
  }>;
}

/**
 * Backward-compatible df-report-v2 snapshot builder extending df-report-v1 with
 * procurement items, approved invoice SHA-256 fingerprints, inventory valuations, and
 * aggregate acknowledgement/discrepancy counts. Preserves df-report-v1 untouched.
 */
export function buildApprovedPublicReportSnapshotV2(
  source: ReportAnchorSourceInput,
  reportVersion: number,
  extensions: {
    accountability: ApprovedPublicReportSnapshotV2['accountability'];
    procurementLineItems: ApprovedPublicReportSnapshotV2['procurementLineItems'];
    approvedInvoiceFingerprints: ApprovedPublicReportSnapshotV2['approvedInvoiceFingerprints'];
  },
): ApprovedPublicReportSnapshotV2 {
  const base = buildApprovedPublicReportSnapshot(source, reportVersion);
  assertNoPrivateOrPiiFields(extensions, 'extensions');

  return {
    ...base,
    extendedSchemaVersion: REPORT_SCHEMA_VERSION_V2,
    accountability: {
      procurementExpenditure: roundTwoDecimals(extensions.accountability.procurementExpenditure),
      nonProcurementExpenditure: roundTwoDecimals(extensions.accountability.nonProcurementExpenditure),
      distributedAidValue: roundTwoDecimals(extensions.accountability.distributedAidValue),
      remainingInventoryValue: roundTwoDecimals(extensions.accountability.remainingInventoryValue),
      confirmedClaims: Math.max(0, Math.trunc(extensions.accountability.confirmedClaims)),
      recordedHandoffs: Math.max(0, Math.trunc(extensions.accountability.recordedHandoffs)),
      acknowledgedHandoffs: Math.max(0, Math.trunc(extensions.accountability.acknowledgedHandoffs)),
      reportedDiscrepancies: Math.max(0, Math.trunc(extensions.accountability.reportedDiscrepancies)),
    },
    procurementLineItems: [...extensions.procurementLineItems]
      .map((item) => ({
        itemName: item.itemName.trim(),
        unit: item.unit.trim(),
        purchasedQuantity: roundTwoDecimals(item.purchasedQuantity),
        unitPrice: roundTwoDecimals(item.unitPrice),
        totalCost: roundTwoDecimals(item.totalCost),
        distributedQuantity: roundTwoDecimals(item.distributedQuantity),
        remainingQuantity: roundTwoDecimals(item.remainingQuantity),
      }))
      .sort((a, b) => compareCodeUnits(a.itemName, b.itemName) || compareCodeUnits(a.unit, b.unit)),
    approvedInvoiceFingerprints: [...extensions.approvedInvoiceFingerprints]
      .map((inv) => ({
        id: inv.id.trim().toLowerCase(),
        documentType: inv.documentType.trim(),
        publicSha256: inv.publicSha256.trim().toLowerCase(),
      }))
      .sort((a, b) => compareCodeUnits(a.id, b.id)),
  };
}
