import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { ActivityRecord, ActivityType } from '../types/disasterFund';
import { INITIAL_ACTIVITIES } from '../data/mockData';
import { formatDateTimeDisplay } from '../utils/formatters';

export function mapDbActivityToModel(row: any): ActivityRecord {
  const createdDate = formatDateTimeDisplay(row.created_at);

  return {
    id: row.id,
    type: (row.activity_type as ActivityType) || 'campaign',
    title:
      row.activity_type === 'donation'
        ? 'Donation recorded'
        : row.activity_type === 'expense'
        ? 'Expense recorded'
        : row.activity_type === 'distribution'
        ? 'Aid distribution recorded'
        : 'Campaign created',
    description: row.description,
    campaignName: row.campaigns?.name || 'Relief Campaign',
    timestamp: createdDate,
    recordLabel: 'PostgreSQL record',
  };
}

export async function fetchActivities(
  campaignFilter?: string | string[],
): Promise<{ data: ActivityRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: INITIAL_ACTIVITIES, error: null };
  }

  if (Array.isArray(campaignFilter) && campaignFilter.length === 0) {
    return { data: [], error: null };
  }

  try {
    let query = supabase
      .from('activity_logs')
      .select('*, campaigns(name)')
      .order('created_at', { ascending: false })
      .limit(20);

    if (Array.isArray(campaignFilter)) {
      query = query.in('campaign_id', campaignFilter);
    } else if (campaignFilter) {
      query = query.eq('campaign_id', campaignFilter);
    }

    const { data, error } = await query;
    if (error) {
      return { data: [], error: error.message };
    }

    if (!data || data.length === 0) {
      return { data: [], error: null };
    }

    return {
      data: data.map(mapDbActivityToModel),
      error: null,
    };
  } catch (err) {
    return { data: [], error: (err as Error).message };
  }
}
