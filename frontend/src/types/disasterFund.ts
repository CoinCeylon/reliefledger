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
  name: string;
  location: string;
  description: string;
  fundingTarget: number;
  fundsReceived: number;
  amountSpent: number;
  /** Separate operational metric representing physical aid delivered (0–100%). */
  distributionProgress: number;
  status: CampaignStatus;
  createdAt: string;
  /** Optional future blockchain reference ID (null in frontend-only MVP). */
  cardanoReferenceId: string | null;
  /** Optional future privacy-policy reference for Midnight proofs (null in MVP). */
  midnightPolicyId: string | null;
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
  recordLabel: 'Demo record' | 'Sample activity' | 'PostgreSQL record';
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
