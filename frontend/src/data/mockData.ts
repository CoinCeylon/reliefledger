import type {
  ActivityRecord,
  Campaign,
  DistributionRecord,
  DonationRecord,
  ExpenseRecord,
  NavSectionId,
  NotificationItem,
  OrganisationProfile,
} from '../types/disasterFund';

/**
 * Fictional demonstration data for DisasterFund MVP (Organisation Dashboard).
 * Notice: No real beneficiary personal information, no real payment data,
 * and no real blockchain transaction hashes are used in this phase.
 */

export const ORGANISATION_PROFILE: OrganisationProfile = {
  name: 'Hope Relief Foundation',
  administratorName: 'Demo Administrator',
  administratorRole: 'Operations Coordinator',
  administratorInitials: 'HR',
  registrationNote: 'Demo workspace · Sample relief figures',
};

export const INITIAL_CAMPAIGNS: Campaign[] = [
  {
    id: 'cmp-flood-central',
    name: 'Flood Relief – Central Province',
    location: 'Central Province, Sri Lanka',
    description:
      'Emergency shelter support, safe drinking water, and dry-ration kits for families affected by monsoon flooding across Kandy, Matale, and Nuwara Eliya districts.',
    fundingTarget: 1500000,
    fundsReceived: 1100000,
    amountSpent: 450000,
    distributionProgress: 65,
    status: 'Active',
    createdAt: '12 Nov 2026',
    cardanoReferenceId: null,
    midnightPolicyId: null,
  },
  {
    id: 'cmp-food-northern',
    name: 'Emergency Food Assistance',
    location: 'Northern Province, Sri Lanka',
    description:
      'Weekly staple food packs and infant nutrition parcels distributed through verified community centres in Kilinochchi and Mullaitivu districts.',
    fundingTarget: 800000,
    fundsReceived: 650000,
    amountSpent: 400000,
    distributionProgress: 72,
    status: 'Active',
    createdAt: '18 Nov 2026',
    cardanoReferenceId: null,
    midnightPolicyId: null,
  },
  {
    id: 'cmp-medical-eastern',
    name: 'Essential Medical Supplies',
    location: 'Eastern Province, Sri Lanka',
    description:
      'First-aid kits, water purification tablets, and primary healthcare supplies restocked for mobile relief clinics serving Batticaloa and Ampara.',
    fundingTarget: 1000000,
    fundsReceived: 700000,
    amountSpent: 275000,
    distributionProgress: 38,
    status: 'Active',
    createdAt: '24 Nov 2026',
    cardanoReferenceId: null,
    midnightPolicyId: null,
  },
];

export const INITIAL_ACTIVITIES: ActivityRecord[] = [
  {
    id: 'act-1',
    type: 'donation',
    title: 'Donation recorded',
    description: 'Simulated corporate CSR contribution allocated to flood response.',
    amountLkr: 50000,
    campaignName: 'Flood Relief – Central Province',
    timestamp: 'Today, 09:15 AM',
    recordLabel: 'Demo record',
  },
  {
    id: 'act-2',
    type: 'expense',
    title: 'Expense recorded',
    description: 'Local transport and dry-ration packaging invoice logged.',
    amountLkr: 15000,
    campaignName: 'Emergency Food Assistance',
    timestamp: 'Yesterday, 04:40 PM',
    recordLabel: 'Demo record',
  },
  {
    id: 'act-3',
    type: 'distribution',
    title: 'Aid distribution recorded',
    description: 'Field dispatch completed at community relief hub (no personal data stored publicly).',
    quantityLabel: '25 food packages',
    campaignName: 'Emergency Food Assistance',
    timestamp: 'Yesterday, 02:10 PM',
    recordLabel: 'Sample activity',
  },
  {
    id: 'act-4',
    type: 'campaign',
    title: 'Campaign created',
    description: 'Relief campaign opened with a funding target of LKR 1,000,000.',
    amountLkr: 1000000,
    campaignName: 'Essential Medical Supplies',
    timestamp: '24 Nov 2026, 10:05 AM',
    recordLabel: 'Sample activity',
  },
];

export const INITIAL_DONATIONS: DonationRecord[] = [
  {
    id: 'don-demo-1',
    campaignId: 'cmp-flood-central',
    campaignName: 'Flood Relief – Central Province',
    amount: 1100000,
    currency: 'LKR',
    donationReference: 'DEMO-CSR-2026-01',
    donationType: 'Simulated',
    createdAt: '2026-11-12T09:15:00Z',
  },
  {
    id: 'don-demo-2',
    campaignId: 'cmp-food-northern',
    campaignName: 'Emergency Food Assistance',
    amount: 650000,
    currency: 'LKR',
    donationReference: 'DEMO-PUB-2026-02',
    donationType: 'Simulated',
    createdAt: '2026-11-18T11:30:00Z',
  },
  {
    id: 'don-demo-3',
    campaignId: 'cmp-medical-eastern',
    campaignName: 'Essential Medical Supplies',
    amount: 700000,
    currency: 'LKR',
    donationReference: 'DEMO-GRANT-2026-03',
    donationType: 'Simulated',
    createdAt: '2026-11-24T14:00:00Z',
  },
];

export const INITIAL_EXPENSES: ExpenseRecord[] = [
  {
    id: 'exp-demo-1',
    campaignId: 'cmp-flood-central',
    campaignName: 'Flood Relief – Central Province',
    description: 'Emergency shelter tarpaulins and drinking water procurement',
    amount: 450000,
    category: 'Shelter & Water',
    evidenceReference: 'INV-DEMO-101',
    createdAt: '2026-11-14T10:00:00Z',
  },
  {
    id: 'exp-demo-2',
    campaignId: 'cmp-food-northern',
    campaignName: 'Emergency Food Assistance',
    description: 'Staple food packs and logistics invoice',
    amount: 400000,
    category: 'Food & Logistics',
    evidenceReference: 'INV-DEMO-102',
    createdAt: '2026-11-20T16:40:00Z',
  },
  {
    id: 'exp-demo-3',
    campaignId: 'cmp-medical-eastern',
    campaignName: 'Essential Medical Supplies',
    description: 'First-aid kits and water purification tablets',
    amount: 275000,
    category: 'Medical Supplies',
    evidenceReference: 'INV-DEMO-103',
    createdAt: '2026-11-25T13:20:00Z',
  },
];

export const INITIAL_DISTRIBUTIONS: DistributionRecord[] = [
  {
    id: 'dist-demo-1',
    campaignId: 'cmp-food-northern',
    campaignName: 'Emergency Food Assistance',
    description: 'Dry-ration family food packs distributed at community hub',
    quantity: 25,
    distributionDate: '2026-11-21',
    evidenceReference: 'DIST-DEMO-001',
    createdAt: '2026-11-21T14:10:00Z',
  },
];

export const SAMPLE_NOTIFICATIONS: NotificationItem[] = [];
