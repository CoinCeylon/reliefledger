import type { PublicCampaign } from '../../types/disasterFund';
import type {
  ApprovedPublicReportSnapshot,
  PublicReportVerificationResult,
  ReportAnchorRecord,
} from '../../types/cardano';
import { roundLkrValue } from '../../utils/formatters';

export type CampaignCardBadgeKind = 'verified' | 'pending' | 'updated';

export interface CampaignCardVerificationBadge {
  kind: CampaignCardBadgeKind;
  label: 'Report Verified' | 'Verification Pending' | 'Report Updated';
  reportVersion: number;
  title: string;
}

export type TimelineStepState = 'completed' | 'pending' | 'warning' | 'unavailable';

export interface VerificationTimelineStep {
  stepNumber: 1 | 2 | 3;
  title: string;
  description: string;
  state: TimelineStepState;
  detail: string | null;
  timestampIso: string | null;
}

export interface LiveVsAnchoredComparison {
  hasChanges: boolean;
  changedFields: string[];
  anchoredRecordCount: number;
  liveRecordCount: number | null;
  anchoredFinancials: {
    fundsReceived: number;
    totalExpenses: number;
    remainingBalance: number;
    fundingTarget: number;
    distributionProgress: number;
  };
  liveFinancials: {
    fundsReceived: number;
    totalExpenses: number;
    remainingBalance: number;
    fundingTarget: number;
    distributionProgress: number;
  };
}

export interface DonorVerificationStatusDisplay {
  kind:
    | 'verified'
    | 'hash_matches_unconfirmed'
    | 'content_changed'
    | 'metadata_mismatch'
    | 'tx_not_found_or_unconfirmed'
    | 'provider_unavailable';
  title: string;
  explanation: string;
  showRetry: boolean;
}

/**
 * Derives a compact, trustworthy campaign-card verification badge strictly from
 * batch-loaded `verificationSummary`. Never fabricates a badge when no anchor exists,
 * and never shows "Report Verified" when live content changed or confirmation is pending.
 */
export function deriveCampaignCardBadge(
  campaign: Pick<PublicCampaign, 'verificationSummary'>,
): CampaignCardVerificationBadge | null {
  const summary = campaign.verificationSummary;
  if (!summary || !summary.cardanoTxHash) {
    return null;
  }

  if (summary.hasLiveChanges) {
    return {
      kind: 'updated',
      label: 'Report Updated',
      reportVersion: summary.reportVersion,
      title: `Campaign data has changed since Report v${summary.reportVersion} was anchored.`,
    };
  }

  if (summary.status === 'confirmed' && summary.confirmations >= 1) {
    return {
      kind: 'verified',
      label: 'Report Verified',
      reportVersion: summary.reportVersion,
      title: `Report v${summary.reportVersion} integrity verified on Cardano Preprod (${summary.confirmations} confirmations).`,
    };
  }

  if (summary.status === 'submitted' || summary.status === 'confirming' || summary.confirmations < 1) {
    return {
      kind: 'pending',
      label: 'Verification Pending',
      reportVersion: summary.reportVersion,
      title: `Report v${summary.reportVersion} fingerprint was submitted and is awaiting blockchain confirmation.`,
    };
  }

  return null;
}

/**
 * Compares live published campaign values against an anchored public snapshot so donors
 * can clearly see when new donations, expenses, or approved records arrived after anchoring.
 */
export function compareLiveCampaignToAnchoredSnapshot(
  campaign: PublicCampaign,
  liveApprovedRecordCount: number | null,
  snapshot: ApprovedPublicReportSnapshot,
): LiveVsAnchoredComparison {
  const changedFields: string[] = [];

  const liveFundsReceived = roundLkrValue(campaign.fundsReceived);
  const liveTotalExpenses = roundLkrValue(campaign.totalExpenses);
  const liveRemainingBalance = roundLkrValue(campaign.remainingBalance);
  const liveFundingTarget = roundLkrValue(campaign.fundingTarget);
  const liveDistProgress = roundLkrValue(campaign.distributionProgress);

  const snapFundsReceived = roundLkrValue(snapshot.financials.fundsReceived);
  const snapTotalExpenses = roundLkrValue(snapshot.financials.totalExpenses);
  const snapRemainingBalance = roundLkrValue(snapshot.financials.remainingBalance);
  const snapFundingTarget = roundLkrValue(snapshot.financials.fundingTarget);
  const snapDistProgress = roundLkrValue(snapshot.financials.distributionProgress);

  if (liveFundsReceived !== snapFundsReceived) {
    changedFields.push('Funds received');
  }
  if (liveTotalExpenses !== snapTotalExpenses) {
    changedFields.push('Total expenses');
  }
  if (liveFundingTarget !== snapFundingTarget) {
    changedFields.push('Funding target');
  }
  if (liveDistProgress !== snapDistProgress) {
    changedFields.push('Aid distribution progress');
  }
  if (
    campaign.name.trim() !== snapshot.campaign.name.trim() ||
    campaign.location.trim() !== snapshot.campaign.location.trim() ||
    campaign.status.trim() !== snapshot.campaign.status.trim()
  ) {
    changedFields.push('Campaign details');
  }

  const anchoredRecordCount =
    (snapshot.approvedEvidence?.length ?? 0) +
    (snapshot.approvedExpenses?.length ?? 0) +
    (snapshot.approvedDistributions?.length ?? 0);

  if (liveApprovedRecordCount !== null && liveApprovedRecordCount !== anchoredRecordCount) {
    changedFields.push('Approved public records');
  }

  return {
    hasChanges: changedFields.length > 0,
    changedFields,
    anchoredRecordCount,
    liveRecordCount: liveApprovedRecordCount,
    anchoredFinancials: {
      fundsReceived: snapFundsReceived,
      totalExpenses: snapTotalExpenses,
      remainingBalance: snapRemainingBalance,
      fundingTarget: snapFundingTarget,
      distributionProgress: snapDistProgress,
    },
    liveFinancials: {
      fundsReceived: liveFundsReceived,
      totalExpenses: liveTotalExpenses,
      remainingBalance: liveRemainingBalance,
      fundingTarget: liveFundingTarget,
      distributionProgress: liveDistProgress,
    },
  };
}

