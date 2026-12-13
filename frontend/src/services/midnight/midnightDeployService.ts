import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
import { CompiledContract } from '@midnightntwrk/compact-js';
import * as compactRuntime from '@midnightntwrk/compact-runtime';
import { Transaction } from '@midnightntwrk/midnight-js-protocol/v9';
import {
  deployContract,
  findDeployedContract,
} from '@midnightntwrk/midnight-js-contracts';
import { FetchZkConfigProvider } from '@midnightntwrk/midnight-js-fetch-zk-config-provider';
import { httpClientProofProvider } from '@midnightntwrk/midnight-js-http-client-proof-provider';
import { indexerPublicDataProvider } from '@midnightntwrk/midnight-js-indexer-public-data-provider';
import {
  createMidnightProviderFromHandlers,
  createWalletProviderFromHandlers,
  type PrivateStateId,
  type PrivateStateProvider,
} from '@midnightntwrk/midnight-js-types';
import { Contract, type Witnesses } from './managed/eligibility/contract/index.js';
import { getBrowserProofServerUrl } from './midnightEligibilityService';

export interface EligibilityPrivateState {
  organizerSecret: Uint8Array;
  secret: Uint8Array;
  zoneCode: Uint8Array;
  tier: bigint;
  credentialDigest: Uint8Array;
}

export interface MidnightDeploymentResult {
  network: 'preview';
  contractAddress: string;
  txId: string;
  blockHeight: number | null;
  status: string;
}

export interface MidnightOnChainClaimResult {
  network: 'preview';
  contractAddress: string;
  txId: string;
  blockHeight: number | null;
  nullifierHex: string;
  proofReference: string;
}

const BYTES_32 = new compactRuntime.CompactTypeBytes(32);
const UINT_8 = new compactRuntime.CompactTypeUnsignedInteger(255n, 1);

const ZONE_COMMITMENT_DESCRIPTOR = {
  alignment: () => BYTES_32.alignment().concat(BYTES_32.alignment()),
  fromValue: (v: compactRuntime.AlignedValue['value']) => [
    BYTES_32.fromValue(v),
    BYTES_32.fromValue(v),
  ],
  toValue: (v: [Uint8Array, Uint8Array]) =>
    BYTES_32.toValue(v[0]).concat(BYTES_32.toValue(v[1])),
};

const CREDENTIAL_DESCRIPTOR = {
  alignment: () =>
    BYTES_32.alignment().concat(
      BYTES_32.alignment().concat(BYTES_32.alignment().concat(UINT_8.alignment())),
    ),
  fromValue: (v: compactRuntime.AlignedValue['value']) => [
    BYTES_32.fromValue(v),
    BYTES_32.fromValue(v),
    BYTES_32.fromValue(v),
    UINT_8.fromValue(v),
  ],
  toValue: (v: [Uint8Array, Uint8Array, Uint8Array, bigint]) =>
    BYTES_32.toValue(v[0]).concat(
      BYTES_32.toValue(v[1]).concat(BYTES_32.toValue(v[2]).concat(UINT_8.toValue(v[3]))),
    ),
};

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function sha256Bytes32(label: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(label);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return new Uint8Array(digest);
}

const browserWitnesses: Witnesses<EligibilityPrivateState> = {
  organizerSecret(ctx) {
    return [ctx.privateState, ctx.privateState.organizerSecret];
  },
  beneficiarySecret(ctx) {
    return [ctx.privateState, ctx.privateState.secret];
  },
  beneficiaryZoneCode(ctx) {
    return [ctx.privateState, ctx.privateState.zoneCode];
  },
  beneficiaryTier(ctx) {
    return [ctx.privateState, ctx.privateState.tier];
  },
  credentialDigest(ctx) {
    return [ctx.privateState, ctx.privateState.credentialDigest];
  },
};

function createBrowserMemoryPrivateStateProvider<
  PSI extends PrivateStateId = PrivateStateId,
  PS = EligibilityPrivateState,
>(): PrivateStateProvider<PSI, PS> {
  const statesByContract = new Map<string, Map<string, PS>>();
  const signingKeys = new Map<string, compactRuntime.SigningKey>();

  const getMap = (addr: string) => {
    const key = addr.toLowerCase();
    let map = statesByContract.get(key);
    if (!map) {
      map = new Map<string, PS>();
      statesByContract.set(key, map);
    }
    return map;
  };

  return {
    forContract(contractAddress) {
      const addr = contractAddress.toLowerCase();
      return {
        contractAddress: addr,
        async set(privateStateId, state) {
          getMap(addr).set(String(privateStateId), state);
        },
        async get(privateStateId) {
          return getMap(addr).get(String(privateStateId)) ?? null;
        },
        async remove(privateStateId) {
          getMap(addr).delete(String(privateStateId));
        },
        async clear() {
          getMap(addr).clear();
        },
        async setSigningKey(_signingKey: compactRuntime.SigningKey) {
          signingKeys.set(addr, _signingKey);
        },
        async getSigningKey() {
          return signingKeys.get(addr) ?? null;
        },
        async removeSigningKey() {
          signingKeys.delete(addr);
        },
        async exportPrivateStates() {
          throw new Error('Private state export disabled for security.');
        },
        async importPrivateStates() {
          throw new Error('Private state import disabled for security.');
        },
      };
    },
    async clearAll() {
      statesByContract.clear();
    },
    async setSigningKey(address, signingKey) {
      signingKeys.set(address.toLowerCase(), signingKey);
    },
    async getSigningKey(address) {
      return signingKeys.get(address.toLowerCase()) ?? null;
    },
    async removeSigningKey(address) {
      signingKeys.delete(address.toLowerCase());
    },
    async clearSigningKeys() {
      signingKeys.clear();
    },
    async exportSigningKeys() {
      throw new Error('Signing key export disabled for security.');
    },
    async importSigningKeys() {
      throw new Error('Signing key import disabled for security.');
    },
  };
}

