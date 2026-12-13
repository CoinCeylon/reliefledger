import { supabase, isSupabaseConfigured } from '../lib/supabase';

export const ALLOWED_UNITS = [
  'kg',
  'grams',
  'litres',
  'bottles',
  'packets',
  'boxes',
  'pieces',
  'tubes',
] as const;

export type MeasurementUnit = (typeof ALLOWED_UNITS)[number];

export type ExpenseType =
  | 'procurement'
  | 'transportation'
  | 'logistics'
  | 'medical_services'
  | 'operational'
  | 'non_procurement';

export interface ProcurementLineInput {
  itemName: string;
  category: string;
  purchasedQuantity: number;
  unit: MeasurementUnit;
  unitPrice: number;
  batchReference?: string;
}

export interface InventoryItemRecord {
  id: string;
  organizationId: string;
  campaignId: string;
  procurementLineId: string | null;
  itemName: string;
  category: string;
  unit: MeasurementUnit;
  purchasedQuantity: number;
  reservedQuantity: number;
  distributedQuantity: number;
  availableQuantity: number;
  unitCost: number;
  remainingValue: number;
  distributedValue: number;
  batchReference: string | null;
  createdAt: string;
}

export interface InvoiceDocumentRecord {
  id: string;
  organizationId: string;
  campaignId: string;
  expenseId: string | null;
  documentType: 'invoice' | 'receipt' | 'purchase_evidence';
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  originalStoragePath: string;
  originalSha256: string;
  publicRedactedPath: string | null;
  publicSha256: string | null;
  isPublicApproved: boolean;
  approvedAt: string | null;
  createdAt: string;
}

export interface AidPackageItemSpec {
  inventoryItemId: string;
  itemName: string;
  unit: MeasurementUnit;
  quantity: number;
  unitCost: number;
  lineValue: number;
}

export interface AidPackageRecord {
  id: string;
  organizationId: string;
  campaignId: string;
  name: string;
  collectionLocation: string | null;
  collectionInstructions: string | null;
  collectionPeriod: string | null;
  totalProcurementValue: number;
  items: AidPackageItemSpec[];
  createdAt: string;
}

export type EntitlementStatus =
  | 'assigned'
  | 'awaiting_claim'
  | 'claim_confirmed'
  | 'awaiting_collection'
  | 'handoff_recorded'
  | 'receipt_acknowledged'
  | 'discrepancy_reported'
  | 'cancelled';

export interface BeneficiaryEntitlementRecord {
  id: string;
  organizationId: string;
  campaignId: string;
  packageId: string | null;
  commitmentId: string | null;
  commitmentHash: string | null;
  packageName: string;
  itemsSnapshot: AidPackageItemSpec[];
  totalValue: number;
  collectionLocation: string | null;
  collectionInstructions: string | null;
  collectionPeriod: string | null;
  status: EntitlementStatus;
  createdAt: string;
}

export interface BeneficiaryAcknowledgementRecord {
  id: string;
  entitlementId: string;
  distributionId: string;
  campaignId: string;
  outcome: 'acknowledged' | 'discrepancy_reported';
  receivedItems: Array<{
    itemName: string;
    unit: string;
    assignedQuantity: number;
    deliveredQuantity: number;
    receivedQuantity: number;
  }>;
  privateNote: string | null;
  resolved: boolean;
  createdAt: string;
}

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function computeProcurementLineTotal(qty: number, unitPrice: number): number {
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
    return 0;
  }
  return roundMoney(qty * unitPrice);
}

export function computeProcurementTotal(items: readonly Pick<ProcurementLineInput, 'purchasedQuantity' | 'unitPrice'>[]): number {
  const sum = items.reduce(
    (acc, item) => acc + computeProcurementLineTotal(item.purchasedQuantity, item.unitPrice),
    0,
  );
  return roundMoney(sum);
}

const ALLOWED_INVOICE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const MAX_INVOICE_BYTES = 10 * 1024 * 1024;

export function validateInvoiceFile(file: { name: string; type: string; size: number }): string | null {
  if (!ALLOWED_INVOICE_MIMES.has(file.type)) {
    return 'Unsupported file type. Upload a PDF, PNG, JPEG, or WebP invoice.';
  }
  if (file.size <= 0 || file.size > MAX_INVOICE_BYTES) {
    return 'Invoice file must be between 1 byte and 10 MB.';
  }
  return null;
}

export function sanitizeStorageFilename(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
  return base.slice(0, 80) || 'document';
}

