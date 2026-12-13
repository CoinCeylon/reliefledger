import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@meshsdk/react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileBarChart2,
  Hammer,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import type {
  BuiltMetadataTestTx,
  CardanoWalletSnapshot,
  ReportAnchorRecord,
  TxLifecycleStatus,
} from '../types/cardano';
import {
  detectEternlWallet,
  formatWalletError,
  readConnectedWalletDetails,
} from '../services/cardano/walletService';
import { fetchPreprodProtocolParameters } from '../services/cardano/preprodProvider';
import { verifyPreprodTxConfirmation } from '../services/cardano/preprodProvider';
import { buildReportAnchorTx, signAndSubmitTestTx } from '../services/cardano/txService';
import { getCardanoScanPreprodTxUrl } from '../services/cardano/txValidation';
import {
  prepareReportAnchorArtifact,
  type PreparedReportAnchorArtifact,
} from '../services/cardano/reportSnapshot';
import {
  attachReportAnchorTx,
  cancelReportAnchorReservation,
  fetchCampaignReportAnchorContext,
  findPendingSubmittedAnchors,
  reserveReportAnchor,
  updateReportAnchorVerification,
  type CampaignReportAnchorContext,
} from '../services/cardano/reportAnchorService';
import { formatLKR } from '../utils/formatters';

interface ReportsPageProps {
  campaigns: Campaign[];
  isAuthenticated: boolean;
  isLiveDb: boolean;
  onReturnToOverview: () => void;
  onOpenAuthModal?: () => void;
  onNavigateToSettings?: () => void;
  onAnchorVerified?: () => void;
}

