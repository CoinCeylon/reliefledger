import type { ReportAnchorRecord } from './cardano';

/**
 * Core domain types for the DisasterFund Organisation Dashboard MVP.
 * Designed so future Cardano (public transparency) and Midnight (private proofs)
 * metadata can attach cleanly without mixing blockchain logic into UI components.
 */

export type NavSectionId =
  | 'overview'
  | 'campaigns'
  | 'donations'
  | 'expenses'
  | 'distributions'
  | 'beneficiaries'
  | 'reports'
  | 'settings';

export type CampaignStatus = 'Active' | 'Paused' | 'Completed';

export interface Campaign {
  id: string;
  organizationId?: string;
  organizationName?: string;
  name: string;
  location: string;
  description: string;
  fundingTarget: number;
  fundsReceived: number;
  amountSpent: number;
  /** Separate operational metric representing physical aid delivered (0–100%). */
  distributionProgress: number;
  status: CampaignStatus;
  isPublished?: boolean;
  imageUrl?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  reportedUnitsDistributed?: number;
  createdAt: string;
  /** Optional future blockchain reference ID (null in frontend-only MVP). */
  cardanoReferenceId: string | null;
  /** Optional future privacy-policy reference for Midnight proofs (null in MVP). */
  midnightPolicyId: string | null;
}

export interface PublicPortalSummary {
  activeCampaigns: number;
  totalPublishedCampaigns: number;
  totalReportedDonations: number;
  totalReportedExpenses: number;
  totalReportedDistributions: number;
}

export interface PublicCampaignVerificationSummary {
  status: 'submitted' | 'confirming' | 'confirmed';
  reportVersion: number;
  reportReference: string;
  cardanoTxHash: string;
  confirmations: number;
  submittedAt: string;
  verifiedAt: string | null;
  hasLiveChanges: boolean;
}

export interface PublicCampaign {
  id: string;
  name: string;
  location: string;
  description: string;
  organizationName: string;
  imageUrl: string | null;
  fundingTarget: number;
  fundsReceived: number;
  totalExpenses: number;
  remainingBalance: number;
  distributionProgress: number;
  reportedUnitsDistributed: number;
  donationCount?: number;
  verifiedClaimCount?: number;
  fulfilledClaimCount?: number;
  status: CampaignStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  cardanoReferenceId: string | null;
  midnightPolicyId: string | null;
  verificationSummary?: PublicCampaignVerificationSummary | null;
}

export interface PublicEvidenceItem {
  id: string;
  evidenceType: 'receipt' | 'report' | 'photograph' | 'document' | 'blockchain';
  title: string;
  summary: string;
  documentUrl: string | null;
  amount: number | null;
  quantity: number | null;
  evidenceReference: string | null;
  evidenceHash: string | null;
  cardanoTxRef: string | null;
  approvalStatus: string;
  submittedAt: string;
}

export interface PublicDistributionUpdate {
  id: string;
  description: string;
  quantity: number;
  distributionDate: string;
  evidenceReference: string | null;
  midnightProofRef: string | null;
  cardanoTxRef: string | null;
}

export interface PublicDonationSummary {
  id: string;
  amount: number;
  currency: string;
  donationReference: string;
  donationType: string;
  createdAt: string;
}

export interface PublicProcurementItem {
  id: string;
  itemName: string;
  category: string;
  unit: string;
  purchasedQuantity: number;
  unitPrice: number;
  totalCost: number;
  distributedQuantity: number;
  remainingQuantity: number;
  remainingValue: number;
}

export interface PublicApprovedInvoice {
  id: string;
  documentType: string;
  filename: string;
  publicRedactedPath: string | null;
  publicSha256: string | null;
  approvedAt: string | null;
}

export interface PublicAccountabilitySummary {
  procurementExpenditure: number;
  nonProcurementExpenditure: number;
  distributedAidValue: number;
  remainingInventoryValue: number;
  registeredCredentials: number;
  confirmedClaims: number;
  recordedHandoffs: number;
  acknowledgedHandoffs: number;
  reportedDiscrepancies: number;
}

export interface PublicCampaignDetail {
  campaign: PublicCampaign;
  approvedEvidence: PublicEvidenceItem[];
  publicDistributions: PublicDistributionUpdate[];
  recentDonations: PublicDonationSummary[];
  reportAnchors?: ReportAnchorRecord[];
  procurementItems?: PublicProcurementItem[];
  approvedInvoices?: PublicApprovedInvoice[];
  accountabilitySummary?: PublicAccountabilitySummary;
}

export interface PublicSimulatedDonationResponse {
  duplicate: boolean;
  updatedFundsReceived: number;
  donation: PublicDonationSummary;
}

export interface DonationRecord {
  id: string;
  campaignId: string;
  campaignName: string;
  amount: number;
  currency: string;
  donationReference: string;
  donationType: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  campaignId: string;
  campaignName: string;
  description: string;
  amount: number;
  category: string;
  evidenceReference?: string | null;
  createdAt: string;
}

export interface DistributionRecord {
  id: string;
  campaignId: string;
  campaignName: string;
  description: string;
  quantity: number;
  distributionDate: string;
  evidenceReference?: string | null;
  isPublicEvidence?: boolean;
  midnightProofRef?: string | null;
  createdAt: string;
}

export interface NewDonationInput {
  campaignId: string;
  amount: string;
  donationReference?: string;
  donationType?: string;
}

export interface NewExpenseInput {
  campaignId: string;
  description: string;
  amount: string;
  category: string;
  evidenceReference?: string;
}

export interface NewDistributionInput {
  campaignId: string;
  description: string;
  quantity: string;
  distributionDate: string;
  newDistributionProgress: string;
  evidenceReference?: string;
}

export type ActivityType =
  | 'donation'
  | 'expense'
  | 'distribution'
  | 'campaign';

export interface ActivityRecord {
  id: string;
  type: ActivityType;
  title: string;
  description: string;
  /** Numeric LKR value when the activity involves funds. */
  amountLkr?: number;
  /** Non-monetary quantity label when the activity involves physical aid. */
  quantityLabel?: string;
  campaignName: string;
  timestamp: string;
  recordLabel: 'Demo record' | 'Sample activity' | 'Verified record';
}

export interface OrganisationProfile {
  name: string;
  administratorName: string;
  administratorRole: string;
  administratorInitials: string;
  registrationNote: string;
}

export interface DashboardSummary {
  totalFundsReceived: number;
  totalExpenses: number;
  availableBalance: number;
  activeCampaignCount: number;
  totalFundingTarget: number;
  overallFundingPercentage: number;
  expenseUtilizationPercentage: number;
}

export interface NewCampaignInput {
  name: string;
  location: string;
  fundingTarget: string;
  description: string;
}

export interface CampaignValidationErrors {
  name?: string;
  location?: string;
  fundingTarget?: string;
  description?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  category: 'Sample alert' | 'Demo record';
  unread: boolean;
}
