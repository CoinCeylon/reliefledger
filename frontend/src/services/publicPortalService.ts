import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type {
  PublicCampaign,
  PublicCampaignDetail,
  PublicDistributionUpdate,
  PublicDonationSummary,
  PublicEvidenceItem,
  PublicPortalSummary,
  PublicSimulatedDonationResponse,
} from '../types/disasterFund';
import { formatDisplayDate, roundLkrValue } from '../utils/formatters';
import { mapDbReportAnchorRow } from './cardano/reportAnchorService';

function formatPublicDate(isoDate?: string | null): string {
  return formatDisplayDate(isoDate);
}

function mapPublicCampaign(row: any): PublicCampaign {
  const fundsReceived = roundLkrValue(Number(row.funds_received) || 0);
  const totalExpenses = roundLkrValue(Number(row.total_expenses) || 0);
  const remainingBalance = roundLkrValue(
    row.remaining_balance !== undefined
      ? Number(row.remaining_balance)
      : fundsReceived - totalExpenses,
  );

  return {
    id: row.id,
    name: row.name || 'Relief Campaign',
    location: row.location || 'Sri Lanka',
    description: row.description || '',
    organizationName: row.organization_name || 'Verified Relief Organisation',
    imageUrl: row.image_url || null,
    fundingTarget: roundLkrValue(Number(row.funding_target) || 0),
    fundsReceived,
    totalExpenses,
    remainingBalance,
    distributionProgress: Number(row.distribution_progress) || 0,
    reportedUnitsDistributed: Number(row.reported_units_distributed) || 0,
    donationCount: row.donation_count !== undefined ? Number(row.donation_count) : undefined,
    verifiedClaimCount:
      row.verified_claim_count !== undefined ? Number(row.verified_claim_count) : undefined,
    fulfilledClaimCount:
      row.fulfilled_claim_count !== undefined ? Number(row.fulfilled_claim_count) : undefined,
    status: row.status || 'Active',
    startDate: row.start_date ? formatPublicDate(row.start_date) : null,
    endDate: row.end_date ? formatPublicDate(row.end_date) : null,
    createdAt: formatPublicDate(row.created_at),
    cardanoReferenceId: row.cardano_reference_id || null,
    midnightPolicyId: row.midnight_policy_id || null,
    verificationSummary:
      row.verification_summary &&
      typeof row.verification_summary === 'object' &&
      row.verification_summary.cardano_tx_hash
        ? {
            status: row.verification_summary.status,
            reportVersion: Number(row.verification_summary.report_version) || 1,
            reportReference: String(row.verification_summary.report_reference || ''),
            cardanoTxHash: String(row.verification_summary.cardano_tx_hash).toLowerCase(),
            confirmations: Number(row.verification_summary.confirmations) || 0,
            submittedAt: String(row.verification_summary.submitted_at || ''),
            verifiedAt: row.verification_summary.verified_at
              ? String(row.verification_summary.verified_at)
              : null,
            hasLiveChanges: Boolean(row.verification_summary.has_live_changes),
          }
        : null,
  };
}

function mapPublicEvidence(row: any): PublicEvidenceItem {
  return {
    id: row.id,
    evidenceType: row.evidence_type || 'document',
    title: row.title || 'Approved Public Evidence',
    summary: row.summary || '',
    documentUrl: row.document_url || null,
    amount: row.amount !== null && row.amount !== undefined ? roundLkrValue(Number(row.amount)) : null,
    quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
    evidenceReference: row.evidence_reference || null,
    evidenceHash: row.evidence_hash || null,
    cardanoTxRef: row.cardano_tx_ref || null,
    approvalStatus: row.approval_status || 'Approved Public Evidence',
    submittedAt: formatPublicDate(row.submitted_at),
  };
}

function mapPublicDistribution(row: any): PublicDistributionUpdate {
  return {
    id: row.id,
    description: row.description || '',
    quantity: Number(row.quantity) || 0,
    distributionDate: formatPublicDate(row.distribution_date),
    evidenceReference: row.evidence_reference || null,
    midnightProofRef: row.midnight_proof_ref || null,
    cardanoTxRef: row.cardano_tx_ref || null,
  };
}

function mapPublicDonation(row: any): PublicDonationSummary {
  return {
    id: row.id,
    amount: roundLkrValue(Number(row.amount) || 0),
    currency: row.currency || 'LKR',
    donationReference: row.donation_reference || '',
    donationType: row.donation_type || 'Public Simulated',
    createdAt: formatPublicDate(row.created_at),
  };
}

function formatSupabaseRpcError(errorMessage: string): string {
  if (
    errorMessage.includes('PGRST202') ||
    errorMessage.includes('Could not find the function')
  ) {
    return 'Public portal database functions are not deployed yet. Apply supabase/migrations/20261201153000_public_transparency_portal.sql in the Supabase SQL Editor.';
  }
  return errorMessage;
}

/**
 * Fetches platform-wide public metrics strictly from published campaigns via Supabase RPC.
 */
