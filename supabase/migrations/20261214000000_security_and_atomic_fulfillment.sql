-- =============================================================================
-- DisasterFund: Final Security Remediation, Atomic Fulfillment & Public Counts
-- Additive migration addressing Audit Findings F-02, F-03, F-10, F-11, F-13.
-- Rollback strategy: DROP new functions/policies and restore prior policy/RPC.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. F-03: Fix organization_members self-join RLS (non-recursive SECURITY DEFINER)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_org_admin(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.organization_members
        WHERE organization_id = p_org_id
          AND user_id = auth.uid()
          AND role IN ('owner', 'admin')
    );
$$;

REVOKE ALL ON FUNCTION public.is_org_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_admin(UUID) TO authenticated;

DROP POLICY IF EXISTS "Admins and owners can insert organization members" ON public.organization_members;
CREATE POLICY "Admins and owners can insert organization members"
    ON public.organization_members
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "Admins and owners can update organization members" ON public.organization_members;
CREATE POLICY "Admins and owners can update organization members"
    ON public.organization_members
    FOR UPDATE
    TO authenticated
    USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "Admins and owners can delete organization members" ON public.organization_members;
CREATE POLICY "Admins and owners can delete organization members"
    ON public.organization_members
    FOR DELETE
    TO authenticated
    USING (public.is_org_admin(organization_id));

