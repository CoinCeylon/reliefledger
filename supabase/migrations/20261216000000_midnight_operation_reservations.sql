-- Durable atomic operation reservations & replay protection shared by
-- both automated backend wallet and Lace-assisted Midnight transactions.

CREATE TABLE IF NOT EXISTS public.midnight_operation_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation TEXT NOT NULL CHECK (operation IN ('register', 'claim')),
  provider_mode TEXT NOT NULL CHECK (provider_mode IN ('backend-automated', 'lace-assisted')),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  commitment_hex TEXT NOT NULL,
  expected_contract_address TEXT NOT NULL,
  expected_entry_point TEXT NOT NULL CHECK (expected_entry_point IN ('registerBeneficiary', 'claimAid')),
  call_fingerprint TEXT,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'submitted', 'confirmed', 'expired', 'failed')),
  tx_identifier TEXT,
  tx_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ
);

-- Atomic concurrency & duplicate prevention across BOTH backend-automated and lace-assisted providers
CREATE UNIQUE INDEX IF NOT EXISTS uq_midnight_op_active_or_confirmed
  ON public.midnight_operation_reservations (operation, campaign_id, commitment_hex)
  WHERE status IN ('reserved', 'submitted', 'confirmed');

-- Replay protection: a confirmed/submitted tx_hash, tx_identifier, or proved call_fingerprint can only be used once
CREATE UNIQUE INDEX IF NOT EXISTS uq_midnight_op_tx_hash
  ON public.midnight_operation_reservations (tx_hash)
  WHERE tx_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_midnight_op_tx_identifier
  ON public.midnight_operation_reservations (tx_identifier)
  WHERE tx_identifier IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_midnight_op_call_fingerprint
  ON public.midnight_operation_reservations (call_fingerprint)
  WHERE call_fingerprint IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_midnight_op_campaign_status
  ON public.midnight_operation_reservations (campaign_id, status, expires_at);

ALTER TABLE public.midnight_operation_reservations ENABLE ROW LEVEL SECURITY;

-- Org members can inspect their organization's operational reservations; all writes are service-role only.
DROP POLICY IF EXISTS "Org members can view midnight operation reservations" ON public.midnight_operation_reservations;
CREATE POLICY "Org members can view midnight operation reservations"
  ON public.midnight_operation_reservations
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = midnight_operation_reservations.organization_id
        AND om.user_id = auth.uid()
    )
  );