export function ReportsPage({
  campaigns,
  isAuthenticated,
  isLiveDb,
  onReturnToOverview,
  onOpenAuthModal,
  onNavigateToSettings,
  onAnchorVerified,
}: ReportsPageProps) {
  const { connected, connecting, wallet, connect } = useWallet();

  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    () => campaigns.find((c) => c.isPublished)?.id || campaigns[0]?.id || '',
  );
  const [context, setContext] = useState<CampaignReportAnchorContext | null>(null);
  const [prepared, setPrepared] = useState<PreparedReportAnchorArtifact | null>(null);
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const [walletSnapshot, setWalletSnapshot] = useState<CardanoWalletSnapshot | null>(null);
  const [lifecycleStatus, setLifecycleStatus] = useState<TxLifecycleStatus>('idle');
  const [builtTx, setBuiltTx] = useState<BuiltMetadataTestTx | null>(null);
  const [reservedAnchor, setReservedAnchor] = useState<ReportAnchorRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [verifyingAnchorId, setVerifyingAnchorId] = useState<string | null>(null);
  const [cancellingAnchorId, setCancellingAnchorId] = useState<string | null>(null);
  const [showCanonicalJson, setShowCanonicalJson] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [publicationTimings, setPublicationTimings] = useState<{
    buildMs?: number;
    signAndSubmitMs?: number;
    attachMs?: number;
    verifyMs?: number;
  } | null>(null);

  useEffect(() => {
    if (!selectedCampaignId && campaigns.length > 0) {
      setSelectedCampaignId(
        campaigns.find((c) => c.isPublished)?.id || campaigns[0].id,
      );
    } else if (
      selectedCampaignId &&
      campaigns.length > 0 &&
      !campaigns.some((c) => c.id === selectedCampaignId)
    ) {
      setSelectedCampaignId(campaigns[0].id);
    }
  }, [campaigns, selectedCampaignId]);

  useEffect(() => {
    let active = true;
    if (!connected || !wallet) {
      setWalletSnapshot(null);
      return;
    }

    readConnectedWalletDetails(wallet)
      .then((snap) => {
        if (active) setWalletSnapshot(snap);
      })
      .catch((err) => {
        if (active) {
          setWalletSnapshot(null);
          setActionError(formatWalletError(err));
        }
      });

    return () => {
      active = false;
    };
  }, [connected, wallet]);

  const loadReportContext = useCallback(async () => {
    if (!isAuthenticated || !isLiveDb || !selectedCampaignId) {
      setContext(null);
      setPrepared(null);
      return;
    }

    setLoadingContext(true);
    setContextError(null);
    setActionError(null);
    setStatusNotice(null);
    setBuiltTx(null);
    setReservedAnchor(null);
    setLifecycleStatus('idle');

    try {
      const nextContext = await fetchCampaignReportAnchorContext(selectedCampaignId);
      setContext(nextContext);

      if (nextContext.source.campaign.isPublished) {
        const artifact = await prepareReportAnchorArtifact(
          nextContext.source,
          nextContext.nextReportVersion,
        );
        setPrepared(artifact);
      } else {
        setPrepared(null);
      }
    } catch (err) {
      setContext(null);
      setPrepared(null);
      setContextError(
        err instanceof Error ? err.message : 'Unable to load campaign report snapshot context.',
      );
    } finally {
      setLoadingContext(false);
    }
  }, [isAuthenticated, isLiveDb, selectedCampaignId]);

  useEffect(() => {
    loadReportContext();
  }, [loadReportContext]);

  const matchingExistingAnchor: ReportAnchorRecord | null =
    context && prepared
      ? context.existingAnchors.find(
          (a) => a.confirmationStatus !== 'cancelled' && a.reportHash === prepared.reportHash,
        ) || null
      : null;

  const isTestnetReady = Boolean(
    connected && wallet && walletSnapshot?.network.isAllowedForPreprod,
  );
  const isBusy =
    lifecycleStatus === 'building' ||
    lifecycleStatus === 'awaiting_signature' ||
    lifecycleStatus === 'signed';

  const canBuildAnchor = Boolean(
    isAuthenticated &&
      isLiveDb &&
      prepared &&
      !matchingExistingAnchor &&
      isTestnetReady &&
      !isBusy,
  );

  const canSignAndSubmit = Boolean(
    isTestnetReady &&
      builtTx &&
      reservedAnchor &&
      prepared &&
      (lifecycleStatus === 'built' || lifecycleStatus === 'cancelled') &&
      !isBusy,
  );

  const handleQuickConnectEternl = async () => {
    setActionError(null);
    const detection = detectEternlWallet();
    if (!detection.installed) {
      setActionError(
        'Eternl browser extension not detected. Install Eternl or configure wallet connection in Settings.',
      );
      return;
    }
    try {
      await connect(detection.wallet?.id || 'eternl', false);
    } catch (err) {
      setActionError(formatWalletError(err));
    }
  };

  const handleBuildReportAnchorTx = async () => {
    if (!connected || !wallet || !walletSnapshot?.network.isAllowedForPreprod) {
      setActionError(
        'Connect Eternl on Cardano Preprod (Testnet networkId 0) before building the anchor transaction.',
      );
      return;
    }
    if (!prepared || matchingExistingAnchor) {
      return;
    }

    setActionError(null);
    setStatusNotice(null);
    setBuiltTx(null);
    setLifecycleStatus('building');
    const buildStartedAt = performance.now();

    let activeReservation: ReportAnchorRecord | null = null;
    try {
      // Step 1: Atomically reserve report version & hash in Supabase BEFORE building/opening Eternl
      activeReservation = await reserveReportAnchor({
        campaignId: prepared.snapshot.campaignId,
        reportVersion: prepared.reportVersion,
        reportReference: prepared.reportReference,
        snapshotJson: prepared.snapshot,
        canonicalJson: prepared.canonicalJson,
        reportHash: prepared.reportHash,
      });
      setReservedAnchor(activeReservation);

      // Step 2: Fetch live Koios Preprod protocol parameters & build unsigned CBOR
      const protocolParams = await fetchPreprodProtocolParameters();
      const built = await buildReportAnchorTx({
        wallet,
        protocolParams,
        metadataPayload: prepared.metadataPayload,
        onStatusChange: setLifecycleStatus,
      });
      const buildMs = Math.round(performance.now() - buildStartedAt);
      setPublicationTimings({ buildMs });
      setBuiltTx(built);
      setStatusNotice(
        `Reserved ${activeReservation.reportReference} and built the unsigned transaction in ${(buildMs / 1000).toFixed(1)}s. Review the details before signing via Eternl.`,
      );
    } catch (err) {
      if (activeReservation) {
        try {
          await cancelReportAnchorReservation(activeReservation.id);
        } catch {
          // Reservation cleanup failed; user can cancel stale reservation from history
        }
        setReservedAnchor(null);
        await loadReportContext();
      }
      setLifecycleStatus('failed');
      setActionError(
        err instanceof Error ? err.message : 'Failed to reserve or build report anchor transaction.',
      );
    }
  };

  const handleSignAndSubmitAnchor = async () => {
    if (!connected || !wallet || !builtTx || !prepared || !context || !reservedAnchor) {
      return;
    }

    setActionError(null);
    setStatusNotice(null);
    let submittedTxHash: string | null = null;

    try {
      const signStartedAt = performance.now();
      const result = await signAndSubmitTestTx({
        wallet,
        unsignedTxHex: builtTx.unsignedTxHex,
        onStatusChange: setLifecycleStatus,
      });
      const signAndSubmitMs = Math.round(performance.now() - signStartedAt);

      if (result.status === 'cancelled') {
        await cancelReportAnchorReservation(reservedAnchor.id);
        setReservedAnchor(null);
        setBuiltTx(null);
        setStatusNotice(
          `${result.message} Reservation ${reservedAnchor.reportReference} was cleanly cancelled.`,
        );
        await loadReportContext();
        return;
      }

      if (result.txHash) {
        submittedTxHash = result.txHash;
        const attachStartedAt = performance.now();
        const savedAnchor = await attachReportAnchorTx({
          anchorId: reservedAnchor.id,
          cardanoTxHash: result.txHash,
        });
        const attachMs = Math.round(performance.now() - attachStartedAt);

        setPublicationTimings((prev) => ({ ...prev, signAndSubmitMs, attachMs }));
        setReservedAnchor(null);
        setBuiltTx(null);
        // Immediately release blocking loading state once txHash is durably stored
        setLifecycleStatus('submitted');
        setStatusNotice(
          `Submitted – Awaiting Blockchain Confirmation (v${savedAnchor.reportVersion}, tx ${savedAnchor.cardanoTxHash?.slice(0, 14)}..., signed & submitted in ${(signAndSubmitMs / 1000).toFixed(1)}s). You can safely navigate away; background verification will update status once Cardano Preprod confirms the block.`,
        );
        await loadReportContext();
      }
    } catch (err) {
      if (!submittedTxHash) {
        try {
          await cancelReportAnchorReservation(reservedAnchor.id);
        } catch {
          // Ignore cleanup failure; manual cancel remains available
        }
        setReservedAnchor(null);
        setBuiltTx(null);
        await loadReportContext();
      }
      setLifecycleStatus('failed');
      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to sign, submit, or attach report anchor transaction.',
      );
    }
  };

  const handleCancelReservation = async (anchor: ReportAnchorRecord) => {
    setCancellingAnchorId(anchor.id);
    setActionError(null);
    try {
      await cancelReportAnchorReservation(anchor.id);
      if (reservedAnchor?.id === anchor.id) {
        setReservedAnchor(null);
        setBuiltTx(null);
        setLifecycleStatus('idle');
      }
      setStatusNotice(`Cancelled unsubmitted reservation ${anchor.reportReference}.`);
      await loadReportContext();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to cancel report anchor reservation.',
      );
    } finally {
      setCancellingAnchorId(null);
    }
  };

  const handleVerifyAnchor = async (anchor: ReportAnchorRecord) => {
    if (!anchor.cardanoTxHash) {
      setActionError('Cannot verify an unsubmitted reservation without a Cardano transaction hash.');
      return;
    }

    setVerifyingAnchorId(anchor.id);
    setActionError(null);

    const verifyStartedAt = performance.now();
    try {
      const chainResult = await verifyPreprodTxConfirmation(anchor.cardanoTxHash);
      await updateReportAnchorVerification({
        anchorId: anchor.id,
        confirmationStatus: chainResult.status,
        confirmations: chainResult.confirmations,
        blockHash: chainResult.blockHash,
        blockHeight: chainResult.blockHeight,
        blockTimeUnix: chainResult.blockTimeUnix,
      });
      await loadReportContext();
      if (chainResult.status === 'confirmed') {
        const verifyMs = Math.round(performance.now() - verifyStartedAt);
        setPublicationTimings((prev) => ({ ...prev, verifyMs }));
        onAnchorVerified?.();
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to verify report anchor confirmation on Cardano Preprod.',
      );
    } finally {
      setVerifyingAnchorId(null);
    }
  };

  // Bounded background verification for any submitted anchors; automatically resumes on reload/reopen
  const pendingSubmittedKey = (context?.existingAnchors ?? [])
    .filter((a) => a.confirmationStatus === 'submitted' && Boolean(a.cardanoTxHash))
    .map((a) => a.id)
    .join(',');

  useEffect(() => {
    if (!isAuthenticated || !isLiveDb || !context?.existingAnchors.length) {
      return;
    }
    const pending = findPendingSubmittedAnchors(context.existingAnchors);
    if (pending.length === 0) {
      return;
    }

    let cancelled = false;
    let attempt = 0;
    const maxAttempts = 12; // Bounded (~3 minutes at 15s intervals)
    let timerId: number | undefined;

    const pollPending = async () => {
      if (cancelled || attempt >= maxAttempts) return;
      attempt += 1;
      for (const anchor of pending) {
        if (cancelled || !anchor.cardanoTxHash) return;
        try {
          const startedAt = performance.now();
          const chainResult = await verifyPreprodTxConfirmation(anchor.cardanoTxHash);
          if (cancelled) return;
          if (chainResult.status === 'confirmed') {
            await updateReportAnchorVerification({
              anchorId: anchor.id,
              confirmationStatus: chainResult.status,
              confirmations: chainResult.confirmations,
              blockHash: chainResult.blockHash,
              blockHeight: chainResult.blockHeight,
              blockTimeUnix: chainResult.blockTimeUnix,
            });
            setPublicationTimings((prev) => ({
              ...prev,
              verifyMs: Math.round(performance.now() - startedAt),
            }));
            setStatusNotice(
              `Report v${anchor.reportVersion} independently confirmed on Cardano Preprod (${chainResult.confirmations} confirmation(s)).`,
            );
            await loadReportContext();
            onAnchorVerified?.();
            return;
          }
        } catch {
          // Keep status as submitted and retry within bounded window
        }
      }
      if (!cancelled && attempt < maxAttempts) {
        timerId = window.setTimeout(pollPending, 15000);
      }
    };

    timerId = window.setTimeout(pollPending, 5000);
    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [isAuthenticated, isLiveDb, pendingSubmittedKey]);

  const handleCopyHash = async () => {
    if (!prepared?.reportHash) return;
    try {
      await navigator.clipboard.writeText(prepared.reportHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Ignore clipboard denials cleanly
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Cardano Preprod Testnet · Financial Transparency
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Financial Reports
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review campaign finances and publish tamper-evident financial reports verified on Cardano Preprod.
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

      {/* Authentication Gate */}
      {!isAuthenticated || !isLiveDb ? (
        <section className="surface-card rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Lock className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                NGO Authentication Required for Report Hash Anchoring
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Financial report anchoring saves versioned approved snapshots and anchors SHA-256 digests onto Cardano Preprod via Eternl. Sign in with your organisation account to generate and anchor live campaign reports.
              </p>
            </div>
          </div>

          {onOpenAuthModal && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0B3B2E] px-4 text-xs font-semibold text-white hover:bg-[#082C22] transition-colors"
            >
              Sign In
            </button>
          )}
        </section>
      ) : (
        <>
          {/* 1. Campaign Selector & Wallet Status */}
          <section className="surface-card rounded-xl p-6 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1 max-w-md">
                <label
                  htmlFor="report-campaign-select"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Select Relief Campaign
                </label>
                <select
                  id="report-campaign-select"
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-[#0B1F3A] focus:border-[#0B3B2E] focus:outline-none"
                >
                  {campaigns.length === 0 ? (
                    <option value="">No campaigns found</option>
                  ) : (
                    campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.isPublished ? 'Published' : 'Draft / Unpublished'})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={loadReportContext}
                  disabled={loadingContext}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingContext ? 'animate-spin' : ''}`}
                    aria-hidden={true}
                  />
                  <span>Refresh Snapshot</span>
                </button>

                {!connected ? (
                  <button
                    type="button"
                    onClick={handleQuickConnectEternl}
                    disabled={connecting}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50"
                  >
                    <Wallet className="h-3.5 w-3.5" aria-hidden={true} />
                    <span>{connecting ? 'Connecting...' : 'Connect Cardano Wallet'}</span>
                  </button>
                ) : (
                  <span
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold border ${
                      isTestnetReady
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : 'bg-red-50 text-red-900 border-red-200'
                    }`}
                  >
                    <Wallet className="h-3.5 w-3.5" aria-hidden={true} />
                    <span>
                      {isTestnetReady
                        ? `Cardano Preprod Connected (${walletSnapshot?.shortAddress})`
                        : walletSnapshot?.network.label || 'Unsupported Network — Switch Eternl to Preprod'}
                    </span>
                  </span>
                )}

                <a
                  href="#published-reports"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  View Published Reports
                </a>
              </div>
            </div>

            {contextError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2.5"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
                <p>{contextError}</p>
              </div>
            )}

            {context && !context.source.campaign.isPublished && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
                <div>
                  <p className="font-bold">Campaign Not Published</p>
                  <p className="mt-0.5 leading-relaxed">
                    Only approved, published campaigns can be anchored as public reports. Publish <strong>{context.source.campaign.name}</strong> from the Campaigns page first so public portal visitors can inspect and verify its anchored snapshot.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* 2. Financial Summary, Publish Actions & Collapsed Technical Details */}
          {prepared && context && (
            <section className="surface-card rounded-xl p-6 space-y-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-white">
                    <FileBarChart2 className="h-5 w-5" aria-hidden={true} />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                      {prepared.snapshot.campaign.name} · Report v{prepared.reportVersion}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {prepared.snapshot.campaign.isPublished
                        ? 'Published on Public Portal'
                        : 'Draft (unpublished)'}{' '}
                      ·{' '}
                      {matchingExistingAnchor
                        ? `Verification: ${matchingExistingAnchor.confirmationStatus}`
                        : 'Ready to publish & verify on Cardano Preprod'}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden={true} />
                  <span>
                    {matchingExistingAnchor?.confirmationStatus === 'confirmed'
                      ? 'Verified on Cardano Preprod'
                      : 'Public Report Ready'}
                  </span>
                </span>
              </div>

              {/* Financial & Distribution Summary */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Total Donations
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-[#0B1F3A]">
                    {formatLKR(prepared.snapshot.financials.fundsReceived)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Total Expenses
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-[#0B1F3A]">
                    {formatLKR(prepared.snapshot.financials.totalExpenses)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Remaining Balance
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-[#0B3B2E]">
                    {formatLKR(prepared.snapshot.financials.remainingBalance)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Aid Units Distributed
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-[#0B1F3A]">
                    {prepared.snapshot.financials.reportedUnitsDistributed.toLocaleString('en-US')}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Across {prepared.snapshot.approvedDistributions.length} approved item(s)
                  </p>
                </div>
              </div>

              {prepared.snapshot.approvedDistributions.length > 0 && (
                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 text-xs">
                  <p className="font-semibold text-slate-700 mb-1.5">
                    Approved Distribution Breakdown (aggregate units across item types)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {prepared.snapshot.approvedDistributions.map((d) => (
                      <span
                        key={d.id}
                        className="rounded-md border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-[11px] text-slate-700"
                      >
                        {d.description}: <strong className="font-mono">{d.quantity}</strong> units
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Duplicate Anchor Guardrail */}
              {matchingExistingAnchor && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
                  <div>
                    <p className="font-bold">
                      Duplicate Anchor Prevented: Unchanged Snapshot Already Anchored
                    </p>
                    <p className="mt-1 leading-relaxed">
                      This exact canonical report SHA-256 digest is already{' '}
                      {matchingExistingAnchor.confirmationStatus === 'reserved'
                        ? 'reserved'
                        : 'anchored'}{' '}
                      in <strong>Report v{matchingExistingAnchor.reportVersion}</strong> (
                      {matchingExistingAnchor.cardanoTxHash ? (
                        <>
                          tx{' '}
                          <code className="font-mono">
                            {matchingExistingAnchor.cardanoTxHash.slice(0, 14)}...
                          </code>
                          ,{' '}
                        </>
                      ) : null}
                      status: <strong>{matchingExistingAnchor.confirmationStatus}</strong>). Update campaign metrics, approve new public evidence, or cancel any stale reservation before anchoring a new report version.
                    </p>
                  </div>
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2.5"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
                  <p className="leading-relaxed">{actionError}</p>
                </div>
              )}

              {statusNotice && !actionError && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 leading-relaxed space-y-1">
                  <p>{statusNotice}</p>
                  {publicationTimings && (
                    <p className="font-mono text-[11px] text-slate-500">
                      Timings —{' '}
                      {publicationTimings.buildMs !== undefined ? `Build: ${(publicationTimings.buildMs / 1000).toFixed(1)}s` : ''}
                      {publicationTimings.signAndSubmitMs !== undefined ? ` · Sign & Submit: ${(publicationTimings.signAndSubmitMs / 1000).toFixed(1)}s` : ''}
                      {publicationTimings.attachMs !== undefined ? ` · Persist Ref: ${publicationTimings.attachMs}ms` : ''}
                      {publicationTimings.verifyMs !== undefined ? ` · Independent Verify: ${(publicationTimings.verifyMs / 1000).toFixed(1)}s` : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Primary Publish & Verify Actions */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleBuildReportAnchorTx}
                  disabled={!canBuildAnchor}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {lifecycleStatus === 'building' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                  ) : (
                    <Hammer className="h-4 w-4" aria-hidden={true} />
                  )}
                  <span>Prepare Report Anchor</span>
                </button>

                <button
                  type="button"
                  onClick={handleSignAndSubmitAnchor}
                  disabled={!canSignAndSubmit}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B3B2E] px-4 text-xs font-semibold text-white hover:bg-[#082C22] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {lifecycleStatus === 'awaiting_signature' || lifecycleStatus === 'signed' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden={true} />
                  )}
                  <span>Publish &amp; Verify Report</span>
                </button>

                {onNavigateToSettings && (
                  <button
                    type="button"
                    onClick={onNavigateToSettings}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Open Wallet Settings
                  </button>
                )}
              </div>

              {/* Collapsed Technical Verification Details */}
              <details className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4">
                <summary className="cursor-pointer text-xs font-semibold text-[#0B1F3A]">
                  Technical Verification Details (SHA-256, Metadata Label {prepared.metadataLabel}, Snapshot JSON &amp; Tx)
                </summary>
                <div className="mt-4 space-y-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-700">
                        SHA-256 Canonical Report Digest · Schema{' '}
                        <code className="font-mono">{prepared.snapshot.schemaVersion}</code> ·{' '}
                        <code className="font-mono">{prepared.reportReference}</code>
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyHash}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedHash ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-700" aria-hidden={true} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden={true} />
                            <span>Copy SHA-256</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-[#0B1F3A] break-all">
                      {prepared.reportHash}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">
                        Cardano Metadata Payload (Label {prepared.metadataLabel})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCanonicalJson((prev) => !prev)}
                        className="font-semibold text-[#0B3B2E] hover:underline"
                      >
                        {showCanonicalJson ? 'Hide Canonical Snapshot JSON' : 'Inspect Canonical Snapshot JSON'}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-lg bg-[#0B1F3A] p-3 text-[11px] font-mono text-slate-100 leading-relaxed">
                      {JSON.stringify(
                        { [String(prepared.metadataLabel)]: prepared.metadataPayload },
                        null,
                        2,
                      )}
                    </pre>
                    {showCanonicalJson && (
                      <pre className="max-h-60 overflow-auto rounded-lg border border-slate-300 bg-white p-3 text-[11px] font-mono text-slate-800 leading-relaxed">
                        {JSON.stringify(prepared.snapshot, null, 2)}
                      </pre>
                    )}
                  </div>

                  {builtTx && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0B1F3A]">
                          Transaction Construction Details
                        </span>
                        <span className="text-slate-600">
                          Epoch {builtTx.epoch} · {builtTx.inputCount} UTxO(s) · {builtTx.outputCount} output (self change)
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                        <div className="rounded-lg border border-blue-100 bg-white p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 block">
                            Transaction Fee (Finalized CBOR)
                          </span>
                          <span className="mt-1 block font-mono font-bold text-[#0B1F3A]">
                            {builtTx.finalFeeAda} ({builtTx.finalFeeLovelace} lovelace)
                          </span>
                        </div>
                        <div className="rounded-lg border border-blue-100 bg-white p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 block">
                            Serialized Size
                          </span>
                          <span className="mt-1 block font-mono font-bold text-[#0B1F3A]">
                            {builtTx.txSizeBytes} / {builtTx.maxTxSizeBytes.toLocaleString('en-US')} bytes
                          </span>
                        </div>
                        <div className="rounded-lg border border-blue-100 bg-white p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 block">
                            Output Protection
                          </span>
                          <span className="mt-1 block font-bold text-emerald-900">
                            0 ADA sent externally
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </details>
            </section>
          )}

          {/* 3. Published Reports & Verification History */}
          {context && (
            <section id="published-reports" className="surface-card rounded-xl p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                  Published Reports ({context.existingAnchors.length})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Submissions are recorded as <code className="font-mono">submitted</code> first and promoted to <code className="font-mono">confirmed</code> after independent Koios Preprod verification.
                </p>
              </div>

              {context.existingAnchors.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No report snapshots have been anchored on Cardano Preprod for this campaign yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {context.existingAnchors.map((anchor) => {
                    const isVerifying = verifyingAnchorId === anchor.id;
                    return (
                      <div
                        key={anchor.id}
                        className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-[#0B1F3A] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                              v{anchor.reportVersion}
                            </span>
                            <span className="font-mono text-xs text-slate-700">
                              {anchor.reportReference}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                                anchor.confirmationStatus === 'confirmed'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : anchor.confirmationStatus === 'cancelled'
                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                    : anchor.confirmationStatus === 'reserved'
                                      ? 'bg-blue-50 text-blue-800 border-blue-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {anchor.confirmationStatus === 'confirmed'
                                ? `Confirmed · ${anchor.confirmations} confirmation(s)`
                                : anchor.confirmationStatus === 'submitted'
                                  ? 'Submitted – Awaiting Blockchain Confirmation'
                                  : anchor.confirmationStatus}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {anchor.confirmationStatus === 'reserved' && (
                              <button
                                type="button"
                                onClick={() => handleCancelReservation(anchor)}
                                disabled={cancellingAnchorId === anchor.id}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <span>
                                  {cancellingAnchorId === anchor.id
                                    ? 'Cancelling...'
                                    : 'Cancel Stale Reservation'}
                                </span>
                              </button>
                            )}

                            {anchor.cardanoTxHash && anchor.confirmationStatus !== 'cancelled' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleVerifyAnchor(anchor)}
                                  disabled={isVerifying}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3.5 w-3.5 ${isVerifying ? 'animate-spin' : ''}`}
                                    aria-hidden={true}
                                  />
                                  <span>Verify &amp; Sync On-Chain Status</span>
                                </button>

                                <a
                                  href={getCardanoScanPreprodTxUrl(anchor.cardanoTxHash)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B3B2E] hover:bg-slate-50"
                                >
                                  <span>CardanoScan</span>
                                  <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                                </a>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px] font-mono text-slate-600">
                          <div className="truncate">
                            <span className="font-sans font-semibold text-slate-500">Report SHA-256: </span>
                            {anchor.reportHash}
                          </div>
                          <div className="truncate">
                            <span className="font-sans font-semibold text-slate-500">Cardano Tx: </span>
                            {anchor.cardanoTxHash || 'Not submitted (reserved / cancelled)'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
