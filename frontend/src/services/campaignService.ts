import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Campaign, NewCampaignInput } from '../types/disasterFund';
import { INITIAL_CAMPAIGNS } from '../data/mockData';
import { formatDisplayDate } from '../utils/formatters';

export function mapDbCampaignToModel(row: any): Campaign {
  const createdDate = formatDisplayDate(row.created_at);

  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    location: row.location,
    description: row.description || '',
    fundingTarget: Number(row.funding_target) || 0,
    fundsReceived: Number(row.funds_received) || 0,
    amountSpent: Number(row.total_expenses) || 0,
    distributionProgress: Number(row.distribution_progress) || 0,
    status: (row.status as Campaign['status']) || 'Active',
    isPublished: Boolean(row.is_published),
    imageUrl: row.image_url || null,
    startDate: row.start_date ? formatDisplayDate(row.start_date) : null,
    endDate: row.end_date ? formatDisplayDate(row.end_date) : null,
    createdAt: createdDate,
    cardanoReferenceId: row.cardano_reference_id || null,
    midnightPolicyId: row.midnight_policy_id || null,
  };
}

export async function fetchCampaigns(organizationId?: string): Promise<{ data: Campaign[]; error: string | null; isDemoData: boolean }> {
  if (!isSupabaseConfigured || !supabase || !organizationId) {
    return { data: INITIAL_CAMPAIGNS, error: null, isDemoData: true };
  }

  try {
    const query = supabase
      .from('campaigns')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    const { data, error } = await query;
    if (error) {
      console.warn('Supabase fetchCampaigns notice:', error.message);
      // Fallback to local demo data if tables are not yet created or empty
      return { data: INITIAL_CAMPAIGNS, error: error.message, isDemoData: true };
    }

    if (!data || data.length === 0) {
      return { data: [], error: null, isDemoData: false };
    }

    return {
      data: data.map(mapDbCampaignToModel),
      error: null,
      isDemoData: false,
    };
  } catch (err) {
    return { data: INITIAL_CAMPAIGNS, error: (err as Error).message, isDemoData: true };
  }
}

export async function createCampaign(
  organizationId: string,
  input: {
    name: string;
    location: string;
    fundingTarget: number;
    description: string;
    isPublished?: boolean;
    imageUrl?: string | null;
  }
): Promise<{ data: Campaign | null; error: string | null }> {
  const todayShort = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date());
  const fallbackCampaign: Campaign = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `cmp-${Date.now()}`,
    organizationId,
    name: input.name,
    location: input.location,
    description: input.description,
    fundingTarget: input.fundingTarget,
    fundsReceived: 0,
    amountSpent: 0,
    distributionProgress: 0,
    status: 'Active',
    isPublished: Boolean(input.isPublished),
    imageUrl: input.imageUrl || null,
    createdAt: todayShort,
    cardanoReferenceId: null,
    midnightPolicyId: null,
  };

  if (!isSupabaseConfigured || !supabase) {
    return { data: fallbackCampaign, error: null };
  }

  // PostgreSQL campaigns table requires a valid UUID organization_id foreign key.
  // If in demo mode or using a local identifier, persist in local session state.
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(organizationId);
  if (!isUuid) {
    return { data: fallbackCampaign, error: null };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return { data: fallbackCampaign, error: null };
    }

    // Try 9-parameter transaction RPC first (unambiguous signature)
    const { data: rpcData, error: rpcError } = await supabase.rpc('create_campaign_transaction', {
      p_organization_id: organizationId,
      p_name: input.name,
      p_location: input.location,
      p_description: input.description,
      p_funding_target: input.fundingTarget,
      p_is_published: Boolean(input.isPublished),
      p_image_url: input.imageUrl ?? null,
      p_start_date: new Date().toISOString().split('T')[0],
      p_end_date: null,
    });

    if (!rpcError && rpcData) {
      return { data: mapDbCampaignToModel(rpcData), error: null };
    }

    // Direct table insert fallback
    const { data, error } = await supabase
      .from('campaigns')
      .insert({
        organization_id: organizationId,
        name: input.name,
        location: input.location,
        description: input.description,
        funding_target: input.fundingTarget,
        funds_received: 0,
        total_expenses: 0,
        distribution_progress: 0,
        status: 'Active',
        is_published: Boolean(input.isPublished),
        image_url: input.imageUrl ?? null,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error: error.message };
    }

    // Attempt to log activity
    await supabase.from('activity_logs').insert({
      campaign_id: data.id,
      activity_type: 'campaign',
      description: `Relief campaign opened with a funding target of LKR ${input.fundingTarget.toLocaleString()}.`,
      reference_id: data.id,
    });

    return { data: mapDbCampaignToModel(data), error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

export async function updateCampaign(
  campaignId: string,
  updates: Partial<{
    name: string;
    location: string;
    description: string;
    fundingTarget: number;
    status: Campaign['status'];
    distributionProgress: number;
    isPublished: boolean;
    imageUrl: string | null;
    midnightPolicyId: string | null;
  }>
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: null };
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
  if (!isUuid) {
    return { error: null };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return { error: null };
    }

    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.location !== undefined) payload.location = updates.location;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.fundingTarget !== undefined) payload.funding_target = updates.fundingTarget;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.distributionProgress !== undefined) payload.distribution_progress = updates.distributionProgress;
    if (updates.isPublished !== undefined) payload.is_published = updates.isPublished;
    if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl;
    if (updates.midnightPolicyId !== undefined) payload.midnight_policy_id = updates.midnightPolicyId;

    const { data: updatedRows, error } = await supabase
      .from('campaigns')
      .update(payload)
      .eq('id', campaignId)
      .select('id');

    if (error) {
      return { error: error.message };
    }

    if (!updatedRows || updatedRows.length === 0) {
      return {
        error: 'Campaign could not be updated in PostgreSQL (not found or permission denied).',
      };
    }

    return { error: null };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function deleteCampaign(
  campaignId: string,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: null };
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
  if (!isUuid) {
    return { error: null };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return { error: null };
    }

    const { data: deletedRows, error } = await supabase
      .from('campaigns')
      .delete()
      .eq('id', campaignId)
      .select('id');

    if (error) {
      return { error: error.message };
    }

    if (!deletedRows || deletedRows.length === 0) {
      return {
        error:
          'Campaign was not deleted in PostgreSQL. Apply supabase/migrations/20261201214500_fix_rpc_overloads_and_delete.sql in Supabase SQL Editor.',
      };
    }

    return { error: null };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function seedDemoCampaignsInDb(organizationId: string): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: null };
  }

  try {
    const { error: rpcError } = await supabase.rpc('seed_demo_campaigns', {
      p_organization_id: organizationId,
    });

    if (!rpcError) {
      return { error: null };
    }

    // Direct insert fallback if RPC is not loaded (default to Private Draft)
    const rows = INITIAL_CAMPAIGNS.map((c) => ({
      organization_id: organizationId,
      name: c.name,
      location: c.location,
      description: c.description,
      funding_target: c.fundingTarget,
      funds_received: c.fundsReceived,
      total_expenses: c.amountSpent,
      distribution_progress: c.distributionProgress,
      status: c.status,
      is_published: false,
      image_url: c.imageUrl || null,
    }));

    const { error } = await supabase.from('campaigns').insert(rows);
    return { error: error ? error.message : null };
  } catch (err) {
    return { error: (err as Error).message };
  }
}
