import test from 'node:test';
import assert from 'node:assert/strict';
import type { PublicCampaign } from '../../types/disasterFund';
import type {
  ApprovedPublicReportSnapshot,
  PublicReportVerificationResult,
  ReportAnchorRecord,
} from '../../types/cardano';
import {
  compareLiveCampaignToAnchoredSnapshot,
  deriveCampaignCardBadge,
  deriveVerificationTimelineSteps,
  getDonorStatusPresentation,
} from './publicVerificationUx';
import {
  findPendingSubmittedAnchors,
  isActiveReportAnchor,
} from './reportAnchorService';
import { assertNoPrivateOrPiiFields } from './reportSnapshot';

const SAMPLE_TX_HASH = 'd40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe';
const SAMPLE_REPORT_HASH = '2c11d18fd6160cc906e53075b7466b164c832ee36a039da7a9df4bbd53cfeb5b';
const CAMPAIGN_ID = '0bb68ad0-8798-42e4-84b8-82b303e68888';

function makePublicCampaign(overrides: Partial<PublicCampaign> = {}): PublicCampaign {
  return {
    id: CAMPAIGN_ID,
    name: 'Pera flooad',
    location: 'Kandy, Sri Lanka',
    description: 'Emergency flood relief',
    organizationName: 'Relief Org',
    imageUrl: null,
    fundingTarget: 500000,
    fundsReceived: 120000,
    totalExpenses: 45000,
    remainingBalance: 75000,
    distributionProgress: 40,
    reportedUnitsDistributed: 100,
    donationCount: 3,
    status: 'Active',
    startDate: '01 Dec 2026',
    endDate: null,
    createdAt: '01 Dec 2026',
    cardanoReferenceId: SAMPLE_TX_HASH,
    midnightPolicyId: null,
    verificationSummary: null,
    ...overrides,
  };
}

function makeSnapshot(): ApprovedPublicReportSnapshot {
  return {
    schemaVersion: 'df-report-v1',
    reportReference: `rpt-${CAMPAIGN_ID}-v1`,
    campaignId: CAMPAIGN_ID,
    reportVersion: 1,
    campaign: {
      name: 'Pera flooad',
      organizationName: 'Relief Org',
      location: 'Kandy, Sri Lanka',
      description: 'Emergency flood relief',
      status: 'Active',
      isPublished: true,
      startDate: '2026-12-01',
      endDate: null,
    },
    financials: {
      currency: 'LKR',
      fundingTarget: 500000,
      fundsReceived: 120000,
      totalExpenses: 45000,
      remainingBalance: 75000,
      donationCount: 3,
      distributionProgress: 40,
      reportedUnitsDistributed: 100,
    },
    approvedEvidence: [],
    approvedExpenses: [],
    approvedDistributions: [],
  };
}

function makeAnchor(overrides: Partial<ReportAnchorRecord> = {}): ReportAnchorRecord {
  const snapshot = makeSnapshot();
  return {
    id: '1c844c05-212a-474f-b65e-bdaea977dd63',
    campaignId: CAMPAIGN_ID,
    reportReference: snapshot.reportReference,
    reportVersion: 1,
    schemaVersion: 'df-report-v1',
    snapshotJson: snapshot,
    canonicalJson: '{}',
    reportHash: SAMPLE_REPORT_HASH,
    network: 'preprod',
    metadataLabel: 100000,
    cardanoTxHash: SAMPLE_TX_HASH,
    confirmationStatus: 'confirmed',
    confirmations: 30,
    blockHash: '0e3eb55ead177bd09e29cc4882974965e9f2014d4b2ac6428cad4624458b7b12',
    blockHeight: 5517008,
    blockTimeUnix: 1797002256,
    submittedAt: '2026-12-11T15:17:10.000Z',
    verifiedAt: '2026-12-11T15:24:23.000Z',
    ...overrides,
  };
}

