import { useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, CheckCircle2, HandCoins, ShieldAlert } from 'lucide-react';
import type { PublicCampaign, PublicSimulatedDonationResponse } from '../../types/disasterFund';
import { submitPublicSimulatedDonation } from '../../services/publicPortalService';
import { formatLKR, roundLkrValue } from '../../utils/formatters';

interface PublicDonationPanelProps {
  campaign: PublicCampaign;
  onDonationConfirmed: (response: PublicSimulatedDonationResponse) => void;
}

const PRESET_AMOUNTS = [500, 1000, 2500, 5000] as const;

export function PublicDonationPanel({
  campaign,
  onDonationConfirmed,
}: PublicDonationPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState<number | null>(1000);
  const [customAmount, setCustomAmount] = useState<string>('1000');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicSimulatedDonationResponse | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `pub-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  const isActive = campaign.status === 'Active';

  const handlePresetClick = (amount: number) => {
    setSelectedPreset(amount);
    setCustomAmount(String(amount));
    setErrorMessage(null);
  };

  const handleCustomChange = (value: string) => {
    setCustomAmount(value);
    const num = Number(value);
    setSelectedPreset(PRESET_AMOUNTS.includes(num as any) ? num : null);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isActive) {
      setErrorMessage(`This campaign is currently ${campaign.status}. Only Active campaigns accept simulated contributions.`);
      return;
    }

    const parsed = roundLkrValue(Number(customAmount.replace(/,/g, '').trim()));
    if (!Number.isFinite(parsed) || parsed < 100) {
      setErrorMessage('Please enter a simulated amount of at least LKR 100.');
      return;
    }
    if (parsed > 100000000) {
      setErrorMessage('Maximum single simulated contribution is LKR 100,000,000.');
      return;
    }

    setSubmitting(true);
    const { data, error } = await submitPublicSimulatedDonation(
      campaign.id,
      parsed,
      idempotencyKey,
    );
    setSubmitting(false);

    if (error || !data) {
      setErrorMessage(error || 'Unable to record simulated donation. Please try again.');
      return;
    }

    setReceipt(data);
    // Rotate idempotency key for a future distinct contribution
    setIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `pub-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    onDonationConfirmed(data);
  };

  return (
    <aside
      aria-label="Simulated donation panel"
      className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs"
    >
      <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-[#0B3B2E]">
          <HandCoins className="h-5 w-5" aria-hidden={true} />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
            Simulate a Contribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Support without creating an account
          </p>
        </div>
      </div>

      {/* Campaign Summary */}
      <div className="mt-4 rounded-lg bg-[#F6F7F9] p-3.5 border border-slate-200/70">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Selected Campaign
        </p>
        <p className="mt-1 text-sm font-bold text-[#0B1F3A]">{campaign.name}</p>
        <p className="mt-0.5 text-xs text-slate-600">
          Organised by {campaign.organizationName} · {campaign.location}
        </p>
        <div className="mt-2.5 flex items-center justify-between text-xs border-t border-slate-200/80 pt-2">
          <span className="text-slate-500">Reported received</span>
          <span className="font-mono font-bold text-[#0B3B2E] tabular-nums">
            {formatLKR(campaign.fundsReceived)}
          </span>
        </div>
      </div>

      {receipt && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden={true} />
            <div className="space-y-1">
              <p className="font-bold text-sm text-emerald-950">
                Simulated Donation Recorded
              </p>
              <p className="text-emerald-900">
                Thank you for testing transparent relief inflows. Your simulated contribution of{' '}
                <strong className="font-mono">{formatLKR(receipt.donation.amount)}</strong> has been recorded in PostgreSQL.
              </p>
              <p className="font-mono text-[11px] bg-white/80 rounded px-2 py-1 border border-emerald-200/80 inline-block mt-1">
                Ref: {receipt.donation.donationReference}
              </p>
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden={true} />
          <p>{errorMessage}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <span className="block text-xs font-semibold text-[#0B1F3A]">
            Choose Preset Amount (LKR)
          </span>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            {PRESET_AMOUNTS.map((preset) => {
              const active = selectedPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={!isActive || submitting}
                  onClick={() => handlePresetClick(preset)}
                  className={`min-h-[48px] rounded-lg border px-3 font-mono text-sm font-semibold tabular-nums transition-colors ${
                    active
                      ? 'border-[#0B3B2E] bg-[#0B3B2E] text-white'
                      : 'border-slate-300 bg-white text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-slate-50'
                  } disabled:opacity-50`}
                >
                  LKR {preset.toLocaleString()}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="public-custom-donation-amount"
            className="block text-xs font-semibold text-[#0B1F3A]"
          >
            Or Enter Custom Amount (LKR)
          </label>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-500">
              LKR
            </span>
            <input
              id="public-custom-donation-amount"
              type="number"
              min={100}
              max={100000000}
              step="any"
              required
              disabled={!isActive || submitting}
              value={customAmount}
              onChange={(e) => handleCustomChange(e.target.value)}
              placeholder="1000"
              className="block min-h-[48px] w-full rounded-lg border border-slate-300 bg-white pl-12 pr-4 font-mono text-sm font-semibold text-[#0B1F3A] tabular-nums focus:border-[#0B3B2E] focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Minimum LKR 100 · Updates reported campaign funds immediately.
          </p>
        </div>

        {/* Simulated Payment Notice */}
        <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs text-amber-950 leading-relaxed">
          <div className="flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden={true} />
            <p>
              <strong>Simulated Payment Notice:</strong> This is a UniHack 2026 transparency prototype. No real money, bank card details, or payment gateway charges are collected or represented as actual cash transfers.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={!isActive || submitting}
          className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#0B3B2E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#082C22] disabled:opacity-50 transition-colors"
        >
          {submitting
            ? 'Recording Simulated Donation...'
            : isActive
              ? 'Confirm Simulated Donation'
              : `Campaign ${campaign.status}`}
        </button>
      </form>
    </aside>
  );
}
