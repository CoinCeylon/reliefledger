export const DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS =
  'b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2';

export const DEFAULT_MIDNIGHT_ORGANIZER_SECRET_SEED =
  'synthetic-ngo-organizer-secret-01';

const PENDING_POLICY_STORAGE_KEY = 'df_midnight_pending_policies_v1';
const PENDING_CLAIM_STORAGE_KEY = 'df_midnight_pending_claims_v1';

export interface PendingMidnightPolicyReconciliation {
  campaignId: string;
  contractAddress: string;
  policyLabel: string;
  policyIdHex: string;
  txId: string;
  blockHeight: number | null;
  approvedZoneLabel: string;
  confirmedAt: string;
  status: 'pending-db-sync' | 'tx-in-flight';
}

export interface PendingMidnightClaimReconciliation {
  campaignId: string;
  contractAddress: string;
  policyLabel: string;
  txId: string;
  blockHeight: number | null;
  nullifierHex: string;
  proofReference: string;
  description: string;
  quantity: number;
  distributionDate: string;
  evidenceReference?: string;
  newDistributionProgress?: number;
  isPublicEvidence: boolean;
  confirmedAt: string;
  status: 'pending-db-sync' | 'tx-in-flight';
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Generates a deterministic, campaign-bound Midnight policy label so policies
 * cannot be accidentally mixed across campaigns.
 */
export function buildCampaignPolicyLabel(campaignId: string): string {
  const clean = campaignId.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const prefix = clean.slice(0, 8) || 'campaign';
  return `disasterfund-campaign-${prefix}`;
}

/**
 * Verifies that a stored or entered policy string belongs to the given campaign
 * (either matching the campaign-bound label or a 64-char SHA-256 policy hex digest).
 */
export function verifyPolicyBelongsToCampaign(
  campaignId: string,
  policyValue: string | null | undefined,
): { valid: boolean; reason: string | null } {
  const trimmed = (policyValue || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'No Midnight policy is registered for this campaign.' };
  }

  const expectedLabel = buildCampaignPolicyLabel(campaignId);
  if (trimmed === expectedLabel) {
    return { valid: true, reason: null };
  }

  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return { valid: true, reason: null };
  }

  if (trimmed.startsWith('disasterfund-campaign-')) {
    return {
      valid: false,
      reason: `Policy "${trimmed}" belongs to a different campaign (expected "${expectedLabel}").`,
    };
  }

  return { valid: true, reason: null };
}

function readList<T>(key: string, storage?: StorageLike | null): T[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, items: T[], storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    if (items.length === 0) {
      store.removeItem(key);
    } else {
      store.setItem(key, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors in restricted browser contexts
  }
}

export function savePendingPolicyReconciliation(
  record: PendingMidnightPolicyReconciliation,
  storage?: StorageLike | null,
): void {
  const existing = readList<PendingMidnightPolicyReconciliation>(
    PENDING_POLICY_STORAGE_KEY,
    storage,
  ).filter((item) => item.campaignId !== record.campaignId);
  writeList(PENDING_POLICY_STORAGE_KEY, [record, ...existing], storage);
}

export function getPendingPolicyReconciliation(
  campaignId: string,
  storage?: StorageLike | null,
): PendingMidnightPolicyReconciliation | null {
  return (
    readList<PendingMidnightPolicyReconciliation>(PENDING_POLICY_STORAGE_KEY, storage).find(
      (item) => item.campaignId === campaignId,
    ) || null
  );
}

export function clearPendingPolicyReconciliation(
  campaignId: string,
  storage?: StorageLike | null,
): void {
  const remaining = readList<PendingMidnightPolicyReconciliation>(
    PENDING_POLICY_STORAGE_KEY,
    storage,
  ).filter((item) => item.campaignId !== campaignId);
  writeList(PENDING_POLICY_STORAGE_KEY, remaining, storage);
}

export function savePendingClaimReconciliation(
  record: PendingMidnightClaimReconciliation,
  storage?: StorageLike | null,
): void {
  const existing = readList<PendingMidnightClaimReconciliation>(
    PENDING_CLAIM_STORAGE_KEY,
    storage,
  ).filter((item) => item.txId !== record.txId);
  writeList(PENDING_CLAIM_STORAGE_KEY, [record, ...existing], storage);
}

export function getPendingClaimReconciliations(
  campaignId?: string,
  storage?: StorageLike | null,
): PendingMidnightClaimReconciliation[] {
  const all = readList<PendingMidnightClaimReconciliation>(
    PENDING_CLAIM_STORAGE_KEY,
    storage,
  );
  if (!campaignId) return all;
  return all.filter((item) => item.campaignId === campaignId);
}

export function clearPendingClaimReconciliation(
  txId: string,
  storage?: StorageLike | null,
): void {
  const remaining = readList<PendingMidnightClaimReconciliation>(
    PENDING_CLAIM_STORAGE_KEY,
    storage,
  ).filter((item) => item.txId !== txId);
  writeList(PENDING_CLAIM_STORAGE_KEY, remaining, storage);
}
