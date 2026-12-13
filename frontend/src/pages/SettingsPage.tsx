import { ArrowLeft, Database, Lock, ShieldCheck } from 'lucide-react';
import type { OrganisationProfile } from '../types/disasterFund';
import { WalletConnect } from '../components/cardano/WalletConnect';
import { MetadataTestTxPanel } from '../components/cardano/MetadataTestTxPanel';
import { MidnightWalletConnect } from '../components/midnight/MidnightWalletConnect';

interface SettingsPageProps {
  organisation: OrganisationProfile;
  isAuthenticated: boolean;
  isLiveDb: boolean;
  userEmail?: string;
  onReturnToOverview: () => void;
  onOpenAuthModal?: () => void;
}

export function SettingsPage({
  organisation,
  isAuthenticated,
  isLiveDb,
  userEmail,
  onReturnToOverview,
  onOpenAuthModal,
}: SettingsPageProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Governance &amp; Trust · Blockchain Integration &amp; Settings
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Organisation Settings
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage Eternl Preprod wallet connectivity and review DisasterFund security and transparency safeguards.
          </p>
        </div>

        <button
          type="button"
          onClick={onReturnToOverview}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap self-start"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden={true} />
          <span>Back to Overview</span>
        </button>
      </div>

      {/* Cardano & Midnight Wallets (Authenticated NGO staff only) */}
      {isAuthenticated ? (
        <div className="space-y-6">
          <WalletConnect />
          <MetadataTestTxPanel />
          <MidnightWalletConnect />
        </div>
      ) : (
        <section className="surface-card rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Lock className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                NGO Authentication Required for Cardano Wallet Connection
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                You are currently viewing the temporary Demo Sandbox. Sign in with your Supabase NGO account to access Eternl Preprod wallet connection controls. Public portal visitors and logged-out browsers never access wallet management.
              </p>
            </div>
          </div>

          {onOpenAuthModal && (
            <div>
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0B3B2E] px-4 text-xs font-semibold text-white hover:bg-[#082C22] transition-colors"
              >
                Sign In
              </button>
            </div>
          )}
        </section>
      )}

      {/* Workspace & Integration Status Summary */}
      <section className="surface-card rounded-xl p-6 space-y-4">
        <div className="border-b border-slate-100 pb-4">
          <h3 className="font-display text-base font-bold text-slate-950">
            Workspace &amp; Platform Status
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Active organisation configuration and roadmap phase boundaries
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-[#F8F9FA] p-4 border border-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Active Organisation
            </p>
            <p className="mt-1.5 text-sm font-bold text-[#0B1F3A]">{organisation.name}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {userEmail || 'Local Demo Sandbox'}
            </p>
          </div>

          <div className="rounded-xl bg-[#F8F9FA] p-4 border border-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Workspace Access
            </p>
            <p className="mt-1.5 text-sm font-bold text-[#0B3B2E] flex items-center gap-1.5">
              <Database className="h-4 w-4" aria-hidden={true} />
              <span>{isLiveDb ? 'Active Organization Session' : 'Demo Preview Mode'}</span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Row-level security isolates private NGO records
            </p>
          </div>

          <div className="rounded-xl bg-[#F8F9FA] p-4 border border-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Privacy Architecture
            </p>
            <p className="mt-1.5 text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
              <span>Zero-PII Public Ledger</span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Cardano financial report anchoring and Midnight eligibility proofs are active on testnet
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
