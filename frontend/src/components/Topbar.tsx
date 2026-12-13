import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Database,
  Globe,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { navigateTo } from '../utils/router';
import type {
  NavSectionId,
  NotificationItem,
  OrganisationProfile,
} from '../types/disasterFund';
import type { UserSession } from '../services/authService';

interface TopbarProps {
  pageTitle: string;
  breadcrumbLabel: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenMobileMenu: () => void;
  organisation: OrganisationProfile;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onNavigate: (section: NavSectionId) => void;
  currentUser?: UserSession | null;
  onOpenAuthModal?: () => void;
  onSignOut?: () => void;
  isLiveDb?: boolean;
}

export function Topbar({
  pageTitle,
  breadcrumbLabel,
  searchQuery,
  onSearchChange,
  onOpenMobileMenu,
  organisation,
  notifications,
  onMarkAllRead,
  onNavigate,
  currentUser,
  onOpenAuthModal,
  onSignOut,
  isLiveDb = false,
}: TopbarProps) {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const unreadCount = notifications.filter((item) => item.unread).length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
      if (
        event.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/75 bg-white/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
      {/* Left: Mobile drawer trigger + contextual breadcrumb & page title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden -ml-1 inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          <Menu className="h-5 w-5" aria-hidden={true} />
        </button>

        <div className="min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 text-[11.5px] text-slate-400 leading-none">
            <span className="truncate">{organisation.name}</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-600 font-medium">{breadcrumbLabel}</span>
          </div>
          <h1 className="font-display text-[17px] font-bold text-slate-950 tracking-tight truncate sm:mt-0.5">
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Right: Command-style search + notifications + user profile menu */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <div className="relative hidden md:block w-64 lg:w-80">
          <label htmlFor="topbar-campaign-search" className="sr-only">
            Search campaigns
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden={true}
          />
          <input
            ref={searchInputRef}
            id="topbar-campaign-search"
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search campaigns or provinces..."
            className="w-full rounded-lg border border-slate-200/90 bg-[#F6F7F9] py-1.5 pl-9 pr-9 text-[13px] text-slate-900 placeholder:text-slate-400 transition-all focus:border-emerald-700/60 focus:bg-white focus:ring-2 focus:ring-emerald-700/10 focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear campaign search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
            >
              /
            </kbd>
          )}
        </div>

        {/* Notifications popover */}
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label={
              unreadCount > 0
                ? `Notifications (${unreadCount} unread)`
                : 'Notifications'
            }
            aria-expanded={notificationsOpen}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <Bell className="h-[17px] w-[17px]" aria-hidden={true} />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded bg-[#0B3B2E] px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div
              role="region"
              aria-label="Recent notifications"
              className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200/90 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.12)]"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <span className="font-display text-sm font-semibold text-slate-950">
                  Notifications
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 hover:underline"
                  >
                    Mark all read
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">All read</span>
                )}
              </div>

              {notifications.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500">
                  No new notifications.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {notifications.map((item) => (
                    <li
                      key={item.id}
                      className={`px-4 py-3 transition-colors ${
                        item.unread ? 'bg-emerald-50/40' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[13px] font-semibold text-slate-900">
                          {item.title}
                        </p>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                        {item.detail}
                      </p>
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {item.category}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Public Transparency Portal shortcut */}
        <button
          type="button"
          onClick={() => navigateTo('/portal')}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:border-slate-300 hover:bg-slate-50 transition-colors"
        >
          <Globe className="h-3.5 w-3.5 text-[#0B3B2E]" aria-hidden={true} />
          <span>Public Portal</span>
        </button>

        {/* Workspace status indicator */}
        <div
          title={isLiveDb ? 'Authenticated organization workspace' : 'Demonstration mode active'}
          className="hidden xl:flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-900/[0.05]"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isLiveDb ? 'bg-emerald-600 ring-2 ring-emerald-300' : 'bg-slate-400'
            }`}
          />
          <Database className="h-3 w-3 text-slate-500" aria-hidden={true} />
          <span>{isLiveDb ? 'Connected' : 'Demo Workspace'}</span>
        </div>

        {/* User profile dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotificationsOpen(false);
            }}
            aria-expanded={profileOpen}
            aria-label="Administrator account menu"
            className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white px-2 py-1.5 text-left hover:border-slate-300 hover:bg-slate-50/70 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-[11px] font-semibold text-white"
              aria-hidden="true"
            >
              {(currentUser?.fullName || organisation.administratorName)
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() || '')
                .join('') || 'DA'}
            </span>
            <span className="hidden sm:block leading-tight pr-0.5">
              <span className="block text-xs font-semibold text-slate-900 whitespace-nowrap">
                {currentUser ? (currentUser.fullName || organisation.administratorName) : 'Demo Mode'}
              </span>
              <span className="block text-[10.5px] text-slate-500 whitespace-nowrap">
                {currentUser ? organisation.administratorRole : 'Click to Sign In'}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden={true} />
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="Account actions"
              className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200/90 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.12)]"
            >
              <div className="border-b border-slate-100 px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">
                  {currentUser?.fullName || organisation.administratorName}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {organisation.name}
                </p>
                <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1.5">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isLiveDb ? 'bg-emerald-600' : 'bg-slate-400'}`}
                  />
                  {currentUser ? currentUser.email : 'Demo Session · Sample Data'}
                </p>
              </div>
              <div className="p-1.5 space-y-0.5">
                {currentUser ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSignOut?.();
                      setProfileOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" aria-hidden={true} />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onOpenAuthModal?.();
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-emerald-800 hover:bg-emerald-50"
                    >
                      <LogIn className="h-4 w-4" aria-hidden={true} />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSignOut?.();
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <LogOut className="h-4 w-4 text-slate-400" aria-hidden={true} />
                      <span>Exit Demo Sandbox</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNavigate('beneficiaries');
                    setProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950"
                >
                  <ShieldCheck className="h-4 w-4 text-slate-400" aria-hidden={true} />
                  <span>Privacy &amp; Beneficiary Policy</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNavigate('settings');
                    setProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950"
                >
                  <Settings className="h-4 w-4 text-slate-400" aria-hidden={true} />
                  <span>Organisation Settings</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
