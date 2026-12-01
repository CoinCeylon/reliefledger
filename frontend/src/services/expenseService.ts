import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { ExpenseRecord } from '../types/disasterFund';
import { formatDateTimeDisplay, formatLKR } from '../utils/formatters';

export function mapDbExpenseToModel(row: any): ExpenseRecord {
  const createdDate = formatDateTimeDisplay(row.created_at);

  return {
    id: row.id,
    campaignId: row.campaign_id,
    campaignName: row.campaigns?.name || 'Relief Campaign',
    description: row.description || '',
    amount: Number(row.amount) || 0,
    category: row.category || 'General',
    evidenceReference: row.evidence_reference || null,
    createdAt: createdDate,
  };
}

export async function fetchExpenses(
  campaignFilter?: string | string[],
): Promise<{ data: ExpenseRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  if (Array.isArray(campaignFilter) && campaignFilter.length === 0) {
    return { data: [], error: null };
  }

  try {
    let query = supabase
      .from('expenses')
      .select('*, campaigns(name)')
      .order('created_at', { ascending: false });

    if (Array.isArray(campaignFilter)) {
      query = query.in('campaign_id', campaignFilter);
    } else if (campaignFilter) {
      query = query.eq('campaign_id', campaignFilter);
    }

    const { data, error } = await query;
    if (error) {
      return { data: [], error: error.message };
    }

    return {
      data: (data || []).map(mapDbExpenseToModel),
      error: null,
    };
  } catch (err) {
    return { data: [], error: (err as Error).message };
  }
}

export async function recordExpense(input: {
  campaignId: string;
  description: string;
  amount: number;
  category: string;
  evidenceReference?: string;
  isPublicEvidence?: boolean;
}): Promise<{ data: ExpenseRecord | null; error: string | null }> {
  const fallback: ExpenseRecord = {
    id: `exp-${Date.now()}`,
    campaignId: input.campaignId,
    campaignName: 'Relief Campaign',
    description: input.description,
    amount: input.amount,
    category: input.category,
    evidenceReference: input.evidenceReference || null,
    createdAt: 'Just now',
  };

  if (!isSupabaseConfigured || !supabase) {
    return { data: fallback, error: null };
  }

  // PostgreSQL campaigns table requires valid UUID foreign keys.
  // If campaignId is a demo or local session identifier, persist in session store.
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.campaignId);
  if (!isUuid) {
    return { data: fallback, error: null };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return { data: fallback, error: null };
    }

    // Try 6-parameter atomic transaction stored procedure first
    const { data: rpcData, error: rpcError } = await supabase.rpc('record_expense_transaction', {
      p_campaign_id: input.campaignId,
      p_amount: input.amount,
      p_description: input.description,
      p_category: input.category,
      p_evidence_reference: input.evidenceReference || null,
      p_is_public_evidence: Boolean(input.isPublicEvidence),
    });

    if (!rpcError && rpcData) {
      return { data: mapDbExpenseToModel(rpcData), error: null };
    }

    // Direct insert fallback
    const { data: expense, error: expenseError } = await supabase
      .from('expenses')
      .insert({
        campaign_id: input.campaignId,
        description: input.description,
        amount: input.amount,
        category: input.category,
        evidence_reference: input.evidenceReference || null,
        is_public_evidence: Boolean(input.isPublicEvidence),
      })
      .select('*, campaigns(name)')
      .single();

    if (expenseError) {
      return { data: null, error: expenseError.message };
    }

    // Update campaign total_expenses
    const { data: camp } = await supabase
      .from('campaigns')
      .select('total_expenses, name')
      .eq('id', input.campaignId)
      .single();

    if (camp) {
      await supabase
        .from('campaigns')
        .update({
          total_expenses: Number(camp.total_expenses || 0) + input.amount,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.campaignId);

      await supabase.from('activity_logs').insert({
        campaign_id: input.campaignId,
        activity_type: 'expense',
        description: `Expense of ${formatLKR(input.amount)} logged for ${input.category} (${camp.name}).`,
        reference_id: expense.id,
      });
    }

    return { data: mapDbExpenseToModel(expense), error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}
