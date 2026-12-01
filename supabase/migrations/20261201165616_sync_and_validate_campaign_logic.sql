-- Align SQL rounding, validation, and row-locking consistency between Admin Dashboard and Public Portal

CREATE OR REPLACE FUNCTION public.get_public_portal_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result JSONB;
BEGIN
    SELECT jsonb_build_object(
        'active_campaigns', COALESCE(COUNT(*) FILTER (WHERE c.status = 'Active'), 0),
        'total_published_campaigns', COALESCE(COUNT(*), 0),
        'total_reported_donations', ROUND(COALESCE(SUM(c.funds_received), 0), 2),
        'total_reported_expenses', ROUND(COALESCE(SUM(c.total_expenses), 0), 2),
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

CREATE OR REPLACE FUNCTION public.record_donation_transaction(
    p_campaign_id uuid,
    p_amount numeric,
    p_currency text DEFAULT 'LKR'::text,
    p_donation_reference text DEFAULT NULL::text,
    p_donation_type text DEFAULT 'Simulated'::text
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
    v_donation_id UUID;
    v_clean_amount NUMERIC;
    v_ref TEXT := COALESCE(p_donation_reference, 'SIM-DON-' || floor(random() * 900000 + 100000)::TEXT);
    v_campaign_name TEXT;
    v_result JSONB;
BEGIN
    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'Donation amount must be greater than zero.';
    END IF;

    v_clean_amount := ROUND(p_amount, 2);

    SELECT organization_id, name INTO v_org_id, v_campaign_name
    FROM public.campaigns
    WHERE id = p_campaign_id
    FOR UPDATE;

    IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied or campaign does not exist.';
    END IF;

    INSERT INTO public.donations (
        campaign_id, amount, currency, donation_reference, donation_type
    ) VALUES (
        p_campaign_id, v_clean_amount, COALESCE(NULLIF(trim(p_currency), ''), 'LKR'), v_ref, COALESCE(NULLIF(trim(p_donation_type), ''), 'Simulated')
    )
    RETURNING id INTO v_donation_id;

    UPDATE public.campaigns
    SET funds_received = ROUND(funds_received + v_clean_amount, 2),
        updated_at = now()
    WHERE id = p_campaign_id;

    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        p_campaign_id,
        'donation',
        'Donation of LKR ' || to_char(v_clean_amount, 'FM999,999,999') || ' recorded for ' || v_campaign_name || '.',
        v_donation_id
    );

    SELECT to_jsonb(d.*) INTO v_result
    FROM public.donations d
    WHERE d.id = v_donation_id;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_expense_transaction(
    p_campaign_id uuid,
    p_amount numeric,
    p_description text,
    p_category text,
    p_evidence_reference text DEFAULT NULL::text,
    p_is_public_evidence boolean DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
    v_expense_id UUID;
    v_clean_amount NUMERIC;
    v_campaign_name TEXT;
    v_result JSONB;
BEGIN
    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'Expense amount must be greater than zero.';
    END IF;

    v_clean_amount := ROUND(p_amount, 2);

    SELECT organization_id, name INTO v_org_id, v_campaign_name
    FROM public.campaigns
    WHERE id = p_campaign_id
    FOR UPDATE;

    IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied or campaign does not exist.';
    END IF;

    INSERT INTO public.expenses (
        campaign_id, description, amount, category, evidence_reference, is_public_evidence
    ) VALUES (
        p_campaign_id, p_description, v_clean_amount, p_category, p_evidence_reference, COALESCE(p_is_public_evidence, false)
    )
    RETURNING id INTO v_expense_id;

    UPDATE public.campaigns
    SET total_expenses = ROUND(total_expenses + v_clean_amount, 2),
        updated_at = now()
    WHERE id = p_campaign_id;

    INSERT INTO public.activity_logs (
        campaign_id, activity_type, description, reference_id
    ) VALUES (
        p_campaign_id,
        'expense',
        'Expense of LKR ' || to_char(v_clean_amount, 'FM999,999,999') || ' logged for ' || p_category || ' (' || v_campaign_name || ').',
        v_expense_id
    );

    SELECT to_jsonb(e.*) INTO v_result
    FROM public.expenses e
    WHERE e.id = v_expense_id;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_distribution_transaction(
    p_campaign_id uuid,
    p_description text,
    p_quantity numeric,
    p_distribution_date date DEFAULT CURRENT_DATE,
    p_evidence_reference text DEFAULT NULL::text,
    p_new_progress numeric DEFAULT NULL::numeric,
    p_is_public_evidence boolean DEFAULT false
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
    v_result JSONB;
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RAISE EXCEPTION 'Distribution quantity must be greater than zero.';
    END IF;

    SELECT organization_id, name
    INTO v_org_id, v_campaign_name
    FROM public.campaigns
    WHERE id = p_campaign_id
    FOR UPDATE;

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

-- Re-verify EXECUTE privileges remain restricted for internal functions and open for public portal RPCs
REVOKE ALL ON FUNCTION public.record_donation_transaction(uuid, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_expense_transaction(uuid, numeric, text, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_distribution_transaction(uuid, text, numeric, date, text, numeric, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_donation_transaction(uuid, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_expense_transaction(uuid, numeric, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_distribution_transaction(uuid, text, numeric, date, text, numeric, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_portal_summary() TO anon, authenticated;
