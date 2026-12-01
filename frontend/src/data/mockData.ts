import type {
  ActivityRecord,
  Campaign,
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
  registrationNote: 'Demo workspace · Fictional figures for UniHack 2026 MVP',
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

export const SAMPLE_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Demo environment active',
    detail:
      'All financial totals and campaign activities shown in this MVP are fictional demonstration figures.',
    timestamp: 'Just now',
    category: 'Demo record',
    unread: true,
  },
  {
    id: 'notif-2',
    title: 'Emergency Food Assistance at 72% distribution',
    detail:
      '25 food packages were logged in the latest sample aid distribution.',
    timestamp: 'Yesterday',
    category: 'Sample alert',
    unread: true,
  },
  {
    id: 'notif-3',
    title: 'Blockchain services in planned phase',
    detail:
      'Cardano transparency anchoring and Midnight privacy proofs will be connected in Phase 2.',
    timestamp: '24 Nov 2026',
    category: 'Demo record',
    unread: false,
  },
];

export interface PlaceholderModuleConfig {
  id: Exclude<NavSectionId, 'overview'>;
  title: string;
  subtitle: string;
  phaseLabel: string;
  summary: string;
  plannedCapabilities: string[];
  architectureNote: string;
}

export const PLACEHOLDER_MODULES: Record<
  Exclude<NavSectionId, 'overview'>,
  PlaceholderModuleConfig
> = {
  campaigns: {
    id: 'campaigns',
    title: 'Campaigns',
    subtitle: 'Full campaign lifecycle management and public transparency links',
    phaseLabel: 'Planned module · Not yet implemented',
    summary:
      'In this first MVP milestone, active campaigns can be created, searched, and inspected directly from the Overview dashboard. A dedicated campaign management directory with status workflows and evidence attachments will be built in the next phase.',
    plannedCapabilities: [
      'Filter and manage Draft, Active, Paused, and Completed relief campaigns.',
      'Attach campaign budgets, operational milestones, and regional relief plans.',
      'Generate a public transparency view URL backed by Cardano campaign references.',
    ],
    architectureNote:
      'Future Cardano integration: public campaign IDs and milestone hashes will be recorded via src/services/cardanoService.ts after backend validation.',
  },
  donations: {
    id: 'donations',
    title: 'Donations',
    subtitle: 'Simulated donation ledger and donor receipt tracking',
    phaseLabel: 'Planned module · Not yet implemented',
    summary:
      'This module will allow administrators to log simulated donations against specific campaigns and publish verifiable inflow totals without processing real money during the hackathon prototype.',
    plannedCapabilities: [
      'Record simulated donations with source category, LKR amount, and campaign allocation.',
      'Generate transparent inflow summaries per campaign for public reporting.',
      'Anchor donation event hashes to Cardano testnet for donor verification.',
    ],
    architectureNote:
      'No real payments are processed in the hackathon MVP. Donation events will follow: Form -> Backend validation -> Database -> Cardano reference.',
  },
  expenses: {
    id: 'expenses',
    title: 'Expenses',
    subtitle: 'Relief expenditure logging and invoice evidence hashes',
    phaseLabel: 'Planned module · Not yet implemented',
    summary:
      'The Expenses workspace will record relief procurement, logistics, and vendor disbursements alongside hashed supporting documents so donors can see where every rupee goes.',
    plannedCapabilities: [
      'Record campaign expenses by category (food, medical, shelter, logistics).',
      'Attach supporting receipts and compute SHA-256 evidence hashes.',
      'Automatically update campaign spent totals and available balances.',
    ],
    architectureNote:
      'Future Cardano integration: only document hashes and expense summaries will be anchored publicly; raw private vendor or beneficiary data stays off-chain.',
  },
  distributions: {
    id: 'distributions',
    title: 'Distributions',
    subtitle: 'Field aid dispatch milestones and delivery tracking',
    phaseLabel: 'Planned module · Not yet implemented',
    summary:
      'Track physical aid packages (food parcels, medical kits, shelter supplies) delivered to affected communities while keeping distribution progress clearly separate from financial spending.',
    plannedCapabilities: [
      'Log aid distribution batches by item type, package count, and district hub.',
      'Update campaign distribution progress independently from funding progress.',
      'Record distribution milestone summaries with clear transparency disclaimers.',
    ],
    architectureNote:
      'Transparency principle: blockchain records represent submitted organisation evidence, not independently verified physical deliveries.',
  },
  beneficiaries: {
    id: 'beneficiaries',
    title: 'Beneficiaries',
    subtitle: 'Privacy-preserving eligibility verification and duplicate-claim prevention',
    phaseLabel: 'Planned module · Privacy-by-design phase',
    summary:
      'Protecting vulnerable people is core to DisasterFund. Beneficiary identities will never be published on a public blockchain or exposed in donor dashboards.',
    plannedCapabilities: [
      'Register fictional beneficiary eligibility records privately in protected storage.',
      'Verify eligibility using Midnight zero-knowledge proofs without revealing personal details.',
      'Enforce campaign-specific duplicate-claim prevention anonymously.',
    ],
    architectureNote:
      'Strict privacy rule: beneficiary names, phone numbers, addresses, and private documents must NEVER be written to Cardano. Midnight proof integration is reserved for src/services/midnightService.ts.',
  },
  reports: {
    id: 'reports',
    title: 'Reports',
    subtitle: 'Public transparency pages and donor accountability exports',
    phaseLabel: 'Planned module · Not yet implemented',
    summary:
      'Generate donor-ready public campaign reports showing funds received, expenses, remaining balance, distribution progress, and verifiable testnet references.',
    plannedCapabilities: [
      'Preview and publish public transparency pages for each relief campaign.',
      'Export reconciled financial statements in LKR for NGO boards and CSR partners.',
      'Display Cardano transaction links alongside clear verification scope notes.',
    ],
    architectureNote:
      'Public reports will display aggregated counts and financial totals only, preserving complete beneficiary anonymity.',
  },
  settings: {
    id: 'settings',
    title: 'Settings',
    subtitle: 'Organisation profile, team permissions, and network configuration',
    phaseLabel: 'Planned module · Not yet implemented',
    summary:
      'Configure Hope Relief Foundation workspace preferences, role-based access controls, and future testnet service endpoints managed through the backend.',
    plannedCapabilities: [
      'Manage organisation profile details and administrator roles.',
      'Review privacy and transparency disclosure defaults.',
      'Inspect backend connection status for Cardano testnet and Midnight proof services.',
    ],
    architectureNote:
      'Security rule: private keys, wallet seed phrases, and signing credentials will never be stored or entered in frontend code.',
  },
};
