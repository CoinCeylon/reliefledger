import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { Campaign, DistributionRecord } from '../types/disasterFund';
import {
  fetchBeneficiaryCommitments,
  MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  registerAnonymousBeneficiary,
  type BeneficiaryCommitment,
  type RegisteredBeneficiary,
} from '../services/midnight/midnightClaimCodeService';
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

  // Anonymous commitment & one-time claim code state (Contract 1bbdd860...)
  const [regCampaignId, setRegCampaignId] = useState<string>(campaigns[0]?.id || '');
  const [regNote, setRegNote] = useState('');
  const [registeringCode, setRegisteringCode] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<RegisteredBeneficiary | null>(null);
  const [claimQrDataUrl, setClaimQrDataUrl] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [commitments, setCommitments] = useState<BeneficiaryCommitment[]>([]);
  const [commitmentsError, setCommitmentsError] = useState<string | null>(null);

  useEffect(() => {
    if (!regCampaignId && campaigns[0]) {
      setRegCampaignId(campaigns[0].id);
    }
  }, [campaigns, regCampaignId]);

  const loadCommitments = useCallback(async () => {
    const res = await fetchBeneficiaryCommitments(selectedCampaignId);
    setCommitments(res.data);
    setCommitmentsError(res.error);
  }, [selectedCampaignId]);

  useEffect(() => {
    void loadCommitments();
  }, [loadCommitments]);

  const handleRegisterAnonymousBeneficiary = async () => {
    if (!regCampaignId) {
      setRegError('Select a campaign first.');
      return;
    }
    setRegisteringCode(true);
    setRegError(null);
    const res = await registerAnonymousBeneficiary(regCampaignId, regNote);
    setRegisteringCode(false);
    if (res.error || !res.data) {
      setRegError(res.error || 'Could not register beneficiary commitment.');
      return;
    }
    setIssuedCode(res.data);
    setCodeCopied(false);
    setRegNote('');
    try {
      const qrUrl = await QRCode.toDataURL(res.data.claimCode, {
        width: 160,
        margin: 1,
        color: { dark: '#0B1F3A', light: '#FFFFFF' },
      });
      setClaimQrDataUrl(qrUrl);
    } catch {
      setClaimQrDataUrl(null);
    }
    void loadCommitments();
  };

  const handleCopyClaimCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode.claimCode);
      setCodeCopied(true);
    } catch {
      setCodeCopied(false);
    }
  };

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

      {/* Anonymous Beneficiary Registration & One-Time Claim Code Issuance (Contract 1bbdd860...) */}
      <section
        aria-label="Issue anonymous beneficiary claim code"
        className="surface-card rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950 flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
              <span>Register Beneficiary &amp; Issue One-Time Claim Code</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generates a private 64-character claim code for a beneficiary to redeem on the public campaign page without logging in. Only an anonymous commitment hash is stored.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
            Commitment Contract: {(MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS || MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS).slice(0, 10)}...
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-700">
            Target Campaign
            <select
              value={regCampaignId}
              onChange={(e) => setRegCampaignId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B3B2E] focus:outline-none"
            >
              {campaigns.length === 0 && <option value="">No campaigns available</option>}
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Non-PII Reference Note (optional)
            <input
              type="text"
              value={regNote}
              maxLength={80}
              onChange={(e) => setRegNote(e.target.value)}
              placeholder="e.g. Household #12 — do not enter real names or IDs"
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3B2E] focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleRegisterAnonymousBeneficiary()}
            disabled={registeringCode || Boolean(issuedCode) || campaigns.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden={true} />
            <span>
              {registeringCode ? 'Registering Commitment...' : 'Register & Issue One-Time Code'}
            </span>
          </button>
          <span className="text-[11px] text-slate-500">
            Registered credentials are distinct from redeemed claims, unique humans, and physical aid deliveries.
          </span>
        </div>

        {regError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {regError}
          </p>
        )}

        {issuedCode && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-950"
          >
            <p className="font-semibold flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
              <span>
                One-Time Claim Code — Copy and hand this to the beneficiary privately now. It is never stored and cannot be recovered once hidden.
              </span>
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {claimQrDataUrl && (
                <div className="shrink-0 rounded-lg border border-amber-200 bg-white p-2 self-start">
                  <img
                    src={claimQrDataUrl}
                    alt="Private one-time claim code QR for in-person beneficiary handoff"
                    className="h-36 w-36"
                  />
                  <span className="mt-1 block text-center text-[10px] font-medium text-slate-500">
                    Scan privately (code only)
                  </span>
                </div>
              )}
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all rounded-lg bg-white px-3 py-2 font-mono text-xs text-slate-900 ring-1 ring-amber-200">
                    {issuedCode.claimCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyClaimCode()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    {codeCopied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden={true} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden={true} />
                    )}
                    <span>{codeCopied ? 'Copied' : 'Copy Code'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIssuedCode(null);
                    setClaimQrDataUrl(null);
                  }}
                  className="text-xs font-semibold text-amber-900 underline"
                >
                  I have handed off the code — hide it now
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-700">
              Anonymous Registered Commitments ({commitments.length})
            </h4>
            <button
              type="button"
              onClick={() => void loadCommitments()}
              className="text-[11px] font-medium text-[#0B3B2E] hover:underline"
            >
              Refresh
            </button>
          </div>
          {commitmentsError && (
            <p className="text-xs text-red-600">Could not load commitments: {commitmentsError}</p>
          )}
          {!commitmentsError && commitments.length === 0 && (
            <p className="text-xs text-slate-500">
              No anonymous commitments recorded for the current filter yet.
            </p>
          )}
          {commitments.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {commitments.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <code className="font-mono text-[11px] text-slate-700" title={row.commitment}>
                      {row.commitment.slice(0, 18)}...{row.commitment.slice(-8)}
                    </code>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {campaigns.find((c) => c.id === row.campaignId)?.name || 'Campaign'} ·{' '}
                      {new Date(row.createdAt).toLocaleString()}
                      {row.label ? ` · ${row.label}` : ''}
                      {' · '}
                      <span className="font-mono uppercase">{row.contractVersion || 'v1'}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.claimStatus && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                          row.claimStatus === 'fulfilled'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : row.claimStatus === 'claimed'
                              ? 'bg-blue-50 text-blue-800 border-blue-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {row.claimStatus}
                      </span>
                    )}
                    {row.claimStatus === 'claimed' && (
                      <button
                        type="button"
                        onClick={() => onOpenRecordDistribution(row.campaignId || undefined)}
                        className="rounded border border-[#0B3B2E] px-2 py-0.5 text-[10px] font-semibold text-[#0B3B2E] hover:bg-emerald-50"
                      >
                        Record Aid Handoff
                      </button>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        row.status === 'registered'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : row.status === 'failed'
                            ? 'bg-red-50 text-red-800 border border-red-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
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
