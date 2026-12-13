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
import { ClaimAidPanel } from '../../components/portal/ClaimAidPanel';
import { PublicReportVerificationPanel } from '../../components/portal/PublicReportVerificationPanel';
import {
  verifyMidnightProofOnPreview,
  type MidnightPublicVerificationResult,
} from '../../services/midnight/midnightPublicVerification';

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
  const [midnightVerifications, setMidnightVerifications] = useState<
    Record<string, MidnightPublicVerificationResult>
  >({});

  const verifyDistributionsOnMidnight = useCallback(
    async (distributions: PublicCampaignDetail['publicDistributions']) => {
      const withProofs = distributions.filter((d) => Boolean(d.midnightProofRef));
      if (withProofs.length === 0) return;
      const refCounts = new Map<string, number>();
      for (const d of withProofs) {
        const key = (d.midnightProofRef || '').trim();
        refCounts.set(key, (refCounts.get(key) || 0) + 1);
      }
      const results = await Promise.all(
        withProofs.map(async (d) => {
          const key = (d.midnightProofRef || '').trim();
          const isReusedReference = (refCounts.get(key) || 0) > 1;
          return [
            d.id,
            await verifyMidnightProofOnPreview(d.midnightProofRef, { isReusedReference }),
          ] as const;
        }),
      );
      setMidnightVerifications((prev) => ({
        ...prev,
        ...Object.fromEntries(results),
      }));
    },
    [],
  );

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
    if (res.data?.publicDistributions) {
      void verifyDistributionsOnMidnight(res.data.publicDistributions);
    }
    if (!silent) {
      setLoading(false);
    }
  }, [campaignId, verifyDistributionsOnMidnight]);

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
                  Organisation-reported financial totals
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

            {detail.accountabilitySummary && (
              <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <div className="rounded-lg border border-slate-200/70 bg-[#F8F9FA] p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Procurement Spend
                    </span>
                    <span className="mt-1 block font-mono font-bold text-[#0B1F3A]">
                      {formatLKR(detail.accountabilitySummary.procurementExpenditure)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-slate-200/70 bg-[#F8F9FA] p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Non-Procurement Spend
                    </span>
                    <span className="mt-1 block font-mono font-bold text-[#0B1F3A]">
                      {formatLKR(detail.accountabilitySummary.nonProcurementExpenditure)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/50 p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#0B3B2E]">
                      Distributed Aid Value
                    </span>
                    <span className="mt-1 block font-mono font-bold text-[#0B3B2E]">
                      {formatLKR(detail.accountabilitySummary.distributedAidValue)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-slate-200/70 bg-[#F8F9FA] p-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Remaining Inventory Value
                    </span>
                    <span className="mt-1 block font-mono font-bold text-[#0B1F3A]">
                      {formatLKR(detail.accountabilitySummary.remainingInventoryValue)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Distributed aid value reflects the procurement cost of supplies handed out and is not double-counted as an additional cash expense.
                </p>

                {detail.procurementItems && detail.procurementItems.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#F8F9FA] text-[11px] text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Purchased Item</th>
                          <th className="py-2 px-2 text-right">Purchased</th>
                          <th className="py-2 px-2 text-right">Unit Price</th>
                          <th className="py-2 px-2 text-right">Total Cost</th>
                          <th className="py-2 px-2 text-right">Distributed</th>
                          <th className="py-2 px-3 text-right">Remaining</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.procurementItems.map((it) => (
                          <tr key={it.id}>
                            <td className="py-2 px-3 font-semibold text-slate-900">{it.itemName}</td>
                            <td className="py-2 px-2 text-right font-mono">{it.purchasedQuantity} {it.unit}</td>
                            <td className="py-2 px-2 text-right font-mono">{formatLKR(it.unitPrice)}</td>
                            <td className="py-2 px-2 text-right font-mono font-semibold">{formatLKR(it.totalCost)}</td>
                            <td className="py-2 px-2 text-right font-mono text-emerald-800">{it.distributedQuantity} {it.unit}</td>
                            <td className="py-2 px-3 text-right font-mono">{it.remainingQuantity} {it.unit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {detail.approvedInvoices && detail.approvedInvoices.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-[#F8F9FA] p-3 space-y-1.5 text-xs">
                    <p className="font-semibold text-[#0B1F3A]">Approved Public Supporting Invoices</p>
                    <ul className="space-y-1 text-[11px]">
                      {detail.approvedInvoices.map((inv) => (
                        <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">{inv.filename}</span>
                          {inv.publicSha256 && (
                            <span className="font-mono text-slate-500">
                              SHA-256: {inv.publicSha256.slice(0, 16)}...
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                  <p className="font-semibold text-[#0B1F3A]">
                    Private campaign eligibility claims verified through Midnight. Duplicate claims using the same campaign credential are prevented.
                  </p>
                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-700">
                    <span>Registered credentials: <strong className="font-mono">{detail.accountabilitySummary.registeredCredentials}</strong></span>
                    <span>Confirmed claims: <strong className="font-mono">{detail.accountabilitySummary.confirmedClaims}</strong></span>
                    <span>Recorded handoffs: <strong className="font-mono">{detail.accountabilitySummary.recordedHandoffs}</strong></span>
                    <span>Beneficiary-acknowledged: <strong className="font-mono text-emerald-800">{detail.accountabilitySummary.acknowledgedHandoffs}</strong></span>
                    <span>Reported discrepancies: <strong className="font-mono text-amber-800">{detail.accountabilitySummary.reportedDiscrepancies}</strong></span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Credential counts reflect anonymous campaign entitlements, not independently verified unique human headcounts.
                  </p>
                </div>
              </div>
            )}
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
                {publicDistributions.map((dist) => {
                  const verified = midnightVerifications[dist.id];
                  const state = dist.midnightProofRef
                    ? verified?.state || 'verifying'
                    : 'none';
                  const badgeStyle =
                    state === 'confirmed'
                      ? 'bg-emerald-50 text-emerald-900 ring-emerald-600/20'
                      : state === 'invalid'
                        ? 'bg-red-50 text-red-900 ring-red-600/25'
                        : 'bg-amber-50 text-amber-900 ring-amber-600/25';
                  const badgeLabel =
                    state === 'confirmed'
                      ? `Indexer Confirmed (Block #${verified?.blockHeight ?? '—'})`
                      : state === 'invalid'
                        ? 'Invalid / Unverified Reference'
                        : state === 'pending'
                          ? 'Pending Preview Confirmation'
                          : state === 'unavailable'
                            ? 'Midnight Indexer Unavailable'
                            : state === 'local-only'
                              ? 'Local Privacy Proof (Not On-Chain)'
                              : 'Verifying via Midnight Indexer...';

                  return (
                    <div
                      key={dist.id}
                      className="flex flex-col gap-2 rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-semibold text-[#0B1F3A]">{dist.description}</p>
                        <p className="text-xs text-slate-500">
                          Dispatched {dist.distributionDate}
                          {dist.evidenceReference ? ` · Ref: ${dist.evidenceReference}` : ''}
                        </p>
                        {dist.midnightProofRef && (
                          <div className="space-y-1 pt-0.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset ${badgeStyle}`}
                              >
                                <Lock className="h-3 w-3" aria-hidden={true} />
                                <span>{badgeLabel}</span>
                              </span>
                              {state === 'unavailable' && (
                                <button
                                  type="button"
                                  onClick={() => void verifyDistributionsOnMidnight([dist])}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A] hover:bg-slate-50"
                                >
                                  <RefreshCw className="h-2.5 w-2.5" aria-hidden={true} />
                                  <span>Retry</span>
                                </button>
                              )}
                            </div>
                            {verified && (
                              <p className="text-[11px] text-slate-600">{verified.summary}</p>
                            )}
                            <details className="text-[11px] text-slate-500">
                              <summary className="cursor-pointer font-medium text-slate-600 hover:text-[#0B1F3A]">
                                Technical Proof Details
                              </summary>
                              <div className="mt-1 space-y-0.5 font-mono break-all rounded bg-white p-2 border border-slate-200">
                                <div>Ref: {dist.midnightProofRef}</div>
                                {verified?.txIdentifier && (
                                  <div>Submitted Tx ID: {verified.txIdentifier}</div>
                                )}
                                {verified?.txHash && <div>Indexer Tx Hash: {verified.txHash}</div>}
                                {verified?.entryPoint && (
                                  <div>Entry Point: {verified.entryPoint}</div>
                                )}
                                {verified?.contractAddress && (
                                  <div>Contract: {verified.contractAddress}</div>
                                )}
                              </div>
                            </details>
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 self-start rounded-md bg-white px-3 py-1 font-mono text-xs font-bold text-[#0B3B2E] border border-slate-200 tabular-nums">
                        {dist.quantity.toLocaleString()} units
                      </span>
                    </div>
                  );
                })}
                {(() => {
                  const onChainCount = publicDistributions.filter(
                    (d) => midnightVerifications[d.id]?.state === 'confirmed',
                  ).length;
                  const localOnlyCount = publicDistributions.filter(
                    (d) => midnightVerifications[d.id]?.state === 'local-only',
                  ).length;
                  const unverifiedCount = publicDistributions.filter((d) => {
                    const st = midnightVerifications[d.id]?.state;
                    return Boolean(d.midnightProofRef) && (st === 'invalid' || st === 'pending' || st === 'unavailable');
                  }).length;

                  return (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Lock className="h-4 w-4 text-[#0B1F3A]" aria-hidden={true} />
                          <h4 className="text-xs font-bold uppercase tracking-wide text-[#0B1F3A]">
                            Midnight Privacy &amp; Eligibility Verification
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-900 border border-emerald-200">
                            {campaign.verifiedClaimCount ?? 0} Confirmed Private Claims
                          </span>
                          {(campaign.fulfilledClaimCount ?? 0) > 0 && (
                            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-900 border border-teal-200">
                              {campaign.fulfilledClaimCount} Fulfilled Handoffs
                            </span>
                          )}
                          {onChainCount > 0 && (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800 border border-slate-200">
                              {onChainCount} Historical Verified
                            </span>
                          )}
                          {localOnlyCount > 0 && (
                            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-900 border border-amber-200">
                              {localOnlyCount} Local Proof Only
                            </span>
                          )}
                          {unverifiedCount > 0 && (
                            <span className="rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-900 border border-red-200">
                              {unverifiedCount} Unverified / Pending
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                          <span className="text-[11px] text-slate-500 block">
                            Eligibility Verification Mode
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#0B1F3A] break-all">
                            {campaign.midnightPolicyId || 'Private claim-code verification'}
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                          <span className="text-[11px] text-slate-500 block">
                            Dual-Chain Responsibility
                          </span>
                          <span className="text-[11px] text-slate-700">
                            <strong>Cardano</strong> verifies financial report integrity ·{' '}
                            <strong>Midnight</strong> verifies beneficiary eligibility with zero PII.
                          </span>
                        </div>
                      </div>

                      <p className="text-[11px] leading-relaxed text-slate-500">
                        Beneficiary names, national IDs, phone numbers, and addresses are never stored on-chain or in public records. Note: cryptographic proofs verify eligibility rules and report integrity, not physical aid delivery.
                      </p>
                    </div>
                  );
                })()}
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

          {/* 5. Public Report Hash Anchoring & Cardano Preprod Verification */}
          <PublicReportVerificationPanel
            campaign={campaign}
            reportAnchors={detail.reportAnchors ?? []}
            liveApprovedRecordCount={detail.approvedEvidence.length}
          />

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

        {/* Right Sidebar: Simulated Donation & Private Beneficiary Claim */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
          <PublicDonationPanel
            campaign={campaign}
            onDonationConfirmed={handleDonationConfirmed}
          />
          <ClaimAidPanel campaignId={campaign.id} campaignName={campaign.name} />
        </div>
      </div>
    </div>
  );
}
