/**
 * DisasterFund — Cardano anchoring client
 *
 * The browser NEVER holds a wallet or signs anything. It only asks the
 * cardano-anchor backend (see /cardano-anchor) to do it:
 *
 *   NGO staff clicks "Anchor on Cardano"
 *     -> POST {VITE_ANCHOR_API_URL}/anchor   (with the staff member's Supabase token)
 *     -> backend hashes the record, writes the hash to Cardano Preprod,
 *        saves the transaction reference in the database
 *
 *   Anyone (public portal) clicks "Verify"
 *     -> GET {VITE_ANCHOR_API_URL}/verify/:anchorId
 *     -> backend re-hashes the database record and compares it with what is on-chain
 *
 * Privacy rule: only a SHA-256 hash and ids go on-chain. Never beneficiary data.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase';

const ANCHOR_API_URL = (
  (import.meta.env.VITE_ANCHOR_API_URL as string | undefined) || 'http://localhost:8787'
).replace(/\/+$/, '');

export type AnchorRecordType = 'donation' | 'expense' | 'distribution';

export interface ChainAnchor {
  id: string;
  recordType: AnchorRecordType;
  recordId: string;
  payloadHash: string;
  cardanoTxHash: string;
  network: string;
  status: 'submitted' | 'confirmed';
  anchoredAt: string;
  explorerUrl: string;
}

export type VerifyVerdict =
  | 'verified' // record unchanged AND same hash found on Cardano
  | 'pending_confirmation' // transaction not on-chain yet (wait ~1 minute)
  | 'record_changed' // database record no longer matches the anchored hash
  | 'record_missing'
  | 'chain_mismatch';

export interface VerifyResult {
  verdict: VerifyVerdict;
  anchorId: string;
  recordType: AnchorRecordType;
  anchoredHash: string;
  recomputedHash: string | null;
  recordUnchanged: boolean;
  onChain: { found: boolean; matches: boolean };
  status: 'submitted' | 'confirmed';
  cardanoTxHash: string;
  network: string;
  explorerUrl: string;
  checkedAt: string;
}

/** Staff only: anchor one donation / expense / distribution on Cardano. */
export async function anchorRecord(
  recordType: AnchorRecordType,
  recordId: string,
): Promise<{ data: ChainAnchor | null; alreadyAnchored: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, alreadyAnchored: false, error: 'Supabase is not configured.' };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { data: null, alreadyAnchored: false, error: 'Please sign in to anchor records.' };
    }

    const response = await fetch(`${ANCHOR_API_URL}/anchor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ recordType, recordId }),
    });
    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        data: null,
        alreadyAnchored: false,
        error: body.error || `Anchoring failed (${response.status}).`,
      };
    }
    return { data: body.anchor as ChainAnchor, alreadyAnchored: Boolean(body.alreadyAnchored), error: null };
  } catch {
    return {
      data: null,
      alreadyAnchored: false,
      error: 'Could not reach the Cardano anchor service. Is it running?',
    };
  }
}

/** Public: list anchors of a published campaign (read-only database function). */
export async function fetchPublicChainAnchors(
  campaignId: string,
): Promise<{ data: ChainAnchor[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: [], error: null };

  const { data, error } = await supabase.rpc('get_public_chain_anchors', { p_campaign_id: campaignId });
  if (error) return { data: [], error: error.message };

  const rows = (Array.isArray(data) ? data : []) as any[];
  return { data: rows.map(mapAnchorRow), error: null };
}

/**
 * Staff: which of these records are already anchored? (Row Level Security only
 * returns anchors of campaigns the signed-in user belongs to.)
 */
export async function fetchRecordAnchors(
  recordType: AnchorRecordType,
  recordIds: string[],
): Promise<{ data: ChainAnchor[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase || recordIds.length === 0) return { data: [], error: null };

  const found: ChainAnchor[] = [];
  const CHUNK = 100; // keeps the request URL short
  for (let i = 0; i < recordIds.length; i += CHUNK) {
    const { data, error } = await supabase
      .from('chain_anchors')
      .select('*')
      .eq('record_type', recordType)
      .in('record_id', recordIds.slice(i, i + CHUNK));
    if (error) return { data: found, error: error.message };
    found.push(...((data ?? []) as any[]).map(mapAnchorRow));
  }
  return { data: found, error: null };
}

function mapAnchorRow(a: any): ChainAnchor {
  return {
    id: a.id,
    recordType: a.record_type,
    recordId: a.record_id,
    payloadHash: a.payload_hash,
    cardanoTxHash: a.cardano_tx_hash,
    network: a.network,
    status: a.status,
    anchoredAt: a.anchored_at,
    explorerUrl: explorerUrlFor(a.network, a.cardano_tx_hash),
  };
}

/** Public: re-check one anchor against the database AND the Cardano chain. */
export async function verifyAnchor(
  anchorId: string,
): Promise<{ data: VerifyResult | null; error: string | null }> {
  try {
    const response = await fetch(`${ANCHOR_API_URL}/verify/${encodeURIComponent(anchorId)}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { data: null, error: body.error || `Verification failed (${response.status}).` };
    return { data: body as VerifyResult, error: null };
  } catch {
    return { data: null, error: 'Could not reach the Cardano anchor service.' };
  }
}

export function explorerUrlFor(network: string, txHash: string): string {
  const host = network === 'mainnet' ? 'cardanoscan.io' : `${network}.cardanoscan.io`;
  return `https://${host}/transaction/${txHash}`;
}

/** Plain-English text for each verification result, ready for the UI. */
export function describeVerdict(verdict: VerifyVerdict): string {
  switch (verdict) {
    case 'verified':
      return 'Verified: the record is unchanged and its fingerprint is on the Cardano blockchain.';
    case 'pending_confirmation':
      return 'Submitted to Cardano and waiting for confirmation. Check again in about a minute.';
    case 'record_changed':
      return 'Warning: this record was changed after it was anchored.';
    case 'record_missing':
      return 'Warning: the anchored record no longer exists in the database.';
    case 'chain_mismatch':
      return 'Warning: the hash on the blockchain does not match the anchored hash.';
  }
}
