import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FolderKanban,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ActivityRecord,
  Campaign,
  DashboardSummary,
} from '../types/disasterFund';
import {
  calculateFundingProgress,
  formatLKR,
  formatSystemDate,
} from '../utils/formatters';
import { ActivityItem } from '../components/ActivityItem';
import { CampaignCard } from '../components/CampaignCard';
import { FinancialOverview } from '../components/FinancialOverview';
import { StatCard } from '../components/StatCard';

type CampaignSortMode = 'default' | 'funding' | 'distribution';

interface DashboardProps {
  campaigns: Campaign[];
  filteredCampaigns: Campaign[];
  activities: ActivityRecord[];
  summary: DashboardSummary;
  searchQuery: string;
  isLiveDb?: boolean;
  onSearchChange: (value: string) => void;
  onOpenCreateCampaign: () => void;
  onSelectCampaign: (campaign: Campaign) => void;
  onDeleteCampaign?: (campaign: Campaign) => void;
  onTogglePublishCampaign?: (campaign: Campaign) => void;
  onEditCampaignImage?: (campaign: Campaign) => void;
}

export function Dashboard({
  campaigns,
  filteredCampaigns,
  activities,
  summary,
  searchQuery,
  isLiveDb = false,
  onSearchChange,
  onOpenCreateCampaign,
  onSelectCampaign,
  onDeleteCampaign,
  onTogglePublishCampaign,
  onEditCampaignImage,
}: DashboardProps) {
  const [sortMode, setSortMode] = useState<CampaignSortMode>('default');
  const formattedDate = formatSystemDate();
  const isFiltering = searchQuery.trim().length > 0;

  const displayedCampaigns = useMemo(() => {
    const list = [...filteredCampaigns];
    if (sortMode === 'funding') {
      return list.sort(
        (a, b) =>
          calculateFundingProgress(b.fundsReceived, b.fundingTarget) -
          calculateFundingProgress(a.fundsReceived, a.fundingTarget),
      );
    }
    if (sortMode === 'distribution') {
      return list.sort(
        (a, b) => a.distributionProgress - b.distributionProgress,
      );
    }
    return list;
  }, [filteredCampaigns, sortMode]);

  return (
    <div className="space-y-7">
      {/* Welcome section */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {formattedDate} <span aria-hidden="true">·</span>{' '}
            {isLiveDb
              ? 'Organization Operations Workspace'
              : 'Demo Sandbox · Sign in to save organization records'}
          </p>
          <h2 className="mt-1.5 font-display text-[26px] sm:text-[28px] font-extrabold tracking-tight text-slate-950 leading-tight">
            Good morning, Administrator
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Here&apos;s an overview of your relief operations.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateCampaign}
          className="inline-flex items-center justify-center rounded-lg bg-[#0B3B2E] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(11,59,46,0.2)] hover:bg-[#082C22] active:scale-[0.99] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
        >
          + Create Campaign
        </button>
      </section>

      {/* Mobile search bar */}
      <div className="md:hidden">
        <label htmlFor="mobile-campaign-search" className="sr-only">
          Search campaigns
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden={true}
          />
          <input
            id="mobile-campaign-search"
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search campaigns or provinces..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear campaign search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden={true} />
            </button>
          )}
        </div>
      </div>

      {/* Overview KPI statistic cards */}
      <section aria-label="Relief financial summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            testId="stat-available-balance"
            label="Available Balance"
            value={formatLKR(summary.availableBalance)}
            description="Funds received minus total recorded expenses"
            icon={Wallet}
            featured={true}
          />
          <StatCard
            testId="stat-funds-received"
            label="Total Funds Received"
            value={formatLKR(summary.totalFundsReceived)}
            description={`${summary.overallFundingPercentage}% of ${formatLKR(summary.totalFundingTarget)} combined target`}
            icon={ArrowDownLeft}
            progressPercent={summary.overallFundingPercentage}
          />
          <StatCard
            testId="stat-total-expenses"
            label="Total Expenses"
            value={formatLKR(summary.totalExpenses)}
            description={`${summary.expenseUtilizationPercentage}% of received funds allocated to relief`}
            icon={ArrowUpRight}
            progressPercent={summary.expenseUtilizationPercentage}
          />
          <StatCard
            testId="stat-active-campaigns"
            label="Active Campaigns"
            value={String(summary.activeCampaignCount)}
            description="Active emergency relief operations across Sri Lanka"
            icon={FolderKanban}
          />
        </div>

        {/* Operational Priorities Strip (derived strictly from live campaign state) */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="surface-card rounded-xl px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Draft Campaigns (Unpublished)</span>
            <span className="font-mono text-sm font-bold text-[#0B1F3A] tabular-nums">
              {campaigns.filter((c) => !c.isPublished).length}
            </span>
          </div>
          <div className="surface-card rounded-xl px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Awaiting Midnight Policy</span>
            <span className="font-mono text-sm font-bold text-amber-800 tabular-nums">
              {campaigns.filter((c) => !c.midnightPolicyId).length}
            </span>
          </div>
          <div className="surface-card rounded-xl px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Mean Distribution Progress</span>
            <span className="font-mono text-sm font-bold text-[#0B3B2E] tabular-nums">
              {campaigns.length > 0
                ? Math.round(
                    campaigns.reduce((acc, c) => acc + c.distributionProgress, 0) / campaigns.length,
                  )
                : 0}
              %
            </span>
          </div>
        </div>
      </section>

      {/* Active Relief Campaigns */}
      <section aria-labelledby="active-campaigns-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="active-campaigns-heading"
              className="font-display text-lg font-bold text-slate-950"
            >
              Organisation Relief Campaigns
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {displayedCampaigns.length} of {campaigns.length} · Funding progress and aid distribution are tracked separately
            </p>
          </div>

          {/* Interactive segmented sort control */}
          <div
            role="group"
            aria-label="Sort relief campaigns"
            className="inline-flex items-center gap-0.5 self-start sm:self-auto rounded-lg bg-slate-200/65 p-1"
          >
            <button
              type="button"
              onClick={() => setSortMode('default')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                sortMode === 'default'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSortMode('funding')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                sortMode === 'funding'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Highest Funded
            </button>
            <button
              type="button"
              onClick={() => setSortMode('distribution')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                sortMode === 'distribution'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Lowest Distribution
            </button>
          </div>
        </div>

        {displayedCampaigns.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {displayedCampaigns.map((campaign) => (
              <CampaignCard
                key={campaign.id}
                campaign={campaign}
                onViewDetails={onSelectCampaign}
                onDelete={onDeleteCampaign}
                onTogglePublish={onTogglePublishCampaign}
                onEditImage={onEditCampaignImage}
              />
            ))}
          </div>
        ) : (
          <div className="surface-card rounded-xl px-6 py-12 text-center">
            <p className="font-display text-base font-bold text-slate-950">
              {isFiltering
                ? `No campaigns match "${searchQuery.trim()}"`
                : 'No relief campaigns created yet'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {isFiltering
                ? 'Try searching by province name (Central, Northern, Eastern) or clear your filter.'
                : 'Create your first relief campaign to begin tracking funds and aid distributions.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {isFiltering ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Clear search
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCreateCampaign}
                  className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] transition-colors"
                >
                  + Create Campaign
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Financial Overview + Recent Activity split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-7">
          <FinancialOverview summary={summary} campaigns={campaigns} isLiveDb={isLiveDb} />
        </div>

        <section
          aria-labelledby="recent-activity-heading"
          className="surface-card xl:col-span-5 rounded-xl p-5 sm:p-6"
        >
          <div className="flex items-baseline justify-between gap-2 pb-5 border-b border-slate-100">
            <div>
              <h2
                id="recent-activity-heading"
                className="font-display text-base font-bold text-slate-950"
              >
                Recent Activity
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isLiveDb
                  ? 'Recorded operational ledger'
                  : 'Sample activity · Demo Sandbox'}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
              {activities.length} entries
            </span>
          </div>

          {activities.length > 0 ? (
            <ul className="mt-5">
              {activities.map((activity, index) => (
                <ActivityItem
                  key={activity.id}
                  activity={activity}
                  isLast={index === activities.length - 1}
                />
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-xs text-slate-500">
              No operational events recorded yet. Activity logs will appear here as campaigns, donations, expenses, and distributions are logged.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
