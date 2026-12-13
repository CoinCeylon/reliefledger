-- DisasterFund - Midnight privacy: beneficiary commitments.
-- Only an anonymous commitment (a hash of a secret claim code) is stored.
-- The claim code itself is shown once to the NGO and is never saved.
-- Only the Midnight service (service_role key) writes; NGO members can read their own.
CREATE TABLE IF NOT EXISTS public.beneficiary_commitments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    campaign_id     UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
    commitment      TEXT NOT NULL UNIQUE CHECK (commitment ~ '^[0-9a-f]{64}$'),
    label           TEXT,   -- optional private note by the NGO (do not put real names here if you want full privacy)
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'registered', 'failed')),
    tx_id           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_beneficiary_commitments_org ON public.beneficiary_commitments(organization_id, created_at DESC);

ALTER TABLE public.beneficiary_commitments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members can view their beneficiary commitments" ON public.beneficiary_commitments;
CREATE POLICY "Members can view their beneficiary commitments"
    ON public.beneficiary_commitments FOR SELECT TO authenticated
    USING (public.is_org_member(organization_id));

REVOKE ALL ON public.beneficiary_commitments FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.beneficiary_commitments FROM authenticated;
GRANT SELECT ON public.beneficiary_commitments TO authenticated;
GRANT ALL ON public.beneficiary_commitments TO service_role;
