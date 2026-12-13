import {
  fetchIndexerTxWithRaw,
  inspectContractCallsFromTxHex,
  type IndexerTxRecord,
  type OperationKind,
} from './lace-assisted-poc.js';

export type ProviderMode = 'backend-automated' | 'lace-assisted';
export type DurableReservationStatus = 'reserved' | 'submitted' | 'confirmed' | 'expired' | 'failed';

export interface DurableReservationRow {
  id: string;
  operation: OperationKind;
  provider_mode: ProviderMode;
  campaign_id: string;
  organization_id: string;
  commitment_hex: string;
  expected_contract_address: string;
  expected_entry_point: 'registerBeneficiary' | 'claimAid';
  call_fingerprint: string | null;
  status: DurableReservationStatus;
  tx_identifier: string | null;
  tx_hash: string | null;
  created_at: string;
  expires_at: string;
  confirmed_at: string | null;
}

export interface SupabaseReservationRest {
  url: string;
  serviceKey: string;
}

export class DurableMidnightReservationStore {
  constructor(private readonly cfg: SupabaseReservationRest) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<{ status: number; data: T }> {
    const root = this.cfg.url.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
    const res = await fetch(`${root}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: this.cfg.serviceKey,
        Authorization: `Bearer ${this.cfg.serviceKey}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data: data as T };
  }

