import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  Edit3,
  HandCoins,
  HeartHandshake,
  Lock,
  MapPin,
  PackageCheck,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Campaign, CampaignStatus } from '../types/disasterFund';
import {
  clearPendingPolicyReconciliation,
  DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS,
  getPendingPolicyReconciliation,
  type PendingMidnightPolicyReconciliation,
} from '../services/midnight/midnightReconciliationService';
import { runCampaignPolicyRegistrationWorkflow } from '../services/midnight/midnightWorkflowService';
import {
  calculateCampaignRemaining,
  calculateFundingProgress,
  clampPercentage,
  formatLKR,
  getCampaignStatusBadgeClass,
  isValidCampaignImageUrl,
} from '../utils/formatters';
import { CampaignImage } from '../components/portal/CampaignImage';
import { CampaignImagePicker } from '../components/CampaignImagePicker';

interface CampaignsPageProps {
  campaigns: Campaign[];
  isLiveDb: boolean;
  onOpenCreateCampaign: () => void;
  onSelectCampaign: (campaign: Campaign) => void;
  onUpdateCampaign: (
    campaignId: string,
    updates: Partial<{
      name: string;
      location: string;
      description: string;
      fundingTarget: number;
      status: CampaignStatus;
      isPublished: boolean;
      imageUrl: string | null;
      midnightPolicyId: string | null;
    }>,
  ) => Promise<void>;
  onSeedDemoCampaigns?: () => Promise<void>;
  onQuickDonation: (campaignId: string) => void;
  onQuickExpense: (campaignId: string) => void;
  onQuickDistribution: (campaignId: string) => void;
  onDeleteCampaign: (campaign: Campaign) => void;
  onReturnToOverview: () => void;
}

