import { useEffect, useState } from 'react';
import { useWallet } from '@meshsdk/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileCode2,
  Hammer,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  BuiltMetadataTestTx,
  CardanoWalletSnapshot,
  PreprodTxVerificationResult,
  TxLifecycleStatus,
} from '../../types/cardano';
import {
  formatWalletError,
  readConnectedWalletDetails,
} from '../../services/cardano/walletService';
import {
  DISASTERFUND_TEST_METADATA,
  DISASTERFUND_TEST_METADATA_LABEL,
  getCardanoScanPreprodTxUrl,
  validateCardanoMetadata,
} from '../../services/cardano/txValidation';
import {
  fetchPreprodProtocolParameters,
  PreprodProviderError,
  verifyPreprodTxConfirmation,
} from '../../services/cardano/preprodProvider';
import {
  buildMetadataOnlyTestTx,
  signAndSubmitTestTx,
} from '../../services/cardano/txService';

interface StatusDisplayMeta {
  label: string;
  description: string;
  badgeClass: string;
}

const LIFECYCLE_META: Record<TxLifecycleStatus, StatusDisplayMeta> = {
  idle: {
    label: 'Ready to Build',
    description: 'Build an unsigned metadata-only test transaction to preview fees and size.',
    badgeClass: 'bg-slate-100 text-slate-700 ring-slate-600/20',
  },
  building: {
    label: 'Building Transaction',
    description: 'Fetching live Preprod protocol parameters and selecting wallet UTxOs...',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  },
  built: {
    label: 'Built (Unsigned)',
    description:
      'Unsigned transaction constructed. Review fee, size, and metadata before clicking Sign & Submit via Eternl.',
    badgeClass: 'bg-blue-50 text-blue-800 ring-blue-600/20',
  },
  awaiting_signature: {
    label: 'Awaiting Eternl Signature',
    description: 'Approve or reject the transaction prompt inside your Eternl wallet window.',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  },
  signed: {
    label: 'Signed',
    description: 'Eternl returned the signed transaction. Submitting to Cardano Preprod...',
    badgeClass: 'bg-blue-50 text-blue-800 ring-blue-600/20',
  },
  submitted: {
    label: 'Submitted (Mempool / Unconfirmed)',
    description:
      'Transaction submitted and assigned a hash. Mempool acceptance is NOT final confirmation — click Check Confirmation Status to verify on-chain block inclusion.',
    badgeClass: 'bg-amber-50 text-amber-900 ring-amber-600/25',
  },
  confirming: {
    label: 'Confirming on Preprod',
    description:
      'Transaction is indexed on Preprod and awaiting the minimum block confirmation threshold.',
    badgeClass: 'bg-amber-50 text-amber-900 ring-amber-600/25',
  },
  confirmed: {
    label: 'Confirmed on Cardano Preprod',
    description:
      'Transaction is included in a Preprod block and verified independently via Koios Preprod.',
    badgeClass: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  },
  failed: {
    label: 'Failed',
    description: 'Transaction build, signing, submission, or verification encountered an error.',
    badgeClass: 'bg-red-50 text-red-800 ring-red-600/20',
  },
  cancelled: {
    label: 'Cancelled in Wallet',
    description: 'Signing was rejected or cancelled inside Eternl. Nothing was submitted.',
    badgeClass: 'bg-slate-100 text-slate-800 ring-slate-600/20',
  },
};

const metadataJsonPreview = JSON.stringify(
  { [String(DISASTERFUND_TEST_METADATA_LABEL)]: DISASTERFUND_TEST_METADATA },
  null,
  2,
);

const metadataCheck = validateCardanoMetadata(DISASTERFUND_TEST_METADATA);

/**
 * Milestone 2B: Preprod Metadata-Only Test Transaction Panel.
 * Restricted strictly to the authenticated NGO Dashboard Settings page.
 */
