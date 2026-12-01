import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, HeartHandshake, RefreshCw, Search, X } from 'lucide-react';
import type { CampaignStatus, PublicCampaign } from '../../types/disasterFund';
import { fetchPublicCampaigns } from '../../services/publicPortalService';
import { PublicCampaignCard } from '../../components/portal/PublicCampaignCard';

export function PortalCampaignsPage() {
  const [campaigns, setCampaigns] = useState<PublicCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | CampaignStatus>('All');

  const loadCampaigns = async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    const { data, error: fetchError } = await fetchPublicCampaigns();
    setCampaigns(data);
    setError(fetchError);
    if (!silent) {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCampaigns();
    const handleRefresh = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadCampaigns(true);
      }
    };
    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleRefresh);
    const intervalId = window.setInterval(handleRefresh, 30000);
    return () => {
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleRefresh);
      window.clearInterval(intervalId);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
      const matchesQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.organizationName.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [campaigns, searchQuery, statusFilter]);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#0B3B2E]">
          Public Transparency Directory
        </p>
        <h1 className="mt-1 font-display text-3xl font-extrabold text-[#0B1F3A]">
          Published Relief Campaigns
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Browse disaster-relief campaigns explicitly published for public accountability. Select any campaign to inspect reported finances, approved evidence, and submit simulated LKR contributions.
        </p>
      </div>

      {/* Search & Status Filter */}
      <div className="mt-7 surface-card rounded-xl p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Active', 'Paused', 'Completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`min-h-[48px] rounded-lg px-4 text-xs font-semibold transition-colors ${
                statusFilter === tab
                  ? 'bg-[#0B3B2E] text-white'
                  : 'bg-slate-100 text-[#0B1F3A] hover:bg-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden={true}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by campaign, province, or NGO..."
            aria-label="Search published campaigns"
            className="min-h-[48px] w-full rounded-lg border border-slate-200 bg-[#F6F7F9] pl-10 pr-10 text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:border-[#0B3B2E] focus:bg-white focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body States */}
      {error ? (
        <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-red-800 min-w-0">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden={true} />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Unable to load published campaigns</p>
              <p className="mt-1 text-xs text-red-700 break-words">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadCampaigns()}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : loading ? (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="surface-card h-96 animate-pulse rounded-xl bg-white" />
          ))}
        </div>
      ) : filtered.length > 0 ? (
        <>
          <p className="mt-6 text-xs font-medium text-slate-500">
            Showing {filtered.length} published {filtered.length === 1 ? 'campaign' : 'campaigns'}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((campaign) => (
              <PublicCampaignCard key={campaign.id} campaign={campaign} />
            ))}
          </div>
        </>
      ) : (
        <div className="mt-8 surface-card rounded-xl p-12 text-center">
          <HeartHandshake className="mx-auto h-10 w-10 text-slate-300" aria-hidden={true} />
          <h2 className="mt-3 font-display text-lg font-bold text-[#0B1F3A]">
            No published campaigns match your criteria
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            {campaigns.length === 0
              ? 'No relief campaigns have been published for public display yet. Unpublished NGO campaigns remain private.'
              : 'Try adjusting your search keywords or status filter.'}
          </p>
          {(searchQuery || statusFilter !== 'All') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('All');
              }}
              className="mt-5 inline-flex min-h-[48px] items-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50"
            >
              Clear Filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
