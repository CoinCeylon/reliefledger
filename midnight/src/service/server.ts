// DisasterFund - Midnight privacy service (runs on the public Midnight Preview testnet)
//
//   POST /register   (NGO staff, Supabase login token)
//        body: { campaignId }
//        -> makes a secret claim code, puts only its anonymous commitment on Midnight,
//           returns the claim code ONCE. The code is never stored here.
//   POST /claim      (a beneficiary, no login - the claim code IS the credential)
//        body: { campaignId, claimCode }
//        -> builds a zero-knowledge proof "I am registered and have not claimed this
//           campaign yet" and sends it to Midnight. Nobody can tell WHICH beneficiary.
//   GET  /stats      (public)  -> how many registered / how many private claims (read from chain)
//   GET  /health
//
// Run:  yarn serve:preview     (needs the proof server: yarn proof:up)
import http from 'node:http';
import fs from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { WebSocket } from 'ws';
import pino from 'pino';
import { submitCallTx } from '@midnightntwrk/midnight-js-contracts';
import { ContractState } from '@midnightntwrk/midnight-js-protocol/v9/compact-runtime';
import { waitForFunds, type EnvironmentConfiguration } from '@midnightntwrk/testkit-js';
import { getConfig } from '../config.js';
import { loadEnvFile, resolveSecret } from '../env.js';
import { buildWallet, syncWallet } from '../wallet.js';
import { buildProviders } from '../providers.js';
import { compiledEligibility, ledger, pureCircuits, zkConfigPath } from '../../contracts/index.js';
import { createRest, isUuid, HttpError } from './supabase.js';

// @ts-expect-error WebSocket global assignment for apollo
globalThis.WebSocket = WebSocket;

const network = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
loadEnvFile(network);
const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });

const PRIVATE_STATE_ID = 'DisasterFundEligibilityState';
const PORT = Number(process.env['MIDNIGHT_SERVICE_PORT'] ?? 8788);
const ALLOWED_ORIGINS = (process.env['ALLOWED_ORIGINS'] ?? 'http://localhost:3000,http://localhost:5173')
  .split(',').map((s) => s.trim()).filter(Boolean);

const supa = {
  url: process.env['SUPABASE_URL'] ?? '',
  anonKey: process.env['SUPABASE_ANON_KEY'] ?? '',
  serviceKey: process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
};
const missing = Object.entries({ SUPABASE_URL: supa.url, SUPABASE_ANON_KEY: supa.anonKey, SUPABASE_SERVICE_ROLE_KEY: supa.serviceKey })
  .filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`Missing settings in .env.${network}: ${missing.join(', ')}`);
  process.exit(1);
}
const rest = createRest(supa);

const deploymentFile = `deployment.${network}.json`;
if (!fs.existsSync(deploymentFile)) {
  console.error(`${deploymentFile} not found. Run "yarn deploy:${network}" first.`);
  process.exit(1);
}
const deployment = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));
const contractAddress: string = deployment.contractAddress;
const organizerSecret = new Uint8Array(Buffer.from(deployment.organizerSecretHex, 'hex'));

// ---- start the wallet + providers once -------------------------------------
const config = getConfig();
const envConfig: EnvironmentConfiguration = {
  walletNetworkId: config.networkId, networkId: config.networkId,
  indexer: config.indexer, indexerWS: config.indexerWS,
  node: config.node, nodeWS: config.nodeWS,
  faucet: config.faucet, proofServer: config.proofServer,
};
const wallet = await buildWallet(logger, envConfig, resolveSecret(network));
await wallet.start(false);
await syncWallet(logger, wallet.wallet, 60 * 60_000);
await waitForFunds(wallet.wallet, envConfig, false, wallet.unshieldedKeystore);
const providers = buildProviders(wallet, zkConfigPath, config);
logger.info(`Midnight service ready. Contract ${contractAddress} on '${network}'.`);

const ngo = compiledEligibility({ organizerSecret });

// One transaction at a time: the wallet cannot safely build two at once.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

const campaignHash = (uuid: string) => new Uint8Array(createHash('sha256').update(uuid.toLowerCase()).digest());
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const formatCode = (h: string) => h.match(/.{1,8}/g)!.join('-').toUpperCase();
function parseCode(input: unknown): Uint8Array | null {
  if (typeof input !== 'string') return null;
  const clean = input.replace(/[^0-9a-fA-F]/g, '');
  return clean.length === 64 ? new Uint8Array(Buffer.from(clean, 'hex')) : null;
}

let countsCache: { at: number; value: { registered: number; claims: number } } | null = null;
async function readCounts() {
  if (countsCache && Date.now() - countsCache.at < 10_000) return countsCache.value;
  const value = await readCountsFresh();
  countsCache = { at: Date.now(), value };
  return value;
}
async function readCountsFresh() {
  const read = await providers.publicDataProvider.queryContractState(contractAddress as any);
  if (!read) throw new HttpError(502, 'Contract state not found on the indexer.');
  const state = ledger(read.contractState.deserialize({ v9: ContractState } as any).data) as any;
  return { registered: Number(state.registeredCount), claims: Number(state.claimCount) };
}