  async sweepExpired(nowIso = new Date().toISOString()): Promise<void> {
    // Only expire unsubmitted 'reserved' rows; 'submitted' rows remain reconcilable!
    await this.request(
      `midnight_operation_reservations?status=eq.reserved&expires_at=lt.${encodeURIComponent(nowIso)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'expired' }),
      },
    );
  }

  async createReservation(input: {
    operation: OperationKind;
    providerMode: ProviderMode;
    campaignId: string;
    organizationId: string;
    commitmentHex: string;
    expectedContractAddress: string;
    expectedEntryPoint: 'registerBeneficiary' | 'claimAid';
    callFingerprint: string | null;
    ttlMs?: number;
  }): Promise<DurableReservationRow> {
    await this.sweepExpired();
    const expiresAt = new Date(Date.now() + (input.ttlMs ?? 10 * 60_000)).toISOString();

    const { status, data } = await this.request<DurableReservationRow[] | { message?: string; code?: string }>(
      'midnight_operation_reservations',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          operation: input.operation,
          provider_mode: input.providerMode,
          campaign_id: input.campaignId,
          organization_id: input.organizationId,
          commitment_hex: input.commitmentHex,
          expected_contract_address: input.expectedContractAddress.toLowerCase(),
          expected_entry_point: input.expectedEntryPoint,
          call_fingerprint: input.callFingerprint,
          status: 'reserved',
          expires_at: expiresAt,
        }),
      },
    );

    if (status === 409 || (data as any)?.code === '23505') {
      throw Object.assign(
        new Error(`An active or confirmed "${input.operation}" operation already exists for this commitment.`),
        { statusCode: 409 },
      );
    }
    if (status < 200 || status >= 300 || !Array.isArray(data) || !data[0]) {
      throw Object.assign(
        new Error((data as any)?.message || 'Failed to create durable Midnight operation reservation.'),
        { statusCode: 500 },
      );
    }
    return data[0];
  }

  async markSubmitted(operationId: string, txIdentifier: string): Promise<void> {
    const clean = txIdentifier.trim().toLowerCase();
    await this.request(
      `midnight_operation_reservations?id=eq.${encodeURIComponent(operationId)}&status=in.(reserved,expired)`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'submitted',
          tx_identifier: clean,
        }),
      },
    );
  }

  async markFailed(operationId: string): Promise<void> {
    await this.request(
      `midnight_operation_reservations?id=eq.${encodeURIComponent(operationId)}&status=in.(reserved,submitted)`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'failed' }),
      },
    );
  }

  async reconcileTransaction(input: {
    operationId: string;
    txIdentifier: string;
    fetchTx?: (identifier: string) => Promise<IndexerTxRecord | null>;
  }): Promise<{
    ok: boolean;
    idempotent: boolean;
    statusCode: number;
    error?: string;
    reservation?: DurableReservationRow;
    txHash?: string;
  }> {
    const cleanId = input.txIdentifier.trim().toLowerCase();
    if (!/^[0-9a-f]{64,128}$/.test(cleanId)) {
      return { ok: false, idempotent: false, statusCode: 400, error: 'Invalid transaction identifier format.' };
    }

    const { status: getStatus, data: rows } = await this.request<DurableReservationRow[]>(
      `midnight_operation_reservations?id=eq.${encodeURIComponent(input.operationId)}&limit=1`,
    );
    if (getStatus < 200 || getStatus >= 300 || !Array.isArray(rows) || !rows[0]) {
      return { ok: false, idempotent: false, statusCode: 404, error: 'Operation reservation not found.' };
    }
    const reservation = rows[0];

    if (reservation.status === 'confirmed') {
      if (reservation.tx_identifier === cleanId || reservation.tx_hash === cleanId) {
        return {
          ok: true,
          idempotent: true,
          statusCode: 200,
          reservation,
          txHash: reservation.tx_hash ?? cleanId,
        };
      }
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Reservation was already confirmed with a different transaction.',
      };
    }

    // Record submitted tx_identifier immediately so even if expired, an already-submitted tx is not lost
    if (reservation.status === 'reserved' || reservation.status === 'expired') {
      await this.markSubmitted(reservation.id, cleanId);
    }

    const fetcher = input.fetchTx ?? ((id) => fetchIndexerTxWithRaw(id));
    const txRecord = await fetcher(cleanId);
    if (!txRecord) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 404,
        error: 'Transaction not yet found on Midnight Preview indexer.',
      };
    }

    const txResultStatus = txRecord.transactionResult?.status?.toUpperCase();
    if (txResultStatus && txResultStatus !== 'SUCCESS') {
      await this.markFailed(reservation.id);
      return {
        ok: false,
        idempotent: false,
        statusCode: 422,
        error: `Transaction failed on-chain with status ${txResultStatus}.`,
      };
    }

    if (!txRecord.raw) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 502,
        error: 'Indexer did not return raw transaction bytes for ContractCall verification.',
      };
    }

    const inspected = inspectContractCallsFromTxHex(txRecord.raw, 'binding');
    const matchingCall = inspected.contractCalls.find(
      (c) =>
        c.address === reservation.expected_contract_address.toLowerCase() &&
        c.entryPoint === reservation.expected_entry_point &&
        (!reservation.call_fingerprint || c.fingerprint === reservation.call_fingerprint),
    );
    if (!matchingCall) {
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Confirmed transaction does not match the reserved contract call, campaign, or commitment.',
      };
    }

    const txHash = (txRecord.hash || cleanId).toLowerCase();
    const { status: patchStatus, data: updated } = await this.request<DurableReservationRow[] | { code?: string }>(
      `midnight_operation_reservations?id=eq.${encodeURIComponent(reservation.id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: 'confirmed',
          tx_identifier: cleanId,
          tx_hash: txHash,
          confirmed_at: new Date().toISOString(),
        }),
      },
    );

    if (patchStatus === 409 || (updated as any)?.code === '23505') {
      return {
        ok: false,
        idempotent: false,
        statusCode: 409,
        error: 'Transaction has already been reconciled to another operation.',
      };
    }
    if (patchStatus < 200 || patchStatus >= 300 || !Array.isArray(updated) || !updated[0]) {
      return { ok: false, idempotent: false, statusCode: 500, error: 'Failed to persist confirmed reservation.' };
    }

    return {
      ok: true,
      idempotent: false,
      statusCode: 200,
      reservation: updated[0],
      txHash,
    };
  }
}
