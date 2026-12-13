import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type CampaignPolicy = { approvedZoneCommitment: Uint8Array;
                               maxEligibilityTier: bigint;
                               active: boolean
                             };

export type Witnesses<PS> = {
  organizerSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  beneficiarySecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  beneficiaryZoneCode(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  beneficiaryTier(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, bigint];
  credentialDigest(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
}

export type ImpureCircuits<PS> = {
  registerCampaignPolicy(context: __compactRuntime.CircuitContext<PS>,
                         policyId_0: Uint8Array,
                         approvedZoneCommitment_0: Uint8Array,
                         maxTier_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  claimAidPackage(context: __compactRuntime.CircuitContext<PS>,
                  policyId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
}

export type ProvableCircuits<PS> = {
  registerCampaignPolicy(context: __compactRuntime.CircuitContext<PS>,
                         policyId_0: Uint8Array,
                         approvedZoneCommitment_0: Uint8Array,
                         maxTier_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  claimAidPackage(context: __compactRuntime.CircuitContext<PS>,
                  policyId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
}

export type PureCircuits = {
}

export type Circuits<PS> = {
  registerCampaignPolicy(context: __compactRuntime.CircuitContext<PS>,
                         policyId_0: Uint8Array,
                         approvedZoneCommitment_0: Uint8Array,
                         maxTier_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  claimAidPackage(context: __compactRuntime.CircuitContext<PS>,
                  policyId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
}

export type Ledger = {
  readonly authorityDomainLedger: Uint8Array;
  readonly organizerAuthority: Uint8Array;
  campaignPolicies: {
    isEmpty(): boolean;
    size(): bigint;
    member(key_0: Uint8Array): boolean;
    lookup(key_0: Uint8Array): CampaignPolicy;
    [Symbol.iterator](): Iterator<[Uint8Array, CampaignPolicy]>
  };
  usedNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  readonly verifiedDistributionCount: bigint;
}

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>,
               authorityDomain_0: Uint8Array): Promise<__compactRuntime.ConstructorResult<PS>>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
export declare const expectedVk: Record<string, string>;
export declare const circuitSignatures: __compactRuntime.CircuitSignatures;
export declare const declaredInterfaces: __compactRuntime.DeclaredInterfaces;