/**
 * Builds the 3-step donor-friendly verification timeline from actual stored and live verification data.
 * Never marks a step completed if its underlying verification failed or is unavailable.
 */
export function deriveVerificationTimelineSteps(
  anchor: ReportAnchorRecord,
  verificationResult: PublicReportVerificationResult | null,
  providerError: string | null,
): VerificationTimelineStep[] {
  const step1Base = {
    stepNumber: 1 as const,
    title: 'Report created',
    description: "An approved report was created from the campaign's public records.",
    timestampIso: anchor.submittedAt || null,
  };

  const step2Base = {
    stepNumber: 2 as const,
    title: 'Report fingerprint recorded',
    description:
      'A digital fingerprint of this report was permanently recorded on the blockchain.',
    timestampIso: anchor.submittedAt || null,
  };

  const blockIso =
    verificationResult?.blockTimeUnix != null
      ? new Date(verificationResult.blockTimeUnix * 1000).toISOString()
      : anchor.blockTimeUnix != null
        ? new Date(anchor.blockTimeUnix * 1000).toISOString()
        : anchor.verifiedAt || null;

  const step3Base = {
    stepNumber: 3 as const,
    title: 'Blockchain confirmation',
    description: 'The blockchain confirms that this report fingerprint was recorded.',
    timestampIso: blockIso,
  };

  if (providerError) {
    return [
      {
        ...step1Base,
        state: 'completed',
        detail: `Report v${anchor.reportVersion} snapshot is available for inspection.`,
      },
      {
        ...step2Base,
        state: anchor.cardanoTxHash ? 'completed' : 'pending',
        detail: anchor.cardanoTxHash
          ? 'A Cardano Preprod transaction hash is attached to this report.'
          : 'Waiting for transaction submission.',
      },
      {
        ...step3Base,
        state: 'unavailable',
        detail: 'Verification service is temporarily unavailable. Retry to check confirmation.',
        timestampIso: null,
      },
    ];
  }

  if (verificationResult) {
    if (verificationResult.outcome === 'verified') {
      return [
        {
          ...step1Base,
          state: 'completed',
          detail: `Report v${anchor.reportVersion} snapshot matches its digital fingerprint.`,
        },
        {
          ...step2Base,
          state: 'completed',
          detail: 'On-chain metadata matches this report version.',
        },
        {
          ...step3Base,
          state: 'completed',
          detail: `Confirmed on Cardano Preprod (${verificationResult.confirmations} block confirmation${verificationResult.confirmations === 1 ? '' : 's'}).`,
        },
      ];
    }

    if (verificationResult.outcome === 'hash_matches_unconfirmed') {
      return [
        {
          ...step1Base,
          state: 'completed',
          detail: `Report v${anchor.reportVersion} matches its recorded fingerprint.`,
        },
        {
          ...step2Base,
          state: 'completed',
          detail: 'Fingerprint found in transaction metadata.',
        },
        {
          ...step3Base,
          state: 'pending',
          detail: 'Transaction is recorded and waiting for full block confirmation.',
          timestampIso: null,
        },
      ];
    }

    if (verificationResult.outcome === 'content_changed') {
      return [
        {
          ...step1Base,
          state: 'warning',
          detail:
            'The current report snapshot no longer matches the recorded digital fingerprint.',
        },
        {
          ...step2Base,
          state: verificationResult.onChainHash ? 'completed' : 'warning',
          detail: 'Original digital fingerprint remains preserved on Cardano.',
        },
        {
          ...step3Base,
          state: verificationResult.transactionConfirmed ? 'completed' : 'pending',
          detail: verificationResult.transactionConfirmed
            ? `Original transaction confirmed (${verificationResult.confirmations} confirmations).`
            : 'Original transaction confirmation pending.',
        },
      ];
    }

    if (verificationResult.outcome === 'metadata_mismatch') {
      return [
        {
          ...step1Base,
          state: 'completed',
          detail: `Report v${anchor.reportVersion} snapshot loaded.`,
        },
        {
          ...step2Base,
          state: 'warning',
          detail:
            'Blockchain metadata does not match the expected report reference or format.',
        },
        {
          ...step3Base,
          state: verificationResult.transactionConfirmed ? 'completed' : 'pending',
          detail: verificationResult.transactionConfirmed
            ? 'Transaction is on-chain, but verification details do not match.'
            : 'Transaction confirmation pending.',
        },
      ];
    }

    // tx_not_found_or_unconfirmed
    return [
      {
        ...step1Base,
        state: 'completed',
        detail: `Report v${anchor.reportVersion} snapshot created.`,
      },
      {
        ...step2Base,
        state: 'pending',
        detail: 'Transaction has not been indexed on Cardano Preprod yet.',
      },
      {
        ...step3Base,
        state: 'pending',
        detail: 'Awaiting independent blockchain confirmation.',
        timestampIso: null,
      },
    ];
  }

  // Initial state before live verification button click: reflect stored DB status conservatively
  const storedConfirmed =
    anchor.confirmationStatus === 'confirmed' && anchor.confirmations >= 1;

  return [
    {
      ...step1Base,
      state: 'completed',
      detail: `Report v${anchor.reportVersion} snapshot ready for independent check.`,
    },
    {
      ...step2Base,
      state: anchor.cardanoTxHash ? 'completed' : 'pending',
      detail: anchor.cardanoTxHash
        ? 'Fingerprint transaction recorded on Cardano Preprod.'
        : 'Awaiting fingerprint transaction.',
    },
    {
      ...step3Base,
      state: storedConfirmed ? 'completed' : 'pending',
      detail: storedConfirmed
        ? `Previously confirmed (${anchor.confirmations} confirmations). Run check for live count.`
        : 'Awaiting blockchain confirmation.',
      timestampIso: storedConfirmed ? blockIso : null,
    },
  ];
}

