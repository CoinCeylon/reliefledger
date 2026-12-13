/**
 * Domain types for Cardano wallet connection (Milestone 1) and
 * Preprod metadata-only test transaction construction/verification (Milestone 2B).
 */

export type WalletConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'wrong-network'
  | 'error';

export type CardanoNetworkKind = 'preprod-testnet' | 'mainnet' | 'unknown';

export interface DetectedCardanoWallet {
  id: string;
  name: string;
  icon?: string;
  version?: string;
}

export interface CardanoNetworkInfo {
  kind: CardanoNetworkKind;
  networkId: number | null;
  label: string;
  isAllowedForPreprod: boolean;
  details: string;
}

export interface CardanoWalletSnapshot {
  providerId: 'eternl';
  providerLabel: string;
  address: string;
  shortAddress: string;
  network: CardanoNetworkInfo;
  balanceLovelace: string | null;
  balanceAda: string | null;
  balanceUnavailableReason: string | null;
  lastSyncedAt: string;
}

export type TxLifecycleStatus =
  | 'idle'
  | 'building'
  | 'built'
  | 'awaiting_signature'
  | 'signed'
  | 'submitted'
  | 'confirming'
  | 'confirmed'
  | 'failed'
  | 'cancelled';

export interface BuiltMetadataTestTx {
  unsignedTxHex: string;
  metadataLabel: number;
  metadataPayload: Record<string, string>;
  changeAddress: string;
  inputCount: number;
  outputCount: number;
  finalFeeLovelace: string;
  finalFeeAda: string;
  preliminaryFeeEstimateLovelace: string;
  preliminaryFeeEstimateAda: string;
  txSizeBytes: number;
  maxTxSizeBytes: number;
  epoch: number;
}

export interface PreprodTxVerificationResult {
  status: 'submitted' | 'confirming' | 'confirmed';
  txHash: string;
  foundOnChain: boolean;
  blockHash: string | null;
  blockHeight: number | null;
  blockTimeUnix: number | null;
  confirmations: number;
  confirmationThreshold: number;
  explorerUrl: string;
  metadata?: Record<string, unknown> | null;
}

export interface ApprovedPublicEvidenceSnapshot {
  id: string;
  evidenceType: string;
  title: string;
  summary: string;
  documentUrl: string | null;
  submittedAt: string;
}

export interface ApprovedPublicExpenseSnapshot {
  id: string;
  category: string;
  description: string;
  amount: number;
  evidenceReference: string | null;
  createdAt: string;
}

export interface ApprovedPublicDistributionSnapshot {
  id: string;
  description: string;
  quantity: number;
  distributionDate: string;
  evidenceReference: string | null;
}

export interface ApprovedPublicReportSnapshot {
  schemaVersion: 'df-report-v1';
  reportReference: string;
  campaignId: string;
  reportVersion: number;
  campaign: {
    name: string;
    organizationName: string;
    location: string;
    description: string;
    status: string;
    isPublished: true;
    startDate: string | null;
    endDate: string | null;
  };
  financials: {
    currency: 'LKR';
    fundingTarget: number;
    fundsReceived: number;
    totalExpenses: number;
    remainingBalance: number;
    donationCount: number;
    distributionProgress: number;
    reportedUnitsDistributed: number;
  };
  approvedEvidence: ApprovedPublicEvidenceSnapshot[];
  approvedExpenses: ApprovedPublicExpenseSnapshot[];
  approvedDistributions: ApprovedPublicDistributionSnapshot[];
}

export interface ReportAnchorMetadataPayload {
  [key: string]: string;
  app: 'DisasterFund';
  schema: 'df-report-v1';
  network: 'preprod';
  event: 'report_anchor';
  reference: string;
  report_hash: string;
}

export type ReportAnchorConfirmationStatus =
  | 'reserved'
  | 'submitted'
  | 'confirming'
  | 'confirmed'
  | 'failed'
  | 'cancelled';

export interface ReportAnchorRecord {
  id: string;
  campaignId: string;
  reportReference: string;
  reportVersion: number;
  schemaVersion: 'df-report-v1';
  snapshotJson: ApprovedPublicReportSnapshot;
  canonicalJson: string;
  reportHash: string;
  network: 'preprod';
  metadataLabel: number;
  cardanoTxHash: string | null;
  confirmationStatus: ReportAnchorConfirmationStatus;
  confirmations: number;
  blockHash: string | null;
  blockHeight: number | null;
  blockTimeUnix: number | null;
  submittedAt: string;
  verifiedAt: string | null;
}

export type PublicReportVerificationOutcome =
  | 'verified'
  | 'hash_matches_unconfirmed'
  | 'content_changed'
  | 'tx_not_found_or_unconfirmed'
  | 'metadata_mismatch'
  | 'error';

export interface PublicReportVerificationResult {
  outcome: PublicReportVerificationOutcome;
  hashMatches: boolean;
  transactionConfirmed: boolean;
  recalculatedHash: string;
  storedHash: string;
  onChainHash: string | null;
  onChainReference: string | null;
  confirmations: number;
  blockHeight: number | null;
  blockTimeUnix: number | null;
  explorerUrl: string;
  summary: string;
  scopeCaveat: string;
}
