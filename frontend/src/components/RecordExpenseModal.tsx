import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Receipt, Trash2, Upload, X } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import {
  ALLOWED_UNITS,
  computeProcurementLineTotal,
  computeProcurementTotal,
  recordProcurementExpense,
  uploadPrivateInvoiceDocument,
  validateInvoiceFile,
  type MeasurementUnit,
  type ProcurementLineInput,
} from '../services/accountabilityService';
import { formatLKR } from '../utils/formatters';

interface RecordExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  defaultCampaignId?: string;
  organizationId?: string | null;
  onProcurementRecorded?: () => Promise<void> | void;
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
  organizationId,
  onProcurementRecorded,
  onRecordExpense,
}: RecordExpenseModalProps) {
  const [mode, setMode] = useState<'procurement' | 'standard'>('procurement');
  const [campaignId, setCampaignId] = useState(defaultCampaignId || campaigns[0]?.id || '');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Transportation');
  const [supplierName, setSupplierName] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [isPublicEvidence, setIsPublicEvidence] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [lines, setLines] = useState<
    Array<{
      itemName: string;
      category: string;
      purchasedQuantity: string;
      unit: MeasurementUnit;
      unitPrice: string;
      batchReference: string;
    }>
  >([
    {
      itemName: '',
      category: 'Food & Nutrition',
      purchasedQuantity: '',
      unit: 'kg',
      unitPrice: '',
      batchReference: '',
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const descRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const isDirty =
    description.trim() !== '' ||
    amount.trim() !== '' ||
    supplierName.trim() !== '' ||
    invoiceFile !== null ||
    lines.some((l) => l.itemName.trim() !== '' || l.purchasedQuantity !== '' || l.unitPrice !== '') ||
    isPublicEvidence;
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
      setMode('procurement');
      setDescription('');
      setAmount('');
      setSupplierName('');
      setPurchaseDate(new Date().toISOString().split('T')[0]);
      setInternalNotes('');
      setInvoiceFile(null);
      setLines([
        {
          itemName: '',
          category: 'Food & Nutrition',
          purchasedQuantity: '',
          unit: 'kg',
          unitPrice: '',
          batchReference: '',
        },
      ]);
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
    if (!effectiveCampaignId) {
      setErrorMessage('Please select a relief campaign.');
      return;
    }

    if (invoiceFile) {
      const fileErr = validateInvoiceFile(invoiceFile);
      if (fileErr) {
        setErrorMessage(fileErr);
        return;
      }
    }

    if (mode === 'procurement') {
      const parsedLines: ProcurementLineInput[] = [];
      for (const l of lines) {
        const qty = Number(l.purchasedQuantity);
        const price = Number(l.unitPrice);
        if (!l.itemName.trim() || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
          setErrorMessage('Every procurement line item requires an item name, positive quantity, and valid unit price.');
          return;
        }
        parsedLines.push({
          itemName: l.itemName.trim(),
          category: l.category,
          purchasedQuantity: qty,
          unit: l.unit,
          unitPrice: price,
          batchReference: l.batchReference.trim() || undefined,
        });
      }

      setLoading(true);
      try {
        const procRes = await recordProcurementExpense({
          campaignId: effectiveCampaignId,
          supplierName,
          invoiceReference: evidenceRef,
          purchaseDate: purchaseDate || new Date().toISOString().split('T')[0],
          description: description.trim() || `Itemized procurement (${parsedLines.length} items)`,
          items: parsedLines,
          isPublicEvidence,
          internalNotes,
        });
        if (!procRes.ok) {
          setLoading(false);
          setErrorMessage(procRes.error || 'Failed to record itemized procurement.');
          return;
        }
        if (invoiceFile && organizationId) {
          const invRes = await uploadPrivateInvoiceDocument({
            organizationId,
            campaignId: effectiveCampaignId,
            expenseId: procRes.expenseId || null,
            documentType: 'invoice',
            file: invoiceFile,
          });
          if (invRes.error) {
            setLoading(false);
            setErrorMessage(`Procurement saved, but invoice upload failed: ${invRes.error}`);
            await onProcurementRecorded?.();
            return;
          }
        }
        await onProcurementRecorded?.();
        setLoading(false);
        onClose();
        return;
      } catch (err) {
        setLoading(false);
        setErrorMessage((err as Error).message || 'Failed to record procurement.');
        return;
      }
    }

    const numAmount = Number(amount.replace(/,/g, '').trim());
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

      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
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
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('procurement')}
              className={`rounded-md py-1.5 transition-colors ${
                mode === 'procurement' ? 'bg-white text-[#0B3B2E] shadow-xs' : 'text-slate-600'
              }`}
            >
              Itemized Aid Procurement
            </button>
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`rounded-md py-1.5 transition-colors ${
                mode === 'standard' ? 'bg-white text-[#0B3B2E] shadow-xs' : 'text-slate-600'
              }`}
            >
              Non-Procurement Expense
            </button>
          </div>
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
              {mode === 'procurement' ? 'Procurement Summary' : 'Expense Description'}{' '}
              {mode === 'standard' && <span className="text-red-500">*</span>}
            </label>
            <input
              ref={descRef}
              type="text"
              required={mode === 'standard'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                mode === 'procurement'
                  ? 'e.g. Dry rations batch procurement for flood relief'
                  : 'e.g. Truck transport & fuel to Peradeniya'
              }
              className="mt-1 block w-full rounded-md border border-slate-300 py-2 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {mode === 'procurement' ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8F9FA] p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Supplier Business Name</label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="e.g. Lanka Wholesale Traders"
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Purchase Date</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Purchase Line Items (Auto-adds to Inventory)</span>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      {
                        itemName: '',
                        category: 'Food & Nutrition',
                        purchasedQuantity: '',
                        unit: 'kg',
                        unitPrice: '',
                        batchReference: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B3B2E] hover:bg-slate-50"
                >
                  <Plus className="h-3 w-3" /> Add Item
                </button>
              </div>

              <div className="space-y-2">
                {lines.map((line, idx) => {
                  const lineTotal = computeProcurementLineTotal(
                    Number(line.purchasedQuantity),
                    Number(line.unitPrice),
                  );
                  return (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2 text-xs">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          placeholder="Item (e.g. Wheat flour)"
                          value={line.itemName}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, itemName: e.target.value } : it)),
                            )
                          }
                          className="sm:col-span-4 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          placeholder="Qty"
                          value={line.purchasedQuantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, purchasedQuantity: e.target.value } : it,
                              ),
                            )
                          }
                          className="sm:col-span-2 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                        />
                        <select
                          value={line.unit}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, unit: e.target.value as MeasurementUnit } : it,
                              ),
                            )
                          }
                          className="sm:col-span-2 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          {ALLOWED_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Unit LKR"
                          value={line.unitPrice}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, unitPrice: e.target.value } : it)),
                            )
                          }
                          className="sm:col-span-2 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                        />
                        <div className="sm:col-span-2 flex items-center justify-between gap-1">
                          <span className="font-mono font-semibold text-[#0B1F3A] text-[11px]">
                            {formatLKR(lineTotal)}
                          </span>
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label="Remove item"
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-bold text-[#0B1F3A]">
                <span>Total Procurement Expenditure (counted once):</span>
                <span className="font-mono">
                  {formatLKR(
                    computeProcurementTotal(
                      lines.map((l) => ({
                        purchasedQuantity: Number(l.purchasedQuantity),
                        unitPrice: Number(l.unitPrice),
                      })),
                    ),
                  )}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Private Supporting Invoice (PDF / PNG / JPEG / WebP, max 10 MB)
                </label>
                <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-600 hover:bg-slate-50">
                  <Upload className="h-4 w-4 text-slate-500" />
                  <span className="truncate">
                    {invoiceFile ? `${invoiceFile.name} (${(invoiceFile.size / 1024).toFixed(1)} KB)` : 'Choose private invoice file (never auto-published)'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => setInvoiceFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Internal Notes (Private — never public)</label>
                <input
                  type="text"
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Optional internal audit notes"
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
          ) : (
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
                    required={mode === 'standard'}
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
                  <option value="Transportation">Transportation</option>
                  <option value="Logistics">Logistics</option>
                  <option value="Medical Services">Medical Services</option>
                  <option value="Operational Expenses">Operational Expenses</option>
                  <option value="Other">Other Legitimate Expense</option>
                </select>
              </div>
            </div>
          )}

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
