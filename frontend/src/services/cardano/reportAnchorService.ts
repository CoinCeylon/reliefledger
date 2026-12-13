import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type {
  ApprovedPublicReportSnapshot,
  PublicReportVerificationResult,
  ReportAnchorRecord,
} from '../../types/cardano';
import {
  evaluatePublicReportVerification,
  type PublicChainAnchorResponse,
  type ReportAnchorSourceInput,
} from './reportSnapshot';

export interface CampaignReportAnchorContext {
  source: ReportAnchorSourceInput;
  existingAnchors: ReportAnchorRecord[];
  nextReportVersion: number;
}

function formatMigrationHint(message: string): string {
  if (
    message.includes('PGRST202') ||
    message.includes('Could not find the function') ||
    message.includes('report_anchors')
  ) {
    return `${message} — Ensure supabase/migrations/20261202000000_report_hash_anchoring.sql has been applied to your Supabase project.`;
  }
  return message;
}

/**
 * Normalizes a database row from `public.report_anchors` / RPC projection into `ReportAnchorRecord`.
 */
export function mapDbReportAnchorRow(row: Record<string, any>): ReportAnchorRecord {
  return {
    id: String(row.id),
    campaignId: String(row.campaign_id),
    reportReference: String(row.report_reference),
    reportVersion: Number(row.report_version),
    schemaVersion: 'df-report-v1',
    snapshotJson: row.snapshot_json as ApprovedPublicReportSnapshot,
    canonicalJson: String(row.canonical_json),
    reportHash: String(row.report_hash).toLowerCase(),
    network: 'preprod',
    metadataLabel: Number(row.metadata_label ?? 100000),
    cardanoTxHash: row.cardano_tx_hash ? String(row.cardano_tx_hash).toLowerCase() : null,
    confirmationStatus: row.confirmation_status || 'submitted',
    confirmations: Number(row.confirmations ?? 0),
    blockHash: row.block_hash ? String(row.block_hash).toLowerCase() : null,
    blockHeight:
      row.block_height !== null && row.block_height !== undefined
        ? Number(row.block_height)
        : null,
    blockTimeUnix:
      row.block_time_unix !== null && row.block_time_unix !== undefined
        ? Number(row.block_time_unix)
        : null,
    submittedAt: String(row.submitted_at),
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
  };
}

/**
 * Fetches approved public source data and existing anchor history for a campaign
 * via authenticated NGO RPC `get_campaign_report_anchor_context`.
 */
export async function fetchCampaignReportAnchorContext(
  campaignId: string,
): Promise<CampaignReportAnchorContext> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured. Connect Supabase Auth to build real report anchors.');
  }

  const { data, error } = await supabase.rpc('get_campaign_report_anchor_context', {
    p_campaign_id: campaignId,
  });

  if (error) {
    throw new Error(formatMigrationHint(error.message));
  }

  if (!data || !data.campaign) {
    throw new Error('Campaign report context could not be loaded.');
  }

  const rawCampaign = data.campaign as Record<string, any>;

  const source: ReportAnchorSourceInput = {
    campaign: {
      id: String(rawCampaign.id),
      name: String(rawCampaign.name || ''),
      organizationName: String(rawCampaign.organization_name || 'Verified Relief Organisation'),
      location: String(rawCampaign.location || ''),
      description: String(rawCampaign.description || ''),
      fundingTarget: Number(rawCampaign.funding_target) || 0,
      fundsReceived: Number(rawCampaign.funds_received) || 0,
      totalExpenses: Number(rawCampaign.total_expenses) || 0,
      remainingBalance: Number(rawCampaign.remaining_balance) || 0,
      distributionProgress: Number(rawCampaign.distribution_progress) || 0,
      reportedUnitsDistributed: Number(rawCampaign.reported_units_distributed) || 0,
      donationCount: Number(rawCampaign.donation_count) || 0,
      status: String(rawCampaign.status || 'Active'),
      isPublished: Boolean(rawCampaign.is_published),
      startDate: rawCampaign.start_date ? String(rawCampaign.start_date) : null,
      endDate: rawCampaign.end_date ? String(rawCampaign.end_date) : null,
    },
    approvedEvidence: Array.isArray(data.approved_evidence)
      ? (data.approved_evidence as Record<string, any>[]).map((ev) => ({
          id: String(ev.id),
          evidenceType: String(ev.evidence_type),
          title: String(ev.title),
          summary: String(ev.summary),
          documentUrl: ev.document_url ? String(ev.document_url) : null,
          submittedAt: String(ev.submitted_at),
        }))
      : [],
    approvedExpenses: Array.isArray(data.approved_expenses)
      ? (data.approved_expenses as Record<string, any>[]).map((ex) => ({
          id: String(ex.id),
          category: String(ex.category),
          description: String(ex.description),
          amount: Number(ex.amount) || 0,
          evidenceReference: ex.evidence_reference ? String(ex.evidence_reference) : null,
          createdAt: String(ex.created_at),
        }))
      : [],
    approvedDistributions: Array.isArray(data.approved_distributions)
      ? (data.approved_distributions as Record<string, any>[]).map((ds) => ({
          id: String(ds.id),
          description: String(ds.description),
          quantity: Number(ds.quantity) || 0,
          distributionDate: String(ds.distribution_date),
          evidenceReference: ds.evidence_reference ? String(ds.evidence_reference) : null,
        }))
      : [],
  };

  const existingAnchors = Array.isArray(data.existing_anchors)
    ? (data.existing_anchors as Record<string, any>[]).map(mapDbReportAnchorRow)
    : [];

  return {
    source,
    existingAnchors,
    nextReportVersion: Number(data.next_report_version) || 1,
  };
}

