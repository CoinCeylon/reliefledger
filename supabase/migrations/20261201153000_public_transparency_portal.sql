-- =============================================================================
-- DISASTERFUND: Public Donor & Transparency Portal Migration
-- Target Platform: Supabase PostgreSQL
-- Prerequisites: 20261201000000_disasterfund_schema.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend Existing Tables (Non-Breaking Additions)
-- -----------------------------------------------------------------------------

-- Campaigns: publishing controls, cover image, dates, and blockchain readiness fields
ALTER TABLE public.campaigns
    ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS image_url TEXT,
    ADD COLUMN IF NOT EXISTS start_date DATE,
    ADD COLUMN IF NOT EXISTS end_date DATE,
    ADD COLUMN IF NOT EXISTS cardano_reference_id TEXT,
    ADD COLUMN IF NOT EXISTS midnight_policy_id TEXT;

CREATE INDEX IF NOT EXISTS idx_campaigns_published
    ON public.campaigns(is_published)
    WHERE is_published = true;

-- Allow authenticated organisation members to delete campaigns belonging to their organisation
DROP POLICY IF EXISTS "Members can delete campaigns of their organization" ON public.campaigns;
CREATE POLICY "Members can delete campaigns of their organization"
    ON public.campaigns
    FOR DELETE
    USING (organization_id IN (SELECT public.get_user_organizations()));

-- Donations: duplicate-submission protection for public simulated donations
ALTER TABLE public.donations
    ADD COLUMN IF NOT EXISTS public_idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_donations_idempotency
    ON public.donations(public_idempotency_key)
    WHERE public_idempotency_key IS NOT NULL;

-- Expenses: explicit public evidence approval + future anchoring metadata
ALTER TABLE public.expenses
    ADD COLUMN IF NOT EXISTS is_public_evidence BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS evidence_hash TEXT,
    ADD COLUMN IF NOT EXISTS cardano_tx_ref TEXT;

-- Distributions: explicit public evidence approval + future privacy/anchoring metadata
ALTER TABLE public.distributions
    ADD COLUMN IF NOT EXISTS is_public_evidence BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS evidence_hash TEXT,
    ADD COLUMN IF NOT EXISTS cardano_tx_ref TEXT,
    ADD COLUMN IF NOT EXISTS midnight_proof_ref TEXT;

