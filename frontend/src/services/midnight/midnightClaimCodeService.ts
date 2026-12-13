import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import {
  connectMidnightWallet,
  formatMidnightWalletError,
} from './midnightWalletService';
import {
  selectMidnightExecutionMode,
  type MidnightExecutionMode,
} from './laceAssistedPocService';

/**
 * Historical Protocol B v1 Midnight Preview Merkle-tree commitment contract (`registerBeneficiary` / `claimAid`).
 * Kept strictly separate from DisasterFund's Protocol A policy contract (`b208cc65...`) and Protocol B v2.
 */
export const MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS =
  '1bbdd86094c773238a46d95b00449eb9a06bc8ed906c39499d7d8ca0fde1e257';

export const DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS =
  '4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37';

const HEX64_RE = /^[0-9a-f]{64}$/i;
const ENV_V2_CONTRACT_RAW = (
  ((import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS as string | undefined) || ''
).trim();

/**
 * Independent DisasterFund Protocol B v2 campaign-bound commitment contract address.
 * Defaults to the verified Preview deployment (`4c33e685...`) so fresh builds verify v2
 * transactions without requiring an undocumented env var. Rejects malformed overrides.
 */
export const MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS = ENV_V2_CONTRACT_RAW
  ? HEX64_RE.test(ENV_V2_CONTRACT_RAW)
    ? ENV_V2_CONTRACT_RAW.toLowerCase()
    : ''
  : DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS;

const MIDNIGHT_API_URL = (
  ((import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_MIDNIGHT_API_URL as string | undefined) || 'http://localhost:8788'
).replace(/\/+$/, '');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MidnightClaimContractStats {
  network: string;
  contractAddress: string;
  contractVersion?: 'v1' | 'v2';
  registered: number;
  claims: number;
  checkedAt: string;
}

export interface BeneficiaryCommitment {
  id: string;
  organizationId: string;
  campaignId: string | null;
  commitment: string;
  label: string | null;
  status: 'pending' | 'registered' | 'failed';
  txId: string | null;
  createdAt: string;
  contractVersion?: 'v1' | 'v2';
  contractAddress?: string | null;
  claimTxId?: string | null;
  claimStatus?: 'unclaimed' | 'claimed' | 'fulfilled';
  distributionId?: string | null;
}

export interface RegisteredBeneficiary {
  id: string;
  /** Shown to NGO staff once for private handoff. Never persisted in plaintext. */
  claimCode: string;
  txId: string;
  contractAddress?: string;
  contractVersion?: 'v1' | 'v2';
}

export type PublicClaimStage =
  | 'idle'
  | 'checking-input'
  | 'submitting-request'
  | 'confirmed'
  | 'already-claimed'
  | 'invalid-credential'
  | 'network-unavailable';

export function validateClaimCodeInput(
  campaignId: string,
  claimCode: string,
): { valid: boolean; error: string | null; cleanHex: string } {
  if (!UUID_RE.test(campaignId.trim())) {
    return { valid: false, error: 'Select or enter a valid campaign ID.', cleanHex: '' };
  }
  const cleanHex = claimCode.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  if (cleanHex.length !== 64) {
    return {
      valid: false,
      error: 'The claim code must contain 64 hexadecimal characters (dashes allowed).',
      cleanHex,
    };
  }
  return { valid: true, error: null, cleanHex };
}

export function classifyClaimAidError(
  status: number,
  message: string,
): { stage: PublicClaimStage; userMessage: string } {
  const lower = message.toLowerCase();
  if (status === 409 || /already|nullifier|spent|claimed/.test(lower)) {
    return {
      stage: 'already-claimed',
      userMessage: 'This claim code has already been used for this campaign.',
    };
  }
  if (status === 403 || /not registered|not eligible|merkle|path|invalid/.test(lower)) {
    return {
      stage: 'invalid-credential',
      userMessage: 'This claim code is not registered or is invalid for aid claims.',
    };
  }
  if (status === 429) {
    return {
      stage: 'network-unavailable',
      userMessage: 'Too many verification attempts. Please wait a minute and try again.',
    };
  }
  if (status === 0 || status >= 500 || /fetch|network|reach|timeout|econnrefused/.test(lower)) {
    return {
      stage: 'network-unavailable',
      userMessage:
        'Midnight claim service is currently unavailable. Please verify your connection or try again later.',
    };
  }
  return {
    stage: 'invalid-credential',
    userMessage: message || 'Unable to verify claim code.',
  };
}

/**
 * Staff only: registers one anonymous beneficiary commitment on Midnight Preview (`1bbdd860...`)
 * and returns a one-time claim code for private handoff.
 */
export interface BeneficiaryEntitlementPreview {
  campaignId: string;
  campaignName: string;
  organizationName: string;
  commitmentId: string;
  registrationStatus: string;
  claimStatus: 'unclaimed' | 'claimed' | 'fulfilled';
  claimTxId: string | null;
  distributionId: string | null;
  entitlementId: string | null;
  entitlementStatus: string;
  packageName: string;
  items: Array<{
    inventoryItemId?: string;
    itemName: string;
    unit: string;
    quantity: number;
    unitCost?: number;
    lineValue?: number;
  }>;
  collectionLocation: string | null;
  collectionInstructions: string | null;
  collectionPeriod: string | null;
  handoff: {
    distributionId: string;
    description: string;
    quantity: number;
    distributionDate: string;
    evidenceReference: string | null;
    discrepancyReason: string | null;
    items: Array<{
      itemName: string;
      unit: string;
      assignedQuantity: number;
      deliveredQuantity: number;
    }>;
  } | null;
  acknowledgement: {
    id: string;
    outcome: 'acknowledged' | 'discrepancy_reported';
    receivedItems: Array<{
      itemName: string;
      unit: string;
      assignedQuantity: number;
      deliveredQuantity: number;
      receivedQuantity: number;
    }>;
    privateNote: string | null;
    createdAt: string;
  } | null;
}

export interface MidnightServiceHealth {
  ok: boolean;
  blockchainReady: boolean;
  provingReady: boolean;
  status: string;
  network?: string;
  contractAddress?: string;
  contractVersion?: string;
  executionMode: MidnightExecutionMode;
}

export async function fetchMidnightServiceHealth(
  fetchFn: typeof fetch = fetch,
): Promise<MidnightServiceHealth> {
  try {
    const res = await fetchFn(`${MIDNIGHT_API_URL}/health`);
    if (!res.ok) {
      return {
        ok: false,
        blockchainReady: false,
        provingReady: false,
        status: 'unavailable',
        executionMode: 'unavailable',
      };
    }
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      blockchainReady?: boolean;
      provingReady?: boolean;
      status?: string;
      network?: string;
      contractAddress?: string;
      contractVersion?: string;
    };
    const health = {
      ok: Boolean(json.ok),
      blockchainReady: Boolean(json.blockchainReady),
      provingReady: Boolean(json.provingReady),
    };
    return {
      ...health,
      status: String(json.status || (health.blockchainReady ? 'ready' : 'syncing')),
      network: json.network,
      contractAddress: json.contractAddress,
      contractVersion: json.contractVersion,
      executionMode: selectMidnightExecutionMode(health),
    };
  } catch {
    return {
      ok: false,
      blockchainReady: false,
      provingReady: false,
      status: 'unavailable',
      executionMode: 'unavailable',
    };
  }
}

async function pollReconcileWithBackoff(
  operationId: string,
  balancedTxHex: string,
  extra: { label?: string; entitlementId?: string },
  fetchFn: typeof fetch,
  onProgress?: (msg: string) => void,
): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    if (attempt > 1) {
      await new Promise((r) => setTimeout(r, 4000));
    }
    onProgress?.(`Confirming transaction on Midnight Preview (check ${attempt}/40)...`);
    const res = await fetchFn(`${MIDNIGHT_API_URL}/tx/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationId,
        balancedTxHex,
        label: extra.label?.trim() || undefined,
        entitlementId: extra.entitlementId || undefined,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && body.ok) {
      return { ok: true, status: res.status, body };
    }
    if (res.status !== 404) {
      return { ok: false, status: res.status, body };
    }
  }
  return {
    ok: false,
    status: 504,
    body: { error: 'Timed out waiting for Midnight Preview indexer confirmation.' },
  };
}

export async function registerAnonymousBeneficiaryWithLace(
  campaignId: string,
  label?: string,
  entitlementId?: string,
  options?: {
    connectedApi?: ConnectedAPI | null;
    fetchFn?: typeof fetch;
    onProgress?: (msg: string) => void;
  },
): Promise<{ data: RegisteredBeneficiary | null; error: string | null }> {
  const fetchFn = options?.fetchFn ?? fetch;
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'Sign in to an organization workspace to register beneficiaries.' };
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { data: null, error: 'Please sign in to register beneficiaries.' };
    }

    let api = options?.connectedApi ?? null;
    if (!api) {
      options?.onProgress?.('Connecting Lace Midnight Preview wallet...');
      const connected = await connectMidnightWallet();
      if (!connected.snapshot.hasSufficientDust) {
        return {
          data: null,
          error: 'Insufficient tDUST in Lace Midnight Preview to fund transaction fees.',
        };
      }
      api = connected.api;
    }

    const shielded = await api.getShieldedAddresses();
    options?.onProgress?.('Generating zero-knowledge registration proof on server...');
    const prepRes = await fetchFn(`${MIDNIGHT_API_URL}/register/prepare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        campaignId,
        label: label?.trim() || undefined,
        entitlementId: entitlementId || undefined,
        coinPublicKey: shielded.shieldedCoinPublicKey,
        encryptionPublicKey: shielded.shieldedEncryptionPublicKey,
      }),
    });
    const prepBody = (await prepRes.json().catch(() => ({}))) as {
      ok?: boolean;
      operationId?: string;
      preBindingTxHex?: string;
      claimCode?: string;
      error?: string;
    };
    if (!prepRes.ok || !prepBody.ok || !prepBody.operationId || !prepBody.preBindingTxHex || !prepBody.claimCode) {
      return {
        data: null,
        error: prepBody.error || `Could not prepare registration proof (${prepRes.status}).`,
      };
    }

    options?.onProgress?.('Approve transaction funding in Lace Midnight...');
    const balanced = await api.balanceUnsealedTransaction(prepBody.preBindingTxHex, { payFees: true });
    options?.onProgress?.('Submitting Lace-funded registration to Midnight Preview...');
    await api.submitTransaction(balanced.tx);

    const rec = await pollReconcileWithBackoff(
      prepBody.operationId,
      balanced.tx,
      { label, entitlementId },
      fetchFn,
      options?.onProgress,
    );
    if (!rec.ok) {
      return {
        data: null,
        error: String(rec.body.error || `Registration reconciliation failed (${rec.status}).`),
      };
    }

    return {
      data: {
        id: String(rec.body.id || ''),
        claimCode: prepBody.claimCode,
        txId: String(rec.body.txId || ''),
        contractAddress: typeof rec.body.contractAddress === 'string' ? rec.body.contractAddress : undefined,
        contractVersion: rec.body.contractVersion === 'v2' ? 'v2' : undefined,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatMidnightWalletError(err) };
  }
}

