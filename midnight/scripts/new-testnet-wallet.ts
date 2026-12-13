// Creates a brand-new TESTNET wallet for the public Midnight network and saves its
// secret seed in .env.<network>. Prints the address to fund from the faucet.
//
//   yarn new-wallet:preview
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import pino from 'pino';
import type { EnvironmentConfiguration } from '@midnightntwrk/testkit-js';
import { getConfig } from '../src/config.js';
import { buildWallet } from '../src/wallet.js';

const logger = pino({ level: 'warn' });
const config = getConfig();
if (config.networkId === 'undeployed') {
  throw new Error('Run this with MIDNIGHT_NETWORK=preview (use: yarn new-wallet:preview).');
}

const envFile = `.env.${config.networkId}`;
if (fs.existsSync(envFile)) {
  console.error(`${envFile} already exists, so a wallet was already created. Not overwriting it.`);
  console.error(`Open it to see your seed. Delete the file first only if you want a NEW wallet.`);
  process.exit(1);
}

const seed = randomBytes(32).toString('hex');
const envConfig: EnvironmentConfiguration = { walletNetworkId: config.networkId, ...config };
const wallet = await buildWallet(logger, envConfig, { kind: 'seed', value: seed });

const keystore: any = (wallet as any).unshieldedKeystore;
let address = '';
try {
  const raw = keystore.getBech32Address();
  address = typeof raw === 'string' ? raw : (raw.asString?.() ?? raw.toString());
} catch (error) {
  console.error('Could not read the address automatically:', error);
  console.error('Keystore members:', Object.getOwnPropertyNames(Object.getPrototypeOf(keystore)));
}

fs.writeFileSync(envFile, `MIDNIGHT_${config.networkId.toUpperCase()}_SEED=${seed}\n`, { mode: 0o600 });

console.log(`\nNetwork : ${config.networkId}`);
console.log(`Saved   : ${envFile}  (secret seed - never share or commit it)`);
console.log(`\nAddress to fund from the faucet:\n\n${address || '(see error above)'}\n`);
console.log(`Faucet  : ${config.faucet}\n`);
process.exit(0);
