import { DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS } from './midnightReconciliationService';

export const MIDNIGHT_PREVIEW_INDEXER_URL =
  'https://indexer.preview.midnight.network/api/v4/graphql';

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
    expectedContractAddress?: string;
    expectedEntryPoint?: string;
    isReusedReference?: boolean;
    indexerUrl?: string;
    fetchFn?: typeof fetch;
  },
): Promise<MidnightPublicVerificationResult> {
  const cleanRef = (proofRef || '').trim();
  const parsed = parseMidnightProofReference(cleanRef);
  const expectedContract = (
    options?.expectedContractAddress || DEFAULT_MIDNIGHT_PREVIEW_CONTRACT_ADDRESS
  ).toLowerCase();
  const expectedEntryPoint = options?.expectedEntryPoint || 'claimAidPackage';

  const defaultLimitation =
    'Midnight Preview indexer confirms that `claimAidPackage` succeeded on the DisasterFund contract; per-campaign policyId arguments are enforced by the ZK circuit and are not decoded as a separate GraphQL field. Input truthfulness remains off-chain.';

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
      transactionStatus: null,
      summary: 'Malformed Midnight proof reference format.',
      limitationNote: defaultLimitation,
    };
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const indexerUrl = options?.indexerUrl || MIDNIGHT_PREVIEW_INDEXER_URL;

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
      return {
        state: 'unavailable',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: null,
        blockHeight: null,
        blockHash: null,
        blockTimestampMs: null,
        contractAddress: null,
        entryPoint: null,
        transactionStatus: null,
        summary: `Midnight Preview indexer returned HTTP ${res.status}. Verification could not be completed.`,
        limitationNote: defaultLimitation,
      };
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
      return {
        state: 'unavailable',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: null,
        blockHeight: null,
        blockHash: null,
        blockTimestampMs: null,
        contractAddress: null,
        entryPoint: null,
        transactionStatus: null,
        summary: `Midnight Preview indexer error: ${payload.errors[0]?.message || 'Unknown error'}`,
        limitationNote: defaultLimitation,
      };
    }

    const txs = payload.data?.transactions ?? [];
    if (txs.length === 0) {
      return {
        state: 'pending',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: null,
        blockHeight: null,
        blockHash: null,
        blockTimestampMs: null,
        contractAddress: null,
        entryPoint: null,
        transactionStatus: null,
        summary:
          'Transaction not yet found on the Midnight Preview indexer. It may still be confirming or may not exist.',
        limitationNote: defaultLimitation,
      };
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
        (a.address || '').toLowerCase() === expectedContract,
    );
    const anyAction = actions[0];
    const resolvedEntryPoint = contractAction?.entryPoint || anyAction?.entryPoint || null;

    if (!identifierMatched) {
      return {
        state: 'invalid',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: tx.hash || null,
        blockHeight: tx.block?.height ?? null,
        blockHash: tx.block?.hash ?? null,
        blockTimestampMs: tx.block?.timestamp ?? null,
        contractAddress: contractAction?.address || anyAction?.address || null,
        entryPoint: resolvedEntryPoint,
        transactionStatus: txStatus,
        summary: 'Indexer transaction identifiers do not match the submitted reference.',
        limitationNote: defaultLimitation,
      };
    }

    if (txStatus && txStatus !== 'SUCCESS') {
      return {
        state: 'invalid',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: tx.hash || null,
        blockHeight: tx.block?.height ?? null,
        blockHash: tx.block?.hash ?? null,
        blockTimestampMs: tx.block?.timestamp ?? null,
        contractAddress: contractAction?.address || anyAction?.address || null,
        entryPoint: resolvedEntryPoint,
        transactionStatus: txStatus,
        summary: `Midnight transaction failed on-chain (status: ${txStatus}).`,
        limitationNote: defaultLimitation,
      };
    }

    if (!contractAction) {
      return {
        state: 'invalid',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: tx.hash || null,
        blockHeight: tx.block?.height ?? null,
        blockHash: tx.block?.hash ?? null,
        blockTimestampMs: tx.block?.timestamp ?? null,
        contractAddress: anyAction?.address || null,
        entryPoint: resolvedEntryPoint,
        transactionStatus: txStatus,
        summary:
          'Transaction exists on Midnight Preview but does not call the registered DisasterFund eligibility contract.',
        limitationNote: defaultLimitation,
      };
    }

    if (contractAction.entryPoint !== expectedEntryPoint) {
      return {
        state: 'invalid',
        proofReference: cleanRef,
        txIdentifier: parsed.txIdentifier,
        txHash: tx.hash || null,
        blockHeight: tx.block?.height ?? null,
        blockHash: tx.block?.hash ?? null,
        blockTimestampMs: tx.block?.timestamp ?? null,
        contractAddress: contractAction.address || expectedContract,
        entryPoint: contractAction.entryPoint || null,
        transactionStatus: txStatus,
        summary: `Transaction called "${contractAction.entryPoint || 'unknown'}" instead of "${expectedEntryPoint}".`,
        limitationNote: defaultLimitation,
      };
    }

    return {
      state: 'confirmed',
      proofReference: cleanRef,
      txIdentifier: parsed.txIdentifier,
      txHash: tx.hash || null,
      blockHeight: tx.block?.height ?? null,
      blockHash: tx.block?.hash ?? null,
      blockTimestampMs: tx.block?.timestamp ?? null,
      contractAddress: contractAction.address || expectedContract,
      entryPoint: contractAction.entryPoint,
      transactionStatus: txStatus || 'SUCCESS',
      summary: `Confirmed "${contractAction.entryPoint}" on Midnight Preview (Block #${tx.block?.height ?? 'unknown'}).`,
      limitationNote: defaultLimitation,
    };
  } catch (err) {
    return {
      state: 'unavailable',
      proofReference: cleanRef,
      txIdentifier: parsed.txIdentifier,
      txHash: null,
      blockHeight: null,
      blockHash: null,
      blockTimestampMs: null,
      contractAddress: null,
      entryPoint: null,
      transactionStatus: null,
      summary:
        err instanceof Error
          ? `Midnight Preview indexer unreachable: ${err.message}`
          : 'Midnight Preview indexer is unreachable.',
      limitationNote: defaultLimitation,
    };
  }
}
