import type { ComponentType } from 'react';
import {
  FileBarChart2,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  PackageCheck,
  Receipt,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NavSectionId, OrganisationProfile } from '../types/disasterFund';

interface NavItem {
  id: NavSectionId;
  label: string;
  group: 'Operations' | 'Governance';
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  isMvpActive?: boolean;
}

export const SIDEBAR_NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', group: 'Operations', icon: LayoutDashboard, isMvpActive: true },
  { id: 'campaigns', label: 'Campaigns', group: 'Operations', icon: HeartHandshake, isMvpActive: true },
  { id: 'donations', label: 'Donations', group: 'Operations', icon: HandCoins, isMvpActive: true },
  { id: 'expenses', label: 'Expenses', group: 'Operations', icon: Receipt, isMvpActive: true },
  { id: 'distributions', label: 'Distributions', group: 'Operations', icon: PackageCheck, isMvpActive: true },
  { id: 'beneficiaries', label: 'Beneficiaries', group: 'Governance', icon: ShieldCheck, isMvpActive: true },
  { id: 'reports', label: 'Reports', group: 'Governance', icon: FileBarChart2, isMvpActive: true },
  { id: 'settings', label: 'Settings', group: 'Governance', icon: Settings, isMvpActive: true },
];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  organisation: OrganisationProfile;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function BrandMark() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 34 34"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="34" height="34" rx="9" fill="#0B3B2E" />
      <path
        d="M17 7.5L24.5 10.6V16.4C24.5 21.1 21.3 25.1 17 26.5C12.7 25.1 9.5 21.1 9.5 16.4V10.6L17 7.5Z"
        stroke="#A7F3D0"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path
        d="M13.75 16.8L16 19.05L20.5 14.3"
        stroke="#FFFFFF"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Sidebar({
  activeSection,
  onSelectSection,
  organisation,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleNavClick = (sectionId: NavSectionId) => {
    onSelectSection(sectionId);
    onCloseMobile();
  };

  const operationsItems = SIDEBAR_NAV_ITEMS.filter((i) => i.group === 'Operations');
  const governanceItems = SIDEBAR_NAV_ITEMS.filter((i) => i.group === 'Governance');

  const renderGroup = (title: string, items: NavItem[]) => (
    <div>
      <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">
        {title}
      </p>
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;

          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full min-h-[40px] items-center justify-between rounded-lg px-3 py-2 text-left text-[13.5px] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700 ${
                  isActive
                    ? 'bg-white text-slate-950 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.06]'
                    : 'text-slate-600 font-medium hover:bg-slate-200/55 hover:text-slate-950'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                      isActive
                        ? 'text-emerald-700'
                        : 'text-slate-400 group-hover:text-slate-700'
                    }`}
                    aria-hidden={true}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {!item.isMvpActive && (
                  <span className="text-[10.5px] font-normal text-slate-400 shrink-0 ml-2">
                    Governance
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F1F3F6] border-r border-slate-200/80">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark />
          <div className="min-w-0">
            <div className="font-display text-[15.5px] font-extrabold tracking-tight text-slate-950 leading-none">
              DisasterFund
            </div>
            <p className="text-[10.5px] text-slate-500 leading-tight mt-1 whitespace-nowrap">
              Transparent Relief. Protected People.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden -mr-1 rounded-lg p-2 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          <X className="h-5 w-5" aria-hidden={true} />
        </button>
      </div>

      {/* Primary navigation */}
      <nav
        aria-label="Organisation navigation"
        className="flex-1 overflow-y-auto px-3 py-2 space-y-5"
      >
        {renderGroup('Relief Operations', operationsItems)}
        {renderGroup('Governance & Trust', governanceItems)}
      </nav>

      {/* Organisation profile footer */}
      <div className="p-3">
        <div className="flex items-center gap-3 rounded-xl bg-white/85 px-3 py-2.5 ring-1 ring-slate-900/[0.06]">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B3B2E] text-xs font-semibold text-emerald-50"
            aria-hidden="true"
          >
            {organisation.administratorInitials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-slate-900 leading-tight">
              {organisation.name}
            </p>
            <p className="truncate text-[11.5px] text-slate-500 mt-0.5">
              {organisation.administratorName}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[260px]">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 z-10 w-[272px] max-w-[85vw] shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