export async function submitPublicClaimCodeWithLace(
  campaignId: string,
  claimCode: string,
  options?: {
    connectedApi?: ConnectedAPI | null;
    fetchFn?: typeof fetch;
    onProgress?: (msg: string) => void;
  },
): Promise<{
  ok: boolean;
  stage: PublicClaimStage;
  txId: string | null;
  message: string;
}> {
  const fetchFn = options?.fetchFn ?? fetch;
  const check = validateClaimCodeInput(campaignId, claimCode);
  if (!check.valid) {
    return {
      ok: false,
      stage: 'invalid-credential',
      txId: null,
      message: check.error || 'Invalid claim code.',
    };
  }

  try {
    let api = options?.connectedApi ?? null;
    if (!api) {
      options?.onProgress?.('Connecting Lace Midnight Preview wallet...');
      const connected = await connectMidnightWallet();
      if (!connected.snapshot.hasSufficientDust) {
        return {
          ok: false,
          stage: 'network-unavailable',
          txId: null,
          message: 'Insufficient tDUST in Lace Midnight Preview to fund claim fees.',
        };
      }
      api = connected.api;
    }

    const shielded = await api.getShieldedAddresses();
    options?.onProgress?.('Generating zero-knowledge eligibility proof on server...');
    const prepRes = await fetchFn(`${MIDNIGHT_API_URL}/claim/prepare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        campaignId: campaignId.trim(),
        claimCode: claimCode.trim(),
        coinPublicKey: shielded.shieldedCoinPublicKey,
        encryptionPublicKey: shielded.shieldedEncryptionPublicKey,
      }),
    });
    const prepBody = (await prepRes.json().catch(() => ({}))) as {
      ok?: boolean;
      operationId?: string;
      preBindingTxHex?: string;
      error?: string;
    };
    if (!prepRes.ok || !prepBody.ok || !prepBody.operationId || !prepBody.preBindingTxHex) {
      const classified = classifyClaimAidError(prepRes.status, prepBody.error || '');
      return {
        ok: false,
        stage: classified.stage,
        txId: null,
        message: classified.userMessage,
      };
    }

    options?.onProgress?.('Approve claim fee funding in Lace Midnight...');
    const balanced = await api.balanceUnsealedTransaction(prepBody.preBindingTxHex, { payFees: true });
    options?.onProgress?.('Submitting Lace-funded claim to Midnight Preview...');
    await api.submitTransaction(balanced.tx);

    const rec = await pollReconcileWithBackoff(
      prepBody.operationId,
      balanced.tx,
      {},
      fetchFn,
      options?.onProgress,
    );
    if (!rec.ok) {
      const classified = classifyClaimAidError(rec.status, String(rec.body.error || ''));
      return {
        ok: false,
        stage: classified.stage,
        txId: null,
        message: classified.userMessage,
      };
    }

    return {
      ok: true,
      stage: 'confirmed',
      txId: typeof rec.body.txId === 'string' ? rec.body.txId : null,
      message:
        'Eligibility verified privately on Midnight via Lace-assisted funding. This confirms first-time claim eligibility, not physical delivery.',
    };
  } catch (err) {
    return {
      ok: false,
      stage: 'network-unavailable',
      txId: null,
      message: formatMidnightWalletError(err),
    };
  }
}

export async function registerAnonymousBeneficiary(
  campaignId: string,
  label?: string,
  fetchFn: typeof fetch = fetch,
  entitlementId?: string,
): Promise<{ data: RegisteredBeneficiary | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'Sign in to an organization workspace to register beneficiaries.' };
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { data: null, error: 'Please sign in to register beneficiaries.' };
    }

    const response = await fetchFn(`${MIDNIGHT_API_URL}/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        campaignId,
        label: label?.trim() || undefined,
        entitlementId: entitlementId || undefined,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      id?: string;
      claimCode?: string;
      txId?: string;
      contractAddress?: string;
      contractVersion?: 'v1' | 'v2';
      error?: string;
    };
    if (!response.ok || !body.claimCode) {
      return {
        data: null,
        error: body.error || `Registration could not be completed (${response.status}).`,
      };
    }
    return {
      data: {
        id: String(body.id || ''),
        claimCode: body.claimCode,
        txId: String(body.txId || ''),
        contractAddress: body.contractAddress,
        contractVersion: body.contractVersion,
      },
      error: null,
    };
  } catch {
    return {
      data: null,
      error:
        'Could not reach the Midnight beneficiary service. Ensure the local/configured Midnight service is running.',
    };
  }
}

