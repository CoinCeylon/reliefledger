import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { DistributionRecord } from '../types/disasterFund';
import { formatDisplayDate } from '../utils/formatters';

export function mapDbDistributionToModel(row: any): DistributionRecord {
  const createdDate = formatDisplayDate(row.distribution_date || row.created_at);

  return {
    id: row.id,
    campaignId: row.campaign_id,
    campaignName: row.campaigns?.name || 'Relief Campaign',
    description: row.description || '',
    quantity: Number(row.quantity) || 0,
    distributionDate: createdDate,
    evidenceReference: row.evidence_reference || null,
    isPublicEvidence: Boolean(row.is_public_evidence),
    midnightProofRef: row.midnight_proof_ref || null,
    createdAt: createdDate,
  };
}

export async function fetchDistributions(
  campaignFilter?: string | string[],
): Promise<{ data: DistributionRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: [], error: null };
  }

  if (Array.isArray(campaignFilter) && campaignFilter.length === 0) {
    return { data: [], error: null };
  }

  try {
    let query = supabase
      .from('distributions')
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
      data: (data || []).map(mapDbDistributionToModel),
      error: null,
    };
  } catch (err) {
    return { data: [], error: (err as Error).message };
  }
}

export async function recordDistribution(input: {
  campaignId: string;
  description: string;
  quantity: number;
  distributionDate?: string;
  evidenceReference?: string;
  newDistributionProgress?: number;
  isPublicEvidence?: boolean;
  midnightProofRef?: string | null;
}): Promise<{ data: DistributionRecord | null; error: string | null }> {
  const fallback: DistributionRecord = {
    id: `dist-${Date.now()}`,
    campaignId: input.campaignId,
    campaignName: 'Relief Campaign',
    description: input.description,
    quantity: input.quantity,
    distributionDate: input.distributionDate || 'Today',
    evidenceReference: input.evidenceReference || null,
    isPublicEvidence: Boolean(input.isPublicEvidence),
    midnightProofRef: input.midnightProofRef || null,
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

    // Try 7-parameter atomic transaction stored procedure first
    const { data: rpcData, error: rpcError } = await supabase.rpc('record_distribution_transaction', {
      p_campaign_id: input.campaignId,
      p_description: input.description,
      p_quantity: input.quantity,
      p_distribution_date: input.distributionDate || new Date().toISOString().split('T')[0],
      p_evidence_reference: input.evidenceReference || null,
      p_new_progress: input.newDistributionProgress !== undefined ? input.newDistributionProgress : null,
      p_is_public_evidence: Boolean(input.isPublicEvidence),
    });

    if (!rpcError && rpcData) {
      if (input.midnightProofRef && rpcData.id) {
        const { data: updatedRows, error: updateError } = await supabase
          .from('distributions')
          .update({ midnight_proof_ref: input.midnightProofRef })
          .eq('id', rpcData.id)
          .select('id');

        if (updateError || !updatedRows || updatedRows.length === 0) {
          return {
            data: null,
            error:
              updateError?.message ||
              'Distribution was created, but Midnight proof reference could not be persisted (permission denied or 0 rows updated).',
          };
        }

        return {
          data: mapDbDistributionToModel({
            ...rpcData,
            midnight_proof_ref: input.midnightProofRef,
          }),
          error: null,
        };
      }
      return { data: mapDbDistributionToModel(rpcData), error: null };
    }

    // Direct insert fallback
    const { data: dist, error: distError } = await supabase
      .from('distributions')
      .insert({
        campaign_id: input.campaignId,
        description: input.description,
        quantity: input.quantity,
        distribution_date: input.distributionDate || new Date().toISOString().split('T')[0],
        evidence_reference: input.evidenceReference || null,
        is_public_evidence: Boolean(input.isPublicEvidence),
        midnight_proof_ref: input.midnightProofRef || null,
      })
      .select('*, campaigns(name)')
      .single();

    if (distError) {
      return { data: null, error: distError.message };
    }

    // Update campaign distribution_progress if provided
    if (input.newDistributionProgress !== undefined) {
      await supabase
        .from('campaigns')
        .update({
          distribution_progress: Math.min(100, Math.max(0, input.newDistributionProgress)),
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.campaignId);
    }

    // Log activity
    await supabase.from('activity_logs').insert({
      campaign_id: input.campaignId,
      activity_type: 'distribution',
      description: `Aid distribution recorded: ${input.quantity} units dispatched.`,
      reference_id: dist.id,
    });

    return { data: mapDbDistributionToModel(dist), error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}