test('campaign card badges: verified, pending, updated, and no-anchor', () => {
  // 1. Verified campaign card badge
  const verifiedBadge = deriveCampaignCardBadge(
    makePublicCampaign({
      verificationSummary: {
        status: 'confirmed',
        reportVersion: 1,
        reportReference: `rpt-${CAMPAIGN_ID}-v1`,
        cardanoTxHash: SAMPLE_TX_HASH,
        confirmations: 30,
        submittedAt: '2026-12-11T15:17:10.000Z',
        verifiedAt: '2026-12-11T15:24:23.000Z',
        hasLiveChanges: false,
      },
    }),
  );
  assert.equal(verifiedBadge?.kind, 'verified');
  assert.equal(verifiedBadge?.label, 'Report Verified');

  // 2. Pending campaign card badge (submitted / confirming / 0 confirmations)
  const pendingBadge = deriveCampaignCardBadge(
    makePublicCampaign({
      verificationSummary: {
        status: 'submitted',
        reportVersion: 1,
        reportReference: `rpt-${CAMPAIGN_ID}-v1`,
        cardanoTxHash: SAMPLE_TX_HASH,
        confirmations: 0,
        submittedAt: '2026-12-11T15:17:10.000Z',
        verifiedAt: null,
        hasLiveChanges: false,
      },
    }),
  );
  assert.equal(pendingBadge?.kind, 'pending');
  assert.equal(pendingBadge?.label, 'Verification Pending');

  // 3. Changed report campaign card badge never displays Report Verified
  const updatedBadge = deriveCampaignCardBadge(
    makePublicCampaign({
      verificationSummary: {
        status: 'confirmed',
        reportVersion: 1,
        reportReference: `rpt-${CAMPAIGN_ID}-v1`,
        cardanoTxHash: SAMPLE_TX_HASH,
        confirmations: 30,
        submittedAt: '2026-12-11T15:17:10.000Z',
        verifiedAt: '2026-12-11T15:24:23.000Z',
        hasLiveChanges: true,
      },
    }),
  );
  assert.equal(updatedBadge?.kind, 'updated');
  assert.equal(updatedBadge?.label, 'Report Updated');

  // 4. Campaign without an anchor receives no fabricated badge
  const noBadge = deriveCampaignCardBadge(makePublicCampaign({ verificationSummary: null }));
  assert.equal(noBadge, null);
});