export async function previewBeneficiaryEntitlement(
  campaignId: string,
  claimCode: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ data: BeneficiaryEntitlementPreview | null; error: string | null }> {
  const check = validateClaimCodeInput(campaignId, claimCode);
  if (!check.valid) {
    return { data: null, error: check.error || 'Enter a valid 64-character claim code.' };
  }
  try {
    const response = await fetchFn(`${MIDNIGHT_API_URL}/entitlement/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId: campaignId.trim(), claimCode: claimCode.trim() }),
    });
    const body = (await response.json().catch(() => ({}))) as BeneficiaryEntitlementPreview & {
      error?: string;
    };
    if (!response.ok) {
      return { data: null, error: body.error || `Could not load entitlement (${response.status}).` };
    }
    return { data: body, error: null };
  } catch {
    return { data: null, error: 'Midnight beneficiary service is temporarily unavailable.' };
  }
}

export async function submitBeneficiaryAcknowledgement(
  input: {
    campaignId: string;
    claimCode: string;
    outcome: 'acknowledged' | 'discrepancy_reported';
    receivedItems: Array<{
      itemName: string;
      unit: string;
      assignedQuantity: number;
      deliveredQuantity: number;
      receivedQuantity: number;
    }>;
    privateNote?: string;
  },
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; idempotent?: boolean; error: string | null }> {
  const check = validateClaimCodeInput(input.campaignId, input.claimCode);
  if (!check.valid) {
    return { ok: false, error: check.error || 'Invalid claim code.' };
  }
  try {
    const response = await fetchFn(`${MIDNIGHT_API_URL}/entitlement/acknowledge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        campaignId: input.campaignId.trim(),
        claimCode: input.claimCode.trim(),
        outcome: input.outcome,
        receivedItems: input.receivedItems,
        privateNote: input.privateNote?.trim() || undefined,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      idempotent?: boolean;
      error?: string;
    };
    if (!response.ok || !body.ok) {
      return { ok: false, error: body.error || `Could not submit acknowledgement (${response.status}).` };
    }
    return { ok: true, idempotent: body.idempotent, error: null };
  } catch {
    return { ok: false, error: 'Midnight beneficiary service is temporarily unavailable.' };
  }
}

