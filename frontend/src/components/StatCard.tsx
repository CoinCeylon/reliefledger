import type { ComponentType } from 'react';

interface StatCardProps {
  label: string;
  value: string;
  description: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** Highlights the primary financial anchor (Available Balance) in deep forest emerald. */
  featured?: boolean;
  /** Optional micro progress indicator (0-100) for immediate visual scannability. */
  progressPercent?: number;
  testId?: string;
}

export function StatCard({
  label,
  value,
  description,
  icon: Icon,
  featured = false,
  progressPercent,
  testId,
}: StatCardProps) {
  if (featured) {
    return (
      <div
        data-testid={testId}
        className="flex flex-col justify-between rounded-xl bg-[#0B3B2E] p-5 text-white shadow-[0_4px_16px_rgba(11,59,46,0.18)] ring-1 ring-inset ring-white/10"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-[13px] font-medium text-emerald-100/90">{label}</p>
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-200"
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" aria-hidden={true} />
          </div>
        </div>

        <div className="mt-4">
          <p className="font-display text-[25px] font-bold tracking-tight tabular-nums whitespace-nowrap text-white">
            {value}
          </p>
          <p className="mt-2 text-xs text-emerald-100/75 leading-relaxed">
            {description}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className="surface-card flex flex-col justify-between rounded-xl p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-slate-500">{label}</p>
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100/90 text-slate-600"
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" aria-hidden={true} />
        </div>
      </div>

      <div className="mt-4">
        <p className="font-display text-[25px] font-bold tracking-tight tabular-nums whitespace-nowrap text-slate-950">
          {value}
        </p>

        {typeof progressPercent === 'number' && (
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-700/85 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        )}

        <p className="mt-2 text-xs text-slate-500 leading-relaxed">
          {description}
        </p>
      </div>
    </div>
  );
}
