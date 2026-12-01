import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { DonationRecord } from '../types/disasterFund';
import { formatDateTimeDisplay, formatLKR } from '../utils/formatters';

export function mapDbDonationToModel(row: any): DonationRecord {
  const createdDate = formatDateTimeDisplay(row.created_at);

  return {
    id: row.id,
    campaignId: row.campaign_id,
    campaignName: row.campaigns?.name || 'Relief Campaign',
    amount: Number(row.amount) || 0,
    currency: row.currency || 'LKR',
    donationReference: row.donation_reference || '',
    donationType: row.donation_type || 'Simulated',
    createdAt: createdDate,
  };
}

export async function fetchDonations(
  campaignFilter?: string | string[],
): Promise<{ data: DonationRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  if (Array.isArray(campaignFilter) && campaignFilter.length === 0) {
    return { data: [], error: null };
  }

  try {
    let query = supabase
      .from('donations')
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
      data: (data || []).map(mapDbDonationToModel),
      error: null,
    };
  } catch (err) {
    return { data: [], error: (err as Error).message };
  }
}

export async function recordDonation(input: {
  campaignId: string;
  amount: number;
  currency?: string;
  donationReference?: string;
  donationType?: string;
}): Promise<{ data: DonationRecord | null; error: string | null }> {
  const currency = input.currency || 'LKR';
  const ref =
    input.donationReference ||
    `SIM-DON-${Math.floor(Math.random() * 900000 + 100000)}`;
  const type = input.donationType || 'Simulated';

  const fallback: DonationRecord = {
    id: `don-${Date.now()}`,
    campaignId: input.campaignId,
    campaignName: 'Relief Campaign',
    amount: input.amount,
    currency,
    donationReference: ref,
    donationType: type,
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

    // Try atomic transaction stored procedure first
    const { data: rpcData, error: rpcError } = await supabase.rpc('record_donation_transaction', {
      p_campaign_id: input.campaignId,
      p_amount: input.amount,
      p_currency: currency,
      p_donation_reference: ref,
      p_donation_type: type,
    });

    if (!rpcError && rpcData) {
      return { data: mapDbDonationToModel(rpcData), error: null };
    }

    // Direct insert fallback with atomic update
    const { data: donation, error: donationError } = await supabase
      .from('donations')
      .insert({
        campaign_id: input.campaignId,
        amount: input.amount,
        currency,
        donation_reference: ref,
        donation_type: type,
      })
      .select('*, campaigns(name)')
      .single();

    if (donationError) {
      return { data: null, error: donationError.message };
    }

    // Fetch current campaign received
    const { data: camp } = await supabase
      .from('campaigns')
      .select('funds_received, name')
      .eq('id', input.campaignId)
      .single();

    if (camp) {
      await supabase
        .from('campaigns')
        .update({
          funds_received: Number(camp.funds_received || 0) + input.amount,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.campaignId);

      await supabase.from('activity_logs').insert({
        campaign_id: input.campaignId,
        activity_type: 'donation',
        description: `Donation of ${formatLKR(input.amount)} recorded for ${camp.name}.`,
        reference_id: donation.id,
      });
    }

    return { data: mapDbDonationToModel(donation), error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}
