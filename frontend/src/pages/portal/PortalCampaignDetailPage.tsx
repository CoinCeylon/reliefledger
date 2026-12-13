import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  Camera,
  ExternalLink,
  FileCheck2,
  FileText,
  Lock,
  MapPin,
  PackageCheck,
  Receipt,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  PublicCampaignDetail,
  PublicEvidenceItem,
  PublicSimulatedDonationResponse,
} from '../../types/disasterFund';
import { fetchPublicCampaignDetail } from '../../services/publicPortalService';
import {
  calculateFundingProgress,
  clampPercentage,
  formatLKR,
  roundLkrValue,
} from '../../utils/formatters';
import { navigateTo } from '../../utils/router';
import { CampaignImage } from '../../components/portal/CampaignImage';
import { PublicDonationPanel } from '../../components/portal/PublicDonationPanel';
import { CardanoVerificationPanel } from '../../components/portal/CardanoVerificationPanel';
import { ClaimAidPanel } from '../../components/portal/ClaimAidPanel';
import { MidnightPrivacyPanel } from '../../components/portal/MidnightPrivacyPanel';

interface PortalCampaignDetailPageProps {
  campaignId: string;
}

function getEvidenceIcon(type: PublicEvidenceItem['evidenceType']) {
  if (type === 'receipt') return Receipt;
  if (type === 'photograph') return Camera;
  if (type === 'report') return FileText;
  if (type === 'blockchain') return Lock;
  return FileCheck2;
}

