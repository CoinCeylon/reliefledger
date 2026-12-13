import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DurableMidnightReservationStore } from './supabaseReservationStore.js';
import { fetchIndexerTxWithRaw, inspectContractCallsFromTxHex } from './lace-assisted-poc.js';

const REAL_V2_CLAIM_TX = '007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b';
const REAL_V2_CONTRACT = '4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37';

describe('DurableMidnightReservationStore', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('prevents concurrent cross-provider reservations (409 on 23505)', async () => {
    globalThis.fetch = vi.fn(async (_url, init) => {
      if (init?.method === 'PATCH') {
        return new Response('[]', { status: 200 });
      }
      return new Response(JSON.stringify({ code: '23505', message: 'duplicate key value' }), {
        status: 409,
      });
    }) as any;

    const store = new DurableMidnightReservationStore({ url: 'https://example.supabase.co', serviceKey: 'srv' });
    await expect(
      store.createReservation({
        operation: 'claim',
        providerMode: 'lace-assisted',
        campaignId: '11111111-1111-4111-8111-111111111111',
        organizationId: '22222222-2222-4222-8222-222222222222',
        commitmentHex: 'aa'.repeat(32),
        expectedContractAddress: REAL_V2_CONTRACT,
        expectedEntryPoint: 'claimAid',
        callFingerprint: 'f'.repeat(64),
      }),
    ).rejects.toThrow(/already exists/);
  });

  it('reconciles an expired reservation if the submitted tx matches the exact ContractCall fingerprint', async () => {
    const realTx = await fetchIndexerTxWithRaw(REAL_V2_CLAIM_TX);
    expect(realTx?.raw).toBeTruthy();
    const inspected = inspectContractCallsFromTxHex(realTx!.raw!, 'binding');
    const call = inspected.contractCalls.find((c) => c.address === REAL_V2_CONTRACT && c.entryPoint === 'claimAid');
    expect(call).toBeDefined();

    let currentStatus = 'expired';
    globalThis.fetch = vi.fn(async (_url, init) => {
      if (!init?.method || init.method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'op-expired-submitted',
              operation: 'claim',
              provider_mode: 'lace-assisted',
              campaign_id: '11111111-1111-4111-8111-111111111111',
              organization_id: '22222222-2222-4222-8222-222222222222',
              commitment_hex: 'aa'.repeat(32),
              expected_contract_address: REAL_V2_CONTRACT,
              expected_entry_point: 'claimAid',
              call_fingerprint: call!.fingerprint,
              status: currentStatus,
              tx_identifier: null,
              tx_hash: null,
              created_at: new Date().toISOString(),
              expires_at: new Date(Date.now() - 60_000).toISOString(),
              confirmed_at: null,
            },
          ]),
          { status: 200 },
        );
      }
      const body = JSON.parse(String(init.body));
      currentStatus = body.status;
      return new Response(
        JSON.stringify([
          {
            id: 'op-expired-submitted',
            status: body.status,
            tx_hash: body.tx_hash ?? null,
            tx_identifier: body.tx_identifier ?? null,
          },
        ]),
        { status: 200 },
      );
    }) as any;

    const store = new DurableMidnightReservationStore({ url: 'https://example.supabase.co', serviceKey: 'srv' });
    const res = await store.reconcileTransaction({
      operationId: 'op-expired-submitted',
      txIdentifier: REAL_V2_CLAIM_TX,
      fetchTx: async () => realTx,
    });

    expect(res.ok).toBe(true);
    expect(res.txHash).toBe(realTx!.hash.toLowerCase());
    expect(currentStatus).toBe('confirmed');
  }, 20_000);

  it('rejects failed on-chain transactions (status !== SUCCESS) and marks reservation failed', async () => {
    let patchedStatus = '';
    globalThis.fetch = vi.fn(async (_url, init) => {
      if (!init?.method || init.method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'op-fail',
              operation: 'claim',
              provider_mode: 'lace-assisted',
              campaign_id: '11111111-1111-4111-8111-111111111111',
              organization_id: '22222222-2222-4222-8222-222222222222',
              commitment_hex: 'aa'.repeat(32),
              expected_contract_address: REAL_V2_CONTRACT,
              expected_entry_point: 'claimAid',
              call_fingerprint: '1'.repeat(64),
              status: 'reserved',
              tx_identifier: null,
              tx_hash: null,
              created_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 60_000).toISOString(),
              confirmed_at: null,
            },
          ]),
          { status: 200 },
        );
      }
      const body = JSON.parse(String(init.body));
      patchedStatus = body.status;
      return new Response('[]', { status: 200 });
    }) as any;

    const store = new DurableMidnightReservationStore({ url: 'https://example.supabase.co', serviceKey: 'srv' });
    const res = await store.reconcileTransaction({
      operationId: 'op-fail',
      txIdentifier: REAL_V2_CLAIM_TX,
      fetchTx: async () => ({
        id: 1,
        hash: 'a'.repeat(64),
        transactionResult: { status: 'FAILURE' },
      }),
    });

    expect(res.ok).toBe(false);
    expect(res.statusCode).toBe(422);
    expect(patchedStatus).toBe('failed');
  });
});
