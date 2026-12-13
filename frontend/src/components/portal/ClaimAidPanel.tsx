import { useEffect, useState } from 'react';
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
import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import {
  fetchMidnightServiceHealth,
  MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  previewBeneficiaryEntitlement,
  submitBeneficiaryAcknowledgement,
  submitPublicClaimCode,
  submitPublicClaimCodeWithLace,
  validateClaimCodeInput,
  type BeneficiaryEntitlementPreview,
  type PublicClaimStage,
} from '../../services/midnight/midnightClaimCodeService';
import {
  connectMidnightWallet,
  formatMidnightWalletError,
} from '../../services/midnight/midnightWalletService';
import type { MidnightExecutionMode } from '../../services/midnight/laceAssistedPocService';
import { LaceFallbackBanner } from '../midnight/LaceFallbackBanner';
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
  const [preview, setPreview] = useState<BeneficiaryEntitlementPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showDiscrepancyForm, setShowDiscrepancyForm] = useState(false);
  const [receivedQtyByItem, setReceivedQtyByItem] = useState<Record<string, string>>({});
  const [ackNote, setAckNote] = useState('');
  const [ackBusy, setAckBusy] = useState(false);
  const [executionMode, setExecutionMode] = useState<MidnightExecutionMode>('backend-automated');
  const [laceApi, setLaceApi] = useState<ConnectedAPI | null>(null);
  const [laceAddress, setLaceAddress] = useState<string | null>(null);

  const refreshHealth = async () => {
    const health = await fetchMidnightServiceHealth();
    setExecutionMode(health.executionMode);
    return health.executionMode;
  };

  useEffect(() => {
    void refreshHealth();
  }, []);

  const handleConnectLace = async () => {
    setStatusMessage(null);
    try {
      const { api, snapshot } = await connectMidnightWallet();
      if (!snapshot.hasSufficientDust) {
        setStatusMessage('Insufficient tDUST in Lace Midnight Preview to fund claim fees.');
        return;
      }
      setLaceApi(api);
      setLaceAddress(snapshot.shortAddress);
    } catch (err) {
      setStatusMessage(formatMidnightWalletError(err));
    }
  };
  const [ackFeedback, setAckFeedback] = useState<string | null>(null);

  const isBusy = stage === 'checking-input' || stage === 'submitting-request';

  async function handlePreviewEntitlement() {
    setPreviewError(null);
    setAckFeedback(null);
    setPreviewLoading(true);
    const res = await previewBeneficiaryEntitlement(campaignId, claimCode);
    setPreviewLoading(false);
    if (res.error || !res.data) {
      setPreview(null);
      setPreviewError(res.error || 'Could not load entitlement.');
      return;
    }
    setPreview(res.data);
    if (res.data.handoff?.items) {
      const init: Record<string, string> = {};
      for (const it of res.data.handoff.items) {
        init[it.itemName] = String(it.deliveredQuantity);
      }
      setReceivedQtyByItem(init);
    }
  }

  async function handleAcknowledge(outcome: 'acknowledged' | 'discrepancy_reported') {
    if (!preview?.handoff) return;
    setAckBusy(true);
    setAckFeedback(null);
    const items = preview.handoff.items.map((it) => ({
      itemName: it.itemName,
      unit: it.unit,
      assignedQuantity: it.assignedQuantity,
      deliveredQuantity: it.deliveredQuantity,
      receivedQuantity:
        outcome === 'acknowledged'
          ? it.deliveredQuantity
          : Math.max(0, Number(receivedQtyByItem[it.itemName] ?? it.deliveredQuantity) || 0),
    }));
    const res = await submitBeneficiaryAcknowledgement({
      campaignId,
      claimCode,
      outcome,
      receivedItems: items,
      privateNote: outcome === 'discrepancy_reported' ? ackNote : undefined,
    });
    setAckBusy(false);
    if (!res.ok) {
      setAckFeedback(res.error || 'Could not submit acknowledgement.');
      return;
    }
    setShowDiscrepancyForm(false);
    setAckFeedback(
      outcome === 'acknowledged'
        ? 'Thank you. Your receipt acknowledgement has been recorded.'
        : 'Discrepancy report recorded privately for NGO review.',
    );
    await handlePreviewEntitlement();
  }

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
      const mode = await refreshHealth();
      if (mode === 'unavailable') {
        setStage('network-unavailable');
        setStatusMessage('Midnight claim and proving services are currently unavailable.');
        return;
      }
      const res =
        mode === 'lace-assisted'
          ? await submitPublicClaimCodeWithLace(campaignId, claimCode, {
              connectedApi: laceApi,
              onProgress: (msg) => setStatusMessage(msg),
            })
          : await submitPublicClaimCode(campaignId, claimCode);
      setStage(res.stage);
      setStatusMessage(
        res.ok
          ? 'Your private eligibility claim has been confirmed. Please collect your assigned aid package.'
          : res.message,
      );
      setTxId(res.txId);
      if (res.ok && res.txId) {
        void runIndexerCheck(res.txId);
        void handlePreviewEntitlement();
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

      <LaceFallbackBanner
        executionMode={executionMode}
        laceConnected={Boolean(laceApi)}
        laceAddress={laceAddress}
        operationPending={isBusy}
        onConnectLace={() => void handleConnectLace()}
        onContinueWithLace={() => void handleClaim()}
        onWaitForBackend={() => void refreshHealth()}
      />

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

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handlePreviewEntitlement()}
            disabled={previewLoading || isBusy || !claimCode.trim()}
            className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            {previewLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
            ) : (
              <ShieldCheck className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
            )}
            <span>{previewLoading ? 'Checking...' : 'Preview Entitlement & Status'}</span>
          </button>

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
            <span>{isBusy ? STAGE_LABEL[stage] : 'Claim My Aid Package'}</span>
          </button>
        </div>
      </div>

      {previewError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
          {previewError}
        </div>
      )}

      {preview && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold text-[#0B1F3A] text-sm">{preview.packageName}</p>
              <p className="text-[11px] text-slate-600">
                {preview.campaignName} · {preview.organizationName} · Status:{' '}
                <strong className="uppercase">{preview.entitlementStatus.replace(/_/g, ' ')}</strong>
              </p>
            </div>
            <span className="rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
              Free of charge · No payment required
            </span>
          </div>

          {preview.items.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-emerald-200/80 bg-white p-3">
              {preview.items.map((it, idx) => (
                <li key={idx} className="flex justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800">{it.itemName}</span>
                  <span className="font-mono font-semibold text-[#0B1F3A]">
                    {it.quantity} {it.unit}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {(preview.collectionLocation || preview.collectionInstructions || preview.collectionPeriod) && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1 text-[11px] text-slate-700">
              {preview.collectionLocation && (
                <p><strong>Collection Location:</strong> {preview.collectionLocation}</p>
              )}
              {preview.collectionPeriod && (
                <p><strong>Collection Period:</strong> {preview.collectionPeriod}</p>
              )}
              {preview.collectionInstructions && (
                <p><strong>Instructions:</strong> {preview.collectionInstructions}</p>
              )}
            </div>
          )}

          {preview.handoff && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-[#0B1F3A]">
                  Recorded Physical Handoff ({preview.handoff.distributionDate})
                </p>
                <span className="text-[11px] text-slate-500">
                  {preview.handoff.evidenceReference || ''}
                </span>
              </div>
              {preview.handoff.items.length > 0 ? (
                <ul className="space-y-1 text-[11px]">
                  {preview.handoff.items.map((it, idx) => (
                    <li key={idx} className="flex justify-between gap-2">
                      <span>{it.itemName}</span>
                      <span className="font-mono">
                        Delivered: <strong>{it.deliveredQuantity} {it.unit}</strong> (Assigned: {it.assignedQuantity} {it.unit})
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-slate-700">
                  {preview.handoff.description} ({preview.handoff.quantity} units)
                </p>
              )}

              {preview.acknowledgement ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] text-emerald-950">
                  <strong>
                    {preview.acknowledgement.outcome === 'acknowledged'
                      ? 'Receipt Acknowledged'
                      : 'Discrepancy Reported'}
                  </strong>{' '}
                  on {new Date(preview.acknowledgement.createdAt).toLocaleDateString()}.
                  {preview.acknowledgement.privateNote && (
                    <p className="mt-1">Note: {preview.acknowledgement.privateNote}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={ackBusy}
                      onClick={() => void handleAcknowledge('acknowledged')}
                      className="inline-flex min-h-[40px] items-center rounded-lg bg-[#0B3B2E] px-3.5 text-xs font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
                    >
                      Confirm I Received These Items
                    </button>
                    <button
                      type="button"
                      disabled={ackBusy}
                      onClick={() => setShowDiscrepancyForm((v) => !v)}
                      className="inline-flex min-h-[40px] items-center rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                    >
                      Report Missing or Incorrect Items
                    </button>
                  </div>

                  {showDiscrepancyForm && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                      {preview.handoff.items.map((it) => (
                        <label key={it.itemName} className="flex items-center justify-between gap-2 text-[11px]">
                          <span>{it.itemName} actually received ({it.unit})</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={receivedQtyByItem[it.itemName] ?? String(it.deliveredQuantity)}
                            onChange={(e) =>
                              setReceivedQtyByItem((prev) => ({ ...prev, [it.itemName]: e.target.value }))
                            }
                            className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                          />
                        </label>
                      ))}
                      <textarea
                        value={ackNote}
                        onChange={(e) => setAckNote(e.target.value)}
                        rows={2}
                        placeholder="Optional private explanation (no personal details required)"
                        className="w-full rounded border border-slate-300 bg-white p-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={ackBusy}
                        onClick={() => void handleAcknowledge('discrepancy_reported')}
                        className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                      >
                        Submit Discrepancy Report
                      </button>
                    </div>
                  )}
                </div>
              )}

              {ackFeedback && (
                <p className="text-[11px] font-medium text-[#0B3B2E]">{ackFeedback}</p>
              )}
            </div>
          )}
        </div>
      )}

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
