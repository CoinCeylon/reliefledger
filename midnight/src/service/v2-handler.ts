import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { HttpError, isUuid } from './supabase.js';
import { inspectContractCallsFromTxHex } from './lace-assisted-poc.js';
import type { DurableMidnightReservationStore } from './supabaseReservationStore.js';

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
    getCommitmentById?: (id: string) => Promise<{ id: string; campaign_id: string; organization_id: string; claim_status?: string | null; distribution_id?: string | null; contract_version?: string | null; claim_tx_id?: string | null } | null>;
    linkClaimToExistingDistribution?: (commitmentId: string, distributionId: string) => Promise<{ ok: boolean; status?: number; error?: string; distributionId?: string; claimStatus?: string }>;
    linkEntitlementToCommitment?: (entitlementId: string, commitmentId: string, commitmentHex: string, campaignId: string) => Promise<void>;
    updateEntitlementStatusByCommitment?: (commitmentId: string, status: string) => Promise<void>;
    getEntitlementPreviewByCommitment?: (campaignId: string, commitmentHex: string) => Promise<Record<string, unknown> | null>;
    submitBeneficiaryAcknowledgement?: (input: {
      entitlementId: string;
      distributionId: string;
      campaignId: string;
      outcome: 'acknowledged' | 'discrepancy_reported';
      receivedItems: unknown[];
      privateNote?: string | null;
    }) => Promise<{ ok: boolean; idempotent?: boolean; acknowledgement?: Record<string, unknown>; error?: string }>;
  };
  rateLimitMax?: number;
  authRateLimitMax?: number;
  rateLimitWindowMs?: number;
  trustProxy?: boolean;
  getBlockchainStatus?: () => {
    ready: boolean;
    status: string;
    attempt?: number;
    lastError?: string | null;
  };
  getProvingReady?: () => Promise<boolean>;
  prepareRegisterPreBinding?: (
    secret: Uint8Array,
    campaignIdBytes: Uint8Array,
    walletKeys: { coinPublicKey: string; encryptionPublicKey: string },
  ) => Promise<{ preBindingTxHex: string; callFingerprint: string }>;
  prepareClaimPreBinding?: (
    secret: Uint8Array,
    campaignIdBytes: Uint8Array,
    walletKeys: { coinPublicKey: string; encryptionPublicKey: string },
  ) => Promise<{ preBindingTxHex: string; callFingerprint: string }>;
  reservations?: DurableMidnightReservationStore;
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
      if (data.length > 256_000) {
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
  const maxClaimHits = deps.rateLimitMax ?? 6;
  const maxAuthHits = deps.authRateLimitMax ?? 20;
  const windowMs = deps.rateLimitWindowMs ?? 60_000;
  const MAX_TRACKED_KEYS = 5_000;

  function getClientIp(req: http.IncomingMessage): string {
    if (deps.trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
      if (first) return first;
    }
    return req.socket?.remoteAddress ?? 'unknown';
  }

  function isRateLimited(bucket: 'claim' | 'auth', req: http.IncomingMessage): boolean {
    const now = Date.now();
    const key = `${bucket}:${getClientIp(req)}`;
    if (hits.size > MAX_TRACKED_KEYS) {
      for (const [k, ts] of hits) {
        if (!ts.some((t) => now - t < windowMs)) hits.delete(k);
      }
      if (hits.size > MAX_TRACKED_KEYS) hits.clear();
    }
    const limit = bucket === 'claim' ? maxClaimHits : maxAuthHits;
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(key, recent);
    return recent.length > limit;
  }

  async function handleRegister(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('auth', req)) return sendJson(res, 429, { error: 'Too many requests. Wait a minute.' });
    const auth = req.headers.authorization ?? '';
    const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!jwt) return sendJson(res, 401, { error: 'Sign in first.' });

    const chain = deps.getBlockchainStatus?.() ?? { ready: true, status: 'ready' };
    if (!chain.ready) {
      return sendJson(res, 503, {
        error: `Midnight blockchain runtime is not ready (${chain.status}). Retry shortly.`,
      });
    }

    const body = await readJsonBody(req);
    const campaignId = body.campaignId;
    const label = body.label;
    const entitlementId = body.entitlementId;
    if (typeof campaignId !== 'string' || !isUuid(campaignId)) {
      return sendJson(res, 400, { error: 'campaignId must be a UUID.' });
    }
    if (entitlementId !== undefined && entitlementId !== null && (typeof entitlementId !== 'string' || !isUuid(entitlementId))) {
      return sendJson(res, 400, { error: 'entitlementId must be a UUID.' });
    }
    if (typeof label === 'string' && /@|\d{9,}/.test(label)) {
      return sendJson(res, 400, { error: 'Optional reference must not contain email addresses, phone numbers, or national IDs.' });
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

    let reservationId: string | null = null;
    if (deps.reservations) {
      try {
        const resv = await deps.reservations.createReservation({
          operation: 'register',
          providerMode: 'backend-automated',
          campaignId,
          organizationId: campaign.organization_id,
          commitmentHex: commitment,
          expectedContractAddress: deps.contractAddress,
          expectedEntryPoint: 'registerBeneficiary',
          callFingerprint: null,
        });
        reservationId = resv.id;
      } catch (err: any) {
        if (err?.statusCode === 409) {
          return sendJson(res, 409, { error: err.message });
        }
        throw err;
      }
    }

    const insertPayload: Record<string, unknown> = {
      organization_id: campaign.organization_id,
      campaign_id: campaignId,
      commitment,
      label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : null,
      status: 'pending',
      contract_version: 'v2',
      contract_address: deps.contractAddress,
      claim_status: 'unclaimed',
    };

    const row = await deps.rest.serviceInsert('beneficiary_commitments', insertPayload);

    try {
      const txId = await deps.submitRegister(secret, cHash);
      if (reservationId && deps.reservations) {
        await deps.reservations.markSubmitted(reservationId, txId).catch(() => undefined);
      }
      await deps.rest.servicePatch('beneficiary_commitments', row.id, {
        status: 'registered',
        tx_id: txId,
      });
      if (typeof entitlementId === 'string' && deps.rest.linkEntitlementToCommitment) {
        await deps.rest.linkEntitlementToCommitment(entitlementId, row.id, commitment, campaignId);
      }
      return sendJson(res, 201, {
        id: row.id,
        claimCode: formatClaimCode(toHex(secret)),
        txId,
        contractAddress: deps.contractAddress,
        contractVersion: 'v2',
      });
    } catch (e: unknown) {
      if (reservationId && deps.reservations) {
        await deps.reservations.markFailed(reservationId).catch(() => undefined);
      }
      await deps.rest.servicePatch('beneficiary_commitments', row.id, { status: 'failed' }).catch(() => undefined);
      const raw = e instanceof Error ? e.message : String(e);
      deps.logger.error(`register failed: ${sanitizeErrorMessage(raw)}`);
      return sendJson(res, 502, { error: `Midnight rejected the registration: ${sanitizeErrorMessage(raw)}` });
    }
  }

  async function handleClaim(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('claim', req)) return sendJson(res, 429, { error: 'Too many attempts. Wait a minute.' });

    const chain = deps.getBlockchainStatus?.() ?? { ready: true, status: 'ready' };
    if (!chain.ready) {
      return sendJson(res, 503, {
        error: `Midnight blockchain runtime is not ready (${chain.status}). Retry shortly.`,
      });
    }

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

    let reservationId: string | null = null;
    if (deps.reservations) {
      try {
        const resv = await deps.reservations.createReservation({
          operation: 'claim',
          providerMode: 'backend-automated',
          campaignId,
          organizationId: campaign.organization_id,
          commitmentHex,
          expectedContractAddress: deps.contractAddress,
          expectedEntryPoint: 'claimAid',
          callFingerprint: null,
        });
        reservationId = resv.id;
      } catch (err: any) {
        if (err?.statusCode === 409) {
          return sendJson(res, 409, { error: 'This claim code has already claimed aid or has an active claim in progress.' });
        }
        throw err;
      }
    }

    try {
      const txId = await deps.submitClaim(secret, cHash);
      if (reservationId && deps.reservations) {
        await deps.reservations.markSubmitted(reservationId, txId).catch(() => undefined);
      }
      if (deps.rest.findCommitmentByHash) {
        const match = await deps.rest.findCommitmentByHash(campaignId, commitmentHex).catch(() => null);
        if (match?.id) {
          await deps.rest
            .servicePatch('beneficiary_commitments', match.id, {
              claim_status: 'claimed',
              claim_tx_id: txId,
            })
            .catch(() => undefined);
          if (deps.rest.updateEntitlementStatusByCommitment) {
            await deps.rest.updateEntitlementStatusByCommitment(match.id, 'claim_confirmed').catch(() => undefined);
          }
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
      if (reservationId && deps.reservations) {
        await deps.reservations.markFailed(reservationId).catch(() => undefined);
      }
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
    if (isRateLimited('auth', req)) return sendJson(res, 429, { error: 'Too many requests. Wait a minute.' });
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

    if (row.contract_version && row.contract_version !== 'v2') {
      return sendJson(res, 400, { error: 'Only v2 claims can be fulfilled via this endpoint.' });
    }

    if (row.claim_status === 'fulfilled' && row.distribution_id === distributionId) {
      return sendJson(res, 200, { ok: true, commitmentId, distributionId, claimStatus: 'fulfilled' });
    }

    if (row.distribution_id && row.distribution_id !== distributionId) {
      return sendJson(res, 409, { error: 'This claim is already linked to a different distribution.' });
    }

    if (row.claim_status !== 'claimed') {
      return sendJson(res, 409, { error: 'Only confirmed claimed credentials can be fulfilled.' });
    }

    if (deps.rest.linkClaimToExistingDistribution) {
      const rpcRes = await deps.rest.linkClaimToExistingDistribution(commitmentId, distributionId);
      if (!rpcRes.ok) {
        return sendJson(res, rpcRes.status ?? 409, { error: rpcRes.error || 'Could not link distribution.' });
      }
      return sendJson(res, 200, { ok: true, commitmentId, distributionId, claimStatus: 'fulfilled' });
    }

    await deps.rest.servicePatch('beneficiary_commitments', commitmentId, {
      claim_status: 'fulfilled',
      distribution_id: distributionId,
    });

    return sendJson(res, 200, { ok: true, commitmentId, distributionId, claimStatus: 'fulfilled' });
  }

  async function handleEntitlementPreview(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('claim', req)) return sendJson(res, 429, { error: 'Too many attempts. Wait a minute.' });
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
    if (!deps.rest.getEntitlementPreviewByCommitment) {
      return sendJson(res, 501, { error: 'Entitlement preview is not configured.' });
    }
    const commitmentHex = deps.computeCommitmentHex(secret, campaignHash(campaignId));
    const preview = await deps.rest.getEntitlementPreviewByCommitment(campaignId, commitmentHex);
    if (!preview) {
      return sendJson(res, 404, { error: 'No entitlement found for this claim code on this campaign.' });
    }
    return sendJson(res, 200, preview);
  }

  async function handleEntitlementAcknowledge(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('claim', req)) return sendJson(res, 429, { error: 'Too many attempts. Wait a minute.' });
    const body = await readJsonBody(req);
    const campaignId = body.campaignId;
    const claimCode = body.claimCode;
    const outcome = body.outcome;
    const receivedItems = Array.isArray(body.receivedItems) ? body.receivedItems : [];
    const privateNote = typeof body.privateNote === 'string' ? body.privateNote.trim().slice(0, 400) : null;

    if (typeof campaignId !== 'string' || !isUuid(campaignId)) {
      return sendJson(res, 400, { error: 'campaignId must be a UUID.' });
    }
    const secret = parseClaimCode(claimCode);
    if (!secret) {
      return sendJson(res, 400, { error: 'The claim code must be 64 hex characters (dashes allowed).' });
    }
    if (outcome !== 'acknowledged' && outcome !== 'discrepancy_reported') {
      return sendJson(res, 400, { error: 'outcome must be acknowledged or discrepancy_reported.' });
    }
    if (!deps.rest.getEntitlementPreviewByCommitment || !deps.rest.submitBeneficiaryAcknowledgement) {
      return sendJson(res, 501, { error: 'Receipt acknowledgement is not configured.' });
    }

    const commitmentHex = deps.computeCommitmentHex(secret, campaignHash(campaignId));
    const preview = await deps.rest.getEntitlementPreviewByCommitment(campaignId, commitmentHex);
    if (!preview) {
      return sendJson(res, 404, { error: 'No entitlement found for this claim code.' });
    }
    if (preview.claimStatus !== 'fulfilled' || typeof preview.distributionId !== 'string') {
      return sendJson(res, 409, { error: 'Aid handoff must be recorded by the NGO before receipt acknowledgement.' });
    }
    if (typeof preview.entitlementId !== 'string') {
      return sendJson(res, 409, { error: 'No itemized entitlement is attached to this distribution.' });
    }

    const result = await deps.rest.submitBeneficiaryAcknowledgement({
      entitlementId: preview.entitlementId,
      distributionId: preview.distributionId,
      campaignId,
      outcome,
      receivedItems,
      privateNote,
    });
    if (!result.ok) {
      return sendJson(res, 409, { error: result.error || 'Could not record acknowledgement.' });
    }
    return sendJson(res, result.idempotent ? 200 : 201, result);
  }

  async function handleRegisterPrepare(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('auth', req)) return sendJson(res, 429, { error: 'Too many requests. Wait a minute.' });
    const auth = req.headers.authorization ?? '';
    const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!jwt) return sendJson(res, 401, { error: 'Sign in first.' });

    if (!deps.prepareRegisterPreBinding || !deps.reservations) {
      return sendJson(res, 501, { error: 'Lace-assisted proving is not configured on this server.' });
    }
    const provingReady = deps.getProvingReady ? await deps.getProvingReady() : false;
    if (!provingReady) {
      return sendJson(res, 503, { error: 'Midnight proof server is unavailable.' });
    }

    const body = await readJsonBody(req);
    const campaignId = body.campaignId;
    const label = body.label;
    const entitlementId = body.entitlementId;
    const coinPublicKey = body.coinPublicKey;
    const encryptionPublicKey = body.encryptionPublicKey;

    if (typeof campaignId !== 'string' || !isUuid(campaignId)) {
      return sendJson(res, 400, { error: 'campaignId must be a UUID.' });
    }
    if (entitlementId !== undefined && entitlementId !== null && (typeof entitlementId !== 'string' || !isUuid(entitlementId))) {
      return sendJson(res, 400, { error: 'entitlementId must be a UUID.' });
    }
    if (typeof label === 'string' && /@|\d{9,}/.test(label)) {
      return sendJson(res, 400, { error: 'Optional reference must not contain email addresses, phone numbers, or national IDs.' });
    }
    if (typeof coinPublicKey !== 'string' || typeof encryptionPublicKey !== 'string' || !coinPublicKey || !encryptionPublicKey) {
      return sendJson(res, 400, { error: 'Lace coinPublicKey and encryptionPublicKey are required.' });
    }

    const campaign = await deps.rest.serviceGetCampaign(campaignId);
    if (!campaign) return sendJson(res, 404, { error: 'Campaign not found.' });
    const member = await deps.rest.userIsOrgMember(campaign.organization_id, jwt);
    if (!member) {
      return sendJson(res, 403, { error: 'Only members of this campaign\'s organisation can register beneficiaries.' });
    }

    const secret = new Uint8Array(randomBytes(32));
    const cHash = campaignHash(campaignId);
    const commitmentHex = deps.computeCommitmentHex(secret, cHash);

    const proved = await deps.prepareRegisterPreBinding(secret, cHash, {
      coinPublicKey,
      encryptionPublicKey,
    });

    const reservation = await deps.reservations.createReservation({
      operation: 'register',
      providerMode: 'lace-assisted',
      campaignId,
      organizationId: campaign.organization_id,
      commitmentHex,
      expectedContractAddress: deps.contractAddress,
      expectedEntryPoint: 'registerBeneficiary',
      callFingerprint: proved.callFingerprint,
    });

    return sendJson(res, 200, {
      ok: true,
      operationId: reservation.id,
      expiresAt: reservation.expires_at,
      preBindingTxHex: proved.preBindingTxHex,
      callFingerprint: proved.callFingerprint,
      commitmentHex,
      claimCode: formatClaimCode(toHex(secret)),
    });
  }

  async function handleClaimPrepare(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('claim', req)) return sendJson(res, 429, { error: 'Too many attempts. Wait a minute.' });
    if (!deps.prepareClaimPreBinding || !deps.reservations) {
      return sendJson(res, 501, { error: 'Lace-assisted proving is not configured on this server.' });
    }
    const provingReady = deps.getProvingReady ? await deps.getProvingReady() : false;
    if (!provingReady) {
      return sendJson(res, 503, { error: 'Midnight proof server is unavailable.' });
    }

    const body = await readJsonBody(req);
    const campaignId = body.campaignId;
    const claimCode = body.claimCode;
    const coinPublicKey = body.coinPublicKey;
    const encryptionPublicKey = body.encryptionPublicKey;
    if (typeof campaignId !== 'string' || !isUuid(campaignId)) {
      return sendJson(res, 400, { error: 'campaignId must be a UUID.' });
    }
    const secret = parseClaimCode(claimCode);
    if (!secret) {
      return sendJson(res, 400, { error: 'The claim code must be 64 hex characters (dashes allowed).' });
    }
    if (typeof coinPublicKey !== 'string' || typeof encryptionPublicKey !== 'string' || !coinPublicKey || !encryptionPublicKey) {
      return sendJson(res, 400, { error: 'Lace coinPublicKey and encryptionPublicKey are required.' });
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

    const proved = await deps.prepareClaimPreBinding(secret, cHash, {
      coinPublicKey,
      encryptionPublicKey,
    });

    const reservation = await deps.reservations.createReservation({
      operation: 'claim',
      providerMode: 'lace-assisted',
      campaignId,
      organizationId: campaign.organization_id,
      commitmentHex,
      expectedContractAddress: deps.contractAddress,
      expectedEntryPoint: 'claimAid',
      callFingerprint: proved.callFingerprint,
    });

    return sendJson(res, 200, {
      ok: true,
      operationId: reservation.id,
      expiresAt: reservation.expires_at,
      preBindingTxHex: proved.preBindingTxHex,
      callFingerprint: proved.callFingerprint,
    });
  }

  async function handleReconcileTx(req: http.IncomingMessage, res: http.ServerResponse) {
    if (isRateLimited('claim', req)) return sendJson(res, 429, { error: 'Too many requests. Wait a minute.' });
    if (!deps.reservations) {
      return sendJson(res, 501, { error: 'Durable reservation store is not configured.' });
    }
    const body = await readJsonBody(req);
    const operationId = body.operationId;
    let txIdentifier = body.txIdentifier;
    const balancedTxHex = body.balancedTxHex;
    const label = body.label;
    const entitlementId = body.entitlementId;

    if (typeof operationId !== 'string' || !isUuid(operationId)) {
      return sendJson(res, 400, { error: 'operationId must be a UUID.' });
    }
    if (typeof txIdentifier !== 'string' && typeof balancedTxHex === 'string') {
      const inspected = inspectContractCallsFromTxHex(balancedTxHex, 'binding');
      txIdentifier = inspected.identifiers[0];
    }
    if (typeof txIdentifier !== 'string') {
      return sendJson(res, 400, { error: 'txIdentifier or balancedTxHex is required.' });
    }

    const result = await deps.reservations.reconcileTransaction({ operationId, txIdentifier });
    if (!result.ok || !result.reservation || !result.txHash) {
      return sendJson(res, result.statusCode, { ok: false, error: result.error });
    }

    const resv = result.reservation;
    if (resv.operation === 'register') {
      const existing = deps.rest.findCommitmentByHash
        ? await deps.rest.findCommitmentByHash(resv.campaign_id, resv.commitment_hex).catch(() => null)
        : null;
      let commitmentId = existing?.id;
      if (!commitmentId) {
        const inserted = await deps.rest.serviceInsert('beneficiary_commitments', {
          organization_id: resv.organization_id,
          campaign_id: resv.campaign_id,
          commitment: resv.commitment_hex,
          label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : null,
          status: 'registered',
          tx_id: result.txHash,
          contract_version: 'v2',
          contract_address: deps.contractAddress,
          claim_status: 'unclaimed',
        });
        commitmentId = inserted.id;
      } else {
        await deps.rest.servicePatch('beneficiary_commitments', commitmentId, {
          status: 'registered',
          tx_id: result.txHash,
        });
      }
      if (typeof entitlementId === 'string' && isUuid(entitlementId) && deps.rest.linkEntitlementToCommitment) {
        await deps.rest.linkEntitlementToCommitment(entitlementId, commitmentId, resv.commitment_hex, resv.campaign_id);
      }
      return sendJson(res, 200, {
        ok: true,
        idempotent: result.idempotent,
        id: commitmentId,
        txId: result.txHash,
        contractAddress: deps.contractAddress,
        contractVersion: 'v2',
      });
    }

    // operation === 'claim'
    if (deps.rest.findCommitmentByHash) {
      const match = await deps.rest.findCommitmentByHash(resv.campaign_id, resv.commitment_hex).catch(() => null);
      if (match?.id) {
        await deps.rest.servicePatch('beneficiary_commitments', match.id, {
          claim_status: 'claimed',
          claim_tx_id: result.txHash,
        });
        if (deps.rest.updateEntitlementStatusByCommitment) {
          await deps.rest.updateEntitlementStatusByCommitment(match.id, 'claim_confirmed').catch(() => undefined);
        }
      }
    }

    return sendJson(res, 200, {
      ok: true,
      idempotent: result.idempotent,
      txId: result.txHash,
      contractAddress: deps.contractAddress,
      contractVersion: 'v2',
      message: 'Claim verified on Midnight Preview and reconciled.',
    });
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
        const chain = deps.getBlockchainStatus?.() ?? { ready: true, status: 'ready' };
        const provingReady = deps.getProvingReady ? await deps.getProvingReady() : chain.ready;
        return sendJson(res, 200, {
          ok: true,
          network: deps.network,
          contractAddress: deps.contractAddress,
          contractVersion: 'v2',
          blockchainReady: chain.ready,
          provingReady,
          status: chain.status,
          ...(chain.lastError ? { lastError: chain.lastError } : {}),
        });
      }
      if (req.method === 'GET' && path === '/stats') {
        try {
          const counts = await deps.readCounts();
          return sendJson(res, 200, {
            network: deps.network,
            contractAddress: deps.contractAddress,
            contractVersion: 'v2',
            ...counts,
            checkedAt: new Date().toISOString(),
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Indexer unavailable.';
          return sendJson(res, 503, { error: sanitizeErrorMessage(msg) });
        }
      }
      if (req.method === 'POST' && path === '/register') return await handleRegister(req, res);
      if (req.method === 'POST' && path === '/register/prepare') return await handleRegisterPrepare(req, res);
      if (req.method === 'POST' && path === '/claim') return await handleClaim(req, res);
      if (req.method === 'POST' && path === '/claim/prepare') return await handleClaimPrepare(req, res);
      if (req.method === 'POST' && path === '/tx/reconcile') return await handleReconcileTx(req, res);
      if (req.method === 'POST' && path === '/entitlement/preview') {
        return await handleEntitlementPreview(req, res);
      }
      if (req.method === 'POST' && path === '/entitlement/acknowledge') {
        return await handleEntitlementAcknowledge(req, res);
      }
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
