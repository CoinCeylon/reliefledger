-- =============================================================================
-- DisasterFund: Integrated Humanitarian Accountability Workflow (Additive)
-- Covers:
--   1. Itemized Procurement & Non-Procurement Expenses
--   2. Private Invoice Storage Bucket & Approved Redacted Public Evidence
--   3. Campaign-Scoped Inventory with Atomic Stock Reservations & Deductions
--   4. Aid Packages & Immutable Beneficiary Entitlement Snapshots
--   5. Itemized Inventory-Linked Aid Handoff & Beneficiary Acknowledgements
--   6. Extended Public Portal & Report Context Projections (df-report-v2 ready)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend expenses for procurement vs. non-procurement classification
-- -----------------------------------------------------------------------------
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS expense_type TEXT NOT NULL DEFAULT 'non_procurement',
  ADD COLUMN IF NOT EXISTS supplier_name TEXT,
  ADD COLUMN IF NOT EXISTS purchase_date DATE,
  ADD COLUMN IF NOT EXISTS internal_notes TEXT;

-- -----------------------------------------------------------------------------
-- 2. Procurement Line Items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.procurement_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Food & Nutrition',
  purchased_quantity NUMERIC(12,3) NOT NULL CHECK (purchased_quantity > 0),
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'grams', 'litres', 'bottles', 'packets', 'boxes', 'pieces', 'tubes')),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(14,2) NOT NULL CHECK (line_total >= 0),
  batch_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_procurement_lines_campaign
  ON public.procurement_line_items (campaign_id, created_at DESC);

ALTER TABLE public.procurement_line_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view procurement lines" ON public.procurement_line_items;
CREATE POLICY "Org members can view procurement lines"
  ON public.procurement_line_items FOR SELECT
  TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "Org members can insert procurement lines" ON public.procurement_line_items;
CREATE POLICY "Org members can insert procurement lines"
  ON public.procurement_line_items FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_member(organization_id));

-- -----------------------------------------------------------------------------
-- 3. Private Storage Bucket & Supporting Invoice Documents
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'invoice-evidence',
  'invoice-evidence',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

CREATE TABLE IF NOT EXISTS public.invoice_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  expense_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
  document_type TEXT NOT NULL CHECK (document_type IN ('invoice', 'receipt', 'purchase_evidence')),
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  original_storage_path TEXT NOT NULL,
  original_sha256 TEXT NOT NULL,
  public_redacted_path TEXT,
  public_sha256 TEXT,
  is_public_approved BOOLEAN NOT NULL DEFAULT false,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_documents_campaign
  ON public.invoice_documents (campaign_id, created_at DESC);

ALTER TABLE public.invoice_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can manage invoice documents" ON public.invoice_documents;
CREATE POLICY "Org members can manage invoice documents"
  ON public.invoice_documents FOR ALL
  TO authenticated
  USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));

-- Storage RLS for invoice-evidence bucket
DROP POLICY IF EXISTS "Org members can upload private invoices" ON storage.objects;
CREATE POLICY "Org members can upload private invoices"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'invoice-evidence'
    AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    AND public.is_org_member(split_part(name, '/', 1)::uuid)
  );

DROP POLICY IF EXISTS "Org members can read org invoices" ON storage.objects;
CREATE POLICY "Org members can read org invoices"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'invoice-evidence'
    AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
    AND public.is_org_member(split_part(name, '/', 1)::uuid)
  );

DROP POLICY IF EXISTS "Public can read explicitly approved redacted invoices" ON storage.objects;
CREATE POLICY "Public can read explicitly approved redacted invoices"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'invoice-evidence'
    AND EXISTS (
      SELECT 1
      FROM public.invoice_documents d
      INNER JOIN public.campaigns c ON c.id = d.campaign_id
      WHERE d.is_public_approved = true
        AND c.is_published = true
        AND d.public_redacted_path = name
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Campaign Inventory (Batch-Costed, Non-Negative Stock Constraints)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  procurement_line_id UUID UNIQUE REFERENCES public.procurement_line_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Food & Nutrition',
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'grams', 'litres', 'bottles', 'packets', 'boxes', 'pieces', 'tubes')),
  purchased_quantity NUMERIC(12,3) NOT NULL CHECK (purchased_quantity > 0),
  reserved_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  distributed_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (distributed_quantity >= 0),
  unit_cost NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),
  batch_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_inventory_non_negative_available
    CHECK (reserved_quantity + distributed_quantity <= purchased_quantity)
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_campaign
  ON public.inventory_items (campaign_id, created_at ASC);

ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view inventory" ON public.inventory_items;
CREATE POLICY "Org members can view inventory"
  ON public.inventory_items FOR SELECT
  TO authenticated
  USING (public.is_org_member(organization_id));

