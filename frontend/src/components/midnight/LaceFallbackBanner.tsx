import React from 'react';
import type { MidnightExecutionMode } from '../../services/midnight/laceAssistedPocService';

interface LaceFallbackBannerProps {
  executionMode: MidnightExecutionMode;
  laceConnected: boolean;
  laceAddress?: string | null;
  operationPending: boolean;
  onConnectLace: () => void;
  onContinueWithLace: () => void;
  onWaitForBackend: () => void;
}

/**
 * Phase 4 UX fallback banner:
 * - Hidden when `executionMode === 'backend-automated'` (retains wallet-free flow).
 * - Shown when `executionMode === 'lace-assisted'` (`blockchainReady=false`, `provingReady=true`).
 * - Prevents provider switching while an operation is pending.
 */
export const LaceFallbackBanner: React.FC<LaceFallbackBannerProps> = ({
  executionMode,
  laceConnected,
  laceAddress,
  operationPending,
  onConnectLace,
  onContinueWithLace,
  onWaitForBackend,
}) => {
  if (executionMode === 'backend-automated') {
    return null;
  }

  if (executionMode === 'unavailable') {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
        Midnight transaction and proving services are currently unavailable. Please try again shortly.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
      <div className="text-xs font-medium text-amber-950">
        Automatic transaction service is synchronizing. Continue using Lace Wallet or wait for automatic recovery.
      </div>
      {laceConnected && laceAddress && (
        <div className="text-[11px] font-mono text-amber-900">
          Connected Lace Wallet: {laceAddress}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!laceConnected ? (
          <button
            type="button"
            disabled={operationPending}
            onClick={onConnectLace}
            className="rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092e24] disabled:opacity-50"
          >
            Connect Lace
          </button>
        ) : (
          <button
            type="button"
            disabled={operationPending}
            onClick={onContinueWithLace}
            className="rounded-lg bg-[#0B3B2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092e24] disabled:opacity-50"
          >
            {operationPending ? 'Operation In Progress...' : 'Continue with Lace'}
          </button>
        )}
        <button
          type="button"
          disabled={operationPending}
          onClick={onWaitForBackend}
          className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
        >
          Wait
        </button>
      </div>
    </div>
  );
};