/**
 * Produces donor-friendly status titles and explanations for all 6 verification states.
 */
export function getDonorStatusPresentation(
  anchor: ReportAnchorRecord,
  verificationResult: PublicReportVerificationResult | null,
  providerError: string | null,
): DonorVerificationStatusDisplay {
  if (providerError) {
    return {
      kind: 'provider_unavailable',
      title: 'Verification Temporarily Unavailable',
      explanation:
        'We could not retrieve live blockchain verification details right now. Please try again in a moment.',
      showRetry: true,
    };
  }

  if (verificationResult) {
    switch (verificationResult.outcome) {
      case 'verified':
        return {
          kind: 'verified',
          title: 'Report Integrity Verified',
          explanation:
            'The published report matches the digital fingerprint recorded on Cardano.',
          showRetry: false,
        };
      case 'hash_matches_unconfirmed':
        return {
          kind: 'hash_matches_unconfirmed',
          title: 'Report Fingerprint Recorded',
          explanation:
            'The report matches its recorded fingerprint, but blockchain confirmation is still pending.',
          showRetry: true,
        };
      case 'content_changed':
        return {
          kind: 'content_changed',
          title: 'Report Has Changed',
          explanation:
            'The current public report no longer matches the previously recorded fingerprint.',
          showRetry: false,
        };
      case 'metadata_mismatch':
        return {
          kind: 'metadata_mismatch',
          title: 'Verification Details Do Not Match',
          explanation:
            'The retrieved blockchain metadata does not match the expected report reference or format.',
          showRetry: true,
        };
      default:
        return {
          kind: 'tx_not_found_or_unconfirmed',
          title: 'Blockchain Confirmation Pending',
          explanation:
            'The transaction has not yet been independently confirmed on Cardano Preprod.',
          showRetry: true,
        };
    }
  }

  if (anchor.confirmationStatus === 'confirmed' && anchor.confirmations >= 1) {
    return {
      kind: 'verified',
      title: 'Report Integrity Verified',
      explanation:
        'The published report matches the digital fingerprint recorded on Cardano.',
      showRetry: false,
    };
  }

  return {
    kind: 'tx_not_found_or_unconfirmed',
    title: 'Blockchain Confirmation Pending',
    explanation:
      'The transaction has not yet been independently confirmed on Cardano Preprod.',
    showRetry: true,
  };
}
