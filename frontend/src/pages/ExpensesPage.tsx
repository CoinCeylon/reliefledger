import { Receipt, Plus, ArrowLeft } from 'lucide-react';
import type { Campaign, ExpenseRecord } from '../types/disasterFund';
import { formatLKR } from '../utils/formatters';
import { AnchorCell, useRecordAnchors } from '../components/AnchorButton';

interface ExpensesPageProps {
  expenses: ExpenseRecord[];
  campaigns: Campaign[];
  onOpenRecordModal: () => void;
  onReturnToOverview: () => void;
}

export function ExpensesPage({
  expenses,
  campaigns,
  onOpenRecordModal,
  onReturnToOverview,
}: ExpensesPageProps) {
  const totalExpensesLkr = expenses.reduce((sum, e) => sum + e.amount, 0);
  const { anchors, addAnchor } = useRecordAnchors('expense', expenses.map((e) => e.id));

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
            PostgreSQL records backed by invoice references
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
                  <th scope="col" className="pb-2.5 px-3 font-medium">Cardano</th>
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
                    <td className="py-3 px-3">
                      <AnchorCell
                        recordType="expense"
                        recordId={e.id}
                        anchor={anchors[e.id]}
                        onAnchored={addAnchor}
                      />
                    </td>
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
    </div>
  );
}
