-- DisasterFund - Additive Midnight Protocol B v2 & Claim-to-Distribution Fulfillment
-- Preserves all existing beneficiary_commitments rows, constraints, and RLS policies.
-- Only service_role writes; authenticated NGO members can read their own organization's commitments.

ALTER TABLE public.beneficiary_commitments
  ADD COLUMN IF NOT EXISTS contract_version TEXT NOT NULL DEFAULT 'v1',
  ADD COLUMN IF NOT EXISTS contract_address TEXT,
  ADD COLUMN IF NOT EXISTS claim_status TEXT NOT NULL DEFAULT 'unclaimed',
  ADD COLUMN IF NOT EXISTS claim_tx_id TEXT,
  ADD COLUMN IF NOT EXISTS distribution_id UUID REFERENCES public.distributions(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'beneficiary_commitments_contract_version_check'
      AND conrelid = 'public.beneficiary_commitments'::regclass
  ) THEN
    ALTER TABLE public.beneficiary_commitments
      ADD CONSTRAINT beneficiary_commitments_contract_version_check
      CHECK (contract_version IN ('v1', 'v2'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'beneficiary_commitments_claim_status_check'
      AND conrelid = 'public.beneficiary_commitments'::regclass
  ) THEN
    ALTER TABLE public.beneficiary_commitments
      ADD CONSTRAINT beneficiary_commitments_claim_status_check
      CHECK (claim_status IN ('unclaimed', 'claimed', 'fulfilled'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_beneficiary_commitments_campaign_claim
  ON public.beneficiary_commitments (campaign_id, claim_status, created_at DESC);
