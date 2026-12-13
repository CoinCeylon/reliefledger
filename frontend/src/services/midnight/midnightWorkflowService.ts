import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import type { MidnightWalletSnapshot } from '../../types/midnight';
import {
  checkMidnightProofServerHealth,
  DEFAULT_MIDNIGHT_PROOF_SERVER_URL,
} from './midnightEligibilityService';
import {
  buildCampaignPolicyLabel,
  clearPendingClaimReconciliation,
  clearPendingPolicyReconciliation,
  DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS,
  savePendingClaimReconciliation,
  savePendingPolicyReconciliation,
  verifyPolicyBelongsToCampaign,
  type StorageLike,
} from './midnightReconciliationService';
import {
  connectMidnightWallet,
  formatMidnightWalletError,
} from './midnightWalletService';
import type { MidnightOnChainClaimResult } from './midnightDeployService';

export type LiveClaimStage =
  | 'idle'
  | 'checking-environment'
  | 'awaiting-wallet-approval'
  | 'submitting-preview'
  | 'confirmed-pending-db'
  | 'completed'
  | 'failed';

export interface MidnightWorkflowDeps {
  connectWallet?: () => Promise<{ api: ConnectedAPI; snapshot: MidnightWalletSnapshot }>;
  checkProofServer?: () => Promise<{ available: boolean; error: string | null }>;
  registerPolicyOnPreview?: (params: {
    connectedApi: ConnectedAPI;
    contractAddress: string;
    policyLabel: string;
    approvedZoneLabel: string;
    maxTier: number;
    organizerSecretSeed: string;
  }) => Promise<{ txId: string; policyIdHex: string; blockHeight: number | null }>;
  submitClaimOnPreview?: (params: {
    connectedApi: ConnectedAPI;
    contractAddress: string;
    policyLabel: string;
    syntheticBeneficiaryId: string;
    syntheticZoneLabel: string;
    tier: number;
    organizerSecretSeed?: string;
  }) => Promise<MidnightOnChainClaimResult>;
  storage?: StorageLike | null;
}

