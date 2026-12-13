import test from 'node:test';
import assert from 'node:assert/strict';
import * as compactRuntime from '@midnight-ntwrk/compact-runtime';
import {
  computeZoneCommitment,
  createSyntheticBeneficiary,
  labelToBytes32,
  MidnightEligibilitySimulator,
} from './eligibilityHarness.js';

const POLICY_A = labelToBytes32('disasterfund-campaign-flood-kandy-2026');
const POLICY_B = labelToBytes32('disasterfund-campaign-medical-galle-2026');
const ZONE_APPROVED_A = 'synthetic-zone-kandy-ward-04';
const ZONE_APPROVED_B = 'synthetic-zone-galle-ward-02';
const ZONE_UNAPPROVED = 'synthetic-zone-outside-99';

async function setupSimulator() {
  const bootstrapBeneficiary = createSyntheticBeneficiary({
    syntheticLabel: 'Synthetic Beneficiary 01 (Eligible)',
    policyId: POLICY_A,
    secretSeed: 'synthetic-nic-hash-001',
    zoneLabel: ZONE_APPROVED_A,
    tier: 1,
  });

  const sim = await MidnightEligibilitySimulator.create(bootstrapBeneficiary);
  await sim.registerCampaignPolicy(
    POLICY_A,
    computeZoneCommitment(POLICY_A, labelToBytes32(ZONE_APPROVED_A)),
    2,
    bootstrapBeneficiary,
  );
  await sim.registerCampaignPolicy(
    POLICY_B,
    computeZoneCommitment(POLICY_B, labelToBytes32(ZONE_APPROVED_B)),
    2,
    bootstrapBeneficiary,
  );
  return { sim, bootstrapBeneficiary };
}

test('1. Eligible synthetic beneficiary is accepted and increments aggregate count', async () => {
  const { sim, bootstrapBeneficiary } = await setupSimulator();
  const res = await sim.claimAidPackage(POLICY_A, bootstrapBeneficiary);
  const state = sim.getLedger();

  assert.equal(res.nullifier.length, 32);
  assert.equal(state.verifiedDistributionCount, 1n);
  assert.equal(state.usedNullifiers.size(), 1n);
  assert.equal(state.usedNullifiers.member(res.nullifier), true);
});

test('2. Ineligible beneficiary (tier exceeds maxEligibilityTier) is rejected', async () => {
  const { sim } = await setupSimulator();
  const ineligible = createSyntheticBeneficiary({
    syntheticLabel: 'Synthetic Beneficiary 02 (Tier Too High)',
    policyId: POLICY_A,
    secretSeed: 'synthetic-nic-hash-002',
    zoneLabel: ZONE_APPROVED_A,
    tier: 3, // maxEligibilityTier is 2
  });

  await assert.rejects(
    () => sim.claimAidPackage(POLICY_A, ineligible),
    /does not meet eligibility tier/i,
  );
  assert.equal(sim.getLedger().verifiedDistributionCount, 0n);
});

test('3. Beneficiary in unapproved disaster zone is rejected', async () => {
  const { sim } = await setupSimulator();
  const wrongZone = createSyntheticBeneficiary({
    syntheticLabel: 'Synthetic Beneficiary 03 (Wrong Zone)',
    policyId: POLICY_A,
    secretSeed: 'synthetic-nic-hash-003',
    zoneLabel: ZONE_UNAPPROVED,
    tier: 1,
  });

  await assert.rejects(
    () => sim.claimAidPackage(POLICY_A, wrongZone),
    /not in approved disaster zone/i,
  );
  assert.equal(sim.getLedger().verifiedDistributionCount, 0n);
});

test('4. Duplicate beneficiary claim for the same campaign is rejected', async () => {
  const { sim, bootstrapBeneficiary } = await setupSimulator();
  await sim.claimAidPackage(POLICY_A, bootstrapBeneficiary);

  await assert.rejects(
    () => sim.claimAidPackage(POLICY_A, bootstrapBeneficiary),
    /Duplicate claim/i,
  );
  assert.equal(sim.getLedger().verifiedDistributionCount, 1n);
  assert.equal(sim.getLedger().usedNullifiers.size(), 1n);
});

