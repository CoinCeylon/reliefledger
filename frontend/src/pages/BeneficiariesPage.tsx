import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { Campaign, DistributionRecord } from '../types/disasterFund';
import {
  fetchBeneficiaryCommitments,
  fetchMidnightServiceHealth,
  MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  partitionBeneficiaryCommitments,
  registerAnonymousBeneficiary,
  registerAnonymousBeneficiaryWithLace,
  resolveLinkedDistribution,
  type BeneficiaryCommitment,
  type RegisteredBeneficiary,
} from '../services/midnight/midnightClaimCodeService';
import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import {
  connectMidnightWallet,
  formatMidnightWalletError,
} from '../services/midnight/midnightWalletService';
import type { MidnightExecutionMode } from '../services/midnight/laceAssistedPocService';
import { LaceFallbackBanner } from '../components/midnight/LaceFallbackBanner';
import {
  verifyMidnightProofOnPreview,
  type MidnightPublicVerificationResult,
} from '../services/midnight/midnightPublicVerification';
import {
  createAidPackage,
  fetchAidPackages,
  fetchBeneficiaryEntitlements,
  fetchCampaignAcknowledgements,
  fetchCampaignInventory,
  releaseUnclaimedEntitlement,
  reserveEntitlement,
  roundMoney,
  type AidPackageRecord,
  type BeneficiaryAcknowledgementRecord,
  type BeneficiaryEntitlementRecord,
  type InventoryItemRecord,
} from '../services/accountabilityService';
import {
  computeBeneficiariesSummary,
  computeClaimCodeOverviewStats,
  filterEligibilityClaimDistributions,
  type ClaimFilterStatus,
} from '../services/midnight/beneficiariesAnalytics';
import {
  getPendingClaimReconciliations,
  type PendingMidnightClaimReconciliation,
} from '../services/midnight/midnightReconciliationService';

interface BeneficiariesPageProps {
  campaigns: Campaign[];
  distributions: DistributionRecord[];
  refreshKey?: number;
  onOpenRecordDistribution: (campaignId?: string, commitment?: BeneficiaryCommitment) => void;
  onNavigateToCampaigns: () => void;
  onNavigateToSettings: () => void;
  onReturnToOverview: () => void;
}

