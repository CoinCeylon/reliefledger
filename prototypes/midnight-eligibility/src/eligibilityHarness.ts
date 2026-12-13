import { createHash } from 'node:crypto';
import * as compactRuntime from '@midnight-ntwrk/compact-runtime';
import {
  Contract,
  ledger,
  type Ledger,
  type Witnesses,
} from '../managed/eligibility/contract/index.js';

export interface SyntheticBeneficiaryPrivateState {
  // Purely synthetic local metadata (never sent to contract witnesses or public ledger)
  syntheticLabel: string;
  // Private organizer & beneficiary witness fields passed locally into ZK circuits
  organizerSecret: Uint8Array;
  secret: Uint8Array;
  zoneCode: Uint8Array;
  tier: bigint;
  credentialDigest: Uint8Array;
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

export function labelToBytes32(label: string): Uint8Array {
  return new Uint8Array(createHash('sha256').update(label, 'utf8').digest());
}

export function computeZoneCommitment(policyId: Uint8Array, zoneCode: Uint8Array): Uint8Array {
  return compactRuntime.persistentHash(ZONE_COMMITMENT_DESCRIPTOR as never, [
    policyId,
    zoneCode,
  ]);
}

export function computeSyntheticCredentialDigest(
  policyId: Uint8Array,
  secret: Uint8Array,
  zoneCode: Uint8Array,
  tier: bigint,
): Uint8Array {
  return compactRuntime.persistentHash(CREDENTIAL_DESCRIPTOR as never, [
    policyId,
    secret,
    zoneCode,
    tier,
  ]);
}

export function createSyntheticBeneficiary(params: {
  syntheticLabel: string;
  policyId: Uint8Array;
  organizerSecretSeed?: string;
  secretSeed: string;
  zoneLabel: string;
  tier: number;
}): SyntheticBeneficiaryPrivateState {
  const organizerSecret = labelToBytes32(
    params.organizerSecretSeed || 'synthetic-ngo-organizer-secret-01',
  );
  const secret = labelToBytes32(params.secretSeed);
  const zoneCode = labelToBytes32(params.zoneLabel);
  const tier = BigInt(params.tier);
  const credentialDigest = computeSyntheticCredentialDigest(
    params.policyId,
    secret,
    zoneCode,
    tier,
  );

  return {
    syntheticLabel: params.syntheticLabel,
    organizerSecret,
    secret,
    zoneCode,
    tier,
    credentialDigest,
  };
}

export const syntheticWitnesses: Witnesses<SyntheticBeneficiaryPrivateState> = {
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

export class MidnightEligibilitySimulator {
  readonly contract: Contract<SyntheticBeneficiaryPrivateState>;
  readonly contractAddress: string;
  readonly coinPublicKey: string;
  chargedState: compactRuntime.ChargedState;

  private constructor(
    contract: Contract<SyntheticBeneficiaryPrivateState>,
    contractAddress: string,
    coinPublicKey: string,
    chargedState: compactRuntime.ChargedState,
  ) {
    this.contract = contract;
    this.contractAddress = contractAddress;
    this.coinPublicKey = coinPublicKey;
    this.chargedState = chargedState;
  }

  static async create(
    initialPrivateState: SyntheticBeneficiaryPrivateState,
    authorityDomain: Uint8Array = labelToBytes32('disasterfund-midnight-preview-domain-v1'),
  ): Promise<MidnightEligibilitySimulator> {
    const contract = new Contract<SyntheticBeneficiaryPrivateState>(syntheticWitnesses);
    const contractAddress = compactRuntime.dummyContractAddress();
    const coinPublicKey = '07'.repeat(32);
    const init = await contract.initialState(
      compactRuntime.createConstructorContext(initialPrivateState, coinPublicKey),
      authorityDomain,
    );
    return new MidnightEligibilitySimulator(
      contract,
      contractAddress,
      coinPublicKey,
      init.currentContractState.data,
    );
  }

  getLedger(): Ledger {
    return ledger(this.chargedState);
  }

  async registerCampaignPolicy(
    policyId: Uint8Array,
    approvedZoneCommitment: Uint8Array,
    maxTier: number,
    privateState: SyntheticBeneficiaryPrivateState,
  ): Promise<void> {
    const ctx = compactRuntime.createCircuitContext({
      circuitId: 'registerCampaignPolicy',
      contractAddress: this.contractAddress,
      coinPublicKeyOrZswapState: this.coinPublicKey,
      contractState: this.chargedState,
      privateState,
    });
    const res = await this.contract.impureCircuits.registerCampaignPolicy(
      ctx,
      policyId,
      approvedZoneCommitment,
      BigInt(maxTier),
    );
    this.chargedState = res.context.callContext.currentQueryContext.state;
  }

  async claimAidPackage(
    policyId: Uint8Array,
    beneficiary: SyntheticBeneficiaryPrivateState,
  ): Promise<{ nullifier: Uint8Array; proofPreimageCount: number }> {
    const ctx = compactRuntime.createCircuitContext({
      circuitId: 'claimAidPackage',
      contractAddress: this.contractAddress,
      coinPublicKeyOrZswapState: this.coinPublicKey,
      contractState: this.chargedState,
      privateState: beneficiary,
    });
    const res = await this.contract.impureCircuits.claimAidPackage(ctx, policyId);
    this.chargedState = res.context.callContext.currentQueryContext.state;
    return {
      nullifier: res.result,
      proofPreimageCount: res.context.callProofDataTrace.length,
    };
  }
}
