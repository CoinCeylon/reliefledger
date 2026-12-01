-- =============================================================================
-- DISASTERFUND: Milestone 2 PostgreSQL Schema & Row Level Security (RLS)
-- Target Platform: Supabase PostgreSQL
-- =============================================================================

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Organizations Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. Organization Members Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_org_user UNIQUE (organization_id, user_id)
);

-- -----------------------------------------------------------------------------
-- 3. Campaigns Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL,
    funding_target NUMERIC NOT NULL CHECK (funding_target >= 0),
    funds_received NUMERIC NOT NULL DEFAULT 0 CHECK (funds_received >= 0),
    total_expenses NUMERIC NOT NULL DEFAULT 0 CHECK (total_expenses >= 0),
    distribution_progress NUMERIC NOT NULL DEFAULT 0 CHECK (distribution_progress >= 0 AND distribution_progress <= 100),
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Completed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 4. Donations Table (Simulated & Verifiable Inflows)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.donations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    amount NUMERIC NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'LKR',
    donation_reference TEXT NOT NULL,
    donation_type TEXT NOT NULL DEFAULT 'Simulated',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 5. Expenses Table (Relief Procurement & Logistics)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount NUMERIC NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    evidence_reference TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 6. Distributions Table (Field Aid Dispatches)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.distributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    quantity NUMERIC NOT NULL CHECK (quantity > 0),
    distribution_date DATE NOT NULL DEFAULT CURRENT_DATE,
    evidence_reference TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 7. Activity Logs Table (Audit Trail)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID REFERENCES public.campaigns(id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL CHECK (activity_type IN ('campaign', 'donation', 'expense', 'distribution')),
    description TEXT NOT NULL,
    reference_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Indexes for Performance & Relational Lookups
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON public.organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_org ON public.campaigns(organization_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns(status);
CREATE INDEX IF NOT EXISTS idx_donations_campaign ON public.donations(campaign_id);
CREATE INDEX IF NOT EXISTS idx_expenses_campaign ON public.expenses(campaign_id);
CREATE INDEX IF NOT EXISTS idx_distributions_campaign ON public.distributions(campaign_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_campaign ON public.activity_logs(campaign_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON public.activity_logs(created_at DESC);

-- -----------------------------------------------------------------------------
-- Helper Functions for Row Level Security (Non-recursive)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_user_organizations()
RETURNS SETOF UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = auth.uid()
  );
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS) Configuration
-- -----------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Organizations Policies
CREATE POLICY "Users can view organizations they belong to"
    ON public.organizations
    FOR SELECT
    USING (id IN (SELECT public.get_user_organizations()));

CREATE POLICY "Authenticated users can create organizations"
    ON public.organizations
    FOR INSERT
    WITH CHECK (auth.uid() = created_by);

CREATE POLICY "Admins or owners can update their organizations"
    ON public.organizations
    FOR UPDATE
    USING (
        id IN (
            SELECT organization_id FROM public.organization_members
            WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
        )
    );

-- Organization Members Policies
CREATE POLICY "Users can view members of their organizations"
    ON public.organization_members
    FOR SELECT
    USING (organization_id IN (SELECT public.get_user_organizations()));

CREATE POLICY "Owners and admins can add organization members"
    ON public.organization_members
    FOR INSERT
    WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.organization_members
            WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
        )
        OR
        -- Allow the creator to insert their own initial membership
        (user_id = auth.uid())
    );

-- Campaigns Policies
CREATE POLICY "Members can view campaigns of their organization"
    ON public.campaigns
    FOR SELECT
    USING (organization_id IN (SELECT public.get_user_organizations()));

CREATE POLICY "Members can create campaigns for their organization"
    ON public.campaigns
    FOR INSERT
    WITH CHECK (organization_id IN (SELECT public.get_user_organizations()));

CREATE POLICY "Members can update campaigns for their organization"
    ON public.campaigns
    FOR UPDATE
    USING (organization_id IN (SELECT public.get_user_organizations()));

-- Donations Policies
CREATE POLICY "Members can view donations of their organization's campaigns"
    ON public.donations
    FOR SELECT
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