-- -----------------------------------------------------------------------------
-- 2. F-13: Audited reconciliation of live verified Protocol B v2 claim tx
--    Commitment c0f89510-... registered for Pera flooad (0052f863...) and
--    claimed via live Preview tx 007e0a62... (Block #527370, Indexer ID 212674).
-- -----------------------------------------------------------------------------
UPDATE public.beneficiary_commitments
SET claim_tx_id = '007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b'
WHERE id = 'c0f89510-b780-4fe0-89c4-3e808f96ff86'
  AND campaign_id = '0bb68ad0-8798-42e4-84b8-82b303e68888'
  AND contract_version = 'v2'
  AND claim_status = 'claimed'
  AND claim_tx_id IS NULL;

-- -----------------------------------------------------------------------------
-- 3. F-02 & F-10: Atomic distribution creation + Protocol B v2 claim fulfillment
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fulfill_claim_distribution(
    p_commitment_id UUID,
    p_description TEXT,
    p_quantity NUMERIC,
    p_distribution_date DATE DEFAULT CURRENT_DATE,
    p_evidence_reference TEXT DEFAULT NULL,
    p_is_public_evidence BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_commitment public.beneficiary_commitments%ROWTYPE;
    v_dist_id UUID;
    v_desc TEXT;
    v_qty NUMERIC;
    v_ref TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    v_desc := NULLIF(trim(COALESCE(p_description, '')), '');
    IF v_desc IS NULL THEN
        RAISE EXCEPTION 'Distribution description is required' USING ERRCODE = '22023';
    END IF;

    v_qty := COALESCE(p_quantity, 0);
    IF v_qty <= 0 THEN
        RAISE EXCEPTION 'Distribution quantity must be greater than zero' USING ERRCODE = '22023';
    END IF;

    v_ref := NULLIF(trim(COALESCE(p_evidence_reference, '')), '');

    SELECT *
    INTO v_commitment
    FROM public.beneficiary_commitments
    WHERE id = p_commitment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Beneficiary claim record not found' USING ERRCODE = 'P0002';
    END IF;

    IF NOT public.is_org_member(v_commitment.organization_id) THEN
        RAISE EXCEPTION 'Not authorized for this organization' USING ERRCODE = '42501';
    END IF;

    IF v_commitment.campaign_id IS NULL THEN
        RAISE EXCEPTION 'Claim record is not bound to a campaign' USING ERRCODE = '22023';
    END IF;

    IF v_commitment.status <> 'registered' THEN
        RAISE EXCEPTION 'Claim credential is not registered' USING ERRCODE = '22023';
    END IF;

    IF v_commitment.contract_version <> 'v2' THEN
        RAISE EXCEPTION 'Only active Protocol B v2 claims can be fulfilled via aid handoff' USING ERRCODE = '22023';
    END IF;

    IF v_commitment.claim_tx_id IS NULL OR length(trim(v_commitment.claim_tx_id)) < 64 THEN
        RAISE EXCEPTION 'Confirmed claim transaction reference is required before fulfillment' USING ERRCODE = '22023';
    END IF;

    IF v_commitment.claim_status = 'fulfilled' AND v_commitment.distribution_id IS NOT NULL THEN
        RAISE EXCEPTION 'This claim has already been fulfilled by a distribution' USING ERRCODE = '23505';
    END IF;

    IF v_commitment.claim_status <> 'claimed' THEN
        RAISE EXCEPTION 'Only confirmed claimed credentials can be fulfilled' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.campaigns c
        WHERE c.id = v_commitment.campaign_id
          AND c.organization_id = v_commitment.organization_id
    ) THEN
        RAISE EXCEPTION 'Campaign and organization mismatch' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.distributions (
        campaign_id,
        description,
        quantity,
        distribution_date,
        evidence_reference,
        is_public_evidence,
        midnight_proof_ref
    )
    VALUES (
        v_commitment.campaign_id,
        v_desc,
        v_qty,
        COALESCE(p_distribution_date, CURRENT_DATE),
        v_ref,
        COALESCE(p_is_public_evidence, false),
        NULL
    )
    RETURNING id INTO v_dist_id;

    UPDATE public.beneficiary_commitments
    SET claim_status = 'fulfilled',
        distribution_id = v_dist_id
    WHERE id = p_commitment_id;

    INSERT INTO public.activity_logs (campaign_id, activity_type, description, reference_id)
    VALUES (
        v_commitment.campaign_id,
        'distribution',
        'Recorded claim-linked aid handoff (' || v_qty::TEXT || ' units): ' || v_desc,
        v_dist_id
    );

    RETURN jsonb_build_object(
        'ok', true,
        'commitment_id', p_commitment_id,
        'distribution_id', v_dist_id,
        'campaign_id', v_commitment.campaign_id,
        'claim_status', 'fulfilled'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_claim_distribution(UUID, TEXT, NUMERIC, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fulfill_claim_distribution(UUID, TEXT, NUMERIC, DATE, TEXT, BOOLEAN) TO authenticated;

-- Atomic helper for backend service_role /distributions/from-claim endpoint
CREATE OR REPLACE FUNCTION public.link_claim_to_existing_distribution(
    p_commitment_id UUID,
    p_distribution_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_commitment public.beneficiary_commitments%ROWTYPE;
    v_dist public.distributions%ROWTYPE;
BEGIN
    SELECT *
    INTO v_commitment
    FROM public.beneficiary_commitments
    WHERE id = p_commitment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Commitment record not found.');
    END IF;

    IF v_commitment.contract_version <> 'v2' OR v_commitment.status <> 'registered' THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'error', 'Only registered v2 claims can be fulfilled.');
    END IF;

    IF v_commitment.claim_tx_id IS NULL OR length(trim(v_commitment.claim_tx_id)) < 64 THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Confirmed claim transaction reference is missing.');
    END IF;

    -- Idempotent repeat request for same distribution
    IF v_commitment.claim_status = 'fulfilled' AND v_commitment.distribution_id = p_distribution_id THEN
        RETURN jsonb_build_object(
            'ok', true,
            'status', 200,
            'commitmentId', p_commitment_id,
            'distributionId', p_distribution_id,
            'claimStatus', 'fulfilled'
        );
    END IF;

    IF v_commitment.distribution_id IS NOT NULL AND v_commitment.distribution_id <> p_distribution_id THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'This claim is already linked to a different distribution.');
    END IF;

    IF v_commitment.claim_status <> 'claimed' THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Only claimed credentials can be linked to a distribution.');
    END IF;

    SELECT *
    INTO v_dist
    FROM public.distributions
    WHERE id = p_distribution_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Distribution record not found.');
    END IF;

    IF v_dist.campaign_id IS DISTINCT FROM v_commitment.campaign_id THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Distribution belongs to a different campaign.');
    END IF;

    IF v_dist.midnight_proof_ref IS NOT NULL THEN
        RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Distribution is already bound to a legacy eligibility proof.');
    END IF;

    UPDATE public.beneficiary_commitments
    SET claim_status = 'fulfilled',
        distribution_id = p_distribution_id
    WHERE id = p_commitment_id;

    RETURN jsonb_build_object(
        'ok', true,
        'status', 200,
        'commitmentId', p_commitment_id,
        'distributionId', p_distribution_id,
        'claimStatus', 'fulfilled'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.link_claim_to_existing_distribution(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_claim_to_existing_distribution(UUID, UUID) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. F-11: Expose campaign-specific Protocol B v2 claim counts on public portal
--    without exposing commitments, labels, or organization internals.
-- -----------------------------------------------------------------------------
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
    v_report_anchors JSONB;
BEGIN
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
        'verified_claim_count', COALESCE((
            SELECT COUNT(*)
            FROM public.beneficiary_commitments bc
            WHERE bc.campaign_id = c.id
              AND bc.contract_version = 'v2'
              AND bc.claim_status IN ('claimed', 'fulfilled')
              AND bc.claim_tx_id IS NOT NULL
              AND length(trim(bc.claim_tx_id)) >= 64
        ), 0),
        'fulfilled_claim_count', COALESCE((
            SELECT COUNT(*)
            FROM public.beneficiary_commitments bc
            WHERE bc.campaign_id = c.id
              AND bc.contract_version = 'v2'
              AND bc.claim_status = 'fulfilled'
              AND bc.distribution_id IS NOT NULL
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

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', ra.id,
            'campaign_id', ra.campaign_id,
            'report_reference', ra.report_reference,
            'report_version', ra.report_version,
            'schema_version', ra.schema_version,
            'snapshot_json', ra.snapshot_json,
            'canonical_json', ra.canonical_json,
            'report_hash', ra.report_hash,
            'network', ra.network,
            'metadata_label', ra.metadata_label,
            'cardano_tx_hash', ra.cardano_tx_hash,
            'confirmation_status', ra.confirmation_status,
            'confirmations', ra.confirmations,
            'block_hash', ra.block_hash,
            'block_height', ra.block_height,
            'block_time_unix', ra.block_time_unix,
            'submitted_at', ra.submitted_at,
            'verified_at', ra.verified_at
        ) ORDER BY ra.report_version DESC
    ), '[]'::jsonb)
    INTO v_report_anchors
    FROM public.report_anchors ra
    WHERE ra.campaign_id = p_campaign_id
      AND ra.confirmation_status IN ('submitted', 'confirming', 'confirmed');

    RETURN jsonb_build_object(
        'campaign', v_campaign,
        'approved_evidence', v_evidence,
        'public_distributions', v_distributions,
        'recent_donations', v_donations,
        'report_anchors', v_report_anchors
    );
END;
$$;
