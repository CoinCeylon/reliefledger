import { ArrowLeft, Plus, ShieldCheck } from 'lucide-react';
import type { PlaceholderModuleConfig } from '../data/mockData';

interface ModulePlaceholderProps {
  moduleConfig: PlaceholderModuleConfig;
  onReturnToOverview: () => void;
  onOpenCreateCampaign?: () => void;
}

export function ModulePlaceholder({
  moduleConfig,
  onReturnToOverview,
  onOpenCreateCampaign,
}: ModulePlaceholderProps) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header block */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {moduleConfig.phaseLabel}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            {moduleConfig.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{moduleConfig.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {moduleConfig.id === 'campaigns' && onOpenCreateCampaign && (
            <button
              type="button"
              onClick={onOpenCreateCampaign}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden={true} />
              <span>Create Campaign</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden={true} />
            <span>Back to Overview</span>
          </button>
        </div>
      </div>

      {/* Scope summary card */}
      <section className="surface-card rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-bold text-slate-950">
            Module Scope (Upcoming Phase)
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {moduleConfig.summary}
          </p>
        </div>

        <div className="border-t border-slate-100 pt-5">
          <h4 className="text-sm font-semibold text-slate-900">
            Planned Capabilities
          </h4>
          <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
            {moduleConfig.plannedCapabilities.map((capability, index) => (
              <li key={capability} className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-emerald-700 pt-0.5 tabular-nums">
                  0{index + 1}.
                </span>
                <span>{capability}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl bg-[#F6F7F9] p-4 ring-1 ring-inset ring-slate-900/[0.05] flex items-start gap-3">
          <ShieldCheck
            className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5"
            aria-hidden={true}
          />
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Architecture &amp; Privacy Note
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              {moduleConfig.architectureNote}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
