-- =============================================================================
-- DISASTERFUND Milestone 3: Batch Public Campaign Verification Summary
-- Prerequisites: 20261211000000_report_anchor_reservation.sql
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_public_campaigns()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
    v_rows JSONB;
BEGIN
    SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at_raw DESC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            c.created_at AS created_at_raw,
            jsonb_build_object(
                'id', c.id,
                'name', c.name,
                'location', c.location,
                'description', c.description,
                'organization_name', o.name,
                'image_url', c.image_url,
                'funding_target', ROUND(c.funding_target, 2),
                'funds_received', ROUND(c.funds_received, 2),
                'total_expenses', ROUND(c.total_expenses, 2),
                'remaining_balance', ROUND(c.funds_received - c.total_expenses, 2),
                'distribution_progress', c.distribution_progress,
                'reported_units_distributed', COALESCE((
                    SELECT SUM(d.quantity) FROM public.distributions d WHERE d.campaign_id = c.id
                ), 0),
                'status', c.status,
                'start_date', c.start_date,
                'end_date', c.end_date,
                'created_at', c.created_at,
                'cardano_reference_id', c.cardano_reference_id,
                'midnight_policy_id', c.midnight_policy_id,
                'verification_summary', (
                    SELECT jsonb_build_object(
                        'status', ra.confirmation_status,
                        'report_version', ra.report_version,
                        'report_reference', ra.report_reference,
                        'cardano_tx_hash', ra.cardano_tx_hash,
                        'confirmations', ra.confirmations,
                        'submitted_at', ra.submitted_at,
                        'verified_at', ra.verified_at,
                        'has_live_changes', (
                            ROUND(c.funds_received, 2) IS DISTINCT FROM ROUND(COALESCE((ra.snapshot_json->'financials'->>'fundsReceived')::NUMERIC, 0), 2)
                            OR ROUND(c.total_expenses, 2) IS DISTINCT FROM ROUND(COALESCE((ra.snapshot_json->'financials'->>'totalExpenses')::NUMERIC, 0), 2)
                            OR ROUND(c.funding_target, 2) IS DISTINCT FROM ROUND(COALESCE((ra.snapshot_json->'financials'->>'fundingTarget')::NUMERIC, 0), 2)
                            OR ROUND(c.distribution_progress::NUMERIC, 2) IS DISTINCT FROM ROUND(COALESCE((ra.snapshot_json->'financials'->>'distributionProgress')::NUMERIC, 0), 2)
                            OR c.status IS DISTINCT FROM (ra.snapshot_json->'campaign'->>'status')
                            OR c.name IS DISTINCT FROM (ra.snapshot_json->'campaign'->>'name')
                            OR c.location IS DISTINCT FROM (ra.snapshot_json->'campaign'->>'location')
                            OR (
                                (SELECT COUNT(*) FROM public.campaign_evidence ce WHERE ce.campaign_id = c.id AND ce.is_public_approved = true)
                                <> jsonb_array_length(COALESCE(ra.snapshot_json->'approvedEvidence', '[]'::jsonb))
                            )
                            OR (
                                (SELECT COUNT(*) FROM public.expenses ex WHERE ex.campaign_id = c.id AND ex.is_public_evidence = true)
                                <> jsonb_array_length(COALESCE(ra.snapshot_json->'approvedExpenses', '[]'::jsonb))
                            )
                            OR (
                                (SELECT COUNT(*) FROM public.distributions ds WHERE ds.campaign_id = c.id AND ds.is_public_evidence = true)
                                <> jsonb_array_length(COALESCE(ra.snapshot_json->'approvedDistributions', '[]'::jsonb))
                            )
                        )
                    )
                    FROM public.report_anchors ra
                    WHERE ra.campaign_id = c.id
                      AND ra.confirmation_status IN ('submitted', 'confirming', 'confirmed')
                      AND ra.cardano_tx_hash IS NOT NULL
                    ORDER BY ra.report_version DESC
                    LIMIT 1
                )
            ) AS row_obj
        FROM public.campaigns c
        INNER JOIN public.organizations o ON o.id = c.organization_id
        WHERE c.is_published = true
    ) sub;

    RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_campaigns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_campaigns() TO anon, authenticated;
