import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  submitPublicClaimCode,
  validateClaimCodeInput,
  type PublicClaimStage,
} from '../../services/midnight/midnightClaimCodeService';
import {
  verifyMidnightProofOnPreview,
  type MidnightPublicVerificationResult,
} from '../../services/midnight/midnightPublicVerification';

interface ClaimAidPanelProps {
  campaignId: string;
  campaignName: string;
}

const STAGE_LABEL: Record<PublicClaimStage, string> = {
  idle: 'Ready to verify claim code',
  'checking-input': 'Checking input format...',
  'submitting-request': 'Submitting to Midnight proving service...',
  confirmed: 'Claim Submitted to Midnight Preview',
  'already-claimed': 'Already Claimed for This Campaign',
  'invalid-credential': 'Invalid or Unregistered Claim Code',
  'network-unavailable': 'Midnight Claim Service Unavailable',
};

export function ClaimAidPanel({ campaignId, campaignName }: ClaimAidPanelProps) {
  const [claimCode, setClaimCode] = useState('');
  const [stage, setStage] = useState<PublicClaimStage>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [txId, setTxId] = useState<string | null>(null);
  const [indexerResult, setIndexerResult] = useState<MidnightPublicVerificationResult | null>(null);
  const [checkingIndexer, setCheckingIndexer] = useState(false);

  const isBusy = stage === 'checking-input' || stage === 'submitting-request';

  async function runIndexerCheck(idToVerify: string) {
    setCheckingIndexer(true);
    const verified = await verifyMidnightProofOnPreview(idToVerify, {
      protocol: 'claim-code',
    });
    setIndexerResult(verified);
    setCheckingIndexer(false);
  }

  async function handleClaim() {
    setStage('checking-input');
    setStatusMessage(null);
    setTxId(null);
    setIndexerResult(null);

    const check = validateClaimCodeInput(campaignId, claimCode);
    if (!check.valid) {
      setStage('invalid-credential');
      setStatusMessage(check.error || 'Enter a valid 64-character claim code.');
      return;
    }

    setStage('submitting-request');
    try {
      const res = await submitPublicClaimCode(campaignId, claimCode);
      setStage(res.stage);
      setStatusMessage(res.message);
      setTxId(res.txId);
      if (res.ok && res.txId) {
        void runIndexerCheck(res.txId);
      }
    } catch {
      setStage('network-unavailable');
      setStatusMessage('Midnight claim service could not be reached.');
    }
  }

  return (
    <section
      aria-label="Beneficiary private aid claim"
      className="surface-card rounded-xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h3 className="font-display text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#0B3B2E]" aria-hidden={true} />
            <span>Claim Aid Privately (Beneficiaries)</span>
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            No account or wallet needed. Enter the campaign-specific credential issued for <strong>{campaignName}</strong> (permits one successful claim; no new credential is needed to check an existing claim or retry an unsuccessful one).
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">
          <Lock className="h-3 w-3 text-[#0B3B2E]" aria-hidden={true} />
          <span>Zero-Knowledge Proof</span>
        </span>
      </div>

      <div className="space-y-3">
        <label className="block text-xs font-medium text-slate-700">
          Private Claim Code
          <input
            type="text"
            value={claimCode}
            onChange={(e) => setClaimCode(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            disabled={isBusy}
            placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-..."
            className="mt-1.5 block min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none disabled:bg-slate-100"
          />
        </label>

        <button
          type="button"
          onClick={handleClaim}
          disabled={isBusy || !claimCode.trim()}
          className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#0B3B2E] px-5 text-sm font-semibold text-white hover:bg-[#082C22] disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
          ) : (
            <ShieldCheck className="h-4 w-4" aria-hidden={true} />
          )}
          <span>{isBusy ? STAGE_LABEL[stage] : 'Claim Aid'}</span>
        </button>
      </div>

      {stage !== 'idle' && (
        <div
          role={stage === 'confirmed' ? 'status' : 'alert'}
          aria-live="polite"
          className={`rounded-lg border p-3.5 text-xs space-y-2 ${
            stage === 'confirmed'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : isBusy
                ? 'border-slate-200 bg-[#F8F9FA] text-slate-800'
                : stage === 'already-claimed'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <p className="font-semibold flex items-center gap-2">
            {isBusy ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0 text-[#0B3B2E]" aria-hidden={true} />
            ) : stage === 'confirmed' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden={true} />
            ) : stage === 'network-unavailable' ? (
              <WifiOff className="h-4 w-4 shrink-0 text-red-700" aria-hidden={true} />
            ) : stage === 'already-claimed' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden={true} />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-700" aria-hidden={true} />
            )}
            <span>{STAGE_LABEL[stage]}</span>
          </p>
          {statusMessage && <p className="leading-relaxed">{statusMessage}</p>}

          {txId && (
            <div className="rounded bg-white/90 p-2.5 border border-emerald-200 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[11px] text-[#0B1F3A]">
                  Independent Indexer Status:{' '}
                  {checkingIndexer
                    ? 'Checking Midnight Preview...'
                    : indexerResult?.state === 'confirmed'
                      ? `Confirmed (Block #${indexerResult.blockHeight ?? '—'})`
                      : indexerResult?.state === 'pending'
                        ? 'Propagating on Midnight Preview...'
                        : indexerResult?.state === 'invalid'
                          ? 'Unverified / Mismatch'
                          : 'Indexer Unavailable'}
                </span>
                <button
                  type="button"
                  onClick={() => void runIndexerCheck(txId)}
                  disabled={checkingIndexer}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A] hover:bg-slate-50"
                >
                  <RefreshCw className={`h-2.5 w-2.5 ${checkingIndexer ? 'animate-spin' : ''}`} aria-hidden={true} />
                  <span>Recheck</span>
                </button>
              </div>

              <details>
                <summary className="cursor-pointer text-[11px] font-medium hover:underline">
                  Technical Verification Details
                </summary>
                <div className="mt-1.5 font-mono text-[11px] break-all space-y-0.5 text-slate-700">
                  <div>Submitted Tx ID: {txId}</div>
                  {indexerResult?.txHash && <div>Indexer Tx Hash: {indexerResult.txHash}</div>}
                  {indexerResult?.entryPoint && <div>Entry Point: {indexerResult.entryPoint}</div>}
                  <div>
                    Claim-Code Contract:{' '}
                    {indexerResult?.contractAddress ||
                      MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS ||
                      MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS}
                  </div>
                </div>
              </details>
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-slate-500">
        Privacy &amp; scope note: Your claim code proves anonymous registration and blocks duplicate claims for this campaign. An accepted claim confirms eligibility only — physical aid handoff is recorded separately by the NGO. Never share your claim code in screenshots or URLs.
      </p>
    </section>
  );
}