export async function fetchPublicPortalSummary(): Promise<{
  data: PublicPortalSummary | null;
  error: string | null;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: 'Supabase environment variables are not configured.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('get_public_portal_summary');
    if (error) {
      return { data: null, error: formatSupabaseRpcError(error.message) };
    }

    return {
      data: {
        activeCampaigns: Number(data?.active_campaigns) || 0,
        totalPublishedCampaigns: Number(data?.total_published_campaigns) || 0,
        totalReportedDonations: roundLkrValue(Number(data?.total_reported_donations) || 0),
        totalReportedExpenses: roundLkrValue(Number(data?.total_reported_expenses) || 0),
        totalReportedDistributions: Number(data?.total_reported_distributions) || 0,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

/**
 * Fetches only published campaigns approved for public display via Supabase RPC.
 */
export async function fetchPublicCampaigns(): Promise<{
  data: PublicCampaign[];
  error: string | null;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: [],
      error: 'Supabase environment variables are not configured.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('get_public_campaigns');
    if (error) {
      return { data: [], error: formatSupabaseRpcError(error.message) };
    }

    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows.map(mapPublicCampaign),
      error: null,
    };
  } catch (err) {
    return { data: [], error: (err as Error).message };
  }
}

/**
 * Fetches a single published campaign with financial breakdown, approved public evidence,
 * approved distribution updates, and non-PII donation history.
 */
export async function fetchPublicCampaignDetail(campaignId: string): Promise<{
  data: PublicCampaignDetail | null;
  error: string | null;
  notFound?: boolean;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: 'Supabase environment variables are not configured.',
    };
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
  if (!isUuid) {
    return { data: null, error: 'Campaign not found.', notFound: true };
  }

  try {
    const { data, error } = await supabase.rpc('get_public_campaign_detail', {
      p_campaign_id: campaignId,
    });
    if (error) {
      return { data: null, error: formatSupabaseRpcError(error.message) };
    }

    if (!data || !data.campaign) {
      return { data: null, error: 'This campaign is either unpublished or does not exist.', notFound: true };
    }

    return {
      data: {
        campaign: mapPublicCampaign(data.campaign),
        approvedEvidence: Array.isArray(data.approved_evidence)
          ? data.approved_evidence.map(mapPublicEvidence)
          : [],
        publicDistributions: Array.isArray(data.public_distributions)
          ? data.public_distributions.map(mapPublicDistribution)
          : [],
        recentDonations: Array.isArray(data.recent_donations)
          ? data.recent_donations.map(mapPublicDonation)
          : [],
        reportAnchors: Array.isArray(data.report_anchors)
          ? data.report_anchors.map(mapDbReportAnchorRow)
          : [],
        procurementItems: Array.isArray(data.procurement_items)
          ? data.procurement_items.map((p: any) => ({
              id: p.id,
              itemName: p.item_name,
              category: p.category,
              unit: p.unit,
              purchasedQuantity: Number(p.purchased_quantity) || 0,
              unitPrice: Number(p.unit_price) || 0,
              totalCost: Number(p.total_cost) || 0,
              distributedQuantity: Number(p.distributed_quantity) || 0,
              remainingQuantity: Number(p.remaining_quantity) || 0,
              remainingValue: Number(p.remaining_value) || 0,
            }))
          : [],
        approvedInvoices: Array.isArray(data.approved_invoices)
          ? data.approved_invoices.map((d: any) => ({
              id: d.id,
              documentType: d.document_type,
              filename: d.filename,
              publicRedactedPath: d.public_redacted_path ?? null,
              publicSha256: d.public_sha256 ?? null,
              approvedAt: d.approved_at ? formatPublicDate(d.approved_at) : null,
            }))
          : [],
        accountabilitySummary: data.accountability_summary
          ? {
              procurementExpenditure: Number(data.accountability_summary.procurement_expenditure) || 0,
              nonProcurementExpenditure: Number(data.accountability_summary.non_procurement_expenditure) || 0,
              distributedAidValue: Number(data.accountability_summary.distributed_aid_value) || 0,
              remainingInventoryValue: Number(data.accountability_summary.remaining_inventory_value) || 0,
              registeredCredentials: Number(data.accountability_summary.registered_credentials) || 0,
              confirmedClaims: Number(data.accountability_summary.confirmed_claims) || 0,
              recordedHandoffs: Number(data.accountability_summary.recorded_handoffs) || 0,
              acknowledgedHandoffs: Number(data.accountability_summary.acknowledged_handoffs) || 0,
              reportedDiscrepancies: Number(data.accountability_summary.reported_discrepancies) || 0,
            }
          : undefined,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

/**
 * Records a simulated LKR donation on a published Active campaign via secure backend RPC.
 * Uses an idempotency key to prevent duplicate submissions.
 */
export async function submitPublicSimulatedDonation(
  campaignId: string,
  amount: number,
  idempotencyKey: string,
): Promise<{
  data: PublicSimulatedDonationResponse | null;
  error: string | null;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: 'Supabase environment variables are not configured.',
    };
  }

  const cleanAmount = roundLkrValue(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 100 || cleanAmount > 100000000) {
    return {
      data: null,
      error: 'Simulated donation amount must be between LKR 100 and LKR 100,000,000.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('submit_public_simulated_donation', {
      p_campaign_id: campaignId,
      p_amount: cleanAmount,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      return { data: null, error: formatSupabaseRpcError(error.message) };
    }

    if (!data || !data.donation) {
      return { data: null, error: 'Unexpected response from simulated donation service.' };
    }

    return {
      data: {
        duplicate: Boolean(data.duplicate),
        updatedFundsReceived: roundLkrValue(Number(data.updated_funds_received) || 0),
        donation: mapPublicDonation(data.donation),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}
