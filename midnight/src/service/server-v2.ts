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

async function linkEntitlementToCommitment(
  entitlementId: string,
  commitmentId: string,
  commitmentHex: string,
  campaignId: string,
) {
  await fetch(
    `${supaRoot}/rest/v1/beneficiary_entitlements?id=eq.${encodeURIComponent(entitlementId)}&campaign_id=eq.${encodeURIComponent(campaignId)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: supa.serviceKey,
        Authorization: `Bearer ${supa.serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        commitment_id: commitmentId,
        commitment_hash: commitmentHex,
        status: 'awaiting_claim',
        updated_at: new Date().toISOString(),
      }),
    },
  );
}

async function updateEntitlementStatusByCommitment(commitmentId: string, status: string) {
  await fetch(
    `${supaRoot}/rest/v1/beneficiary_entitlements?commitment_id=eq.${encodeURIComponent(commitmentId)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: supa.serviceKey,
        Authorization: `Bearer ${supa.serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
    },
  );
}

async function getEntitlementPreviewByCommitment(campaignId: string, commitmentHex: string) {
  const cRes = await fetch(
    `${supaRoot}/rest/v1/beneficiary_commitments?campaign_id=eq.${encodeURIComponent(
      campaignId,
    )}&commitment=eq.${encodeURIComponent(commitmentHex)}&select=id,status,claim_status,claim_tx_id,distribution_id&limit=1`,
    { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
  );
  if (!cRes.ok) return null;
  const cRows = (await cRes.json()) as Array<any>;
  const cRow = cRows[0];
  if (!cRow) return null;

  const [campRes, entRes] = await Promise.all([
    fetch(
      `${supaRoot}/rest/v1/campaigns?id=eq.${encodeURIComponent(campaignId)}&select=id,name,organizations(name)&limit=1`,
      { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
    ),
    fetch(
      `${supaRoot}/rest/v1/beneficiary_entitlements?commitment_id=eq.${encodeURIComponent(cRow.id)}&select=*&limit=1`,
      { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
    ),
  ]);
  const campRows = campRes.ok ? ((await campRes.json()) as Array<any>) : [];
  const entRows = entRes.ok ? ((await entRes.json()) as Array<any>) : [];
  const camp = campRows[0];
  const ent = entRows[0];

  let handoff: Record<string, unknown> | null = null;
  let acknowledgement: Record<string, unknown> | null = null;

  if (cRow.distribution_id) {
    const [distRes, itemsRes] = await Promise.all([
      fetch(
        `${supaRoot}/rest/v1/distributions?id=eq.${encodeURIComponent(cRow.distribution_id)}&select=id,description,quantity,distribution_date,evidence_reference,discrepancy_reason&limit=1`,
        { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
      ),
      fetch(
        `${supaRoot}/rest/v1/distribution_items?distribution_id=eq.${encodeURIComponent(cRow.distribution_id)}&select=item_name,unit,assigned_quantity,delivered_quantity`,
        { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
      ),
    ]);
    const dRows = distRes.ok ? ((await distRes.json()) as Array<any>) : [];
    const iRows = itemsRes.ok ? ((await itemsRes.json()) as Array<any>) : [];
    if (dRows[0]) {
      handoff = {
        distributionId: dRows[0].id,
        description: dRows[0].description,
        quantity: Number(dRows[0].quantity),
        distributionDate: dRows[0].distribution_date,
        evidenceReference: dRows[0].evidence_reference ?? null,
        discrepancyReason: dRows[0].discrepancy_reason ?? null,
        items: iRows.map((it) => ({
          itemName: it.item_name,
          unit: it.unit,
          assignedQuantity: Number(it.assigned_quantity),
          deliveredQuantity: Number(it.delivered_quantity),
        })),
      };
    }
  }

  if (ent?.id) {
    const ackRes = await fetch(
      `${supaRoot}/rest/v1/beneficiary_acknowledgements?entitlement_id=eq.${encodeURIComponent(ent.id)}&select=*&limit=1`,
      { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
    );
    const ackRows = ackRes.ok ? ((await ackRes.json()) as Array<any>) : [];
    if (ackRows[0]) {
      acknowledgement = {
        id: ackRows[0].id,
        outcome: ackRows[0].outcome,
        receivedItems: ackRows[0].received_items,
        privateNote: ackRows[0].private_note ?? null,
        createdAt: ackRows[0].created_at,
      };
    }
  }

  return {
    campaignId,
    campaignName: camp?.name || 'Relief Campaign',
    organizationName: camp?.organizations?.name || 'Relief Organization',
    commitmentId: cRow.id,
    registrationStatus: cRow.status,
    claimStatus: cRow.claim_status || 'unclaimed',
    claimTxId: cRow.claim_tx_id ?? null,
    distributionId: cRow.distribution_id ?? null,
    entitlementId: ent?.id ?? null,
    entitlementStatus: ent?.status ?? (cRow.claim_status === 'claimed' ? 'claim_confirmed' : 'awaiting_claim'),
    packageName: ent?.package_name ?? 'Assigned Aid Entitlement',
    items: Array.isArray(ent?.items_snapshot) ? ent.items_snapshot : [],
    collectionLocation: ent?.collection_location ?? null,
    collectionInstructions: ent?.collection_instructions ?? null,
    collectionPeriod: ent?.collection_period ?? null,
    handoff,
    acknowledgement,
  };
}

async function submitBeneficiaryAcknowledgement(input: {
  entitlementId: string;
  distributionId: string;
  campaignId: string;
  outcome: 'acknowledged' | 'discrepancy_reported';
  receivedItems: unknown[];
  privateNote?: string | null;
}) {
  const existingRes = await fetch(
    `${supaRoot}/rest/v1/beneficiary_acknowledgements?entitlement_id=eq.${encodeURIComponent(input.entitlementId)}&select=*&limit=1`,
    { headers: { apikey: supa.serviceKey, Authorization: `Bearer ${supa.serviceKey}` } },
  );
  const existing = existingRes.ok ? ((await existingRes.json()) as Array<any>) : [];
  if (existing[0]) {
    return { ok: true, idempotent: true, acknowledgement: existing[0] };
  }

  const insRes = await fetch(`${supaRoot}/rest/v1/beneficiary_acknowledgements`, {
    method: 'POST',
    headers: {
      apikey: supa.serviceKey,
      Authorization: `Bearer ${supa.serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      entitlement_id: input.entitlementId,
      distribution_id: input.distributionId,
      campaign_id: input.campaignId,
      outcome: input.outcome,
      received_items: input.receivedItems,
      private_note: input.privateNote || null,
    }),
  });
  if (!insRes.ok) {
    return { ok: false, error: 'Failed to record receipt acknowledgement.' };
  }
  const inserted = (await insRes.json()) as Array<any>;
  const nextStatus = input.outcome === 'acknowledged' ? 'receipt_acknowledged' : 'discrepancy_reported';
  await fetch(
    `${supaRoot}/rest/v1/beneficiary_entitlements?id=eq.${encodeURIComponent(input.entitlementId)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: supa.serviceKey,
        Authorization: `Bearer ${supa.serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: nextStatus, updated_at: new Date().toISOString() }),
    },
  );
  return { ok: true, idempotent: false, acknowledgement: inserted[0] };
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
    linkEntitlementToCommitment,
    updateEntitlementStatusByCommitment,
    getEntitlementPreviewByCommitment,
    submitBeneficiaryAcknowledgement,
  },
});

const server = http.createServer(handler);
server.listen(PORT, () => logger.info(`Midnight v2 service on http://localhost:${PORT}`));
