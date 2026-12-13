import { CompiledContract } from '@midnightntwrk/midnight-js-protocol/v9/compact-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export {
  Contract,
  ledger,
  pureCircuits,
  type Ledger,
  type ImpureCircuits,
  type PureCircuits,
  type Witnesses,
} from './managed/eligibility-v2/contract/index.js';
import { Contract, pureCircuits } from './managed/eligibility-v2/contract/index.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const zkConfigPathV2 = path.resolve(currentDir, 'managed', 'eligibility-v2');

export type EligibilityV2Secrets = {
  organizerSecret?: Uint8Array;
  beneficiarySecret?: Uint8Array;
  campaignIdBytes?: Uint8Array;
};

function need(value: Uint8Array | undefined, name: string): Uint8Array {
  if (!value) throw new Error(`Missing ${name}: this actor does not hold that secret.`);
  return value;
}

export function makeWitnessesV2(secrets: EligibilityV2Secrets) {
  return {
    organizerSecret: ({ privateState }: any) => [
      privateState,
      need(secrets.organizerSecret, 'organizerSecret'),
    ],
    beneficiarySecret: ({ privateState }: any) => [
      privateState,
      need(secrets.beneficiarySecret, 'beneficiarySecret'),
    ],
    beneficiaryPath: ({ privateState, ledger: l }: any) => {
      const secret = need(secrets.beneficiarySecret, 'beneficiarySecret');
      const campaignId = need(secrets.campaignIdBytes, 'campaignIdBytes');
      const leaf = pureCircuits.commitmentOf(secret, campaignId);
      const found = l.beneficiaries.findPathForLeaf(leaf);
      if (!found) {
        throw new Error('This claim code is not registered for this campaign.');
      }
      return [privateState, found];
    },
  };
}

export function compiledEligibilityV2(secrets: EligibilityV2Secrets) {
  return CompiledContract.make('EligibilityContractV2', Contract as any).pipe(
    CompiledContract.withWitnesses(makeWitnessesV2(secrets) as any) as any,
    CompiledContract.withCompiledFileAssets(zkConfigPathV2) as any,
  ) as any;
}
