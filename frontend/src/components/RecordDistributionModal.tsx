import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X, PackageCheck, Lock, CheckCircle2, AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import type { MidnightEligibilityProofResult } from '../types/midnight';
import { calculateDistributionProgress } from '../utils/formatters';
import { generateLocalEligibilityProof } from '../services/midnight/midnightEligibilityService';
import {
  buildCampaignPolicyLabel,
  clearPendingClaimReconciliation,
  DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS,
  getPendingClaimReconciliations,
  type PendingMidnightClaimReconciliation,
} from '../services/midnight/midnightReconciliationService';
import {
  runLiveMidnightClaimWorkflow,
  type LiveClaimStage,
} from '../services/midnight/midnightWorkflowService';

interface RecordDistributionModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  defaultCampaignId?: string;
  onRecordDistribution: (payload: {
    campaignId: string;
    description: string;
    quantity: number;
    distributionDate?: string;
    evidenceReference?: string;
    newDistributionProgress?: number;
    isPublicEvidence?: boolean;
    midnightProofRef?: string | null;
  }) => Promise<void>;
}

export function RecordDistributionModal({
  isOpen,
  onClose,
  campaigns,
  defaultCampaignId,
  onRecordDistribution,
}: RecordDistributionModalProps) {
  const [campaignId, setCampaignId] = useState(defaultCampaignId || campaigns[0]?.id || '');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [distributionDate, setDistributionDate] = useState('');
  const [newProgress, setNewProgress] = useState(String(campaigns[0]?.distributionProgress || 0));
  const [hasManualProgress, setHasManualProgress] = useState(false);
  const [evidenceRef, setEvidenceRef] = useState('');
  const [isPublicEvidence, setIsPublicEvidence] = useState(false);
  const [enableMidnightCheck, setEnableMidnightCheck] = useState(false);
  const [syntheticBeneficiaryId, setSyntheticBeneficiaryId] = useState('synthetic-ben-001');
  const [syntheticZoneCode, setSyntheticZoneCode] = useState('zone-kandy-04');
  const [approvedZoneCode, setApprovedZoneCode] = useState('zone-kandy-04');
  const [eligibilityTier, setEligibilityTier] = useState('1');
  const [maxEligibilityTier, setMaxEligibilityTier] = useState('2');
  const [midnightProof, setMidnightProof] = useState<MidnightEligibilityProofResult | null>(null);
  const [midnightClaimMode, setMidnightClaimMode] = useState<'local' | 'preview'>('local');
  const [liveStage, setLiveStage] = useState<LiveClaimStage>('idle');
  const [liveStatusText, setLiveStatusText] = useState<string | null>(null);
  const [pendingReconciliations, setPendingReconciliations] = useState<
    PendingMidnightClaimReconciliation[]
  >([]);
  const [reconcilingTxId, setReconcilingTxId] = useState<string | null>(null);
  const [generatingProof, setGeneratingProof] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const descRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = true;
    const preferred =
      (defaultCampaignId && campaigns.find((c) => c.id === defaultCampaignId)) ||
      campaigns[0];

    const resolvedId = preferred?.id || '';
    setCampaignId(resolvedId);
    setNewProgress(String(preferred?.distributionProgress ?? 0));
    setHasManualProgress(false);
    setDescription('');
    setQuantity('');
    const todayIso = new Date().toISOString().split('T')[0];
    setDistributionDate(todayIso);
    setEvidenceRef(`DIST-BATCH-${Math.floor(Math.random() * 90000 + 10000)}`);
    setIsPublicEvidence(false);
    setEnableMidnightCheck(false);
    setMidnightClaimMode('local');
    setLiveStage('idle');
    setLiveStatusText(null);
    setPendingReconciliations(getPendingClaimReconciliations(resolvedId));
    setMidnightProof(null);
    setErrorMessage(null);
    setLoading(false);

    const timer = setTimeout(() => descRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [isOpen, campaigns, defaultCampaignId]);

  // Update progress input when selected campaign changes
  const handleCampaignChange = (newId: string) => {
    setCampaignId(newId);
    setPendingReconciliations(getPendingClaimReconciliations(newId));
    setMidnightProof(null);
    setLiveStage('idle');
    setLiveStatusText(null);
    const selected = campaigns.find((c) => c.id === newId);
    if (selected) {
      const qtyNum = Number(quantity.replace(/,/g, '').trim());
      if (!hasManualProgress && Number.isFinite(qtyNum) && qtyNum > 0) {
        setNewProgress(String(calculateDistributionProgress(selected.distributionProgress, qtyNum)));
      } else {
        setNewProgress(String(selected.distributionProgress || 0));
      }
    }
  };

  const handleQuantityChange = (val: string) => {
    setQuantity(val);
    if (!hasManualProgress) {
      const selected = campaigns.find((c) => c.id === (campaignId || campaigns[0]?.id));
      const baseProgress = selected?.distributionProgress ?? 0;
      const qtyNum = Number(val.replace(/,/g, '').trim());
      if (Number.isFinite(qtyNum) && qtyNum > 0) {
        setNewProgress(String(calculateDistributionProgress(baseProgress, qtyNum)));
      } else {
        setNewProgress(String(baseProgress));
      }
    }
  };

  const selectedCampaign = campaigns.find((c) => c.id === (campaignId || campaigns[0]?.id));
  const activePolicyLabel =
    selectedCampaign?.midnightPolicyId?.trim() ||
    (selectedCampaign ? buildCampaignPolicyLabel(selectedCampaign.id) : '');

  const handleGenerateMidnightProof = async () => {
    const effectiveCampaignId = campaignId || campaigns[0]?.id;
    if (!effectiveCampaignId) return;
    setGeneratingProof(true);
    setErrorMessage(null);
    try {
      const result = await generateLocalEligibilityProof({
        campaignId: effectiveCampaignId,
        policyId: activePolicyLabel || `mn-policy-${effectiveCampaignId.slice(0, 8)}`,
        syntheticBeneficiaryId,
        syntheticZoneCode,
        approvedZoneCode,
        eligibilityTier: Number(eligibilityTier),
        maxEligibilityTier: Number(maxEligibilityTier),
      });
      setMidnightProof(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to generate Midnight proof.');
    } finally {
      setGeneratingProof(false);
    }
  };

  const handleReconcilePendingClaim = async (pending: PendingMidnightClaimReconciliation) => {
    setReconcilingTxId(pending.txId);
    setErrorMessage(null);
    try {
      await onRecordDistribution({
        campaignId: pending.campaignId,
        description: pending.description,
        quantity: pending.quantity,
        distributionDate: pending.distributionDate || undefined,
        evidenceReference: pending.evidenceReference || undefined,
        newDistributionProgress: pending.newDistributionProgress,
        isPublicEvidence: pending.isPublicEvidence,
        midnightProofRef: pending.proofReference,
      });
      clearPendingClaimReconciliation(pending.txId);
      setPendingReconciliations(getPendingClaimReconciliations(pending.campaignId));
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Database retry failed (on-chain tx ${pending.txId.slice(0, 14)}... is still safe): ${err.message}`
          : 'Failed to sync confirmed Midnight proof to database.',
      );
    } finally {
      setReconcilingTxId(null);
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const effectiveCampaignId = campaignId || campaigns[0]?.id;
    const numQty = Number(quantity.replace(/,/g, '').trim());
    const numProg = newProgress.trim() !== '' ? Number(newProgress) : undefined;

    if (!effectiveCampaignId) {
      setErrorMessage('Please select a relief campaign.');
      return;
    }
    if (!description.trim()) {
      setErrorMessage('Please describe the aid distribution batch.');
      return;
    }
    if (!Number.isFinite(numQty) || numQty <= 0) {
      setErrorMessage('Distribution quantity must be a positive number.');
      return;
    }
    if (numProg !== undefined && (!Number.isFinite(numProg) || numProg < 0 || numProg > 100)) {
      setErrorMessage('Distribution progress must be a percentage between 0 and 100.');
      return;
    }

    setLoading(true);
    try {
      if (enableMidnightCheck && midnightClaimMode === 'preview') {
        const result = await runLiveMidnightClaimWorkflow({
          campaignId: effectiveCampaignId,
          existingPolicyId: selectedCampaign?.midnightPolicyId || activePolicyLabel,
          contractAddress: DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS,
          syntheticBeneficiaryId,
          syntheticZoneCode,
          approvedZoneCode,
          eligibilityTier: Number(eligibilityTier),
          maxEligibilityTier: Number(maxEligibilityTier),
          description: description.trim(),
          quantity: Math.round(numQty),
          distributionDate: distributionDate || new Date().toISOString().split('T')[0],
          evidenceReference: evidenceRef.trim() || undefined,
          newDistributionProgress: numProg !== undefined ? Math.round(numProg) : undefined,
          isPublicEvidence,
          persistDistribution: async (confirmedProofRef) => {
            await onRecordDistribution({
              campaignId: effectiveCampaignId,
              description: description.trim(),
              quantity: Math.round(numQty),
              distributionDate: distributionDate || undefined,
              evidenceReference: evidenceRef.trim() || undefined,
              newDistributionProgress: numProg !== undefined ? Math.round(numProg) : undefined,
              isPublicEvidence,
              midnightProofRef: confirmedProofRef,
            });
          },
          onStageChange: (stage, message) => {
            setLiveStage(stage);
            setLiveStatusText(message);
          },
        });

        setLoading(false);
        if (result.persisted) {
          onClose();
        } else {
          setPendingReconciliations(getPendingClaimReconciliations(effectiveCampaignId));
          setErrorMessage(
            `Midnight Preview confirmed tx ${result.claimResult.txId.slice(0, 14)}..., but database save failed: ${result.dbError}. Use "Retry Database Save" below so your confirmed proof is not lost.`,
          );
        }
        return;
      }

      await onRecordDistribution({
        campaignId: effectiveCampaignId,
        description: description.trim(),
        quantity: Math.round(numQty),
        distributionDate: distributionDate || undefined,
        evidenceReference: evidenceRef.trim() || undefined,
        newDistributionProgress: numProg !== undefined ? Math.round(numProg) : undefined,
        isPublicEvidence,
        midnightProofRef:
          enableMidnightCheck && midnightProof?.eligible ? midnightProof.proofReference : null,
      });
      setLoading(false);
      onClose();
    } catch (err) {
      setLoading(false);
      setLiveStage('failed');
      setErrorMessage((err as Error).message || 'Failed to record distribution.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-distribution-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-800 ring-1 ring-teal-900/10">
              <PackageCheck className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h2 id="record-distribution-title" className="font-display text-lg font-bold text-slate-950">
                Record Aid Distribution
              </h2>
              <p className="text-xs text-slate-500">
                Log physical relief packages delivered to field relief hubs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        {errorMessage && (
          <div className="mx-6 mt-4 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 border border-red-200">
            {errorMessage}
          </div>
        )}

        {pendingReconciliations.length > 0 && (
          <div className="mx-6 mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs text-amber-950">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden={true} />
              <span>Confirmed Midnight Preview transaction awaiting database sync</span>
            </p>
            {pendingReconciliations.map((pending) => (
              <div
                key={pending.txId}
                className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{pending.description}</p>
                  <p className="font-mono text-[11px] text-slate-600 break-all">
                    Ref: {pending.proofReference} · Tx: {pending.txId.slice(0, 16)}...
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleReconcilePendingClaim(pending)}
                  disabled={reconcilingTxId === pending.txId}
                  className="shrink-0 rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
                >
                  {reconcilingTxId === pending.txId ? 'Syncing...' : 'Retry Database Save'}
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Relief Campaign <span className="text-red-500">*</span>
            </label>
            <select
              value={campaignId || campaigns[0]?.id || ''}
              onChange={(e) => handleCampaignChange(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Current: {c.distributionProgress}% delivered)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Distribution Scope / Items <span className="text-red-500">*</span>
            </label>
            <input
              ref={descRef}
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. 50 dry-ration packs & infant nutrition parcels"
              className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Quantity Dispatched <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                step="any"
                required
                value={quantity}
                onChange={(e) => handleQuantityChange(e.target.value)}
                placeholder="50"
                className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Distribution Date</label>
              <input
                type="date"
                required
                value={distributionDate}
                onChange={(e) => setDistributionDate(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Updated Distribution Progress (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={newProgress}
                onChange={(e) => {
                  setHasManualProgress(true);
                  setNewProgress(e.target.value);
                }}
                placeholder="75"
                className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
              />
              <span className="text-[11px] text-slate-500 mt-0.5 block">
                Auto-calculated (+1% per 5 units, editable)
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Evidence Batch Reference
              </label>
              <input
                type="text"
                value={evidenceRef}
                onChange={(e) => setEvidenceRef(e.target.value)}
                placeholder="DIST-BATCH-..."
                className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8F9FA] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isPublicEvidence}
              onChange={(e) => setIsPublicEvidence(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B3B2E] focus:ring-[#0B3B2E]"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="font-semibold text-slate-900 block">
                Approve distribution milestone for Public Transparency Portal
              </strong>
              Only aggregated non-personal delivery updates appear publicly.
            </span>
          </label>

          <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-3 space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enableMidnightCheck}
                onChange={(e) => {
                  setEnableMidnightCheck(e.target.checked);
                  if (!e.target.checked) setMidnightProof(null);
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#0B1F3A]"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" aria-hidden={true} />
                  <span>Attach Midnight Privacy Eligibility Proof (Synthetic)</span>
                </strong>
                Verify synthetic eligibility locally without storing beneficiary PII in Supabase.
              </span>
            </label>

            {enableMidnightCheck && (
              <div className="space-y-2.5 border-t border-slate-200 pt-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Synthetic Beneficiary ID
                    </label>
                    <input
                      type="text"
                      value={syntheticBeneficiaryId}
                      onChange={(e) => setSyntheticBeneficiaryId(e.target.value)}
                      className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Beneficiary Zone Code
                    </label>
                    <input
                      type="text"
                      value={syntheticZoneCode}
                      onChange={(e) => setSyntheticZoneCode(e.target.value)}
                      className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Approved Campaign Zone
                    </label>
                    <input
                      type="text"
                      value={approvedZoneCode}
                      onChange={(e) => setApprovedZoneCode(e.target.value)}
                      className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">Tier</label>
                      <input
                        type="number"
                        min={1}
                        value={eligibilityTier}
                        onChange={(e) => setEligibilityTier(e.target.value)}
                        className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">Max</label>
                      <input
                        type="number"
                        min={1}
                        value={maxEligibilityTier}
                        onChange={(e) => setMaxEligibilityTier(e.target.value)}
                        className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Campaign Policy</span>
                    <code className="font-mono text-[11px] font-semibold text-[#0B1F3A]">
                      {activePolicyLabel || 'Not assigned'}
                    </code>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      selectedCampaign?.midnightPolicyId
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {selectedCampaign?.midnightPolicyId
                      ? 'Policy Registered in DB'
                      : 'Default Campaign Policy'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMidnightClaimMode('local');
                      setLiveStage('idle');
                      setLiveStatusText(null);
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      midnightClaimMode === 'local'
                        ? 'border-[#0B1F3A] bg-white ring-1 ring-[#0B1F3A] text-[#0B1F3A]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                    }`}
                  >
                    <span className="block font-semibold">Local Privacy Proof</span>
                    <span className="block text-[10px] text-slate-500">
                      Offline check (mn-local-...)
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMidnightClaimMode('preview');
                      setMidnightProof(null);
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      midnightClaimMode === 'preview'
                        ? 'border-[#0B3B2E] bg-white ring-1 ring-[#0B3B2E] text-[#0B3B2E]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                    }`}
                  >
                    <span className="block font-semibold">Live Midnight Preview</span>
                    <span className="block text-[10px] text-slate-500">
                      Lace + ZK prover (on-chain)
                    </span>
                  </button>
                </div>

                {midnightClaimMode === 'local' ? (
                  <button
                    type="button"
                    onClick={handleGenerateMidnightProof}
                    disabled={generatingProof}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden={true} />
                    <span>{generatingProof ? 'Generating Proof...' : 'Generate Local Privacy Proof'}</span>
                  </button>
                ) : (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden={true} />
                      <span>
                        On-chain claim will prove eligibility via localhost:6300 and submit through Lace Midnight Preview.
                      </span>
                    </p>
                    <p className="font-mono text-[10px] text-emerald-800 break-all">
                      Contract: {DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS}
                    </p>
                    {liveStatusText && (
                      <p className="flex items-center gap-1.5 pt-1 font-medium text-[#0B1F3A]">
                        {liveStage !== 'completed' && liveStage !== 'failed' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden={true} />
                        )}
                        <span>{liveStatusText}</span>
                      </p>
                    )}
                  </div>
                )}

                {midnightProof && (
                  <div
                    className={`rounded-lg border p-2.5 text-[11px] flex items-start gap-2 ${
                      midnightProof.eligible
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                  >
                    {midnightProof.eligible ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden={true} />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {midnightProof.eligible
                          ? 'Eligible — Local Privacy Proof Generated (Not Submitted On-Chain)'
                          : midnightProof.reason}
                      </p>
                      {midnightProof.eligible && (
                        <p className="mt-0.5 font-mono break-all">
                          Ref: {midnightProof.proofReference} · Proof server:{' '}
                          {midnightProof.proofServerHealthy ? 'healthy' : 'offline (local check)'}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="rounded-xl bg-[#F6F7F9] p-3 text-xs text-slate-600 leading-relaxed ring-1 ring-inset ring-slate-900/[0.05]">
            Privacy reminder: Log quantity, batch receipts, and relief hubs only. Beneficiary personal information is never recorded or stored in this table.
          </p>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] disabled:opacity-50 transition-colors"
            >
              {loading ? 'Recording...' : 'Record Distribution'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
