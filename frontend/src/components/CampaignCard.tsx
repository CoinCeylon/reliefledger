import { ArrowUpRight, MapPin } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import {
  calculateCampaignRemaining,
  calculateFundingProgress,
  clampPercentage,
  formatLKR,
} from '../utils/formatters';

interface CampaignCardProps {
  campaign: Campaign;
  onViewDetails: (campaign: Campaign) => void;
}

export function CampaignCard({ campaign, onViewDetails }: CampaignCardProps) {
  const fundingProgress = calculateFundingProgress(
    campaign.fundsReceived,
    campaign.fundingTarget,
  );
  const fundingBarWidth = clampPercentage(fundingProgress);
  const distributionBarWidth = clampPercentage(campaign.distributionProgress);
  const remainingFunds = calculateCampaignRemaining(campaign);

  return (
    <article className="surface-card-interactive group flex flex-col justify-between rounded-xl p-5">
      <div>
        {/* Header: Title + Status label (clean unboxed text) */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-[15.5px] font-bold text-slate-950 leading-snug tracking-tight">
              {campaign.name}
            </h3>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden={true} />
              <span className="truncate">{campaign.location}</span>
            </p>
          </div>
          <span className="shrink-0 text-xs font-semibold text-emerald-700 whitespace-nowrap pt-0.5">
            {campaign.status}
          </span>
        </div>

        {/* Financial readout */}
        <div className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Funds Received</p>
            <p className="mt-0.5 font-display text-[15px] font-bold text-slate-950 tabular-nums tracking-tight">
              {formatLKR(campaign.fundsReceived)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Expenses</p>
            <p className="mt-0.5 font-display text-[15px] font-bold text-slate-800 tabular-nums tracking-tight">
              {formatLKR(campaign.amountSpent)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-slate-400">Target</p>
            <p className="mt-0.5 font-mono text-[12.5px] font-medium text-slate-600 tabular-nums">
              {formatLKR(campaign.fundingTarget)}
            </p>
          </div>
        </div>

        {/* Separate Metric 1: Funding Progress (auto-calculated) */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600">Funding progress</span>
            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
              {fundingProgress}%
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label={`${campaign.name} funding progress`}
            aria-valuenow={fundingProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-emerald-700 transition-all duration-300"
              style={{ width: `${fundingBarWidth}%` }}
            />
          </div>
        </div>

        {/* Separate Metric 2: Distribution Progress (physical aid delivery) */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600">Distribution progress</span>
            <span className="font-mono font-semibold text-slate-700 tabular-nums">
              {campaign.distributionProgress}%
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label={`${campaign.name} aid distribution progress`}
            aria-valuenow={campaign.distributionProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-slate-800 transition-all duration-300"
              style={{ width: `${distributionBarWidth}%` }}
            />
          </div>
        </div>
      </div>

      {/* Footer: Remaining balance + View details button */}
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
        <div className="text-xs text-slate-500">
          <span>Remaining </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatLKR(remainingFunds)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onViewDetails(campaign)}
          aria-label={`View details for ${campaign.name}`}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-100/90 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-[#0B3B2E] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          <span>View details</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden={true} />
        </button>
      </div>
    </article>
  );
}