/**
 * Public (no login, no wallet): submits a one-time claim code to the Midnight Preview
 * commitment contract (`1bbdd860...`) for zero-knowledge eligibility & nullifier verification.
 */
export async function submitPublicClaimCode(
  campaignId: string,
  claimCode: string,
  fetchFn: typeof fetch = fetch,
): Promise<{
  ok: boolean;
  stage: PublicClaimStage;
  txId: string | null;
  message: string;
}> {
  const check = validateClaimCodeInput(campaignId, claimCode);
  if (!check.valid) {
    return {
      ok: false,
      stage: 'invalid-credential',
      txId: null,
      message: check.error || 'Invalid claim code.',
    };
  }

  try {
    const response = await fetchFn(`${MIDNIGHT_API_URL}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId: campaignId.trim(), claimCode: claimCode.trim() }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      txId?: string;
      message?: string;
      error?: string;
    };
    if (!response.ok) {
      const classified = classifyClaimAidError(response.status, body.error || '');
      return {
        ok: false,
        stage: classified.stage,
        txId: null,
        message: classified.userMessage,
      };
    }

    return {
      ok: true,
      stage: 'confirmed',
      txId: body.txId || null,
      message:
        body.message ||
        'Eligibility verified privately on Midnight. This confirms first-time claim eligibility, not physical delivery.',
    };
  } catch (err) {
    const classified = classifyClaimAidError(
      0,
      err instanceof Error ? err.message : 'Network error',
    );
    return {
      ok: false,
      stage: classified.stage,
      txId: null,
      message: classified.userMessage,
    };
  }
}

/**
 * Public: reads contract-wide anonymous registration and claim counters from `1bbdd860...`.
 * Note: these counters are contract-global across campaigns, not per-campaign.
 */
export async function fetchMidnightClaimContractStats(
  fetchFn: typeof fetch = fetch,
): Promise<{ data: MidnightClaimContractStats | null; error: string | null }> {
  try {
    const response = await fetchFn(`${MIDNIGHT_API_URL}/stats`);
    const body = (await response.json().catch(() => ({}))) as Partial<MidnightClaimContractStats> & {
      error?: string;
    };
    if (!response.ok || typeof body.registered !== 'number') {
      return {
        data: null,
        error: body.error || `Midnight claim stats unavailable (${response.status}).`,
      };
    }
    return {
      data: {
        network: String(body.network || 'preview'),
        contractAddress: String(
          body.contractAddress ||
            MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS ||
            MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
        ),
        contractVersion: body.contractVersion === 'v2' ? 'v2' : 'v1',
        registered: body.registered,
        claims: Number(body.claims) || 0,
        checkedAt: String(body.checkedAt || new Date().toISOString()),
      },
      error: null,
    };
  } catch {
    return { data: null, error: 'Midnight claim service is not connected.' };
  }
}

/**
 * Staff: fetches anonymous beneficiary commitments for the signed-in organization (RLS-scoped).
 * Degrades gracefully if the `beneficiary_commitments` migration has not been applied yet.
 */
export async function fetchBeneficiaryCommitments(
  campaignId?: string,
): Promise<{ data: BeneficiaryCommitment[]; error: string | null; tableMissing?: boolean }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  let query = supabase
    .from('beneficiary_commitments')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (campaignId && campaignId !== 'all') {
    query = query.eq('campaign_id', campaignId);
  }

  const { data, error } = await query;
  if (error) {
    const missing =
      error.message.includes('beneficiary_commitments') &&
      (error.message.includes('does not exist') || error.message.includes('schema cache'));
    return {
      data: [],
      error: missing ? null : error.message,
      tableMissing: missing,
    };
  }

  return {
    data: ((data ?? []) as any[]).map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      campaignId: r.campaign_id,
      commitment: r.commitment,
      label: r.label,
      status: r.status,
      txId: r.tx_id,
      createdAt: r.created_at,
      contractVersion: r.contract_version === 'v2' ? 'v2' : 'v1',
      contractAddress: r.contract_address ?? null,
      claimTxId: r.claim_tx_id ?? null,
      claimStatus: r.claim_status ?? 'unclaimed',
      distributionId: r.distribution_id ?? null,
    })),
    error: null,
  };
}

/**
 * Staff only: links an already-claimed Midnight Protocol B commitment to a recorded
 * physical aid distribution without exposing any beneficiary identity or claim code.
 */
export async function linkClaimToDistribution(
  commitmentId: string,
  distributionId: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Sign in to an organization workspace to link distributions.' };
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { ok: false, error: 'Please sign in to link distributions.' };
    }
    const response = await fetchFn(`${MIDNIGHT_API_URL}/distributions/from-claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ commitmentId, distributionId }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!response.ok || !body.ok) {
      return { ok: false, error: body.error || `Failed to link claim (${response.status}).` };
    }
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error: 'Could not reach the Midnight service to link this distribution.',
    };
  }
}