test('provider unavailable, retry recovery, and unconfirmed vs changed states', () => {
  const anchor = makeAnchor();

  // 5. Provider unavailable state never claims verified
  const unavailableStatus = getDonorStatusPresentation(anchor, null, 'Koios HTTP 503');
  assert.equal(unavailableStatus.kind, 'provider_unavailable');
  assert.equal(unavailableStatus.title, 'Verification Temporarily Unavailable');
  assert.equal(unavailableStatus.showRetry, true);

  const unavailableTimeline = deriveVerificationTimelineSteps(anchor, null, 'Koios HTTP 503');
  assert.equal(unavailableTimeline[0].state, 'completed');
  assert.equal(unavailableTimeline[1].state, 'completed');
  assert.equal(unavailableTimeline[2].state, 'unavailable');

  // 6. Retry succeeding transitions cleanly to verified
  const verifiedResult: PublicReportVerificationResult = {
    outcome: 'verified',
    hashMatches: true,
    transactionConfirmed: true,
    recalculatedHash: SAMPLE_REPORT_HASH,
    storedHash: SAMPLE_REPORT_HASH,
    onChainHash: SAMPLE_REPORT_HASH,
    onChainReference: anchor.reportReference,
    confirmations: 31,
    blockHeight: 5517008,
    blockTimeUnix: 1797002256,
    explorerUrl: `https://preprod.cardanoscan.io/transaction/${SAMPLE_TX_HASH}`,
    summary: 'Verified',
    scopeCaveat: 'Caveat',
  };
  const retryStatus = getDonorStatusPresentation(anchor, verifiedResult, null);
  assert.equal(retryStatus.kind, 'verified');
  assert.equal(retryStatus.title, 'Report Integrity Verified');

  const retryTimeline = deriveVerificationTimelineSteps(anchor, verifiedResult, null);
  assert.deepEqual(
    retryTimeline.map((s) => s.state),
    ['completed', 'completed', 'completed'],
  );

  // 10. Changed content is never displayed as verified
  const changedResult: PublicReportVerificationResult = {
    ...verifiedResult,
    outcome: 'content_changed',
    hashMatches: false,
  };
  const changedStatus = getDonorStatusPresentation(anchor, changedResult, null);
  assert.equal(changedStatus.kind, 'content_changed');
  assert.equal(changedStatus.title, 'Report Has Changed');
  const changedTimeline = deriveVerificationTimelineSteps(anchor, changedResult, null);
  assert.equal(changedTimeline[0].state, 'warning');

  // 11. Unconfirmed transactions are never presented as fully verified
  const unconfirmedResult: PublicReportVerificationResult = {
    ...verifiedResult,
    outcome: 'hash_matches_unconfirmed',
    transactionConfirmed: false,
    confirmations: 0,
  };
  const unconfirmedStatus = getDonorStatusPresentation(
    makeAnchor({ confirmationStatus: 'submitted', confirmations: 0 }),
    unconfirmedResult,
    null,
  );
  assert.equal(unconfirmedStatus.kind, 'hash_matches_unconfirmed');
  assert.equal(unconfirmedStatus.title, 'Report Fingerprint Recorded');
  const unconfirmedTimeline = deriveVerificationTimelineSteps(
    makeAnchor({ confirmationStatus: 'submitted', confirmations: 0 }),
    unconfirmedResult,
    null,
  );
  assert.equal(unconfirmedTimeline[2].state, 'pending');
});

test('live campaign newer than anchored snapshot & PII exclusion', () => {
  const anchor = makeAnchor();
  const updatedCampaign = makePublicCampaign({
    fundsReceived: 145000,
    totalExpenses: 60000,
    remainingBalance: 85000,
  });

  // 8 & 9. Detects live changes while keeping anchored snapshot intact and inspectable
  const comparison = compareLiveCampaignToAnchoredSnapshot(
    updatedCampaign,
    2,
    anchor.snapshotJson,
  );
  assert.equal(comparison.hasChanges, true);
  assert.ok(comparison.changedFields.includes('Funds received'));
  assert.ok(comparison.changedFields.includes('Total expenses'));
  assert.ok(comparison.changedFields.includes('Approved public records'));
  assert.equal(comparison.anchoredFinancials.fundsReceived, 120000);
  assert.equal(comparison.liveFinancials.fundsReceived, 145000);

  // 12. No private beneficiary data appears in anchored public snapshot
  assert.doesNotThrow(() => assertNoPrivateOrPiiFields(anchor.snapshotJson, 'publicSnapshot'));
});


test('non-blocking confirmation recovery resumes only submitted anchors with txHash and blocks duplicates', () => {
  const base = makeAnchor();
  const reserved = { ...base, id: 'a-reserved', confirmationStatus: 'reserved' as const, cardanoTxHash: null };
  const submitted = { ...base, id: 'a-submitted', confirmationStatus: 'submitted' as const, cardanoTxHash: SAMPLE_TX_HASH };
  const confirmed = { ...base, id: 'a-confirmed', confirmationStatus: 'confirmed' as const, cardanoTxHash: SAMPLE_TX_HASH };
  const cancelled = { ...base, id: 'a-cancelled', confirmationStatus: 'cancelled' as const, cardanoTxHash: null };

  const pending = findPendingSubmittedAnchors([reserved, submitted, confirmed, cancelled]);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, 'a-submitted');

  assert.equal(isActiveReportAnchor(reserved), true);
  assert.equal(isActiveReportAnchor(submitted), true);
  assert.equal(isActiveReportAnchor(confirmed), true);
  assert.equal(isActiveReportAnchor(cancelled), false);
});
