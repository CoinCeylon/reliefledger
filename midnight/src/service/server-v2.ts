// DisasterFund - Independent Midnight v2 privacy service (Midnight Preview testnet)
//
//   POST /register                (NGO staff, Supabase JWT) -> campaign-bound commitment + one-time claimCode
//   POST /claim                   (public beneficiary)     -> ZK proof of campaign-bound eligibility + nullifier
//   POST /distributions/from-claim (NGO staff, JWT)        -> link claimed record to physical aid distribution
//   GET  /stats                   (public)                 -> on-chain registered / claim counts
//   GET  /health                  (public)                 -> service & contract v2 health
//
// Run:  npm run serve:v2:preview
import http from 'node:http';
import fs from 'node:fs';
import { WebSocket } from 'ws';
import pino from 'pino';
import { submitCallTx } from '@midnightntwrk/midnight-js-contracts';
import { ContractState } from '@midnightntwrk/midnight-js-protocol/v9/compact-runtime';
import { waitForFunds, type EnvironmentConfiguration } from '@midnightntwrk/testkit-js';
import { getConfig } from '../config.js';
import { loadEnvFile, resolveSecret } from '../env.js';
import { buildWallet, syncWallet } from '../wallet.js';
import { buildProviders } from '../providers.js';
import { compiledEligibilityV2, ledger, pureCircuits, zkConfigPathV2 } from '../../contracts/v2.js';
import { createRest } from './supabase.js';
import { createV2ServiceHandler, toHex } from './v2-handler.js';

// @ts-expect-error WebSocket global assignment for apollo
globalThis.WebSocket = WebSocket;

const network = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
loadEnvFile(network);
const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });

const PRIVATE_STATE_ID = 'DisasterFundEligibilityV2State';
const PORT = Number(process.env['MIDNIGHT_SERVICE_PORT'] ?? 8788);
const ALLOWED_ORIGINS = (process.env['ALLOWED_ORIGINS'] ?? 'http://localhost:3000,http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const supa = {
  url: process.env['SUPABASE_URL'] ?? '',
  anonKey: process.env['SUPABASE_ANON_KEY'] ?? '',
  serviceKey: process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '',
};
const missing = Object.entries({
  SUPABASE_URL: supa.url,
  SUPABASE_ANON_KEY: supa.anonKey,
  SUPABASE_SERVICE_ROLE_KEY: supa.serviceKey,
})
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length) {
  console.error(`Missing settings in .env.${network}: ${missing.join(', ')}`);
  process.exit(1);
}
const rest = createRest(supa);

const deploymentFile = `deployment-v2.${network}.json`;
if (!fs.existsSync(deploymentFile)) {
  console.error(`${deploymentFile} not found. Run "npm run deploy:v2:${network}" first.`);
  process.exit(1);
}
const deployment = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));
const contractAddress: string = deployment.contractAddress;
const organizerSecret = new Uint8Array(Buffer.from(deployment.organizerSecretHex, 'hex'));

const config = getConfig();
const envConfig: EnvironmentConfiguration = {
  walletNetworkId: config.networkId,
  networkId: config.networkId,
  indexer: config.indexer,
  indexerWS: config.indexerWS,
  node: config.node,
  nodeWS: config.nodeWS,
  faucet: config.faucet,
  proofServer: config.proofServer,
};
const wallet = await buildWallet(logger, envConfig, resolveSecret(network));
await wallet.start(false);
await syncWallet(logger, wallet.wallet, 60 * 60_000);
await waitForFunds(wallet.wallet, envConfig, false, wallet.unshieldedKeystore);
const providers = buildProviders(wallet, zkConfigPathV2, config);
const scopedPrivateState = providers.privateStateProvider.forContract(contractAddress as any);
if ((await scopedPrivateState.get(PRIVATE_STATE_ID)) == null) {
  await scopedPrivateState.set(PRIVATE_STATE_ID, {});
}
logger.info(`Midnight v2 service ready. Contract ${contractAddress} on '${network}'.`);

const ngo = compiledEligibilityV2({ organizerSecret });

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

