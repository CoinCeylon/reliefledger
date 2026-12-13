import { createHash, randomUUID } from 'node:crypto';
import { submitCallTx, createUnprovenCallTx } from '@midnightntwrk/midnight-js-contracts';
import { Transaction } from '@midnightntwrk/midnight-js-protocol/v9';
import { indexerPublicDataProvider } from '@midnightntwrk/midnight-js-indexer-public-data-provider';
import { httpClientProofProvider } from '@midnightntwrk/midnight-js-http-client-proof-provider';
import { NodeZkConfigProvider } from '@midnightntwrk/midnight-js-node-zk-config-provider';
import { levelPrivateStateProvider } from '@midnightntwrk/midnight-js-level-private-state-provider';
import { type MidnightProviders } from '@midnightntwrk/midnight-js-types';
import { type NetworkConfig } from '../config.js';
import { type EligibilityCircuits } from '../providers.js';

export const PREVIEW_GRAPHQL_INDEXER = 'https://indexer.preview.midnight.network/api/v4/graphql';

export interface WalletPublicKeys {
  coinPublicKey: string;
  encryptionPublicKey: string;
}

export interface ContractCallSummary {
  address: string;
  entryPoint: string;
  communicationCommitment: string;
  fingerprint: string;
}

export interface PreBindingTxResult {
  preBindingTxHex: string;
  preBindingIdentifiers: string[];
  contractCalls: ContractCallSummary[];
  primaryCallFingerprint: string;
}

export type OperationKind = 'register' | 'claim';
export type ReservationStatus = 'reserved' | 'confirmed' | 'expired' | 'failed';

export interface OperationReservation {
  operationId: string;
  operation: OperationKind;
  campaignId: string;
  organizationId: string;
  commitmentHex: string;
  expectedContractAddress: string;
  expectedEntryPoint: 'registerBeneficiary' | 'claimAid';
  callFingerprint: string;
  status: ReservationStatus;
  createdAt: number;
  expiresAt: number;
  confirmedTxHash?: string;
  confirmedTxIdentifier?: string;
  confirmedAt?: number;
}

export interface IndexerTxRecord {
  id: number | string;
  hash: string;
  raw?: string | null;
  identifiers?: string[];
  transactionResult?: {
    status?: string;
  };
  contractActions?: Array<{
    __typename?: string;
    address?: string;
    entryPoint?: string;
  }>;
}

export interface ReconcileResult {
  ok: boolean;
  idempotent: boolean;
  statusCode: number;
  error?: string;
  reservation?: OperationReservation;
  txHash?: string;
  identifiers?: string[];
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Invalid hex string');
  }
  return new Uint8Array(Buffer.from(clean, 'hex'));
}

export function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

function normalizeTranscript(transcript: any): unknown {
  if (!transcript) return null;
  return {
    version: transcript.version ?? null,
    effects: transcript.effects ?? null,
    program: transcript.program ?? null,
  };
}

/**
 * Deserializes a Midnight v9 transaction (`pre-binding` or `binding`) and computes
 * a deterministic SHA-256 fingerprint for every ContractCall action inside it.
 * Because Lace's `balanceUnsealedTransaction` only adds a fee/dust intent and
 * binds the transaction, the ContractCall's address, entryPoint,
 * communicationCommitment, guaranteedTranscript, and fallibleTranscript remain
 * invariant between `PreBinding` (server) and `Binding` (indexer `raw`).
 */
export function inspectContractCallsFromTxHex(
  txHex: string,
  stage: 'pre-binding' | 'binding',
): { identifiers: string[]; contractCalls: ContractCallSummary[] } {
  const bytes = hexToBytes(txHex);
  const tx = Transaction.deserialize('signature', 'proof', stage, bytes);
  const identifiers = Array.from(tx.identifiers()).map((id) => String(id).toLowerCase());
  const contractCalls: ContractCallSummary[] = [];

  if (tx.intents) {
    for (const [, intent] of tx.intents.entries()) {
      const actions = intent.actions ?? [];
      for (const action of actions as any[]) {
        if (action?.constructor?.name !== 'ContractCall' && !action?.entryPoint) {
          continue;
        }
        const address = String(action.address ?? '').toLowerCase();
        const entryPoint = String(action.entryPoint ?? '');
        const communicationCommitment = String(action.communicationCommitment ?? '').toLowerCase();
        const canonicalPayload = JSON.stringify({
          address,
          entryPoint,
          communicationCommitment,
          guaranteedTranscript: normalizeTranscript(action.guaranteedTranscript),
          fallibleTranscript: normalizeTranscript(action.fallibleTranscript),
        });
        const fingerprint = createHash('sha256').update(canonicalPayload).digest('hex');
        contractCalls.push({
          address,
          entryPoint,
          communicationCommitment,
          fingerprint,
        });
      }
    }
  }

  return { identifiers, contractCalls };
}

