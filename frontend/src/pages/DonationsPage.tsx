import { HandCoins, Plus, ArrowLeft } from 'lucide-react';
import type { Campaign, DonationRecord } from '../types/disasterFund';
import { formatLKR } from '../utils/formatters';
import { AnchorCell, useRecordAnchors } from '../components/AnchorButton';

interface DonationsPageProps {
  donations: DonationRecord[];
  campaigns: Campaign[];
  onOpenRecordModal: () => void;
  onReturnToOverview: () => void;
}

export function DonationsPage({
  donations,
  campaigns,
  onOpenRecordModal,
  onReturnToOverview,
}: DonationsPageProps) {
  const totalDonationsLkr = donations.reduce((sum, d) => sum + d.amount, 0);
  const { anchors, addAnchor } = useRecordAnchors('donation', donations.map((d) => d.id));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Relief Operations · Inflows &amp; Pledges
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Donation Ledger
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Record simulated donor contributions and review verifiable inflow histories.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onReturnToOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden={true} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={onOpenRecordModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden={true} />
            <span>Record Donation</span>
          </button>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Recorded Donations</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {formatLKR(totalDonationsLkr)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Cumulative donor contributions across {campaigns.length} campaigns
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Donation Transactions</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {donations.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Simulated demonstration records in PostgreSQL
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Inflow</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {donations.length > 0 ? formatLKR(totalDonationsLkr / donations.length) : 'LKR 0'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Mean contribution per transaction</p>
        </div>
      </div>

      {/* Table */}
      <section aria-label="Donations history" className="surface-card rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Recorded Donations History
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Each record atomically updates campaign funding totals
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {donations.length} records
          </span>
        </div>

        {donations.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-medium text-slate-400">
                  <th scope="col" className="pb-2.5 pr-4 font-medium">Campaign</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Reference</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Type</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Date</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Cardano</th>
                  <th scope="col" className="pb-2.5 pl-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {donations.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 pr-4 font-medium text-slate-900 text-sm">
                      {d.campaignName}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600">
                      {d.donationReference}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-900/10">
                        {d.donationType}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500">{d.createdAt}</td>
                    <td className="py-3 px-3">
                      <AnchorCell
                        recordType="donation"
                        recordId={d.id}
                        anchor={anchors[d.id]}
                        onAnchored={addAnchor}
                      />
                    </td>
                    <td className="py-3 pl-3 text-right font-mono text-sm font-bold text-emerald-800 tabular-nums">
                      {formatLKR(d.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center">
            <HandCoins className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-900">No donations recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Record your first simulated donation to update campaign funding pools.
            </p>
            <button
              type="button"
              onClick={onOpenRecordModal}
              className="mt-4 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white"
            >
              + Record Donation
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