export async function sha256HexFromBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function recordProcurementExpense(input: {
  campaignId: string;
  supplierName: string;
  invoiceReference: string;
  purchaseDate: string;
  description: string;
  items: ProcurementLineInput[];
  isPublicEvidence?: boolean;
  internalNotes?: string;
}): Promise<{ ok: boolean; expenseId?: string; totalAmount?: number; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const { data, error } = await supabase.rpc('record_procurement_expense_transaction', {
    p_campaign_id: input.campaignId,
    p_supplier_name: input.supplierName.trim(),
    p_invoice_reference: input.invoiceReference.trim(),
    p_purchase_date: input.purchaseDate,
    p_description: input.description.trim(),
    p_items: input.items,
    p_is_public_evidence: Boolean(input.isPublicEvidence),
    p_internal_notes: input.internalNotes?.trim() || null,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const res = (data ?? {}) as { ok?: boolean; expense_id?: string; total_amount?: number };
  return {
    ok: Boolean(res.ok),
    expenseId: res.expense_id,
    totalAmount: Number(res.total_amount ?? 0),
    error: null,
  };
}

export async function uploadPrivateInvoiceDocument(input: {
  organizationId: string;
  campaignId: string;
  expenseId?: string | null;
  documentType: 'invoice' | 'receipt' | 'purchase_evidence';
  file: File;
}): Promise<{ data: InvoiceDocumentRecord | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'Supabase is not configured.' };
  }
  const validationError = validateInvoiceFile(input.file);
  if (validationError) {
    return { data: null, error: validationError };
  }

  const buffer = await input.file.arrayBuffer();
  const sha256 = await sha256HexFromBytes(new Uint8Array(buffer));
  const safeName = sanitizeStorageFilename(input.file.name);
  const path = `${input.organizationId}/${input.campaignId}/private/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadErr } = await supabase.storage
    .from('invoice-evidence')
    .upload(path, input.file, { contentType: input.file.type, upsert: false });

  if (uploadErr) {
    return { data: null, error: uploadErr.message };
  }

  const { data, error } = await supabase
    .from('invoice_documents')
    .insert({
      organization_id: input.organizationId,
      campaign_id: input.campaignId,
      expense_id: input.expenseId || null,
      document_type: input.documentType,
      original_filename: input.file.name,
      mime_type: input.file.type,
      file_size_bytes: input.file.size,
      original_storage_path: path,
      original_sha256: sha256,
      is_public_approved: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    return { data: null, error: error?.message || 'Failed to record invoice metadata.' };
  }
  return { data: mapInvoiceRow(data), error: null };
}

export async function approveRedactedPublicInvoice(input: {
  documentId: string;
  organizationId: string;
  campaignId: string;
  redactedFile: File;
}): Promise<{ data: InvoiceDocumentRecord | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: 'Supabase is not configured.' };
  }
  const validationError = validateInvoiceFile(input.redactedFile);
  if (validationError) {
    return { data: null, error: validationError };
  }

  const buffer = await input.redactedFile.arrayBuffer();
  const sha256 = await sha256HexFromBytes(new Uint8Array(buffer));
  const safeName = sanitizeStorageFilename(input.redactedFile.name);
  const path = `${input.organizationId}/${input.campaignId}/public/${crypto.randomUUID()}-redacted-${safeName}`;

  const { error: uploadErr } = await supabase.storage
    .from('invoice-evidence')
    .upload(path, input.redactedFile, { contentType: input.redactedFile.type, upsert: false });

  if (uploadErr) {
    return { data: null, error: uploadErr.message };
  }

  const { data, error } = await supabase
    .from('invoice_documents')
    .update({
      public_redacted_path: path,
      public_sha256: sha256,
      is_public_approved: true,
      approved_at: new Date().toISOString(),
    })
    .eq('id', input.documentId)
    .select('*')
    .single();

  if (error || !data) {
    return { data: null, error: error?.message || 'Failed to approve redacted public copy.' };
  }
  return { data: mapInvoiceRow(data), error: null };
}

export async function getInvoiceSignedUrl(storagePath: string): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase || !storagePath) return null;
  const { data, error } = await supabase.storage
    .from('invoice-evidence')
    .createSignedUrl(storagePath, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function fetchInvoiceDocuments(
  campaignId?: string,
): Promise<{ data: InvoiceDocumentRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: [], error: null };
  let query = supabase
    .from('invoice_documents')
    .select('*')
    .order('created_at', { ascending: false });
  if (campaignId && campaignId !== 'all') {
    query = query.eq('campaign_id', campaignId);
  }
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return { data: ((data ?? []) as any[]).map(mapInvoiceRow), error: null };
}

function mapInvoiceRow(r: any): InvoiceDocumentRecord {
  return {
    id: r.id,
    organizationId: r.organization_id,
    campaignId: r.campaign_id,
    expenseId: r.expense_id ?? null,
    documentType: r.document_type,
    originalFilename: r.original_filename,
    mimeType: r.mime_type,
    fileSizeBytes: Number(r.file_size_bytes),
    originalStoragePath: r.original_storage_path,
    originalSha256: r.original_sha256,
    publicRedactedPath: r.public_redacted_path ?? null,
    publicSha256: r.public_sha256 ?? null,
    isPublicApproved: Boolean(r.is_public_approved),
    approvedAt: r.approved_at ?? null,
    createdAt: r.created_at,
  };
}

export async function fetchCampaignInventory(
  campaignId?: string,
): Promise<{ data: InventoryItemRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: [], error: null };
  let query = supabase
    .from('inventory_items')
    .select('*')
    .order('created_at', { ascending: true });
  if (campaignId && campaignId !== 'all') {
    query = query.eq('campaign_id', campaignId);
  }
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return {
    data: ((data ?? []) as any[]).map((r) => {
      const purchased = Number(r.purchased_quantity) || 0;
      const reserved = Number(r.reserved_quantity) || 0;
      const distributed = Number(r.distributed_quantity) || 0;
      const available = Math.max(0, roundMoney(purchased - reserved - distributed));
      const unitCost = Number(r.unit_cost) || 0;
      return {
        id: r.id,
        organizationId: r.organization_id,
        campaignId: r.campaign_id,
        procurementLineId: r.procurement_line_id ?? null,
        itemName: r.item_name,
        category: r.category,
        unit: r.unit,
        purchasedQuantity: purchased,
        reservedQuantity: reserved,
        distributedQuantity: distributed,
        availableQuantity: available,
        unitCost,
        remainingValue: roundMoney((purchased - distributed) * unitCost),
        distributedValue: roundMoney(distributed * unitCost),
        batchReference: r.batch_reference ?? null,
        createdAt: r.created_at,
      };
    }),
    error: null,
  };
}

export async function createAidPackage(input: {
  organizationId: string;
  campaignId: string;
  name: string;
  collectionLocation?: string;
  collectionInstructions?: string;
  collectionPeriod?: string;
  items: AidPackageItemSpec[];
}): Promise<{ data: AidPackageRecord | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: null, error: 'Supabase not configured.' };
  if (input.items.length === 0) return { data: null, error: 'Select at least one inventory item.' };
  const totalValue = roundMoney(input.items.reduce((s, i) => s + i.lineValue, 0));

  const { data: pkg, error } = await supabase
    .from('aid_packages')
    .insert({
      organization_id: input.organizationId,
      campaign_id: input.campaignId,
      name: input.name.trim(),
      collection_location: input.collectionLocation?.trim() || null,
      collection_instructions: input.collectionInstructions?.trim() || null,
      collection_period: input.collectionPeriod?.trim() || null,
      total_procurement_value: totalValue,
    })
    .select('*')
    .single();

  if (error || !pkg) {
    return { data: null, error: error?.message || 'Could not create aid package.' };
  }

  const { error: itemsErr } = await supabase.from('aid_package_items').insert(
    input.items.map((item) => ({
      package_id: pkg.id,
      inventory_item_id: item.inventoryItemId,
      item_name: item.itemName,
      unit: item.unit,
      quantity: item.quantity,
      unit_cost: item.unitCost,
      line_value: item.lineValue,
    })),
  );
  if (itemsErr) {
    return { data: null, error: itemsErr.message };
  }

  return {
    data: {
      id: pkg.id,
      organizationId: pkg.organization_id,
      campaignId: pkg.campaign_id,
      name: pkg.name,
      collectionLocation: pkg.collection_location,
      collectionInstructions: pkg.collection_instructions,
      collectionPeriod: pkg.collection_period,
      totalProcurementValue: Number(pkg.total_procurement_value) || 0,
      items: input.items,
      createdAt: pkg.created_at,
    },
    error: null,
  };
}

export async function fetchAidPackages(
  campaignId?: string,
): Promise<{ data: AidPackageRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: [], error: null };
  let query = supabase
    .from('aid_packages')
    .select('*, aid_package_items(*)')
    .order('created_at', { ascending: false });
  if (campaignId && campaignId !== 'all') {
    query = query.eq('campaign_id', campaignId);
  }
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return {
    data: ((data ?? []) as any[]).map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      campaignId: r.campaign_id,
      name: r.name,
      collectionLocation: r.collection_location ?? null,
      collectionInstructions: r.collection_instructions ?? null,
      collectionPeriod: r.collection_period ?? null,
      totalProcurementValue: Number(r.total_procurement_value) || 0,
      items: ((r.aid_package_items ?? []) as any[]).map((it) => ({
        inventoryItemId: it.inventory_item_id,
        itemName: it.item_name,
        unit: it.unit,
        quantity: Number(it.quantity),
        unitCost: Number(it.unit_cost),
        lineValue: Number(it.line_value),
      })),
      createdAt: r.created_at,
    })),
    error: null,
  };
}

export async function reserveEntitlement(input: {
  campaignId: string;
  packageId?: string | null;
  packageName: string;
  items: Array<{ inventoryItemId: string; unit: string; quantity: number }>;
  collectionLocation?: string;
  collectionInstructions?: string;
  collectionPeriod?: string;
}): Promise<{ ok: boolean; entitlementId?: string; totalValue?: number; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, error: 'Supabase not configured.' };
  const { data, error } = await supabase.rpc('reserve_entitlement_for_beneficiary', {
    p_campaign_id: input.campaignId,
    p_package_id: input.packageId || null,
    p_package_name: input.packageName,
    p_items: input.items,
    p_collection_location: input.collectionLocation || null,
    p_collection_instructions: input.collectionInstructions || null,
    p_collection_period: input.collectionPeriod || null,
  });
  if (error) return { ok: false, error: error.message };
  const res = (data ?? {}) as { ok?: boolean; entitlement_id?: string; total_value?: number };
  return {
    ok: Boolean(res.ok),
    entitlementId: res.entitlement_id,
    totalValue: Number(res.total_value ?? 0),
    error: null,
  };
}

export async function releaseUnclaimedEntitlement(
  entitlementId: string,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, error: 'Supabase not configured.' };
  const { data, error } = await supabase.rpc('release_unclaimed_entitlement', {
    p_entitlement_id: entitlementId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: Boolean((data as { ok?: boolean } | null)?.ok), error: null };
}

export async function fetchBeneficiaryEntitlements(
  campaignId?: string,
): Promise<{ data: BeneficiaryEntitlementRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: [], error: null };
  let query = supabase
    .from('beneficiary_entitlements')
    .select('*')
    .order('created_at', { ascending: false });
  if (campaignId && campaignId !== 'all') {
    query = query.eq('campaign_id', campaignId);
  }
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return {
    data: ((data ?? []) as any[]).map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      campaignId: r.campaign_id,
      packageId: r.package_id ?? null,
      commitmentId: r.commitment_id ?? null,
      commitmentHash: r.commitment_hash ?? null,
      packageName: r.package_name,
      itemsSnapshot: Array.isArray(r.items_snapshot) ? r.items_snapshot : [],
      totalValue: Number(r.total_value) || 0,
      collectionLocation: r.collection_location ?? null,
      collectionInstructions: r.collection_instructions ?? null,
      collectionPeriod: r.collection_period ?? null,
      status: r.status,
      createdAt: r.created_at,
    })),
    error: null,
  };
}

export async function fetchCampaignAcknowledgements(
  campaignId?: string,
): Promise<{ data: BeneficiaryAcknowledgementRecord[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { data: [], error: null };
  let query = supabase
    .from('beneficiary_acknowledgements')
    .select('*')
    .order('created_at', { ascending: false });
  if (campaignId && campaignId !== 'all') {
    query = query.eq('campaign_id', campaignId);
  }
  const { data, error } = await query;
  if (error) return { data: [], error: error.message };
  return {
    data: ((data ?? []) as any[]).map((r) => ({
      id: r.id,
      entitlementId: r.entitlement_id,
      distributionId: r.distribution_id,
      campaignId: r.campaign_id,
      outcome: r.outcome,
      receivedItems: Array.isArray(r.received_items) ? r.received_items : [],
      privateNote: r.private_note ?? null,
      resolved: Boolean(r.resolved),
      createdAt: r.created_at,
    })),
    error: null,
  };
}

export async function fulfillInventoryHandoff(input: {
  commitmentId: string;
  deliveredItems: Array<{
    inventoryItemId: string;
    assignedQuantity: number;
    deliveredQuantity: number;
  }>;
  distributionDate: string;
  evidenceReference?: string;
  isPublicEvidence?: boolean;
  discrepancyReason?: string;
}): Promise<{ ok: boolean; distributionId?: string; procurementCost?: number; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, error: 'Supabase not configured.' };
  const { data, error } = await supabase.rpc('fulfill_inventory_handoff', {
    p_commitment_id: input.commitmentId,
    p_delivered_items: input.deliveredItems,
    p_distribution_date: input.distributionDate,
    p_evidence_reference: input.evidenceReference?.trim() || null,
    p_is_public_evidence: Boolean(input.isPublicEvidence),
    p_discrepancy_reason: input.discrepancyReason?.trim() || null,
  });
  if (error) return { ok: false, error: error.message };
  const res = (data ?? {}) as {
    ok?: boolean;
    distribution_id?: string;
    procurement_cost?: number;
  };
  return {
    ok: Boolean(res.ok),
    distributionId: res.distribution_id,
    procurementCost: Number(res.procurement_cost ?? 0),
    error: null,
  };
}
