-- Additive extension to get_public_campaign_detail for itemized procurement,
-- approved redacted public invoices, inventory valuations, and aggregate acknowledgement metrics.
-- Preserves all existing fields and excludes all private/PII data.

CREATE OR REPLACE FUNCTION public.get_public_campaign_detail(p_campaign_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_campaign JSONB;
  v_anchors JSONB;
  v_donations JSONB;
  v_evidence JSONB;
  v_distributions JSONB;
  v_procurement JSONB;
  v_invoices JSONB;
  v_summary JSONB;
BEGIN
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
    'reported_units_distributed', COALESCE((SELECT SUM(d.quantity) FROM public.distributions d WHERE d.campaign_id = c.id), 0),
    'donation_count', COALESCE((SELECT COUNT(*) FROM public.donations dn WHERE dn.campaign_id = c.id), 0),
    'verified_claim_count', COALESCE((SELECT COUNT(*) FROM public.beneficiary_commitments bc WHERE bc.campaign_id = c.id AND bc.claim_status IN ('claimed', 'fulfilled')), 0),
    'fulfilled_claim_count', COALESCE((SELECT COUNT(*) FROM public.beneficiary_commitments bc WHERE bc.campaign_id = c.id AND bc.claim_status = 'fulfilled'), 0),
    'status', c.status,
    'start_date', c.start_date,
    'end_date', c.end_date,
    'image_url', c.image_url,
    'midnight_policy_id', c.midnight_policy_id,
    'cardano_reference_id', c.cardano_reference_id,
    'created_at', c.created_at
  )
  INTO v_campaign
  FROM public.campaigns c
  INNER JOIN public.organizations o ON o.id = c.organization_id
  WHERE c.id = p_campaign_id AND c.is_published = true;

  IF v_campaign IS NULL THEN
    RETURN NULL;
  END IF;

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
  WHERE ra.campaign_id = p_campaign_id
    AND ra.confirmation_status IN ('submitted', 'confirmed');

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', dn.id,
      'amount', ROUND(dn.amount, 2),
      'currency', dn.currency,
      'donation_type', dn.donation_type,
      'donation_reference', dn.donation_reference,
      'created_at', dn.created_at
    ) ORDER BY dn.created_at DESC
  ), '[]'::jsonb)
  INTO v_donations
  FROM (
    SELECT * FROM public.donations WHERE campaign_id = p_campaign_id ORDER BY created_at DESC LIMIT 20
  ) dn;

  SELECT COALESCE(jsonb_agg(ev ORDER BY ev->>'submitted_at' DESC), '[]'::jsonb)
  INTO v_evidence
  FROM (
    SELECT jsonb_build_object(
      'id', ce.id,
      'evidence_type', ce.evidence_type,
      'title', ce.title,
      'summary', ce.summary,
      'document_url', ce.document_url,
      'evidence_hash', ce.evidence_hash,
      'cardano_tx_ref', ce.cardano_tx_ref,
      'approval_status', 'Approved Public Evidence',
      'submitted_at', ce.submitted_at
    ) AS ev
    FROM public.campaign_evidence ce
    WHERE ce.campaign_id = p_campaign_id AND ce.is_public_approved = true
    UNION ALL
    SELECT jsonb_build_object(
      'id', ex.id,
      'evidence_type', 'receipt',
      'title', ex.category,
      'summary', ex.description,
      'amount', ROUND(ex.amount, 2),
      'evidence_reference', ex.evidence_reference,
      'approval_status', 'Approved Expense Receipt',
      'submitted_at', ex.created_at
    ) AS ev
    FROM public.expenses ex
    WHERE ex.campaign_id = p_campaign_id AND ex.is_public_evidence = true
    UNION ALL
    SELECT jsonb_build_object(
      'id', ds.id,
      'evidence_type', 'report',
      'title', format('Aid Dispatch (%s units)', ds.quantity),
      'summary', ds.description,
      'quantity', ds.quantity,
      'evidence_reference', ds.evidence_reference,
      'cardano_tx_ref', ds.midnight_proof_ref,
      'approval_status', 'Approved Distribution Log',
      'submitted_at', ds.created_at
    ) AS ev
    FROM public.distributions ds
    WHERE ds.campaign_id = p_campaign_id AND ds.is_public_evidence = true
  ) combined;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ds.id,
      'description', ds.description,
      'quantity', ds.quantity,
      'distribution_date', ds.distribution_date,
      'evidence_reference', ds.evidence_reference,
      'midnight_proof_ref', ds.midnight_proof_ref
    ) ORDER BY ds.distribution_date DESC, ds.created_at DESC
  ), '[]'::jsonb)
  INTO v_distributions
  FROM public.distributions ds
  WHERE ds.campaign_id = p_campaign_id AND ds.is_public_evidence = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ii.id,
      'item_name', ii.item_name,
      'category', ii.category,
      'unit', ii.unit,
      'purchased_quantity', ii.purchased_quantity,
      'unit_price', ii.unit_cost,
      'total_cost', ROUND(ii.purchased_quantity * ii.unit_cost, 2),
      'distributed_quantity', ii.distributed_quantity,
      'remaining_quantity', GREATEST(0, ii.purchased_quantity - ii.distributed_quantity),
      'remaining_value', ROUND(GREATEST(0, ii.purchased_quantity - ii.distributed_quantity) * ii.unit_cost, 2)
    ) ORDER BY ii.created_at ASC
  ), '[]'::jsonb)
  INTO v_procurement
  FROM public.inventory_items ii
  WHERE ii.campaign_id = p_campaign_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', d.id,
      'document_type', d.document_type,
      'filename', d.original_filename,
      'public_redacted_path', d.public_redacted_path,
      'public_sha256', d.public_sha256,
      'approved_at', d.approved_at
    ) ORDER BY d.approved_at DESC
  ), '[]'::jsonb)
  INTO v_invoices
  FROM public.invoice_documents d
  WHERE d.campaign_id = p_campaign_id AND d.is_public_approved = true;

  SELECT jsonb_build_object(
    'procurement_expenditure', COALESCE((SELECT SUM(amount) FROM public.expenses WHERE campaign_id = p_campaign_id AND expense_type = 'procurement'), 0),
    'non_procurement_expenditure', COALESCE((SELECT SUM(amount) FROM public.expenses WHERE campaign_id = p_campaign_id AND expense_type <> 'procurement'), 0),
    'distributed_aid_value', COALESCE((SELECT SUM(ROUND(distributed_quantity * unit_cost, 2)) FROM public.inventory_items WHERE campaign_id = p_campaign_id), 0),
    'remaining_inventory_value', COALESCE((SELECT SUM(ROUND(GREATEST(0, purchased_quantity - distributed_quantity) * unit_cost, 2)) FROM public.inventory_items WHERE campaign_id = p_campaign_id), 0),
    'registered_credentials', COALESCE((SELECT COUNT(*) FROM public.beneficiary_commitments WHERE campaign_id = p_campaign_id AND status = 'registered'), 0),
    'confirmed_claims', COALESCE((SELECT COUNT(*) FROM public.beneficiary_commitments WHERE campaign_id = p_campaign_id AND claim_status IN ('claimed', 'fulfilled')), 0),
    'recorded_handoffs', COALESCE((SELECT COUNT(*) FROM public.beneficiary_commitments WHERE campaign_id = p_campaign_id AND claim_status = 'fulfilled'), 0),
    'acknowledged_handoffs', COALESCE((SELECT COUNT(*) FROM public.beneficiary_acknowledgements WHERE campaign_id = p_campaign_id AND outcome = 'acknowledged'), 0),
    'reported_discrepancies', COALESCE((SELECT COUNT(*) FROM public.beneficiary_acknowledgements WHERE campaign_id = p_campaign_id AND outcome = 'discrepancy_reported'), 0)
  )
  INTO v_summary;

  RETURN jsonb_build_object(
    'campaign', v_campaign,
    'report_anchors', v_anchors,
    'recent_donations', v_donations,
    'approved_evidence', v_evidence,
    'public_distributions', v_distributions,
    'procurement_items', v_procurement,
    'approved_invoices', v_invoices,
    'accountability_summary', v_summary
  );
END;
$$;
