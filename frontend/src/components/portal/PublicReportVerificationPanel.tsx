import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileSearch,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { PublicCampaign as CampaignSummaryType } from '../../types/disasterFund';
import type {
  PublicReportVerificationResult as VerificationResultType,
  ReportAnchorRecord as AnchorRecordType,
} from '../../types/cardano';
import { getCardanoScanPreprodTxUrl } from '../../services/cardano/txValidation';
import {
  canonicalizeJson,
  REPORT_ANCHOR_SCOPE_CAVEAT,
  sha256HexFromUtf8,
} from '../../services/cardano/reportSnapshot';
import { verifyPublicReportAnchor } from '../../services/cardano/reportAnchorService';
import {
  compareLiveCampaignToAnchoredSnapshot,
  deriveVerificationTimelineSteps,
  getDonorStatusPresentation,
  type TimelineStepState,
} from '../../services/cardano/publicVerificationUx';
import { formatDisplayDate, formatLKR } from '../../utils/formatters';

interface PublicReportVerificationPanelProps {
  campaign: CampaignSummaryType;
  reportAnchors: AnchorRecordType[];
  liveApprovedRecordCount?: number | null;
  verifyAnchorFn?: (anchor: AnchorRecordType) => Promise<VerificationResultType>;
}

function getStatusStyles(kind: ReturnType<typeof getDonorStatusPresentation>['kind']) {
  switch (kind) {
    case 'verified':
      return {
        container: 'border-emerald-200 bg-emerald-50/90 text-emerald-950',
        icon: CheckCircle2,
        iconColor: 'text-emerald-700',
      };
    case 'content_changed':
    case 'metadata_mismatch':
      return {
        container: 'border-red-200 bg-red-50/90 text-red-950',
        icon: XCircle,
        iconColor: 'text-red-700',
      };
    case 'provider_unavailable':
      return {
        container: 'border-slate-300 bg-slate-100/90 text-slate-900',
        icon: AlertTriangle,
        iconColor: 'text-slate-700',
      };
    default:
      return {
        container: 'border-amber-200 bg-amber-50/90 text-amber-950',
        icon: Clock,
        iconColor: 'text-amber-700',
      };
  }
}

function getTimelineStepVisual(state: TimelineStepState) {
  switch (state) {
    case 'completed':
      return {
        circle: 'bg-emerald-600 text-white border-emerald-600',
        badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        badgeLabel: 'Completed',
        Icon: CheckCircle2,
      };
    case 'warning':
      return {
        circle: 'bg-red-600 text-white border-red-600',
        badge: 'bg-red-50 text-red-800 border-red-200',
        badgeLabel: 'Needs attention',
        Icon: XCircle,
      };
    case 'unavailable':
      return {
        circle: 'bg-slate-500 text-white border-slate-500',
        badge: 'bg-slate-100 text-slate-700 border-slate-300',
        badgeLabel: 'Unavailable',
        Icon: AlertTriangle,
      };
    default:
      return {
        circle: 'bg-amber-500 text-white border-amber-500',
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
        badgeLabel: 'Pending',
        Icon: Clock,
      };
  }
}

