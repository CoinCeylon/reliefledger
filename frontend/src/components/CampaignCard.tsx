import { ArrowUpRight, ImageIcon, MapPin, Trash2 } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import {
  calculateCampaignRemaining,
  calculateFundingProgress,
  clampPercentage,
  formatLKR,
  getCampaignStatusBadgeClass,
} from '../utils/formatters';
import { CampaignImage } from './portal/CampaignImage';

interface CampaignCardProps {
  campaign: Campaign;
  onViewDetails: (campaign: Campaign) => void;
  onDelete?: (campaign: Campaign) => void;
  onTogglePublish?: (campaign: Campaign) => void;
  onEditImage?: (campaign: Campaign) => void;
}

export function CampaignCard({
  campaign,
  onViewDetails,
  onDelete,
  onTogglePublish,
  onEditImage,
}: CampaignCardProps) {
  const fundingProgress = calculateFundingProgress(
    campaign.fundsReceived,
    campaign.fundingTarget,
  );
  const fundingBarWidth = clampPercentage(fundingProgress);
  const distributionBarWidth = clampPercentage(campaign.distributionProgress);
  const remainingFunds = calculateCampaignRemaining(campaign);

  return (
    <article className="surface-card-interactive group flex flex-col justify-between overflow-hidden rounded-xl">
      <div>
        {/* Cover Image (synced with Public Portal card) */}
        <div className="relative h-40 w-full overflow-hidden bg-slate-100">
          <CampaignImage
            src={campaign.imageUrl}
            campaignName={campaign.name}
            alt={`${campaign.name} cover image`}
            className="h-full w-full"
          />
          {onEditImage && (
            <button
              type="button"
              onClick={() => onEditImage(campaign)}
              title="Set or change cover image shown on Public Portal"
              className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs hover:bg-slate-950 transition-colors"
            >
              <ImageIcon className="h-3 w-3" aria-hidden={true} />
              <span>{campaign.imageUrl ? 'Change Image' : 'Set Image'}</span>
            </button>
          )}
          <span
            className={`absolute top-3 right-3 rounded-md px-2.5 py-1 text-xs font-semibold shadow-xs ${getCampaignStatusBadgeClass(campaign.status)}`}
          >
            {campaign.status}
          </span>
        </div>

        <div className="p-5 pb-0">
          {/* Header: Title + Publish Toggle */}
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
            <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
              {onTogglePublish ? (
                <button
                  type="button"
                  onClick={() => onTogglePublish(campaign)}
                  title={campaign.isPublished ? 'Click to unpublish from Public Portal' : 'Click to publish to Public Portal'}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap transition-colors ${
                    campaign.isPublished
                      ? 'bg-sky-50 text-sky-900 ring-1 ring-inset ring-sky-900/15 hover:bg-sky-100'
                      : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800'
                  }`}
                >
                  {campaign.isPublished ? 'Published (Hide)' : 'Private (Publish)'}
                </button>
              ) : (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                    campaign.isPublished
                      ? 'bg-sky-50 text-sky-900 ring-1 ring-inset ring-sky-900/10'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {campaign.isPublished ? 'Published' : 'Private'}
                </span>
              )}
            </div>
          </div>

          {/* Financial readout */}
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3.5">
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
      </div>

      {/* Footer: Remaining balance + Delete & View details buttons */}
      <div className="mx-5 mt-5 mb-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
        <div className="text-xs text-slate-500 min-w-0">
          <span>Remaining </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatLKR(remainingFunds)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(campaign)}
              aria-label={`Delete ${campaign.name}`}
              title="Delete campaign"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors focus-visible:outline-2 focus-visible:outline-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          )}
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
      </div>
    </article>
  );
}
