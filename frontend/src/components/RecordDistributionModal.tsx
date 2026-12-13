import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X, PackageCheck, ShieldCheck, Lock } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import {
  fetchBeneficiaryCommitments,
  fulfillClaimDistribution,
  resolveDistributionTargetCampaign,
  type BeneficiaryCommitment,
} from '../services/midnight/midnightClaimCodeService';
import {
  fetchBeneficiaryEntitlements,
  fetchCampaignInventory,
  fulfillInventoryHandoff,
  roundMoney,
  type BeneficiaryEntitlementRecord,
  type InventoryItemRecord,
} from '../services/accountabilityService';
import { formatLKR } from '../utils/formatters';

interface RecordDistributionModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  defaultCampaignId?: string;
  fulfillCommitment?: BeneficiaryCommitment | null;
  onFulfillSuccess?: () => Promise<void> | void;
  onRecordDistribution: (payload: {
    campaignId: string;
    description: string;
    quantity: number;
    distributionDate?: string;
    evidenceReference?: string;
    isPublicEvidence?: boolean;
  }) => Promise<void>;
}

export function RecordDistributionModal({
  isOpen,
  onClose,
  campaigns,
  defaultCampaignId,
  fulfillCommitment,
  onFulfillSuccess,
  onRecordDistribution,
}: RecordDistributionModalProps) {
  const isLockedToClaim = Boolean(fulfillCommitment?.id);
  const [campaignId, setCampaignId] = useState(
    fulfillCommitment
      ? fulfillCommitment.campaignId || ''
      : defaultCampaignId || campaigns[0]?.id || '',
  );
  const [selectedCommitmentId, setSelectedCommitmentId] = useState<string>(
    fulfillCommitment?.id || '',
  );
  const [availableClaims, setAvailableClaims] = useState<BeneficiaryCommitment[]>([]);
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [distributionDate, setDistributionDate] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [isPublicEvidence, setIsPublicEvidence] = useState(false);
  const [entitlement, setEntitlement] = useState<BeneficiaryEntitlementRecord | null>(null);
  const [inventoryById, setInventoryById] = useState<Record<string, InventoryItemRecord>>({});
  const [deliveredQtys, setDeliveredQtys] = useState<Record<string, string>>({});
  const [discrepancyReason, setDiscrepancyReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const descRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const isDirty =
    description.trim() !== '' || quantity.trim() !== '' || isPublicEvidence;
  const requestCloseRef = useRef<() => void>(() => {});
  requestCloseRef.current = () => {
    if (loading) return;
    if (isDirty && typeof window !== 'undefined') {
      if (!window.confirm('You have unsaved aid distribution details. Discard changes?')) {
        return;
      }
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;

      const preferredId = fulfillCommitment
        ? fulfillCommitment.campaignId || ''
        : (defaultCampaignId && campaigns.find((c) => c.id === defaultCampaignId)?.id) ||
          campaigns[0]?.id ||
          '';

      setCampaignId(preferredId);
      setSelectedCommitmentId(fulfillCommitment?.id || '');
      setDescription('');
      setQuantity('');
      setDistributionDate(new Date().toISOString().split('T')[0]);
      setEvidenceRef(`DIST-BATCH-${Math.floor(Math.random() * 90000 + 10000)}`);
      setIsPublicEvidence(false);
      setErrorMessage(null);
      setTimeout(() => descRef.current?.focus(), 50);
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isLockedToClaim || !campaignId) {
      setAvailableClaims([]);
      return;
    }
    let active = true;
    void fetchBeneficiaryCommitments(campaignId).then((res) => {
      if (!active) return;
      const unclaimedHandoffs = res.data.filter(
        (c) => c.claimStatus === 'claimed' && c.contractVersion === 'v2' && Boolean(c.claimTxId),
      );
      setAvailableClaims(unclaimedHandoffs);
    });
    return () => {
      active = false;
    };
  }, [isOpen, isLockedToClaim, campaignId]);

  if (!isOpen) return null;

  const activeCommitment =
    fulfillCommitment ||
    availableClaims.find((c) => c.id === selectedCommitmentId) ||
    null;

  useEffect(() => {
    if (!isOpen || !activeCommitment?.id || !activeCommitment.campaignId) {
      setEntitlement(null);
      return;
    }
    let active = true;
    void Promise.all([
      fetchBeneficiaryEntitlements(activeCommitment.campaignId),
      fetchCampaignInventory(activeCommitment.campaignId),
    ]).then(([entRes, invRes]) => {
      if (!active) return;
      const invMap: Record<string, InventoryItemRecord> = {};
      for (const item of invRes.data) invMap[item.id] = item;
      setInventoryById(invMap);
      const match = entRes.data.find((e) => e.commitmentId === activeCommitment.id) ?? null;
      setEntitlement(match);
      if (match) {
        const qtys: Record<string, string> = {};
        for (const it of match.itemsSnapshot) {
          qtys[it.inventoryItemId] = String(it.quantity);
        }
        setDeliveredQtys(qtys);
        setDiscrepancyReason('');
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, activeCommitment?.id, activeCommitment?.campaignId]);

  const targetResolution = resolveDistributionTargetCampaign(
    campaigns,
    activeCommitment,
    campaignId,
  );
  const effectiveCampaignId = targetResolution.effectiveCampaignId;
  const selectedCampaign = campaigns.find((c) => c.id === effectiveCampaignId);

  const hasEntitlementItems = Boolean(entitlement && entitlement.itemsSnapshot.length > 0);
  const hasVariance =
    hasEntitlementItems &&
    entitlement!.itemsSnapshot.some(
      (it) => Number(deliveredQtys[it.inventoryItemId] ?? it.quantity) !== it.quantity,
    );
  const calculatedProcurementCost = hasEntitlementItems
    ? roundMoney(
        entitlement!.itemsSnapshot.reduce(
          (sum, it) =>
            sum + (Number(deliveredQtys[it.inventoryItemId] ?? it.quantity) || 0) * it.unitCost,
          0,
        ),
      )
    : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (activeCommitment && !targetResolution.isClaimBound) {
      setErrorMessage(targetResolution.error || 'Claim record is not bound to a campaign.');
      return;
    }
    if (!effectiveCampaignId) {
      setErrorMessage('Please select a target campaign.');
      return;
    }

    if (activeCommitment && hasEntitlementItems && entitlement) {
      if (hasVariance && !discrepancyReason.trim()) {
        setErrorMessage('Please provide a reason when delivered quantities differ from assigned quantities.');
        return;
      }
      setLoading(true);
      try {
        const res = await fulfillInventoryHandoff({
          commitmentId: activeCommitment.id,
          deliveredItems: entitlement.itemsSnapshot.map((it) => ({
            inventoryItemId: it.inventoryItemId,
            assignedQuantity: it.quantity,
            deliveredQuantity: Math.max(0, Number(deliveredQtys[it.inventoryItemId] ?? it.quantity) || 0),
          })),
          distributionDate: distributionDate || new Date().toISOString().split('T')[0],
          evidenceReference: evidenceRef.trim() || undefined,
          isPublicEvidence,
          discrepancyReason: hasVariance ? discrepancyReason.trim() : undefined,
        });
        if (!res.ok) {
          setLoading(false);
          setErrorMessage(res.error || 'Could not record inventory-linked aid handoff.');
          return;
        }
        if (onFulfillSuccess) {
          await onFulfillSuccess();
        }
        setLoading(false);
        onClose();
        return;
      } catch (err) {
        setLoading(false);
        setErrorMessage((err as Error).message || 'Failed to record inventory handoff.');
        return;
      }
    }

    if (!description.trim()) {
      setErrorMessage('Please provide a description of the distributed aid items.');
      return;
    }
    const numQty = Number(quantity);
    if (!Number.isFinite(numQty) || numQty <= 0) {
      setErrorMessage('Distribution quantity must be a positive number.');
      return;
    }

    setLoading(true);
    try {
      if (activeCommitment) {
        const res = await fulfillClaimDistribution({
          commitmentId: activeCommitment.id,
          description: description.trim(),
          quantity: Math.round(numQty),
          distributionDate: distributionDate || new Date().toISOString().split('T')[0],
          evidenceReference: evidenceRef.trim() || undefined,
          isPublicEvidence,
        });
        if (!res.ok) {
          setLoading(false);
          setErrorMessage(res.error || 'Could not record claim-linked aid handoff.');
          return;
        }
        if (onFulfillSuccess) {
          await onFulfillSuccess();
        }
        setLoading(false);
        onClose();
        return;
      }

      await onRecordDistribution({
        campaignId: effectiveCampaignId,
        description: description.trim(),
        quantity: Math.round(numQty),
        distributionDate: distributionDate || undefined,
        evidenceReference: evidenceRef.trim() || undefined,
        isPublicEvidence,
      });
      setLoading(false);
      onClose();
    } catch (err) {
      setLoading(false);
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
        onClick={() => requestCloseRef.current()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-800 ring-1 ring-teal-900/10">
              <PackageCheck className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h2 id="record-distribution-title" className="font-display text-base font-bold text-slate-950">
                {activeCommitment ? 'Record Aid Handoff' : 'Record Aid Distribution'}
              </h2>
              <p className="text-xs text-slate-500">
                {activeCommitment
                  ? 'Fulfill a confirmed private claim and record physical delivery.'
                  : 'Log NGO-reported field delivery quantities for a relief campaign.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => requestCloseRef.current()}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMessage && (
            <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-700 font-medium">
              {errorMessage}
            </div>
          )}

          {activeCommitment && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-950">
                <ShieldCheck className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
                <span>Linked to Confirmed Private Claim</span>
              </div>
              <p className="text-emerald-900">
                Reference:{' '}
                <span className="font-mono font-semibold">
                  {activeCommitment.label || `${activeCommitment.commitment.slice(0, 12)}...`}
                </span>
              </p>
              {activeCommitment.claimTxId && (
                <p className="text-[11px] text-emerald-800 font-mono truncate">
                  Claim Tx: {activeCommitment.claimTxId}
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="dist-campaign" className="block text-xs font-semibold text-slate-700">
              Target Campaign
            </label>
            <div className="relative mt-1.5">
              <select
                id="dist-campaign"
                value={effectiveCampaignId}
                disabled={isLockedToClaim}
                onChange={(e) => {
                  setCampaignId(e.target.value);
                  setSelectedCommitmentId('');
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0B3B2E] focus:outline-none focus:ring-2 focus:ring-[#0B3B2E]/20 disabled:bg-slate-100 disabled:text-slate-600"
              >
                {activeCommitment && !targetResolution.isClaimBound && (
                  <option value="">
                    {activeCommitment.campaignId
                      ? 'Bound campaign unavailable in workspace'
                      : 'Unbound claim — no campaign associated'}
                  </option>
                )}
                {campaigns.map((camp) => (
                  <option key={camp.id} value={camp.id}>
                    {camp.name} ({camp.location})
                  </option>
                ))}
              </select>
              {isLockedToClaim && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="h-3 w-3" aria-hidden={true} />
                  <span>
                    {targetResolution.isClaimBound && selectedCampaign
                      ? `Campaign locked to the selected claim (${selectedCampaign.name}).`
                      : targetResolution.error || 'Claim record is not bound to a campaign.'}
                  </span>
                </p>
              )}
            </div>
          </div>

          {!isLockedToClaim && availableClaims.length > 0 && (
            <div>
              <label htmlFor="dist-claim-select" className="block text-xs font-semibold text-slate-700">
                Link to Confirmed Claim (Optional)
              </label>
              <select
                id="dist-claim-select"
                value={selectedCommitmentId}
                onChange={(e) => setSelectedCommitmentId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-[#0B3B2E] focus:outline-none"
              >
                <option value="">General NGO distribution (no linked private claim)</option>
                {availableClaims.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label || `Credential ${c.commitment.slice(0, 12)}...`} — Claimed{' '}
                    {new Date(c.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasEntitlementItems && entitlement ? (
            <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0B1F3A]">
                  Assigned Entitlement: {entitlement.packageName}
                </span>
                <span className="font-mono font-semibold text-[#0B3B2E]">
                  Cost: {formatLKR(calculatedProcurementCost)}
                </span>
              </div>
              <div className="space-y-2">
                {entitlement.itemsSnapshot.map((it) => {
                  const inv = inventoryById[it.inventoryItemId];
                  return (
                    <div key={it.inventoryItemId} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {it.itemName} (Assigned: {it.quantity} {it.unit})
                        </span>
                        {inv && (
                          <span className="text-[11px] text-slate-500">
                            Stock: {inv.availableQuantity} avail · {inv.reservedQuantity} reserved
                          </span>
                        )}
                      </div>
                      <label className="flex items-center justify-between gap-2 text-[11px] text-slate-700">
                        <span>Actual delivered quantity ({it.unit})</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={deliveredQtys[it.inventoryItemId] ?? String(it.quantity)}
                          onChange={(e) =>
                            setDeliveredQtys((prev) => ({
                              ...prev,
                              [it.inventoryItemId]: e.target.value,
                            }))
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
              {hasVariance && (
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900">
                    Delivery Variance Reason <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={discrepancyReason}
                    onChange={(e) => setDiscrepancyReason(e.target.value)}
                    placeholder="Explain why delivered quantity differs from assigned entitlement"
                    className="mt-1 w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="dist-desc" className="block text-xs font-semibold text-slate-700">
                  Aid Package / Items Distributed <span className="text-red-600">*</span>
                </label>
                <input
                  ref={descRef}
                  id="dist-desc"
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., Dry-Ration Family Packs (Rice, Lentils, Oil)"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none focus:ring-2 focus:ring-[#0B3B2E]/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="dist-qty" className="block text-xs font-semibold text-slate-700">
                    Units Distributed <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="dist-qty"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="e.g., 25"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none focus:ring-2 focus:ring-[#0B3B2E]/20"
                  />
                </div>

                <div>
                  <label htmlFor="dist-date" className="block text-xs font-semibold text-slate-700">
                    Distribution Date
                  </label>
                  <input
                    id="dist-date"
                    type="date"
                    value={distributionDate}
                    onChange={(e) => setDistributionDate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0B3B2E] focus:outline-none focus:ring-2 focus:ring-[#0B3B2E]/20"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label htmlFor="dist-ref" className="block text-xs font-semibold text-slate-700">
              Batch / Dispatch Reference (Non-PII)
            </label>
            <input
              id="dist-ref"
              type="text"
              value={evidenceRef}
              onChange={(e) => setEvidenceRef(e.target.value)}
              placeholder="e.g., DIST-BATCH-001"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none focus:ring-2 focus:ring-[#0B3B2E]/20"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isPublicEvidence}
              onChange={(e) => setIsPublicEvidence(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#0B3B2E] focus:ring-[#0B3B2E]"
            />
            <span>
              <strong className="font-semibold text-slate-900">Approve for Public Transparency Portal</strong>
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Include this dispatch record in public campaign reports. Never include beneficiary names or personal details.
              </span>
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => requestCloseRef.current()}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || Boolean(activeCommitment && !targetResolution.isClaimBound)}
              className="inline-flex items-center justify-center rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] disabled:opacity-60 transition-colors"
            >
              {loading
                ? 'Saving...'
                : activeCommitment
                  ? 'Confirm Aid Handoff'
                  : 'Record Distribution'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
