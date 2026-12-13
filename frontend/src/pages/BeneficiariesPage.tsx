import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { Campaign, DistributionRecord } from '../types/disasterFund';
import {
  verifyMidnightProofOnPreview,
  type MidnightPublicVerificationResult,
} from '../services/midnight/midnightPublicVerification';
import {
  computeBeneficiariesSummary,
  filterEligibilityClaimDistributions,
  type ClaimFilterStatus,
} from '../services/midnight/beneficiariesAnalytics';
import {
  getPendingClaimReconciliations,
  type PendingMidnightClaimReconciliation,
} from '../services/midnight/midnightReconciliationService';

interface BeneficiariesPageProps {
  campaigns: Campaign[];
  distributions: DistributionRecord[];
  onOpenRecordDistribution: (campaignId?: string) => void;
  onNavigateToCampaigns: () => void;
  onNavigateToSettings: () => void;
  onReturnToOverview: () => void;
}

export function BeneficiariesPage({
  campaigns,
  distributions,
  onOpenRecordDistribution,
  onNavigateToCampaigns,
  onNavigateToSettings,
  onReturnToOverview,
}: BeneficiariesPageProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ClaimFilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [verifications, setVerifications] = useState<
    Record<string, MidnightPublicVerificationResult>
  >({});
  const [verifying, setVerifying] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [pendingClaims, setPendingClaims] = useState<PendingMidnightClaimReconciliation[]>([]);

  const claimDistributions = useMemo(
    () => distributions.filter((d) => Boolean(d.midnightProofRef?.trim())),
    [distributions],
  );

  const runVerificationPass = useCallback(async () => {
    setPendingClaims(getPendingClaimReconciliations());
    if (claimDistributions.length === 0) {
      setVerifications({});
      setVerifying(false);
      return;
    }

    setVerifying(true);
    setVerificationError(null);
    try {
      const refCounts = new Map<string, number>();
      for (const dist of claimDistributions) {
        const key = (dist.midnightProofRef || '').trim();
        refCounts.set(key, (refCounts.get(key) || 0) + 1);
      }

      const entries = await Promise.all(
        claimDistributions.map(async (dist) => {
          const key = (dist.midnightProofRef || '').trim();
          const res = await verifyMidnightProofOnPreview(dist.midnightProofRef, {
            isReusedReference: (refCounts.get(key) || 0) > 1,
          });
          return [dist.id, res] as const;
        }),
      );
      setVerifications(Object.fromEntries(entries));
    } catch (err) {
      setVerificationError(
        err instanceof Error
          ? err.message
          : 'Unable to verify Midnight Preview claims right now.',
      );
    } finally {
      setVerifying(false);
    }
  }, [claimDistributions]);

  useEffect(() => {
    void runVerificationPass();
  }, [runVerificationPass]);

  const summary = useMemo(
    () => computeBeneficiariesSummary(campaigns, distributions, verifications),
    [campaigns, distributions, verifications],
  );

  const filteredClaims = useMemo(
    () =>
      filterEligibilityClaimDistributions(distributions, verifications, {
        campaignId: selectedCampaignId,
        statusFilter,
        searchQuery,
      }),
    [distributions, verifications, selectedCampaignId, statusFilter, searchQuery],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Governance · Midnight Zero-Knowledge Eligibility
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Beneficiaries &amp; Privacy Verification
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Verify aid eligibility rules and prevent duplicate claims without storing beneficiary names, IDs, or addresses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            onClick={() => void runVerificationPass()}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`} aria-hidden={true} />
            <span>{verifying ? 'Verifying...' : 'Recheck Indexer'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenRecordDistribution(selectedCampaignId !== 'all' ? selectedCampaignId : undefined)
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden={true} />
            <span>Record Eligibility-Verified Distribution</span>
          </button>
        </div>
      </div>

      {/* Pending DB Reconciliation Alert */}
      {pendingClaims.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
            <div>
              <p className="font-semibold">
                {pendingClaims.length} confirmed Midnight Preview claim(s) awaiting database sync
              </p>
              <p className="text-amber-900 mt-0.5">
                Open Record Distribution to retry saving your confirmed transaction reference to Supabase without re-submitting on-chain.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenRecordDistribution(pendingClaims[0]?.campaignId)}
            className="shrink-0 rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#082C22]"
          >
            Open Recovery
          </button>
        </div>
      )}

      {/* Privacy & Architecture Explainer */}
      <section
        aria-label="Beneficiary privacy architecture"
        className="surface-card rounded-xl p-5 border-l-4 border-l-[#0B1F3A] space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
            <span>Why Midnight: Privacy for Vulnerable People</span>
          </h3>
          <button
            type="button"
            onClick={onNavigateToSettings}
            className="text-xs font-semibold text-[#0B3B2E] hover:underline"
          >
            Manage Lace Wallet &amp; Prover -&gt;
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">
          DisasterFund never stores beneficiary names, national ID numbers, phone numbers, or addresses in Supabase or on-chain. When NGOs verify synthetic beneficiary eligibility locally (`localhost:6300`), Midnight generates a zero-knowledge proof and a campaign-bound nullifier so the same beneficiary cannot claim twice for the same campaign.
        </p>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Scope &amp; honest limitations: Eligibility proofs verify rule compliance for synthetic/NGO-supplied inputs rather than government-issued identity authenticity. Note also that the Midnight Preview GraphQL indexer confirms `claimAidPackage` execution on DisasterFund&apos;s contract, while per-campaign `policyId` arguments are enforced inside the ZK circuit.
        </p>
      </section>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Eligibility Claims</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {summary.totalEligibilityClaims}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Claim records (not unique human headcount)
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Confirmed Midnight Claims</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B3B2E] tabular-nums">
            {verifying ? '...' : summary.confirmedPreviewClaims}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Independently confirmed by Midnight Preview indexer
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Local-Only / Pending Claims</p>
          <p className="mt-2 font-display text-2xl font-bold text-amber-800 tabular-nums">
            {summary.localOnlyClaims + summary.pendingOrUnverifiedClaims}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary.localOnlyClaims} local proof · {summary.pendingOrUnverifiedClaims} pending/unverified
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Campaigns With Policy</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1F3A] tabular-nums">
            {summary.campaignsWithPolicy} / {summary.totalCampaigns}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Registered `midnight_policy_id` for nullifier scoping
          </p>
        </div>
      </div>

      {/* Campaign Eligibility Policies */}
      <section aria-label="Campaign eligibility policies" className="surface-card rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Campaign Eligibility Policies
            </h3>
            <p className="text-xs text-slate-500">
              Each campaign locks a deterministic policy ID to scope duplicate-claim nullifiers.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToCampaigns}
            className="text-xs font-semibold text-[#0B1F3A] hover:underline"
          >
            Register Policies in Campaigns -&gt;
          </button>
        </div>

        {campaigns.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {campaigns.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-3 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">{c.location}</p>
                  <code className="mt-1 block font-mono text-[11px] text-slate-600 break-all">
                    {c.midnightPolicyId || 'No policy registered'}
                  </code>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    c.midnightPolicyId
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {c.midnightPolicyId ? 'Registered' : 'Unregistered'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">No relief campaigns created yet.</p>
        )}
      </section>

      {/* Privacy-Preserving Claim History */}
      <section aria-label="Privacy-preserving claim history" className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Privacy-Preserving Claim History
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Filter by campaign, verification status, or non-sensitive batch/proof reference
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" aria-hidden={true} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ref, batch, tx..."
                aria-label="Search non-sensitive claim references"
                className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none"
              />
            </div>

            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              aria-label="Filter by campaign"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0B3B2E] focus:outline-none"
            >
              <option value="all">All Campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ClaimFilterStatus)}
              aria-label="Filter by verification status"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0B3B2E] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="confirmed">Indexer Confirmed</option>
              <option value="local-only">Local Proof Only</option>
              <option value="pending-or-invalid">Pending / Unverified</option>
            </select>
          </div>
        </div>

        {verificationError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {verificationError}
          </div>
        )}

        {filteredClaims.length > 0 ? (
          <div className="space-y-3">
            {filteredClaims.map((dist) => {
              const verified = verifications[dist.id];
              const state = verified?.state || (verifying ? 'verifying' : 'pending');
              const badgeClasses =
                state === 'confirmed'
                  ? 'bg-emerald-50 text-emerald-900 ring-emerald-600/20'
                  : state === 'invalid'
                    ? 'bg-red-50 text-red-900 ring-red-600/25'
                    : 'bg-amber-50 text-amber-900 ring-amber-600/25';

              const StatusIcon =
                state === 'confirmed'
                  ? CheckCircle2
                  : state === 'invalid'
                    ? ShieldAlert
                    : ShieldCheck;

              const statusLabel =
                state === 'confirmed'
                  ? `Indexer Confirmed (Block #${verified?.blockHeight ?? '—'})`
                  : state === 'local-only'
                    ? 'Local Privacy Proof (Not On-Chain)'
                    : state === 'invalid'
                      ? 'Invalid / Unverified Reference'
                      : state === 'unavailable'
                        ? 'Indexer Unavailable'
                        : state === 'verifying'
                          ? 'Checking Midnight Indexer...'
                          : 'Pending Preview Confirmation';

              return (
                <div
                  key={dist.id}
                  className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-4 space-y-2"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#0B1F3A]">
                          {dist.campaignName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClasses}`}
                        >
                          <StatusIcon className="h-3 w-3" aria-hidden={true} />
                          <span>{statusLabel}</span>
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">{dist.description}</p>
                      <p className="text-xs text-slate-500">
                        Date: {dist.distributionDate}
                        {dist.evidenceReference ? ` · Batch: ${dist.evidenceReference}` : ''}
                      </p>
                      {verified && (
                        <p className="text-xs text-slate-600">{verified.summary}</p>
                      )}
                    </div>

                    <span className="shrink-0 self-start rounded-md bg-white px-3 py-1 font-mono text-xs font-bold text-[#0B3B2E] border border-slate-200 tabular-nums">
                      {dist.quantity.toLocaleString()} units
                    </span>
                  </div>

                  <details className="text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-700 hover:text-[#0B1F3A]">
                      Blockchain Verification Details
                    </summary>
                    <div className="mt-1.5 space-y-1 rounded-lg border border-slate-200 bg-white p-2.5 font-mono break-all">
                      <div>Stored Proof Ref: {dist.midnightProofRef}</div>
                      {verified?.txIdentifier && <div>Submitted Tx ID: {verified.txIdentifier}</div>}
                      {verified?.txHash && <div>Indexer Tx Hash: {verified.txHash}</div>}
                      {verified?.entryPoint && <div>Entry Point: {verified.entryPoint}</div>}
                      {verified?.contractAddress && <div>Contract: {verified.contractAddress}</div>}
                      {verified?.limitationNote && (
                        <div className="font-sans text-[11px] text-slate-500 pt-1">
                          {verified.limitationNote}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl bg-[#F6F7F9] p-8 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-slate-300" aria-hidden={true} />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">
              {claimDistributions.length === 0
                ? 'No Midnight eligibility claims recorded yet'
                : 'No claims match your current filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Record an aid distribution with &quot;Attach Midnight Privacy Eligibility Proof&quot; enabled to verify synthetic beneficiary eligibility without exposing PII.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenRecordDistribution(selectedCampaignId !== 'all' ? selectedCampaignId : undefined)
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082C22]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Record Eligibility-Verified Distribution</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