CREATE POLICY "Members can insert donations into their organization's campaigns"
    ON public.donations
    FOR INSERT
    WITH CHECK (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

-- Expenses Policies
CREATE POLICY "Members can view expenses of their organization's campaigns"
    ON public.expenses
    FOR SELECT
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

CREATE POLICY "Members can insert expenses into their organization's campaigns"
    ON public.expenses
    FOR INSERT
    WITH CHECK (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

-- Distributions Policies
CREATE POLICY "Members can view distributions of their organization's campaigns"
    ON public.distributions
    FOR SELECT
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

CREATE POLICY "Members can insert distributions into their organization's campaigns"
    ON public.distributions
    FOR INSERT
    WITH CHECK (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

-- Activity Logs Policies
CREATE POLICY "Members can view activity logs for their organization's campaigns"
    ON public.activity_logs
    FOR SELECT
    USING (
        campaign_id IS NULL OR
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

CREATE POLICY "Members can insert activity logs for their organization's campaigns"
    ON public.activity_logs
    FOR INSERT
    WITH CHECK (
        campaign_id IS NULL OR
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );

-- -----------------------------------------------------------------------------
-- Stored Procedures / RPC Functions for Multi-Record Atomic Consistency
-- -----------------------------------------------------------------------------

-- Create an organization with the caller as owner in a single transaction
CREATE OR REPLACE FUNCTION public.create_organization_with_owner(
    p_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_org_id UUID;
    v_result JSONB;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- Insert organization
    INSERT INTO public.organizations (name, created_by)
    VALUES (p_name, v_user_id)
    RETURNING id INTO v_org_id;

    -- Insert owner membership
    INSERT INTO public.organization_members (organization_id, user_id, role)
    VALUES (v_org_id, v_user_id, 'owner');

    SELECT jsonb_build_object(
        'id', o.id,
        'name', o.name,
        'created_at', o.created_at,
        'role', 'owner'
    ) INTO v_result
    FROM public.organizations o
    WHERE o.id = v_org_id;

    RETURN v_result;
END;
$$;

-- Atomic Campaign Creation
CREATE OR REPLACE FUNCTION public.create_campaign_transaction(
    p_organization_id UUID,
    p_name TEXT,
    p_location TEXT,
    p_description TEXT,
    p_funding_target NUMERIC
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
        funds_received, total_expenses, distribution_progress, status
    ) VALUES (
        p_organization_id, p_name, p_location, p_description, p_funding_target,
        0, 0, 0, 'Active'
    )
    RETURNING id INTO v_campaign_id;

    -- Insert activity log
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

-- Atomic Donation Recording
CREATE OR REPLACE FUNCTION public.record_donation_transaction(
    p_campaign_id UUID,
    p_amount NUMERIC,
    p_currency TEXT DEFAULT 'LKR',
    p_donation_reference TEXT DEFAULT NULL,
    p_donation_type TEXT DEFAULT 'Simulated'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
    v_donation_id UUID;
    v_ref TEXT := COALESCE(p_donation_reference, 'SIM-DON-' || floor(random() * 900000 + 100000)::TEXT);
    v_campaign_name TEXT;
    v_result JSONB;
BEGIN
    SELECT organization_id, name INTO v_org_id, v_campaign_name
    FROM public.campaigns WHERE id = p_campaign_id;

    IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied or campaign does not exist.';
    END IF;

    -- Insert donation record
    INSERT INTO public.donations (
        campaign_id, amount, currency, donation_reference, donation_type
    ) VALUES (
        p_campaign_id, p_amount, p_currency, v_ref, p_donation_type
    )
    RETURNING id INTO v_donation_id;

    -- Increment funds received on campaign
    UPDATE public.campaigns
    SET funds_received = funds_received + p_amount,
        updated_at = now()
    WHERE id = p_campaign_id;

    -- Log activity
    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        p_campaign_id,
        'donation',
        'Donation of LKR ' || to_char(p_amount, 'FM999,999,999') || ' recorded for ' || v_campaign_name || '.',
        v_donation_id
    );

    SELECT to_jsonb(d.*) INTO v_result
    FROM public.donations d
    WHERE d.id = v_donation_id;

    RETURN v_result;
END;
$$;

-- Atomic Expense Recording
CREATE OR REPLACE FUNCTION public.record_expense_transaction(
    p_campaign_id UUID,
    p_amount NUMERIC,
    p_description TEXT,
    p_category TEXT,
    p_evidence_reference TEXT DEFAULT NULL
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

    -- Insert expense record
    INSERT INTO public.expenses (
        campaign_id, description, amount, category, evidence_reference
    ) VALUES (
        p_campaign_id, p_description, p_amount, p_category, p_evidence_reference
    )
    RETURNING id INTO v_expense_id;

    -- Increment total expenses on campaign
    UPDATE public.campaigns
    SET total_expenses = total_expenses + p_amount,
        updated_at = now()
    WHERE id = p_campaign_id;

    -- Log activity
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

-- Atomic Distribution Recording
CREATE OR REPLACE FUNCTION public.record_distribution_transaction(
    p_campaign_id UUID,
    p_description TEXT,
    p_quantity NUMERIC,
    p_distribution_date DATE DEFAULT CURRENT_DATE,
    p_evidence_reference TEXT DEFAULT NULL,
    p_new_progress NUMERIC DEFAULT NULL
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

    -- Insert distribution record
    INSERT INTO public.distributions (
        campaign_id, description, quantity, distribution_date, evidence_reference
    ) VALUES (
        p_campaign_id, p_description, p_quantity, COALESCE(p_distribution_date, CURRENT_DATE), p_evidence_reference
    )
    RETURNING id INTO v_dist_id;

    -- Update campaign distribution progress if provided
    IF p_new_progress IS NOT NULL THEN
        UPDATE public.campaigns
        SET distribution_progress = LEAST(100, GREATEST(0, p_new_progress)),
            updated_at = now()
        WHERE id = p_campaign_id;
    END IF;

    -- Log activity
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

-- Safe Demo Data Seeding Procedure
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

    -- Check if campaigns already exist to avoid duplicate seeding
    IF EXISTS (SELECT 1 FROM public.campaigns WHERE organization_id = p_organization_id) THEN
        RETURN;
    END IF;

    -- Campaign 1: Flood Relief – Central Province
    INSERT INTO public.campaigns (
        organization_id, name, location, description,
        funding_target, funds_received, total_expenses,
        distribution_progress, status
    ) VALUES (
        p_organization_id,
        'Flood Relief – Central Province',
        'Central Province, Sri Lanka',
        'Emergency shelter support, safe drinking water, and dry-ration kits for families affected by monsoon flooding across Kandy, Matale, and Nuwara Eliya districts.',
        1500000, 1100000, 450000,
        65, 'Active'
    ) RETURNING id INTO v_c1;

    -- Campaign 2: Emergency Food Assistance
    INSERT INTO public.campaigns (
        organization_id, name, location, description,
        funding_target, funds_received, total_expenses,
        distribution_progress, status
    ) VALUES (
        p_organization_id,
        'Emergency Food Assistance',
        'Northern Province, Sri Lanka',
        'Weekly staple food packs and infant nutrition parcels distributed through verified community centres in Kilinochchi and Mullaitivu districts.',
        800000, 650000, 400000,
        72, 'Active'
    ) RETURNING id INTO v_c2;

    -- Campaign 3: Essential Medical Supplies
    INSERT INTO public.campaigns (
        organization_id, name, location, description,
        funding_target, funds_received, total_expenses,
        distribution_progress, status
    ) VALUES (
        p_organization_id,
        'Essential Medical Supplies',
        'Eastern Province, Sri Lanka',
        'First-aid kits, water purification tablets, and primary healthcare supplies restocked for mobile relief clinics serving Batticaloa and Ampara.',
        1000000, 700000, 275000,
        38, 'Active'
    ) RETURNING id INTO v_c3;

    -- Seed sample donation for Campaign 1
    INSERT INTO public.donations (campaign_id, amount, currency, donation_reference, donation_type)
    VALUES (v_c1, 50000, 'LKR', 'SIM-DON-50001', 'Simulated')
    RETURNING id INTO v_d1;

    -- Seed sample expense for Campaign 2
    INSERT INTO public.expenses (campaign_id, description, amount, category, evidence_reference)
    VALUES (v_c2, 'Dry-ration packaging and regional delivery', 15000, 'Logistics', 'INV-SAMPLE-002')
    RETURNING id INTO v_e1;

    -- Seed sample distribution for Campaign 2
    INSERT INTO public.distributions (campaign_id, description, quantity, distribution_date, evidence_reference)
    VALUES (v_c2, 'Community relief hub food parcels dispatch', 25, CURRENT_DATE - INTERVAL '1 day', 'DIST-BATCH-003')
    RETURNING id INTO v_dist1;

    -- Seed initial activity logs
    INSERT INTO public.activity_logs (campaign_id, activity_type, description, reference_id, created_at)
    VALUES
        (v_c1, 'donation', 'Simulated corporate CSR contribution allocated to flood response.', v_d1, now() - INTERVAL '3 hours'),
        (v_c2, 'expense', 'Local transport and dry-ration packaging invoice logged.', v_e1, now() - INTERVAL '1 day'),
        (v_c2, 'distribution', 'Field dispatch completed at community relief hub (25 food packages).', v_dist1, now() - INTERVAL '1 day 2 hours'),
        (v_c3, 'campaign', 'Relief campaign opened with a funding target of LKR 1,000,000.', v_c3, now() - INTERVAL '6 days');
END;
$$;
