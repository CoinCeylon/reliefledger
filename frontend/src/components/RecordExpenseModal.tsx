import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X, Receipt } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';

interface RecordExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  defaultCampaignId?: string;
  onRecordExpense: (payload: {
    campaignId: string;
    description: string;
    amount: number;
    category: string;
    evidenceReference?: string;
    isPublicEvidence?: boolean;
  }) => Promise<void>;
}

export function RecordExpenseModal({
  isOpen,
  onClose,
  campaigns,
  defaultCampaignId,
  onRecordExpense,
}: RecordExpenseModalProps) {
  const [campaignId, setCampaignId] = useState(defaultCampaignId || campaigns[0]?.id || '');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Logistics');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [isPublicEvidence, setIsPublicEvidence] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const descRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const isDirty = description.trim() !== '' || amount.trim() !== '' || isPublicEvidence;
  const requestCloseRef = useRef<() => void>(() => {});
  requestCloseRef.current = () => {
    if (loading) return;
    if (isDirty && typeof window !== 'undefined') {
      if (!window.confirm('You have unsaved expense details. Discard changes?')) return;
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
      setDescription('');
      setAmount('');
      setEvidenceRef(`INV-EXP-${Math.floor(Math.random() * 90000 + 10000)}`);
      setIsPublicEvidence(false);
      setErrorMessage(null);
      setLoading(false);

      setTimeout(() => descRef.current?.focus(), 50);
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
    if (!description.trim()) {
      setErrorMessage('Please provide an expense description.');
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMessage('Expense amount must be a positive LKR amount.');
      return;
    }

    setLoading(true);
    try {
      await onRecordExpense({
        campaignId: effectiveCampaignId,
        description: description.trim(),
        amount: Math.round(numAmount),
        category,
        evidenceReference: evidenceRef.trim() || undefined,
        isPublicEvidence,
      });
      setLoading(false);
      onClose();
    } catch (err) {
      setLoading(false);
      setErrorMessage((err as Error).message || 'Failed to record expense.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-expense-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] transition-opacity"
        onClick={() => requestCloseRef.current()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800 ring-1 ring-slate-900/10">
              <Receipt className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h2 id="record-expense-title" className="font-display text-lg font-bold text-slate-950">
                Record Relief Expense
              </h2>
              <p className="text-xs text-slate-500">
                Log procurement, freight, or field disbursements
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
              Relief Campaign <span className="text-red-500">*</span>
            </label>
            <select
              value={campaignId || campaigns[0]?.id || ''}
              onChange={(e) => setCampaignId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.location})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Expense Description <span className="text-red-500">*</span>
            </label>
            <input
              ref={descRef}
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Purchase of 200 water purification filter kits"
              className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Amount (LKR) <span className="text-red-500">*</span>
              </label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-500 font-semibold">
                  LKR
                </span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="25000"
                  className="block w-full rounded-md border border-slate-300 py-2 pl-12 pr-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="Logistics">Logistics &amp; Transport</option>
                <option value="Food & Nutrition">Food &amp; Nutrition</option>
                <option value="Medical Supplies">Medical Supplies</option>
                <option value="Shelter">Shelter &amp; Bedding</option>
                <option value="Sanitation">Water &amp; Sanitation</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Evidence Reference (Receipt / Invoice ID)
            </label>
            <input
              type="text"
              value={evidenceRef}
              onChange={(e) => setEvidenceRef(e.target.value)}
              placeholder="INV-..."
              className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8F9FA] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isPublicEvidence}
              onChange={(e) => setIsPublicEvidence(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B3B2E] focus:ring-[#0B3B2E]"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="font-semibold text-slate-900 block">
                Approve receipt summary for Public Transparency Portal
              </strong>
              Only approved non-personal expense summaries are shown to public donors.
            </span>
          </label>

          <p className="rounded-xl bg-[#F6F7F9] p-3 text-xs text-slate-600 leading-relaxed ring-1 ring-inset ring-slate-900/[0.05]">
            Accountability note: Recording an expense automatically updates the campaign&apos;s total spent balance and adjusts the organization&apos;s available funding pool.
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
              {loading ? 'Logging...' : 'Record Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
