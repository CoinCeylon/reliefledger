import { describe, it, expect, vi } from 'vitest';
import http from 'node:http';
import { Readable } from 'node:stream';
import { createV2ServiceHandler, campaignHash, toHex } from '../service/v2-handler.js';
import { pureCircuits } from '../../contracts/v2.js';

function mockReq(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  const stream = Readable.from(payload ? [payload] : []) as unknown as http.IncomingMessage;
  (stream as any).method = method;
  (stream as any).url = url;
  (stream as any).headers = headers;
  (stream as any).socket = { remoteAddress: '127.0.0.1' };
  return stream;
}

function mockRes() {
  let status = 0;
  let headers: Record<string, unknown> = {};
  let rawBody = '';
  const res = {
    setHeader(k: string, v: unknown) {
      headers[k.toLowerCase()] = v;
    },
    writeHead(s: number, h?: Record<string, unknown>) {
      status = s;
      if (h) headers = { ...headers, ...h };
    },
    end(chunk?: string) {
      if (chunk) rawBody += chunk;
    },
  } as unknown as http.ServerResponse;
  return {
    res,
    get status() {
      return status;
    },
    get json() {
      return rawBody ? JSON.parse(rawBody) : null;
    },
  };
}

const CAMPAIGN_A = '0bb68ad0-8798-42e4-84b8-82b303e68888';
const CAMPAIGN_B = '11111111-2222-4333-8444-555555555555';
const ORG_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const CONTRACT_ADDR = 'c200'.padEnd(64, 'a');

function makeDeps(overrides: Partial<Parameters<typeof createV2ServiceHandler>[0]> = {}) {
  const inserted: Record<string, unknown>[] = [];
  const patched: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const handler = createV2ServiceHandler({
    network: 'preview',
    contractAddress: CONTRACT_ADDR,
    allowedOrigins: ['http://localhost:3000'],
    logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
    computeCommitmentHex: (secret, cidBytes) => toHex(pureCircuits.commitmentOf(secret, cidBytes) as Uint8Array),
    submitRegister: vi.fn().mockResolvedValue('00regtx'.padEnd(64, '1')),
    submitClaim: vi.fn().mockResolvedValue('00claimtx'.padEnd(64, '2')),
    readCounts: vi.fn().mockResolvedValue({ registered: 2, claims: 1 }),
    rest: {
      serviceGetCampaign: vi.fn().mockResolvedValue({ id: CAMPAIGN_A, organization_id: ORG_ID, is_published: true }),
      userIsOrgMember: vi.fn().mockResolvedValue(true),
      serviceInsert: vi.fn().mockImplementation(async (_t, row) => {
        inserted.push(row);
        return { id: '33333333-4444-4555-8666-777777777777', ...row };
      }),
      servicePatch: vi.fn().mockImplementation(async (_t, id, patch) => {
        patched.push({ id, patch });
        return {};
      }),
      findCommitmentByHash: vi.fn().mockResolvedValue({ id: '33333333-4444-4555-8666-777777777777' }),
      getCommitmentById: vi.fn().mockResolvedValue({
        id: '33333333-4444-4555-8666-777777777777',
        campaign_id: CAMPAIGN_A,
        organization_id: ORG_ID,
        claim_status: 'claimed',
        distribution_id: null,
      }),
    },
    ...overrides,
  });
  return { handler, inserted, patched };
}