export async function runLiveMidnightClaimWorkflow(params: {
  campaignId: string;
  existingPolicyId?: string | null;
  contractAddress?: string;
  syntheticBeneficiaryId: string;
  syntheticZoneCode: string;
  approvedZoneCode: string;
  eligibilityTier: number;
  maxEligibilityTier: number;
  description: string;
  quantity: number;
  distributionDate: string;
  evidenceReference?: string;
  newDistributionProgress?: number;
  isPublicEvidence: boolean;
  persistDistribution: (proofRef: string) => Promise<void>;
  onStageChange?: (stage: LiveClaimStage, message: string) => void;
  deps?: MidnightWorkflowDeps;
}): Promise<{
  claimResult: MidnightOnChainClaimResult;
  persisted: boolean;
  dbError: string | null;
}> {
  const contractAddress =
    params.contractAddress?.trim() || DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS;
  const policyLabel =
    params.existingPolicyId?.trim() || buildCampaignPolicyLabel(params.campaignId);

  const policyCheck = verifyPolicyBelongsToCampaign(params.campaignId, policyLabel);
  if (!policyCheck.valid) {
    throw new Error(policyCheck.reason || 'Campaign Midnight policy mismatch.');
  }

  if (!params.syntheticBeneficiaryId.trim() || !params.syntheticZoneCode.trim()) {
    throw new Error('Synthetic beneficiary ID and zone code are required.');
  }
  if (
    !Number.isFinite(params.eligibilityTier) ||
    !Number.isFinite(params.maxEligibilityTier) ||
    params.eligibilityTier < 1 ||
    params.eligibilityTier > params.maxEligibilityTier
  ) {
    throw new Error(
      `Eligibility tier (${params.eligibilityTier}) exceeds campaign maximum (${params.maxEligibilityTier}).`,
    );
  }
  if (params.syntheticZoneCode.trim() !== params.approvedZoneCode.trim()) {
    throw new Error(
      `Beneficiary zone "${params.syntheticZoneCode}" does not match approved zone "${params.approvedZoneCode}".`,
    );
  }

  params.onStageChange?.(
    'checking-environment',
    `Checking local ZK proof server (${DEFAULT_MIDNIGHT_PROOF_SERVER_URL}) and Lace Midnight Preview...`,
  );

  const checkServer = params.deps?.checkProofServer ?? checkMidnightProofServerHealth;
  const serverHealth = await checkServer();
  if (!serverHealth.available) {
    throw new Error(
      `Midnight Proof Server is unavailable (${serverHealth.error || 'offline'}). Ensure Docker container disasterfund-midnight-proof-server is running on port 6300.`,
    );
  }

  const connect = params.deps?.connectWallet ?? (() => connectMidnightWallet());
  let api: ConnectedAPI;
  let snapshot: MidnightWalletSnapshot;
  try {
    const connected = await connect();
    api = connected.api;
    snapshot = connected.snapshot;
  } catch (err) {
    throw new Error(formatMidnightWalletError(err));
  }

  if (!snapshot.isPreviewNetwork) {
    throw new Error(
      `Wrong Midnight network "${snapshot.networkId}". Switch Lace Midnight to "preview".`,
    );
  }
  if (!snapshot.hasSufficientDust) {
    throw new Error(
      'Insufficient tDUST balance in Lace Midnight Preview. Request tNIGHT from the Preview faucet and register for tDUST.',
    );
  }

  params.onStageChange?.(
    'awaiting-wallet-approval',
    'Generating ZK proof locally and waiting for Lace Midnight Preview approval...',
  );

  const submitClaim =
    params.deps?.submitClaimOnPreview ??
    (async (args) => {
      const mod = await import('./midnightDeployService');
      return mod.submitEligibilityClaimOnPreview(args);
    });

  let claimResult: MidnightOnChainClaimResult;
  try {
    claimResult = await submitClaim({
      connectedApi: api,
      contractAddress,
      policyLabel,
      syntheticBeneficiaryId: params.syntheticBeneficiaryId.trim(),
      syntheticZoneLabel: params.syntheticZoneCode.trim(),
      tier: params.eligibilityTier,
      organizerSecretSeed: (params as { organizerSecretSeed?: string }).organizerSecretSeed || '',
    });
  } catch (err) {
    throw new Error(formatMidnightWalletError(err));
  }

  if (!claimResult.txId || !claimResult.proofReference) {
    throw new Error(
      'Midnight Preview did not return a confirmed transaction ID. The distribution was not marked on-chain verified.',
    );
  }

  savePendingClaimReconciliation(
    {
      campaignId: params.campaignId,
      contractAddress,
      policyLabel,
      txId: claimResult.txId,
      blockHeight: claimResult.blockHeight,
      nullifierHex: claimResult.nullifierHex,
      proofReference: claimResult.proofReference,
      description: params.description,
      quantity: params.quantity,
      distributionDate: params.distributionDate,
      evidenceReference: params.evidenceReference,
      newDistributionProgress: params.newDistributionProgress,
      isPublicEvidence: params.isPublicEvidence,
      confirmedAt: new Date().toISOString(),
      status: 'pending-db-sync',
    },
    params.deps?.storage,
  );

  params.onStageChange?.(
    'confirmed-pending-db',
    `Midnight Preview confirmed tx ${claimResult.txId.slice(0, 16)}... Saving proof reference to DisasterFund...`,
  );

  try {
    await params.persistDistribution(claimResult.proofReference);
    clearPendingClaimReconciliation(claimResult.txId, params.deps?.storage);
    params.onStageChange?.('completed', 'Distribution recorded with confirmed Midnight Preview proof.');
    return { claimResult, persisted: true, dbError: null };
  } catch (err) {
    const dbError =
      err instanceof Error ? err.message : 'Failed to save confirmed proof reference to Supabase.';
    return { claimResult, persisted: false, dbError };
  }
}

