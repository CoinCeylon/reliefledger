import type { Campaign, DistributionRecord } from '../../types/disasterFund';
import {
  parseMidnightProofReference,
  type MidnightPublicVerificationResult,
} from './midnightPublicVerification';

export type ClaimFilterStatus = 'all' | 'confirmed' | 'local-only' | 'pending-or-invalid';

export interface BeneficiariesSummaryStats {
  totalEligibilityClaims: number;
  confirmedPreviewClaims: number;
  localOnlyClaims: number;
  pendingOrUnverifiedClaims: number;
  campaignsWithPolicy: number;
  totalCampaigns: number;
}

/**
 * Computes privacy-preserving claim statistics without ever equating
 * eligibility claim counts with unique human beneficiaries.
 */
export function computeBeneficiariesSummary(
  campaigns: Campaign[],
  distributions: DistributionRecord[],
  verifications: Record<string, MidnightPublicVerificationResult>,
): BeneficiariesSummaryStats {
  const claimDistributions = distributions.filter((d) => Boolean(d.midnightProofRef?.trim()));
  let confirmedPreviewClaims = 0;
  let localOnlyClaims = 0;
  let pendingOrUnverifiedClaims = 0;

  for (const dist of claimDistributions) {
    const parsed = parseMidnightProofReference(dist.midnightProofRef);
    const verified = verifications[dist.id];

    if (parsed.kind === 'local-only' || verified?.state === 'local-only') {
      localOnlyClaims += 1;
    } else if (verified?.state === 'confirmed') {
      confirmedPreviewClaims += 1;
    } else {
      pendingOrUnverifiedClaims += 1;
    }
  }

  return {
    totalEligibilityClaims: claimDistributions.length,
    confirmedPreviewClaims,
    localOnlyClaims,
    pendingOrUnverifiedClaims,
    campaignsWithPolicy: campaigns.filter((c) => Boolean(c.midnightPolicyId?.trim())).length,
    totalCampaigns: campaigns.length,
  };
}

/**
 * Filters eligibility claim distributions using only non-sensitive references
 * (campaign, description, evidence batch reference, or Midnight proof reference).
 */
export function filterEligibilityClaimDistributions(
  distributions: DistributionRecord[],
  verifications: Record<string, MidnightPublicVerificationResult>,
  options: {
    campaignId?: string;
    statusFilter?: ClaimFilterStatus;
    searchQuery?: string;
  },
): DistributionRecord[] {
  const q = (options.searchQuery || '').trim().toLowerCase();
  const campaignFilter = options.campaignId && options.campaignId !== 'all' ? options.campaignId : null;
  const statusFilter = options.statusFilter || 'all';

  return distributions.filter((dist) => {
    if (!dist.midnightProofRef?.trim()) {
      return false;
    }
    if (campaignFilter && dist.campaignId !== campaignFilter) {
      return false;
    }

    const parsed = parseMidnightProofReference(dist.midnightProofRef);
    const verified = verifications[dist.id];
    const isLocal = parsed.kind === 'local-only' || verified?.state === 'local-only';
    const isConfirmed = verified?.state === 'confirmed';

    if (statusFilter === 'confirmed' && !isConfirmed) return false;
    if (statusFilter === 'local-only' && !isLocal) return false;
    if (statusFilter === 'pending-or-invalid' && (isConfirmed || isLocal)) return false;

    if (!q) return true;

    const haystack = [
      dist.campaignName,
      dist.description,
      dist.evidenceReference || '',
      dist.midnightProofRef || '',
      verified?.txHash || '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}