/**
 * Atomically records a physical aid distribution and marks the confirmed
 * beneficiary claim as fulfilled in a single database transaction.
 */
export async function fulfillClaimDistribution(input: {
  commitmentId: string;
  description: string;
  quantity: number;
  distributionDate: string;
  evidenceReference?: string;
  isPublicEvidence?: boolean;
}): Promise<{ ok: boolean; distributionId: string | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      distributionId: null,
      error: 'Sign in to an organization workspace to record claim handoffs.',
    };
  }
  const { data, error } = await supabase.rpc('fulfill_claim_distribution', {
    p_commitment_id: input.commitmentId,
    p_description: input.description.trim(),
    p_quantity: input.quantity,
    p_distribution_date: input.distributionDate,
    p_evidence_reference: input.evidenceReference?.trim() || null,
    p_is_public_evidence: Boolean(input.isPublicEvidence),
  });
  if (error) {
    return {
      ok: false,
      distributionId: null,
      error: error.message || 'Unable to record aid handoff.',
    };
  }
  const row = (data ?? {}) as { ok?: boolean; distribution_id?: string };
  if (!row.ok || !row.distribution_id) {
    return {
      ok: false,
      distributionId: null,
      error: 'Aid handoff transaction did not return a distribution record.',
    };
  }
  return { ok: true, distributionId: row.distribution_id, error: null };
}

