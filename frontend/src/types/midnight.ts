export type MidnightConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'wrong-network'
  | 'insufficient-funds'
  | 'error';

export interface DetectedMidnightWallet {
  key: string;
  rdns: string;
  name: string;
  apiVersion: string;
  icon: string;
}

export interface MidnightWalletSnapshot {
  walletKey: string;
  walletName: string;
  rdns: string;
  apiVersion: string;
  networkId: string;
  isPreviewNetwork: boolean;
  shieldedAddress: string;
  shortAddress: string;
  unshieldedAddress: string | null;
  dustBalance: string;
  dustCap: string;
  hasSufficientDust: boolean;
  indexerUri: string;
}

export interface MidnightProofServerHealth {
  available: boolean;
  status: string;
  timestamp: string | null;
  error: string | null;
}

export interface SyntheticEligibilityInput {
  campaignId: string;
  policyId: string;
  syntheticBeneficiaryId: string;
  syntheticZoneCode: string;
  approvedZoneCode: string;
  eligibilityTier: number;
  maxEligibilityTier: number;
  usedNullifiers?: string[];
}

export type MidnightProofMode = 'local-synthetic-proof' | 'on-chain-verified';

export interface MidnightEligibilityProofResult {
  eligible: boolean;
  reason: string | null;
  proofMode: MidnightProofMode;
  proofReference: string;
  policyId: string;
  nullifierHex: string;
  proofServerHealthy: boolean;
  txStatus: 'local-only' | 'submitted' | 'confirmed' | 'failed';
  generatedAt: string;
}