export function CampaignsPage({
  campaigns,
  isLiveDb,
  onOpenCreateCampaign,
  onSelectCampaign,
  onUpdateCampaign,
  onSeedDemoCampaigns,
  onQuickDonation,
  onQuickExpense,
  onQuickDistribution,
  onDeleteCampaign,
  onReturnToOverview,
}: CampaignsPageProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | CampaignStatus>('All');
  const [localSearch, setLocalSearch] = useState('');
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStatus, setEditStatus] = useState<CampaignStatus>('Active');
  const [editPublished, setEditPublished] = useState(false);
  const [editImageUrl, setEditImageUrl] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [policyZoneCode, setPolicyZoneCode] = useState('zone-kandy-04');
  const [policyMaxTier, setPolicyMaxTier] = useState('2');
  const [registeringPolicy, setRegisteringPolicy] = useState(false);
  const [policyStatusMsg, setPolicyStatusMsg] = useState<string | null>(null);
  const [pendingPolicySync, setPendingPolicySync] =
    useState<PendingMidnightPolicyReconciliation | null>(null);
  const [seeding, setSeeding] = useState(false);

  const filtered = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    return campaigns.filter((c) => {
      const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
      const matchesQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [campaigns, statusFilter, localSearch]);

  const activeCount = campaigns.filter((c) => c.status === 'Active').length;
  const pausedCount = campaigns.filter((c) => c.status === 'Paused').length;
  const completedCount = campaigns.filter((c) => c.status === 'Completed').length;

  const openEditModal = (campaign: Campaign) => {
    setEditingCampaign(campaign);
    setEditName(campaign.name);
    setEditLocation(campaign.location);
    setEditTarget(String(campaign.fundingTarget));
    setEditDescription(campaign.description);
    setEditStatus(campaign.status);
    setEditPublished(Boolean(campaign.isPublished));
    setEditImageUrl(campaign.imageUrl ?? null);
    setEditError(null);
    setPolicyZoneCode('zone-kandy-04');
    setPolicyMaxTier('2');
    setRegisteringPolicy(false);
    setPolicyStatusMsg(null);
    setPendingPolicySync(getPendingPolicyReconciliation(campaign.id));
    setSavingEdit(false);
  };

  const handleRegisterCampaignPolicy = async () => {
    if (!editingCampaign || registeringPolicy) return;
    setEditError(null);
    setPolicyStatusMsg(null);
    setRegisteringPolicy(true);
    try {
      const res = await runCampaignPolicyRegistrationWorkflow({
        campaignId: editingCampaign.id,
        existingPolicyId: editingCampaign.midnightPolicyId,
        contractAddress: DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS,
        approvedZoneLabel: policyZoneCode,
        maxTier: Number(policyMaxTier) || 2,
        persistPolicyToDb: async (policyLabel) => {
          await onUpdateCampaign(editingCampaign.id, { midnightPolicyId: policyLabel });
        },
        onStageChange: (msg) => setPolicyStatusMsg(msg),
      });

      if (res.persisted) {
        setEditingCampaign({ ...editingCampaign, midnightPolicyId: res.policyLabel });
        setPendingPolicySync(null);
        setPolicyStatusMsg(
          `Policy "${res.policyLabel}" registered on Midnight Preview (tx ${res.txId.slice(0, 14)}...) and saved to Supabase.`,
        );
      } else {
        setPendingPolicySync(getPendingPolicyReconciliation(editingCampaign.id));
        setEditError(
          `Midnight Preview confirmed policy tx ${res.txId.slice(0, 14)}..., but saving to Supabase failed: ${res.dbError}. Click "Sync Confirmed Policy to Database" below.`,
        );
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Policy registration failed.');
    } finally {
      setRegisteringPolicy(false);
    }
  };

  const handleSyncPendingPolicy = async () => {
    if (!editingCampaign || !pendingPolicySync) return;
    setEditError(null);
    setRegisteringPolicy(true);
    try {
      await onUpdateCampaign(editingCampaign.id, {
        midnightPolicyId: pendingPolicySync.policyLabel,
      });
      clearPendingPolicyReconciliation(editingCampaign.id);
      setEditingCampaign({
        ...editingCampaign,
        midnightPolicyId: pendingPolicySync.policyLabel,
      });
      setPendingPolicySync(null);
      setPolicyStatusMsg(
        `Synced confirmed policy "${pendingPolicySync.policyLabel}" to Supabase.`,
      );
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Failed to sync confirmed Midnight policy.',
      );
    } finally {
      setRegisteringPolicy(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCampaign) return;
    setEditError(null);

    const parsedTarget = Number(editTarget.replace(/,/g, '').trim());
    if (editName.trim().length < 4) {
      setEditError('Campaign name must be at least 4 characters.');
      return;
    }
    if (editLocation.trim().length < 3) {
      setEditError('Please enter a valid province or district.');
      return;
    }
    if (!Number.isFinite(parsedTarget) || parsedTarget < 10000) {
      setEditError('Funding target must be at least LKR 10,000.');
      return;
    }
    if (editDescription.trim().length < 15) {
      setEditError('Description must be at least 15 characters.');
      return;
    }
    const cleanedImage = editImageUrl?.trim() || null;
    if (cleanedImage && !isValidCampaignImageUrl(cleanedImage)) {
      setEditError('Please enter a valid https:// image URL or choose a preset.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateCampaign(editingCampaign.id, {
        name: editName.trim(),
        location: editLocation.trim(),
        description: editDescription.trim(),
        fundingTarget: Math.round(parsedTarget),
        status: editStatus,
        isPublished: editPublished,
        imageUrl: cleanedImage,
      });
      setSavingEdit(false);
      setEditingCampaign(null);
    } catch (err) {
      setSavingEdit(false);
      setEditError((err as Error).message || 'Failed to update campaign.');
    }
  };

  const handleSeedClick = async () => {
    if (!onSeedDemoCampaigns) return;
    setSeeding(true);
    await onSeedDemoCampaigns();
    setSeeding(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Relief Operations · Campaign Registry &amp; Controls
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Relief Campaigns
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage relief programmes, update operational statuses, and log transactions per campaign.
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
            onClick={onOpenCreateCampaign}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden={true} />
            <span>Create Campaign</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Campaigns</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {campaigns.length}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Paused</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {pausedCount}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Completed</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-700 tabular-nums">
            {completedCount}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="surface-card rounded-xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'Active', 'Paused', 'Completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === tab
                  ? 'bg-[#0B3B2E] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Filter campaigns..."
            className="w-full rounded-lg border border-slate-200 bg-[#F6F7F9] py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Campaign List */}
      {filtered.length > 0 ? (
        <div className="space-y-4">
          {filtered.map((campaign) => {
            const fundingProgress = calculateFundingProgress(
              campaign.fundsReceived,
              campaign.fundingTarget,
            );
            const remaining = calculateCampaignRemaining(campaign);

            return (
              <article
                key={campaign.id}
                className="surface-card rounded-xl p-5 sm:p-6 transition-shadow hover:shadow-md"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <div className="hidden sm:block h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                      <CampaignImage
                        src={campaign.imageUrl}
                        campaignName={campaign.name}
                        alt={`${campaign.name} thumbnail`}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-display text-lg font-bold text-slate-950">
                          {campaign.name}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getCampaignStatusBadgeClass(campaign.status)}`}
                        >
                          {campaign.status}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            campaign.isPublished
                              ? 'bg-sky-50 text-sky-900 ring-1 ring-inset ring-sky-900/10'
                              : 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-900/10'
                          }`}
                        >
                          {campaign.isPublished ? 'Published to Portal' : 'Private Draft'}
                        </span>
                      </div>

                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        <span>{campaign.location}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {campaign.startDate
                            ? `Started ${campaign.startDate}`
                            : `Opened ${campaign.createdAt}`}
                        </span>
                      </p>

                      <p className="mt-2.5 text-sm text-slate-600 leading-relaxed max-w-3xl">
                        {campaign.description}
                      </p>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickDonation(campaign.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
                    >
                      <HandCoins className="h-3.5 w-3.5" />
                      <span>+ Donation</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickExpense(campaign.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>+ Expense</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickDistribution(campaign.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      <span>+ Distribution</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(campaign)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCampaign(campaign.id, { isPublished: !campaign.isPublished }).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <span>{campaign.isPublished ? 'Unpublish' : 'Publish'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCampaign(campaign)}
                      aria-label={`Delete ${campaign.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden={true} />
                      <span>Delete</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCampaign(campaign)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B3B2E] transition-colors"
                    >
                      <span>View Details</span>
                    </button>
                  </div>
                </div>

                {/* Financials + Separate Progress Bars */}
                <div className="mt-5 grid grid-cols-1 gap-5 border-t border-slate-100 pt-4 lg:grid-cols-12 lg:items-center">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-6">
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Target</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                        {formatLKR(campaign.fundingTarget)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Funds Received</p>
                      <p className="mt-0.5 font-mono text-xs font-bold text-emerald-800 tabular-nums">
                        {formatLKR(campaign.fundsReceived)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Expenses</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-slate-800 tabular-nums">
                        {formatLKR(campaign.amountSpent)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-400">Remaining</p>
                      <p className="mt-0.5 font-mono text-xs font-bold text-slate-950 tabular-nums">
                        {formatLKR(remaining)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-slate-600">Funding progress</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          {fundingProgress}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                          style={{ width: `${clampPercentage(fundingProgress)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-slate-600">Distribution progress</span>
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {campaign.distributionProgress}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-slate-800 transition-all duration-300"
                          style={{ width: `${clampPercentage(campaign.distributionProgress)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="surface-card rounded-xl p-10 text-center">
          <HeartHandshake className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            No relief campaigns match your filter
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Create a new campaign for your organisation, or load the fictional demonstration campaigns to explore the ledger.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenCreateCampaign}
              className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082C22]"
            >
              + Create Campaign
            </button>
            {isLiveDb && campaigns.length === 0 && onSeedDemoCampaigns && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedClick}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                <span>{seeding ? 'Seeding...' : 'Seed Demo Campaigns'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Edit Campaign Modal */}
      {editingCampaign && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-campaign-title"
        >
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px]"
            onClick={() => setEditingCampaign(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 id="edit-campaign-title" className="font-display text-lg font-bold text-slate-950">
                Edit Campaign
              </h2>
              <button
                type="button"
                onClick={() => setEditingCampaign(null)}
                aria-label="Close edit dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError && (
              <div className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Campaign Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Location</label>
                  <input
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as CampaignStatus)}
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Paused">Paused</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Funding Target (LKR)</label>
                <input
                  type="number"
                  min={10000}
                  step="any"
                  required
                  value={editTarget}
                  onChange={(e) => setEditTarget(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={3}
                  required
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <CampaignImagePicker
                value={editImageUrl}
                campaignName={editName}
                onChange={setEditImageUrl}
              />

              <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" aria-hidden={true} />
                    <span>Midnight Preview Eligibility Policy</span>
                  </span>
                  {editingCampaign.midnightPolicyId ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                      Registered
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      Not Registered
                    </span>
                  )}
                </div>

                {editingCampaign.midnightPolicyId ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden={true} />
                      <span>Policy locked to this campaign (duplicate registration blocked)</span>
                    </p>
                    <code className="block font-mono text-[11px] text-emerald-900 break-all">
                      {editingCampaign.midnightPolicyId}
                    </code>
                  </div>
                ) : pendingPolicySync ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 space-y-2">
                    <p className="font-semibold">
                      On-chain policy tx {pendingPolicySync.txId.slice(0, 14)}... confirmed, awaiting database save:
                    </p>
                    <code className="block font-mono break-all">
                      {pendingPolicySync.policyLabel}
                    </code>
                    <button
                      type="button"
                      onClick={handleSyncPendingPolicy}
                      disabled={registeringPolicy}
                      className="rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
                    >
                      {registeringPolicy ? 'Syncing...' : 'Sync Confirmed Policy to Database'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600">
                          Approved Zone Code
                        </label>
                        <input
                          type="text"
                          value={policyZoneCode}
                          onChange={(e) => setPolicyZoneCode(e.target.value)}
                          className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600">
                          Max Eligibility Tier
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={policyMaxTier}
                          onChange={(e) => setPolicyMaxTier(e.target.value)}
                          className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRegisterCampaignPolicy}
                      disabled={registeringPolicy}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden={true} />
                      <span>
                        {registeringPolicy
                          ? 'Registering on Midnight Preview...'
                          : 'Register Midnight Policy on Preview'}
                      </span>
                    </button>
                  </div>
                )}

                {policyStatusMsg && (
                  <p className="text-[11px] font-medium text-[#0B3B2E]">{policyStatusMsg}</p>
                )}
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-[#F8F9FA] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editPublished}
                  onChange={(e) => setEditPublished(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B3B2E] focus:ring-[#0B3B2E]"
                />
                <span className="text-xs text-slate-700">
                  <strong className="font-semibold text-slate-900 block">
                    Published on Public Transparency Portal
                  </strong>
                  Visible to public visitors on /portal and /portal/campaigns.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingCampaign(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