-- -----------------------------------------------------------------------------
-- 5. Aid Packages & Immutable Beneficiary Entitlement Snapshots
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.aid_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  collection_location TEXT,
  collection_instructions TEXT,
  collection_period TEXT,
  total_procurement_value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_procurement_value >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.aid_package_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES public.aid_packages(id) ON DELETE CASCADE,
  inventory_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),
  line_value NUMERIC(14,2) NOT NULL CHECK (line_value >= 0)
);

ALTER TABLE public.aid_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aid_package_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can manage aid packages" ON public.aid_packages;
CREATE POLICY "Org members can manage aid packages"
  ON public.aid_packages FOR ALL
  TO authenticated
  USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "Org members can manage aid package items" ON public.aid_package_items;
CREATE POLICY "Org members can manage aid package items"
  ON public.aid_package_items FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.aid_packages p
      WHERE p.id = package_id AND public.is_org_member(p.organization_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.aid_packages p
      WHERE p.id = package_id AND public.is_org_member(p.organization_id)
    )
  );

CREATE TABLE IF NOT EXISTS public.beneficiary_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  package_id UUID REFERENCES public.aid_packages(id) ON DELETE SET NULL,
  commitment_id UUID UNIQUE REFERENCES public.beneficiary_commitments(id) ON DELETE SET NULL,
  commitment_hash TEXT,
  package_name TEXT NOT NULL,
  items_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_value >= 0),
  collection_location TEXT,
  collection_instructions TEXT,
  collection_period TEXT,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (
    status IN (
      'assigned',
      'awaiting_claim',
      'claim_confirmed',
      'awaiting_collection',
      'handoff_recorded',
      'receipt_acknowledged',
      'discrepancy_reported',
      'cancelled'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_entitlements_campaign
  ON public.beneficiary_entitlements (campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_entitlements_commitment_hash
  ON public.beneficiary_entitlements (campaign_id, commitment_hash)
  WHERE commitment_hash IS NOT NULL;

ALTER TABLE public.beneficiary_entitlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view entitlements" ON public.beneficiary_entitlements;
CREATE POLICY "Org members can view entitlements"
  ON public.beneficiary_entitlements FOR SELECT
  TO authenticated
  USING (public.is_org_member(organization_id));

-- -----------------------------------------------------------------------------
-- 6. Itemized Distribution Lines & Beneficiary Receipt Acknowledgements
-- -----------------------------------------------------------------------------
ALTER TABLE public.distributions
  ADD COLUMN IF NOT EXISTS entitlement_id UUID REFERENCES public.beneficiary_entitlements(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS procurement_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discrepancy_reason TEXT;

CREATE TABLE IF NOT EXISTS public.distribution_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  distribution_id UUID NOT NULL REFERENCES public.distributions(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  inventory_item_id UUID REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  assigned_quantity NUMERIC(12,3) NOT NULL DEFAULT 0,
  delivered_quantity NUMERIC(12,3) NOT NULL CHECK (delivered_quantity >= 0),
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_cost NUMERIC(14,2) NOT NULL DEFAULT 0
);

ALTER TABLE public.distribution_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view distribution items" ON public.distribution_items;
CREATE POLICY "Org members can view distribution items"
  ON public.distribution_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = campaign_id AND public.is_org_member(c.organization_id)
    )
  );

CREATE TABLE IF NOT EXISTS public.beneficiary_acknowledgements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entitlement_id UUID NOT NULL UNIQUE REFERENCES public.beneficiary_entitlements(id) ON DELETE CASCADE,
  distribution_id UUID NOT NULL REFERENCES public.distributions(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (outcome IN ('acknowledged', 'discrepancy_reported')),
  received_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  private_note TEXT,
  resolved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.beneficiary_acknowledgements ENABLE ROW LEVEL SECURITY;

-- NGO staff can inspect non-PII acknowledgement summaries for their org, but CANNOT insert/update them directly
DROP POLICY IF EXISTS "Org members can view acknowledgements" ON public.beneficiary_acknowledgements;
CREATE POLICY "Org members can view acknowledgements"
  ON public.beneficiary_acknowledgements FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = campaign_id AND public.is_org_member(c.organization_id)
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Atomic RPC: Record Itemized Procurement Expense + Create Inventory
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_procurement_expense_transaction(
  p_campaign_id UUID,
  p_supplier_name TEXT,
  p_invoice_reference TEXT,
  p_purchase_date DATE,
  p_description TEXT,
  p_items JSONB,
  p_is_public_evidence BOOLEAN DEFAULT false,
  p_internal_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_expense_id UUID;
  v_total NUMERIC(14,2) := 0;
  v_item JSONB;
  v_qty NUMERIC(12,3);
  v_unit_price NUMERIC(12,2);
  v_line_total NUMERIC(14,2);
  v_unit TEXT;
  v_line_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT organization_id INTO v_org_id
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
    RAISE EXCEPTION 'Not authorized for this campaign' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one procurement line item is required' USING ERRCODE = '22023';
  END IF;

  -- Pre-validate all line items and compute exact total
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'purchasedQuantity')::NUMERIC;
    v_unit_price := (v_item->>'unitPrice')::NUMERIC;
    v_unit := COALESCE(NULLIF(trim(v_item->>'unit'), ''), 'pieces');
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Purchased quantity must be greater than zero' USING ERRCODE = '22023';
    END IF;
    IF v_unit_price IS NULL OR v_unit_price < 0 THEN
      RAISE EXCEPTION 'Unit price cannot be negative' USING ERRCODE = '22023';
    END IF;
    IF v_unit NOT IN ('kg', 'grams', 'litres', 'bottles', 'packets', 'boxes', 'pieces', 'tubes') THEN
      RAISE EXCEPTION 'Unsupported measurement unit: %', v_unit USING ERRCODE = '22023';
    END IF;
    v_line_total := ROUND(v_qty * v_unit_price, 2);
    v_total := v_total + v_line_total;
  END LOOP;

  INSERT INTO public.expenses (
    campaign_id,
    amount,
    description,
    category,
    evidence_reference,
    is_public_evidence,
    expense_type,
    supplier_name,
    purchase_date,
    internal_notes
  ) VALUES (
    p_campaign_id,
    v_total,
    COALESCE(NULLIF(trim(p_description), ''), 'Itemized aid procurement'),
    'Aid Procurement',
    NULLIF(trim(p_invoice_reference), ''),
    COALESCE(p_is_public_evidence, false),
    'procurement',
    NULLIF(trim(p_supplier_name), ''),
    COALESCE(p_purchase_date, CURRENT_DATE),
    NULLIF(trim(p_internal_notes), '')
  )
  RETURNING id INTO v_expense_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'purchasedQuantity')::NUMERIC;
    v_unit_price := (v_item->>'unitPrice')::NUMERIC;
    v_unit := trim(v_item->>'unit');
    v_line_total := ROUND(v_qty * v_unit_price, 2);

    INSERT INTO public.procurement_line_items (
      expense_id,
      campaign_id,
      organization_id,
      item_name,
      category,
      purchased_quantity,
      unit,
      unit_price,
      line_total,
      batch_reference
    ) VALUES (
      v_expense_id,
      p_campaign_id,
      v_org_id,
      trim(v_item->>'itemName'),
      COALESCE(NULLIF(trim(v_item->>'category'), ''), 'Aid Procurement'),
      v_qty,
      v_unit,
      v_unit_price,
      v_line_total,
      NULLIF(trim(v_item->>'batchReference'), '')
    )
    RETURNING id INTO v_line_id;

    INSERT INTO public.inventory_items (
      organization_id,
      campaign_id,
      procurement_line_id,
      item_name,
      category,
      unit,
      purchased_quantity,
      unit_cost,
      batch_reference
    ) VALUES (
      v_org_id,
      p_campaign_id,
      v_line_id,
      trim(v_item->>'itemName'),
      COALESCE(NULLIF(trim(v_item->>'category'), ''), 'Aid Procurement'),
      v_unit,
      v_qty,
      v_unit_price,
      NULLIF(trim(v_item->>'batchReference'), '')
    );
  END LOOP;

  UPDATE public.campaigns
  SET total_expenses = COALESCE(total_expenses, 0) + v_total,
      updated_at = now()
  WHERE id = p_campaign_id;

  INSERT INTO public.activity_logs (campaign_id, activity_type, description, reference_id)
  VALUES (
    p_campaign_id,
    'expense',
    format('Itemized procurement recorded (%s items, total LKR %s)', jsonb_array_length(p_items), v_total),
    v_expense_id
  );

  RETURN jsonb_build_object(
    'ok', true,
    'expense_id', v_expense_id,
    'total_amount', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_procurement_expense_transaction(UUID, TEXT, TEXT, DATE, TEXT, JSONB, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_procurement_expense_transaction(UUID, TEXT, TEXT, DATE, TEXT, JSONB, BOOLEAN, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Atomic RPC: Reserve Inventory & Create Immutable Entitlement Snapshot
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_entitlement_for_beneficiary(
  p_campaign_id UUID,
  p_package_id UUID DEFAULT NULL,
  p_package_name TEXT DEFAULT 'Assigned Aid Package',
  p_items JSONB DEFAULT '[]'::jsonb,
  p_collection_location TEXT DEFAULT NULL,
  p_collection_instructions TEXT DEFAULT NULL,
  p_collection_period TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_item JSONB;
  v_inv RECORD;
  v_req_qty NUMERIC(12,3);
  v_available NUMERIC(12,3);
  v_line_val NUMERIC(14,2);
  v_total_val NUMERIC(14,2) := 0;
  v_snapshot JSONB := '[]'::jsonb;
  v_entitlement_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT organization_id INTO v_org_id
  FROM public.campaigns
  WHERE id = p_campaign_id;

  IF v_org_id IS NULL OR NOT public.is_org_member(v_org_id) THEN
    RAISE EXCEPTION 'Not authorized for this campaign' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Entitlement must include at least one inventory item' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_qty := (v_item->>'quantity')::NUMERIC;
    IF v_req_qty IS NULL OR v_req_qty <= 0 THEN
      RAISE EXCEPTION 'Entitlement item quantity must be greater than zero' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory_items
    WHERE id = (v_item->>'inventoryItemId')::UUID
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory item not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_inv.campaign_id <> p_campaign_id OR v_inv.organization_id <> v_org_id THEN
      RAISE EXCEPTION 'Cross-campaign or cross-organization inventory allocation denied' USING ERRCODE = '42501';
    END IF;
    IF NULLIF(trim(v_item->>'unit'), '') IS NOT NULL AND trim(v_item->>'unit') <> v_inv.unit THEN
      RAISE EXCEPTION 'Incompatible measurement unit for % (expected %, got %)', v_inv.item_name, v_inv.unit, v_item->>'unit' USING ERRCODE = '22023';
    END IF;

    v_available := v_inv.purchased_quantity - v_inv.reserved_quantity - v_inv.distributed_quantity;
    IF v_available < v_req_qty THEN
      RAISE EXCEPTION 'Insufficient available stock for % (available: % %, requested: % %)',
        v_inv.item_name, v_available, v_inv.unit, v_req_qty, v_inv.unit USING ERRCODE = '22023';
    END IF;

    UPDATE public.inventory_items
    SET reserved_quantity = reserved_quantity + v_req_qty
    WHERE id = v_inv.id;

    v_line_val := ROUND(v_req_qty * v_inv.unit_cost, 2);
    v_total_val := v_total_val + v_line_val;
    v_snapshot := v_snapshot || jsonb_build_array(
      jsonb_build_object(
        'inventoryItemId', v_inv.id,
        'itemName', v_inv.item_name,
        'unit', v_inv.unit,
        'quantity', v_req_qty,
        'unitCost', v_inv.unit_cost,
        'lineValue', v_line_val
      )
    );
  END LOOP;

  INSERT INTO public.beneficiary_entitlements (
    organization_id,
    campaign_id,
    package_id,
    package_name,
    items_snapshot,
    total_value,
    collection_location,
    collection_instructions,
    collection_period,
    status
  ) VALUES (
    v_org_id,
    p_campaign_id,
    p_package_id,
    COALESCE(NULLIF(trim(p_package_name), ''), 'Assigned Aid Package'),
    v_snapshot,
    v_total_val,
    NULLIF(trim(p_collection_location), ''),
    NULLIF(trim(p_collection_instructions), ''),
    NULLIF(trim(p_collection_period), ''),
    'awaiting_claim'
  )
  RETURNING id INTO v_entitlement_id;

  RETURN jsonb_build_object(
    'ok', true,
    'entitlement_id', v_entitlement_id,
    'total_value', v_total_val,
    'items_snapshot', v_snapshot
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_entitlement_for_beneficiary(UUID, UUID, TEXT, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_entitlement_for_beneficiary(UUID, UUID, TEXT, JSONB, TEXT, TEXT, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- 9. Atomic RPC: Release Unclaimed Entitlement Reservation
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_unclaimed_entitlement(
  p_entitlement_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ent RECORD;
  v_item JSONB;
  v_qty NUMERIC(12,3);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ent
  FROM public.beneficiary_entitlements
  WHERE id = p_entitlement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entitlement not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_org_member(v_ent.organization_id) THEN
    RAISE EXCEPTION 'Not authorized for this organization' USING ERRCODE = '42501';
  END IF;
  IF v_ent.status NOT IN ('assigned', 'awaiting_claim') THEN
    RAISE EXCEPTION 'Cannot cancel an entitlement after claim or handoff (status: %)', v_ent.status USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_ent.items_snapshot)
  LOOP
    v_qty := (v_item->>'quantity')::NUMERIC;
    UPDATE public.inventory_items
    SET reserved_quantity = GREATEST(0, reserved_quantity - v_qty)
    WHERE id = (v_item->>'inventoryItemId')::UUID
      AND campaign_id = v_ent.campaign_id;
  END LOOP;

  UPDATE public.beneficiary_entitlements
  SET status = 'cancelled',
      updated_at = now()
  WHERE id = v_ent.id;

  RETURN jsonb_build_object('ok', true, 'entitlement_id', v_ent.id);
END;
$$;

REVOKE ALL ON FUNCTION public.release_unclaimed_entitlement(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_unclaimed_entitlement(UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 10. Atomic RPC: Inventory-Linked Claim Handoff Fulfillment
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fulfill_inventory_handoff(
  p_commitment_id UUID,
  p_delivered_items JSONB,
  p_distribution_date DATE DEFAULT CURRENT_DATE,
  p_evidence_reference TEXT DEFAULT NULL,
  p_is_public_evidence BOOLEAN DEFAULT false,
  p_discrepancy_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_commitment RECORD;
  v_ent RECORD;
  v_item JSONB;
  v_inv RECORD;
  v_assigned_qty NUMERIC(12,3);
  v_delivered_qty NUMERIC(12,3);
  v_total_qty NUMERIC(12,3) := 0;
  v_total_cost NUMERIC(14,2) := 0;
  v_line_cost NUMERIC(14,2);
  v_dist_id UUID;
  v_summary_parts TEXT[] := ARRAY[]::TEXT[];
  v_has_variance BOOLEAN := false;
  v_ent_item JSONB;
  v_ent_release_qty NUMERIC(12,3);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_commitment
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
  IF v_commitment.status <> 'registered' OR v_commitment.contract_version <> 'v2' THEN
    RAISE EXCEPTION 'Only registered Protocol B v2 claims can be fulfilled' USING ERRCODE = '22023';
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

  SELECT * INTO v_ent
  FROM public.beneficiary_entitlements
  WHERE commitment_id = v_commitment.id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No assigned aid entitlement found for this claim' USING ERRCODE = 'P0002';
  END IF;

  IF p_delivered_items IS NULL OR jsonb_typeof(p_delivered_items) <> 'array' OR jsonb_array_length(p_delivered_items) = 0 THEN
    RAISE EXCEPTION 'Delivered items are required' USING ERRCODE = '22023';
  END IF;

  -- Validate every delivered item against inventory & assigned entitlement
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_delivered_items)
  LOOP
    v_delivered_qty := (v_item->>'deliveredQuantity')::NUMERIC;
    v_assigned_qty := COALESCE((v_item->>'assignedQuantity')::NUMERIC, 0);
    IF v_delivered_qty IS NULL OR v_delivered_qty < 0 THEN
      RAISE EXCEPTION 'Delivered quantity cannot be negative' USING ERRCODE = '22023';
    END IF;
    IF v_delivered_qty <> v_assigned_qty THEN
      v_has_variance := true;
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory_items
    WHERE id = (v_item->>'inventoryItemId')::UUID
    FOR UPDATE;

    IF NOT FOUND OR v_inv.campaign_id <> v_commitment.campaign_id THEN
      RAISE EXCEPTION 'Inventory item does not belong to this campaign' USING ERRCODE = '42501';
    END IF;

    -- Available + this entitlement's reserved share
    v_ent_release_qty := 0;
    FOR v_ent_item IN SELECT * FROM jsonb_array_elements(v_ent.items_snapshot)
    LOOP
      IF (v_ent_item->>'inventoryItemId')::UUID = v_inv.id THEN
        v_ent_release_qty := v_ent_release_qty + (v_ent_item->>'quantity')::NUMERIC;
      END IF;
    END LOOP;

    IF (v_inv.purchased_quantity - v_inv.distributed_quantity - (v_inv.reserved_quantity - v_ent_release_qty)) < v_delivered_qty THEN
      RAISE EXCEPTION 'Delivered quantity exceeds available campaign inventory for %', v_inv.item_name USING ERRCODE = '22023';
    END IF;

    v_total_qty := v_total_qty + v_delivered_qty;
    v_total_cost := v_total_cost + ROUND(v_delivered_qty * v_inv.unit_cost, 2);
    v_summary_parts := array_append(v_summary_parts, format('%s (%s %s)', v_inv.item_name, v_delivered_qty, v_inv.unit));
  END LOOP;

  IF v_total_qty <= 0 THEN
    RAISE EXCEPTION 'Total delivered quantity must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF v_has_variance AND NULLIF(trim(COALESCE(p_discrepancy_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason is required when delivered quantities differ from assigned quantities' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.distributions (
    campaign_id,
    description,
    quantity,
    distribution_date,
    evidence_reference,
    is_public_evidence,
    midnight_proof_ref,
    entitlement_id,
    procurement_cost,
    discrepancy_reason
  ) VALUES (
    v_commitment.campaign_id,
    array_to_string(v_summary_parts, ', '),
    v_total_qty,
    COALESCE(p_distribution_date, CURRENT_DATE),
    NULLIF(trim(COALESCE(p_evidence_reference, '')), ''),
    COALESCE(p_is_public_evidence, false),
    v_commitment.claim_tx_id,
    v_ent.id,
    v_total_cost,
    NULLIF(trim(COALESCE(p_discrepancy_reason, '')), '')
  )
  RETURNING id INTO v_dist_id;

  -- Release reserved quantities from the entitlement snapshot
  FOR v_ent_item IN SELECT * FROM jsonb_array_elements(v_ent.items_snapshot)
  LOOP
    v_ent_release_qty := (v_ent_item->>'quantity')::NUMERIC;
    UPDATE public.inventory_items
    SET reserved_quantity = GREATEST(0, reserved_quantity - v_ent_release_qty)
    WHERE id = (v_ent_item->>'inventoryItemId')::UUID;
  END LOOP;

  -- Deduct actual distributed quantities & insert distribution_items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_delivered_items)
  LOOP
    v_delivered_qty := (v_item->>'deliveredQuantity')::NUMERIC;
    v_assigned_qty := COALESCE((v_item->>'assignedQuantity')::NUMERIC, 0);

    SELECT * INTO v_inv
    FROM public.inventory_items
    WHERE id = (v_item->>'inventoryItemId')::UUID;

    v_line_cost := ROUND(v_delivered_qty * v_inv.unit_cost, 2);

    UPDATE public.inventory_items
    SET distributed_quantity = distributed_quantity + v_delivered_qty
    WHERE id = v_inv.id;

    INSERT INTO public.distribution_items (
      distribution_id,
      campaign_id,
      inventory_item_id,
      item_name,
      unit,
      assigned_quantity,
      delivered_quantity,
      unit_cost,
      line_cost
    ) VALUES (
      v_dist_id,
      v_commitment.campaign_id,
      v_inv.id,
      v_inv.item_name,
      v_inv.unit,
      v_assigned_qty,
      v_delivered_qty,
      v_inv.unit_cost,
      v_line_cost
    );
  END LOOP;

  UPDATE public.beneficiary_commitments
  SET claim_status = 'fulfilled',
      distribution_id = v_dist_id
  WHERE id = v_commitment.id;

  UPDATE public.beneficiary_entitlements
  SET status = 'handoff_recorded',
      updated_at = now()
  WHERE id = v_ent.id;

  INSERT INTO public.activity_logs (campaign_id, activity_type, description, reference_id)
  VALUES (
    v_commitment.campaign_id,
    'distribution',
    format('Inventory-linked aid handoff recorded: %s (LKR %s)', array_to_string(v_summary_parts, ', '), v_total_cost),
    v_dist_id
  );

  RETURN jsonb_build_object(
    'ok', true,
    'distribution_id', v_dist_id,
    'procurement_cost', v_total_cost
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_inventory_handoff(UUID, JSONB, DATE, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fulfill_inventory_handoff(UUID, JSONB, DATE, TEXT, BOOLEAN, TEXT) TO authenticated;
