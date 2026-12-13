import { DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS } from './midnightReconciliationService';
import {
  DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS,
  MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS,
} from './midnightClaimCodeService';

export interface TrustedMidnightContractEntry {
  version: 'A' | 'B-v1' | 'B-v2';
  network: 'preview';
  address: string;
  protocolKind: 'policy-claim' | 'claim-code';
  allowedEntryPoints: string[];
  status: 'active' | 'historical';
}

export const TRUSTED_MIDNIGHT_CONTRACT_REGISTRY: TrustedMidnightContractEntry[] = [
  {
    version: 'B-v2',
    network: 'preview',
    address: (
      MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS ||
      DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS
    ).toLowerCase(),
    protocolKind: 'claim-code',
    allowedEntryPoints: ['claimAid'],
    status: 'active',
  },
  {
    version: 'B-v1',
    network: 'preview',
    address: MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS.toLowerCase(),
    protocolKind: 'claim-code',
    allowedEntryPoints: ['claimAid'],
    status: 'historical',
  },
  {
    version: 'A',
    network: 'preview',
    address: DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS.toLowerCase(),
    protocolKind: 'policy-claim',
    allowedEntryPoints: ['claimAidPackage'],
    status: 'historical',
  },
];

export function getTrustedMidnightClaimCodeContracts(): string[] {
  const list = [MIDNIGHT_CLAIM_CODE_CONTRACT_ADDRESS.toLowerCase()];
  const v2Addr = (
    MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS ||
    DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS
  ).toLowerCase();
  if (/^[0-9a-f]{64}$/i.test(v2Addr) && !list.includes(v2Addr)) {
    list.unshift(v2Addr);
  }
  return list;
}

export const MIDNIGHT_PREVIEW_INDEXER_URL =
  'https://indexer.preview.midnight.network/api/v4/graphql';

export type MidnightProtocolKind = 'policy-claim' | 'claim-code' | 'auto';

export type MidnightPublicVerificationState =
  | 'none'
  | 'local-only'
  | 'verifying'
  | 'confirmed'
  | 'pending'
  | 'invalid'
  | 'unavailable';

export interface MidnightPublicVerificationResult {
  state: MidnightPublicVerificationState;
  proofReference: string;
  txIdentifier: string | null;
  txHash: string | null;
  blockHeight: number | null;
  blockHash: string | null;
  blockTimestampMs: number | null;
  contractAddress: string | null;
  entryPoint: string | null;
  protocolKind: 'policy-claim' | 'claim-code' | null;
  transactionStatus: string | null;
  summary: string;
  limitationNote: string;
}

const FULL_HEX_IDENTIFIER_RE = /^[0-9a-f]{64,128}$/i;

const VERIFY_MIDNIGHT_TX_QUERY = `
  query VerifyMidnightTx($identifier: String!) {
    transactions(offset: { identifier: $identifier }) {
      id
      hash
      block {
        height
        hash
        timestamp
      }
      contractActions {
        __typename
        address
        ... on ContractCall {
          entryPoint
        }
      }
      ... on RegularTransaction {
        identifiers
        transactionResult {
          status
        }
      }
    }
  }
`;

export function parseMidnightProofReference(proofRef?: string | null): {
  kind: 'none' | 'local-only' | 'preview-full' | 'preview-truncated' | 'malformed';
  txIdentifier: string | null;
} {
  const clean = (proofRef || '').trim();
  if (!clean) {
    return { kind: 'none', txIdentifier: null };
  }
  if (clean.startsWith('mn-local-')) {
    return { kind: 'local-only', txIdentifier: null };
  }
  if (clean.startsWith('mn-preview-tx-')) {
    const idPart = clean.slice('mn-preview-tx-'.length).trim().toLowerCase();
    if (FULL_HEX_IDENTIFIER_RE.test(idPart)) {
      return { kind: 'preview-full', txIdentifier: idPart };
    }
    if (/^[0-9a-f]+$/i.test(idPart) && idPart.length > 0) {
      return { kind: 'preview-truncated', txIdentifier: idPart };
    }
    return { kind: 'malformed', txIdentifier: null };
  }
  return { kind: 'malformed', txIdentifier: null };
}

/**
 * Independently verifies a stored Midnight proof reference against the
 * Midnight Preview GraphQL Indexer. Requires neither a wallet nor a local proof server.
 * Verifies transaction success, contract address, `claimAidPackage` entry point,
 * identifier vs hash resolution, and rejects reused references.
 */