/**
 * Builds MidnightProviders capable of constructing unproven contract calls
 * and generating ZK proofs via `127.0.0.1:6300` WITHOUT a synced backend wallet
 * or backend tDUST.
 */
export function buildProvingOnlyProviders(
  zkConfigPath: string,
  config: NetworkConfig,
  walletKeys: WalletPublicKeys,
): MidnightProviders<any> {
  const zkConfigProvider = new NodeZkConfigProvider<EligibilityCircuits>(zkConfigPath);

  const readOnlyWalletProvider = {
    getCoinPublicKey: () => walletKeys.coinPublicKey as any,
    getEncryptionPublicKey: () => walletKeys.encryptionPublicKey as any,
    balanceTx: async () => {
      throw new Error('balanceTx is disabled in proving-only mode; Lace must balance and fund the transaction.');
    },
  };

  const disabledMidnightProvider = {
    submitTx: async () => {
      throw new Error('submitTx is disabled in proving-only mode; Lace must submit the balanced transaction.');
    },
  };

  return {
    privateStateProvider: levelPrivateStateProvider({
      privateStateStoreName: `disasterfund-poc-${Date.now()}`,
      privateStoragePasswordProvider: () => 'DisasterFund-PoC-Password',
      accountId: walletKeys.coinPublicKey,
    }),
    publicDataProvider: indexerPublicDataProvider(config.indexer, config.indexerWS),
    zkConfigProvider,
    proofProvider: httpClientProofProvider(config.proofServer, zkConfigProvider),
    walletProvider: readOnlyWalletProvider as any,
    config: { networkId: config.networkId, ttlSeconds: 3600 },
    midnightProvider: disabledMidnightProvider as any,
  };
}

/**
 * Constructs an unproven contract call on the server (using server-only private
 * witnesses such as `organizerSecret`), proves it with the local proof server,
 * and returns the serialized `PreBinding` hex string ready for Lace
 * `balanceUnsealedTransaction(preBindingTxHex)`.
 */
export async function proveCallToPreBindingHex(
  providers: MidnightProviders<any>,
  options: {
    compiledContract: any;
    contractAddress: string;
    privateStateId: string;
    circuitId: 'registerBeneficiary' | 'claimAid';
    args: unknown[];
  },
): Promise<PreBindingTxResult> {
  const scopedPrivateState = providers.privateStateProvider.forContract(options.contractAddress as any);
  if ((await scopedPrivateState.get(options.privateStateId)) == null) {
    await scopedPrivateState.set(options.privateStateId, {});
  }

  const unsubmitted = await createUnprovenCallTx(providers as any, {
    compiledContract: options.compiledContract,
    contractAddress: options.contractAddress,
    privateStateId: options.privateStateId,
    circuitId: options.circuitId,
    args: options.args,
  } as any);

  const unprovenTx = (unsubmitted as any).private?.unprovenTx ?? (unsubmitted as any).unprovenTx;
  const unboundTx = await providers.proofProvider.proveTx(unprovenTx);
  const preBindingTxHex = bytesToHex(unboundTx.serialize());

  // Self-verify deserialization & extract invariant ContractCall fingerprint
  const inspected = inspectContractCallsFromTxHex(preBindingTxHex, 'pre-binding');
  if (inspected.contractCalls.length === 0) {
    throw new Error('Proved PreBinding transaction contains no ContractCall actions.');
  }

  return {
    preBindingTxHex,
    preBindingIdentifiers: inspected.identifiers,
    contractCalls: inspected.contractCalls,
    primaryCallFingerprint: inspected.contractCalls[0].fingerprint,
  };
}

