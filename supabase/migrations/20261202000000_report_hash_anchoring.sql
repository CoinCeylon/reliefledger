-- =============================================================================
-- DISASTERFUND Milestone 2: Real Report Hash Anchoring (Cardano Preprod)
-- Prerequisites: 20261201000000_disasterfund_schema.sql,
--                20261201153000_public_transparency_portal.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Report Anchors Table (Approved Public Snapshots + On-Chain Anchor Tracking)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.report_anchors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    report_reference TEXT NOT NULL,
    report_version INTEGER NOT NULL CHECK (report_version >= 1),
    schema_version TEXT NOT NULL DEFAULT 'df-report-v1' CHECK (schema_version = 'df-report-v1'),
    snapshot_json JSONB NOT NULL,
    canonical_json TEXT NOT NULL,
    report_hash TEXT NOT NULL CHECK (report_hash ~ '^[0-9a-f]{64}$'),
    network TEXT NOT NULL DEFAULT 'preprod' CHECK (network = 'preprod'),
    metadata_label INTEGER NOT NULL DEFAULT 100000 CHECK (metadata_label = 100000),
    cardano_tx_hash TEXT NOT NULL CHECK (cardano_tx_hash ~ '^[0-9a-f]{64}$'),
    confirmation_status TEXT NOT NULL DEFAULT 'submitted'
        CHECK (confirmation_status IN ('submitted', 'confirming', 'confirmed', 'failed')),
    confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
    block_hash TEXT CHECK (block_hash IS NULL OR block_hash ~ '^[0-9a-f]{64}$'),
    block_height BIGINT CHECK (block_height IS NULL OR block_height >= 0),
    block_time_unix BIGINT CHECK (block_time_unix IS NULL OR block_time_unix > 0),
    anchored_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_at TIMESTAMPTZ,

    -- Prevent accidental duplicate anchors for the same version, tx hash, or identical snapshot hash
    CONSTRAINT uq_report_anchors_campaign_version UNIQUE (campaign_id, report_version),
    CONSTRAINT uq_report_anchors_reference UNIQUE (report_reference),
    CONSTRAINT uq_report_anchors_tx_hash UNIQUE (cardano_tx_hash),
    CONSTRAINT uq_report_anchors_campaign_hash UNIQUE (campaign_id, report_hash)
);

CREATE INDEX IF NOT EXISTS idx_report_anchors_campaign_version
    ON public.report_anchors(campaign_id, report_version DESC);

CREATE INDEX IF NOT EXISTS idx_report_anchors_org
    ON public.report_anchors(organization_id);

CREATE INDEX IF NOT EXISTS idx_report_anchors_anchored_by
    ON public.report_anchors(anchored_by);

ALTER TABLE public.report_anchors ENABLE ROW LEVEL SECURITY;

-- Public portal reads strictly via get_public_campaign_detail() RPC (never direct table access)
REVOKE ALL ON public.report_anchors FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.report_anchors TO authenticated;

DROP POLICY IF EXISTS "Members can view report anchors for their organization" ON public.report_anchors;
CREATE POLICY "Members can view report anchors for their organization"
    ON public.report_anchors
    FOR SELECT
    TO authenticated
    USING (organization_id IN (SELECT public.get_user_organizations()));