async function createBrowserMidnightProviders(
  connectedApi: ConnectedAPI,
  onProgress?: (step: string) => void,
) {
  onProgress?.('Reading Lace Preview configuration & shielded keys...');
  const [config, shielded] = await Promise.all([
    connectedApi.getConfiguration(),
    connectedApi.getShieldedAddresses(),
  ]);

  if (String(config.networkId || '').toLowerCase() !== 'preview') {
    throw new Error(`Expected Midnight Preview network, got "${config.networkId}".`);
  }

  const zkBaseUrl = `${window.location.origin}/midnight/eligibility`;
  const zkConfigProvider = new FetchZkConfigProvider(zkBaseUrl, {
    fetchFunc: window.fetch.bind(window) as never,
  });
  const baseProofProvider = httpClientProofProvider(
    getBrowserProofServerUrl(),
    zkConfigProvider as never,
  );
  const proofProvider = {
    ...baseProofProvider,
    supportedEras: baseProofProvider.supportedEras,
    async proveTx(unprovenTx: any, proveTxConfig?: any) {
      onProgress?.('Generating local ZK proof via Proof Server (localhost:6300)...');
      const res = await baseProofProvider.proveTx(unprovenTx, proveTxConfig);
      onProgress?.('Local ZK proof generated. Opening Lace for balancing & approval...');
      return res;
    },
  };
  const publicDataProvider = indexerPublicDataProvider(
    config.indexerUri,
    config.indexerWsUri,
  );
  const privateStateProvider = createBrowserMemoryPrivateStateProvider();

  const walletProvider = createWalletProviderFromHandlers({
    v8: undefined,
    v9: async (tx) => {
      onProgress?.('Waiting for Lace wallet approval (balanceUnsealedTransaction)...');
      const serialized = tx.serialize();
      const balanced = await connectedApi.balanceUnsealedTransaction(bytesToHex(serialized));
      onProgress?.('Transaction balanced & approved in Lace. Submitting to Preview...');
      return hexToBytes(balanced.tx);
    },
    getCoinPublicKey: () => shielded.shieldedCoinPublicKey,
    getEncryptionPublicKey: () => shielded.shieldedEncryptionPublicKey,
  });

  const midnightProvider = createMidnightProviderFromHandlers({
    v8: undefined,
    v9: async (tx) => {
      const serialized = tx.serialize();
      const ledgerTx = Transaction.deserialize('signature', 'proof', 'binding', serialized);
      const txId = String(ledgerTx.identifiers()[0] || ledgerTx.transactionHash());
      onProgress?.(`Submitting tx ${txId.slice(0, 16)}... via Lace`);
      await connectedApi.submitTransaction(bytesToHex(serialized));
      onProgress?.(`Submitted tx ${txId} — waiting for Preview indexer confirmation...`);
      return txId;
    },
  });

  return {
    config: {
      networkId: 'preview',
      ttlSeconds: 300,
    },
    privateStateProvider,
    publicDataProvider,
    zkConfigProvider,
    proofProvider,
    walletProvider,
    midnightProvider,
  };
}

function getCompiledEligibilityContract() {
  return CompiledContract.make('eligibility', Contract as never).pipe(
    CompiledContract.withWitnesses(browserWitnesses as never),
    CompiledContract.withCompiledFileAssets('/midnight/eligibility'),
  );
}

/**
 * Deploys `eligibility.compact` to Midnight Preview using Lace + local Proof Server (`localhost:6300`).
 */
