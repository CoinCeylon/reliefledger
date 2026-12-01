import type {
  Campaign,
  CampaignStatus,
  CampaignValidationErrors,
  DashboardSummary,
  NewCampaignInput,
} from '../types/disasterFund';

/**
 * Rounds an LKR value safely to integer cents (2 decimal places) to eliminate
 * IEEE-754 floating-point drift during financial arithmetic.
 */
export function roundLkrValue(amount: number): number {
  if (!Number.isFinite(amount)) {
    return 0;
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/**
 * Formats a numeric amount into Sri Lankan Rupees (LKR) with thousand separators.
 * Supports integer and fractional values cleanly.
 * Example: 2450000 -> "LKR 2,450,000", 1250.5 -> "LKR 1,250.50"
 */
export function formatLKR(amount: number): string {
  const safeValue = roundLkrValue(amount);
  const hasCents = Math.round(Math.abs(safeValue) * 100) % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(Math.abs(safeValue));

  return safeValue < 0 ? `-LKR ${formatted}` : `LKR ${formatted}`;
}

/**
 * Calculates funding progress percentage directly from fundsReceived / fundingTarget.
 * Handles zero/negative targets and decimal inputs safely.
 */
export function calculateFundingProgress(
  fundsReceived: number,
  fundingTarget: number,
): number {
  if (!Number.isFinite(fundingTarget) || fundingTarget <= 0) {
    return 0;
  }
  const safeReceived = Math.max(0, Number.isFinite(fundsReceived) ? fundsReceived : 0);
  const receivedCents = Math.round(safeReceived * 100);
  const targetCents = Math.round(fundingTarget * 100);
  if (targetCents <= 0) {
    return 0;
  }
  return Math.round((receivedCents / targetCents) * 100);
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
 * Calculates remaining unspent balance for a single campaign using exact integer cents.
 * Formula: Campaign Balance = Funds Received - Amount Spent
 */
export function calculateCampaignRemaining(campaign: Pick<Campaign, 'fundsReceived' | 'amountSpent'>): number {
  const receivedCents = Math.round((Number.isFinite(campaign.fundsReceived) ? Math.max(0, campaign.fundsReceived) : 0) * 100);
  const spentCents = Math.round((Number.isFinite(campaign.amountSpent) ? Math.max(0, campaign.amountSpent) : 0) * 100);
  return (receivedCents - spentCents) / 100;
}

/**
 * Aggregates all dashboard KPI totals from the current list of campaigns so that
 * summary cards and financial breakdowns always remain 100% mathematically consistent.
 */
export function calculateDashboardSummary(campaigns: Campaign[]): DashboardSummary {
  const totalFundsReceived = roundLkrValue(
    campaigns.reduce((sum, item) => sum + item.fundsReceived, 0),
  );
  const totalExpenses = roundLkrValue(
    campaigns.reduce((sum, item) => sum + item.amountSpent, 0),
  );
  const availableBalance = roundLkrValue(totalFundsReceived - totalExpenses);
  const activeCampaignCount = campaigns.filter((item) => item.status === 'Active').length;
  const totalFundingTarget = roundLkrValue(
    campaigns.reduce((sum, item) => sum + item.fundingTarget, 0),
  );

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

/**
 * Parses YYYY-MM-DD calendar strings in local time (avoiding UTC off-by-one shifts)
 * and formats ISO timestamps consistently across Dashboard and Public Portal views.
 */
export function formatDisplayDate(isoDate?: string | null): string {
  if (!isoDate) return 'Recent';
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  const parsed = dateOnlyMatch
    ? new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]))
    : new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

/**
 * Formats an ISO timestamp with date and 24-hour time consistently across ledger tables.
 */
export function formatDateTimeDisplay(isoDate?: string | null): string {
  if (!isoDate) return 'Recent';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

/**
 * Standardized status badge styling shared across Dashboard and Public Portal.
 */
export function getCampaignStatusBadgeClass(status: CampaignStatus): string {
  if (status === 'Active') {
    return 'bg-emerald-50 text-[#0B3B2E] ring-1 ring-inset ring-emerald-900/15';
  }
  if (status === 'Paused') {
    return 'bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-900/15';
  }
  return 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-900/10';
}

export interface CampaignImagePreset {
  id: string;
  label: string;
  url: string;
}

export const CAMPAIGN_IMAGE_PRESETS: readonly CampaignImagePreset[] = [
  { id: 'flood', label: 'Flood & Shelter', url: '/images/campaign-flood.jpg' },
  { id: 'food', label: 'Food & Rations', url: '/images/campaign-food.jpg' },
  { id: 'medical', label: 'Medical Supplies', url: '/images/campaign-medical.jpg' },
  { id: 'hub', label: 'Relief Hub', url: '/images/hero-relief.jpg' },
] as const;

/**
 * Resolves a campaign's canonical cover image URL consistently on both Dashboard and Public Portal.
 */
export function resolveCampaignImageUrl(
  imageUrl?: string | null,
  campaignName?: string,
): string {
  const trimmed = imageUrl?.trim();
  if (trimmed && isValidCampaignImageUrl(trimmed)) {
    return trimmed;
  }
  const name = (campaignName || '').toLowerCase();
  if (name.includes('food') || name.includes('ration') || name.includes('nutrition')) {
    return '/images/campaign-food.jpg';
  }
  if (name.includes('medical') || name.includes('health') || name.includes('clinic')) {
    return '/images/campaign-medical.jpg';
  }
  if (name.includes('flood') || name.includes('shelter') || name.includes('water') || name.includes('cyclone')) {
    return '/images/campaign-flood.jpg';
  }
  return '/images/hero-relief.jpg';
}

/**
 * Validates that a custom campaign image URL uses local `/images/`, `https://`, or `http://`.
 */
export function isValidCampaignImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/images/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
