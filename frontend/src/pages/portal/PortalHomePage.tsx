import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  HandCoins,
  HeartHandshake,
  Lock,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { PublicCampaign, PublicPortalSummary } from '../../types/disasterFund';
import {
  fetchPublicCampaigns,
  fetchPublicPortalSummary,
} from '../../services/publicPortalService';
import { formatLKR } from '../../utils/formatters';
import { navigateTo } from '../../utils/router';
import { PublicCampaignCard } from '../../components/portal/PublicCampaignCard';

export function PortalHomePage() {
  const [summary, setSummary] = useState<PublicPortalSummary | null>(null);
  const [campaigns, setCampaigns] = useState<PublicCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPortalHome = async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    const [summaryRes, campaignsRes] = await Promise.all([
      fetchPublicPortalSummary(),
      fetchPublicCampaigns(),
    ]);

    if (summaryRes.error || campaignsRes.error) {
      setError(summaryRes.error || campaignsRes.error || 'Unable to load public portal data.');
    }

    setSummary(summaryRes.data);
    setCampaigns(campaignsRes.data);
    if (!silent) {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortalHome();
    const handleRefresh = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadPortalHome(true);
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

  const featuredCampaigns = campaigns.slice(0, 3);

  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-16 lg:px-8">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs font-semibold text-[#0B3B2E]">
              <ShieldCheck className="h-4 w-4" aria-hidden={true} />
              <span>Public Accountability · Beneficiary Privacy First</span>
            </div>

            <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-[#0B1F3A] sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
              Transparent disaster relief funding, open to public scrutiny.
            </h1>

            <p className="mt-4 text-base leading-relaxed text-slate-600">
              DisasterFund enables Sri Lankan relief organisations to publish live funding goals, expenditure receipts, and aid distribution milestones while protecting the personal identities of disaster-affected families.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => navigateTo('/portal/campaigns')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#0B3B2E] px-6 text-sm font-semibold text-white hover:bg-[#082C22] transition-colors"
              >
                <span>Explore Relief Campaigns</span>
                <ArrowRight className="h-4 w-4" aria-hidden={true} />
              </button>

              <button
                type="button"
                onClick={() => navigateTo('/dashboard')}
                className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-slate-300 bg-white px-6 text-sm font-semibold text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-slate-50 transition-colors"
              >
                NGO Dashboard
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-slate-100 shadow-sm">
              <img
                src="/images/hero-relief.jpg"
                alt="Humanitarian coordinators organizing clean water containers and supply boxes at a community relief centre"
                className="h-[280px] w-full object-cover sm:h-[360px]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* End-to-End Accountability Journey */}
      <section aria-label="Relief accountability journey" className="border-b border-slate-200/80 bg-[#F8F9FA]">
        <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8 space-y-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { step: '1', label: 'Create Campaign' },
              { step: '2', label: 'Register Beneficiary' },
              { step: '3', label: 'Claim Aid Privately' },
              { step: '4', label: 'Confirm Distribution' },
              { step: '5', label: 'Publish Report' },
              { step: '6', label: 'Verify Accountability' },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-lg border border-slate-200/80 bg-white px-3 py-2.5 flex items-center gap-2.5"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3B2E] font-mono text-[11px] font-bold text-white">
                  {item.step}
                </span>
                <span className="text-xs font-semibold text-[#0B1F3A] leading-tight">
                  {item.label}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-600">
              <strong className="font-semibold text-[#0B1F3A]">What Cardano Verifies:</strong>{' '}
              Immutable SHA-256 fingerprints of published financial reports so donors can detect any post-publication edits.
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-600">
              <strong className="font-semibold text-[#0B3B2E]">What Midnight Verifies:</strong>{' '}
              Zero-knowledge beneficiary eligibility and duplicate-claim prevention without exposing names, IDs, or addresses.
            </div>
          </div>
        </div>
      </section>

      {/* Platform-wide Permitted Impact Summary */}
      <section aria-label="Platform impact summary" className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden={true} />
              <div className="min-w-0">
                <p className="font-semibold">Could not load live public records from Supabase</p>
                <p className="text-xs mt-1 text-red-700 break-words">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadPortalHome()}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 text-xs font-semibold text-red-800 hover:bg-red-100 shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Active Published Campaigns
                </span>
                <HeartHandshake className="h-5 w-5 text-[#0B3B2E]" aria-hidden={true} />
              </div>
              <p className="mt-3 font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                {loading ? '—' : summary ? summary.activeCampaigns : 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Explicitly approved for public portal listing
              </p>
            </div>

            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Total Reported Donations
                </span>
                <HandCoins className="h-5 w-5 text-[#059669]" aria-hidden={true} />
              </div>
              <p className="mt-3 font-display text-3xl font-extrabold text-[#0B3B2E] tabular-nums">
                {loading ? '—' : summary ? formatLKR(summary.totalReportedDonations) : 'LKR 0'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Sum of funds received across published campaigns
              </p>
            </div>

            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Total Reported Distributions
                </span>
                <PackageCheck className="h-5 w-5 text-[#0B1F3A]" aria-hidden={true} />
              </div>
              <p className="mt-3 font-display text-3xl font-extrabold text-[#0B1F3A] tabular-nums">
                {loading
                  ? '—'
                  : summary
                    ? `${summary.totalReportedDistributions.toLocaleString()} units`
                    : '0 units'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Aid packages logged across published relief efforts
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Featured Published Campaigns */}
      <section aria-label="Featured relief campaigns" className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
              Published Relief Campaigns
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Live campaigns published by registered relief organisations with open financial reporting.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('/portal/campaigns')}
            className="inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-[#0B3B2E] hover:underline self-start sm:self-auto"
          >
            <span>View all published campaigns</span>
            <ArrowRight className="h-4 w-4" aria-hidden={true} />
          </button>
        </div>

        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="surface-card h-96 animate-pulse rounded-xl p-5 bg-white" />
            ))}
          </div>
        ) : featuredCampaigns.length > 0 ? (
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {featuredCampaigns.map((campaign) => (
              <PublicCampaignCard key={campaign.id} campaign={campaign} />
            ))}
          </div>
        ) : (
          <div className="mt-6 surface-card rounded-xl p-10 text-center">
            <HeartHandshake className="mx-auto h-9 w-9 text-slate-300" aria-hidden={true} />
            <h3 className="mt-3 font-display text-base font-bold text-[#0B1F3A]">
              No published campaigns yet
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              Only campaigns explicitly marked as published by an organisation appear on the public portal. NGO coordinators can publish campaigns from the Organisation Dashboard.
            </p>
          </div>
        )}
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mt-10 border-t border-slate-200/80 bg-white">
        <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
              How DisasterFund Works
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Every rupee and physical aid dispatch follows a structured accountability trail from campaign launch to public reporting.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '01',
                title: 'NGOs publish relief campaigns',
                detail:
                  'Verified organisations define a campaign scope, target budget in LKR, location, and explicitly approve it for public display.',
              },
              {
                step: '02',
                title: 'Supporters contribute',
                detail:
                  'Donors browse active campaigns and record simulated LKR contributions that immediately update campaign totals.',
              },
              {
                step: '03',
                title: 'NGOs report expenses & distributions',
                detail:
                  'Organisations log procurement expenses and physical aid unit dispatches separately from funding progress.',
              },
              {
                step: '04',
                title: 'Public records & evidence improve transparency',
                detail:
                  'Approved receipts, field reports, and blockchain anchors allow anyone to inspect reported balances without exposing beneficiary identities.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-5"
              >
                <span className="font-mono text-xs font-bold text-[#0B3B2E]">
                  STEP {item.step}
                </span>
                <h3 className="mt-2 font-display text-base font-bold text-[#0B1F3A]">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trust & Transparency Section */}
      <section id="transparency" className="border-t border-slate-200/80 bg-[#F6F7F9]">
        <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
              Trust &amp; Transparency Standards
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              DisasterFund separates what is self-reported by NGOs, what is backed by submitted evidence, what is anchored on-chain, and what requires independent real-world auditing. Blockchain timestamps prove record integrity — not physical delivery on their own.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <HeartHandshake className="h-5 w-5 text-[#0B3B2E]" aria-hidden={true} />
                <h3 className="font-display text-base font-bold">
                  1. Organisation-Reported Information
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Campaign targets, expense totals, and distribution unit counts are entered by authenticated NGO coordinators and reflect the organisation&apos;s own operational ledger.
              </p>
            </div>

            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <FileCheck2 className="h-5 w-5 text-[#0B3B2E]" aria-hidden={true} />
                <h3 className="font-display text-base font-bold">
                  2. Evidence Submitted by the Organisation
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Supplier receipts, public dispatch photographs, and situation briefs are uploaded by the NGO and only shown publicly once explicitly approved for public display.
              </p>
            </div>

            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <Lock className="h-5 w-5 text-[#0B3B2E]" aria-hidden={true} />
                <h3 className="font-display text-base font-bold">
                  3. Blockchain-Anchored Records (Cardano &amp; Midnight)
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Cryptographic hashes on Cardano prove that an uploaded financial record or receipt has not been altered retroactively, while Midnight zero-knowledge proofs prevent duplicate aid claims privately. Anchoring does not automatically verify physical real-world events.
              </p>
            </div>

            <div className="surface-card rounded-xl p-6">
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <CheckCircle2 className="h-5 w-5 text-[#0B3B2E]" aria-hidden={true} />
                <h3 className="font-display text-base font-bold">
                  4. Independently Verified Information
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                True independent verification requires third-party field audits, community confirmation, or accredited financial oversight outside the software platform itself.
              </p>
            </div>
          </div>

          {/* Privacy Commitment */}
          <div id="privacy" className="mt-8 rounded-xl border border-emerald-200/80 bg-white p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <ShieldCheck className="h-6 w-6 shrink-0 text-[#0B3B2E] mt-0.5" aria-hidden={true} />
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                  Strict Beneficiary Privacy Guarantee
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Beneficiary names, National Identity numbers, phone numbers, home addresses, and confidential case notes are never exposed in public portal endpoints, views, or future public blockchain transactions. Public views expose aggregated campaign figures and explicitly approved non-personal evidence only.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
