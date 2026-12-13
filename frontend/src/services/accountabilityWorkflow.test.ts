import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProcurementLineTotal,
  computeProcurementTotal,
  sanitizeStorageFilename,
  sha256HexFromBytes,
  validateInvoiceFile,
} from './accountabilityService';
import {
  buildApprovedPublicReportSnapshotV2,
  canonicalizeJson,
  sha256HexFromUtf8,
} from './cardano/reportSnapshot';
import {
  previewBeneficiaryEntitlement,
  submitBeneficiaryAcknowledgement,
} from './midnight/midnightClaimCodeService';

test('itemized procurement arithmetic matches exact Section 16 scenario (LKR 25,000)', () => {
  const items = [
    { itemName: 'Wheat flour', category: 'Aid Procurement', purchasedQuantity: 50, unit: 'kg' as const, unitPrice: 250 },
    { itemName: 'Rice', category: 'Aid Procurement', purchasedQuantity: 25, unit: 'kg' as const, unitPrice: 300 },
    { itemName: 'Dhal', category: 'Aid Procurement', purchasedQuantity: 10, unit: 'kg' as const, unitPrice: 500 },
  ];

  assert.equal(computeProcurementLineTotal(50, 250), 12500);
  assert.equal(computeProcurementLineTotal(25, 300), 7500);
  assert.equal(computeProcurementLineTotal(10, 500), 5000);
  assert.equal(computeProcurementTotal(items), 25000);
});

test('invoice validation rejects unsafe types/sizes, sanitizes names, and computes SHA-256', async () => {
  assert.ok(validateInvoiceFile({ name: 'bad.exe', type: 'application/x-msdownload', size: 100 }));
  assert.ok(validateInvoiceFile({ name: 'huge.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 }));
  assert.equal(validateInvoiceFile({ name: 'invoice.pdf', type: 'application/pdf', size: 2048 }), null);
  assert.equal(sanitizeStorageFilename('../my invoice (1).pdf'), '.._my_invoice_1_.pdf');

  const digest = await sha256HexFromBytes(new TextEncoder().encode('fictional-invoice-pdf-v1'));
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test('df-report-v2 canonicalizes procurement, invoice fingerprints, and detects tampering', async () => {
  const baseSource = {
    campaign: {
      id: 'd01b657a-3f62-488a-9f81-61e6a366a003',
      name: 'Accountability Test Campaign',
      organizationName: 'Hope Relief Foundation',
      location: 'Kandy',
      description: 'Flood relief',
      fundingTarget: 500000,
      fundsReceived: 100000,
      totalExpenses: 25000,
      remainingBalance: 75000,
      distributionProgress: 15,
      reportedUnitsDistributed: 12,
      donationCount: 1,
      status: 'Active',
      isPublished: true,
      startDate: '2026-12-13',
      endDate: null,
    },
    approvedEvidence: [],
    approvedExpenses: [],
    approvedDistributions: [],
  };

  const v2 = buildApprovedPublicReportSnapshotV2(baseSource, 1, {
    accountability: {
      procurementExpenditure: 25000,
      nonProcurementExpenditure: 0,
      distributedAidValue: 3750,
      remainingInventoryValue: 21250,
      confirmedClaims: 1,
      recordedHandoffs: 1,
      acknowledgedHandoffs: 1,
      reportedDiscrepancies: 0,
    },
    procurementLineItems: [
      { itemName: 'Wheat flour', unit: 'kg', purchasedQuantity: 50, unitPrice: 250, totalCost: 12500, distributedQuantity: 5, remainingQuantity: 45 },
      { itemName: 'Rice', unit: 'kg', purchasedQuantity: 25, unitPrice: 300, totalCost: 7500, distributedQuantity: 5, remainingQuantity: 20 },
      { itemName: 'Dhal', unit: 'kg', purchasedQuantity: 10, unitPrice: 500, totalCost: 5000, distributedQuantity: 2, remainingQuantity: 8 },
    ],
    approvedInvoiceFingerprints: [
      { id: 'inv-1', documentType: 'invoice', publicSha256: 'a'.repeat(64) },
    ],
  });

  const hash1 = await sha256HexFromUtf8(canonicalizeJson(v2));
  const tampered = structuredClone(v2);
  tampered.approvedInvoiceFingerprints[0].publicSha256 = 'b'.repeat(64);
  const hash2 = await sha256HexFromUtf8(canonicalizeJson(tampered));

  assert.notEqual(hash1, hash2);
});

test('entitlement preview is read-only and acknowledgement supports idempotency', async () => {
  const campId = 'd01b657a-3f62-488a-9f81-61e6a366a003';
  const code = 'a'.repeat(64);
  const calls: string[] = [];

  const mockFetch = (async (url: string) => {
    calls.push(url);
    if (url.endsWith('/entitlement/preview')) {
      return new Response(
        JSON.stringify({
          campaignId: campId,
          campaignName: 'Kandy Flood',
          organizationName: 'Hope Relief',
          commitmentId: 'c1',
          registrationStatus: 'registered',
          claimStatus: 'unclaimed',
          claimTxId: null,
          distributionId: null,
          entitlementId: 'e1',
          entitlementStatus: 'awaiting_claim',
          packageName: 'Emergency Food Package',
          items: [{ itemName: 'Wheat flour', unit: 'kg', quantity: 5 }],
          collectionLocation: 'Center A',
          collectionInstructions: 'Bring key',
          collectionPeriod: 'Dec 14-16',
          handoff: null,
          acknowledgement: null,
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ ok: true, idempotent: true }), { status: 200 });
  }) as typeof fetch;

  const prevRes = await previewBeneficiaryEntitlement(campId, code, mockFetch);
  assert.equal(prevRes.error, null);
  assert.equal(prevRes.data?.packageName, 'Emergency Food Package');
  assert.equal(calls.some((u) => u.endsWith('/claim')), false);

  const ackRes = await submitBeneficiaryAcknowledgement(
    {
      campaignId: campId,
      claimCode: code,
      outcome: 'acknowledged',
      receivedItems: [{ itemName: 'Wheat flour', unit: 'kg', assignedQuantity: 5, deliveredQuantity: 5, receivedQuantity: 5 }],
    },
    mockFetch,
  );
  assert.equal(ackRes.ok, true);
  assert.equal(ackRes.idempotent, true);
});
