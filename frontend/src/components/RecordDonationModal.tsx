import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X, HandCoins } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';

interface RecordDonationModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  defaultCampaignId?: string;
  onRecordDonation: (payload: {
    campaignId: string;
    amount: number;
    currency: string;
    donationReference: string;
    donationType: string;
  }) => Promise<void>;
}

export function RecordDonationModal({
  isOpen,
  onClose,
  campaigns,
  defaultCampaignId,
  onRecordDonation,
}: RecordDonationModalProps) {
  const [campaignId, setCampaignId] = useState(defaultCampaignId || campaigns[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [donationReference, setDonationReference] = useState('');
  const [donationType, setDonationType] = useState('Corporate CSR');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const amountRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const isDirty = amount.trim() !== '';
  const requestCloseRef = useRef<() => void>(() => {});
  requestCloseRef.current = () => {
    if (loading) return;
    if (isDirty && typeof window !== 'undefined') {
      if (!window.confirm('You have unsaved donation details. Discard changes?')) return;
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      const preferredId =
        defaultCampaignId && campaigns.some((c) => c.id === defaultCampaignId)
          ? defaultCampaignId
          : campaigns[0]?.id || '';
      setCampaignId(preferredId);
      const randRef = `SIM-DON-${Math.floor(Math.random() * 900000 + 100000)}`;
      setDonationReference(randRef);
      setAmount('');
      setErrorMessage(null);
      setLoading(false);

      setTimeout(() => amountRef.current?.focus(), 50);
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const effectiveCampaignId = campaignId || campaigns[0]?.id;
    const numAmount = Number(amount.replace(/,/g, '').trim());
    if (!effectiveCampaignId) {
      setErrorMessage('Please select a relief campaign.');
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMessage('Donation amount must be a positive LKR amount.');
      return;
    }

    setLoading(true);
    try {
      await onRecordDonation({
        campaignId: effectiveCampaignId,
        amount: Math.round(numAmount),
        currency: 'LKR',
        donationReference: donationReference.trim() || `SIM-DON-${Date.now()}`,
        donationType,
      });
      setLoading(false);
      onClose();
    } catch (err) {
      setLoading(false);
      setErrorMessage((err as Error).message || 'Failed to record donation.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-donation-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] transition-opacity"
        onClick={() => requestCloseRef.current()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 ring-1 ring-emerald-900/10">
              <HandCoins className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h2 id="record-donation-title" className="font-display text-lg font-bold text-slate-950">
                Record Simulated Donation
              </h2>
              <p className="text-xs text-slate-500">
                Log a simulated donor contribution to campaign funds
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => requestCloseRef.current()}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        {errorMessage && (
          <div className="mx-6 mt-4 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 border border-red-200">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Allocated Relief Campaign <span className="text-red-500">*</span>
            </label>
            <select
              value={campaignId || campaigns[0]?.id || ''}
              onChange={(e) => setCampaignId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.location} · {c.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Donation Amount (LKR) <span className="text-red-500">*</span>
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-500 font-semibold">
                LKR
              </span>
              <input
                ref={amountRef}
                type="number"
                min={1}
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="50000"
                className="block w-full rounded-md border border-slate-300 py-2 pl-12 pr-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Source Category</label>
              <select
                value={donationType}
                onChange={(e) => setDonationType(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="Corporate CSR">Corporate CSR</option>
                <option value="Public Inflow">Public Inflow</option>
                <option value="Foundation Grant">Foundation Grant</option>
                <option value="Individual Donor">Individual Donor</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Donation Reference</label>
              <input
                type="text"
                value={donationReference}
                onChange={(e) => setDonationReference(e.target.value)}
                placeholder="SIM-DON-..."
                className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <p className="rounded-xl bg-[#F6F7F9] p-3 text-xs text-slate-600 leading-relaxed ring-1 ring-inset ring-slate-900/[0.05]">
            Demo donation. No payment will be processed. Campaign totals update automatically for demonstration tracking.
          </p>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => requestCloseRef.current()}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] disabled:opacity-50 transition-colors"
            >
              {loading ? 'Recording...' : 'Record Donation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
