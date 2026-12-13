import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '@meshsdk/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Plug,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  CardanoWalletSnapshot,
  WalletConnectionStatus,
} from '../../types/cardano';
import {
  detectEternlWallet,
  formatWalletError,
  readConnectedWalletDetails,
} from '../../services/cardano/walletService';

/**
 * Eternl Preprod Wallet Connection component (Milestone 1).
 * Restricted to the authenticated NGO Dashboard Settings view.
 * Performs detection, connection, read-only address/network/balance inspection,
 * and clean disconnection without creating or signing transactions.
 */
export function WalletConnect() {
  const { connected, connecting, wallet, connect, disconnect, error } = useWallet();

  const [eternlDetection, setEternlDetection] = useState(() => detectEternlWallet());
  const [snapshot, setSnapshot] = useState<CardanoWalletSnapshot | null>(null);
  const [syncingDetails, setSyncingDetails] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [userInitiatedConnect, setUserInitiatedConnect] = useState(false);

  const connectLockRef = useRef(false);

  const refreshDetection = useCallback(() => {
    setEternlDetection(detectEternlWallet());
  }, []);

  const syncWalletSnapshot = useCallback(async () => {
    if (!connected || !wallet) {
      return;
    }
    setSyncingDetails(true);
    setLocalError(null);
    try {
      const nextSnapshot = await readConnectedWalletDetails(wallet);
      setSnapshot(nextSnapshot);
    } catch (err) {
      setSnapshot(null);
      setLocalError(formatWalletError(err));
    } finally {
      setSyncingDetails(false);
    }
  }, [connected, wallet]);

  // Re-check Eternl injection on mount and when the browser tab regains focus
  useEffect(() => {
    refreshDetection();
    const timer = window.setTimeout(refreshDetection, 350);
    window.addEventListener('focus', refreshDetection);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshDetection);
    };
  }, [refreshDetection]);

  // Sync wallet address, network ID, and ADA balance once connected
  useEffect(() => {
    if (connected && wallet && typeof wallet.getNetworkId === 'function') {
      syncWalletSnapshot();
    } else if (!connected) {
      setSnapshot(null);
      setCopied(false);
    }
  }, [connected, wallet, syncWalletSnapshot]);

  // Surface errors emitted by Mesh WalletContext only after a user connect action
  useEffect(() => {
    if (error && userInitiatedConnect && !connected) {
      setLocalError(formatWalletError(error));
      setUserInitiatedConnect(false);
    }
  }, [error, userInitiatedConnect, connected]);

  const handleConnectEternl = async () => {
    if (connecting || syncingDetails || connectLockRef.current) {
      return;
    }

    const latestDetection = detectEternlWallet();
    setEternlDetection(latestDetection);

    if (!latestDetection.installed) {
      setLocalError(
        'Eternl wallet extension was not detected in this browser. Install Eternl, enable DApp Connector access, and click Re-check Extension.',
      );
      return;
    }

    connectLockRef.current = true;
    setLocalError(null);
    setUserInitiatedConnect(true);

    try {
      await connect(latestDetection.wallet?.id || 'eternl', false);
    } catch (err) {
      setLocalError(formatWalletError(err));
    } finally {
      connectLockRef.current = false;
    }
  };

  const handleDisconnect = () => {
    setUserInitiatedConnect(false);
    setLocalError(null);
    setSnapshot(null);
    setCopied(false);
    disconnect();
  };

  const handleCopyAddress = async () => {
    if (!snapshot?.address || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(snapshot.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setLocalError('Could not copy address to clipboard.');
    }
  };

  const derivedStatus: WalletConnectionStatus = (() => {
    if (connecting || syncingDetails) return 'connecting';
    if (localError) return 'error';
    if (connected && snapshot) {
      return snapshot.network.isAllowedForPreprod ? 'connected' : 'wrong-network';
    }
    if (connected) return 'connected';
    return 'disconnected';
  })();

  const statusBadge = (() => {
    switch (derivedStatus) {
      case 'connecting':
        return {
          label: 'Connecting...',
          classes: 'bg-sky-50 text-sky-900 ring-1 ring-inset ring-sky-900/15',
        };
      case 'connected':
        return {
          label: 'Connected · Preprod / Testnet',
          classes: 'bg-emerald-50 text-[#0B3B2E] ring-1 ring-inset ring-emerald-900/15',
        };
      case 'wrong-network':
        return {
          label: 'Wrong Network',
          classes: 'bg-red-50 text-red-800 ring-1 ring-inset ring-red-900/15',
        };
      case 'error':
        return {
          label: 'Connection Error',
          classes: 'bg-red-50 text-red-800 ring-1 ring-inset ring-red-900/15',
        };
      default:
        return eternlDetection.installed
          ? {
              label: 'Disconnected · Eternl Detected',
              classes: 'bg-slate-100 text-slate-800 ring-1 ring-inset ring-slate-900/10',
            }
          : {
              label: 'Disconnected · Eternl Not Detected',
              classes: 'bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-900/15',
            };
    }
  })();

  return (
    <section
      aria-labelledby="cardano-wallet-heading"
      className="surface-card rounded-xl p-6 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-emerald-300">
            <Wallet className="h-5 w-5" aria-hidden={true} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="cardano-wallet-heading"
                className="font-display text-base font-bold text-[#0B1F3A]"
              >
                Cardano Preprod Wallet (Eternl)
              </h3>
              <span
                data-testid="cardano-wallet-status-badge"
                className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.classes}`}
              >
                {statusBadge.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Read-only CIP-30 detection, Preprod network verification, and address/balance inspection
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={connected ? () => syncWalletSnapshot() : refreshDetection}
          disabled={connecting || syncingDetails}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors self-start"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${syncingDetails ? 'animate-spin' : ''}`}
            aria-hidden={true}
          />
          <span>{connected ? 'Refresh Wallet' : 'Re-check Extension'}</span>
        </button>
      </div>

      {/* Wrong Network Warning (e.g., Mainnet ID 1) */}
      {derivedStatus === 'wrong-network' && snapshot && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/90 p-4 text-xs text-red-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
            <div className="space-y-1">
              <p className="font-bold text-red-950">
                Unsupported Network Detected: {snapshot.network.label}
              </p>
              <p className="leading-relaxed">
                {snapshot.network.details} Do not use Cardano Mainnet during development. Open Eternl, switch your account network to <strong>Preprod</strong>, and click <strong>Refresh Wallet</strong> or disconnect below.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Connection Error Alert */}
      {localError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/90 p-4 text-xs text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <XCircle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden={true} />
            <p className="font-medium leading-relaxed">{localError}</p>
          </div>
        </div>
      )}

      {/* Body: Disconnected vs Connected */}
      {!connected ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              {eternlDetection.wallet?.icon ? (
                <img
                  src={eternlDetection.wallet.icon}
                  alt="Eternl wallet icon"
                  className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#0B1F3A]">
                  <Plug className="h-4 w-4" aria-hidden={true} />
                </div>
              )}
              <div>
                <p className="text-sm font-bold text-[#0B1F3A]">
                  {eternlDetection.installed
                    ? 'Eternl Extension Detected'
                    : 'Eternl Extension Not Detected'}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                  {eternlDetection.installed
                    ? `Eternl CIP-30 API${eternlDetection.wallet?.version ? ` (v${eternlDetection.wallet.version})` : ''} is ready. Make sure your account is set to Cardano Preprod before connecting.`
                    : 'Install the Eternl browser extension, create or restore a Preprod testnet wallet, and turn on the DApp Connector toggle in Eternl.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!eternlDetection.installed && (
                <a
                  href="https://eternl.io/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 transition-colors"
                >
                  <span>Get Eternl</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                </a>
              )}

              <button
                type="button"
                onClick={handleConnectEternl}
                disabled={connecting || syncingDetails}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#0B3B2E] px-5 text-sm font-semibold text-white shadow-xs hover:bg-[#082C22] disabled:opacity-50 transition-colors"
              >
                <Plug className="h-4 w-4" aria-hidden={true} />
                <span>{connecting ? 'Connecting in Eternl...' : 'Connect Eternl'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {snapshot ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Wallet Provider
                </p>
                <p className="mt-1.5 font-display text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                  <span>{snapshot.providerLabel}</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden={true} />
                </p>
              </div>

              <div
                className={`rounded-xl border p-4 ${
                  snapshot.network.isAllowedForPreprod
                    ? 'border-emerald-200/80 bg-emerald-50/70'
                    : 'border-red-200 bg-red-50/70'
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Network
                </p>
                <p
                  className={`mt-1.5 font-display text-sm font-bold ${
                    snapshot.network.isAllowedForPreprod
                      ? 'text-[#0B3B2E]'
                      : 'text-red-900'
                  }`}
                >
                  {snapshot.network.label}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Public Address
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-xs font-bold text-[#0B1F3A] truncate"
                    title="Full address hidden from dashboard view; use Copy to inspect"
                  >
                    {snapshot.shortAddress}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    aria-label="Copy public Cardano address"
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden={true} />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden={true} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8F9FA] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  ADA Balance
                </p>
                <p className="mt-1.5 font-mono text-base font-bold text-[#0B1F3A] tabular-nums">
                  {snapshot.balanceAda ?? 'Unavailable'}
                </p>
                {snapshot.balanceUnavailableReason && (
                  <p className="mt-1 text-[11px] text-amber-800">
                    {snapshot.balanceUnavailableReason}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-[#F8F9FA] p-4 text-xs text-slate-600">
              {syncingDetails
                ? 'Reading public address, network ID, and ADA balance from Eternl...'
                : 'Connected to Eternl, awaiting wallet metadata.'}
            </div>
          )}

          {snapshot && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {snapshot.network.details} · Synced at {snapshot.lastSyncedAt}.
            </p>
          )}

          <div className="flex items-center justify-end border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleDisconnect}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:border-red-300 hover:bg-red-50 hover:text-red-800 transition-colors"
            >
              <Unplug className="h-4 w-4" aria-hidden={true} />
              <span>Disconnect Wallet</span>
            </button>
          </div>
        </div>
      )}

      {/* Milestone 1 Safety & Privacy Notice */}
      <div className="rounded-xl bg-[#F6F7F9] p-4 ring-1 ring-inset ring-slate-900/[0.05] flex items-start gap-3">
        <ShieldCheck
          className="h-5 w-5 shrink-0 text-[#0B3B2E] mt-0.5"
          aria-hidden={true}
        />
        <div className="space-y-1 text-xs text-slate-600 leading-relaxed">
          <p className="font-semibold text-slate-900">
            Preprod Safety &amp; Security Scope
          </p>
          <p>
            This connection only reads your wallet&apos;s public Bech32 address, network ID, and ADA balance inside your browser. DisasterFund never asks for seed phrases or private keys, does not store wallet keys, and does not treat a connected wallet as proof of NGO identity.
          </p>
        </div>
      </div>
    </section>
  );
}