-- -----------------------------------------------------------------------------
-- 2. Dedicated Campaign Evidence Table (Explicitly Approved Public Artifacts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    evidence_type TEXT NOT NULL CHECK (evidence_type IN ('receipt', 'report', 'photograph', 'document', 'blockchain')),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    document_url TEXT,
    evidence_hash TEXT,
    cardano_tx_ref TEXT,
    is_public_approved BOOLEAN NOT NULL DEFAULT false,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campaign_evidence_campaign
    ON public.campaign_evidence(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaign_evidence_public
    ON public.campaign_evidence(campaign_id, is_public_approved)
    WHERE is_public_approved = true;

ALTER TABLE public.campaign_evidence ENABLE ROW LEVEL SECURITY;

-- Strict Organisation Member RLS Policies (NO unrestricted public policies)
DROP POLICY IF EXISTS "Members can view evidence of their organization's campaigns" ON public.campaign_evidence;
CREATE POLICY "Members can view evidence of their organization's campaigns"
    ON public.campaign_evidence
    FOR SELECT
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

DROP POLICY IF EXISTS "Members can insert evidence for their organization's campaigns" ON public.campaign_evidence;
CREATE POLICY "Members can insert evidence for their organization's campaigns"
    ON public.campaign_evidence
    FOR INSERT
    WITH CHECK (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

DROP POLICY IF EXISTS "Members can update evidence for their organization's campaigns" ON public.campaign_evidence;
CREATE POLICY "Members can update evidence for their organization's campaigns"
    ON public.campaign_evidence
    FOR UPDATE
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

DROP POLICY IF EXISTS "Members can delete evidence for their organization's campaigns" ON public.campaign_evidence;
CREATE POLICY "Members can delete evidence for their organization's campaigns"
    ON public.campaign_evidence
    FOR DELETE
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

-- -----------------------------------------------------------------------------
-- 3. Update Existing NGO Transactional RPCs (Drop old signatures cleanly first)
-- -----------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.create_campaign_transaction(UUID, TEXT, TEXT, TEXT, NUMERIC);
DROP FUNCTION IF EXISTS public.record_expense_transaction(UUID, NUMERIC, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.record_distribution_transaction(UUID, TEXT, NUMERIC, DATE, TEXT, NUMERIC);

CREATE OR REPLACE FUNCTION public.create_campaign_transaction(
    p_organization_id UUID,
    p_name TEXT,
    p_location TEXT,
    p_description TEXT,
    p_funding_target NUMERIC,
    p_is_published BOOLEAN DEFAULT false,
    p_image_url TEXT DEFAULT NULL,
    p_start_date DATE DEFAULT CURRENT_DATE,
    p_end_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_campaign_id UUID;
    v_campaign JSONB;
BEGIN
    IF NOT public.is_org_member(p_organization_id) THEN
        RAISE EXCEPTION 'Permission denied: user does not belong to organization.';
    END IF;

    INSERT INTO public.campaigns (
        organization_id, name, location, description, funding_target,
        funds_received, total_expenses, distribution_progress, status,
        is_published, image_url, start_date, end_date
    ) VALUES (
        p_organization_id, p_name, p_location, p_description, p_funding_target,
        0, 0, 0, 'Active',
        COALESCE(p_is_published, false), p_image_url, COALESCE(p_start_date, CURRENT_DATE), p_end_date
    )
    RETURNING id INTO v_campaign_id;

    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        v_campaign_id,
        'campaign',
        'Relief campaign opened with a funding target of LKR ' || to_char(p_funding_target, 'FM999,999,999') || '.',
        v_campaign_id
    );

    SELECT to_jsonb(c.*) INTO v_campaign
    FROM public.campaigns c
    WHERE c.id = v_campaign_id;

    RETURN v_campaign;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_expense_transaction(
    p_campaign_id UUID,
    p_amount NUMERIC,
    p_description TEXT,
    p_category TEXT,
    p_evidence_reference TEXT DEFAULT NULL,
    p_is_public_evidence BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
    v_expense_id UUID;
    v_campaign_name TEXT;
    v_result JSONB;
BEGIN
    SELECT organization_id, name INTO v_org_id, v_campaign_name
    FROM public.campaigns WHERE id = p_campaign_id;

    IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied or campaign does not exist.';
    END IF;

    INSERT INTO public.expenses (
        campaign_id, description, amount, category, evidence_reference, is_public_evidence
    ) VALUES (
        p_campaign_id, p_description, p_amount, p_category, p_evidence_reference, COALESCE(p_is_public_evidence, false)
    )
    RETURNING id INTO v_expense_id;

    UPDATE public.campaigns
    SET total_expenses = total_expenses + ROUND(p_amount, 2),
        updated_at = now()
    WHERE id = p_campaign_id;

    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        p_campaign_id,
        'expense',
        'Expense of LKR ' || to_char(p_amount, 'FM999,999,999') || ' logged for ' || p_category || ' (' || v_campaign_name || ').',
        v_expense_id
    );

    SELECT to_jsonb(e.*) INTO v_result
    FROM public.expenses e
    WHERE e.id = v_expense_id;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_distribution_transaction(
    p_campaign_id UUID,
    p_description TEXT,
    p_quantity NUMERIC,
    p_distribution_date DATE DEFAULT CURRENT_DATE,
    p_evidence_reference TEXT DEFAULT NULL,
    p_new_progress NUMERIC DEFAULT NULL,
    p_is_public_evidence BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
    v_dist_id UUID;
    v_campaign_name TEXT;
    v_current_progress NUMERIC;
    v_result JSONB;
BEGIN
    SELECT organization_id, name, distribution_progress
    INTO v_org_id, v_campaign_name, v_current_progress
    FROM public.campaigns WHERE id = p_campaign_id;

    IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied or campaign does not exist.';
    END IF;

    INSERT INTO public.distributions (
        campaign_id, description, quantity, distribution_date, evidence_reference, is_public_evidence
    ) VALUES (
        p_campaign_id, p_description, p_quantity, COALESCE(p_distribution_date, CURRENT_DATE),
        p_evidence_reference, COALESCE(p_is_public_evidence, false)
    )
    RETURNING id INTO v_dist_id;

    IF p_new_progress IS NOT NULL THEN
        UPDATE public.campaigns
        SET distribution_progress = LEAST(100, GREATEST(0, p_new_progress)),
            updated_at = now()
        WHERE id = p_campaign_id;
    END IF;

    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        p_campaign_id,
        'distribution',
        'Aid distribution recorded: ' || p_quantity::TEXT || ' units dispatched for ' || v_campaign_name || '.',
        v_dist_id
    );

    SELECT to_jsonb(d.*) INTO v_result
    FROM public.distributions d
    WHERE d.id = v_dist_id;

    RETURN v_result;
END;
$$;

-- Update demo campaign seeding so starter demo campaigns are published with non-PII public evidence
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

-- Backfill existing demo-named campaigns in DB so already-seeded orgs see published demo campaigns too
UPDATE public.campaigns
SET
    is_published = true,
    image_url = COALESCE(
        image_url,
        CASE
            WHEN name ILIKE '%Flood Relief%' THEN '/images/campaign-flood.jpg'
            WHEN name ILIKE '%Food Assistance%' THEN '/images/campaign-food.jpg'
            WHEN name ILIKE '%Medical Supplies%' THEN '/images/campaign-medical.jpg'
            ELSE NULL
        END
    ),
    start_date = COALESCE(start_date, created_at::date)
WHERE name IN (
    'Flood Relief – Central Province',
    'Emergency Food Assistance',
    'Essential Medical Supplies'
);

-- -----------------------------------------------------------------------------
-- 4. Secure Public Portal Read & Simulated Donation RPCs
--    Strict projection: NO private NGO tables, NO beneficiary PII, NO internal notes.
--    Only campaigns with is_published = true are exposed.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_public_portal_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
    v_result JSONB;
BEGIN
    SELECT jsonb_build_object(
        'active_campaigns', COALESCE(COUNT(*) FILTER (WHERE c.status = 'Active'), 0),
        'total_published_campaigns', COALESCE(COUNT(*), 0),
        'total_reported_donations', COALESCE(SUM(c.funds_received), 0),
        'total_reported_expenses', COALESCE(SUM(c.total_expenses), 0),
        'total_reported_distributions', COALESCE((
            SELECT SUM(d.quantity)
            FROM public.distributions d
            INNER JOIN public.campaigns pc ON pc.id = d.campaign_id
            WHERE pc.is_published = true
        ), 0)
    )
    INTO v_result
    FROM public.campaigns c
    WHERE c.is_published = true;

    RETURN COALESCE(v_result, jsonb_build_object(
        'active_campaigns', 0,
        'total_published_campaigns', 0,
        'total_reported_donations', 0,
        'total_reported_expenses', 0,
        'total_reported_distributions', 0
    ));
END;
$$;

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
                'midnight_policy_id', c.midnight_policy_id
            ) AS row_obj
        FROM public.campaigns c
        INNER JOIN public.organizations o ON o.id = c.organization_id
        WHERE c.is_published = true
    ) sub;

    RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_campaign_detail(
    p_campaign_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
    v_campaign JSONB;
    v_evidence JSONB;
    v_distributions JSONB;
    v_donations JSONB;
BEGIN
    -- Reject if campaign does not exist or is NOT explicitly published
    SELECT jsonb_build_object(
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
        'donation_count', COALESCE((
            SELECT COUNT(*) FROM public.donations dn WHERE dn.campaign_id = c.id
        ), 0),
        'status', c.status,
        'start_date', c.start_date,
        'end_date', c.end_date,
        'created_at', c.created_at,
        'cardano_reference_id', c.cardano_reference_id,
        'midnight_policy_id', c.midnight_policy_id
    )
    INTO v_campaign
    FROM public.campaigns c
    INNER JOIN public.organizations o ON o.id = c.organization_id
    WHERE c.id = p_campaign_id
      AND c.is_published = true;

    IF v_campaign IS NULL THEN
        RETURN NULL;
    END IF;

    -- Explicitly approved public evidence ONLY
    SELECT COALESCE(jsonb_agg(ev ORDER BY submitted_at DESC), '[]'::jsonb)
    INTO v_evidence
    FROM (
        SELECT
            ce.id,
            ce.evidence_type,
            ce.title,
            ce.summary,
            ce.document_url,
            NULL::NUMERIC AS amount,
            NULL::NUMERIC AS quantity,
            NULL::TEXT AS evidence_reference,
            ce.evidence_hash,
            ce.cardano_tx_ref,
            'Approved Public Evidence' AS approval_status,
            ce.submitted_at
        FROM public.campaign_evidence ce
        WHERE ce.campaign_id = p_campaign_id
          AND ce.is_public_approved = true

        UNION ALL

        SELECT
            ex.id,
            'receipt'::TEXT AS evidence_type,
            ex.category || ' Procurement' AS title,
            ex.description AS summary,
            NULL::TEXT AS document_url,
            ROUND(ex.amount, 2) AS amount,
            NULL::NUMERIC AS quantity,
            ex.evidence_reference,
            ex.evidence_hash,
            ex.cardano_tx_ref,
            'Approved Expense Receipt' AS approval_status,
            ex.created_at AS submitted_at
        FROM public.expenses ex
        WHERE ex.campaign_id = p_campaign_id
          AND ex.is_public_evidence = true

        UNION ALL

        SELECT
            ds.id,
            'report'::TEXT AS evidence_type,
            'Aid Dispatch (' || ds.quantity::TEXT || ' units)' AS title,
            ds.description AS summary,
            NULL::TEXT AS document_url,
            NULL::NUMERIC AS amount,
            ds.quantity,
            ds.evidence_reference,
            ds.evidence_hash,
            ds.cardano_tx_ref,
            'Approved Distribution Log' AS approval_status,
            ds.created_at AS submitted_at
        FROM public.distributions ds
        WHERE ds.campaign_id = p_campaign_id
          AND ds.is_public_evidence = true
    ) ev;

    -- Approved public distribution updates (zero PII)
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', ds.id,
            'description', ds.description,
            'quantity', ds.quantity,
            'distribution_date', ds.distribution_date,
            'evidence_reference', ds.evidence_reference,
            'midnight_proof_ref', ds.midnight_proof_ref,
            'cardano_tx_ref', ds.cardano_tx_ref
        ) ORDER BY ds.distribution_date DESC, ds.created_at DESC
    ), '[]'::jsonb)
    INTO v_distributions
    FROM public.distributions ds
    WHERE ds.campaign_id = p_campaign_id
      AND ds.is_public_evidence = true;

    -- Recent simulated / reported non-PII donations (last 10)
    SELECT COALESCE(jsonb_agg(dn_row ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_donations
    FROM (
        SELECT
            dn.created_at,
            jsonb_build_object(
                'id', dn.id,
                'amount', ROUND(dn.amount, 2),
                'currency', dn.currency,
                'donation_reference', dn.donation_reference,
                'donation_type', dn.donation_type,
                'created_at', dn.created_at
            ) AS dn_row
        FROM public.donations dn
        WHERE dn.campaign_id = p_campaign_id
        ORDER BY dn.created_at DESC
        LIMIT 10
    ) sub_dn;

    RETURN jsonb_build_object(
        'campaign', v_campaign,
        'approved_evidence', v_evidence,
        'public_distributions', v_distributions,
        'recent_donations', v_donations
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_public_simulated_donation(
    p_campaign_id UUID,
    p_amount NUMERIC,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_campaign RECORD;
    v_clean_amount NUMERIC;
    v_existing_donation RECORD;
    v_donation_id UUID;
    v_ref TEXT;
    v_updated_funds NUMERIC;
BEGIN
    IF p_campaign_id IS NULL THEN
        RAISE EXCEPTION 'Campaign ID is required.';
    END IF;

    IF p_amount IS NULL OR p_amount < 100 OR p_amount > 100000000 THEN
        RAISE EXCEPTION 'Simulated donation amount must be between LKR 100 and LKR 100,000,000.';
    END IF;

    v_clean_amount := ROUND(p_amount, 2);

    -- Check duplicate submission using idempotency key
    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        SELECT d.id, d.amount, d.currency, d.donation_reference, d.donation_type, d.created_at
        INTO v_existing_donation
        FROM public.donations d
        WHERE d.public_idempotency_key = trim(p_idempotency_key)
        LIMIT 1;

        IF v_existing_donation.id IS NOT NULL THEN
            SELECT funds_received INTO v_updated_funds
            FROM public.campaigns WHERE id = p_campaign_id;

            RETURN jsonb_build_object(
                'duplicate', true,
                'updated_funds_received', ROUND(COALESCE(v_updated_funds, 0), 2),
                'donation', jsonb_build_object(
                    'id', v_existing_donation.id,
                    'amount', ROUND(v_existing_donation.amount, 2),
                    'currency', v_existing_donation.currency,
                    'donation_reference', v_existing_donation.donation_reference,
                    'donation_type', v_existing_donation.donation_type,
                    'created_at', v_existing_donation.created_at
                )
            );
        END IF;
    END IF;

    -- Lock target campaign row and validate published + Active status
    SELECT id, name, status, is_published, funds_received
    INTO v_campaign
    FROM public.campaigns
    WHERE id = p_campaign_id
    FOR UPDATE;

    IF v_campaign.id IS NULL OR v_campaign.is_published IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Campaign is not available on the public portal.';
    END IF;

    IF v_campaign.status <> 'Active' THEN
        RAISE EXCEPTION 'Donations can only be submitted to Active campaigns (current status: %).', v_campaign.status;
    END IF;

    v_ref := 'SIM-PUB-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8));

    INSERT INTO public.donations (
        campaign_id, amount, currency, donation_reference, donation_type, public_idempotency_key
    ) VALUES (
        p_campaign_id, v_clean_amount, 'LKR', v_ref, 'Public Simulated', NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
    )
    RETURNING id INTO v_donation_id;

    UPDATE public.campaigns
    SET funds_received = ROUND(funds_received + v_clean_amount, 2),
        updated_at = now()
    WHERE id = p_campaign_id
    RETURNING ROUND(funds_received, 2) INTO v_updated_funds;

    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        p_campaign_id,
        'donation',
        'Public portal simulated donation of LKR ' || to_char(v_clean_amount, 'FM999,999,999') || ' recorded for ' || v_campaign.name || ' (' || v_ref || ').',
        v_donation_id
    );

    RETURN jsonb_build_object(
        'duplicate', false,
        'updated_funds_received', v_updated_funds,
        'donation', jsonb_build_object(
            'id', v_donation_id,
            'amount', v_clean_amount,
            'currency', 'LKR',
            'donation_reference', v_ref,
            'donation_type', 'Public Simulated',
            'created_at', now()
        )
    );
END;
$$;

-- Grant execution of explicit public RPCs ONLY (no direct table access for anon)
REVOKE ALL ON FUNCTION public.get_public_portal_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_portal_summary() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_campaigns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_campaigns() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_campaign_detail(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_campaign_detail(UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_public_simulated_donation(UUID, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_public_simulated_donation(UUID, NUMERIC, TEXT) TO anon, authenticated;
