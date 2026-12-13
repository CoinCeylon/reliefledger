import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { HttpError, isUuid } from './supabase.js';

export interface V2ServiceDeps {
  network: string;
  contractAddress: string;
  allowedOrigins: string[];
  logger: {
    info: (msg: string) => void;
    warn: (msg: string) => void;
    error: (msg: string) => void;
  };
  computeCommitmentHex: (secret: Uint8Array, campaignIdBytes: Uint8Array) => string;
  submitRegister: (secret: Uint8Array, campaignIdBytes: Uint8Array) => Promise<string>;
  submitClaim: (secret: Uint8Array, campaignIdBytes: Uint8Array) => Promise<string>;
  readCounts: () => Promise<{ registered: number; claims: number }>;
  rest: {
    serviceGetCampaign: (campaignId: string) => Promise<{ id: string; organization_id: string; is_published?: boolean } | null>;
    userIsOrgMember: (organizationId: string, jwt: string) => Promise<boolean>;
    serviceInsert: (table: string, row: Record<string, unknown>) => Promise<{ id: string } & Record<string, unknown>>;
    servicePatch: (table: string, id: string, patch: Record<string, unknown>) => Promise<unknown>;
    findCommitmentByHash?: (campaignId: string, commitmentHex: string) => Promise<{ id: string; claim_status?: string | null; status?: string | null } | null>;
    getCommitmentById?: (id: string) => Promise<{ id: string; campaign_id: string; organization_id: string; claim_status?: string | null; distribution_id?: string | null } | null>;
  };
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
}

export const campaignHash = (uuid: string): Uint8Array =>
  new Uint8Array(createHash('sha256').update(uuid.toLowerCase()).digest());

export const toHex = (b: Uint8Array): string => Buffer.from(b).toString('hex');

export const formatClaimCode = (h: string): string => h.match(/.{1,8}/g)!.join('-').toUpperCase();