export async function deployEligibilityContractToPreview(params: {
  connectedApi: ConnectedAPI;
  organizerSecretSeed: string;
  authorityDomainSeed?: string;
  onProgress?: (step: string) => void;
}): Promise<MidnightDeploymentResult> {
  const providers = await createBrowserMidnightProviders(params.connectedApi, params.onProgress);
  const compiledContract = getCompiledEligibilityContract();

  const organizerSecret = await sha256Bytes32(params.organizerSecretSeed);
  const authorityDomain = await sha256Bytes32(
    params.authorityDomainSeed || 'disasterfund-midnight-preview-domain-v1',
  );

  const initialPrivateState: EligibilityPrivateState = {
    organizerSecret,
    secret: new Uint8Array(32),
    zoneCode: new Uint8Array(32),
    tier: 1n,
    credentialDigest: new Uint8Array(32),
  };

  const deployed = await deployContract(providers as never, {
    compiledContract: compiledContract as never,
    privateStateId: 'disasterfund-eligibility-state',
    initialPrivateState,
    args: [authorityDomain],
  } as never);

  const txData = deployed.deployTxData.public as {
    contractAddress?: string;
    txId?: string;
    blockHeight?: number | null;
    status?: string;
  };

  return {
    network: 'preview',
    contractAddress: String(txData.contractAddress || ''),
    txId: String(txData.txId || ''),
    blockHeight: typeof txData.blockHeight === 'number' ? txData.blockHeight : null,
    status: String(txData.status || 'submitted'),
  };
}

/**
 * Registers a campaign eligibility policy on the deployed Midnight Preview contract.
 */
export async function registerCampaignPolicyOnPreview(params: {
  connectedApi: ConnectedAPI;
  contractAddress: string;
  policyLabel: string;
  approvedZoneLabel: string;
  maxTier: number;
  organizerSecretSeed: string;
}): Promise<{ txId: string; policyIdHex: string; blockHeight: number | null }> {
  const providers = await createBrowserMidnightProviders(params.connectedApi);
  const compiledContract = getCompiledEligibilityContract();
  const organizerSecret = await sha256Bytes32(params.organizerSecretSeed);
  const policyId = await sha256Bytes32(params.policyLabel);
  const zoneCode = await sha256Bytes32(params.approvedZoneLabel);
  const zoneCommitment = compactRuntime.persistentHash(
    ZONE_COMMITMENT_DESCRIPTOR as never,
    [policyId, zoneCode],
  );

  const found = await findDeployedContract(providers as never, {
    contractAddress: params.contractAddress,
    compiledContract: compiledContract as never,
    privateStateId: 'disasterfund-eligibility-state',
    initialPrivateState: {
      organizerSecret,
      secret: new Uint8Array(32),
      zoneCode: new Uint8Array(32),
      tier: 1n,
      credentialDigest: new Uint8Array(32),
    },
  } as never);

  const txRes = await (found as any).callTx.registerCampaignPolicy(
    policyId,
    zoneCommitment,
    BigInt(params.maxTier),
  );

  return {
    txId: String(txRes.public?.txId || ''),
    policyIdHex: bytesToHex(policyId),
    blockHeight: typeof txRes.public?.blockHeight === 'number' ? txRes.public.blockHeight : null,
  };
}

/**
 * Generates a real local ZK proof at `localhost:6300` and submits an on-chain
 * `claimAidPackage` transaction to Midnight Preview via Lace.
 */
export async function submitEligibilityClaimOnPreview(params: {
  connectedApi: ConnectedAPI;
  contractAddress: string;
  policyLabel: string;
  syntheticBeneficiaryId: string;
  syntheticZoneLabel: string;
  tier: number;
  organizerSecretSeed?: string;
}): Promise<MidnightOnChainClaimResult> {
  const providers = await createBrowserMidnightProviders(params.connectedApi);
  const compiledContract = getCompiledEligibilityContract();

  const organizerSecret = await sha256Bytes32(
    params.organizerSecretSeed || 'synthetic-ngo-organizer-secret-01',
  );
  const policyId = await sha256Bytes32(params.policyLabel);
  const secret = await sha256Bytes32(params.syntheticBeneficiaryId);
  const zoneCode = await sha256Bytes32(params.syntheticZoneLabel);
  const tierBig = BigInt(params.tier);

  const credentialDigest = compactRuntime.persistentHash(
    CREDENTIAL_DESCRIPTOR as never,
    [policyId, secret, zoneCode, tierBig],
  );

  const privateState: EligibilityPrivateState = {
    organizerSecret,
    secret,
    zoneCode,
    tier: tierBig,
    credentialDigest,
  };

  const found = await findDeployedContract(providers as never, {
    contractAddress: params.contractAddress,
    compiledContract: compiledContract as never,
    privateStateId: 'disasterfund-eligibility-claim',
    initialPrivateState: privateState,
  } as never);

  const txRes = await (found as any).callTx.claimAidPackage(policyId);
  const nullifierBytes = txRes.private?.result as Uint8Array | undefined;
  const nullifierHex = nullifierBytes ? bytesToHex(nullifierBytes) : '';
  const txId = String(txRes.public?.txId || '');

  return {
    network: 'preview',
    contractAddress: params.contractAddress,
    txId,
    blockHeight: typeof txRes.public?.blockHeight === 'number' ? txRes.public.blockHeight : null,
    nullifierHex,
    proofReference: txId ? `mn-preview-tx-${txId}` : '',
  };
}
