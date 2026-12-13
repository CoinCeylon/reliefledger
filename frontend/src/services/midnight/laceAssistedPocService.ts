import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import { formatMidnightWalletError } from './midnightWalletService';

export type MidnightExecutionMode =
  | 'backend-automated'
  | 'lace-assisted'
  | 'unavailable';

export interface BackendHealthSnapshot {
  ok: boolean;
  blockchainReady?: boolean;
  provingReady?: boolean;
}

/**
 * Selects the execution provider mode:
 * - blockchainReady === true -> existing automated backend wallet
 * - blockchainReady === false && provingReady === true -> Lace-assisted funding
 * - backend unreachable / proving unavailable -> fail safely
 */
export function selectMidnightExecutionMode(
  health: BackendHealthSnapshot | null | undefined,
): MidnightExecutionMode {
  if (!health || !health.ok) {
    return 'unavailable';
  }
  if (health.blockchainReady === true) {
    return 'backend-automated';
  }
  if (health.provingReady === true) {
    return 'lace-assisted';
  }
  return 'unavailable';
}

export interface LaceAssistPrepareResponse {
  ok: true;
  operationId: string;
  expiresAt: number;
  preBindingTxHex: string;
  callFingerprint: string;
}

export interface LaceAssistReconcileResponse {
  ok: boolean;
  idempotent: boolean;
  txHash?: string;
  error?: string;
}

/**
 * Balances a server-proved `PreBinding` transaction using Lace's
 * `balanceUnsealedTransaction`, submits via `submitTransaction`, and reconciles
 * with the backend using the balanced transaction bytes (from which the server
 * extracts and verifies the transaction identifier against the Preview indexer).
 */
export async function balanceSubmitAndReconcileWithLace(input: {
  connectedApi: Pick<ConnectedAPI, 'balanceUnsealedTransaction' | 'submitTransaction'>;
  preBindingTxHex: string;
  operationId: string;
  reconcileUrl: string;
  onProgress?: (message: string) => void;
}): Promise<{ balancedTxHex: string; reconcile: LaceAssistReconcileResponse }> {
  try {
    input.onProgress?.('Waiting for Lace wallet approval to fund transaction fees...');
    const balanced = await input.connectedApi.balanceUnsealedTransaction(input.preBindingTxHex, {
      payFees: true,
    });

    input.onProgress?.('Submitting funded transaction via Lace...');
    await input.connectedApi.submitTransaction(balanced.tx);

    input.onProgress?.('Reconciling confirmed transaction with server reservation...');
    const res = await fetch(input.reconcileUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationId: input.operationId,
        balancedTxHex: balanced.tx,
      }),
    });
    const reconcile = (await res.json()) as LaceAssistReconcileResponse;
    if (!res.ok || !reconcile.ok) {
      throw new Error(reconcile.error || `Reconciliation failed with HTTP ${res.status}`);
    }

    return { balancedTxHex: balanced.tx, reconcile };
  } catch (err) {
    throw new Error(formatMidnightWalletError(err));
  }
}