const INDEXER_TX_WITH_RAW_QUERY = `
  query VerifyMidnightTxWithRaw($identifier: String!) {
    transactions(offset: { identifier: $identifier }) {
      id
      hash
      raw
      contractActions {
        __typename
        address
        ... on ContractCall {
          entryPoint
        }
      }
      ... on RegularTransaction {
        identifiers
        transactionResult {
          status
        }
      }
    }
  }
`;

export async function fetchIndexerTxWithRaw(
  txIdentifier: string,
  indexerUrl = PREVIEW_GRAPHQL_INDEXER,
): Promise<IndexerTxRecord | null> {
  const clean = txIdentifier.trim().toLowerCase();
  if (!/^[0-9a-f]{64,128}$/.test(clean)) {
    return null;
  }
  const res = await fetch(indexerUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: INDEXER_TX_WITH_RAW_QUERY,
      variables: { identifier: clean },
    }),
  });
  if (!res.ok) {
    throw new Error(`Midnight indexer returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: { transactions?: IndexerTxRecord[] }; errors?: unknown[] };
  if (json.errors?.length) {
    throw new Error('Midnight indexer query failed');
  }
  return json.data?.transactions?.[0] ?? null;
}

/**
 * In-memory reservation & replay-protection store for the Lace-assisted PoC.
 * Tracks operation reservations, expiration, idempotent reconciliation, and
 * cross-provider duplicate prevention.
 */
export class LaceAssistedReservationStore {
  private readonly reservations = new Map<string, OperationReservation>();
  private readonly usedTxIdentifiers = new Set<string>();
  private readonly usedCallFingerprints = new Set<string>();

  createReservation(input: {
    operation: OperationKind;
    campaignId: string;
    organizationId: string;
    commitmentHex: string;
    expectedContractAddress: string;
    expectedEntryPoint: 'registerBeneficiary' | 'claimAid';
    callFingerprint: string;
    ttlMs?: number;
    nowMs?: number;
  }): OperationReservation {
    const now = input.nowMs ?? Date.now();
    this.sweepExpired(now);

    // Prevent concurrent active reservations or duplicate confirmed ops for the same (operation, campaign, commitment)
    for (const existing of this.reservations.values()) {
      if (
        existing.operation === input.operation &&
        existing.campaignId === input.campaignId &&
        existing.commitmentHex === input.commitmentHex &&
        (existing.status === 'reserved' || existing.status === 'confirmed')
      ) {
        const msg =
          existing.status === 'confirmed'
            ? `Operation "${input.operation}" has already been confirmed for this commitment.`
            : `An active "${input.operation}" reservation is already in progress for this commitment.`;
        throw Object.assign(new Error(msg), { statusCode: 409 });
      }
    }

    if (this.usedCallFingerprints.has(input.callFingerprint)) {
      throw Object.assign(new Error('Call fingerprint has already been used.'), { statusCode: 409 });
    }

    const reservation: OperationReservation = {
      operationId: randomUUID(),
      operation: input.operation,
      campaignId: input.campaignId,
      organizationId: input.organizationId,
      commitmentHex: input.commitmentHex,
      expectedContractAddress: input.expectedContractAddress.toLowerCase(),
      expectedEntryPoint: input.expectedEntryPoint,
      callFingerprint: input.callFingerprint,
      status: 'reserved',
      createdAt: now,
      expiresAt: now + (input.ttlMs ?? 10 * 60_000),
    };

    this.reservations.set(reservation.operationId, reservation);
    return reservation;
  }

  getReservation(operationId: string): OperationReservation | null {
    return this.reservations.get(operationId) ?? null;
  }

  hasActiveOrConfirmedClaim(campaignId: string, commitmentHex: string, nowMs = Date.now()): boolean {
    this.sweepExpired(nowMs);
    for (const r of this.reservations.values()) {
      if (
        r.operation === 'claim' &&
        r.campaignId === campaignId &&
        r.commitmentHex === commitmentHex &&
        (r.status === 'reserved' || r.status === 'confirmed')
      ) {
        return true;
      }
    }
    return false;
  }

  sweepExpired(nowMs = Date.now()): void {
    for (const r of this.reservations.values()) {
      if (r.status === 'reserved' && nowMs > r.expiresAt) {
        r.status = 'expired';
      }
    }
  }

  async reconcileTransaction(input: {
    operationId: string;
    txIdentifier: string;
    fetchTx?: (identifier: string) => Promise<IndexerTxRecord | null>;
    nowMs?: number;
  }): Promise<ReconcileResult> {
    const now = input.nowMs ?? Date.now();
    this.sweepExpired(now);

    const reservation = this.reservations.get(input.operationId);
    if (!reservation) {
      return { ok: false, idempotent: false, statusCode: 404, error: 'Operation reservation not found.' };
    }

    const cleanIdentifier = input.txIdentifier.trim().toLowerCase();
    if (!/^[0-9a-f]{64,128}$/.test(cleanIdentifier)) {
      return { ok: false, idempotent: false, statusCode: 400, error: 'Invalid transaction identifier format.' };
    }

    // Idempotent retry if the exact same reservation was already confirmed with this tx
    if (reservation.status === 'confirmed') {
      if (
        reservation.confirmedTxIdentifier === cleanIdentifier ||
        reservation.confirmedTxHash === cleanIdentifier
      ) {
        return {
          ok: true,
          idempotent: true,
          statusCode: 200,
          reservation,
          txHash: reservation.confirmedTxHash,
        };
      }
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Reservation was already confirmed with a different transaction.',
      };
    }

    if (reservation.status === 'expired') {
      return { ok: false, idempotent: false, statusCode: 410, error: 'Operation reservation has expired.' };
    }

    // Replay check before querying indexer
    if (this.usedTxIdentifiers.has(cleanIdentifier)) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Transaction identifier has already been reconciled to another operation.',
      };
    }

    const fetcher = input.fetchTx ?? ((id) => fetchIndexerTxWithRaw(id));
    const txRecord = await fetcher(cleanIdentifier);
    if (!txRecord) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 404,
        error: 'Transaction not yet found on Midnight Preview indexer.',
      };
    }

    const txStatus = txRecord.transactionResult?.status?.toUpperCase();
    if (txStatus && txStatus !== 'SUCCESS') {
      return {
        ok: false,
        idempotent: false,
        statusCode: 422,
        error: `Transaction failed on-chain with status ${txStatus}.`,
      };
    }

    const txHash = (txRecord.hash || '').toLowerCase();
    const txIdentifiers = (txRecord.identifiers ?? []).map((i) => i.toLowerCase());
    if ((txHash && this.usedTxIdentifiers.has(txHash)) || txIdentifiers.some((i) => this.usedTxIdentifiers.has(i))) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Transaction has already been reconciled to another operation.',
      };
    }

    if (!txRecord.raw) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 502,
        error: 'Indexer did not return raw transaction bytes for cryptographic call verification.',
      };
    }

    const inspected = inspectContractCallsFromTxHex(txRecord.raw, 'binding');
    const matchingCall = inspected.contractCalls.find(
      (c) =>
        c.address === reservation.expectedContractAddress &&
        c.entryPoint === reservation.expectedEntryPoint &&
        c.fingerprint === reservation.callFingerprint,
    );

    if (!matchingCall) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Confirmed transaction does not match the reserved contract call, campaign, or commitment.',
      };
    }

    reservation.status = 'confirmed';
    reservation.confirmedTxHash = txHash || cleanIdentifier;
    reservation.confirmedTxIdentifier = cleanIdentifier;
    reservation.confirmedAt = now;

    this.usedCallFingerprints.add(reservation.callFingerprint);
    this.usedTxIdentifiers.add(cleanIdentifier);
    if (txHash) this.usedTxIdentifiers.add(txHash);
    for (const id of txIdentifiers) this.usedTxIdentifiers.add(id);

    return {
      ok: true,
      idempotent: false,
      statusCode: 200,
      reservation,
      txHash: reservation.confirmedTxHash,
      identifiers: inspected.identifiers,
    };
  }
}

// Re-export submitCallTx type reference guard so unused import is avoided if needed
export { submitCallTx };
