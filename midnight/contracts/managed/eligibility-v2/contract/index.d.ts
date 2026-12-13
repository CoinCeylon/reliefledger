import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type Witnesses<PS> = {
  organizerSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  beneficiarySecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  beneficiaryPath(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, { leaf: Uint8Array,
                                                                                path: { sibling: { field: bigint
                                                                                                 },
                                                                                        goes_left: boolean
                                                                                      }[]
                                                                              }];
}

export type ImpureCircuits<PS> = {
  registerBeneficiary(context: __compactRuntime.CircuitContext<PS>,
                      commitment_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  claimAid(context: __compactRuntime.CircuitContext<PS>,
           campaignId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type ProvableCircuits<PS> = {
  registerBeneficiary(context: __compactRuntime.CircuitContext<PS>,
                      commitment_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  claimAid(context: __compactRuntime.CircuitContext<PS>,
           campaignId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type PureCircuits = {
  commitmentOf(secret_0: Uint8Array, campaignId_0: Uint8Array): Uint8Array;
}

export type Circuits<PS> = {
  commitmentOf(context: __compactRuntime.CircuitContext<PS>,
               secret_0: Uint8Array,
               campaignId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  registerBeneficiary(context: __compactRuntime.CircuitContext<PS>,
                      commitment_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  claimAid(context: __compactRuntime.CircuitContext<PS>,
           campaignId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type Ledger = {
  beneficiaries: {
    isFull(): boolean;
    checkRoot(rt_0: { field: bigint }): boolean;
    root(): __compactRuntime.MerkleTreeDigest;
    firstFree(): bigint;
    pathForLeaf(index_0: bigint, leaf_0: Uint8Array): __compactRuntime.MerkleTreePath<Uint8Array>;
    findPathForLeaf(leaf_0: Uint8Array): __compactRuntime.MerkleTreePath<Uint8Array> | undefined;
    history(): Iterator<__compactRuntime.MerkleTreeDigest>
  };
  spentNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(key_0: Uint8Array): boolean;
    lookup(key_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<[Uint8Array, boolean]>
  };
  readonly registeredCount: bigint;
  readonly claimCount: bigint;
  readonly organizer: Uint8Array;
}

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>): Promise<__compactRuntime.ConstructorResult<PS>>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
export declare const expectedVk: Record<string, string>;
export declare const circuitSignatures: __compactRuntime.CircuitSignatures;
export declare const declaredInterfaces: __compactRuntime.DeclaredInterfaces;
