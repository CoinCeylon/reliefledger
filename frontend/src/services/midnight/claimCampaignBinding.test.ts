import test from 'node:test';
import assert from 'node:assert/strict';
import {
  partitionBeneficiaryCommitments,
  resolveDistributionTargetCampaign,
  resolveLinkedDistribution,
  type BeneficiaryCommitment,
} from './midnightClaimCodeService';

const ORG_ID = 'c4fe9d71-5deb-4430-a8b8-eb322765a0c8';
const CAMPAIGN_A = { id: 'd01b657a-3f62-488a-9f81-61e6a366a003' }; // e.g. Kandy Flood
const CAMPAIGN_B = { id: '0bb68ad0-8798-42e4-84b8-82b303e68888' }; // e.g. Pera flooad

function makeClaim(overrides: Partial<BeneficiaryCommitment>): BeneficiaryCommitment {
  return {
    id: '33c89364-bab9-491d-8fbb-cbaf6fc3f92f',
    organizationId: ORG_ID,
    campaignId: CAMPAIGN_A.id,
    commitment: 'a'.repeat(64),
    label: 'synthetic-claim',
    status: 'registered',
    txId: 'b'.repeat(64),
    createdAt: '2026-12-13T18:00:00Z',
    contractVersion: 'v2',
    contractAddress: '4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37',
    claimTxId: 'c'.repeat(64),
    claimStatus: 'claimed',
    distributionId: null,
    ...overrides,
  };
}

test('two campaigns in the same organization lock each claim strictly to its own campaign', () => {
  const campaigns = [CAMPAIGN_A, CAMPAIGN_B];
  const claimA = makeClaim({ id: 'claim-a', campaignId: CAMPAIGN_A.id, label: 'beneficiary-a' });
  const claimB = makeClaim({ id: 'claim-b', campaignId: CAMPAIGN_B.id, label: 'beneficiary-b' });

  const resA = resolveDistributionTargetCampaign(campaigns, claimA, CAMPAIGN_B.id);
  assert.equal(resA.isClaimBound, true);
  assert.equal(resA.effectiveCampaignId, CAMPAIGN_A.id);
  assert.equal(resA.error, null);

  const resB = resolveDistributionTargetCampaign(campaigns, claimB, CAMPAIGN_A.id);
  assert.equal(resB.isClaimBound, true);
  assert.equal(resB.effectiveCampaignId, CAMPAIGN_B.id);
  assert.equal(resB.error, null);
});

test('unbound historical claim (campaignId: null) never falls back to campaigns[0]', () => {
  const campaigns = [CAMPAIGN_A, CAMPAIGN_B];
  const unboundClaim = makeClaim({
    id: 'c0f89510-b780-4fe0-89c4-3e808f96ff86',
    campaignId: null,
    label: 'synthetic-v2-e2e',
  });

  const res = resolveDistributionTargetCampaign(campaigns, unboundClaim, CAMPAIGN_A.id);
  assert.equal(res.isClaimBound, false);
  assert.equal(res.effectiveCampaignId, '');
  assert.equal(res.error, 'Claim record is not bound to a campaign.');
});

test('claim bound to an unavailable or cross-org campaign is rejected without fallback', () => {
  const campaigns = [CAMPAIGN_A, CAMPAIGN_B];
  const foreignClaim = makeClaim({
    campaignId: '99999999-9999-4999-8999-999999999999',
  });

  const res = resolveDistributionTargetCampaign(campaigns, foreignClaim, CAMPAIGN_A.id);
  assert.equal(res.isClaimBound, false);
  assert.equal(res.error, 'The campaign bound to this claim is not available in your workspace.');
});

test('background campaign list refresh preserves each claim target campaign', () => {
  const initialCampaigns = [CAMPAIGN_A, CAMPAIGN_B];
  const refreshedCampaigns = [{ ...CAMPAIGN_B }, { ...CAMPAIGN_A }];
  const claimB = makeClaim({ campaignId: CAMPAIGN_B.id });

  const before = resolveDistributionTargetCampaign(initialCampaigns, claimB, CAMPAIGN_A.id);
  const after = resolveDistributionTargetCampaign(refreshedCampaigns, claimB, CAMPAIGN_A.id);

  assert.equal(before.effectiveCampaignId, CAMPAIGN_B.id);
  assert.equal(after.effectiveCampaignId, CAMPAIGN_B.id);
});

test('general distribution without a linked claim uses selected campaign or first campaign', () => {
  const campaigns = [CAMPAIGN_A, CAMPAIGN_B];
  const selected = resolveDistributionTargetCampaign(campaigns, null, CAMPAIGN_B.id);
  assert.equal(selected.isClaimBound, true);
  assert.equal(selected.effectiveCampaignId, CAMPAIGN_B.id);

  const defaulted = resolveDistributionTargetCampaign(campaigns, null, '');
  assert.equal(defaulted.isClaimBound, true);
  assert.equal(defaulted.effectiveCampaignId, CAMPAIGN_A.id);
});


test('resolveLinkedDistribution retrieves authoritative distribution quantity (10 units) without inferring from claim count', () => {
  const fulfilledClaim = makeClaim({
    id: 'claim-fulfilled-10',
    campaignId: CAMPAIGN_A.id,
    claimStatus: 'fulfilled',
    distributionId: 'dist-rice-10',
  });
  const distributions = [
    {
      id: 'dist-rice-10',
      campaignId: CAMPAIGN_A.id,
      campaignName: 'Kandy Flood',
      description: 'Rice',
      quantity: 10,
      distributionDate: '2026-12-13',
      evidenceReference: 'DIST-BATCH-10',
      isPublicEvidence: true,
      createdAt: '2026-12-13',
    },
    {
      id: 'dist-other-camp',
      campaignId: CAMPAIGN_B.id,
      campaignName: 'Pera flooad',
      description: 'Water',
      quantity: 20,
      distributionDate: '2026-12-13',
      evidenceReference: 'DIST-BATCH-20',
      isPublicEvidence: false,
      createdAt: '2026-12-13',
    },
  ];

  const linked = resolveLinkedDistribution(fulfilledClaim, distributions);
  assert.ok(linked);
  assert.equal(linked.description, 'Rice');
  assert.equal(linked.quantity, 10);
  assert.equal(linked.evidenceReference, 'DIST-BATCH-10');
  assert.equal(linked.isPublicEvidence, true);

  // Cross-campaign mismatch must not link
  const mismatched = resolveLinkedDistribution(
    makeClaim({ campaignId: CAMPAIGN_A.id, distributionId: 'dist-other-camp' }),
    distributions,
  );
  assert.equal(mismatched, null);
});

test('partitionBeneficiaryCommitments isolates unbound legacy claims like synthetic-v2-e2e', () => {
  const bound = makeClaim({ id: 'bound-1', campaignId: CAMPAIGN_A.id, label: 'kandy-claim' });
  const unbound = makeClaim({
    id: 'c0f89510-b780-4fe0-89c4-3e808f96ff86',
    campaignId: null,
    label: 'synthetic-v2-e2e',
  });

  const { boundCommitments, unboundLegacyCommitments } = partitionBeneficiaryCommitments([
    bound,
    unbound,
  ]);
  assert.equal(boundCommitments.length, 1);
  assert.equal(boundCommitments[0].id, 'bound-1');
  assert.equal(unboundLegacyCommitments.length, 1);
  assert.equal(unboundLegacyCommitments[0].label, 'synthetic-v2-e2e');
});