export function parseClaimCode(input: unknown): Uint8Array | null {
  if (typeof input !== 'string') return null;
  const clean = input.replace(/[^0-9a-fA-F]/g, '');
  return clean.length === 64 ? new Uint8Array(Buffer.from(clean, 'hex')) : null;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10_000) {
        reject(new HttpError(413, 'Request body too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const parsed = data ? JSON.parse(data) : {};
        resolve(typeof parsed === 'object' && parsed !== null ? parsed : {});
      } catch {
        reject(new HttpError(400, 'Body must be valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeErrorMessage(msg: string): string {
  // Strip any 64-hex secrets/claim codes if an upstream error ever echoes arguments
  return msg
    .replace(/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{8}){7}/g, '[REDACTED_CODE]')
    .slice(0, 280);
}

export function createV2ServiceHandler(deps: V2ServiceDeps) {
  const hits = new Map<string, number[]>();
  const maxHits = deps.rateLimitMax ?? 6;
  const windowMs = deps.rateLimitWindowMs ?? 60_000;

  function isRateLimited(ip: string): boolean {
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(ip, recent);
    return recent.length > maxHits;
  }

  async function handleRegister(req: http.IncomingMessage, res: http.ServerResponse) {
    const auth = req.headers.authorization ?? '';
    const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!jwt) return sendJson(res, 401, { error: 'Sign in first.' });

    const body = await readJsonBody(req);
    const campaignId = body.campaignId;
    const label = body.label;
    if (typeof campaignId !== 'string' || !isUuid(campaignId)) {
      return sendJson(res, 400, { error: 'campaignId must be a UUID.' });
    }

    const campaign = await deps.rest.serviceGetCampaign(campaignId);
    if (!campaign) return sendJson(res, 404, { error: 'Campaign not found.' });

    let member = false;
    try {
      member = await deps.rest.userIsOrgMember(campaign.organization_id, jwt);
    } catch (e: unknown) {
      const err = e as { status?: number };
      if (err?.status === 401 || err?.status === 403) {
        return sendJson(res, 401, { error: 'Your session is not valid. Sign in again.' });
      }
      throw e;
    }
    if (!member) {
      return sendJson(res, 403, { error: 'Only members of this campaign\'s organisation can register beneficiaries.' });
    }

    const secret = new Uint8Array(randomBytes(32));
    const cHash = campaignHash(campaignId);
    const commitment = deps.computeCommitmentHex(secret, cHash);

    const insertPayload: Record<string, unknown> = {
      organization_id: campaign.organization_id,
      campaign_id: campaignId,
      commitment,
      label: typeof label === 'string' ? label.slice(0, 80) : null,
      status: 'pending',
      contract_version: 'v2',
      contract_address: deps.contractAddress,
      claim_status: 'unclaimed',
    };

    const row = await deps.rest.serviceInsert('beneficiary_commitments', insertPayload);

    try {
      const txId = await deps.submitRegister(secret, cHash);
      await deps.rest.servicePatch('beneficiary_commitments', row.id, {
        status: 'registered',
        tx_id: txId,
      });
      return sendJson(res, 201, {
        id: row.id,
        claimCode: formatClaimCode(toHex(secret)),
        txId,
        contractAddress: deps.contractAddress,
        contractVersion: 'v2',
      });
    } catch (e: unknown) {
      await deps.rest.servicePatch('beneficiary_commitments', row.id, { status: 'failed' }).catch(() => undefined);
      const raw = e instanceof Error ? e.message : String(e);
      deps.logger.error(`register failed: ${sanitizeErrorMessage(raw)}`);
      return sendJson(res, 502, { error: `Midnight rejected the registration: ${sanitizeErrorMessage(raw)}` });
    }
  }

  async function handleClaim(req: http.IncomingMessage, res: http.ServerResponse) {
    const ip = req.socket?.remoteAddress ?? 'unknown';
    if (isRateLimited(ip)) return sendJson(res, 429, { error: 'Too many attempts. Wait a minute.' });

    const body = await readJsonBody(req);
    const campaignId = body.campaignId;
    const claimCode = body.claimCode;
    if (typeof campaignId !== 'string' || !isUuid(campaignId)) {
      return sendJson(res, 400, { error: 'campaignId must be a UUID.' });
    }

    const secret = parseClaimCode(claimCode);
    if (!secret) {
      return sendJson(res, 400, { error: 'The claim code must be 64 hex characters (dashes allowed).' });
    }

    const campaign = await deps.rest.serviceGetCampaign(campaignId);
    if (!campaign || campaign.is_published !== true) {
      return sendJson(res, 404, { error: 'Campaign not found.' });
    }

    const cHash = campaignHash(campaignId);
    const commitmentHex = deps.computeCommitmentHex(secret, cHash);

    if (deps.rest.findCommitmentByHash) {
      const precheck = await deps.rest.findCommitmentByHash(campaignId, commitmentHex).catch(() => null);
      if (precheck) {
        if (precheck.claim_status === 'claimed' || precheck.claim_status === 'fulfilled') {
          return sendJson(res, 409, { error: 'This claim code has already claimed aid for this campaign.' });
        }
        if (precheck.status && precheck.status !== 'registered') {
          return sendJson(res, 403, { error: 'This claim code is not registered for this campaign.' });
        }
      }
    }

    try {
      const txId = await deps.submitClaim(secret, cHash);
      if (deps.rest.findCommitmentByHash) {
        const match = await deps.rest.findCommitmentByHash(campaignId, commitmentHex).catch(() => null);
        if (match?.id) {
          await deps.rest
            .servicePatch('beneficiary_commitments', match.id, {
              claim_status: 'claimed',
              claim_tx_id: txId,
            })
            .catch(() => undefined);
        }
      }
      return sendJson(res, 201, {
        ok: true,
        txId,
        contractAddress: deps.contractAddress,
        contractVersion: 'v2',
        message: 'Claim accepted. Midnight verified campaign-bound eligibility without learning who you are.',
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      deps.logger.warn(`claim rejected: ${sanitizeErrorMessage(msg)}`);
      if (/already|nullifier|spent|claimed/i.test(msg)) {
        return sendJson(res, 409, { error: 'This claim code has already claimed aid for this campaign.' });
      }
      if (/not registered|not a member|not eligible|merkle|path|witness|mismatch/i.test(msg)) {
        return sendJson(res, 403, { error: 'This claim code is not registered for this campaign.' });
      }
      return sendJson(res, 502, {
        error: `Midnight could not process the claim right now: ${sanitizeErrorMessage(msg)}`,
      });
    }
  }

  async function handleFulfillClaim(req: http.IncomingMessage, res: http.ServerResponse) {
    const auth = req.headers.authorization ?? '';
    const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!jwt) return sendJson(res, 401, { error: 'Sign in first.' });

    const body = await readJsonBody(req);
    const commitmentId = body.commitmentId;
    const distributionId = body.distributionId;
    if (typeof commitmentId !== 'string' || !isUuid(commitmentId)) {
      return sendJson(res, 400, { error: 'commitmentId must be a UUID.' });
    }
    if (typeof distributionId !== 'string' || !isUuid(distributionId)) {
      return sendJson(res, 400, { error: 'distributionId must be a UUID.' });
    }
    if (!deps.rest.getCommitmentById) {
      return sendJson(res, 501, { error: 'Commitment lookup is not configured.' });
    }

    const row = await deps.rest.getCommitmentById(commitmentId);
    if (!row) return sendJson(res, 404, { error: 'Commitment record not found.' });

    const member = await deps.rest.userIsOrgMember(row.organization_id, jwt);
    if (!member) {
      return sendJson(res, 403, { error: 'Only members of this organisation can link distributions.' });
    }

    if (row.distribution_id && row.distribution_id !== distributionId) {
      return sendJson(res, 409, { error: 'This claim is already linked to a different distribution.' });
    }

    await deps.rest.servicePatch('beneficiary_commitments', commitmentId, {
      claim_status: 'fulfilled',
      distribution_id: distributionId,
    });

    return sendJson(res, 200, { ok: true, commitmentId, distributionId, claimStatus: 'fulfilled' });
  }

  return async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse) {
    const origin = req.headers.origin;
    if (origin && deps.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (req.method === 'GET' && path === '/health') {
        return sendJson(res, 200, {
          ok: true,
          network: deps.network,
          contractAddress: deps.contractAddress,
          contractVersion: 'v2',
        });
      }
      if (req.method === 'GET' && path === '/stats') {
        const counts = await deps.readCounts();
        return sendJson(res, 200, {
          network: deps.network,
          contractAddress: deps.contractAddress,
          contractVersion: 'v2',
          ...counts,
          checkedAt: new Date().toISOString(),
        });
      }
      if (req.method === 'POST' && path === '/register') return await handleRegister(req, res);
      if (req.method === 'POST' && path === '/claim') return await handleClaim(req, res);
      if (req.method === 'POST' && path === '/distributions/from-claim') {
        return await handleFulfillClaim(req, res);
      }
      return sendJson(res, 404, { error: 'Not found.' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unexpected error.';
      deps.logger.error(`Request failed: ${sanitizeErrorMessage(msg)}`);
      return sendJson(res, e instanceof HttpError ? e.status : 500, {
        error: sanitizeErrorMessage(msg),
      });
    }
  };
}