export function PublicReportVerificationPanel({
  campaign,
  reportAnchors,
  liveApprovedRecordCount = null,
  verifyAnchorFn = verifyPublicReportAnchor,
}: PublicReportVerificationPanelProps) {
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [resultsById, setResultsById] = useState<Record<string, VerificationResultType>>({});
  const [errorsById, setErrorsById] = useState<Record<string, string>>({});
  const [expandedTechId, setExpandedTechId] = useState<string | null>(null);
  const [expandedJsonId, setExpandedJsonId] = useState<string | null>(null);
  const [demoAnchorId, setDemoAnchorId] = useState<string | null>(null);
  const [demoExpensesValue, setDemoExpensesValue] = useState<string>('');
  const [demoRecomputedHash, setDemoRecomputedHash] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const inFlightIdsRef = useRef<Set<string>>(new Set());

  const recomputeLocalDemoHash = async (anchor: AnchorRecordType, nextExpenses: number) => {
    const cloned = structuredClone(anchor.snapshotJson);
    cloned.financials.totalExpenses = nextExpenses;
    cloned.financials.remainingBalance = Number(
      (cloned.financials.fundsReceived - nextExpenses).toFixed(2),
    );
    const hash = await sha256HexFromUtf8(canonicalizeJson(cloned));
    setDemoRecomputedHash(hash);
  };

  const handleVerify = async (anchor: AnchorRecordType) => {
    if (!anchor.cardanoTxHash || inFlightIdsRef.current.has(anchor.id)) {
      return;
    }

    inFlightIdsRef.current.add(anchor.id);
    setVerifyingId(anchor.id);
    setLiveAnnouncement(`Checking public verification for Report Version ${anchor.reportVersion}...`);
    setErrorsById((prev) => {
      const next = { ...prev };
      delete next[anchor.id];
      return next;
    });

    try {
      const result = await verifyAnchorFn(anchor);
      setResultsById((prev) => ({ ...prev, [anchor.id]: result }));
      const nextStatus = getDonorStatusPresentation(anchor, result, null);
      setLiveAnnouncement(`Report Version ${anchor.reportVersion}: ${nextStatus.title}.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Verification service is temporarily unavailable. Please try again.';
      setErrorsById((prev) => ({
        ...prev,
        [anchor.id]: msg,
      }));
      setLiveAnnouncement(
        `Report Version ${anchor.reportVersion}: Verification temporarily unavailable.`,
      );
    } finally {
      inFlightIdsRef.current.delete(anchor.id);
      setVerifyingId((curr) => (curr === anchor.id ? null : curr));
    }
  };

  return (
    <section
      aria-labelledby="public-report-verification-heading"
      className="surface-card rounded-xl p-5 sm:p-6 space-y-5"
    >
      {/* Accessible Live Status Region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Donor-Friendly Header */}
      <div className="flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0B3B2E] mt-0.5" aria-hidden={true} />
        <div className="flex-1 min-w-0 space-y-1">
          <h2
            id="public-report-verification-heading"
            className="font-display text-base font-bold text-[#0B1F3A]"
          >
            Public Report Verification
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            To help donors confirm that published figures have not been quietly edited, DisasterFund records a permanent digital fingerprint of each approved campaign report on Cardano.
          </p>
        </div>
      </div>

      {reportAnchors.length > 0 ? (
        <div className="space-y-5">
          {reportAnchors.map((anchor, index) => {
            const verification = resultsById[anchor.id] ?? null;
            const errorMsg = errorsById[anchor.id] ?? null;
            const isVerifying = verifyingId === anchor.id;
            const explorerUrl = anchor.cardanoTxHash
              ? getCardanoScanPreprodTxUrl(anchor.cardanoTxHash)
              : null;

            const statusDisplay = getDonorStatusPresentation(anchor, verification, errorMsg);
            const statusStyle = getStatusStyles(statusDisplay.kind);
            const StatusIcon = statusStyle.icon;
            const timelineSteps = deriveVerificationTimelineSteps(
              anchor,
              verification,
              errorMsg,
            );

            const isLatestAnchor = index === 0;
            const comparison = compareLiveCampaignToAnchoredSnapshot(
              campaign,
              liveApprovedRecordCount,
              anchor.snapshotJson,
            );

            const isTechOpen = expandedTechId === anchor.id;
            const isJsonOpen = expandedJsonId === anchor.id;

            const displayConfirmations =
              verification !== null ? verification.confirmations : anchor.confirmations;
            const displayBlockHeight =
              verification !== null ? verification.blockHeight : anchor.blockHeight;
            const displayBlockTimeUnix =
              verification !== null ? verification.blockTimeUnix : anchor.blockTimeUnix;

            return (
              <div
                key={anchor.id}
                className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 sm:p-5 space-y-4"
              >
                {/* Report Version Bar & Primary Action */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="rounded-md bg-[#0B1F3A] px-2.5 py-1 text-xs font-bold text-white">
                      Version {anchor.reportVersion}
                    </span>
                    <span className="text-xs font-medium text-slate-600">
                      {isLatestAnchor ? 'Latest recorded report' : 'Earlier report version'} ·{' '}
                      {formatDisplayDate(anchor.submittedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleVerify(anchor)}
                      disabled={isVerifying || !anchor.cardanoTxHash}
                      aria-busy={isVerifying}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 text-xs font-semibold text-white hover:bg-[#082C22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B3B2E] disabled:opacity-50 transition-colors"
                    >
                      {isVerifying ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                      ) : (
                        <FileSearch className="h-4 w-4" aria-hidden={true} />
                      )}
                      <span>
                        {isVerifying
                          ? 'Checking...'
                          : verification || errorMsg
                            ? 'Re-check Verification'
                            : 'Verify Report'}
                      </span>
                    </button>

                    {explorerUrl && (
                      <a
                        href={explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F3A]"
                      >
                        <span>View on CardanoScan</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                      </a>
                    )}
                  </div>
                </div>

                {/* Primary Donor-Friendly Verification Status Card */}
                <div
                  role={errorMsg ? 'alert' : 'status'}
                  className={`rounded-xl border p-4 space-y-2.5 ${statusStyle.container}`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <StatusIcon
                        className={`h-5 w-5 shrink-0 mt-0.5 ${statusStyle.iconColor}`}
                        aria-hidden={true}
                      />
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm font-bold leading-snug">
                          {statusDisplay.title}
                        </h3>
                        <p className="text-xs leading-relaxed">
                          {statusDisplay.kind === 'verified'
                            ? 'This published financial report matches its independently verified Cardano blockchain record. Changes to the anchored report can be detected.'
                            : statusDisplay.explanation}
                        </p>
                        {errorMsg && (
                          <p className="text-[11px] text-slate-600 break-words">
                            Details: {errorMsg}
                          </p>
                        )}
                      </div>
                    </div>

                    {statusDisplay.showRetry && anchor.cardanoTxHash && (
                      <button
                        type="button"
                        onClick={() => handleVerify(anchor)}
                        disabled={isVerifying}
                        className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F3A] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isVerifying ? 'animate-spin' : ''}`}
                          aria-hidden={true}
                        />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>

                  {statusDisplay.kind === 'verified' && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] font-medium text-emerald-900">
                      <span>Digital fingerprint matches</span>
                      <span>
                        Confirmed ({displayConfirmations} block confirmation
                        {displayConfirmations === 1 ? '' : 's'})
                      </span>
                      {displayBlockHeight !== null && (
                        <span>Block #{displayBlockHeight.toLocaleString('en-US')}</span>
                      )}
                      {displayBlockTimeUnix !== null && (
                        <span>
                          {new Date(displayBlockTimeUnix * 1000).toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Donor-First Financial & Distribution Summary */}
                {(() => {
                  const fin = anchor.snapshotJson.financials;
                  const utilPct =
                    fin.fundsReceived > 0
                      ? Math.min(100, Math.round((fin.totalExpenses / fin.fundsReceived) * 100))
                      : 0;
                  const pubDate = displayBlockTimeUnix
                    ? new Date(displayBlockTimeUnix * 1000).toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : formatDisplayDate(anchor.verifiedAt || anchor.submittedAt || '');
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#0B1F3A]">
                          Report Version {anchor.reportVersion} · Published {pubDate}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600">
                          Status: {statusDisplay.title} · Utilization: {utilPct}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-2.5">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Total Funds Received
                          </span>
                          <span className="mt-0.5 block font-mono font-bold text-[#0B1F3A]">
                            {formatLKR(fin.fundsReceived)}
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-2.5">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Total Expenses
                          </span>
                          <span className="mt-0.5 block font-mono font-bold text-[#0B1F3A]">
                            {formatLKR(fin.totalExpenses)}
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-2.5">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Remaining Funds
                          </span>
                          <span className="mt-0.5 block font-mono font-bold text-[#0B3B2E]">
                            {formatLKR(fin.remainingBalance)}
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200/80 bg-[#F8F9FA] p-2.5">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Funds Utilization
                          </span>
                          <span className="mt-0.5 block font-mono font-bold text-[#0B1F3A]">
                            {utilPct}%
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200/70 bg-[#F8F9FA] p-3">
                          <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                            Approved Expenditure Breakdown ({anchor.snapshotJson.approvedExpenses.length})
                          </p>
                          {anchor.snapshotJson.approvedExpenses.length === 0 ? (
                            <p className="text-[11px] text-slate-500">No approved public expenses in this snapshot.</p>
                          ) : (
                            <ul className="space-y-1 text-[11px] text-slate-700">
                              {anchor.snapshotJson.approvedExpenses.map((ex) => (
                                <li key={ex.id} className="flex justify-between gap-2">
                                  <span className="truncate">{ex.description} ({ex.category})</span>
                                  <span className="font-mono font-semibold shrink-0">{formatLKR(ex.amount)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="rounded-lg border border-slate-200/70 bg-[#F8F9FA] p-3">
                          <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                            Aid Distribution Breakdown ({anchor.snapshotJson.approvedDistributions.length})
                          </p>
                          {anchor.snapshotJson.approvedDistributions.length === 0 ? (
                            <p className="text-[11px] text-slate-500">No approved public distributions in this snapshot.</p>
                          ) : (
                            <ul className="space-y-1 text-[11px] text-slate-700">
                              {anchor.snapshotJson.approvedDistributions.map((ds) => (
                                <li key={ds.id} className="flex justify-between gap-2">
                                  <span className="truncate">{ds.description}</span>
                                  <span className="font-mono font-semibold shrink-0">{ds.quantity} units</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Live vs. Anchored Snapshot Comparison (Task 5) */}
                {isLatestAnchor && comparison.hasChanges && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 space-y-3 text-xs text-sky-950">
                    <div className="flex items-start gap-2.5">
                      <Info className="h-4 w-4 shrink-0 text-sky-700 mt-0.5" aria-hidden={true} />
                      <div className="space-y-1 min-w-0">
                        <p className="font-bold">
                          {anchor.confirmationStatus === 'confirmed'
                            ? `Latest verified report: Version ${anchor.reportVersion}`
                            : `Latest recorded report: Version ${anchor.reportVersion}`}
                        </p>
                        <p className="leading-relaxed">
                          Campaign information has changed since this report was anchored (
                          {comparison.changedFields.join(', ')}). The newer live totals below are not covered by Version {anchor.reportVersion}; a newer report version may be anchored later.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-sky-200/80 bg-white p-3 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Anchored Snapshot (Version {anchor.reportVersion})
                        </p>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Funds received</span>
                          <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                            {formatLKR(comparison.anchoredFinancials.fundsReceived)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Total expenses</span>
                          <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                            {formatLKR(comparison.anchoredFinancials.totalExpenses)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Approved records</span>
                          <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                            {comparison.anchoredRecordCount}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-sky-200/80 bg-white p-3 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800">
                          Current Live Campaign Info
                        </p>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Funds received</span>
                          <span className="font-mono font-semibold text-[#0B3B2E] tabular-nums">
                            {formatLKR(comparison.liveFinancials.fundsReceived)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Total expenses</span>
                          <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                            {formatLKR(comparison.liveFinancials.totalExpenses)}
                          </span>
                        </div>
                        {comparison.liveRecordCount !== null && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Approved records</span>
                            <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                              {comparison.liveRecordCount}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* 3-Step Visual Verification Timeline (Task 2) */}
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
                    How this report is verified
                  </h4>
                  <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {timelineSteps.map((step) => {
                      const visual = getTimelineStepVisual(step.state);
                      const StepIcon = visual.Icon;
                      return (
                        <li
                          key={step.stepNumber}
                          className="flex flex-col gap-2 rounded-lg border border-slate-100 bg-[#F8F9FA] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${visual.circle}`}
                                aria-hidden={true}
                              >
                                <StepIcon className="h-3.5 w-3.5" />
                              </span>
                              <span className="text-xs font-bold text-[#0B1F3A] truncate">
                                {step.stepNumber}. {step.title}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${visual.badge}`}
                            >
                              {visual.badgeLabel}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {step.description}
                          </p>
                          {step.detail && (
                            <p className="text-[11px] text-slate-500 leading-snug">
                              {step.detail}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Secondary Expandable Controls: Technical Verification Details */}
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                  <button
                    type="button"
                    aria-expanded={isTechOpen}
                    aria-controls={`tech-details-${anchor.id}`}
                    onClick={() =>
                      setExpandedTechId((prev) => (prev === anchor.id ? null : anchor.id))
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 font-semibold text-[#0B1F3A] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F3A]"
                  >
                    {isTechOpen ? (
                      <ChevronUp className="h-4 w-4" aria-hidden={true} />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden={true} />
                    )}
                    <span>
                      {isTechOpen ? 'Hide Technical Verification Details' : 'Technical Verification Details'}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={isJsonOpen}
                    aria-controls={`snapshot-json-${anchor.id}`}
                    onClick={() =>
                      setExpandedJsonId((prev) => (prev === anchor.id ? null : anchor.id))
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 font-semibold text-[#0B3B2E] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B3B2E]"
                  >
                    {isJsonOpen ? (
                      <ChevronUp className="h-4 w-4" aria-hidden={true} />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden={true} />
                    )}
                    <span>
                      {isJsonOpen
                        ? 'Hide Anchored Report Snapshot'
                        : 'Inspect Anchored Report Snapshot'}
                    </span>
                  </button>
                </div>

                {/* Collapsed Interactive Integrity Demonstration (Technical Evaluators Only) */}
                <details className="rounded-lg border border-slate-200 bg-white/80 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-700 hover:text-[#0B1F3A]">
                    Interactive Integrity Demonstration (For Technical Evaluators)
                  </summary>
                  <div className="mt-2.5 space-y-2">
                    <p className="text-[11px] text-slate-600">
                      Test tamper detection on a temporary local copy of this report. Simulated edits never modify the live report or production verification status.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (demoAnchorId === anchor.id) {
                          setDemoAnchorId(null);
                          setDemoRecomputedHash(null);
                        } else {
                          setDemoAnchorId(anchor.id);
                          const origExp = anchor.snapshotJson.financials.totalExpenses;
                          setDemoExpensesValue(String(origExp));
                          void recomputeLocalDemoHash(anchor, origExp);
                        }
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B3B2E] hover:bg-emerald-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden={true} />
                      <span>
                        {demoAnchorId === anchor.id
                          ? 'Close Integrity Demo'
                          : 'Test Tamper Detection (Local Copy)'}
                      </span>
                    </button>
                  </div>
                </details>

                {isTechOpen && (
                  <div
                    id={`tech-details-${anchor.id}`}
                    className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs space-y-2.5"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <span className="block font-semibold text-slate-500">
                          Report SHA-256 Digest
                        </span>
                        <code className="mt-0.5 block break-all font-mono text-[11px] text-[#0B1F3A]">
                          {verification?.recalculatedHash || anchor.reportHash}
                        </code>
                      </div>
                      <div className="min-w-0">
                        <span className="block font-semibold text-slate-500">
                          Cardano Transaction Hash
                        </span>
                        <code className="mt-0.5 block break-all font-mono text-[11px] text-[#0B1F3A]">
                          {anchor.cardanoTxHash || 'Not submitted'}
                        </code>
                      </div>
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Report Version &amp; Reference
                        </span>
                        <span className="mt-0.5 block break-all font-mono text-[11px] text-slate-800">
                          v{anchor.reportVersion} · {anchor.reportReference}
                        </span>
                      </div>
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Network &amp; Metadata Label
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-slate-800">
                          Cardano {anchor.network} · Label {anchor.metadataLabel} ({anchor.schemaVersion})
                        </span>
                      </div>
                      <div>
                        <span className="block font-semibold text-slate-500">
                          Block Number &amp; Confirmations
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-slate-800">
                          {displayBlockHeight !== null
                            ? `Block #${displayBlockHeight.toLocaleString('en-US')} · ${displayConfirmations} confirmation${displayConfirmations === 1 ? '' : 's'}`
                            : `Pending block inclusion (${displayConfirmations} confirmations)`}
                        </span>
                      </div>
                      {explorerUrl && (
                        <div>
                          <span className="block font-semibold text-slate-500">
                            Independent Explorer
                          </span>
                          <a
                            href={explorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#0B3B2E] hover:underline"
                          >
                            <span>Open transaction on CardanoScan Preprod</span>
                            <ExternalLink className="h-3 w-3" aria-hidden={true} />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {isJsonOpen && (
                  <pre
                    id={`snapshot-json-${anchor.id}`}
                    className="max-h-64 overflow-auto rounded-lg bg-[#0B1F3A] p-3.5 text-[11px] font-mono text-slate-100 leading-relaxed"
                  >
                    {JSON.stringify(anchor.snapshotJson, null, 2)}
                  </pre>
                )}

                {demoAnchorId === anchor.id && (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#0B1F3A]">
                          Read-Only Financial Integrity Demo (Temporary Local Copy)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Edit the temporary expense figure below to see how any post-publication change breaks the anchored SHA-256 fingerprint. No live database or blockchain records are altered.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const orig = anchor.snapshotJson.financials.totalExpenses;
                          setDemoExpensesValue(String(orig));
                          void recomputeLocalDemoHash(anchor, orig);
                        }}
                        className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-100"
                      >
                        Restore Original Copy
                      </button>
                    </div>

                    <div className="flex flex-wrap items-end gap-2">
                      <label className="text-[11px] font-medium text-slate-700">
                        Temporary Total Expenses (LKR)
                        <input
                          type="number"
                          value={demoExpensesValue}
                          onChange={(e) => {
                            setDemoExpensesValue(e.target.value);
                            const num = Number(e.target.value);
                            if (Number.isFinite(num)) {
                              void recomputeLocalDemoHash(anchor, num);
                            }
                          }}
                          className="mt-1 block w-48 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const bumped = (Number(demoExpensesValue) || 0) + 10000;
                          setDemoExpensesValue(String(bumped));
                          void recomputeLocalDemoHash(anchor, bumped);
                        }}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                      >
                        + Simulate LKR 10,000 Tamper
                      </button>
                    </div>

                    {demoRecomputedHash && (
                      <div
                        className={`rounded-lg border p-3 font-mono text-[11px] break-all space-y-1.5 ${
                          demoRecomputedHash === anchor.reportHash
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                            : 'border-red-200 bg-red-50 text-red-950'
                        }`}
                      >
                        <p className="font-sans font-bold">
                          {demoRecomputedHash === anchor.reportHash
                            ? 'MATCHES: Temporary copy matches the Cardano-anchored SHA-256 fingerprint.'
                            : 'MISMATCH DETECTED: Recomputed fingerprint differs from the Cardano-anchored digest.'}
                        </p>
                        <div>Anchored Digest:   {anchor.reportHash}</div>
                        <div>Recomputed Digest: {demoRecomputedHash}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 space-y-2 text-xs">
          <p className="font-semibold text-[#0B1F3A]">
            No public report snapshot has been anchored for this campaign yet.
          </p>
          <p className="text-slate-600 leading-relaxed">
            When the organisation anchors an approved public report version, its verification timeline and independent Cardano Preprod check will appear here.
          </p>
        </div>
      )}

      {/* Truthfulness Scope Disclaimer */}
      <p className="rounded-lg bg-[#F6F7F9] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-900/[0.05]">
        <strong>What this verification proves:</strong> {REPORT_ANCHOR_SCOPE_CAVEAT}
      </p>
    </section>
  );
}