export function BeneficiariesPage({
  campaigns,
  distributions,
  refreshKey = 0,
  onOpenRecordDistribution,
  onNavigateToCampaigns,
  onNavigateToSettings,
  onReturnToOverview,
}: BeneficiariesPageProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [recordSearch, setRecordSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ClaimFilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [verifications, setVerifications] = useState<
    Record<string, MidnightPublicVerificationResult>
  >({});
  const [verifying, setVerifying] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [pendingClaims, setPendingClaims] = useState<PendingMidnightClaimReconciliation[]>([]);

  // Primary Protocol B v2 registration state
  const regSectionRef = useRef<HTMLElement | null>(null);
  const [regCampaignId, setRegCampaignId] = useState<string>(campaigns[0]?.id || '');
  const [regNote, setRegNote] = useState('');
  const [registeringCode, setRegisteringCode] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [executionMode, setExecutionMode] = useState<MidnightExecutionMode>('backend-automated');
  const [laceApi, setLaceApi] = useState<ConnectedAPI | null>(null);
  const [laceAddress, setLaceAddress] = useState<string | null>(null);
  const [laceProgress, setLaceProgress] = useState<string | null>(null);

  const refreshMidnightExecutionMode = useCallback(async () => {
    const health = await fetchMidnightServiceHealth();
    setExecutionMode(health.executionMode);
    return health.executionMode;
  }, []);

  useEffect(() => {
    void refreshMidnightExecutionMode();
  }, [refreshMidnightExecutionMode]);

  const handleConnectLaceFallback = async () => {
    setRegError(null);
    try {
      const { api, snapshot } = await connectMidnightWallet();
      if (!snapshot.hasSufficientDust) {
        setRegError('Insufficient tDUST in Lace Midnight Preview to fund transaction fees.');
        return;
      }
      setLaceApi(api);
      setLaceAddress(snapshot.shortAddress);
    } catch (err) {
      setRegError(formatMidnightWalletError(err));
    }
  };
  const [issuedCode, setIssuedCode] = useState<RegisteredBeneficiary | null>(null);
  const [claimQrDataUrl, setClaimQrDataUrl] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [commitments, setCommitments] = useState<BeneficiaryCommitment[]>([]);
  const [commitmentsError, setCommitmentsError] = useState<string | null>(null);
  const [expandedHandoffId, setExpandedHandoffId] = useState<string | null>(null);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemRecord[]>([]);
  const [aidPackages, setAidPackages] = useState<AidPackageRecord[]>([]);
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');
  const [entitlements, setEntitlements] = useState<BeneficiaryEntitlementRecord[]>([]);
  const [acknowledgements, setAcknowledgements] = useState<BeneficiaryAcknowledgementRecord[]>([]);
  const [showNewPackageForm, setShowNewPackageForm] = useState(false);
  const [pkgName, setPkgName] = useState('');
  const [pkgLocation, setPkgLocation] = useState('');
  const [pkgInstructions, setPkgInstructions] = useState('');
  const [pkgPeriod, setPkgPeriod] = useState('');
  const [pkgItemQtys, setPkgItemQtys] = useState<Record<string, string>>({});
  const [savingPkg, setSavingPkg] = useState(false);

  useEffect(() => {
    if (!regCampaignId && campaigns[0]) {
      setRegCampaignId(campaigns[0].id);
    }
  }, [campaigns, regCampaignId]);

  const loadCommitments = useCallback(async () => {
    const [res, entRes, ackRes] = await Promise.all([
      fetchBeneficiaryCommitments(selectedCampaignId),
      fetchBeneficiaryEntitlements(selectedCampaignId),
      fetchCampaignAcknowledgements(selectedCampaignId),
    ]);
    setCommitments(res.data);
    setCommitmentsError(res.error);
    setEntitlements(entRes.data);
    setAcknowledgements(ackRes.data);
  }, [selectedCampaignId]);

  const loadRegCampaignAssets = useCallback(async () => {
    if (!regCampaignId) {
      setInventoryItems([]);
      setAidPackages([]);
      return;
    }
    const [invRes, pkgRes] = await Promise.all([
      fetchCampaignInventory(regCampaignId),
      fetchAidPackages(regCampaignId),
    ]);
    setInventoryItems(invRes.data);
    setAidPackages(pkgRes.data);
    if (pkgRes.data.length > 0 && !pkgRes.data.some((p) => p.id === selectedPackageId)) {
      setSelectedPackageId(pkgRes.data[0].id);
    }
  }, [regCampaignId, selectedPackageId]);

  useEffect(() => {
    void loadCommitments();
  }, [loadCommitments, refreshKey]);

  useEffect(() => {
    void loadRegCampaignAssets();
  }, [loadRegCampaignAssets, refreshKey]);

  const handleCreateAidPackage = async () => {
    if (!regCampaignId || !pkgName.trim()) {
      setRegError('Enter an aid package name.');
      return;
    }
    const camp = campaigns.find((c) => c.id === regCampaignId);
    const items = inventoryItems
      .map((inv) => {
        const q = Number(pkgItemQtys[inv.id] || 0);
        if (!Number.isFinite(q) || q <= 0) return null;
        return {
          inventoryItemId: inv.id,
          itemName: inv.itemName,
          unit: inv.unit,
          quantity: q,
          unitCost: inv.unitCost,
          lineValue: roundMoney(q * inv.unitCost),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (items.length === 0) {
      setRegError('Specify a positive quantity for at least one available inventory item.');
      return;
    }
    setSavingPkg(true);
    setRegError(null);
    const res = await createAidPackage({
      organizationId: camp?.organizationId || inventoryItems[0]?.organizationId || '',
      campaignId: regCampaignId,
      name: pkgName.trim(),
      collectionLocation: pkgLocation,
      collectionInstructions: pkgInstructions,
      collectionPeriod: pkgPeriod,
      items,
    });
    setSavingPkg(false);
    if (res.error || !res.data) {
      setRegError(res.error || 'Could not create aid package.');
      return;
    }
    setShowNewPackageForm(false);
    setPkgName('');
    setPkgItemQtys({});
    await loadRegCampaignAssets();
    setSelectedPackageId(res.data.id);
  };

  const handleRegisterAnonymousBeneficiary = async () => {
    if (!regCampaignId) {
      setRegError('Select a campaign first.');
      return;
    }
    setRegisteringCode(true);
    setRegError(null);

    let reservedEntitlementId: string | undefined;
    const chosenPkg = aidPackages.find((p) => p.id === selectedPackageId) ?? null;
    if (chosenPkg) {
      const resv = await reserveEntitlement({
        campaignId: regCampaignId,
        packageId: chosenPkg.id,
        packageName: chosenPkg.name,
        items: chosenPkg.items.map((it) => ({
          inventoryItemId: it.inventoryItemId,
          unit: it.unit,
          quantity: it.quantity,
        })),
        collectionLocation: chosenPkg.collectionLocation || undefined,
        collectionInstructions: chosenPkg.collectionInstructions || undefined,
        collectionPeriod: chosenPkg.collectionPeriod || undefined,
      });
      if (!resv.ok || !resv.entitlementId) {
        setRegisteringCode(false);
        setRegError(resv.error || 'Could not reserve inventory for aid package.');
        return;
      }
      reservedEntitlementId = resv.entitlementId;
    }

    const activeMode = registeringCode ? executionMode : await refreshMidnightExecutionMode();
    if (activeMode === 'unavailable') {
      setRegisteringCode(false);
      setRegError('Midnight transaction and proving services are currently unavailable.');
      return;
    }

    const res =
      activeMode === 'lace-assisted'
        ? await registerAnonymousBeneficiaryWithLace(regCampaignId, regNote, reservedEntitlementId, {
            connectedApi: laceApi,
            onProgress: (msg) => setLaceProgress(msg),
          })
        : await registerAnonymousBeneficiary(
            regCampaignId,
            regNote,
            fetch,
            reservedEntitlementId,
          );
    setLaceProgress(null);
    setRegisteringCode(false);
    if (res.error || !res.data) {
      if (reservedEntitlementId) {
        await releaseUnclaimedEntitlement(reservedEntitlementId).catch(() => undefined);
      }
      setRegError(res.error || 'Could not register beneficiary.');
      return;
    }
    setIssuedCode(res.data);
    setCodeCopied(false);
    setRegNote('');
    try {
      const qrUrl = await QRCode.toDataURL(res.data.claimCode, {
        width: 160,
        margin: 1,
        color: { dark: '#0B1F3A', light: '#FFFFFF' },
      });
      setClaimQrDataUrl(qrUrl);
    } catch {
      setClaimQrDataUrl(null);
    }
    void loadCommitments();
    void loadRegCampaignAssets();
  };

  const handleCopyClaimCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode.claimCode);
      setCodeCopied(true);
    } catch {
      setCodeCopied(false);
    }
  };

  const claimDistributions = useMemo(
    () => distributions.filter((d) => Boolean(d.midnightProofRef?.trim())),
    [distributions],
  );

  const runVerificationPass = useCallback(async () => {
    setPendingClaims(getPendingClaimReconciliations());
    if (claimDistributions.length === 0) {
      setVerifications({});
      setVerifying(false);
      return;
    }

    setVerifying(true);
    setVerificationError(null);
    try {
      const refCounts = new Map<string, number>();
      for (const dist of claimDistributions) {
        const key = (dist.midnightProofRef || '').trim();
        refCounts.set(key, (refCounts.get(key) || 0) + 1);
      }

      const entries = await Promise.all(
        claimDistributions.map(async (dist) => {
          const key = (dist.midnightProofRef || '').trim();
          const res = await verifyMidnightProofOnPreview(dist.midnightProofRef, {
            isReusedReference: (refCounts.get(key) || 0) > 1,
          });
          return [dist.id, res] as const;
        }),
      );
      setVerifications(Object.fromEntries(entries));
    } catch (err) {
      setVerificationError(
        err instanceof Error
          ? err.message
          : 'Unable to verify historical records right now.',
      );
    } finally {
      setVerifying(false);
    }
  }, [claimDistributions]);

  useEffect(() => {
    void runVerificationPass();
  }, [runVerificationPass]);

  const overviewStats = useMemo(
    () => computeClaimCodeOverviewStats(commitments),
    [commitments],
  );

  const legacySummary = useMemo(
    () => computeBeneficiariesSummary(campaigns, distributions, verifications),
    [campaigns, distributions, verifications],
  );

  const filteredCommitments = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    if (!q) return commitments;
    return commitments.filter((row) => {
      const campName = campaigns.find((c) => c.id === row.campaignId)?.name || '';
      return [
        row.label || '',
        row.commitment,
        row.txId || '',
        row.claimTxId || '',
        campName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [commitments, recordSearch, campaigns]);

  const { boundCommitments, unboundLegacyCommitments } = useMemo(
    () => partitionBeneficiaryCommitments(filteredCommitments),
    [filteredCommitments],
  );

  const filteredLegacyClaims = useMemo(
    () =>
      filterEligibilityClaimDistributions(distributions, verifications, {
        campaignId: selectedCampaignId,
        statusFilter,
        searchQuery,
      }),
    [distributions, verifications, selectedCampaignId, statusFilter, searchQuery],
  );

  const getStatusPresentation = (row: BeneficiaryCommitment) => {
    if (row.status === 'failed') {
      return {
        claimLabel: 'Registration failed',
        claimClass: 'bg-red-50 text-red-800 border-red-200',
        fulfillmentLabel: null,
        fulfillmentClass: '',
      };
    }
    if (row.status === 'pending') {
      return {
        claimLabel: 'Claim pending',
        claimClass: 'bg-amber-50 text-amber-800 border-amber-200',
        fulfillmentLabel: null,
        fulfillmentClass: '',
      };
    }
    if (row.claimStatus === 'fulfilled') {
      return {
        claimLabel: 'Claim confirmed',
        claimClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        fulfillmentLabel: 'Aid handoff recorded',
        fulfillmentClass: 'bg-emerald-50 text-emerald-900 border-emerald-300',
      };
    }
    if (row.claimStatus === 'claimed') {
      return {
        claimLabel: 'Claim confirmed',
        claimClass: 'bg-blue-50 text-blue-800 border-blue-200',
        fulfillmentLabel: 'Awaiting aid handoff',
        fulfillmentClass: 'bg-amber-50 text-amber-900 border-amber-300',
      };
    }
    return {
      claimLabel: 'Awaiting claim',
      claimClass: 'bg-slate-100 text-slate-700 border-slate-200',
      fulfillmentLabel: null,
      fulfillmentClass: '',
    };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950">
            Beneficiaries
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage private aid claims and track distributions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onReturnToOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden={true} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenRecordDistribution(selectedCampaignId !== 'all' ? selectedCampaignId : undefined)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden={true} />
            <span>Record distribution</span>
          </button>
          <button
            type="button"
            onClick={() => regSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] transition-colors"
          >
            <UserPlus className="h-4 w-4" aria-hidden={true} />
            <span>Register beneficiary</span>
          </button>
        </div>
      </div>

      {/* Pending DB Reconciliation Alert (for legacy claims if any exist in localStorage) */}
      {pendingClaims.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
            <div>
              <p className="font-semibold">
                {pendingClaims.length} confirmed claim(s) awaiting database sync
              </p>
              <p className="text-amber-900 mt-0.5">
                Open Record distribution to finish saving your confirmed reference.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenRecordDistribution(pendingClaims[0]?.campaignId)}
            className="shrink-0 rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#082C22]"
          >
            Open Recovery
          </button>
        </div>
      )}

      {/* Concise Privacy Notice */}
      <section
        aria-label="Beneficiary privacy guidance"
        className="surface-card rounded-xl p-4 border-l-4 border-l-[#0B3B2E] flex items-start gap-3"
      >
        <Lock className="h-4 w-4 shrink-0 text-[#0B3B2E] mt-0.5" aria-hidden={true} />
        <p className="text-xs leading-relaxed text-slate-600">
          Private claim credentials are issued once for beneficiary handoff and never saved in plaintext.{' '}
          <span className="font-semibold text-slate-800">
            Do not enter personal names, national IDs, phone numbers, or addresses in optional reference notes.
          </span>
        </p>
      </section>

      {/* Primary Workflow Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered credentials</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {overviewStats.registeredCredentials}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Issued credentials (not unique human headcount)
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Confirmed claims</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1F3A] tabular-nums">
            {overviewStats.confirmedClaims}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Verified aid claims (not physical deliveries)
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Awaiting aid handoff</p>
          <p className="mt-2 font-display text-2xl font-bold text-amber-800 tabular-nums">
            {overviewStats.awaitingHandoff}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Confirmed claims ready for distribution
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Completed handoffs</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B3B2E] tabular-nums">
            {overviewStats.completedHandoffs}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Claims linked to recorded distributions
          </p>
        </div>
      </div>

      {/* Primary Registration Panel */}
      <section
        ref={regSectionRef}
        aria-label="Register beneficiary"
        className="surface-card rounded-xl p-5 space-y-4"
      >
        <div className="border-b border-slate-100 pb-3">
          <h3 className="font-display text-base font-bold text-slate-950 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
            <span>Register beneficiary</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Each credential is campaign-specific and permits one successful claim. Beneficiaries redeem it on the public campaign page without logging in or using a wallet—and do not need a new credential to check an existing claim or retry an unsuccessful one.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-700">
            Campaign
            <select
              value={regCampaignId}
              onChange={(e) => setRegCampaignId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B3B2E] focus:outline-none"
            >
              {campaigns.length === 0 && <option value="">No campaigns available</option>}
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Optional non-sensitive reference
            <input
              type="text"
              value={regNote}
              maxLength={80}
              onChange={(e) => setRegNote(e.target.value)}
              placeholder="e.g. Household #12 (no names or IDs)"
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none"
            />
          </label>
        </div>

        <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-3.5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex-1 min-w-[200px] font-medium text-slate-700">
              Assigned Aid Package (reserves campaign inventory atomically)
              <select
                value={selectedPackageId}
                onChange={(e) => setSelectedPackageId(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="">No inventory package (credential-only registration)</option>
                {aidPackages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.items.map((i) => `${i.itemName} ${i.quantity}${i.unit}`).join(', ')})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setShowNewPackageForm((v) => !v)}
              className="mt-4 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B3B2E] hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{showNewPackageForm ? 'Cancel New Package' : 'Create Aid Package'}</span>
            </button>
          </div>

          {showNewPackageForm && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
              <p className="font-semibold text-[#0B1F3A]">Create Campaign Aid Package from Available Inventory</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="Package name (e.g. Emergency Food Package)"
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder="Collection location (optional)"
                  value={pkgLocation}
                  onChange={(e) => setPkgLocation(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder="Collection period (optional)"
                  value={pkgPeriod}
                  onChange={(e) => setPkgPeriod(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder="Collection instructions (optional)"
                  value={pkgInstructions}
                  onChange={(e) => setPkgInstructions(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              {inventoryItems.length === 0 ? (
                <p className="text-[11px] text-amber-800">
                  No inventory available for this campaign yet. Record itemized procurement in Expenses first.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {inventoryItems.map((inv) => (
                    <label key={inv.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span>
                        {inv.itemName} (Available: <strong>{inv.availableQuantity} {inv.unit}</strong>)
                      </span>
                      <input
                        type="number"
                        min="0"
                        max={inv.availableQuantity}
                        step="any"
                        placeholder={`0 ${inv.unit}`}
                        value={pkgItemQtys[inv.id] || ''}
                        onChange={(e) =>
                          setPkgItemQtys((prev) => ({ ...prev, [inv.id]: e.target.value }))
                        }
                        className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}
              <button
                type="button"
                disabled={savingPkg || inventoryItems.length === 0}
                onClick={() => void handleCreateAidPackage()}
                className="rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
              >
                {savingPkg ? 'Saving...' : 'Save Aid Package'}
              </button>
            </div>
          )}
        </div>

        <LaceFallbackBanner
          executionMode={executionMode}
          laceConnected={Boolean(laceApi)}
          laceAddress={laceAddress}
          operationPending={registeringCode}
          onConnectLace={() => void handleConnectLaceFallback()}
          onContinueWithLace={() => void handleRegisterAnonymousBeneficiary()}
          onWaitForBackend={() => void refreshMidnightExecutionMode()}
        />

        {laceProgress && (
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            {laceProgress}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleRegisterAnonymousBeneficiary()}
            disabled={registeringCode || Boolean(issuedCode) || campaigns.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 text-xs font-semibold text-white hover:bg-[#082C22] disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden={true} />
            <span>
              {registeringCode ? 'Registering...' : 'Register beneficiary'}
            </span>
          </button>
        </div>

        {regError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {regError}
          </p>
        )}

        {issuedCode && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-950"
          >
            <p className="font-semibold flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
              <span>
                Private Claim Credential — Copy or scan this once for the beneficiary. It is never stored and cannot be recovered after you hide it.
              </span>
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {claimQrDataUrl && (
                <div className="shrink-0 rounded-lg border border-amber-200 bg-white p-2 self-start">
                  <img
                    src={claimQrDataUrl}
                    alt="Private one-time claim credential QR code"
                    className="h-36 w-36"
                  />
                  <span className="mt-1 block text-center text-[10px] font-medium text-slate-500">
                    Scan privately
                  </span>
                </div>
              )}
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all rounded-lg bg-white px-3 py-2 font-mono text-xs text-slate-900 ring-1 ring-amber-200">
                    {issuedCode.claimCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyClaimCode()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    {codeCopied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden={true} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden={true} />
                    )}
                    <span>{codeCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIssuedCode(null);
                    setClaimQrDataUrl(null);
                  }}
                  className="text-xs font-semibold text-amber-900 underline"
                >
                  I have handed off the credential — hide it now
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Unified Beneficiary Records */}
      <section aria-label="Beneficiary records" className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Beneficiary Records ({filteredCommitments.length})
            </h3>
            <p className="text-xs text-slate-500">
              Track registration, private claim confirmation, and aid handoff status.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" aria-hidden={true} />
              <input
                type="search"
                value={recordSearch}
                onChange={(e) => setRecordSearch(e.target.value)}
                placeholder="Search reference or campaign..."
                aria-label="Search beneficiary records"
                className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none"
              />
            </div>
            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              aria-label="Filter records by campaign"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0B3B2E] focus:outline-none"
            >
              <option value="all">All Campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadCommitments()}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B3B2E] hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </div>

        {commitmentsError && (
          <p className="text-xs text-red-600">Could not load beneficiary records: {commitmentsError}</p>
        )}

        {!commitmentsError && boundCommitments.length === 0 && unboundLegacyCommitments.length === 0 && (
          <p className="text-xs text-slate-500 py-4 text-center">
            No beneficiary records found for the current filter.
          </p>
        )}

        {boundCommitments.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {boundCommitments.map((row) => {
              const campaignName =
                campaigns.find((c) => c.id === row.campaignId)?.name || 'Unknown campaign';
              const pres = getStatusPresentation(row);
              const linkedDist =
                row.claimStatus === 'fulfilled'
                  ? resolveLinkedDistribution(row, distributions)
                  : null;
              const linkedEntitlement =
                entitlements.find((e) => e.commitmentId === row.id) ?? null;
              const linkedAck = linkedEntitlement
                ? acknowledgements.find((a) => a.entitlementId === linkedEntitlement.id) ?? null
                : null;
              const isDetailsOpen = expandedHandoffId === row.id;
              return (
                <li key={row.id} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {row.label || `Credential ${row.commitment.slice(0, 12)}...`}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {campaignName} · Registered {new Date(row.createdAt).toLocaleDateString()}
                      </p>
                      {linkedEntitlement && (
                        <p className="text-[11px] text-[#0B3B2E] mt-0.5 font-medium">
                          Package: {linkedEntitlement.packageName} (
                          {linkedEntitlement.itemsSnapshot
                            .map((i) => `${i.itemName} ${i.quantity}${i.unit}`)
                            .join(', ')}
                          ) · {linkedEntitlement.status.replace(/_/g, ' ')}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {linkedAck && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                            linkedAck.outcome === 'acknowledged'
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                              : 'bg-red-50 text-red-900 border-red-200'
                          }`}
                        >
                          {linkedAck.outcome === 'acknowledged'
                            ? 'Receipt acknowledged'
                            : 'Discrepancy reported'}
                        </span>
                      )}
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${pres.claimClass}`}>
                        {pres.claimLabel}
                      </span>
                      {pres.fulfillmentLabel && (
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${pres.fulfillmentClass}`}>
                          {pres.fulfillmentLabel}
                        </span>
                      )}
                      {row.claimStatus === 'claimed' &&
                        row.contractVersion === 'v2' &&
                        Boolean(row.claimTxId) && (
                          <button
                            type="button"
                            onClick={() => onOpenRecordDistribution(row.campaignId || undefined, row)}
                            className="rounded-lg bg-[#0B3B2E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#082C22]"
                          >
                            Record Aid Handoff
                          </button>
                        )}
                      {row.claimStatus === 'fulfilled' && (
                        <button
                          type="button"
                          onClick={() => setExpandedHandoffId(isDetailsOpen ? null : row.id)}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
                        >
                          {isDetailsOpen ? 'Hide Aid Handoff Details' : 'View Aid Handoff Details'}
                        </button>
                      )}
                    </div>
                  </div>

                  {row.claimStatus === 'fulfilled' && (
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-950">
                          Aid Received
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedHandoffId(isDetailsOpen ? null : row.id)}
                          className="text-[11px] font-semibold text-[#0B3B2E] hover:underline"
                        >
                          {isDetailsOpen ? 'Hide Distribution Details' : 'View Distribution Details'}
                        </button>
                      </div>

                      {linkedDist ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-[11px]">
                          <div>
                            <span className="text-slate-500">Item / Package: </span>
                            <strong className="text-slate-900">{linkedDist.description}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Quantity Distributed: </span>
                            <strong className="font-mono text-slate-900">
                              {linkedDist.quantity.toLocaleString('en-US')} units
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Distribution Date: </span>
                            <strong className="text-slate-900">{linkedDist.distributionDate}</strong>
                          </div>
                          {linkedDist.evidenceReference && (
                            <div>
                              <span className="text-slate-500">Batch / Dispatch Ref: </span>
                              <span className="font-mono text-slate-800">{linkedDist.evidenceReference}</span>
                            </div>
                          )}
                          <div>
                            <span className="text-slate-500">Public Transparency: </span>
                            <span className="font-medium text-slate-800">
                              {linkedDist.isPublicEvidence ? 'Approved for Public Portal' : 'Internal NGO Record'}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-600">
                          Linked distribution record ({row.distributionId || 'pending'}) is syncing.
                        </p>
                      )}

                      {isDetailsOpen && linkedDist && (
                        <div className="mt-2 rounded-lg border border-emerald-200 bg-white p-2.5 text-[11px] text-slate-700 space-y-1 font-mono break-all">
                          <div>Distribution ID: {linkedDist.id}</div>
                          <div>Campaign: {linkedDist.campaignName} ({linkedDist.campaignId})</div>
                          {linkedDist.midnightProofRef && (
                            <div>Midnight Proof Ref: {linkedDist.midnightProofRef}</div>
                          )}
                          <div>Recorded: {linkedDist.createdAt}</div>
                          {linkedAck && (
                            <div className="pt-1 border-t border-slate-200 font-sans">
                              <strong>Beneficiary Receipt ({linkedAck.outcome}):</strong>{' '}
                              {linkedAck.privateNote || 'Confirmed received as delivered.'}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <details className="text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-700 hover:text-[#0B1F3A]">
                      Verification details
                    </summary>
                    <div className="mt-1.5 space-y-1 rounded-lg border border-slate-200 bg-[#F8F9FA] p-2.5 font-mono break-all">
                      <div>Commitment: {row.commitment}</div>
                      {row.txId && <div>Registration Tx: {row.txId}</div>}
                      {row.claimTxId && <div>Claim Tx: {row.claimTxId}</div>}
                      {row.distributionId && <div>Distribution ID: {row.distributionId}</div>}
                      <div>
                        Contract: {row.contractAddress || MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS || MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS}
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}

        {unboundLegacyCommitments.length > 0 && (
          <details className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4">
            <summary className="cursor-pointer text-xs font-semibold text-amber-950">
              Legacy Records ({unboundLegacyCommitments.length}) — Unbound historical claims unavailable for fulfillment
            </summary>
            <p className="mt-2 text-[11px] text-amber-900">
              These historical records do not have an associated campaign and cannot be fulfilled through aid handoff. They are preserved read-only for auditability.
            </p>
            <ul className="mt-3 divide-y divide-amber-200/60 rounded-lg border border-amber-200 bg-white">
              {unboundLegacyCommitments.map((row) => {
                const pres = getStatusPresentation(row);
                return (
                  <li key={row.id} className="p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {row.label || `Credential ${row.commitment.slice(0, 12)}...`}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Unbound legacy claim · Registered {new Date(row.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${pres.claimClass}`}>
                          {pres.claimLabel}
                        </span>
                        <span
                          title="Historical claim is not bound to a campaign and cannot be fulfilled"
                          className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
                        >
                          Unbound — unavailable for fulfillment
                        </span>
                      </div>
                    </div>
                    <details className="text-[11px] text-slate-600">
                      <summary className="cursor-pointer font-medium text-slate-700 hover:text-[#0B1F3A]">
                        Verification details
                      </summary>
                      <div className="mt-1.5 space-y-1 rounded-lg border border-slate-200 bg-[#F8F9FA] p-2.5 font-mono break-all">
                        <div>Commitment: {row.commitment}</div>
                        {row.txId && <div>Registration Tx: {row.txId}</div>}
                        {row.claimTxId && <div>Claim Tx: {row.claimTxId}</div>}
                        <div>
                          Contract: {row.contractAddress || MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS || MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS}
                        </div>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>

      {/* Collapsed Historical Eligibility Records (Legacy Policy Claims) */}
      <details className="surface-card rounded-xl p-5">
        <summary className="cursor-pointer font-display text-sm font-bold text-slate-800 hover:text-[#0B1F3A]">
          Historical eligibility records ({claimDistributions.length})
        </summary>
        <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Legacy policy-based eligibility records preserved for independent verification ({legacySummary.confirmedPreviewClaims} confirmed). These use a separate contract and do not share nullifiers with private claim codes.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search historical ref..."
                aria-label="Search historical eligibility references"
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ClaimFilterStatus)}
                aria-label="Filter historical records by status"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="all">All Statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="local-only">Local Only</option>
                <option value="pending-or-invalid">Pending / Unverified</option>
              </select>
              <button
                type="button"
                onClick={() => void runVerificationPass()}
                disabled={verifying}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${verifying ? 'animate-spin' : ''}`} aria-hidden={true} />
                <span>{verifying ? 'Checking...' : 'Recheck'}</span>
              </button>
            </div>
          </div>

          {verificationError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {verificationError}
            </div>
          )}

          {filteredLegacyClaims.length > 0 ? (
            <div className="space-y-2.5">
              {filteredLegacyClaims.map((dist) => {
                const verified = verifications[dist.id];
                const state = verified?.state || (verifying ? 'verifying' : 'pending');
                const badgeClasses =
                  state === 'confirmed'
                    ? 'bg-emerald-50 text-emerald-900 ring-emerald-600/20'
                    : state === 'invalid'
                      ? 'bg-red-50 text-red-900 ring-red-600/25'
                      : 'bg-amber-50 text-amber-900 ring-amber-600/25';
                const StatusIcon =
                  state === 'confirmed' ? CheckCircle2 : state === 'invalid' ? ShieldAlert : ShieldCheck;
                const statusLabel =
                  state === 'confirmed'
                    ? `Confirmed (Block #${verified?.blockHeight ?? '—'})`
                    : state === 'local-only'
                      ? 'Local Proof Only'
                      : state === 'invalid'
                        ? 'Unverified Reference'
                        : state === 'unavailable'
                          ? 'Verification Unavailable'
                          : 'Pending Verification';

                return (
                  <div key={dist.id} className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#0B1F3A]">{dist.campaignName}</span>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClasses}`}>
                            <StatusIcon className="h-3 w-3" aria-hidden={true} />
                            <span>{statusLabel}</span>
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-900 mt-1">{dist.description}</p>
                        <p className="text-[11px] text-slate-500">Date: {dist.distributionDate}</p>
                      </div>
                      <span className="rounded-md bg-white px-2.5 py-1 font-mono text-xs font-bold text-[#0B3B2E] border border-slate-200">
                        {dist.quantity.toLocaleString()} units
                      </span>
                    </div>
                    <details className="text-[11px] text-slate-600">
                      <summary className="cursor-pointer font-medium text-slate-700">
                        Verification details
                      </summary>
                      <div className="mt-1.5 space-y-1 rounded-lg border border-slate-200 bg-white p-2 font-mono break-all">
                        <div>Proof Ref: {dist.midnightProofRef}</div>
                        {verified?.txHash && <div>Tx Hash: {verified.txHash}</div>}
                        {verified?.contractAddress && <div>Contract: {verified.contractAddress}</div>}
                      </div>
                    </details>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No historical eligibility records match the current filter.</p>
          )}
        </div>
      </details>

      {/* Collapsed Advanced Verification Settings */}
      <details className="surface-card rounded-xl p-5">
        <summary className="cursor-pointer font-display text-sm font-bold text-slate-800 hover:text-[#0B1F3A]">
          Advanced verification
        </summary>
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-xs text-slate-600">
          <p>
            New campaigns use private claim-code registration by default. Legacy policy-based eligibility verification ({legacySummary.campaignsWithPolicy}/{legacySummary.totalCampaigns} campaigns configured) and wallet/prover settings remain available separately in Settings and Campaigns.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onNavigateToSettings}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
            >
              Wallet &amp; Prover Settings
            </button>
            <button
              type="button"
              onClick={onNavigateToCampaigns}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
            >
              Manage Campaigns
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
