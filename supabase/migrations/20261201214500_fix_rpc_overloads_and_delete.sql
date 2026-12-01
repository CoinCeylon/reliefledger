-- =============================================================================
-- DISASTERFUND: Fix Overloaded RPCs, Enable Delete Policy & Clean Test Seed Data
-- Target Platform: Supabase PostgreSQL
-- =============================================================================

-- 1. Drop legacy overloaded function signatures from Milestone 2 so PostgREST
--    never reports "Could not choose the best candidate function"
DROP FUNCTION IF EXISTS public.create_campaign_transaction(UUID, TEXT, TEXT, TEXT, NUMERIC);
DROP FUNCTION IF EXISTS public.record_expense_transaction(UUID, NUMERIC, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.record_distribution_transaction(UUID, TEXT, NUMERIC, DATE, TEXT, NUMERIC);

-- 2. Ensure authenticated organisation members can delete campaigns belonging to their organisation
DROP POLICY IF EXISTS "Members can delete campaigns of their organization" ON public.campaigns;
CREATE POLICY "Members can delete campaigns of their organization"
    ON public.campaigns
    FOR DELETE
    USING (organization_id IN (SELECT public.get_user_organizations()));

-- 3. Secure RPC for deleting a campaign owned by the caller's organisation
CREATE OR REPLACE FUNCTION public.delete_campaign_transaction(
    p_campaign_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
BEGIN
    SELECT organization_id INTO v_org_id
    FROM public.campaigns
    WHERE id = p_campaign_id;

    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'Campaign not found.';
    END IF;

    IF NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied: user does not belong to this campaign''s organisation.';
    END IF;

    DELETE FROM public.campaigns WHERE id = p_campaign_id;
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_campaign_transaction(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_campaign_transaction(UUID) TO authenticated;

-- 4. Update seed_demo_campaigns so starter demo campaigns default to Private Draft
--    (prevents every new signup from polluting the Public Portal with duplicate demo cards)
CREATE OR REPLACE FUNCTION public.seed_demo_campaigns(
    p_organization_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_c1 UUID;
    v_c2 UUID;
    v_c3 UUID;
    v_d1 UUID;
    v_e1 UUID;
    v_dist1 UUID;
BEGIN
    IF NOT public.is_org_member(p_organization_id) THEN
        RAISE EXCEPTION 'Permission denied: user does not belong to organization.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.campaigns WHERE organization_id = p_organization_id) THEN
        RETURN;
    END IF;

    INSERT INTO public.campaigns (
        organization_id, name, location, description,
        funding_target, funds_received, total_expenses,
        distribution_progress, status, is_published, image_url, start_date
    ) VALUES (
        p_organization_id,
        'Flood Relief – Central Province',
        'Central Province, Sri Lanka',
        'Emergency shelter support, safe drinking water, and dry-ration kits for families affected by monsoon flooding across Kandy, Matale, and Nuwara Eliya districts.',
        1500000, 1100000, 450000,
        65, 'Active', false, '/images/campaign-flood.jpg', CURRENT_DATE - INTERVAL '18 days'
    ) RETURNING id INTO v_c1;

    INSERT INTO public.campaigns (
        organization_id, name, location, description,
        funding_target, funds_received, total_expenses,
        distribution_progress, status, is_published, image_url, start_date
    ) VALUES (
        p_organization_id,
        'Emergency Food Assistance',
        'Northern Province, Sri Lanka',
        'Weekly staple food packs and infant nutrition parcels distributed through verified community centres in Kilinochchi and Mullaitivu districts.',
        800000, 650000, 400000,
        72, 'Active', false, '/images/campaign-food.jpg', CURRENT_DATE - INTERVAL '12 days'
    ) RETURNING id INTO v_c2;

    INSERT INTO public.campaigns (
        organization_id, name, location, description,
        funding_target, funds_received, total_expenses,
        distribution_progress, status, is_published, image_url, start_date
    ) VALUES (
        p_organization_id,
        'Essential Medical Supplies',
        'Eastern Province, Sri Lanka',
        'First-aid kits, water purification tablets, and primary healthcare supplies restocked for mobile relief clinics serving Batticaloa and Ampara.',
        1000000, 700000, 275000,
        38, 'Active', false, '/images/campaign-medical.jpg', CURRENT_DATE - INTERVAL '6 days'
    ) RETURNING id INTO v_c3;

    INSERT INTO public.donations (campaign_id, amount, currency, donation_reference, donation_type)
    VALUES (v_c1, 50000, 'LKR', 'SIM-DON-50001', 'Simulated')
    RETURNING id INTO v_d1;

    INSERT INTO public.expenses (campaign_id, description, amount, category, evidence_reference, is_public_evidence)
    VALUES (v_c2, 'Dry-ration packaging and regional delivery', 15000, 'Logistics', 'INV-SAMPLE-002', true)
    RETURNING id INTO v_e1;

    INSERT INTO public.distributions (campaign_id, description, quantity, distribution_date, evidence_reference, is_public_evidence)
    VALUES (v_c2, 'Community relief hub food parcels dispatch', 25, CURRENT_DATE - INTERVAL '1 day', 'DIST-BATCH-003', true)
    RETURNING id INTO v_dist1;

    INSERT INTO public.campaign_evidence (campaign_id, evidence_type, title, summary, document_url, is_public_approved)
    VALUES
        (v_c1, 'photograph', 'Central Hub Water & Shelter Stockpile', 'Verified dispatch staging photograph showing clean water containers and tarpaulin kits at Kandy community depot.', '/images/campaign-flood.jpg', true),
        (v_c1, 'report', 'District Emergency Needs & Allocation Brief', 'Organisation-submitted situation report covering Kandy and Matale shelter allocations (aggregated non-PII summary).', NULL, true),
        (v_c2, 'receipt', 'Regional Logistics & Staple Grain Invoice #INV-SAMPLE-002', 'Supplier receipt summary for bulk rice and lentil procurement delivered to Kilinochchi distribution centre.', NULL, true),
        (v_c3, 'photograph', 'Mobile Health Clinic Supply Inventory', 'Medical supply packs and water purification tablets staged for Batticaloa outreach teams.', '/images/campaign-medical.jpg', true);

    INSERT INTO public.activity_logs (campaign_id, activity_type, description, reference_id, created_at)
    VALUES
        (v_c1, 'donation', 'Simulated corporate CSR contribution allocated to flood response.', v_d1, now() - INTERVAL '3 hours'),
        (v_c2, 'expense', 'Local transport and dry-ration packaging invoice logged.', v_e1, now() - INTERVAL '1 day'),
        (v_c2, 'distribution', 'Field dispatch completed at community relief hub (25 food packages).', v_dist1, now() - INTERVAL '1 day 2 hours'),
        (v_c3, 'campaign', 'Relief campaign opened with a funding target of LKR 1,000,000.', v_c3, now() - INTERVAL '6 days');
END;
$$;

-- 5. Clean up duplicate automated test organisations & their test campaigns
--    (Does NOT affect real user organisations)
DELETE FROM public.organizations
WHERE name LIKE 'Audit Relief %'
   OR name LIKE 'Hope Relief FoundationAudit Sync%'
   OR name LIKE 'Hope Relief FoundationLive %'
   OR name IN ('Diag Org', 'Diag Del Org');
