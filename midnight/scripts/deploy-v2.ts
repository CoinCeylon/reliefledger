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
import { compiledEligibilityV2, zkConfigPathV2 } from '../contracts/v2.js';

// @ts-expect-error WebSocket global assignment for apollo
globalThis.WebSocket = WebSocket;

const network = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
loadEnvFile(network);

const logger = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  transport: { target: 'pino-pretty' },
});
const config = getConfig();
const isRemote = network !== 'local';
const outFile = `deployment-v2.${network}.json`;

if (fs.existsSync(outFile)) {
  console.error(`${outFile} already exists for '${network}'.`);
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
    logger.info('Waiting for tNIGHT & registering tDUST...');
    const nightBalance = await waitForFunds(
      wallet.wallet,
      envConfig,
      false,
      wallet.unshieldedKeystore,
    );
    logger.info(`Wallet NIGHT balance on '${network}': ${nightBalance}`);
  }

  const providers = buildProviders(wallet, zkConfigPathV2, config);
  const organizerSecret = new Uint8Array(randomBytes(32));

  logger.info('Deploying DisasterFund v2 (campaign-bound) contract...');
  const deployed = await deployContract(providers, {
    compiledContract: compiledEligibilityV2({ organizerSecret }),
    privateStateId: 'DisasterFundEligibilityV2State',
    initialPrivateState: {},
  } as any);

  const txData = deployed.deployTxData.public as {
    contractAddress: string;
    txId?: string;
    blockHeight?: number | null;
  };

  fs.writeFileSync(
    outFile,
    JSON.stringify(
      {
        version: 'v2',
        network,
        contractAddress: txData.contractAddress,
        deployTxId: txData.txId ?? null,
        blockHeight: txData.blockHeight ?? null,
        organizerSecretHex: Buffer.from(organizerSecret).toString('hex'),
        deployedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );

  console.log(`\nDEPLOYED v2 on '${network}'`);
  console.log(`Contract address: ${txData.contractAddress}`);
  console.log(`Deploy txId:      ${txData.txId ?? 'unknown'}`);
  console.log(`Saved in ${outFile} (secret, do not share or commit)\n`);
} finally {
  await wallet.stop().catch(() => undefined);
}
process.exit(0);
