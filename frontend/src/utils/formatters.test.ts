import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCampaignRemaining,
  calculateDashboardSummary,
  calculateFundingProgress,
  clampPercentage,
  filterCampaigns,
  formatDisplayDate,
  formatLKR,
  getCampaignStatusBadgeClass,
  isValidCampaignImageUrl,
  resolveCampaignImageUrl,
  roundLkrValue,
  validateCampaignInput,
} from './formatters';
import { INITIAL_CAMPAIGNS } from '../data/mockData';

test('formatLKR formats positive, zero, decimal, and negative values accurately', () => {
  assert.equal(formatLKR(2450000), 'LKR 2,450,000');
  assert.equal(formatLKR(1125000), 'LKR 1,125,000');
  assert.equal(formatLKR(1250.5), 'LKR 1,250.50');
  assert.equal(formatLKR(0), 'LKR 0');
  assert.equal(formatLKR(-50000), '-LKR 50,000');
  assert.equal(roundLkrValue(0.1 + 0.2), 0.3);
});

test('calculateDashboardSummary matches the exact sample figures and balance formula', () => {
  const summary = calculateDashboardSummary(INITIAL_CAMPAIGNS);

  assert.equal(summary.totalFundsReceived, 2450000);
  assert.equal(summary.totalExpenses, 1125000);
  assert.equal(summary.availableBalance, 1325000);
  assert.equal(
    summary.availableBalance,
    summary.totalFundsReceived - summary.totalExpenses,
  );
  assert.equal(summary.activeCampaignCount, 3);
  assert.equal(summary.totalFundingTarget, 3300000);
  assert.equal(summary.overallFundingPercentage, 74);
  assert.equal(summary.expenseUtilizationPercentage, 46);
});

test('calculateFundingProgress derives percentage strictly from received / target', () => {
  // Flood Relief: 1,100,000 / 1,500,000 = 73.33% -> 73%
  assert.equal(calculateFundingProgress(1100000, 1500000), 73);
  // Emergency Food: 650,000 / 800,000 = 81.25% -> 81%
  assert.equal(calculateFundingProgress(650000, 800000), 81);
  // Essential Medical Supplies: 700,000 / 1,000,000 = 70%
  assert.equal(calculateFundingProgress(700000, 1000000), 70);
  // Edge cases
  assert.equal(calculateFundingProgress(0, 500000), 0);
  assert.equal(calculateFundingProgress(500000, 0), 0);
  assert.equal(clampPercentage(125), 100);
  assert.equal(clampPercentage(-10), 0);
});

test('calculateCampaignRemaining sums across campaigns to equal availableBalance', () => {
  const sumOfCampaignBalances = INITIAL_CAMPAIGNS.reduce(
    (sum, c) => sum + calculateCampaignRemaining(c),
    0,
  );
  const summary = calculateDashboardSummary(INITIAL_CAMPAIGNS);
  assert.equal(sumOfCampaignBalances, summary.availableBalance);
});

test('filterCampaigns matches by name, location, or description case-insensitively', () => {
  assert.equal(filterCampaigns(INITIAL_CAMPAIGNS, '').length, 3);
  assert.equal(filterCampaigns(INITIAL_CAMPAIGNS, 'Northern').length, 1);
  assert.equal(filterCampaigns(INITIAL_CAMPAIGNS, 'Northern')[0].name, 'Emergency Food Assistance');
  assert.equal(filterCampaigns(INITIAL_CAMPAIGNS, 'medical').length, 1);
  assert.equal(filterCampaigns(INITIAL_CAMPAIGNS, 'nonexistent-query').length, 0);
});

test('validateCampaignInput rejects empty or invalid inputs and accepts valid data', () => {
  const emptyErrors = validateCampaignInput({
    name: '',
    location: '',
    fundingTarget: '',
    description: '',
  });
  assert.ok(emptyErrors.name);
  assert.ok(emptyErrors.location);
  assert.ok(emptyErrors.fundingTarget);
  assert.ok(emptyErrors.description);

  const negativeTargetErrors = validateCampaignInput({
    name: 'Coastal Shelter Kits',
    location: 'Southern Province, Sri Lanka',
    fundingTarget: '-50000',
    description: 'Emergency waterproof tarpaulins and drinking water packs.',
  });
  assert.ok(negativeTargetErrors.fundingTarget);
  assert.equal(negativeTargetErrors.name, undefined);

  const validErrors = validateCampaignInput({
    name: 'Coastal Shelter Kits',
    location: 'Southern Province, Sri Lanka',
    fundingTarget: '500000',
    description: 'Emergency waterproof tarpaulins and drinking water packs for displaced families.',
  });
  assert.deepEqual(validErrors, {});
});

test('calculateDashboardSummary avoids IEEE-754 decimal drift when summing cents', () => {
  const summary = calculateDashboardSummary([
    { ...INITIAL_CAMPAIGNS[0], fundsReceived: 100.1, amountSpent: 30.05, fundingTarget: 500.25 },
    { ...INITIAL_CAMPAIGNS[1], fundsReceived: 200.2, amountSpent: 70.1, fundingTarget: 499.75 },
  ]);
  assert.equal(summary.totalFundsReceived, 300.3);
  assert.equal(summary.totalExpenses, 100.15);
  assert.equal(summary.availableBalance, 200.15);
  assert.equal(summary.totalFundingTarget, 1000);
});

test('formatDisplayDate, image resolution, and status badges stay consistent', () => {
  assert.equal(formatDisplayDate('2026-12-01'), '01 Dec 2026');
  assert.equal(formatDisplayDate(null), 'Recent');
  assert.equal(resolveCampaignImageUrl('/images/campaign-food.jpg', 'Anything'), '/images/campaign-food.jpg');
  assert.equal(resolveCampaignImageUrl(null, 'Pera flood relief'), '/images/campaign-flood.jpg');
  assert.equal(isValidCampaignImageUrl('https://example.org/photo.jpg'), true);
  assert.equal(isValidCampaignImageUrl('javascript:alert(1)'), false);
  assert.ok(getCampaignStatusBadgeClass('Active').includes('emerald'));
  assert.ok(getCampaignStatusBadgeClass('Paused').includes('amber'));
});
