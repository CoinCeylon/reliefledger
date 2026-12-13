import fs from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { Transaction } from '@midnightntwrk/midnight-js-protocol/v9';
import { getConfig } from '../config.js';
import { loadEnvFile } from '../env.js';
import { compiledEligibilityV2, pureCircuits, zkConfigPathV2 } from '../../contracts/v2.js';
import {
  buildProvingOnlyProviders,
  fetchIndexerTxWithRaw,
  hexToBytes,
  inspectContractCallsFromTxHex,
  LaceAssistedReservationStore,
  proveCallToPreBindingHex,
} from './lace-assisted-poc.js';

const REAL_V2_CLAIM_TX = '007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b';
const REAL_V2_CONTRACT = '4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37';

describe('Lace-assisted Midnight PoC (server-side PreBinding + cryptographic reconciliation)', () => {
  it('generates a valid PreBinding registerBeneficiary transaction without backend DUST or exposing organizerSecret', async () => {
    loadEnvFile('preview');
    const config = getConfig();

    // Check local proof server health before running live proving step
    let proofHealthy = false;
    try {
      const res = await fetch(`${config.proofServer}/health`, { signal: AbortSignal.timeout(2000) });
      proofHealthy = res.ok;
    } catch {
      proofHealthy = false;
    }
    if (!proofHealthy) {
      throw new Error(`Local proof server at ${config.proofServer} is not healthy.`);
    }

    const deployment = JSON.parse(fs.readFileSync('deployment-v2.preview.json', 'utf8'));
    const contractAddress: string = deployment.contractAddress;
    const organizerSecretHex: string = deployment.organizerSecretHex;
    const organizerSecret = new Uint8Array(Buffer.from(organizerSecretHex, 'hex'));
    const ngo = compiledEligibilityV2({ organizerSecret });

    // Read-only public keys (no backend wallet or DUST required)
    const provingProviders = buildProvingOnlyProviders(zkConfigPathV2, config, {
      coinPublicKey: '0'.repeat(64),
      encryptionPublicKey: '1'.repeat(64),
    });

    const syntheticCampaignId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const campaignIdBytes = new Uint8Array(createHash('sha256').update(syntheticCampaignId).digest());
    const syntheticSecret = new Uint8Array(randomBytes(32));
    const commitment = pureCircuits.commitmentOf(syntheticSecret, campaignIdBytes);

    const proved = await proveCallToPreBindingHex(provingProviders, {
      compiledContract: ngo,
      contractAddress,
      privateStateId: 'DisasterFundEligibilityV2State',
      circuitId: 'registerBeneficiary',
      args: [commitment],
    });

    expect(proved.preBindingTxHex.length).toBeGreaterThan(200);
    expect(proved.contractCalls).toHaveLength(1);
    expect(proved.contractCalls[0].address).toBe(contractAddress.toLowerCase());
    expect(proved.contractCalls[0].entryPoint).toBe('registerBeneficiary');
    expect(proved.primaryCallFingerprint).toMatch(/^[0-9a-f]{64}$/);

    // Must deserialize cleanly as Transaction<SignatureEnabled, Proof, PreBinding>
    const deserialized = Transaction.deserialize('signature', 'proof', 'pre-binding', hexToBytes(proved.preBindingTxHex));
    expect(deserialized.identifiers().length).toBeGreaterThan(0);

    // organizerSecret must NEVER appear in the serialized PreBinding transaction
    expect(proved.preBindingTxHex.toLowerCase()).not.toContain(organizerSecretHex.toLowerCase());
  }, 60_000);

  it('reconciles a real Preview indexer raw tx by exact ContractCall fingerprint and rejects mismatched commitments', async () => {
    const txRecord = await fetchIndexerTxWithRaw(REAL_V2_CLAIM_TX);
    expect(txRecord).not.toBeNull();
    expect(txRecord?.raw).toBeTruthy();

    const inspected = inspectContractCallsFromTxHex(txRecord!.raw!, 'binding');
    expect(inspected.contractCalls.length).toBeGreaterThan(0);
    const call = inspected.contractCalls.find(
      (c) => c.address === REAL_V2_CONTRACT && c.entryPoint === 'claimAid',
    );
    expect(call).toBeDefined();

    const store = new LaceAssistedReservationStore();
    const res1 = store.createReservation({
      operation: 'claim',
      campaignId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      commitmentHex: 'aa'.repeat(32),
      expectedContractAddress: REAL_V2_CONTRACT,
      expectedEntryPoint: 'claimAid',
      callFingerprint: call!.fingerprint,
    });

    // 1. Mismatched fingerprint on a different reservation MUST be rejected even with same contract & entrypoint
    const storeMismatch = new LaceAssistedReservationStore();
    const resMismatch = storeMismatch.createReservation({
      operation: 'claim',
      campaignId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      commitmentHex: 'bb'.repeat(32),
      expectedContractAddress: REAL_V2_CONTRACT,
      expectedEntryPoint: 'claimAid',
      callFingerprint: 'f'.repeat(64), // different commitment/transcript
    });
    const mismatchResult = await storeMismatch.reconcileTransaction({
      operationId: resMismatch.operationId,
      txIdentifier: REAL_V2_CLAIM_TX,
      fetchTx: async () => txRecord,
    });
    expect(mismatchResult.ok).toBe(false);
    expect(mismatchResult.statusCode).toBe(409);

    // 2. Exact fingerprint match succeeds
    const okResult = await store.reconcileTransaction({
      operationId: res1.operationId,
      txIdentifier: REAL_V2_CLAIM_TX,
      fetchTx: async () => txRecord,
    });
    expect(okResult.ok).toBe(true);
    expect(okResult.idempotent).toBe(false);
    expect(okResult.txHash).toBe(txRecord!.hash.toLowerCase());

    // 3. Idempotent retry with same operationId & txIdentifier succeeds with idempotent=true
    const retryResult = await store.reconcileTransaction({
      operationId: res1.operationId,
      txIdentifier: REAL_V2_CLAIM_TX,
      fetchTx: async () => txRecord,
    });
    expect(retryResult.ok).toBe(true);
    expect(retryResult.idempotent).toBe(true);

    // 4. Replay of same txIdentifier on a new reservation is rejected (409)
    const res2 = store.createReservation({
      operation: 'claim',
      campaignId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      commitmentHex: 'cc'.repeat(32),
      expectedContractAddress: REAL_V2_CONTRACT,
      expectedEntryPoint: 'claimAid',
      callFingerprint: 'e'.repeat(64),
    });
    const replayResult = await store.reconcileTransaction({
      operationId: res2.operationId,
      txIdentifier: REAL_V2_CLAIM_TX,
      fetchTx: async () => txRecord,
    });
    expect(replayResult.ok).toBe(false);
    expect(replayResult.statusCode).toBe(409);
  }, 20_000);

  it('enforces reservation expiration, concurrent duplicate rejection, and cross-provider claim locks', async () => {
    const store = new LaceAssistedReservationStore();
    const now = 1_700_000_000_000;

    const r1 = store.createReservation({
      operation: 'claim',
      campaignId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      commitmentHex: 'dd'.repeat(32),
      expectedContractAddress: REAL_V2_CONTRACT,
      expectedEntryPoint: 'claimAid',
      callFingerprint: '1'.repeat(64),
      ttlMs: 5_000,
      nowMs: now,
    });

    // Concurrent duplicate claim reservation is blocked (409)
    expect(() =>
      store.createReservation({
        operation: 'claim',
        campaignId: '11111111-1111-4111-8111-111111111111',
        organizationId: '22222222-2222-4222-8222-222222222222',
        commitmentHex: 'dd'.repeat(32),
        expectedContractAddress: REAL_V2_CONTRACT,
        expectedEntryPoint: 'claimAid',
        callFingerprint: '2'.repeat(64),
        nowMs: now + 1_000,
      }),
    ).toThrow(/already in progress/);

    // Cross-provider check reports active claim lock
    expect(store.hasActiveOrConfirmedClaim('11111111-1111-4111-8111-111111111111', 'dd'.repeat(32), now + 1_000)).toBe(
      true,
    );

    // After TTL expires, reconcile rejects with 410 Gone and lock is released
    const expiredResult = await store.reconcileTransaction({
      operationId: r1.operationId,
      txIdentifier: REAL_V2_CLAIM_TX,
      nowMs: now + 6_000,
    });
    expect(expiredResult.ok).toBe(false);
    expect(expiredResult.statusCode).toBe(410);
    expect(store.hasActiveOrConfirmedClaim('11111111-1111-4111-8111-111111111111', 'dd'.repeat(32), now + 6_000)).toBe(
      false,
    );
  });
});
