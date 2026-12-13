import type {
  MidnightEligibilityProofResult,
  MidnightProofMode,
  MidnightProofServerHealth,
  SyntheticEligibilityInput,
} from '../../types/midnight';

export const DEFAULT_MIDNIGHT_PROOF_SERVER_URL = 'http://127.0.0.1:6300';

export function getBrowserProofServerUrl(): string {
  const configured = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_MIDNIGHT_PROOF_SERVER_URL;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return `${window.location.origin}/midnight-prover`;
    }
  }
  return DEFAULT_MIDNIGHT_PROOF_SERVER_URL;
}

const EMAIL_VALUE_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

async function sha256Hex(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable.');
  }
  const bytes = new TextEncoder().encode(input);
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Checks whether the local Midnight Proof Server (Docker container) is reachable and healthy.
 */
export async function checkMidnightProofServerHealth(
  fetchFn: typeof fetch = fetch,
  baseUrl: string = getBrowserProofServerUrl(),
): Promise<MidnightProofServerHealth> {
  try {
    const res = await fetchFn(`${baseUrl.replace(/\/+$/, '')}/health`, {
      method: 'GET',
    });
    if (!res.ok) {
      return {
        available: false,
        status: `HTTP ${res.status}`,
        timestamp: null,
        error: `Proof server returned HTTP ${res.status}.`,
      };
    }
    const body = (await res.json()) as { status?: string; timestamp?: string };
    const isOk = body?.status === 'ok';
    return {
      available: isOk,
      status: body?.status || 'unknown',
      timestamp: body?.timestamp || null,
      error: isOk ? null : 'Proof server health status is not ok.',
    };
  } catch (err) {
    return {
      available: false,
      status: 'unreachable',
      timestamp: null,
      error:
        err instanceof Error
          ? err.message
          : 'Midnight Proof Server is unreachable at localhost:6300.',
    };
  }
}

/**
 * Generates a deterministic, zero-PII local privacy proof package using synthetic credentials.
 * Never claims on-chain Midnight confirmation unless a real transaction is submitted and confirmed.
 */
export async function generateLocalEligibilityProof(
  input: SyntheticEligibilityInput,
  options?: {
    requireProofServer?: boolean;
    fetchFn?: typeof fetch;
    proofServerUrl?: string;
  },
): Promise<MidnightEligibilityProofResult> {
  const cleanCampaignId = input.campaignId.trim();
  const cleanPolicyId = input.policyId.trim() || `mn-policy-${cleanCampaignId.slice(0, 8)}`;
  const cleanBeneficiaryId = input.syntheticBeneficiaryId.trim();
  const cleanZone = input.syntheticZoneCode.trim();
  const cleanApprovedZone = input.approvedZoneCode.trim();

  if (!cleanCampaignId || !cleanBeneficiaryId || !cleanZone || !cleanApprovedZone) {
    throw new Error(
      'Campaign, synthetic beneficiary ID, and disaster-zone codes are required.',
    );
  }

  if (EMAIL_VALUE_RE.test(cleanBeneficiaryId) || EMAIL_VALUE_RE.test(cleanZone)) {
    throw new Error(
      'Real personal email identifiers are forbidden. Use synthetic beneficiary IDs only.',
    );
  }

  const health = await checkMidnightProofServerHealth(
    options?.fetchFn,
    options?.proofServerUrl,
  );

  if (options?.requireProofServer && !health.available) {
    throw new Error(
      `Local Midnight Proof Server is unavailable (${health.error || 'offline'}). Start Docker container disasterfund-midnight-proof-server on port 6300.`,
    );
  }

  const nullifierHex = await sha256Hex(`${cleanPolicyId}:${cleanBeneficiaryId}`);
  const used = input.usedNullifiers ?? [];

  if (used.includes(nullifierHex)) {
    return {
      eligible: false,
      reason: 'Duplicate claim rejected: this synthetic beneficiary already claimed for this campaign.',
      proofMode: 'local-synthetic-proof',
      proofReference: '',
      policyId: cleanPolicyId,
      nullifierHex,
      proofServerHealthy: health.available,
      txStatus: 'failed',
      generatedAt: new Date().toISOString(),
    };
  }

  if (cleanZone.toLowerCase() !== cleanApprovedZone.toLowerCase()) {
    return {
      eligible: false,
      reason: 'Beneficiary is outside the approved disaster zone for this campaign policy.',
      proofMode: 'local-synthetic-proof',
      proofReference: '',
      policyId: cleanPolicyId,
      nullifierHex,
      proofServerHealthy: health.available,
      txStatus: 'failed',
      generatedAt: new Date().toISOString(),
    };
  }

  if (
    !Number.isFinite(input.eligibilityTier) ||
    !Number.isFinite(input.maxEligibilityTier) ||
    input.eligibilityTier < 1 ||
    input.eligibilityTier > input.maxEligibilityTier
  ) {
    return {
      eligible: false,
      reason: `Eligibility tier (${input.eligibilityTier}) does not satisfy campaign maximum tier (${input.maxEligibilityTier}).`,
      proofMode: 'local-synthetic-proof',
      proofReference: '',
      policyId: cleanPolicyId,
      nullifierHex,
      proofServerHealthy: health.available,
      txStatus: 'failed',
      generatedAt: new Date().toISOString(),
    };
  }

  return {
    eligible: true,
    reason: null,
    proofMode: 'local-synthetic-proof',
    proofReference: `mn-local-${nullifierHex.slice(0, 16)}`,
    policyId: cleanPolicyId,
    nullifierHex,
    proofServerHealthy: health.available,
    txStatus: 'local-only',
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Classifies a stored `midnight_proof_ref` string so the UI never confuses
 * a locally generated proof with an on-chain Midnight Preview transaction.
 */
export function classifyMidnightProofReference(proofRef?: string | null): {
  mode: MidnightProofMode | 'none';
  label: string;
} {
  const clean = (proofRef || '').trim();
  if (!clean) {
    return { mode: 'none', label: 'No Midnight Proof' };
  }
  if (clean.startsWith('mn-preview-tx-')) {
    return {
      mode: 'on-chain-verified',
      label: 'Preview Tx Reference (Verify via Indexer)',
    };
  }
  if (clean.startsWith('mn-local-')) {
    return { mode: 'local-synthetic-proof', label: 'Local Privacy Proof (Not Submitted On-Chain)' };
  }
  return { mode: 'local-synthetic-proof', label: 'Unrecognized Midnight Reference' };
}
