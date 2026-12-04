-- =============================================================================
-- DisasterFund - Milestone 4: Cardano anchoring
-- Table that remembers which records were anchored on Cardano, and with which
-- transaction. Only the SHA-256 fingerprint of a record is ever sent on-chain.
--
-- Who can do what:
--   * NGO members      -> can READ anchors of their own campaigns (RLS)
--   * Public (anon)    -> can read anchors of PUBLISHED campaigns via
--                         get_public_chain_anchors() only (no direct table access)
--   * Nobody in the browser can INSERT / UPDATE / DELETE anchors.
--     Only the cardano-anchor backend (service_role key) writes, via the
--     record_chain_anchor() / confirm_chain_anchor() functions below.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.chain_anchors (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id      UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    record_type      TEXT NOT NULL CHECK (record_type IN ('donation', 'expense', 'distribution')),
    record_id        UUID NOT NULL,
    payload_hash     TEXT NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
    cardano_tx_hash  TEXT NOT NULL CHECK (cardano_tx_hash ~ '^[0-9a-f]{64}$'),
    network          TEXT NOT NULL DEFAULT 'preprod' CHECK (network IN ('preprod', 'preview', 'mainnet')),
    metadata_label   INTEGER NOT NULL,
    status           TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'confirmed')),
    anchored_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at     TIMESTAMPTZ,
    -- One anchor per record: re-clicking "anchor" can never spend more fees.
    CONSTRAINT chain_anchors_one_per_record UNIQUE (record_type, record_id)
);

CREATE INDEX IF NOT EXISTS idx_chain_anchors_campaign ON public.chain_anchors(campaign_id, anchored_at DESC);

ALTER TABLE public.chain_anchors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members can view chain anchors of their campaigns" ON public.chain_anchors;
CREATE POLICY "Members can view chain anchors of their campaigns"
    ON public.chain_anchors
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.campaigns c
            WHERE c.id = chain_anchors.campaign_id
              AND public.is_org_member(c.organization_id)
        )
    );

-- No INSERT / UPDATE / DELETE policies exist, and we also remove the grants.
REVOKE ALL ON public.chain_anchors FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.chain_anchors FROM authenticated;
GRANT SELECT ON public.chain_anchors TO authenticated;

-- -----------------------------------------------------------------------------
-- record_chain_anchor: called ONLY by the backend after a Cardano tx was submitted
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_chain_anchor(
    p_record_type    TEXT,
    p_record_id      UUID,
    p_payload_hash   TEXT,
    p_tx_hash        TEXT,
    p_network        TEXT DEFAULT 'preprod',
    p_label          INTEGER DEFAULT 1337
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_campaign_id UUID;
    v_anchor      public.chain_anchors;
BEGIN
    IF p_record_type = 'donation' THEN
        SELECT campaign_id INTO v_campaign_id FROM public.donations WHERE id = p_record_id;
    ELSIF p_record_type = 'expense' THEN
        SELECT campaign_id INTO v_campaign_id FROM public.expenses WHERE id = p_record_id;
    ELSIF p_record_type = 'distribution' THEN
        SELECT campaign_id INTO v_campaign_id FROM public.distributions WHERE id = p_record_id;
    ELSE
        RAISE EXCEPTION 'Unsupported record type: %', p_record_type;
    END IF;

    IF v_campaign_id IS NULL THEN
        RAISE EXCEPTION 'Record % of type % does not exist.', p_record_id, p_record_type;
    END IF;

    INSERT INTO public.chain_anchors (
        campaign_id, record_type, record_id, payload_hash, cardano_tx_hash, network, metadata_label
    ) VALUES (
        v_campaign_id, p_record_type, p_record_id, p_payload_hash, p_tx_hash, p_network, p_label
    )
    RETURNING * INTO v_anchor;

    -- Keep the existing evidence columns (used by the public portal RPCs) in sync.
    IF p_record_type = 'expense' THEN
        UPDATE public.expenses
        SET evidence_hash = p_payload_hash, cardano_tx_ref = p_tx_hash
        WHERE id = p_record_id;
    ELSIF p_record_type = 'distribution' THEN
        UPDATE public.distributions
        SET evidence_hash = p_payload_hash, cardano_tx_ref = p_tx_hash
        WHERE id = p_record_id;
    END IF;

    RETURN to_jsonb(v_anchor);
END;
$$;

-- -----------------------------------------------------------------------------
-- confirm_chain_anchor: backend marks an anchor confirmed after seeing it on-chain
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_chain_anchor(p_anchor_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.chain_anchors
    SET status = 'confirmed', confirmed_at = COALESCE(confirmed_at, now())
    WHERE id = p_anchor_id;
$$;

-- -----------------------------------------------------------------------------
-- get_public_chain_anchors: read-only list for the public portal
-- Only anchors of PUBLISHED campaigns are returned.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_chain_anchors(p_campaign_id UUID)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', a.id,
                'record_type', a.record_type,
                'record_id', a.record_id,
                'payload_hash', a.payload_hash,
                'cardano_tx_hash', a.cardano_tx_hash,
                'network', a.network,
                'status', a.status,
                'anchored_at', a.anchored_at
            ) ORDER BY a.anchored_at DESC
        ),
        '[]'::jsonb
    )
    FROM public.chain_anchors a
    INNER JOIN public.campaigns c ON c.id = a.campaign_id
    WHERE a.campaign_id = p_campaign_id
      AND c.is_published = true;
$$;

-- -----------------------------------------------------------------------------
-- Function permissions
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.record_chain_anchor(text, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_chain_anchor(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_public_chain_anchors(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.record_chain_anchor(text, uuid, text, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.confirm_chain_anchor(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_public_chain_anchors(uuid) TO anon, authenticated;
