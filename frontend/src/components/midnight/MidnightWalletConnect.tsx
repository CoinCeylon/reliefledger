import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import type {
  DetectedMidnightWallet,
  MidnightConnectionStatus,
  MidnightProofServerHealth,
  MidnightWalletSnapshot,
} from '../../types/midnight';
import {
  connectMidnightWallet,
  detectMidnightWallets,
  formatMidnightWalletError,
} from '../../services/midnight/midnightWalletService';
import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import type {
  MidnightDeploymentResult,
  MidnightOnChainClaimResult,
} from '../../services/midnight/midnightDeployService';
import { checkMidnightProofServerHealth } from '../../services/midnight/midnightEligibilityService';
import { DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS } from '../../services/midnight/midnightReconciliationService';

export function MidnightWalletConnect() {
  const [detectedWallets, setDetectedWallets] = useState<DetectedMidnightWallet[]>([]);
  const [status, setStatus] = useState<MidnightConnectionStatus>('disconnected');
  const [snapshot, setSnapshot] = useState<MidnightWalletSnapshot | null>(null);
  const [connectedApi, setConnectedApi] = useState<ConnectedAPI | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [proofServer, setProofServer] = useState<MidnightProofServerHealth | null>(null);
  const [checkingServer, setCheckingServer] = useState(false);

  const [deploying, setDeploying] = useState(false);
  const [deployProgress, setDeployProgress] = useState<string | null>(null);
  const [deployment, setDeployment] = useState<MidnightDeploymentResult | null>(null);
  const [contractAddressInput, setContractAddressInput] = useState(
    DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS,
  );
  const [policyLabel, setPolicyLabel] = useState('disasterfund-campaign-flood-2026');
  const [approvedZoneLabel, setApprovedZoneLabel] = useState('zone-kandy-04');
  const [registeringPolicy, setRegisteringPolicy] = useState(false);
  const [policyTxId, setPolicyTxId] = useState<string | null>(null);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimResult, setClaimResult] = useState<MidnightOnChainClaimResult | null>(null);

  const refreshDetection = () => {
    setDetectedWallets(detectMidnightWallets());
  };

  const refreshProofServer = async () => {
    setCheckingServer(true);
    const health = await checkMidnightProofServerHealth();
    setProofServer(health);
    setCheckingServer(false);
  };

  useEffect(() => {
    refreshDetection();
    refreshProofServer();
  }, []);

  const handleConnect = async () => {
    if (status === 'connecting') return;
    setStatus('connecting');
    setErrorMessage(null);

    try {
      const { api, snapshot: nextSnapshot } = await connectMidnightWallet();
      setConnectedApi(api);
      setSnapshot(nextSnapshot);
      setStatus(nextSnapshot.hasSufficientDust ? 'connected' : 'insufficient-funds');
    } catch (err) {
      const msg = formatMidnightWalletError(err);
      setErrorMessage(msg);
      if (msg.toLowerCase().includes('wrong midnight network')) {
        setStatus('wrong-network');
      } else {
        setStatus('error');
      }
    }
  };

  const handleDisconnect = () => {
    setConnectedApi(null);
    setSnapshot(null);
    setErrorMessage(null);
    setStatus('disconnected');
  };

  const handleDeployContract = async () => {
    if (!connectedApi || !snapshot?.hasSufficientDust) return;
    setDeploying(true);
    setDeployProgress('Initializing Midnight Preview deployment...');
    setErrorMessage(null);
    try {
      const { deployEligibilityContractToPreview } = await import(
        '../../services/midnight/midnightDeployService'
      );
      const res = await deployEligibilityContractToPreview({
        connectedApi,
        organizerSecretSeed: 'synthetic-ngo-organizer-secret-01',
        onProgress: (step) => setDeployProgress(step),
      });
      setDeployment(res);
      setDeployProgress(null);
      if (res.contractAddress) {
        setContractAddressInput(res.contractAddress);
      }
    } catch (err) {
      setErrorMessage(formatMidnightWalletError(err));
    } finally {
      setDeploying(false);
    }
  };

  const handleRegisterPolicy = async () => {
    if (!connectedApi || !contractAddressInput.trim()) return;
    setRegisteringPolicy(true);
    setErrorMessage(null);
    try {
      const { registerCampaignPolicyOnPreview } = await import(
        '../../services/midnight/midnightDeployService'
      );
      const res = await registerCampaignPolicyOnPreview({
        connectedApi,
        contractAddress: contractAddressInput.trim(),
        policyLabel: policyLabel.trim(),
        approvedZoneLabel: approvedZoneLabel.trim(),
        maxTier: 2,
        organizerSecretSeed: 'synthetic-ngo-organizer-secret-01',
      });
      setPolicyTxId(res.txId);
    } catch (err) {
      setErrorMessage(formatMidnightWalletError(err));
    } finally {
      setRegisteringPolicy(false);
    }
  };

  const handleSubmitSyntheticClaim = async () => {
    if (!connectedApi || !contractAddressInput.trim()) return;
    setSubmittingClaim(true);
    setErrorMessage(null);
    try {
      const { submitEligibilityClaimOnPreview } = await import(
        '../../services/midnight/midnightDeployService'
      );
      const res = await submitEligibilityClaimOnPreview({
        connectedApi,
        contractAddress: contractAddressInput.trim(),
        policyLabel: policyLabel.trim(),
        syntheticBeneficiaryId: 'synthetic-ben-preview-001',
        syntheticZoneLabel: approvedZoneLabel.trim(),
        tier: 1,
      });
      setClaimResult(res);
    } catch (err) {
      setErrorMessage(formatMidnightWalletError(err));
    } finally {
      setSubmittingClaim(false);
    }
  };

  return (
    <section className="surface-card rounded-xl p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A] text-white">
            <Lock className="h-5 w-5" aria-hidden={true} />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">
              Midnight Preview Privacy Wallet &amp; Proof Server
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              Connect Lace (Midnight edition) on <strong>Midnight Preview</strong> to submit privacy-preserving beneficiary eligibility proofs. Private credentials never leave your device.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
            status === 'connected'
              ? 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
              : status === 'insufficient-funds' || status === 'wrong-network'
                ? 'bg-amber-50 text-amber-900 ring-amber-600/25'
                : status === 'error'
                  ? 'bg-red-50 text-red-800 ring-red-600/20'
                  : 'bg-slate-100 text-slate-700 ring-slate-600/15'
          }`}
        >
          {status === 'connected'
            ? 'Connected (Preview)'
            : status === 'insufficient-funds'
              ? 'Connected · Needs tDUST'
              : status === 'wrong-network'
                ? 'Wrong Network'
                : status === 'connecting'
                  ? 'Connecting...'
                  : status === 'error'
                    ? 'Connection Error'
                    : detectedWallets.length > 0
                      ? 'Lace Midnight Detected'
                      : 'Wallet Not Detected'}
        </span>
      </div>

      {/* Local Proof Server Status */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 bg-[#F8F9FA] px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          {proofServer?.available ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden={true} />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden={true} />
          )}
          <div>
            <span className="font-semibold text-[#0B1F3A]">Local ZK Proof Server (`localhost:6300`): </span>
            <span className="text-slate-600">
              {proofServer?.available
                ? 'Healthy and ready for local proving'
                : proofServer?.error || 'Not reachable — start Docker proof-server for ZK proving'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={refreshProofServer}
          disabled={checkingServer}
          className="inline-flex min-h-[36px] items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checkingServer ? 'animate-spin' : ''}`} aria-hidden={true} />
          <span>Recheck</span>
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
          <span>{errorMessage}</span>
        </div>
      )}

      {snapshot ? (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-[#F8F9FA] p-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className="text-slate-500 font-semibold block">Wallet Provider</span>
              <span className="font-mono text-[#0B1F3A]">
                {snapshot.walletName} (API v{snapshot.apiVersion})
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block">Network</span>
              <span className="font-mono text-[#0B1F3A]">{snapshot.networkId}</span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block">Shielded Address</span>
              <span className="font-mono text-[#0B1F3A]">{snapshot.shortAddress}</span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block">tDUST Balance</span>
              <span className="font-mono text-[#0B1F3A]">
                {snapshot.dustBalance} (Cap: {snapshot.dustCap})
              </span>
            </div>
          </div>

          {!snapshot.hasSufficientDust && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              Your Lace Midnight Preview wallet has 0 tDUST. Request tNIGHT from the Preview faucet and register for tDUST before submitting on-chain proofs.
            </p>
          )}

          <button
            type="button"
            onClick={handleDisconnect}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <PowerOff className="h-3.5 w-3.5" aria-hidden={true} />
            <span>Disconnect Midnight Wallet</span>
          </button>

          {/* Phase C & D: Live Midnight Preview Deployment & On-Chain Synthetic Claim */}
          <div className="mt-4 border-t border-slate-200 pt-4 space-y-3">
            <p className="font-semibold text-[#0B1F3A]">
              Midnight Preview Contract Deployment &amp; On-Chain Proof Test
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDeployContract}
                disabled={deploying || !snapshot.hasSufficientDust || !proofServer?.available}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50"
              >
                {deploying && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />}
                <span>{deploying ? 'Deploying (Approve in Lace)...' : 'Deploy eligibility.compact to Preview'}</span>
              </button>
            </div>

            {deployProgress && (
              <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 font-mono text-[11px] text-blue-900 break-all">
                {deployProgress}
              </p>
            )}

            {deployment && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-950 space-y-1 font-mono">
                <p className="font-sans font-bold">Contract Deployed on Midnight Preview</p>
                <p className="break-all">Address: {deployment.contractAddress}</p>
                <p className="break-all">Deploy Tx: {deployment.txId}</p>
                {deployment.blockHeight !== null && <p>Block: #{deployment.blockHeight}</p>}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-1">
              <input
                type="text"
                value={contractAddressInput}
                onChange={(e) => setContractAddressInput(e.target.value)}
                placeholder="Deployed contract address"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
              <input
                type="text"
                value={policyLabel}
                onChange={(e) => setPolicyLabel(e.target.value)}
                placeholder="Campaign policy label"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
              <input
                type="text"
                value={approvedZoneLabel}
                onChange={(e) => setApprovedZoneLabel(e.target.value)}
                placeholder="Approved zone code"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRegisterPolicy}
                disabled={registeringPolicy || !contractAddressInput.trim() || !snapshot.hasSufficientDust}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50"
              >
                {registeringPolicy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />}
                <span>Register Campaign Policy</span>
              </button>

              <button
                type="button"
                onClick={handleSubmitSyntheticClaim}
                disabled={submittingClaim || !contractAddressInput.trim() || !snapshot.hasSufficientDust}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-3 text-xs font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
              >
                {submittingClaim && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />}
                <span>Submit Synthetic Eligibility Claim</span>
              </button>
            </div>

            {policyTxId && (
              <p className="font-mono text-[11px] text-emerald-800 break-all">
                Policy Registered Tx: {policyTxId}
              </p>
            )}

            {claimResult && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-950 space-y-1 font-mono">
                <p className="font-sans font-bold">On-Chain Eligibility Claim Confirmed</p>
                <p className="break-all">Tx ID: {claimResult.txId}</p>
                <p className="break-all">Proof Ref: {claimResult.proofReference}</p>
                <p className="break-all">Nullifier: {claimResult.nullifierHex}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleConnect}
            disabled={status === 'connecting'}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50"
          >
            {status === 'connecting' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
            ) : (
              <Wallet className="h-4 w-4" aria-hidden={true} />
            )}
            <span>Connect Lace Midnight (Preview)</span>
          </button>

          <button
            type="button"
            onClick={refreshDetection}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden={true} />
            <span>Detect Wallet</span>
          </button>
        </div>
      )}
    </section>
  );
}