/**
 * Resolves the authoritative target campaign for a distribution or claim-linked aid handoff.
 * When a claim commitment is selected, the target campaign MUST come exclusively from the
 * claim's own `campaignId` and never fall back to `campaigns[0]` or a caller default.
 */
export function resolveDistributionTargetCampaign(
  campaigns: ReadonlyArray<{ id: string }>,
  activeCommitment: Pick<BeneficiaryCommitment, 'campaignId'> | null,
  selectedCampaignId: string,
): {
  effectiveCampaignId: string;
  isClaimBound: boolean;
  error: string | null;
} {
  if (activeCommitment) {
    const boundId = activeCommitment.campaignId?.trim() || '';
    if (!boundId) {
      return {
        effectiveCampaignId: '',
        isClaimBound: false,
        error: 'Claim record is not bound to a campaign.',
      };
    }
    const exists = campaigns.some((c) => c.id === boundId);
    if (!exists) {
      return {
        effectiveCampaignId: boundId,
        isClaimBound: false,
        error: 'The campaign bound to this claim is not available in your workspace.',
      };
    }
    return {
      effectiveCampaignId: boundId,
      isClaimBound: true,
      error: null,
    };
  }

  const fallbackId =
    selectedCampaignId && campaigns.some((c) => c.id === selectedCampaignId)
      ? selectedCampaignId
      : campaigns[0]?.id || '';
  return {
    effectiveCampaignId: fallbackId,
    isClaimBound: true,
    error: null,
  };
}

