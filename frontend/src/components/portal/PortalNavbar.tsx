import { useState } from 'react';
import { ArrowRight, Menu, ShieldCheck, X } from 'lucide-react';
import { navigateTo } from '../../utils/router';

interface PortalNavbarProps {
  currentView: 'portal-home' | 'portal-campaigns' | 'portal-campaign-detail';
  isNgoAuthenticated: boolean;
}

export function PortalNavbar({
  currentView,
  isNgoAuthenticated,
}: PortalNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (path: string) => {
    setMobileOpen(false);
    navigateTo(path);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-18 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => handleNav('/portal')}
          className="flex min-h-[48px] items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-emerald-800 rounded-md"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A] text-emerald-300">
            <ShieldCheck className="h-5 w-5" aria-hidden={true} />
          </div>
          <div>
            <span className="block font-display text-base font-extrabold tracking-tight text-[#0B1F3A] leading-none">
              DisasterFund
            </span>
            <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
              Public Transparency Portal
            </span>
          </div>
        </button>

        {/* Desktop Nav Links */}
        <nav aria-label="Public portal navigation" className="hidden md:flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleNav('/portal/campaigns')}
            className={`min-h-[48px] px-4 text-sm font-semibold rounded-md transition-colors ${
              currentView === 'portal-campaigns' || currentView === 'portal-campaign-detail'
                ? 'text-[#0B3B2E] bg-emerald-50/70'
                : 'text-[#0B1F3A] hover:bg-slate-100'
            }`}
          >
            Campaigns
          </button>
          <button
            type="button"
            onClick={() => handleNav('/portal#how-it-works')}
            className="min-h-[48px] px-4 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-100 rounded-md transition-colors"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => handleNav('/portal#transparency')}
            className="min-h-[48px] px-4 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-100 rounded-md transition-colors"
          >
            Transparency
          </button>
        </nav>

        {/* Desktop Right CTA */}
        <div className="hidden md:flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleNav('/dashboard')}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-slate-50 transition-colors"
          >
            <span>{isNgoAuthenticated ? 'NGO Dashboard' : 'NGO Sign In'}</span>
            <ArrowRight className="h-4 w-4 text-slate-500" aria-hidden={true} />
          </button>
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle public navigation menu"
          className="md:hidden inline-flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 text-[#0B1F3A] hover:bg-slate-100"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => handleNav('/portal/campaigns')}
            className="flex min-h-[48px] w-full items-center rounded-lg px-3 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-100"
          >
            Campaigns
          </button>
          <button
            type="button"
            onClick={() => handleNav('/portal#how-it-works')}
            className="flex min-h-[48px] w-full items-center rounded-lg px-3 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-100"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => handleNav('/portal#transparency')}
            className="flex min-h-[48px] w-full items-center rounded-lg px-3 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-100"
          >
            Transparency
          </button>
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => handleNav('/dashboard')}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-sm font-semibold text-white"
            >
              <span>{isNgoAuthenticated ? 'Open NGO Dashboard' : 'NGO Sign In'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