/**
 * Atomically reserves a report version/reference and content hash in Supabase
 * BEFORE building/signing in Eternl, preventing concurrent duplicates or orphaned broadcasts.
 */
export async function reserveReportAnchor(params: {
  campaignId: string;
  reportVersion: number;
  reportReference: string;
  snapshotJson: ApprovedPublicReportSnapshot;
  canonicalJson: string;
  reportHash: string;
}): Promise<ReportAnchorRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase.rpc('reserve_report_anchor', {
    p_campaign_id: params.campaignId,
    p_report_version: params.reportVersion,
    p_report_reference: params.reportReference,
    p_snapshot_json: params.snapshotJson,
    p_canonical_json: params.canonicalJson,
    p_report_hash: params.reportHash,
  });

  if (error) {
    throw new Error(formatMigrationHint(error.message));
  }

  return mapDbReportAnchorRow(data as Record<string, any>);
}

/**
 * Attaches the submitted Cardano Preprod transaction hash to an active reservation
 * (`reserved` -> `submitted`). Never marks an anchor `confirmed` on submission.
 */
export async function attachReportAnchorTx(params: {
  anchorId: string;
  cardanoTxHash: string;
}): Promise<ReportAnchorRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase.rpc('attach_report_anchor_tx', {
    p_anchor_id: params.anchorId,
    p_cardano_tx_hash: params.cardanoTxHash,
  });

  if (error) {
    throw new Error(formatMigrationHint(error.message));
  }

  return mapDbReportAnchorRow(data as Record<string, any>);
}

/**
 * Cancels an unsubmitted reservation (`reserved` -> `cancelled`) when wallet
 * signing is rejected, fails before submission, or a stale lock is cleared.
 */
export async function cancelReportAnchorReservation(
  anchorId: string,
): Promise<ReportAnchorRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase.rpc('cancel_report_anchor_reservation', {
    p_anchor_id: anchorId,
  });

  if (error) {
    throw new Error(formatMigrationHint(error.message));
  }

  return mapDbReportAnchorRow(data as Record<string, any>);
}

/**
 * Persists a newly submitted report anchor (`confirmation_status = 'submitted'`).
 * Never marks an anchor `confirmed` at submission time.
 */
export async function recordReportAnchorSubmission(params: {
  campaignId: string;
  reportVersion: number;
  reportReference: string;
  snapshotJson: ApprovedPublicReportSnapshot;
  canonicalJson: string;
  reportHash: string;
  cardanoTxHash: string;
}): Promise<ReportAnchorRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase.rpc('record_report_anchor_submission', {
    p_campaign_id: params.campaignId,
    p_report_version: params.reportVersion,
    p_report_reference: params.reportReference,
    p_snapshot_json: params.snapshotJson,
    p_canonical_json: params.canonicalJson,
    p_report_hash: params.reportHash,
    p_cardano_tx_hash: params.cardanoTxHash,
  });

  if (error) {
    throw new Error(formatMigrationHint(error.message));
  }

  return mapDbReportAnchorRow(data as Record<string, any>);
}

/**
 * Persists independent on-chain verification details fetched from Koios Preprod.
 */
export async function updateReportAnchorVerification(params: {
  anchorId: string;
  confirmationStatus: 'submitted' | 'confirming' | 'confirmed' | 'failed';
  confirmations: number;
  blockHash: string | null;
  blockHeight: number | null;
  blockTimeUnix: number | null;
}): Promise<ReportAnchorRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase.rpc('update_report_anchor_verification', {
    p_anchor_id: params.anchorId,
    p_confirmation_status: params.confirmationStatus,
    p_confirmations: params.confirmations,
    p_block_hash: params.blockHash,
    p_block_height: params.blockHeight,
    p_block_time_unix: params.blockTimeUnix,
  });

  if (error) {
    throw new Error(formatMigrationHint(error.message));
  }

  return mapDbReportAnchorRow(data as Record<string, any>);
}

/**
 * Public Transparency Portal verification workflow:
 * 1. Recalculates canonical SHA-256 hash of the approved public snapshot locally
 * 2. Calls the read-only `cardano-public-verify` Edge Function (Koios Preprod)
 * 3. Compares recalculated hash, stored hash, and on-chain label 100000 metadata
 */
export async function verifyPublicReportAnchor(
  anchor: ReportAnchorRecord,
): Promise<PublicReportVerificationResult> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase client is not configured for live Preprod verification.');
  }
  if (!anchor.cardanoTxHash) {
    throw new Error('Report anchor does not have a submitted Cardano transaction hash yet.');
  }

  const { data, error } = await supabase.functions.invoke<PublicChainAnchorResponse>(
    'cardano-public-verify',
    {
      body: { txHash: anchor.cardanoTxHash },
    },
  );

  if (error || !data) {
    throw new Error(
      error?.message || 'Unable to query Cardano Preprod verification endpoint.',
    );
  }

  return evaluatePublicReportVerification({
    anchor,
    chainResult: data,
  });
}

/**
 * Returns all report anchors that have been submitted to Cardano Preprod and are
 * still awaiting independent Koios confirmation. Used to resume verification
 * across page reloads or reopening the Reports view.
 */
export function findPendingSubmittedAnchors(
  anchors: readonly ReportAnchorRecord[],
): ReportAnchorRecord[] {
  return anchors.filter(
    (a) => a.confirmationStatus === 'submitted' && Boolean(a.cardanoTxHash),
  );
}

/**
 * Returns true if an anchor prevents duplicate submission for the same report hash
 * (reserved, submitted, or independently confirmed — never cancelled).
 */
export function isActiveReportAnchor(anchor: ReportAnchorRecord): boolean {
  return anchor.confirmationStatus !== 'cancelled';
}
