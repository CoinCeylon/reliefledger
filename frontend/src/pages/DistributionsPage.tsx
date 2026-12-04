import { PackageCheck, Plus, ArrowLeft } from 'lucide-react';
import type { Campaign, DistributionRecord } from '../types/disasterFund';
import { AnchorCell, useRecordAnchors } from '../components/AnchorButton';

interface DistributionsPageProps {
  distributions: DistributionRecord[];
  campaigns: Campaign[];
  onOpenRecordModal: () => void;
  onReturnToOverview: () => void;
}

export function DistributionsPage({
  distributions,
  campaigns,
  onOpenRecordModal,
  onReturnToOverview,
}: DistributionsPageProps) {
  const totalUnits = distributions.reduce((sum, d) => sum + d.quantity, 0);
  const { anchors, addAnchor } = useRecordAnchors('distribution', distributions.map((d) => d.id));
  const avgProgress =
    campaigns.length > 0
      ? Math.round(campaigns.reduce((sum, c) => sum + c.distributionProgress, 0) / campaigns.length)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Relief Operations · Field Aid Logistics
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Aid Distributions
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Track physical relief dispatch batches (food, medical kits, shelter) delivered to regional community hubs.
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
            <span>Record Aid Distribution</span>
          </button>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Relief Units Dispatched</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {totalUnits.toLocaleString()} units
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Cumulative food parcels, medical kits, and shelter packages
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Distribution Dispatches</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {distributions.length} batches
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Field delivery milestones recorded in PostgreSQL
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Mean Operational Progress</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {avgProgress}%
          </p>
          <p className="mt-1 text-xs text-slate-500">Average field delivery milestone completion</p>
        </div>
      </div>

      {/* Table */}
      <section aria-label="Distributions history" className="surface-card rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Field Aid Dispatch History
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracks actual physical aid delivered separately from financial spending
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {distributions.length} batches
          </span>
        </div>

        {distributions.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-medium text-slate-400">
                  <th scope="col" className="pb-2.5 pr-4 font-medium">Campaign</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Description / Scope</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Evidence Batch</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Date</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Cardano</th>
                  <th scope="col" className="pb-2.5 pl-3 text-right font-medium">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {distributions.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 pr-4 font-medium text-slate-900 text-sm">
                      {d.campaignName}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 max-w-xs truncate">
                      {d.description}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-500">
                      {d.evidenceReference || '—'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500">{d.distributionDate}</td>
                    <td className="py-3 px-3">
                      <AnchorCell
                        recordType="distribution"
                        recordId={d.id}
                        anchor={anchors[d.id]}
                        onAnchored={addAnchor}
                      />
                    </td>
                    <td className="py-3 pl-3 text-right font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {d.quantity.toLocaleString()} pkgs
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center">
            <PackageCheck className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-900">No aid distributions recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Log verified aid dispatches to field relief hubs to update distribution progress.
            </p>
            <button
              type="button"
              onClick={onOpenRecordModal}
              className="mt-4 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white"
            >
              + Record Aid Distribution
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
