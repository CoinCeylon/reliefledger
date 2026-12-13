import { useCallback, useEffect, useState } from 'react';
import { Receipt, Plus, ArrowLeft, Package, FileText, ShieldCheck, ExternalLink } from 'lucide-react';
import type { Campaign, ExpenseRecord } from '../types/disasterFund';
import {
  approveRedactedPublicInvoice,
  fetchCampaignInventory,
  fetchInvoiceDocuments,
  getInvoiceSignedUrl,
  type InventoryItemRecord,
  type InvoiceDocumentRecord,
} from '../services/accountabilityService';
import { formatLKR } from '../utils/formatters';

interface ExpensesPageProps {
  expenses: ExpenseRecord[];
  campaigns: Campaign[];
  organizationId?: string | null;
  onOpenRecordModal: () => void;
  onReturnToOverview: () => void;
}

export function ExpensesPage({
  expenses,
  campaigns,
  organizationId,
  onOpenRecordModal,
  onReturnToOverview,
}: ExpensesPageProps) {
  const totalExpensesLkr = expenses.reduce((sum, e) => sum + e.amount, 0);
  const [inventory, setInventory] = useState<InventoryItemRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceDocumentRecord[]>([]);
  const [invoiceNotice, setInvoiceNotice] = useState<string | null>(null);

  const loadAccountabilityData = useCallback(async () => {
    const [invRes, docRes] = await Promise.all([
      fetchCampaignInventory('all'),
      fetchInvoiceDocuments('all'),
    ]);
    setInventory(invRes.data);
    setInvoices(docRes.data);
  }, []);

  useEffect(() => {
    void loadAccountabilityData();
  }, [loadAccountabilityData, expenses.length]);

  const handleOpenSignedInvoice = async (path: string) => {
    const url = await getInvoiceSignedUrl(path);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setInvoiceNotice('Unable to generate signed invoice URL. Verify your organization session.');
    }
  };

  const handleApproveRedacted = async (doc: InvoiceDocumentRecord, file: File) => {
    setInvoiceNotice(null);
    const res = await approveRedactedPublicInvoice({
      documentId: doc.id,
      organizationId: organizationId || doc.organizationId,
      campaignId: doc.campaignId,
      redactedFile: file,
    });
    if (res.error) {
      setInvoiceNotice(res.error);
      return;
    }
    setInvoiceNotice(`Approved redacted public copy for ${doc.originalFilename}.`);
    await loadAccountabilityData();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Relief Operations · Procurement &amp; Logistics
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            Relief Expenses
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Track procurements, vendor invoices, and regional dispatch costs against allocated budgets.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onReturnToOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden={true} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={onOpenRecordModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden={true} />
            <span>Record Expense</span>
          </button>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Recorded Expenses</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {formatLKR(totalExpensesLkr)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Disbursements logged across {campaigns.length} campaigns
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Expense Invoices Logged</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {expenses.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Expense records backed by invoice references
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Expense</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-950 tabular-nums">
            {expenses.length > 0 ? formatLKR(totalExpensesLkr / expenses.length) : 'LKR 0'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Mean disbursement per logged transaction</p>
        </div>
      </div>

      {/* Table */}
      <section aria-label="Expenses history" className="surface-card rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Relief Expenditure Records
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Reconciles campaign spent totals in real time
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {expenses.length} records
          </span>
        </div>

        {expenses.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-medium text-slate-400">
                  <th scope="col" className="pb-2.5 pr-4 font-medium">Campaign</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Description</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Category</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Evidence Ref</th>
                  <th scope="col" className="pb-2.5 px-3 font-medium">Date</th>
                  <th scope="col" className="pb-2.5 pl-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 pr-4 font-medium text-slate-900 text-sm">
                      {e.campaignName}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 max-w-xs truncate">
                      {e.description}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {e.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-500">
                      {e.evidenceReference || '—'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500">{e.createdAt}</td>
                    <td className="py-3 pl-3 text-right font-mono text-sm font-bold text-slate-950 tabular-nums">
                      {formatLKR(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center">
            <Receipt className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-900">No expenses recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Log relief procurement and operational costs to maintain transparent spend tracking.
            </p>
            <button
              type="button"
              onClick={onOpenRecordModal}
              className="mt-4 rounded-lg bg-[#0B3B2E] px-4 py-2 text-xs font-semibold text-white"
            >
              + Record Expense
            </button>
          </div>
        )}
      </section>

      {/* Campaign Inventory Stock */}
      <section aria-label="Campaign inventory" className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-[#0B3B2E]" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-950">
                Campaign Inventory Stock ({inventory.length})
              </h3>
              <p className="text-xs text-slate-500">
                Created atomically from itemized aid procurement · Batch-costed with non-negative stock guards
              </p>
            </div>
          </div>
        </div>
        {inventory.length === 0 ? (
          <p className="text-xs text-slate-500">
            No procurement inventory recorded yet. Use Record Expense → Itemized Aid Procurement to stock supplies.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="pb-2 pr-3">Item</th>
                  <th className="pb-2 px-2">Campaign</th>
                  <th className="pb-2 px-2 text-right">Purchased</th>
                  <th className="pb-2 px-2 text-right">Reserved</th>
                  <th className="pb-2 px-2 text-right">Distributed</th>
                  <th className="pb-2 px-2 text-right">Available</th>
                  <th className="pb-2 pl-2 text-right">Remaining Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventory.map((item) => {
                  const campName = campaigns.find((c) => c.id === item.campaignId)?.name || 'Campaign';
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {item.itemName} <span className="font-normal text-slate-500">({item.unit})</span>
                      </td>
                      <td className="py-2.5 px-2 text-slate-600">{campName}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{item.purchasedQuantity} {item.unit}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-700">{item.reservedQuantity} {item.unit}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-800">{item.distributedQuantity} {item.unit}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-[#0B1F3A]">{item.availableQuantity} {item.unit}</td>
                      <td className="py-2.5 pl-2 text-right font-mono font-semibold">{formatLKR(item.remainingValue)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Supporting Invoices (Private Originals + Approved Redacted Public Copies) */}
      <section aria-label="Supporting invoices" className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <FileText className="h-4 w-4 text-[#0B3B2E]" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Supporting Invoices &amp; Evidence ({invoices.length})
            </h3>
            <p className="text-xs text-slate-500">
              Original invoices stay private by default. Explicitly upload a redacted copy to approve for public donor viewing.
            </p>
          </div>
        </div>
        {invoiceNotice && (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
            {invoiceNotice}
          </p>
        )}
        {invoices.length === 0 ? (
          <p className="text-xs text-slate-500">No private invoices uploaded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {invoices.map((doc) => (
              <li key={doc.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{doc.originalFilename}</p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    Private SHA-256: {doc.originalSha256.slice(0, 20)}... ·{' '}
                    {doc.isPublicApproved ? 'Public redacted copy approved' : 'Private only'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenSignedInvoice(doc.originalStoragePath)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3 w-3" /> View Private Original
                  </button>
                  {!doc.isPublicApproved ? (
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0B3B2E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#082C22]">
                      <ShieldCheck className="h-3 w-3" /> Approve Redacted Public Copy
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleApproveRedacted(doc, f);
                        }}
                      />
                    </label>
                  ) : (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Public Copy Approved
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
