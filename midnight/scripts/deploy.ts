// Deploys the eligibility contract to a Midnight network and records where it lives.
//
//   yarn deploy:preview
//
// Writes deployment.<network>.json with the contract address AND the NGO's organizer
// secret. That file is secret: it lets whoever holds it register beneficiaries.
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import pino from 'pino';
import { deployContract } from '@midnightntwrk/midnight-js-contracts';
import { waitForFunds, type EnvironmentConfiguration } from '@midnightntwrk/testkit-js';
import { getConfig } from '../src/config.js';
import { loadEnvFile, resolveSecret } from '../src/env.js';
import { buildWallet, syncWallet } from '../src/wallet.js';
import { buildProviders } from '../src/providers.js';
import { compiledEligibility, zkConfigPath } from '../contracts/index.js';

// @ts-expect-error WebSocket global assignment for apollo
globalThis.WebSocket = WebSocket;

const network = process.env['MIDNIGHT_NETWORK'] ?? 'local';
loadEnvFile(network);

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });
const config = getConfig();
const isRemote = network !== 'local';
const outFile = `deployment.${network}.json`;

if (fs.existsSync(outFile)) {
  console.error(`${outFile} already exists: a contract is already deployed for '${network}'.`);
  console.error('Delete that file only if you really want to deploy a second, separate contract.');
  process.exit(1);
}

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
try {
  await wallet.start(false);
  await syncWallet(logger, wallet.wallet, isRemote ? 60 * 60_000 : 10 * 60_000);

  if (isRemote) {
    // NIGHT -> DUST registration (DUST pays fees). Idempotent; can take a while on a public network.
    logger.info('Waiting for funds (this registers DUST and can take several minutes)...');
    const nightBalance = await waitForFunds(wallet.wallet, envConfig, false, wallet.unshieldedKeystore);
    logger.info(`Wallet NIGHT balance on '${network}': ${nightBalance}`);
  }

  const providers = buildProviders(wallet, zkConfigPath, config);
  const organizerSecret = new Uint8Array(randomBytes(32));

  logger.info('Deploying the contract (generating a zero-knowledge proof, this takes a minute)...');
  const deployed = await deployContract(providers, {
    compiledContract: compiledEligibility({ organizerSecret }),
    privateStateId: 'DisasterFundEligibilityState',
    initialPrivateState: {},
  } as any);

  const contractAddress = deployed.deployTxData.public.contractAddress;
  fs.writeFileSync(
    outFile,
    JSON.stringify(
      {
        network,
        contractAddress,
        organizerSecretHex: Buffer.from(organizerSecret).toString('hex'),
        deployedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );

  console.log(`\nDEPLOYED on '${network}'`);
  console.log(`Contract address: ${contractAddress}`);
  console.log(`Saved in ${outFile} (secret, do not share or commit)\n`);
} finally {
  await wallet.stop().catch(() => undefined);
}
process.exit(0);
