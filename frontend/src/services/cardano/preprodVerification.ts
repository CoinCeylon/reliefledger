import type { Protocol } from '@meshsdk/common';
import type { PreprodTxVerificationResult } from '../../types/cardano';
import {
  getCardanoScanPreprodTxUrl,
  MIN_PREPROD_CONFIRMATIONS,
} from './txValidation';

export interface PreprodTxLookupResponse {
  network: 'preprod';
  found: boolean;
  tx: {
    hash: string;
    block: string | null;
    blockHeight: number | null;
    blockTime: number | null;
    slot: number | null;
    fees: string | null;
    size: number | null;
  } | null;
}

export interface PreprodBlockLookupResponse {
  network: 'preprod';
  found: boolean;
  block: {
    hash: string;
    height: number | null;
    slot: number | null;
    epoch: number | null;
    time: number | null;
    confirmations: number;
  } | null;
}

export type CardanoPreprodActionBody =
  | { action: 'protocol-parameters' }
  | { action: 'tx-info'; txHash: string }
  | { action: 'block-info'; blockHash: string };

export type EdgeFunctionInvoker = <T>(
  actionBody: CardanoPreprodActionBody,
) => Promise<T>;

export class PreprodProviderError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'PreprodProviderError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Fetches live Cardano Preprod protocol parameters via an injected Edge Function invoker.
 */
export async function fetchPreprodProtocolParametersWithInvoker(
  invokeFn: EdgeFunctionInvoker,
): Promise<Protocol> {
  const response = await invokeFn<{
    network: string;
    protocolParameters?: Protocol;
  }>({ action: 'protocol-parameters' });

  if (response.network !== 'preprod' || !response.protocolParameters) {
    throw new PreprodProviderError(
      'Preprod protocol parameters response was missing expected fields.',
    );
  }

  return response.protocolParameters;
}

export async function fetchPreprodTxInfoWithInvoker(
  txHash: string,
  invokeFn: EdgeFunctionInvoker,
): Promise<PreprodTxLookupResponse> {
  return invokeFn<PreprodTxLookupResponse>({
    action: 'tx-info',
    txHash: txHash.trim().toLowerCase(),
  });
}

export async function fetchPreprodBlockInfoWithInvoker(
  blockHash: string,
  invokeFn: EdgeFunctionInvoker,
): Promise<PreprodBlockLookupResponse> {
  return invokeFn<PreprodBlockLookupResponse>({
    action: 'block-info',
    blockHash: blockHash.trim().toLowerCase(),
  });
}

/**
 * Pure verification mapper turning indexed tx + block lookup responses into an explicit
 * Preprod confirmation status (`submitted`, `confirming`, or `confirmed`).
 */
export function evaluatePreprodTxConfirmation(
  txHash: string,
  txResponse: PreprodTxLookupResponse,
  blockResponse: PreprodBlockLookupResponse | null,
  confirmationThreshold: number = MIN_PREPROD_CONFIRMATIONS,
): PreprodTxVerificationResult {
  const cleanHash = txHash.trim().toLowerCase();
  const explorerUrl = getCardanoScanPreprodTxUrl(cleanHash);

  if (!txResponse.found || !txResponse.tx) {
    return {
      status: 'submitted',
      txHash: cleanHash,
      foundOnChain: false,
      blockHash: null,
      blockHeight: null,
      blockTimeUnix: null,
      confirmations: 0,
      confirmationThreshold,
      explorerUrl,
    };
  }

  const blockHash = txResponse.tx.block;
  const block = blockResponse?.found ? blockResponse.block : null;
  const confirmations = block ? block.confirmations : 0;

  const blockHeight =
    block && block.height !== null ? block.height : txResponse.tx.blockHeight;

  // Authoritative block time comes only from Koios Preprod's block/tx index, never client Date.now().
  const blockTimeUnix =
    block && block.time !== null ? block.time : txResponse.tx.blockTime;

  const isConfirmed = Boolean(blockHash) && confirmations >= confirmationThreshold;

  return {
    status: isConfirmed ? 'confirmed' : 'confirming',
    txHash: cleanHash,
    foundOnChain: true,
    blockHash,
    blockHeight,
    blockTimeUnix,
    confirmations,
    confirmationThreshold,
    explorerUrl,
  };
}

/**
 * Queries Preprod transaction & block state using the supplied invoker and determines
 * whether the transaction is still unindexed (`submitted`), `confirming`, or `confirmed`.
 */
export async function verifyPreprodTxConfirmationWithInvoker(
  txHash: string,
  invokeFn: EdgeFunctionInvoker,
  confirmationThreshold: number = MIN_PREPROD_CONFIRMATIONS,
): Promise<PreprodTxVerificationResult> {
  const txLookup = await fetchPreprodTxInfoWithInvoker(txHash, invokeFn);

  if (!txLookup.found || !txLookup.tx || !txLookup.tx.block) {
    return evaluatePreprodTxConfirmation(txHash, txLookup, null, confirmationThreshold);
  }

  const blockLookup = await fetchPreprodBlockInfoWithInvoker(txLookup.tx.block, invokeFn);
  return evaluatePreprodTxConfirmation(txHash, txLookup, blockLookup, confirmationThreshold);
}