let countsCache: { at: number; value: { registered: number; claims: number } } | null = null;
async function readCountsFresh() {
  const read = await providers.publicDataProvider.queryContractState(contractAddress as any);
  if (!read) throw new Error('Contract state not found on the indexer.');
  const state = ledger(read.contractState.deserialize({ v9: ContractState } as any).data) as any;
  return { registered: Number(state.registeredCount), claims: Number(state.claimCount) };
}
async function readCounts() {
  if (countsCache && Date.now() - countsCache.at < 10_000) return countsCache.value;
  const value = await readCountsFresh();
  countsCache = { at: Date.now(), value };
  return value;
}

const txIdOf = (r: any): string => String(r?.public?.txId ?? r?.txId ?? '');

const supaRoot = supa.url.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

async function findCommitmentByHash(campaignId: string, commitmentHex: string) {
  const url = `${supaRoot}/rest/v1/beneficiary_commitments?campaign_id=eq.${encodeURIComponent(
    campaignId,
  )}&commitment=eq.${encodeURIComponent(commitmentHex)}&select=id,claim_status,status&limit=1`;
  const r = await fetch(url, {
    headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` },
  });
  if (!r.ok) return null;
  const rows = (await r.json()) as Array<{ id: string; claim_status?: string | null; status?: string | null }>;
  return rows[0] ?? null;
}

async function getCommitmentById(id: string) {
  const url = `${supaRoot}/rest/v1/beneficiary_commitments?id=eq.${encodeURIComponent(
    id,
  )}&select=id,campaign_id,organization_id,claim_status,distribution_id,contract_version,claim_tx_id&limit=1`;
  const r = await fetch(url, {
    headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` },
  });
  if (!r.ok) return null;
  const rows = (await r.json()) as Array<{
    id: string;
    campaign_id: string;
    organization_id: string;
    claim_status?: string | null;
    distribution_id?: string | null;
    contract_version?: string | null;
    claim_tx_id?: string | null;
  }>;
  return rows[0] ?? null;
}

async function linkClaimToExistingDistribution(commitmentId: string, distributionId: string) {
  const url = `${supaRoot}/rest/v1/rpc/link_claim_to_existing_distribution`;
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: supa.serviceKey,
      Authorization: `Bearer ${supa.serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_commitment_id: commitmentId,
      p_distribution_id: distributionId,
    }),
  });
  if (!r.ok) {
    return { ok: false, status: r.status, error: 'Database fulfillment check failed.' };
  }
  return (await r.json()) as {
    ok: boolean;
    status?: number;
    error?: string;
    distributionId?: string;
    claimStatus?: string;
  };
}

const handler = createV2ServiceHandler({
  network,
  contractAddress,
  allowedOrigins: ALLOWED_ORIGINS,
  logger: {
    info: (m) => logger.info(m),
    warn: (m) => logger.warn(m),
    error: (m) => logger.error(m),
  },
  computeCommitmentHex: (secret, campaignIdBytes) =>
    toHex(pureCircuits.commitmentOf(secret, campaignIdBytes) as Uint8Array),
  submitRegister: async (secret, campaignIdBytes) => {
    const commitment = pureCircuits.commitmentOf(secret, campaignIdBytes);
    const result = await serial(() =>
      submitCallTx(providers, {
        compiledContract: ngo,
        contractAddress,
        privateStateId: PRIVATE_STATE_ID,
        circuitId: 'registerBeneficiary',
        args: [commitment],
      } as any),
    );
    countsCache = null;
    return txIdOf(result);
  },
  submitClaim: async (secret, campaignIdBytes) => {
    const beneficiary = compiledEligibilityV2({ beneficiarySecret: secret, campaignIdBytes });
    const result = await serial(() =>
      submitCallTx(providers, {
        compiledContract: beneficiary,
        contractAddress,
        privateStateId: PRIVATE_STATE_ID,
        circuitId: 'claimAid',
        args: [campaignIdBytes],
      } as any),
    );
    countsCache = null;
    return txIdOf(result);
  },
  readCounts,
  trustProxy: process.env['TRUST_PROXY'] === 'true',
  rest: {
    ...rest,
    findCommitmentByHash,
    getCommitmentById,
    linkClaimToExistingDistribution,
  },
});

const server = http.createServer(handler);
server.listen(PORT, () => logger.info(`Midnight v2 service on http://localhost:${PORT}`));