describe('Midnight v2 HTTP service handler', () => {
  it('returns v2 metadata on /health and /stats across automated, Lace fallback, and unavailable modes', async () => {
    const { handler } = makeDeps({
      getProvingReady: async () => true,
    });

    const hRes = mockRes();
    await handler(mockReq('GET', '/health'), hRes.res);
    expect(hRes.status).toBe(200);
    expect(hRes.json).toEqual({
      ok: true,
      network: 'preview',
      contractAddress: CONTRACT_ADDR,
      contractVersion: 'v2',
      blockchainReady: true,
      provingReady: true,
      status: 'ready',
    });

    const fallbackDeps = makeDeps({
      getBlockchainStatus: () => ({ ready: false, status: 'syncing' }),
      getProvingReady: async () => true,
    });
    const fRes = mockRes();
    await fallbackDeps.handler(mockReq('GET', '/health'), fRes.res);
    expect(fRes.status).toBe(200);
    expect(fRes.json).toEqual({
      ok: true,
      network: 'preview',
      contractAddress: CONTRACT_ADDR,
      contractVersion: 'v2',
      blockchainReady: false,
      provingReady: true,
      status: 'syncing',
    });

    const unavailableDeps = makeDeps({
      getBlockchainStatus: () => ({ ready: false, status: 'syncing' }),
      getProvingReady: async () => false,
    });
    const uRes = mockRes();
    await unavailableDeps.handler(mockReq('GET', '/health'), uRes.res);
    expect(uRes.status).toBe(200);
    expect(uRes.json).toEqual({
      ok: true,
      network: 'preview',
      contractAddress: CONTRACT_ADDR,
      contractVersion: 'v2',
      blockchainReady: false,
      provingReady: false,
      status: 'syncing',
    });

    const sRes = mockRes();
    await handler(mockReq('GET', '/stats'), sRes.res);
    expect(sRes.status).toBe(200);
    expect(sRes.json.registered).toBe(2);
    expect(sRes.json.claims).toBe(1);
    expect(sRes.json.contractVersion).toBe('v2');
  });

  it('rejects unauthenticated or non-member /register requests', async () => {
    const { handler } = makeDeps({
      rest: {
        serviceGetCampaign: vi.fn().mockResolvedValue({ id: CAMPAIGN_A, organization_id: ORG_ID, is_published: true }),
        userIsOrgMember: vi.fn().mockResolvedValue(false),
        serviceInsert: vi.fn(),
        servicePatch: vi.fn(),
      },
    });

    const noAuth = mockRes();
    await handler(mockReq('POST', '/register', { campaignId: CAMPAIGN_A }), noAuth.res);
    expect(noAuth.status).toBe(401);

    const nonMember = mockRes();
    await handler(
      mockReq('POST', '/register', { campaignId: CAMPAIGN_A }, { authorization: 'Bearer valid-jwt' }),
      nonMember.res,
    );
    expect(nonMember.status).toBe(403);
  });

  it('registers a campaign-bound commitment and returns claimCode once without storing it', async () => {
    const { handler, inserted, patched } = makeDeps();
    const res = mockRes();
    await handler(
      mockReq('POST', '/register', { campaignId: CAMPAIGN_A, label: 'Household #1' }, { authorization: 'Bearer jwt' }),
      res.res,
    );

    expect(res.status).toBe(201);
    expect(res.json.contractVersion).toBe('v2');
    expect(res.json.claimCode).toMatch(/^[0-9A-F]{8}(-[0-9A-F]{8}){7}$/);

    // Verify stored commitment matches v2 campaign-bound commitment, and claimCode is NOT stored
    const cleanHex = res.json.claimCode.replace(/-/g, '').toLowerCase();
    const secretBytes = new Uint8Array(Buffer.from(cleanHex, 'hex'));
    const expectedCommitment = toHex(pureCircuits.commitmentOf(secretBytes, campaignHash(CAMPAIGN_A)) as Uint8Array);
    const otherCampaignCommitment = toHex(pureCircuits.commitmentOf(secretBytes, campaignHash(CAMPAIGN_B)) as Uint8Array);

    expect(inserted[0].commitment).toBe(expectedCommitment);
    expect(inserted[0].commitment).not.toBe(otherCampaignCommitment);
    expect(JSON.stringify(inserted[0])).not.toContain(res.json.claimCode);
    expect(patched[0].patch.status).toBe('registered');
  });

  it('sanitizes claim errors and never echoes raw claim codes', async () => {
    const rawCode = 'AABBCCDD-11223344-AABBCCDD-11223344-AABBCCDD-11223344-AABBCCDD-11223344';
    const { handler } = makeDeps({
      submitClaim: vi.fn().mockRejectedValue(new Error(`Invalid witness for ${rawCode}`)),
    });

    const res = mockRes();
    await handler(mockReq('POST', '/claim', { campaignId: CAMPAIGN_A, claimCode: rawCode }), res.res);
    expect(res.status).toBe(403);
    expect(res.json.error).toContain('not registered');
    expect(JSON.stringify(res.json)).not.toContain(rawCode);
  });

  it('links a claimed commitment to a distribution via /distributions/from-claim', async () => {
    const { handler, patched } = makeDeps();
    const distId = '99999999-8888-4777-8666-555555555555';
    const res = mockRes();
    await handler(
      mockReq(
        'POST',
        '/distributions/from-claim',
        { commitmentId: '33333333-4444-4555-8666-777777777777', distributionId: distId },
        { authorization: 'Bearer jwt' },
      ),
      res.res,
    );

    expect(res.status).toBe(200);
    expect(res.json.claimStatus).toBe('fulfilled');
    expect(patched[0].patch).toEqual({ claim_status: 'fulfilled', distribution_id: distId });
  });

  it('rejects cross-organization and repeated conflicting /distributions/from-claim requests', async () => {
    const res1 = mockRes();
    const baseRest = {
      serviceGetCampaign: vi.fn().mockResolvedValue({ id: CAMPAIGN_A, organization_id: ORG_ID, is_published: true }),
      userIsOrgMember: vi.fn().mockResolvedValue(false),
      serviceInsert: vi.fn(),
      servicePatch: vi.fn(),
      getCommitmentById: vi.fn().mockResolvedValue({
        id: '33333333-4444-4555-8666-777777777777',
        campaign_id: CAMPAIGN_A,
        organization_id: ORG_ID,
        claim_status: 'claimed',
        distribution_id: null,
      }),
    };
    const { handler: crossOrgHandler } = makeDeps({ rest: baseRest });
    await crossOrgHandler(
      mockReq(
        'POST',
        '/distributions/from-claim',
        { commitmentId: '33333333-4444-4555-8666-777777777777', distributionId: '99999999-8888-4777-8666-555555555555' },
        { authorization: 'Bearer jwt' },
      ),
      res1.res,
    );
    expect(res1.status).toBe(403);

    const { handler: repeatHandler } = makeDeps({
      rest: {
        ...baseRest,
        userIsOrgMember: vi.fn().mockResolvedValue(true),
        getCommitmentById: vi.fn().mockResolvedValue({
          id: '33333333-4444-4555-8666-777777777777',
          campaign_id: CAMPAIGN_A,
          organization_id: ORG_ID,
          claim_status: 'fulfilled',
          distribution_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        }),
      },
    });
    const res2 = mockRes();
    await repeatHandler(
      mockReq(
        'POST',
        '/distributions/from-claim',
        { commitmentId: '33333333-4444-4555-8666-777777777777', distributionId: '99999999-8888-4777-8666-555555555555' },
        { authorization: 'Bearer jwt' },
      ),
      res2.res,
    );
    expect(res2.status).toBe(409);
  });

  it('enforces bounded rate limiting, ignores spoofed X-Forwarded-For by default, rejects PII labels, and rejects unclaimed fulfillment', async () => {
    // 1. PII label rejection
    const { handler } = makeDeps({ rateLimitMax: 2, authRateLimitMax: 2 });
    const piiRes = mockRes();
    await handler(
      mockReq(
        'POST',
        '/register',
        { campaignId: CAMPAIGN_A, label: 'alice@example.com' },
        { authorization: 'Bearer jwt' },
      ),
      piiRes.res,
    );
    expect(piiRes.status).toBe(400);

    // 2. Rate limiting on /claim & ignoring spoofed X-Forwarded-For when trustProxy is false
    for (let i = 0; i < 2; i += 1) {
      const r = mockRes();
      await handler(
        mockReq(
          'POST',
          '/claim',
          { campaignId: CAMPAIGN_A, claimCode: 'bad' },
          { 'x-forwarded-for': `1.2.3.${i}` },
        ),
        r.res,
      );
      expect(r.status).toBe(400);
    }
    const throttled = mockRes();
    await handler(
      mockReq(
        'POST',
        '/claim',
        { campaignId: CAMPAIGN_A, claimCode: 'bad' },
        { 'x-forwarded-for': '9.9.9.9' },
      ),
      throttled.res,
    );
    expect(throttled.status).toBe(429);

    // 3. Unclaimed credential rejected on /distributions/from-claim
    const { handler: unclaimedHandler } = makeDeps({
      rest: {
        serviceGetCampaign: vi.fn().mockResolvedValue({ id: CAMPAIGN_A, organization_id: ORG_ID, is_published: true }),
        userIsOrgMember: vi.fn().mockResolvedValue(true),
        serviceInsert: vi.fn(),
        servicePatch: vi.fn(),
        getCommitmentById: vi.fn().mockResolvedValue({
          id: '33333333-4444-4555-8666-777777777777',
          campaign_id: CAMPAIGN_A,
          organization_id: ORG_ID,
          claim_status: 'unclaimed',
          distribution_id: null,
          contract_version: 'v2',
        }),
      },
    });
    const unclaimedRes = mockRes();
    await unclaimedHandler(
      mockReq(
        'POST',
        '/distributions/from-claim',
        { commitmentId: '33333333-4444-4555-8666-777777777777', distributionId: '99999999-8888-4777-8666-555555555555' },
        { authorization: 'Bearer jwt' },
      ),
      unclaimedRes.res,
    );
    expect(unclaimedRes.status).toBe(409);
  });

  it('separates HTTP liveness from blockchain readiness and supports entitlement preview/ack while syncing', async () => {
    let ready = false;
    const { handler, inserted } = makeDeps({
      getBlockchainStatus: () => ({
        ready,
        status: ready ? 'ready' : 'syncing',
        lastError: ready ? null : 'Syncing dust state',
      }),
      rest: {
        serviceGetCampaign: vi.fn().mockResolvedValue({ id: CAMPAIGN_A, organization_id: ORG_ID, is_published: true }),
        userIsOrgMember: vi.fn().mockResolvedValue(true),
        serviceInsert: vi.fn().mockImplementation(async (_t, row) => ({ id: 'id-1', ...row })),
        servicePatch: vi.fn(),
        getEntitlementPreviewByCommitment: vi.fn().mockResolvedValue({
          campaignId: CAMPAIGN_A,
          campaignName: 'Test Campaign',
          organizationName: 'Test Org',
          commitmentId: 'c1',
          registrationStatus: 'registered',
          claimStatus: 'fulfilled',
          distributionId: 'dist-1',
          entitlementId: 'ent-1',
          entitlementStatus: 'handoff_recorded',
          packageName: 'Emergency Food Package',
          items: [{ itemName: 'Wheat flour', unit: 'kg', quantity: 5 }],
          handoff: { distributionId: 'dist-1', description: 'Wheat flour', quantity: 5, distributionDate: '2026-12-14', items: [] },
          acknowledgement: null,
        }),
        submitBeneficiaryAcknowledgement: vi.fn().mockResolvedValue({ ok: true, idempotent: false, acknowledgement: { id: 'ack-1' } }),
      },
    });

    // 1. /health returns 200 with blockchainReady: false while syncing
    const h1 = mockRes();
    await handler(mockReq('GET', '/health'), h1.res);
    expect(h1.status).toBe(200);
    expect(h1.json.ok).toBe(true);
    expect(h1.json.blockchainReady).toBe(false);
    expect(h1.json.status).toBe('syncing');

    // 2. /register and /claim return 503 without inserting orphaned DB rows
    const reg503 = mockRes();
    await handler(mockReq('POST', '/register', { campaignId: CAMPAIGN_A }, { authorization: 'Bearer jwt' }), reg503.res);
    expect(reg503.status).toBe(503);
    expect(inserted.length).toBe(0);

    const claim503 = mockRes();
    await handler(mockReq('POST', '/claim', { campaignId: CAMPAIGN_A, claimCode: 'a'.repeat(64) }), claim503.res);
    expect(claim503.status).toBe(503);

    // 3. Non-blockchain /entitlement/preview and /entitlement/acknowledge work while syncing
    const prevRes = mockRes();
    await handler(mockReq('POST', '/entitlement/preview', { campaignId: CAMPAIGN_A, claimCode: 'a'.repeat(64) }), prevRes.res);
    expect(prevRes.status).toBe(200);
    expect(prevRes.json.packageName).toBe('Emergency Food Package');

    const ackRes = mockRes();
    await handler(
      mockReq('POST', '/entitlement/acknowledge', {
        campaignId: CAMPAIGN_A,
        claimCode: 'a'.repeat(64),
        outcome: 'acknowledged',
        receivedItems: [],
      }),
      ackRes.res,
    );
    expect(ackRes.status).toBe(201);

    // 4. Recovery when blockchainReady flips to true
    ready = true;
    const h2 = mockRes();
    await handler(mockReq('GET', '/health'), h2.res);
    expect(h2.json.blockchainReady).toBe(true);
  });
});