export function PortalCampaignDetailPage({
  campaignId,
}: PortalCampaignDetailPageProps) {
  const [detail, setDetail] = useState<PublicCampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const loadDetail = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    setNotFound(false);

    const res = await fetchPublicCampaignDetail(campaignId);
    setDetail(res.data);
    setError(res.error);
    setNotFound(Boolean(res.notFound));
    if (!silent) {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    loadDetail();
    const handleRefresh = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadDetail(true);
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
  }, [loadDetail]);

  const handleDonationConfirmed = (res: PublicSimulatedDonationResponse) => {
    setDetail((prev) => {
      if (!prev) return prev;
      const nextReceived = roundLkrValue(res.updatedFundsReceived);
      const nextRemaining = roundLkrValue(nextReceived - prev.campaign.totalExpenses);
      const alreadyListed = prev.recentDonations.some((d) => d.id === res.donation.id);

      return {
        ...prev,
        campaign: {
          ...prev.campaign,
          fundsReceived: nextReceived,
          remainingBalance: nextRemaining,
          donationCount: alreadyListed
            ? prev.campaign.donationCount
            : (prev.campaign.donationCount ?? 0) + 1,
        },
        recentDonations: alreadyListed
          ? prev.recentDonations
          : [res.donation, ...prev.recentDonations].slice(0, 10),
      };
    });
    // Also refresh asynchronously from PostgreSQL so server remains the source of truth
    window.setTimeout(() => {
      fetchPublicCampaignDetail(campaignId).then((resDetail) => {
        if (resDetail.data) {
          setDetail(resDetail.data);
        }
      });
    }, 350);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="h-10 w-48 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-6">
            <div className="h-80 animate-pulse rounded-xl bg-white" />
            <div className="h-48 animate-pulse rounded-xl bg-white" />
          </div>
          <div className="lg:col-span-4 h-96 animate-pulse rounded-xl bg-white" />
        </div>
      </div>
    );
  }

  if (notFound || error || !detail) {
    return (
      <div className="mx-auto max-w-[820px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="surface-card rounded-xl p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-slate-400" aria-hidden={true} />
          <h1 className="mt-4 font-display text-2xl font-bold text-[#0B1F3A]">
            {notFound ? 'Campaign Not Publicly Available' : 'Could Not Load Campaign'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {error || 'This relief campaign is either unpublished or does not exist.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateTo('/portal/campaigns')}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 text-sm font-semibold text-white hover:bg-[#0B3B2E]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Published Campaigns</span>
            </button>
            {!notFound && (
              <button
                type="button"
                onClick={() => loadDetail()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Retry</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { campaign, approvedEvidence, publicDistributions, recentDonations } = detail;
  const fundingProgress = calculateFundingProgress(
    campaign.fundsReceived,
    campaign.fundingTarget,
  );
  const remainingBalance = roundLkrValue(
    campaign.fundsReceived - campaign.totalExpenses,
  );

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb Back Navigation */}
      <div className="mb-6">
        <button
          type="button"
          onClick={() => navigateTo('/portal/campaigns')}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#0B1F3A] hover:text-[#0B3B2E] hover:bg-slate-200/50 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden={true} />
          <span>All Published Campaigns</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Campaign Overview */}
          <section className="surface-card overflow-hidden rounded-xl">
            <div className="relative h-64 sm:h-80 w-full bg-slate-100">
              <CampaignImage
                src={campaign.imageUrl}
                campaignName={campaign.name}
                alt={`${campaign.name} cover image`}
                className="h-full w-full"
              />
              <span
                className={`absolute top-4 right-4 rounded-md px-3 py-1 text-xs font-bold shadow-xs ${
                  campaign.status === 'Active'
                    ? 'bg-white/95 text-[#0B3B2E]'
                    : campaign.status === 'Paused'
                      ? 'bg-amber-50/95 text-amber-900'
                      : 'bg-slate-900/90 text-white'
                }`}
              >
                {campaign.status}
              </span>
            </div>

            <div className="p-6">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
                  <span>{campaign.organizationName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-slate-400" aria-hidden={true} />
                  <span>{campaign.location}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-slate-400" aria-hidden={true} />
                  <span>
                    {campaign.startDate ? `Started ${campaign.startDate}` : `Opened ${campaign.createdAt}`}
                    {campaign.endDate ? ` · Ends ${campaign.endDate}` : ''}
                  </span>
                </span>
              </div>

              <h1 className="mt-3 font-display text-2xl sm:text-3xl font-extrabold text-[#0B1F3A]">
                {campaign.name}
              </h1>

              <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600">
                {campaign.description}
              </p>
            </div>
          </section>

          {/* 2. Financial Transparency */}
          <section
            aria-label="Financial transparency"
            className="surface-card rounded-xl p-6"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                  Financial Transparency
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Organisation-reported totals persisted in PostgreSQL
                </p>
              </div>
              <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                Status: Organisation-Reported
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
              <div className="rounded-lg bg-[#F6F7F9] p-4 border border-slate-200/60">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Funding Target
                </p>
                <p className="mt-1.5 font-mono text-base font-bold text-[#0B1F3A] tabular-nums">
                  {formatLKR(campaign.fundingTarget)}
                </p>
              </div>

              <div className="rounded-lg bg-emerald-50/70 p-4 border border-emerald-200/70">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0B3B2E]">
                  Reported Donations
                </p>
                <p className="mt-1.5 font-mono text-base font-bold text-[#0B3B2E] tabular-nums">
                  {formatLKR(campaign.fundsReceived)}
                </p>
              </div>

              <div className="rounded-lg bg-[#F6F7F9] p-4 border border-slate-200/60">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Reported Expenses
                </p>
                <p className="mt-1.5 font-mono text-base font-bold text-[#0B1F3A] tabular-nums">
                  {formatLKR(campaign.totalExpenses)}
                </p>
              </div>

              <div className="rounded-lg bg-[#F6F7F9] p-4 border border-slate-200/60">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Remaining Balance
                </p>
                <p className="mt-1.5 font-mono text-base font-bold text-[#0B1F3A] tabular-nums">
                  {formatLKR(remainingBalance)}
                </p>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span className="font-semibold text-[#0B1F3A]">
                  Funding Progress{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (Reported donations ÷ Funding target)
                  </span>
                </span>
                <span className="font-mono font-bold text-[#0B3B2E] tabular-nums">
                  {fundingProgress}%
                </span>
              </div>
              <div
                className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label="Campaign funding progress"
                aria-valuenow={fundingProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-[#059669] transition-all duration-300"
                  style={{ width: `${clampPercentage(fundingProgress)}%` }}
                />
              </div>
            </div>
          </section>

          {/* 3. Aid Distribution */}
          <section
            aria-label="Aid distribution updates"
            className="surface-card rounded-xl p-6"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                  Aid Distribution Progress
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Physical relief deliveries tracked separately from financial spending (zero personal beneficiary data)
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-3 py-1 text-xs font-semibold text-[#0B1F3A] tabular-nums">
                <PackageCheck className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
                <span>{campaign.reportedUnitsDistributed.toLocaleString()} total units reported</span>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span className="font-semibold text-[#0B1F3A]">
                  Reported Distribution Milestone
                </span>
                <span className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                  {campaign.distributionProgress}%
                </span>
              </div>
              <div
                className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label="Campaign aid distribution progress"
                aria-valuenow={campaign.distributionProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-[#0B1F3A] transition-all duration-300"
                  style={{ width: `${clampPercentage(campaign.distributionProgress)}%` }}
                />
              </div>
            </div>

            {publicDistributions.length > 0 ? (
              <div className="mt-6 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Approved Public Field Updates
                </h3>
                {publicDistributions.map((dist) => (
                  <div
                    key={dist.id}
                    className="flex flex-col gap-2 rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#0B1F3A]">{dist.description}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Dispatched {dist.distributionDate}
                        {dist.evidenceReference ? ` · Ref: ${dist.evidenceReference}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 self-start rounded-md bg-white px-3 py-1 font-mono text-xs font-bold text-[#0B3B2E] border border-slate-200 tabular-nums">
                      {dist.quantity.toLocaleString()} units
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-5 rounded-lg bg-[#F6F7F9] p-4 text-xs text-slate-600">
                No individual distribution updates have been approved for public display yet. Aggregate distribution progress above is updated by the relief organisation.
              </p>
            )}
          </section>

          {/* 4. Approved Public Evidence */}
          <section
            aria-label="Approved public evidence"
            className="surface-card rounded-xl p-6"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                  Public Evidence &amp; Supporting Records
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Only receipts, reports, photographs, and documents explicitly approved for public access are shown
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-slate-500">
                {approvedEvidence.length} approved items
              </span>
            </div>

            {approvedEvidence.length > 0 ? (
              <div className="mt-5 space-y-3.5">
                {approvedEvidence.map((item) => {
                  const Icon = getEvidenceIcon(item.evidenceType);
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-[#0B1F3A]">
                            <Icon className="h-5 w-5" aria-hidden={true} />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-bold text-[#0B1F3A]">
                                {item.title}
                              </h3>
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#0B3B2E] border border-emerald-200/80">
                                {item.approvalStatus}
                              </span>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              {item.summary}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono">
                              <span>Date: {item.submittedAt}</span>
                              {item.amount !== null && (
                                <span className="font-semibold text-[#0B1F3A]">
                                  Amount: {formatLKR(item.amount)}
                                </span>
                              )}
                              {item.evidenceReference && (
                                <span>Ref: {item.evidenceReference}</span>
                              )}
                              <span>
                                Hash: {item.evidenceHash || 'Pending hashing'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {item.documentUrl && (
                          <a
                            href={item.documentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
                          >
                            <span>View Artifact</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-5 rounded-lg bg-[#F6F7F9] p-6 text-center">
                <FileCheck2 className="mx-auto h-7 w-7 text-slate-300" aria-hidden={true} />
                <p className="mt-2 text-sm font-semibold text-[#0B1F3A]">
                  No public evidence artifacts approved yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Internal receipts and private operational documents remain hidden until approved by the organisation.
                </p>
              </div>
            )}
          </section>

          {/* 5. Blockchain Readiness (Cardano & Midnight) */}
          <section
            aria-label="Blockchain verification readiness"
            className="surface-card rounded-xl p-6"
          >
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#0B3B2E] mt-0.5" aria-hidden={true} />
              <div className="flex-1 space-y-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    Blockchain Verification &amp; Privacy
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Records anchored on Cardano have their SHA-256 fingerprint stored on the public Preprod testnet. Press Verify to re-check a record against the blockchain. No personal details are ever stored on-chain. Beneficiary aid claims are checked on the Midnight testnet with zero-knowledge proofs, so the blockchain never shows who claimed.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-[#F8F9FA] p-3.5">
                    <span className="font-semibold text-slate-500 block">
                      Cardano Transaction Reference
                    </span>
                    <span className="mt-1 block font-mono font-semibold text-[#0B1F3A]">
                      {campaign.cardanoReferenceId || 'Pending — Not yet anchored'}
                    </span>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-[#F8F9FA] p-3.5">
                    <span className="font-semibold text-slate-500 block">
                      Midnight Eligibility Proof Status
                    </span>
                    <span className="mt-1 block font-mono font-semibold text-[#0B1F3A]">
                      {campaign.midnightPolicyId || 'Pending — Off-chain private protection active'}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold text-slate-500">
                    Records anchored on Cardano
                  </h3>
                  <CardanoVerificationPanel campaignId={campaign.id} />
                  <div className="mt-4 space-y-4">
                    <MidnightPrivacyPanel />
                    <ClaimAidPanel campaignId={campaign.id} />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 6. Recent Non-PII Contributions */}
          <section
            aria-label="Recent reported contributions"
            className="surface-card rounded-xl p-6"
          >
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              Recent Reported Contributions
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Aggregated contribution references without exposing personal supporter details
            </p>

            {recentDonations.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="pb-2.5 pr-4">Reference</th>
                      <th className="pb-2.5 px-3">Type</th>
                      <th className="pb-2.5 px-3">Date</th>
                      <th className="pb-2.5 pl-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {recentDonations.map((dn) => (
                      <tr key={dn.id}>
                        <td className="py-3 pr-4 font-mono font-medium text-[#0B1F3A]">
                          {dn.donationReference}
                        </td>
                        <td className="py-3 px-3">
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-[#0B3B2E]">
                            {dn.donationType}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-500">{dn.createdAt}</td>
                        <td className="py-3 pl-3 text-right font-mono font-bold text-[#0B3B2E] tabular-nums">
                          {formatLKR(dn.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                No simulated contributions recorded yet for this campaign.
              </p>
            )}
          </section>
        </div>

        {/* Right Sidebar: Simulated Donation Panel */}
        <div className="lg:col-span-4 lg:sticky lg:top-24">
          <PublicDonationPanel
            campaign={campaign}
            onDonationConfirmed={handleDonationConfirmed}
          />
        </div>
      </div>
    </div>
  );
}
