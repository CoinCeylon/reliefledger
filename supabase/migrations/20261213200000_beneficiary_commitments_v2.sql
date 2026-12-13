-- DisasterFund - Additive v2 tracking for campaign-bound Midnight Protocol B commitments
-- Preserves all historical v1 rows untouched (default contract_version = 'v1', claim_status = 'unclaimed').

ALTER TABLE public.beneficiary_commitments
  ADD COLUMN IF NOT EXISTS contract_version TEXT NOT NULL DEFAULT 'v1'
    CHECK (contract_version IN ('v1', 'v2')),
  ADD COLUMN IF NOT EXISTS contract_address TEXT,
  ADD COLUMN IF NOT EXISTS claim_tx_id TEXT,
  ADD COLUMN IF NOT EXISTS claim_status TEXT NOT NULL DEFAULT 'unclaimed'
    CHECK (claim_status IN ('unclaimed', 'claimed', 'fulfilled')),
  ADD COLUMN IF NOT EXISTS distribution_id UUID REFERENCES public.distributions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_beneficiary_commitments_claim_tx_id_unique
  ON public.beneficiary_commitments(claim_tx_id)
  WHERE claim_tx_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_beneficiary_commitments_distribution_unique
  ON public.beneficiary_commitments(distribution_id)
  WHERE distribution_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_beneficiary_commitments_campaign_ver
  ON public.beneficiary_commitments(campaign_id, contract_version, created_at DESC);