export function MetadataTestTxPanel() {
  const { connected, wallet } = useWallet();

  const [snapshot, setSnapshot] = useState<CardanoWalletSnapshot | null>(null);
  const [syncingWallet, setSyncingWallet] = useState(false);

  const [lifecycleStatus, setLifecycleStatus] = useState<TxLifecycleStatus>('idle');
  const [builtTx, setBuiltTx] = useState<BuiltMetadataTestTx | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [verification, setVerification] = useState<PreprodTxVerificationResult | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [missingSecretNotice, setMissingSecretNotice] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  // Sync wallet address & network status cleanly whenever Mesh wallet state changes.
  useEffect(() => {
    let active = true;

    if (!connected || !wallet) {
      setSnapshot(null);
      setBuiltTx(null);
      setTxHash(null);
      setVerification(null);
      setLifecycleStatus('idle');
      setActionError(null);
      setMissingSecretNotice(null);
      setStatusNotice(null);
      return;
    }

    setSyncingWallet(true);
    readConnectedWalletDetails(wallet)
      .then((nextSnapshot) => {
        if (!active) return;
        setSnapshot(nextSnapshot);
      })
      .catch((err) => {
        if (!active) return;
        setSnapshot(null);
        setActionError(formatWalletError(err));
      })
      .finally(() => {
        if (active) setSyncingWallet(false);
      });

    return () => {
      active = false;
    };
  }, [connected, wallet]);

  const isTestnetReady = Boolean(
    connected && wallet && snapshot?.network.isAllowedForPreprod,
  );
  const isBusy =
    lifecycleStatus === 'building' ||
    lifecycleStatus === 'awaiting_signature' ||
    lifecycleStatus === 'signed' ||
    verifyingChain;

  const canSignAndSubmit =
    isTestnetReady &&
    Boolean(builtTx) &&
    (lifecycleStatus === 'built' || lifecycleStatus === 'cancelled') &&
    !isBusy;

  const handleBuildTransaction = async () => {
    if (!connected || !wallet || !snapshot?.network.isAllowedForPreprod) {
      setActionError(
        'Connect an Eternl wallet on Cardano Testnet (Preprod expected) before building a test transaction.',
      );
      return;
    }

    setActionError(null);
    setMissingSecretNotice(null);
    setStatusNotice(null);
    setTxHash(null);
    setVerification(null);
    setBuiltTx(null);
    setLifecycleStatus('building');

    try {
      const protocolParams = await fetchPreprodProtocolParameters();
      const built = await buildMetadataOnlyTestTx({
        wallet,
        protocolParams,
        onStatusChange: setLifecycleStatus,
      });
      setBuiltTx(built);
      setStatusNotice(
        'Unsigned transaction built locally. Nothing has been signed or broadcast yet — review details below before approving in Eternl.',
      );
    } catch (err) {
      setLifecycleStatus('failed');
      setActionError(err instanceof Error ? err.message : 'Failed to build test transaction.');
    }
  };

  const handleSignAndSubmit = async () => {
    if (!connected || !wallet || !builtTx) {
      return;
    }

    setActionError(null);
    setStatusNotice(null);

    try {
      const result = await signAndSubmitTestTx({
        wallet,
        unsignedTxHex: builtTx.unsignedTxHex,
        onStatusChange: setLifecycleStatus,
      });

      if (result.status === 'cancelled') {
        setStatusNotice(result.message);
        return;
      }

      if (result.txHash) {
        setTxHash(result.txHash);
        setStatusNotice(result.message);
      }
    } catch (err) {
      setLifecycleStatus('failed');
      setActionError(
        err instanceof Error ? err.message : 'Failed to sign or submit test transaction.',
      );
    }
  };

  const handleCheckConfirmation = async () => {
    if (!txHash) return;

    setVerifyingChain(true);
    setActionError(null);
    setMissingSecretNotice(null);

    try {
      const result = await verifyPreprodTxConfirmation(txHash);
      setVerification(result);
      setLifecycleStatus(result.status);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to query Preprod confirmation status right now.',
      );
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleCopyHash = async () => {
    if (!txHash) return;
    try {
      await navigator.clipboard.writeText(txHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Clipboard may be blocked cleanly in non-HTTPS contexts
    }
  };

  const handleReset = () => {
    setBuiltTx(null);
    setTxHash(null);
    setVerification(null);
    setLifecycleStatus('idle');
    setActionError(null);
    setMissingSecretNotice(null);
    setStatusNotice(null);
  };

  const statusMeta = LIFECYCLE_META[lifecycleStatus];
  const explorerUrl = txHash ? getCardanoScanPreprodTxUrl(txHash) : null;

  return (
    <section
      aria-label="Cardano Preprod Metadata Test Transaction"
      className="surface-card rounded-xl p-6 space-y-5"
    >
      {/* Header + Explicit Lifecycle Badge */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-white">
            <FileCode2 className="h-5 w-5" aria-hidden={true} />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Metadata-Only Preprod Test Transaction
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              Builds and submits a harmless CIP-10 private-use metadata transaction back to your own wallet on Cardano Preprod. No external ADA transfer, smart contract, token mint, or campaign data is included.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset self-start ${statusMeta.badgeClass}`}
        >
          {(lifecycleStatus === 'building' ||
            lifecycleStatus === 'awaiting_signature' ||
            lifecycleStatus === 'signed' ||
            verifyingChain) && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
          )}
          {lifecycleStatus === 'confirmed' && (
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden={true} />
          )}
          {lifecycleStatus === 'failed' && (
            <XCircle className="h-3.5 w-3.5" aria-hidden={true} />
          )}
          <span>{statusMeta.label}</span>
        </span>
      </div>

      {/* Wallet Readiness & Network Expectation Bar */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Wallet Connection Status
          </p>
          <p className="mt-1 text-sm font-bold text-[#0B1F3A]">
            {connected
              ? syncingWallet
                ? 'Reading Eternl...'
                : 'Connected (Eternl)'
              : 'Disconnected'}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 ${
            snapshot?.network.isAllowedForPreprod
              ? 'border-emerald-200 bg-emerald-50/60'
              : connected
                ? 'border-red-200 bg-red-50/70'
                : 'border-slate-200/80 bg-[#F8F9FA]'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Network Check
          </p>
          <p
            className={`mt-1 text-xs font-bold ${
              snapshot?.network.isAllowedForPreprod
                ? 'text-emerald-900'
                : connected
                  ? 'text-red-900'
                  : 'text-slate-700'
            }`}
          >
            {snapshot?.network.isAllowedForPreprod
              ? 'Testnet detected | Preprod expected'
              : connected
                ? snapshot?.network.label || 'Unsupported / Mainnet blocked'
                : 'Connect wallet to check network'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Shortened Wallet Address
          </p>
          <p className="mt-1 font-mono text-xs font-bold text-[#0B1F3A] truncate">
            {snapshot?.shortAddress || 'Not connected'}
          </p>
        </div>
      </div>

      {/* Temporary Label Notice + Test Metadata Payload Summary */}
      <div className="rounded-xl border border-slate-200/90 bg-[#F8F9FA] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#0B1F3A]">
              Test Metadata Payload (CIP-10 Label {DISASTERFUND_TEST_METADATA_LABEL})
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Temporary project-specific label from the CIP-10 private-use range (NOT label 674 or 1968, and not a globally registered DisasterFund standard).
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
              metadataCheck.valid
                ? 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
                : 'bg-red-50 text-red-800 ring-red-600/20'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden={true} />
            <span>{metadataCheck.valid ? 'Metadata Valid (<= 64B UTF-8)' : 'Metadata Invalid'}</span>
          </span>
        </div>

        <pre className="overflow-x-auto rounded-lg bg-[#0B1F3A] p-3 text-[11px] font-mono text-slate-100 leading-relaxed">
          {metadataJsonPreview}
        </pre>
      </div>

      {/* Provider Prerequisite Alert */}
      {missingSecretNotice && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
          <div className="space-y-1">
            <p className="font-bold">Supabase Edge Function Provider Notice</p>
            <p className="leading-relaxed">{missingSecretNotice}</p>
            <p className="text-[11px] text-amber-900">
              Verify that the <code className="font-mono font-semibold">cardano-preprod</code> Koios proxy Edge Function is deployed and reachable.
            </p>
          </div>
        </div>
      )}

      {/* General Error Banner */}
      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
          <div className="space-y-1">
            <p className="font-semibold">Transaction Error</p>
            <p className="leading-relaxed">{actionError}</p>
          </div>
        </div>
      )}

      {/* Non-error Status Note */}
      {statusNotice && !actionError && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 leading-relaxed">
          {statusNotice}
        </div>
      )}

      {/* Built Transaction Summary (Estimated Fee & Size) */}
      {builtTx && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#0B1F3A]">
              Unsigned Transaction Inspection Summary
            </p>
            <span className="text-[11px] font-medium text-slate-600">
              Preprod Epoch {builtTx.epoch} · {builtTx.inputCount} wallet UTxO(s)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-blue-100 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Transaction Fee (Finalized CBOR)
              </p>
              <p
                data-testid="tx-final-cbor-fee-ada"
                className="mt-1 font-mono text-sm font-bold text-[#0B1F3A] tabular-nums"
              >
                {builtTx.finalFeeAda}
              </p>
              <p
                data-testid="tx-final-cbor-fee-lovelace"
                className="text-[11px] font-mono text-slate-600"
              >
                {builtTx.finalFeeLovelace} lovelace
              </p>
              <p className="mt-1 text-[10px] text-slate-500">
                Preliminary builder estimate: {builtTx.preliminaryFeeEstimateLovelace} lovelace
              </p>
            </div>

            <div className="rounded-lg border border-blue-100 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Serialized Tx Size
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-[#0B1F3A] tabular-nums">
                {builtTx.txSizeBytes} bytes
              </p>
              <p className="text-[11px] text-slate-500">
                Max limit: {builtTx.maxTxSizeBytes.toLocaleString('en-US')} bytes
              </p>
            </div>

            <div className="rounded-lg border border-blue-100 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Output Destination
              </p>
              <p className="mt-1 text-xs font-bold text-emerald-900">
                {builtTx.outputCount} output · Change returned to self
              </p>
              <p className="text-[11px] text-slate-500">
                0 ADA sent externally
              </p>
            </div>
          </div>

          <p className="text-[11px] text-slate-600">
            Clicking <strong>Sign &amp; Submit via Eternl</strong> will open the Eternl extension popup so you can inspect and approve this transaction before anything is sent to Cardano Preprod.
          </p>
        </div>
      )}

      {/* Action Buttons: Explicitly Split Build vs Sign & Submit */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleBuildTransaction}
          disabled={!isTestnetReady || isBusy}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-xs font-semibold text-white hover:bg-[#132C4E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {lifecycleStatus === 'building' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
          ) : (
            <Hammer className="h-4 w-4" aria-hidden={true} />
          )}
          <span>Build Test Transaction</span>
        </button>

        <button
          type="button"
          onClick={handleSignAndSubmit}
          disabled={!canSignAndSubmit}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B3B2E] px-4 text-xs font-semibold text-white hover:bg-[#082C22] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {lifecycleStatus === 'awaiting_signature' || lifecycleStatus === 'signed' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
          ) : (
            <Send className="h-4 w-4" aria-hidden={true} />
          )}
          <span>Sign &amp; Submit via Eternl</span>
        </button>

        {(builtTx || txHash || lifecycleStatus === 'failed' || lifecycleStatus === 'cancelled') && (
          <button
            type="button"
            onClick={handleReset}
            disabled={isBusy}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            Reset
          </button>
        )}
      </div>

      {/* Post-Submission Verification Panel */}
      {txHash && (
        <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#0B1F3A]" aria-hidden={true} />
              <p className="text-xs font-bold text-[#0B1F3A]">
                Submitted Transaction &amp; On-Chain Confirmation Check
              </p>
            </div>

            {explorerUrl && (
              <a
                href={explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B3B2E] hover:underline"
              >
                <span>View on CardanoScan Preprod</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <code className="font-mono text-[11px] text-slate-800 break-all">
              {txHash}
            </code>
            <button
              type="button"
              onClick={handleCopyHash}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedHash ? (
                <>
                  <Check className="h-3 w-3 text-emerald-700" aria-hidden={true} />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden={true} />
                  <span>Copy Hash</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCheckConfirmation}
              disabled={verifyingChain}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${verifyingChain ? 'animate-spin' : ''}`}
                aria-hidden={true}
              />
              <span>Check Confirmation Status</span>
            </button>

            {verification ? (
              <div className="text-xs text-slate-700 space-y-0.5 text-right">
                <p className="font-semibold">
                  {verification.status === 'confirmed'
                    ? `Confirmed (${verification.confirmations} confirmation${verification.confirmations === 1 ? '' : 's'})`
                    : verification.status === 'confirming'
                      ? `Indexed on-chain (${verification.confirmations}/${verification.confirmationThreshold} confirmations)`
                      : 'Pending in mempool (not yet indexed in a Preprod block)'}
                </p>
                {verification.blockHeight !== null && (
                  <p className="text-[11px] text-slate-500">
                    Block #{verification.blockHeight.toLocaleString('en-US')}
                    {verification.blockTimeUnix !== null
                      ? ` · Block time: ${new Date(verification.blockTimeUnix * 1000).toUTCString()}`
                      : ''}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Lifecycle: <span className="font-semibold">{statusMeta.label}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Lifecycle Legend */}
      <div className="rounded-xl bg-[#F6F7F9] p-4 ring-1 ring-inset ring-slate-900/[0.05] space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          Explicit Transaction Lifecycle States
        </p>
        <p className="text-[11px] text-slate-600 leading-relaxed">
          {statusMeta.description}
        </p>
        <p className="text-[11px] font-mono text-slate-500">
          States: building → built → awaiting_signature → signed → submitted → confirming → confirmed · cancelled / failed
        </p>
      </div>
    </section>
  );
}
