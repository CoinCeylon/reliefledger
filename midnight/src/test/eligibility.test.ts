import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WebSocket } from 'ws';
import { createHash, randomBytes } from 'node:crypto';
import { deployContract, submitCallTx } from '@midnightntwrk/midnight-js-contracts';
import { ContractState, type ContractAddress } from '@midnightntwrk/midnight-js-protocol/v9/compact-runtime';
import { type EnvironmentConfiguration, waitForFunds } from '@midnightntwrk/testkit-js';
import pino from 'pino';

import { getConfig } from '../config.js';
import { loadEnvFile, resolveSecret } from '../env.js';
import { type MidnightWalletProvider, syncWallet, buildWallet } from '../wallet.js';
import { buildProviders, type EligibilityProviders } from '../providers.js';
import { compiledEligibility, ledger, pureCircuits, zkConfigPath } from '../../contracts/index.js';

// Required for GraphQL subscriptions in Node.js
// @ts-expect-error WebSocket global assignment for apollo
globalThis.WebSocket = WebSocket;

process.on('unhandledRejection', (reason) => console.error('UNHANDLED REJECTION:', reason));

const network = process.env['MIDNIGHT_NETWORK'] ?? 'local';
loadEnvFile(network);
const isRemote = network !== 'local';
const PRIVATE_STATE_ID = 'DisasterFundEligibilityState';
const TEST_TIMEOUT = (isRemote ? 30 : 10) * 60_000;

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });

const secret32 = () => new Uint8Array(randomBytes(32));
// A campaign UUID becomes a 32-byte id by hashing it.
const campaignId = (uuid: string) => new Uint8Array(createHash('sha256').update(uuid).digest());

describe(`DisasterFund private eligibility (${network})`, () => {
  let wallet: MidnightWalletProvider;
  let providers: EligibilityProviders;
  let contractAddress: ContractAddress;

  const config = getConfig();

  // Secrets: each actor holds their own. None of this goes on-chain.
  const ngoSecret = secret32();
  const aliceCode = secret32(); // registered beneficiary
  const bobCode = secret32(); // registered beneficiary
  const malloryCode = secret32(); // NOT registered

  const ngo = compiledEligibility({ organizerSecret: ngoSecret });
  const alice = compiledEligibility({ beneficiarySecret: aliceCode });
  const bob = compiledEligibility({ beneficiarySecret: bobCode });
  const mallory = compiledEligibility({ beneficiarySecret: malloryCode, organizerSecret: malloryCode });

  const floodRelief = campaignId('11111111-1111-4111-8111-111111111111');
  const landslideAid = campaignId('22222222-2222-4222-8222-222222222222');

  async function publicState() {
    const read = await providers.publicDataProvider.queryContractState(contractAddress);
    expect(read).not.toBeNull();
    return ledger(read!.contractState.deserialize({ v9: ContractState }).data) as any;
  }

  const call = (compiledContract: any, circuitId: string, args: unknown[]) =>
    submitCallTx(providers, {
      compiledContract,
      contractAddress,
      privateStateId: PRIVATE_STATE_ID,
      circuitId,
      args,
    } as any);

  beforeAll(async () => {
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
    wallet = await buildWallet(logger, envConfig, resolveSecret(network));
    await wallet.start(false);
    await syncWallet(logger, wallet.wallet, (isRemote ? 60 : 10) * 60_000);
    if (isRemote) {
      const nightBalance = await waitForFunds(wallet.wallet, envConfig, false, wallet.unshieldedKeystore);
      logger.info(`Wallet NIGHT balance on '${network}': ${nightBalance}`);
    }
    providers = buildProviders(wallet, zkConfigPath, config);
    logger.info('Providers ready.');
  }, (isRemote ? 90 : 15) * 60_000);

  afterAll(async () => {
    if (wallet) await wallet.stop();
  });

  it('deploys the contract with the NGO as organizer', async () => {
    const deployed = await deployContract(providers, {
      compiledContract: ngo,
      privateStateId: PRIVATE_STATE_ID,
      initialPrivateState: {},
    } as any);
    contractAddress = deployed.deployTxData.public.contractAddress;
    logger.info(`Contract deployed at: ${contractAddress}`);

    const state = await publicState();
    expect(Number(state.registeredCount)).toBe(0);
    expect(Number(state.claimCount)).toBe(0);
  }, TEST_TIMEOUT);

  it('lets the NGO register beneficiaries by anonymous commitment', async () => {
    await call(ngo, 'registerBeneficiary', [pureCircuits.commitmentOf(aliceCode)]);
    await call(ngo, 'registerBeneficiary', [pureCircuits.commitmentOf(bobCode)]);
    const state = await publicState();
    expect(Number(state.registeredCount)).toBe(2);
  }, TEST_TIMEOUT);

  it('rejects registration by someone who is not the NGO', async () => {
    await expect(
      call(mallory, 'registerBeneficiary', [pureCircuits.commitmentOf(malloryCode)]),
    ).rejects.toThrow();
    const state = await publicState();
    expect(Number(state.registeredCount)).toBe(2);
  }, TEST_TIMEOUT);

  it('lets a registered beneficiary claim aid without revealing who they are', async () => {
    await call(alice, 'claimAid', [floodRelief]);
    const state = await publicState();
    expect(Number(state.claimCount)).toBe(1);
  }, TEST_TIMEOUT);

  it('rejects a second claim by the same beneficiary for the same campaign', async () => {
    await expect(call(alice, 'claimAid', [floodRelief])).rejects.toThrow();
    const state = await publicState();
    expect(Number(state.claimCount)).toBe(1);
  }, TEST_TIMEOUT);

  it('allows the same beneficiary to claim from a different campaign', async () => {
    await call(alice, 'claimAid', [landslideAid]);
    const state = await publicState();
    expect(Number(state.claimCount)).toBe(2);
  }, TEST_TIMEOUT);

  it('rejects someone who is not registered', async () => {
    await expect(call(mallory, 'claimAid', [floodRelief])).rejects.toThrow();
    const state = await publicState();
    expect(Number(state.claimCount)).toBe(2);
  }, TEST_TIMEOUT);

  it('lets another registered beneficiary claim the same campaign', async () => {
    await call(bob, 'claimAid', [floodRelief]);
    const state = await publicState();
    expect(Number(state.claimCount)).toBe(3);
  }, TEST_TIMEOUT);
});