const txIdOf = (r: any): string => String(r?.public?.txId ?? r?.txId ?? '');

// ---- HTTP ---------------------------------------------------------------------
function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
function readJson(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 10_000) { reject(new HttpError(413, 'Request body too large.')); req.destroy(); }
    });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new HttpError(400, 'Body must be valid JSON.')); } });
    req.on('error', reject);
  });
}

// Tiny per-IP limiter for the unauthenticated /claim route.
const hits = new Map<string, number[]>();
function rateLimited(ip: string, max = 6, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > max;
}

async function handleRegister(req: http.IncomingMessage, res: http.ServerResponse) {
  const auth = req.headers.authorization ?? '';
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!jwt) return send(res, 401, { error: 'Sign in first.' });

  const { campaignId, label } = await readJson(req);
  if (!isUuid(campaignId)) return send(res, 400, { error: 'campaignId must be a UUID.' });

  const campaign = await rest.serviceGetCampaign(campaignId);
  if (!campaign) return send(res, 404, { error: 'Campaign not found.' });
  let member = false;
  try { member = await rest.userIsOrgMember(campaign.organization_id, jwt); }
  catch (e: any) { if (e.status === 401 || e.status === 403) return send(res, 401, { error: 'Your session is not valid. Sign in again.' }); throw e; }
  if (!member) return send(res, 403, { error: 'Only members of this campaign\'s organisation can register beneficiaries.' });

  const secret = new Uint8Array(randomBytes(32));
  const commitment = hex(pureCircuits.commitmentOf(secret) as Uint8Array);
  const row = await rest.serviceInsert('beneficiary_commitments', {
    organization_id: campaign.organization_id,
    campaign_id: campaignId,
    commitment,
    label: typeof label === 'string' ? label.slice(0, 80) : null,
    status: 'pending',
  });

  try {
    const result = await serial(() =>
      submitCallTx(providers, {
        compiledContract: ngo, contractAddress, privateStateId: PRIVATE_STATE_ID,
        circuitId: 'registerBeneficiary', args: [pureCircuits.commitmentOf(secret)],
      } as any),
    );
    countsCache = null;
    await rest.servicePatch('beneficiary_commitments', row.id, { status: 'registered', tx_id: txIdOf(result) });
    // The claim code is returned exactly once and is not kept anywhere on the server.
    return send(res, 201, { id: row.id, claimCode: formatCode(hex(secret)), txId: txIdOf(result) });
  } catch (e: any) {
    await rest.servicePatch('beneficiary_commitments', row.id, { status: 'failed' }).catch(() => undefined);
    logger.error(`register failed: ${e?.message}`);
    return send(res, 502, { error: `Midnight rejected the registration: ${e?.message ?? e}` });
  }
}

async function handleClaim(req: http.IncomingMessage, res: http.ServerResponse) {
  const ip = req.socket.remoteAddress ?? 'unknown';
  if (rateLimited(ip)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });

  const { campaignId, claimCode } = await readJson(req);
  if (!isUuid(campaignId)) return send(res, 400, { error: 'campaignId must be a UUID.' });
  const secret = parseCode(claimCode);
  if (!secret) return send(res, 400, { error: 'The claim code must be 64 hex characters (dashes allowed).' });

  const campaign = await rest.serviceGetCampaign(campaignId);
  if (!campaign || campaign.is_published !== true) return send(res, 404, { error: 'Campaign not found.' });

  const beneficiary = compiledEligibility({ beneficiarySecret: secret });
  try {
    const result = await serial(() =>
      submitCallTx(providers, {
        compiledContract: beneficiary, contractAddress, privateStateId: PRIVATE_STATE_ID,
        circuitId: 'claimAid', args: [campaignHash(campaignId)],
      } as any),
    );
    countsCache = null;
    return send(res, 201, { ok: true, txId: txIdOf(result), message: 'Claim accepted. Midnight verified eligibility without learning who you are.' });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    logger.warn(`claim rejected: ${msg}`);
    if (/already|nullifier|spent|claimed/i.test(msg)) return send(res, 409, { error: 'This claim code has already claimed aid for this campaign.' });
    if (/not registered|not a member|not eligible|merkle|path/i.test(msg)) return send(res, 403, { error: 'This claim code is not registered.' });
    return send(res, 502, { error: `Midnight could not process the claim right now: ${msg.slice(0, 300)}` });
  }
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  try {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, network, contractAddress });
    if (req.method === 'GET' && path === '/stats') return send(res, 200, { network, contractAddress, ...(await readCounts()), checkedAt: new Date().toISOString() });
    if (req.method === 'POST' && path === '/register') return await handleRegister(req, res);
    if (req.method === 'POST' && path === '/claim') return await handleClaim(req, res);
    return send(res, 404, { error: 'Not found.' });
  } catch (e: any) {
    logger.error(`Request failed: ${e?.message}`);
    return send(res, e instanceof HttpError ? e.status : 500, { error: e?.message ?? 'Unexpected error.' });
  }
});
server.listen(PORT, () => logger.info(`Midnight service on http://localhost:${PORT}`));
