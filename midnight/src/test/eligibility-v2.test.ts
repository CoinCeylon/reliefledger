import { describe, it, expect } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import * as compactRuntime from '@midnightntwrk/midnight-js-protocol/v9/compact-runtime';
import {
  Contract,
  ledger,
  pureCircuits,
  makeWitnessesV2,
  type EligibilityV2Secrets,
} from '../../contracts/v2.js';

const secret32 = () => new Uint8Array(randomBytes(32));
const campaignHash = (uuid: string) =>
  new Uint8Array(createHash('sha256').update(uuid.toLowerCase()).digest());

describe('DisasterFund v2 compiled Compact circuits (campaign-bound commitments)', () => {
  const ngoSecret = secret32();
  const wrongOrgSecret = secret32();
  const aliceCode = secret32();
  const bobCode = secret32();
  const malloryCode = secret32();

  const floodRelief = campaignHash('0bb68ad0-8798-42e4-84b8-82b303e68888');
  const medicalAid = campaignHash('22222222-2222-4222-8222-222222222222');

  const coinPublicKey = '07'.repeat(32);
  const contractAddress = compactRuntime.dummyContractAddress();

  async function initV2() {
    const ngoSecrets: EligibilityV2Secrets = { organizerSecret: ngoSecret };
    const ngoContract = new Contract(makeWitnessesV2(ngoSecrets));
    const init = await ngoContract.initialState(
      compactRuntime.createConstructorContext(ngoSecrets, coinPublicKey),
    );
    return {
      ngoContract,
      chargedState: init.currentContractState.data,
    };
  }

  async function callAs(
    chargedState: compactRuntime.ChargedState,
    circuitId: string,
    secrets: EligibilityV2Secrets,
    fn: (contract: Contract<EligibilityV2Secrets>, ctx: any) => Promise<any>,
  ) {
    const contract = new Contract<EligibilityV2Secrets>(makeWitnessesV2(secrets));
    const ctx = compactRuntime.createCircuitContext({
      circuitId,
      contractAddress,
      coinPublicKeyOrZswapState: coinPublicKey,
      contractState: chargedState,
      privateState: secrets,
    });
    const res = await fn(contract, ctx);
    return res.context.callContext.currentQueryContext.state as compactRuntime.ChargedState;
  }

  it('enforces organizer authority, campaign-bound commitments, duplicate nullifiers, and zero PII', async () => {
    let { chargedState } = await initV2();
    const initialLedger = ledger(chargedState);
    expect(Number(initialLedger.registeredCount)).toBe(0);
    expect(Number(initialLedger.claimCount)).toBe(0);

    // 1. Authorized registration for Campaign A (floodRelief)
    const aliceFloodCommitment = pureCircuits.commitmentOf(aliceCode, floodRelief);
    chargedState = await callAs(
      chargedState,
      'registerBeneficiary',
      { organizerSecret: ngoSecret },
      (c, ctx) => c.impureCircuits.registerBeneficiary(ctx, aliceFloodCommitment),
    );
    expect(Number(ledger(chargedState).registeredCount)).toBe(1);

    // 2. Unauthorized registration (wrong organizer secret) is rejected
    await expect(
      callAs(
        chargedState,
        'registerBeneficiary',
        { organizerSecret: wrongOrgSecret },
        (c, ctx) =>
          c.impureCircuits.registerBeneficiary(
            ctx,
            pureCircuits.commitmentOf(malloryCode, floodRelief),
          ),
      ),
    ).rejects.toThrow(/Only the NGO can register beneficiaries/i);
    expect(Number(ledger(chargedState).registeredCount)).toBe(1);

    // 3. Cross-campaign credential rejection: Alice is registered for floodRelief ONLY,
    // so claiming medicalAid MUST fail even if she supplies her valid floodRelief Merkle path!
    await expect(
      callAs(
        chargedState,
        'claimAid',
        { beneficiarySecret: aliceCode, campaignIdBytes: medicalAid },
        (c, ctx) => c.impureCircuits.claimAid(ctx, medicalAid),
      ),
    ).rejects.toThrow(/not registered for this campaign/i);

    // Even if an attacker forces the floodRelief path against medicalAid circuit arg:
    const forcedPathContract = new Contract<EligibilityV2Secrets>({
      ...makeWitnessesV2({ beneficiarySecret: aliceCode, campaignIdBytes: floodRelief }),
      beneficiaryPath: ({ privateState, ledger: l }: any) => {
        const found = l.beneficiaries.findPathForLeaf(aliceFloodCommitment);
        return [privateState, found];
      },
    });
    const forcedCtx = compactRuntime.createCircuitContext({
      circuitId: 'claimAid',
      contractAddress,
      coinPublicKeyOrZswapState: coinPublicKey,
      contractState: chargedState,
      privateState: { beneficiarySecret: aliceCode, campaignIdBytes: floodRelief },
    });
    await expect(
      forcedPathContract.impureCircuits.claimAid(forcedCtx, medicalAid),
    ).rejects.toThrow(/Credential is not authorized for this campaign/i);

    // 4. Valid campaign-specific claim succeeds
    chargedState = await callAs(
      chargedState,
      'claimAid',
      { beneficiarySecret: aliceCode, campaignIdBytes: floodRelief },
      (c, ctx) => c.impureCircuits.claimAid(ctx, floodRelief),
    );
    expect(Number(ledger(chargedState).claimCount)).toBe(1);

    // 5. Duplicate claim rejection in same campaign
    await expect(
      callAs(
        chargedState,
        'claimAid',
        { beneficiarySecret: aliceCode, campaignIdBytes: floodRelief },
        (c, ctx) => c.impureCircuits.claimAid(ctx, floodRelief),
      ),
    ).rejects.toThrow(/Aid already claimed for this campaign/i);
    expect(Number(ledger(chargedState).claimCount)).toBe(1);

    // 6. Unregistered credential rejection
    await expect(
      callAs(
        chargedState,
        'claimAid',
        { beneficiarySecret: malloryCode, campaignIdBytes: floodRelief },
        (c, ctx) => c.impureCircuits.claimAid(ctx, floodRelief),
      ),
    ).rejects.toThrow(/not registered for this campaign/i);

    // 7. Invalid witness (wrong secret with Alice's path) rejected
    const wrongSecretContract = new Contract<EligibilityV2Secrets>({
      ...makeWitnessesV2({ beneficiarySecret: bobCode, campaignIdBytes: floodRelief }),
      beneficiaryPath: ({ privateState, ledger: l }: any) => {
        const found = l.beneficiaries.findPathForLeaf(aliceFloodCommitment);
        return [privateState, found];
      },
    });
    const wrongSecretCtx = compactRuntime.createCircuitContext({
      circuitId: 'claimAid',
      contractAddress,
      coinPublicKeyOrZswapState: coinPublicKey,
      contractState: chargedState,
      privateState: { beneficiarySecret: bobCode, campaignIdBytes: floodRelief },
    });
    await expect(
      wrongSecretContract.impureCircuits.claimAid(wrongSecretCtx, floodRelief),
    ).rejects.toThrow(/Credential is not authorized for this campaign/i);

    // 8. Explicit authorization for another campaign (medicalAid) allows Alice to claim medicalAid
    const aliceMedicalCommitment = pureCircuits.commitmentOf(aliceCode, medicalAid);
    chargedState = await callAs(
      chargedState,
      'registerBeneficiary',
      { organizerSecret: ngoSecret },
      (c, ctx) => c.impureCircuits.registerBeneficiary(ctx, aliceMedicalCommitment),
    );
    chargedState = await callAs(
      chargedState,
      'claimAid',
      { beneficiarySecret: aliceCode, campaignIdBytes: medicalAid },
      (c, ctx) => c.impureCircuits.claimAid(ctx, medicalAid),
    );
    const finalLedger = ledger(chargedState);
    expect(Number(finalLedger.registeredCount)).toBe(2);
    expect(Number(finalLedger.claimCount)).toBe(2);

    // 9. Public ledger state contains no raw secrets or organizerSecret
    const serialized = JSON.stringify(finalLedger, (_, v) =>
      typeof v === 'bigint' ? v.toString() : v,
    );
    expect(serialized).not.toContain(Buffer.from(aliceCode).toString('hex'));
    expect(serialized).not.toContain(Buffer.from(ngoSecret).toString('hex'));
  });
});
