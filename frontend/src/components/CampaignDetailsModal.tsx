import { useEffect } from 'react';
import { Calendar, Globe, MapPin, PackageCheck, ShieldCheck, X } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import {
  calculateCampaignRemaining,
  calculateFundingProgress,
  clampPercentage,
  formatLKR,
  getCampaignStatusBadgeClass,
} from '../utils/formatters';
import { navigateTo } from '../utils/router';
import { CampaignImage } from './portal/CampaignImage';

interface CampaignDetailsModalProps {
  campaign: Campaign | null;
  onClose: () => void;
}

export function CampaignDetailsModal({
  campaign,
  onClose,
}: CampaignDetailsModalProps) {
  useEffect(() => {
    if (!campaign) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [campaign, onClose]);

  if (!campaign) {
    return null;
  }

  const fundingProgress = calculateFundingProgress(
    campaign.fundsReceived,
    campaign.fundingTarget,
  );
  const remainingBalance = calculateCampaignRemaining(campaign);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-details-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        {/* Cover Image Banner */}
        <div className="relative h-44 w-full bg-slate-100">
          <CampaignImage
            src={campaign.imageUrl}
            campaignName={campaign.name}
            alt={`${campaign.name} cover image`}
            className="h-full w-full"
          />
          <span
            className={`absolute top-4 left-4 rounded-md px-2.5 py-1 text-xs font-semibold shadow-xs ${getCampaignStatusBadgeClass(campaign.status)}`}
          >
            {campaign.status}
          </span>
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">
                {campaign.isPublished ? 'Published on Portal' : 'Private Draft'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{campaign.organizationId ? 'PostgreSQL verified record' : 'Demo campaign record'}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" aria-hidden={true} />
                {campaign.startDate ? `Started ${campaign.startDate}` : `Opened ${campaign.createdAt}`}
                {campaign.endDate ? ` · Ends ${campaign.endDate}` : ''}
              </span>
            </div>
            <h2
              id="campaign-details-title"
              className="mt-1.5 font-display text-xl font-bold text-slate-950"
            >
              {campaign.name}
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
              <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden={true} />
              <span>{campaign.location}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close campaign details dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-6">
          {/* Description */}
          <div>
            <h3 className="text-xs font-semibold text-slate-400">
              Operational Scope
            </h3>
            <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
              {campaign.description}
            </p>
          </div>

          {/* Financial grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[#F6F7F9] p-3.5">
              <p className="text-[11.5px] font-medium text-slate-500">Funding Target</p>
              <p className="mt-1 font-display text-sm sm:text-[15px] font-bold text-slate-950 tabular-nums">
                {formatLKR(campaign.fundingTarget)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F6F7F9] p-3.5">
              <p className="text-[11.5px] font-medium text-slate-500">Funds Received</p>
              <p className="mt-1 font-display text-sm sm:text-[15px] font-bold text-slate-950 tabular-nums">
                {formatLKR(campaign.fundsReceived)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F6F7F9] p-3.5">
              <p className="text-[11.5px] font-medium text-slate-500">Amount Spent</p>
              <p className="mt-1 font-display text-sm sm:text-[15px] font-bold text-slate-950 tabular-nums">
                {formatLKR(campaign.amountSpent)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/75 p-3.5 ring-1 ring-inset ring-emerald-900/[0.06]">
              <p className="text-[11.5px] font-medium text-emerald-900/80">Remaining</p>
              <p className="mt-1 font-display text-sm sm:text-[15px] font-bold text-[#0B3B2E] tabular-nums">
                {formatLKR(remainingBalance)}
              </p>
            </div>
          </div>

          {/* Separate Progress Metrics */}
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="font-medium text-slate-800">
                  Funding progress{' '}
                  <span className="text-xs font-normal text-slate-400">
                    (Funds received ÷ Funding target)
                  </span>
                </span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {fundingProgress}%
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label="Campaign funding progress"
                aria-valuenow={fundingProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-emerald-700"
                  style={{ width: `${clampPercentage(fundingProgress)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="font-medium text-slate-800 flex flex-wrap items-center gap-2">
                  <span>
                    Distribution progress{' '}
                    <span className="text-xs font-normal text-slate-400">
                      (Reported physical aid dispatched)
                    </span>
                  </span>
                  {campaign.reportedUnitsDistributed !== undefined && (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                      <PackageCheck className="h-3 w-3 text-[#0B3B2E]" aria-hidden={true} />
                      {campaign.reportedUnitsDistributed.toLocaleString()} units
                    </span>
                  )}
                </span>
                <span className="font-mono font-semibold text-slate-700 tabular-nums">
                  {campaign.distributionProgress}%
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label="Campaign aid distribution progress"
                aria-valuenow={campaign.distributionProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-slate-800"
                  style={{
                    width: `${clampPercentage(campaign.distributionProgress)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Future Blockchain & Privacy Readiness */}
          <div className="rounded-xl bg-[#F6F7F9] p-4 ring-1 ring-inset ring-slate-900/[0.05]">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                aria-hidden={true}
              />
              <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <p className="font-semibold text-slate-900">
                  Verification &amp; Privacy Architecture (Phase 2 Integration)
                </p>
                <p>
                  <strong className="font-medium text-slate-800">Cardano public reference:</strong>{' '}
                  {campaign.cardanoReferenceId ??
                    (campaign.organizationId
                      ? 'Not yet anchored on Cardano — off-chain PostgreSQL record active.'
                      : 'Not yet anchored — local frontend demo record only.')}
                </p>
                <p>
                  <strong className="font-medium text-slate-800">Midnight beneficiary privacy:</strong>{' '}
                  {campaign.midnightPolicyId ?? 'Not yet connected — beneficiary identities remain off-chain and private.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
          <div>
            {campaign.isPublished && campaign.organizationId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigateTo(`/portal/campaigns/${campaign.id}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 transition-colors"
              >
                <Globe className="h-3.5 w-3.5 text-[#0B3B2E]" aria-hidden={true} />
                <span>View on Public Portal</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
