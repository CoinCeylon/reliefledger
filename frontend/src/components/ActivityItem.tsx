import {
  FolderPlus,
  HandCoins,
  PackageCheck,
  Receipt,
} from 'lucide-react';
import type { ActivityRecord, ActivityType } from '../types/disasterFund';
import { formatLKR } from '../utils/formatters';

interface ActivityItemProps {
  activity: ActivityRecord;
  isLast?: boolean;
}

const ACTIVITY_META: Record<
  ActivityType,
  {
    icon: typeof HandCoins;
    iconBoxClass: string;
    valueClass: string;
  }
> = {
  donation: {
    icon: HandCoins,
    iconBoxClass: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-900/10',
    valueClass: 'text-emerald-800',
  },
  expense: {
    icon: Receipt,
    iconBoxClass: 'bg-slate-100 text-slate-700 ring-1 ring-slate-900/5',
    valueClass: 'text-slate-900',
  },
  distribution: {
    icon: PackageCheck,
    iconBoxClass: 'bg-teal-50 text-teal-800 ring-1 ring-teal-900/10',
    valueClass: 'text-slate-900',
  },
  campaign: {
    icon: FolderPlus,
    iconBoxClass: 'bg-[#0B3B2E]/10 text-[#0B3B2E] ring-1 ring-[#0B3B2E]/10',
    valueClass: 'text-slate-900',
  },
};

export function ActivityItem({ activity, isLast = false }: ActivityItemProps) {
  const meta = ACTIVITY_META[activity.type];
  const Icon = meta.icon;

  const valueText =
    typeof activity.amountLkr === 'number'
      ? formatLKR(activity.amountLkr)
      : activity.quantityLabel ?? null;

  return (
    <li className="relative flex items-start gap-3.5 pb-5 last:pb-0">
      {/* Hairline vertical timeline connector */}
      {!isLast && (
        <span
          aria-hidden="true"
          className="absolute left-[17px] top-9 bottom-0 w-px bg-slate-200/80"
        />
      )}

      <div
        className={`relative z-10 mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${meta.iconBoxClass}`}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" aria-hidden={true} />
      </div>

      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <p className="text-[13.5px] font-semibold text-slate-950">
            {activity.title}
          </p>
          {valueText && (
            <span
              className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${meta.valueClass}`}
            >
              {valueText}
            </span>
          )}
        </div>

        <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
          {activity.description}
        </p>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
          <span className="font-medium text-slate-600">{activity.campaignName}</span>
          <span aria-hidden="true">·</span>
          <time>{activity.timestamp}</time>
          <span aria-hidden="true">·</span>
          <span>{activity.recordLabel}</span>
        </div>
      </div>
    </li>
  );
}
