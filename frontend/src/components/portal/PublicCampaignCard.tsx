import { ArrowRight, Clock, FileEdit, MapPin, ShieldCheck } from 'lucide-react';
import type { PublicCampaign } from '../../types/disasterFund';
import {
  calculateFundingProgress,
  clampPercentage,
  formatLKR,
  getCampaignStatusBadgeClass,
} from '../../utils/formatters';
import { deriveCampaignCardBadge } from '../../services/cardano/publicVerificationUx';
import { navigateTo } from '../../utils/router';
import { CampaignImage } from './CampaignImage';

interface PublicCampaignCardProps {
  campaign: PublicCampaign;
}

export function PublicCampaignCard({ campaign }: PublicCampaignCardProps) {
  const fundingProgress = calculateFundingProgress(
    campaign.fundsReceived,
    campaign.fundingTarget,
  );
  const distributionBarWidth = clampPercentage(campaign.distributionProgress);
  const verificationBadge = deriveCampaignCardBadge(campaign);

  return (
    <article className="surface-card-interactive flex flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white">
      <div className="relative h-48 w-full overflow-hidden bg-slate-100">
        <CampaignImage
          src={campaign.imageUrl}
          campaignName={campaign.name}
          alt={`${campaign.name} relief campaign`}
          className="h-full w-full"
        />
        <span
          className={`absolute top-3 right-3 rounded-md px-2.5 py-1 text-xs font-semibold shadow-xs ${getCampaignStatusBadgeClass(campaign.status)}`}
        >
          {campaign.status}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden={true} />
            <span className="truncate">{campaign.location}</span>
          </div>

          <h3 className="mt-1.5 font-display text-lg font-bold text-[#0B1F3A] leading-snug">
            {campaign.name}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            {campaign.organizationName}
          </p>

          {verificationBadge && (
            <div className="mt-2">
              <span
                title={verificationBadge.title}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                  verificationBadge.kind === 'verified'
                    ? 'bg-emerald-50 text-emerald-900 ring-emerald-600/20'
                    : verificationBadge.kind === 'updated'
                      ? 'bg-sky-50 text-sky-900 ring-sky-600/20'
                      : 'bg-amber-50 text-amber-900 ring-amber-600/25'
                }`}
              >
                {verificationBadge.kind === 'verified' ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden={true} />
                ) : verificationBadge.kind === 'updated' ? (
                  <FileEdit className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden={true} />
                ) : (
                  <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden={true} />
                )}
                <span>{verificationBadge.label}</span>
              </span>
            </div>
          )}

          <p className="mt-2.5 line-clamp-2 text-sm text-slate-600 leading-relaxed">
            {campaign.description}
          </p>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <span className="block text-[11px] font-medium text-slate-500">
                Received
              </span>
              <span className="font-mono text-sm font-bold text-[#0B3B2E] tabular-nums">
                {formatLKR(campaign.fundsReceived)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-slate-500">
                Expenses
              </span>
              <span className="font-mono text-sm font-bold text-slate-800 tabular-nums">
                {formatLKR(campaign.totalExpenses)}
              </span>
            </div>
            <div className="text-right">
              <span className="block text-[11px] font-medium text-slate-400">
                Target
              </span>
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {formatLKR(campaign.fundingTarget)}
              </span>
            </div>
          </div>

          <div className="mt-3.5">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">Funding progress</span>
              <span className="font-mono font-semibold text-[#0B3B2E] tabular-nums">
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
                className="h-full rounded-full bg-[#059669] transition-all duration-300"
                style={{ width: `${clampPercentage(fundingProgress)}%` }}
              />
            </div>
          </div>

          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">Distribution progress</span>
              <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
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
                className="h-full rounded-full bg-[#0B1F3A] transition-all duration-300"
                style={{ width: `${distributionBarWidth}%` }}
              />
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
            <span>Remaining</span>
            <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
              {formatLKR(campaign.remainingBalance)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigateTo(`/portal/campaigns/${campaign.id}`)}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-sm font-semibold text-white hover:bg-[#0B3B2E] transition-colors"
          >
            <span>View Details</span>
            <ArrowRight className="h-4 w-4" aria-hidden={true} />
          </button>
        </div>
      </div>
    </article>
  );
}
