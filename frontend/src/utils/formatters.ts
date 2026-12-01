import type {
  Campaign,
  CampaignValidationErrors,
  DashboardSummary,
  NewCampaignInput,
} from '../types/disasterFund';

/**
 * Formats a numeric amount into Sri Lankan Rupees (LKR) with thousand separators.
 * Example: 2450000 -> "LKR 2,450,000"
 */
export function formatLKR(amount: number): string {
  const safeValue = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.abs(safeValue));

  return safeValue < 0 ? `-LKR ${formatted}` : `LKR ${formatted}`;
}

/**
 * Calculates funding progress percentage directly from fundsReceived / fundingTarget.
 * Never hardcoded — always derived from financial values.
 */
export function calculateFundingProgress(
  fundsReceived: number,
  fundingTarget: number,
): number {
  if (!Number.isFinite(fundingTarget) || fundingTarget <= 0) {
    return 0;
  }
  const safeReceived = Math.max(0, Number.isFinite(fundsReceived) ? fundsReceived : 0);
  return Math.round((safeReceived / fundingTarget) * 100);
}

/**
 * Clamps any percentage value to 0–100 for safe visual progress bar rendering.
 */
export function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, value));
}

/**
 * Calculates updated distribution progress from dispatched aid quantity.
 * Uses a baseline operational milestone scale (every 10 relief units = +2%, minimum +1% per dispatch),
 * clamped to 100%, so distribution progress updates predictably and independently from funding progress.
 */
export function calculateDistributionProgress(
  currentProgress: number,
  quantityDispatched: number,
): number {
  const safeCurrent = clampPercentage(currentProgress);
  if (!Number.isFinite(quantityDispatched) || quantityDispatched <= 0) {
    return safeCurrent;
  }
  const increment = Math.max(1, Math.round(quantityDispatched / 5));
  return clampPercentage(safeCurrent + increment);
}

/**
 * Calculates remaining unspent balance for a single campaign.
 * Formula: Campaign Balance = Funds Received - Amount Spent
 */
export function calculateCampaignRemaining(campaign: Pick<Campaign, 'fundsReceived' | 'amountSpent'>): number {
  return campaign.fundsReceived - campaign.amountSpent;
}

/**
 * Aggregates all dashboard KPI totals from the current list of campaigns so that
 * summary cards and financial breakdowns always remain 100% mathematically consistent.
 */
export function calculateDashboardSummary(campaigns: Campaign[]): DashboardSummary {
  const totalFundsReceived = campaigns.reduce((sum, item) => sum + item.fundsReceived, 0);
  const totalExpenses = campaigns.reduce((sum, item) => sum + item.amountSpent, 0);
  const availableBalance = totalFundsReceived - totalExpenses;
  const activeCampaignCount = campaigns.filter((item) => item.status === 'Active').length;
  const totalFundingTarget = campaigns.reduce((sum, item) => sum + item.fundingTarget, 0);

  const overallFundingPercentage = calculateFundingProgress(
    totalFundsReceived,
    totalFundingTarget,
  );
  const expenseUtilizationPercentage =
    totalFundsReceived > 0
      ? Math.round((totalExpenses / totalFundsReceived) * 100)
      : 0;

  return {
    totalFundsReceived,
    totalExpenses,
    availableBalance,
    activeCampaignCount,
    totalFundingTarget,
    overallFundingPercentage,
    expenseUtilizationPercentage,
  };
}

/**
 * Filters campaigns by a search query across name, location, status, or description.
 */
export function filterCampaigns(campaigns: Campaign[], query: string): Campaign[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return campaigns;
  }

  return campaigns.filter((campaign) => {
    return (
      campaign.name.toLowerCase().includes(normalized) ||
      campaign.location.toLowerCase().includes(normalized) ||
      campaign.description.toLowerCase().includes(normalized) ||
      campaign.status.toLowerCase().includes(normalized)
    );
  });
}

/**
 * Validates fields for the Create Campaign modal.
 * Returns an object of field errors; an empty object means valid input.
 */
export function validateCampaignInput(
  input: NewCampaignInput,
): CampaignValidationErrors {
  const errors: CampaignValidationErrors = {};

  const trimmedName = input.name.trim();
  const trimmedLocation = input.location.trim();
  const trimmedDescription = input.description.trim();
  const parsedTarget = Number(input.fundingTarget.replace(/,/g, '').trim());

  if (!trimmedName) {
    errors.name = 'Campaign name is required.';
  } else if (trimmedName.length < 4) {
    errors.name = 'Campaign name must be at least 4 characters.';
  }

  if (!trimmedLocation) {
    errors.location = 'Location is required.';
  } else if (trimmedLocation.length < 3) {
    errors.location = 'Please enter a valid province, district, or area.';
  }

  if (!input.fundingTarget.trim()) {
    errors.fundingTarget = 'Funding target is required.';
  } else if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
    errors.fundingTarget = 'Funding target must be a positive LKR amount.';
  } else if (parsedTarget < 10000) {
    errors.fundingTarget = 'Funding target must be at least LKR 10,000.';
  }

  if (!trimmedDescription) {
    errors.description = 'Campaign description is required.';
  } else if (trimmedDescription.length < 15) {
    errors.description =
      'Please provide a brief description (at least 15 characters).';
  }

  return errors;
}

/**
 * Formats the current system date for the dashboard welcome header.
 */
export function formatSystemDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats a short relative or timestamp string for newly added demo records.
 */
export function formatActivityTime(date: Date = new Date()): string {
  const timeString = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `Today, ${timeString}`;
}