test('5. Same synthetic beneficiary can claim independently on a different campaign', async () => {
  const { sim, bootstrapBeneficiary } = await setupSimulator();
  const claimA = await sim.claimAidPackage(POLICY_A, bootstrapBeneficiary);

  const samePersonCampaignB = createSyntheticBeneficiary({
    syntheticLabel: 'Synthetic Beneficiary 01 (Campaign B)',
    policyId: POLICY_B,
    secretSeed: 'synthetic-nic-hash-001',
    zoneLabel: ZONE_APPROVED_B,
    tier: 1,
  });
  const claimB = await sim.claimAidPackage(POLICY_B, samePersonCampaignB);
  const state = sim.getLedger();

  assert.notEqual(
    compactRuntime.toHex(claimA.nullifier),
    compactRuntime.toHex(claimB.nullifier),
  );
  assert.equal(state.verifiedDistributionCount, 2n);
  assert.equal(state.usedNullifiers.size(), 2n);
});

test('6. Private beneficiary information is never exposed in public ledger state', async () => {
  const { sim, bootstrapBeneficiary } = await setupSimulator();
  await sim.claimAidPackage(POLICY_A, bootstrapBeneficiary);

  const state = sim.getLedger();
  const serialized = JSON.stringify({
    verifiedDistributionCount: state.verifiedDistributionCount.toString(),
    usedNullifiers: Array.from(state.usedNullifiers).map((n) => compactRuntime.toHex(n)),
    campaignPoliciesCount: state.campaignPolicies.size().toString(),
  });

  assert.equal(serialized.includes('Synthetic Beneficiary'), false);
  assert.equal(serialized.includes(ZONE_APPROVED_A), false);
  assert.equal(serialized.includes(compactRuntime.toHex(bootstrapBeneficiary.secret)), false);
  assert.equal(serialized.includes(compactRuntime.toHex(bootstrapBeneficiary.zoneCode)), false);
  assert.equal(serialized.includes(compactRuntime.toHex(bootstrapBeneficiary.credentialDigest)), false);
});

test('7. Invalid or tampered credential digest is rejected', async () => {
  const { sim, bootstrapBeneficiary } = await setupSimulator();
  const tampered = {
    ...bootstrapBeneficiary,
    // Tamper tier from 1 -> 0 without valid NGO-signed credential digest
    tier: 0n,
  };

  await assert.rejects(
    () => sim.claimAidPackage(POLICY_A, tampered),
    /Invalid or tampered beneficiary credential/i,
  );
  assert.equal(sim.getLedger().verifiedDistributionCount, 0n);
});

test('8. Unauthorized caller cannot register or overwrite campaign policy, and organizerSecret stays private', async () => {
  const { sim, bootstrapBeneficiary } = await setupSimulator();
  const unauthorizedActor = createSyntheticBeneficiary({
    syntheticLabel: 'Unauthorized Attacker',
    policyId: POLICY_A,
    organizerSecretSeed: 'wrong-attacker-secret',
    secretSeed: 'synthetic-nic-hash-999',
    zoneLabel: ZONE_APPROVED_A,
    tier: 1,
  });

  const roguePolicyId = labelToBytes32('rogue-policy-attempt');
  await assert.rejects(
    () =>
      sim.registerCampaignPolicy(
        roguePolicyId,
        computeZoneCommitment(roguePolicyId, labelToBytes32(ZONE_APPROVED_A)),
        2,
        unauthorizedActor,
      ),
    /Unauthorized: caller is not the campaign organizer/i,
  );

  // Even the authorized organizer cannot overwrite/modify an already registered campaign policy
  await assert.rejects(
    () =>
      sim.registerCampaignPolicy(
        POLICY_A,
        computeZoneCommitment(POLICY_A, labelToBytes32(ZONE_UNAPPROVED)),
        5,
        bootstrapBeneficiary,
      ),
    /Campaign policy already registered/i,
  );

  const ledgerState = sim.getLedger();
  const orgHex = compactRuntime.toHex(bootstrapBeneficiary.organizerSecret);
  assert.notEqual(compactRuntime.toHex(ledgerState.organizerAuthority), orgHex);
});
