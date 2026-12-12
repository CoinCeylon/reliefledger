import { CompiledContract } from '@midnightntwrk/midnight-js-protocol/v9/compact-js';
import path from 'node:path';

export {
  Contract,
  ledger,
  pureCircuits,
  type Ledger,
  type ImpureCircuits,
  type PureCircuits,
} from './managed/eligibility/contract/index.js';
import { Contract, pureCircuits } from './managed/eligibility/contract/index.js';

const currentDir = path.resolve(new URL(import.meta.url).pathname, '..');
export const zkConfigPath = path.resolve(currentDir, 'managed', 'eligibility');

/**
 * The secrets a person holds. They never leave this machine: they are only used
 * to build the zero-knowledge proof.
 *   - organizerSecret:   the NGO's admin secret (registers beneficiaries)
 *   - beneficiarySecret: a beneficiary's claim code
 */
export type EligibilitySecrets = {
  organizerSecret?: Uint8Array;
  beneficiarySecret?: Uint8Array;
};

function need(value: Uint8Array | undefined, name: string): Uint8Array {
  if (!value) throw new Error(`Missing ${name}: this actor does not hold that secret.`);
  return value;
}

/** Private inputs ("witnesses") the contract asks for while proving. */
export function makeWitnesses(secrets: EligibilitySecrets) {
  return {
    organizerSecret: ({ privateState }: any) => [
      privateState,
      need(secrets.organizerSecret, 'organizerSecret'),
    ],
    beneficiarySecret: ({ privateState }: any) => [
      privateState,
      need(secrets.beneficiarySecret, 'beneficiarySecret'),
    ],
    // Finds the Merkle path of this beneficiary's commitment in the public tree.
    beneficiaryPath: ({ privateState, ledger }: any) => {
      const secret = need(secrets.beneficiarySecret, 'beneficiarySecret');
      const leaf = pureCircuits.commitmentOf(secret);
      const found = ledger.beneficiaries.findPathForLeaf(leaf);
      if (!found) {
        throw new Error('This claim code is not registered.');
      }
      return [privateState, found];
    },
  };
}

/** The contract bundled with one actor's secrets (NGO, Alice, Bob ...). */
export function compiledEligibility(secrets: EligibilitySecrets) {
  return CompiledContract.make('EligibilityContract', Contract as any).pipe(
    CompiledContract.withWitnesses(makeWitnesses(secrets) as any) as any,
    CompiledContract.withCompiledFileAssets(zkConfigPath) as any,
  ) as any;
}