/**
 * Resolves the authoritative linked distribution record for a fulfilled beneficiary commitment.
 * Never infers quantities from claim counts.
 */
export function resolveLinkedDistribution<
  T extends { id: string; campaignId: string },
>(commitment: Pick<BeneficiaryCommitment, 'campaignId' | 'distributionId'>, distributions: readonly T[]): T | null {
  if (!commitment.distributionId) {
    return null;
  }
  const match = distributions.find((d) => d.id === commitment.distributionId) ?? null;
  if (!match) {
    return null;
  }
  if (commitment.campaignId && match.campaignId !== commitment.campaignId) {
    return null;
  }
  return match;
}

/**
 * Separates campaign-bound commitments from unbound legacy records (e.g. `synthetic-v2-e2e` with `campaignId: null`).
 */
export function partitionBeneficiaryCommitments(
  commitments: readonly BeneficiaryCommitment[],
): {
  boundCommitments: BeneficiaryCommitment[];
  unboundLegacyCommitments: BeneficiaryCommitment[];
} {
  const boundCommitments: BeneficiaryCommitment[] = [];
  const unboundLegacyCommitments: BeneficiaryCommitment[] = [];
  for (const row of commitments) {
    if (row.campaignId && row.campaignId.trim()) {
      boundCommitments.push(row);
    } else {
      unboundLegacyCommitments.push(row);
    }
  }
  return { boundCommitments, unboundLegacyCommitments };
}