export async function verifyMidnightProofOnPreview(
  proofRef: string | null | undefined,
  options?: {
    protocol?: MidnightProtocolKind;
    expectedContractAddress?: string;
    expectedEntryPoint?: string;
    isReusedReference?: boolean;
    indexerUrl?: string;
    fetchFn?: typeof fetch;
  },
): Promise<MidnightPublicVerificationResult> {
  const cleanRef = (proofRef || '').trim();
  const normalizedRef =
    !cleanRef.startsWith('mn-local-') &&
    !cleanRef.startsWith('mn-preview-tx-') &&
    FULL_HEX_IDENTIFIER_RE.test(cleanRef)
      ? `mn-preview-tx-${cleanRef}`
      : cleanRef;
  const parsed = parseMidnightProofReference(normalizedRef);
  const protocolMode: MidnightProtocolKind = options?.protocol || 'policy-claim';

  const allowedPairs: Array<{
    kind: 'policy-claim' | 'claim-code';
    address: string;
    entryPoint: string;
  }> =
    options?.expectedContractAddress || options?.expectedEntryPoint
      ? [
          {
            kind: protocolMode === 'claim-code' ? 'claim-code' : 'policy-claim',
            address: (
              options?.expectedContractAddress || DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS
            ).toLowerCase(),
            entryPoint: options?.expectedEntryPoint || 'claimAidPackage',
          },
        ]
      : protocolMode === 'claim-code'
        ? getTrustedMidnightClaimCodeContracts().map((address) => ({
            kind: 'claim-code' as const,
            address,
            entryPoint: 'claimAid',
          }))
        : protocolMode === 'auto'
          ? [
              {
                kind: 'policy-claim' as const,
                address: DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS.toLowerCase(),
                entryPoint: 'claimAidPackage',
              },
              ...getTrustedMidnightClaimCodeContracts().map((address) => ({
                kind: 'claim-code' as const,
                address,
                entryPoint: 'claimAid',
              })),
            ]
          : [
              {
                kind: 'policy-claim',
                address: DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS.toLowerCase(),
                entryPoint: 'claimAidPackage',
              },
            ];

  const defaultLimitation =
    'Midnight Preview indexer confirms contract address, entry point, and execution success; per-campaign policyId or claim-code arguments are enforced inside the ZK circuit and are not decoded as separate GraphQL fields. Input truthfulness remains off-chain.';

  if (parsed.kind === 'none') {
    return {
      state: 'none',
      proofReference: '',
      txIdentifier: null,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      protocolKind: null,
      transactionStatus: null,
      summary: 'No Midnight eligibility proof is attached to this distribution.',
      limitationNote: defaultLimitation,
    };
  }

  if (options?.isReusedReference) {
    return {
      state: 'invalid',
      proofReference: cleanRef,
      txIdentifier: parsed.txIdentifier,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      protocolKind: null,
      transactionStatus: null,
      summary:
        'Duplicate proof reference: this Midnight transaction is attached to multiple distributions and cannot be verified as a unique claim.',
      limitationNote: defaultLimitation,
    };
  }

  if (parsed.kind === 'local-only') {
    return {
      state: 'local-only',
      proofReference: cleanRef,
      txIdentifier: null,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      protocolKind: null,
      transactionStatus: null,
      summary:
        'Generated locally on the NGO device only. This proof has not been submitted to or confirmed by Midnight Preview.',
      limitationNote: defaultLimitation,
    };
  }

  if (parsed.kind === 'preview-truncated') {
    return {
      state: 'invalid',
      proofReference: cleanRef,
      txIdentifier: parsed.txIdentifier,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      protocolKind: null,
      transactionStatus: null,
      summary:
        'Truncated transaction reference cannot be independently resolved on the Midnight Preview indexer. Full transaction identifier is required.',
      limitationNote: defaultLimitation,
    };
  }

  if (parsed.kind === 'malformed' || !parsed.txIdentifier) {
    return {
      state: 'invalid',
      proofReference: cleanRef,
      txIdentifier: null,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      protocolKind: null,
      transactionStatus: null,
      summary: 'Malformed Midnight proof reference format.',
      limitationNote: defaultLimitation,
    };
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const indexerUrl = options?.indexerUrl || MIDNIGHT_PREVIEW_INDEXER_URL;

  const makeResult = (
    partial: Partial<MidnightPublicVerificationResult> &
      Pick<MidnightPublicVerificationResult, 'state' | 'summary'>,
  ): MidnightPublicVerificationResult => ({
    proofReference: cleanRef,
    txIdentifier: parsed.txIdentifier,
    txHash: null,
    blockHeight: null,
    blockHash: null,
    blockTimestampMs: null,
    contractAddress: null,
    entryPoint: null,
    protocolKind: null,
    transactionStatus: null,
    limitationNote: defaultLimitation,
    ...partial,
  });

  try {
    const res = await fetchFn(indexerUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: VERIFY_MIDNIGHT_TX_QUERY,
        variables: { identifier: parsed.txIdentifier },
      }),
    });

    if (!res.ok) {
      return makeResult({
        state: 'unavailable',
        summary: `Midnight Preview indexer returned HTTP ${res.status}. Verification could not be completed.`,
      });
    }

    const payload = (await res.json()) as {
      data?: {
        transactions?: Array<{
          id?: number;
          hash?: string;
          identifiers?: string[];
          block?: { height?: number; hash?: string; timestamp?: number } | null;
          contractActions?: Array<{
            __typename?: string;
            address?: string;
            entryPoint?: string;
          }> | null;
          transactionResult?: { status?: string } | null;
        }>;
      };
      errors?: Array<{ message?: string }>;
    };

    if (payload.errors && payload.errors.length > 0) {
      return makeResult({
        state: 'unavailable',
        summary: `Midnight Preview indexer error: ${payload.errors[0]?.message || 'Unknown error'}`,
      });
    }

    const txs = payload.data?.transactions ?? [];
    if (txs.length === 0) {
      return makeResult({
        state: 'pending',
        summary:
          'Transaction not yet found on the Midnight Preview indexer. It may still be confirming or may not exist.',
      });
    }

    const tx = txs[0];
    const txStatus = tx.transactionResult?.status ?? null;
    const txIdentifiers = (tx.identifiers ?? []).map((id) => id.toLowerCase());
    const identifierMatched =
      txIdentifiers.length === 0 ||
      txIdentifiers.includes(parsed.txIdentifier) ||
      (tx.hash || '').toLowerCase() === parsed.txIdentifier;

    const actions = tx.contractActions ?? [];
    const contractAction = actions.find(
      (a) =>
        a.__typename === 'ContractCall' &&
        allowedPairs.some((p) => p.address === (a.address || '').toLowerCase()),
    );
    const matchedPair = contractAction
      ? allowedPairs.find(
          (p) =>
            p.address === (contractAction.address || '').toLowerCase() &&
            p.entryPoint === contractAction.entryPoint,
        )
      : undefined;
    const anyAction = actions[0];
    const resolvedEntryPoint = contractAction?.entryPoint || anyAction?.entryPoint || null;
    const baseTxMeta = {
      txHash: tx.hash || null,
      blockHeight: tx.block?.height ?? null,
      blockHash: tx.block?.hash ?? null,
      blockTimestampMs: tx.block?.timestamp ?? null,
      contractAddress: contractAction?.address || anyAction?.address || null,
      entryPoint: resolvedEntryPoint,
      transactionStatus: txStatus,
    };

    if (!identifierMatched) {
      return makeResult({
        state: 'invalid',
        ...baseTxMeta,
        summary: 'Indexer transaction identifiers do not match the submitted reference.',
      });
    }

    if (txStatus && txStatus !== 'SUCCESS') {
      return makeResult({
        state: 'invalid',
        ...baseTxMeta,
        summary: `Midnight transaction failed on-chain (status: ${txStatus}).`,
      });
    }

    if (!contractAction) {
      return makeResult({
        state: 'invalid',
        ...baseTxMeta,
        summary:
          'Transaction exists on Midnight Preview but does not call a registered DisasterFund eligibility contract.',
      });
    }

    if (!matchedPair) {
      const expectedList = allowedPairs.map((p) => p.entryPoint).join(' or ');
      return makeResult({
        state: 'invalid',
        ...baseTxMeta,
        summary: `Transaction called "${contractAction.entryPoint || 'unknown'}" instead of "${expectedList}".`,
      });
    }

    return makeResult({
      state: 'confirmed',
      ...baseTxMeta,
      protocolKind: matchedPair.kind,
      transactionStatus: txStatus || 'SUCCESS',
      summary: `Confirmed "${contractAction.entryPoint}" on Midnight Preview (Block #${tx.block?.height ?? 'unknown'}).`,
    });
  } catch (err) {
    return makeResult({
      state: 'unavailable',
      summary:
        err instanceof Error
          ? `Midnight Preview indexer unreachable: ${err.message}`
          : 'Midnight Preview indexer is unreachable.',
    });
  }
}
