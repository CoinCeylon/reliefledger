import type { Campaign, DashboardSummary } from '../types/disasterFund';
import {
  calculateCampaignRemaining,
  clampPercentage,
  formatLKR,
} from '../utils/formatters';

interface FinancialOverviewProps {
  summary: DashboardSummary;
  campaigns: Campaign[];
  isLiveDb?: boolean;
}

export function FinancialOverview({ summary, campaigns, isLiveDb = false }: FinancialOverviewProps) {
  const spentPercentage = clampPercentage(summary.expenseUtilizationPercentage);
  const remainingPercentage =
    summary.totalFundsReceived > 0 ? Math.max(0, 100 - spentPercentage) : 0;

  // SVG donut geometry (radius = 44, circumference ≈ 276.46)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const availableDash = (remainingPercentage / 100) * circumference;
  const spentDash = (spentPercentage / 100) * circumference;

  return (
    <section
      aria-labelledby="financial-overview-heading"
      className="surface-card rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h2
            id="financial-overview-heading"
            className="font-display text-base font-bold text-slate-950"
          >
            Financial Overview
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Reconciled across {campaigns.length}{' '}
            {campaigns.length === 1 ? 'campaign' : 'campaigns'} ({summary.activeCampaignCount} active) ·{' '}
            {isLiveDb ? 'Reconciled organization totals' : 'Demo figures'}
          </p>
        </div>
        <p className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
          Target pool: {formatLKR(summary.totalFundingTarget)}
        </p>
      </div>

      {/* Modern Donut Utilization Chart + Clean Reconciled Breakdown Rows */}
      <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center border-b border-slate-100 pb-6">
        <div className="flex items-center justify-center sm:w-36 shrink-0">
          <div
            className="relative flex h-32 w-32 items-center justify-center"
            role="img"
            aria-label={`Financial allocation chart: ${remainingPercentage}% available (${formatLKR(summary.availableBalance)}) and ${spentPercentage}% spent (${formatLKR(summary.totalExpenses)}) out of ${formatLKR(summary.totalFundsReceived)} total received.`}
          >
            <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90">
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="12"
              />
              {/* Spent arc */}
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#1E293B"
                strokeWidth="12"
                strokeDasharray={`${spentDash} ${circumference}`}
                strokeDashoffset={-availableDash}
                strokeLinecap="butt"
              />
              {/* Available arc */}
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#0F766E"
                strokeWidth="12"
                strokeDasharray={`${availableDash} ${circumference}`}
                strokeDashoffset={0}
                strokeLinecap="butt"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-display text-xl font-extrabold text-slate-950 tabular-nums leading-none">
                {remainingPercentage}%
              </span>
              <span className="mt-1 text-[10.5px] font-medium text-slate-500">
                Available
              </span>
            </div>
          </div>
        </div>

        {/* Three reconciled numeric rows — generous width, zero crowding */}
        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F6F7F9] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-600">Funds Received</p>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {summary.overallFundingPercentage}% of combined target
              </p>
            </div>
            <p className="font-display text-[15px] font-bold text-slate-950 tabular-nums whitespace-nowrap shrink-0">
              {formatLKR(summary.totalFundsReceived)}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#F6F7F9] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <span
                  className="inline-block h-2 w-2 rounded-[2px] bg-slate-800 shrink-0"
                  aria-hidden="true"
                />
                Total Expenses
              </p>
              <p className="text-[11px] text-slate-400 tabular-nums pl-3.5">
                {spentPercentage}% of funds received
              </p>
            </div>
            <p className="font-display text-[15px] font-bold text-slate-950 tabular-nums whitespace-nowrap shrink-0">
              {formatLKR(summary.totalExpenses)}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50/75 px-3.5 py-2.5 ring-1 ring-inset ring-emerald-900/[0.06]">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-950">
                <span
                  className="inline-block h-2 w-2 rounded-[2px] bg-teal-700 shrink-0"
                  aria-hidden="true"
                />
                Remaining Balance
              </p>
              <p className="text-[11px] text-emerald-900/70 tabular-nums pl-3.5">
                {remainingPercentage}% ready for relief aid
              </p>
            </div>
            <p className="font-display text-[15px] font-bold text-[#0B3B2E] tabular-nums whitespace-nowrap shrink-0">
              {formatLKR(summary.availableBalance)}
            </p>
          </div>
        </div>
      </div>

      {/* Campaign financial breakdown table — tuned to fit cleanly without clipping at 1366px */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/80 text-[11px] font-medium text-slate-400">
              <th scope="col" className="pb-2.5 pr-3 font-medium">
                Campaign
              </th>
              <th scope="col" className="pb-2.5 px-2 text-right font-medium whitespace-nowrap">
                Received
              </th>
              <th scope="col" className="pb-2.5 px-2 text-right font-medium whitespace-nowrap">
                Expenses
              </th>
              <th scope="col" className="pb-2.5 pl-2 text-right font-medium whitespace-nowrap">
                Remaining
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {campaigns.map((campaign) => {
              const remaining = calculateCampaignRemaining(campaign);
              const spentRatio =
                campaign.fundsReceived > 0
                  ? clampPercentage(
                      Math.round(
                        (campaign.amountSpent / campaign.fundsReceived) * 100,
                      ),
                    )
                  : 0;

              return (
                <tr
                  key={campaign.id}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="py-3 pr-3 max-w-[165px]">
                    <p
                      title={campaign.name}
                      className="font-medium text-slate-900 truncate text-[13px]"
                    >
                      {campaign.name}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 shrink-0">
                        <div
                          className="h-full rounded-full bg-slate-800"
                          style={{ width: `${spentRatio}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10.5px] text-slate-400 tabular-nums whitespace-nowrap">
                        {spentRatio}% spent
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-2 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap align-top">
                    {formatLKR(campaign.fundsReceived)}
                  </td>
                  <td className="py-3 px-2 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap align-top">
                    {formatLKR(campaign.amountSpent)}
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-xs font-semibold text-[#0B3B2E] tabular-nums whitespace-nowrap align-top">
                    {formatLKR(remaining)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200/90 text-[13px] font-bold text-slate-950">
              <td className="pt-3.5 pr-3">Total</td>
              <td className="pt-3.5 px-2 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                {formatLKR(summary.totalFundsReceived)}
              </td>
              <td className="pt-3.5 px-2 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                {formatLKR(summary.totalExpenses)}
              </td>
              <td className="pt-3.5 pl-2 text-right font-mono text-xs text-[#0B3B2E] tabular-nums whitespace-nowrap">
                {formatLKR(summary.availableBalance)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
