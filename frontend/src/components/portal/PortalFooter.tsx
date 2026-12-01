import { ShieldCheck } from 'lucide-react';
import { navigateTo } from '../../utils/router';

export function PortalFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1F3A] text-emerald-300">
                <ShieldCheck className="h-4 w-4" aria-hidden={true} />
              </div>
              <span className="font-display text-base font-extrabold text-[#0B1F3A]">
                DisasterFund
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Transparent disaster-relief accounting and beneficiary-first privacy architecture built for Sri Lanka humanitarian operations. All public metrics display explicitly published NGO records only.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-[#0B1F3A]">
            <button
              type="button"
              onClick={() => navigateTo('/portal#how-it-works')}
              className="min-h-[48px] px-1 hover:text-[#0B3B2E] hover:underline"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/portal#transparency')}
              className="min-h-[48px] px-1 hover:text-[#0B3B2E] hover:underline"
            >
              Transparency
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/portal#privacy')}
              className="min-h-[48px] px-1 hover:text-[#0B3B2E] hover:underline"
            >
              Privacy
            </button>
            <a
              href="mailto:transparency@disasterfund.org"
              className="inline-flex min-h-[48px] items-center px-1 hover:text-[#0B3B2E] hover:underline"
            >
              Contact
            </a>
            <button
              type="button"
              onClick={() => navigateTo('/dashboard')}
              className="min-h-[48px] px-1 font-semibold text-[#0B3B2E] hover:underline"
            >
              NGO Login
            </button>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            UniHack 2026 Prototype · Simulated LKR donations only — no real funds or payment cards processed.
          </p>
          <p>
            Beneficiary personal identities are strictly excluded from public views.
          </p>
        </div>
      </div>
    </footer>
  );
}