export async function runCampaignPolicyRegistrationWorkflow(params: {
  campaignId: string;
  existingPolicyId?: string | null;
  contractAddress?: string;
  approvedZoneLabel: string;
  maxTier: number;
  persistPolicyToDb: (policyLabel: string) => Promise<void>;
  onStageChange?: (message: string) => void;
  deps?: MidnightWorkflowDeps;
}): Promise<{
  txId: string;
  policyIdHex: string;
  policyLabel: string;
  blockHeight: number | null;
  persisted: boolean;
  dbError: string | null;
}> {
  if (params.existingPolicyId && params.existingPolicyId.trim().length > 0) {
    throw new Error(
      `This campaign already has a registered Midnight policy (${params.existingPolicyId}). Duplicate policy registration is blocked.`,
    );
  }

  const contractAddress =
    params.contractAddress?.trim() || DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS;
  const policyLabel = buildCampaignPolicyLabel(params.campaignId);

  params.onStageChange?.('Checking local ZK proof server and Lace Midnight Preview...');
  const checkServer = params.deps?.checkProofServer ?? checkMidnightProofServerHealth;
  const serverHealth = await checkServer();
  if (!serverHealth.available) {
    throw new Error(
      `Midnight Proof Server is unavailable (${serverHealth.error || 'offline'}). Start Docker container disasterfund-midnight-proof-server on port 6300.`,
    );
  }

  const connect = params.deps?.connectWallet ?? (() => connectMidnightWallet());
  let api: ConnectedAPI;
  let snapshot: MidnightWalletSnapshot;
  try {
    const connected = await connect();
    api = connected.api;
    snapshot = connected.snapshot;
  } catch (err) {
    throw new Error(formatMidnightWalletError(err));
  }

  if (!snapshot.isPreviewNetwork) {
    throw new Error(
      `Wrong Midnight network "${snapshot.networkId}". Switch Lace Midnight to "preview".`,
    );
  }
  if (!snapshot.hasSufficientDust) {
    throw new Error('Insufficient tDUST balance in Lace Midnight Preview.');
  }

  params.onStageChange?.(
    `Registering policy "${policyLabel}" on Midnight Preview (approve in Lace)...`,
  );

  const registerPolicy =
    params.deps?.registerPolicyOnPreview ??
    (async (args) => {
      const mod = await import('./midnightDeployService');
      return mod.registerCampaignPolicyOnPreview(args);
    });

  let txRes: { txId: string; policyIdHex: string; blockHeight: number | null };
  try {
    txRes = await registerPolicy({
      connectedApi: api,
      contractAddress,
      policyLabel,
      approvedZoneLabel: params.approvedZoneLabel.trim(),
      maxTier: params.maxTier,
      organizerSecretSeed: (params as { organizerSecretSeed?: string }).organizerSecretSeed || '',
    });
  } catch (err) {
    throw new Error(formatMidnightWalletError(err));
  }

  if (!txRes.txId) {
    throw new Error('Midnight Preview did not return a policy registration transaction ID.');
  }

  savePendingPolicyReconciliation(
    {
      campaignId: params.campaignId,
      contractAddress,
      policyLabel,
      policyIdHex: txRes.policyIdHex,
      txId: txRes.txId,
      blockHeight: txRes.blockHeight,
      approvedZoneLabel: params.approvedZoneLabel.trim(),
      confirmedAt: new Date().toISOString(),
      status: 'pending-db-sync',
    },
    params.deps?.storage,
  );

  try {
    await params.persistPolicyToDb(policyLabel);
    clearPendingPolicyReconciliation(params.campaignId, params.deps?.storage);
    return {
      ...txRes,
      policyLabel,
      persisted: true,
      dbError: null,
    };
  } catch (err) {
    const dbError =
      err instanceof Error ? err.message : 'Failed to save Midnight policy ID to Supabase.';
    return {
      ...txRes,
      policyLabel,
      persisted: false,
      dbError,
    };
  }
}
