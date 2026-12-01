import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { ActivityRecord, ActivityType } from '../types/disasterFund';
import { INITIAL_ACTIVITIES } from '../data/mockData';

export function mapDbActivityToModel(row: any): ActivityRecord {
  const createdDate = row.created_at
    ? new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(row.created_at))
    : 'Recent';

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

export async function fetchActivities(campaignId?: string): Promise<{ data: ActivityRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: INITIAL_ACTIVITIES, error: null };
  }

  try {
    let query = supabase
      .from('activity_logs')
      .select('*, campaigns(name)')
      .order('created_at', { ascending: false })
      .limit(20);

    if (campaignId) {
      query = query.eq('campaign_id', campaignId);
    }

    const { data, error } = await query;
    if (error) {
      return { data: INITIAL_ACTIVITIES, error: error.message };
    }

    if (!data || data.length === 0) {
      return { data: INITIAL_ACTIVITIES, error: null };
    }

    return {
      data: data.map(mapDbActivityToModel),
      error: null,
    };
  } catch (err) {
    return { data: INITIAL_ACTIVITIES, error: (err as Error).message };
  }
}