DROP POLICY IF EXISTS "Members can insert report anchors for their organization" ON public.report_anchors;
CREATE POLICY "Members can insert report anchors for their organization"
    ON public.report_anchors
    FOR INSERT
    TO authenticated
    WITH CHECK (
        organization_id IN (SELECT public.get_user_organizations())
        AND (anchored_by IS NULL OR anchored_by = (SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "Members can update report anchors for their organization" ON public.report_anchors;
CREATE POLICY "Members can update report anchors for their organization"
    ON public.report_anchors
    FOR UPDATE
    TO authenticated
    USING (organization_id IN (SELECT public.get_user_organizations()))
    WITH CHECK (organization_id IN (SELECT public.get_user_organizations()));

-- -----------------------------------------------------------------------------
-- 2. Authenticated NGO RPC: Fetch Approved Public Source Data & Existing Anchors
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_campaign_report_anchor_context(
    p_campaign_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
    v_user_id UUID;
    v_org_id UUID;
    v_is_published BOOLEAN;
    v_campaign JSONB;
    v_evidence JSONB;
    v_expenses JSONB;
    v_distributions JSONB;
    v_anchors JSONB;
    v_next_version INTEGER;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT c.organization_id, c.is_published
    INTO v_org_id, v_is_published
    FROM public.campaigns c
    WHERE c.id = p_campaign_id;

    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'Campaign does not exist.';
    END IF;

    IF NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied: user does not belong to this organization.';
    END IF;

    -- Approved public projection ONLY (excludes organization_id, user_id, PII, internal notes)
    SELECT jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'location', c.location,
        'description', c.description,
        'organization_name', o.name,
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
        'is_published', c.is_published,
        'start_date', c.start_date,
        'end_date', c.end_date
    )
    INTO v_campaign
    FROM public.campaigns c
    INNER JOIN public.organizations o ON o.id = c.organization_id
    WHERE c.id = p_campaign_id;

    -- Only explicitly approved public campaign evidence (sorted deterministically)
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', ce.id,
            'evidence_type', ce.evidence_type,
            'title', ce.title,
            'summary', ce.summary,
            'document_url', ce.document_url,
            'submitted_at', to_char(ce.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) ORDER BY ce.submitted_at ASC, ce.id ASC
    ), '[]'::jsonb)
    INTO v_evidence
    FROM public.campaign_evidence ce
    WHERE ce.campaign_id = p_campaign_id
      AND ce.is_public_approved = true;

    -- Only explicitly approved public expenses (sorted deterministically)
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', ex.id,
            'category', ex.category,
            'description', ex.description,
            'amount', ROUND(ex.amount, 2),
            'evidence_reference', ex.evidence_reference,
            'created_at', to_char(ex.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ) ORDER BY ex.created_at ASC, ex.id ASC
    ), '[]'::jsonb)
    INTO v_expenses
    FROM public.expenses ex
    WHERE ex.campaign_id = p_campaign_id
      AND ex.is_public_evidence = true;

    -- Only explicitly approved public distributions (zero beneficiary PII, sorted deterministically)
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', ds.id,
            'description', ds.description,
            'quantity', ds.quantity,
            'distribution_date', to_char(ds.distribution_date, 'YYYY-MM-DD'),
            'evidence_reference', ds.evidence_reference
        ) ORDER BY ds.distribution_date ASC, ds.id ASC
    ), '[]'::jsonb)
    INTO v_distributions
    FROM public.distributions ds
    WHERE ds.campaign_id = p_campaign_id
      AND ds.is_public_evidence = true;

    -- Existing anchored versions for duplicate detection & lifecycle management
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
    INTO v_anchors
    FROM public.report_anchors ra
    WHERE ra.campaign_id = p_campaign_id;

    SELECT COALESCE(MAX(ra.report_version), 0) + 1
    INTO v_next_version
    FROM public.report_anchors ra
    WHERE ra.campaign_id = p_campaign_id;

    RETURN jsonb_build_object(
        'campaign', v_campaign,
        'approved_evidence', v_evidence,
        'approved_expenses', v_expenses,
        'approved_distributions', v_distributions,
        'existing_anchors', v_anchors,
        'next_report_version', v_next_version
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Authenticated NGO RPC: Record Submitted Report Anchor (Always 'submitted')
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_report_anchor_submission(
    p_campaign_id UUID,
    p_report_version INTEGER,
    p_report_reference TEXT,
    p_snapshot_json JSONB,
    p_canonical_json TEXT,
    p_report_hash TEXT,
    p_cardano_tx_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_org_id UUID;
    v_is_published BOOLEAN;
    v_expected_ref TEXT;
    v_clean_hash TEXT;
    v_clean_tx_hash TEXT;
    v_inserted RECORD;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT organization_id, is_published
    INTO v_org_id, v_is_published
    FROM public.campaigns
    WHERE id = p_campaign_id;

    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'Campaign does not exist.';
    END IF;

    IF NOT public.is_org_member(v_org_id) THEN
        RAISE EXCEPTION 'Permission denied: user does not belong to this organization.';
    END IF;

    IF v_is_published IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Only published campaigns can be anchored as approved public reports.';
    END IF;

    IF p_report_version IS NULL OR p_report_version < 1 THEN
        RAISE EXCEPTION 'Report version must be a positive integer.';
    END IF;

    v_expected_ref := 'rpt-' || p_campaign_id::TEXT || '-v' || p_report_version::TEXT;
    IF trim(COALESCE(p_report_reference, '')) <> v_expected_ref THEN
        RAISE EXCEPTION 'Invalid report reference format. Expected %.', v_expected_ref;
    END IF;

    v_clean_hash := lower(trim(COALESCE(p_report_hash, '')));
    IF v_clean_hash !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Invalid report_hash: expected 64-character lowercase hex SHA-256 digest.';
    END IF;

    v_clean_tx_hash := lower(trim(COALESCE(p_cardano_tx_hash, '')));
    IF v_clean_tx_hash !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Invalid cardano_tx_hash: expected 64-character hex Cardano transaction hash.';
    END IF;

    IF p_snapshot_json IS NULL OR length(trim(COALESCE(p_canonical_json, ''))) = 0 THEN
        RAISE EXCEPTION 'Approved public report snapshot and canonical JSON are required.';
    END IF;

    -- Intentionally record status = 'submitted' and confirmations = 0; never mark confirmed on submission
    INSERT INTO public.report_anchors (
        campaign_id,
        organization_id,
        report_reference,
        report_version,
        schema_version,
        snapshot_json,
        canonical_json,
        report_hash,
        network,
        metadata_label,
        cardano_tx_hash,
        confirmation_status,
        confirmations,
        anchored_by
    ) VALUES (
        p_campaign_id,
        v_org_id,
        v_expected_ref,
        p_report_version,
        'df-report-v1',
        p_snapshot_json,
        p_canonical_json,
        v_clean_hash,
        'preprod',
        100000,
        v_clean_tx_hash,
        'submitted',
        0,
        v_user_id
    )
    RETURNING * INTO v_inserted;

    RETURN jsonb_build_object(
        'id', v_inserted.id,
        'campaign_id', v_inserted.campaign_id,
        'report_reference', v_inserted.report_reference,
        'report_version', v_inserted.report_version,
        'schema_version', v_inserted.schema_version,
        'snapshot_json', v_inserted.snapshot_json,
        'canonical_json', v_inserted.canonical_json,
        'report_hash', v_inserted.report_hash,
        'network', v_inserted.network,
        'metadata_label', v_inserted.metadata_label,
        'cardano_tx_hash', v_inserted.cardano_tx_hash,
        'confirmation_status', v_inserted.confirmation_status,
        'confirmations', v_inserted.confirmations,
        'block_hash', v_inserted.block_hash,
        'block_height', v_inserted.block_height,
        'block_time_unix', v_inserted.block_time_unix,
        'submitted_at', v_inserted.submitted_at,
        'verified_at', v_inserted.verified_at
    );
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'Duplicate report anchor prevented: this report version, hash, or transaction is already recorded.';
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Authenticated NGO RPC: Persist Independent On-Chain Verification Result
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_report_anchor_verification(
    p_anchor_id UUID,
    p_confirmation_status TEXT,
    p_confirmations INTEGER,
    p_block_hash TEXT DEFAULT NULL,
    p_block_height BIGINT DEFAULT NULL,
    p_block_time_unix BIGINT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_anchor RECORD;
    v_clean_block_hash TEXT;
    v_updated RECORD;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT * INTO v_anchor
    FROM public.report_anchors
    WHERE id = p_anchor_id;

    IF v_anchor.id IS NULL THEN
        RAISE EXCEPTION 'Report anchor record not found.';
    END IF;

    IF NOT public.is_org_member(v_anchor.organization_id) THEN
        RAISE EXCEPTION 'Permission denied: user does not belong to this organization.';
    END IF;

    IF p_confirmation_status NOT IN ('submitted', 'confirming', 'confirmed', 'failed') THEN
        RAISE EXCEPTION 'Invalid confirmation_status: %.', p_confirmation_status;
    END IF;

    v_clean_block_hash := NULLIF(lower(trim(COALESCE(p_block_hash, ''))), '');
    IF v_clean_block_hash IS NOT NULL AND v_clean_block_hash !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Invalid block_hash.';
    END IF;

    IF p_confirmation_status = 'confirmed' THEN
        IF COALESCE(p_confirmations, 0) < 1 OR v_clean_block_hash IS NULL THEN
            RAISE EXCEPTION 'Cannot mark report anchor confirmed without block_hash and confirmations >= 1.';
        END IF;
    END IF;

    UPDATE public.report_anchors
    SET
        confirmation_status = p_confirmation_status,
        confirmations = GREATEST(COALESCE(p_confirmations, 0), 0),
        block_hash = COALESCE(v_clean_block_hash, block_hash),
        block_height = COALESCE(p_block_height, block_height),
        block_time_unix = COALESCE(p_block_time_unix, block_time_unix),
        verified_at = CASE
            WHEN p_confirmation_status = 'confirmed' THEN COALESCE(verified_at, now())
            ELSE verified_at
        END
    WHERE id = p_anchor_id
    RETURNING * INTO v_updated;

    -- Surface confirmed Cardano tx reference on the published campaign summary
    IF p_confirmation_status = 'confirmed' THEN
        UPDATE public.campaigns
        SET cardano_reference_id = v_updated.cardano_tx_hash,
            updated_at = now()
        WHERE id = v_updated.campaign_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'campaign_id', v_updated.campaign_id,
        'report_reference', v_updated.report_reference,
        'report_version', v_updated.report_version,
        'schema_version', v_updated.schema_version,
        'snapshot_json', v_updated.snapshot_json,
        'canonical_json', v_updated.canonical_json,
        'report_hash', v_updated.report_hash,
        'network', v_updated.network,
        'metadata_label', v_updated.metadata_label,
        'cardano_tx_hash', v_updated.cardano_tx_hash,
        'confirmation_status', v_updated.confirmation_status,
        'confirmations', v_updated.confirmations,
        'block_hash', v_updated.block_hash,
        'block_height', v_updated.block_height,
        'block_time_unix', v_updated.block_time_unix,
        'submitted_at', v_updated.submitted_at,
        'verified_at', v_updated.verified_at
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Update Public Campaign Detail RPC to Include Approved Anchored Report Versions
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

    -- Approved public report snapshots + Cardano Preprod anchors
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
    WHERE ra.campaign_id = p_campaign_id;

    RETURN jsonb_build_object(
        'campaign', v_campaign,
        'approved_evidence', v_evidence,
        'public_distributions', v_distributions,
        'recent_donations', v_donations,
        'report_anchors', v_report_anchors
    );
END;
$$;

-- Strict RPC Execute Grants
REVOKE ALL ON FUNCTION public.get_campaign_report_anchor_context(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_campaign_report_anchor_context(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.record_report_anchor_submission(UUID, INTEGER, TEXT, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_report_anchor_submission(UUID, INTEGER, TEXT, JSONB, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.update_report_anchor_verification(UUID, TEXT, INTEGER, TEXT, BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_report_anchor_verification(UUID, TEXT, INTEGER, TEXT, BIGINT, BIGINT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_public_campaign_detail(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_campaign_detail(UUID) TO anon, authenticated;
