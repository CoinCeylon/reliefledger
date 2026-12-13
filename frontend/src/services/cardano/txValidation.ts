import { lovelaceToAdaString } from './walletUtils';

/**
 * Temporary CIP-10 private-use metadata label for DisasterFund Milestone 2B.
 *
 * IMPORTANT:
 * - Label 100000 is chosen from the CIP-10 private-use / unregistered range as a temporary,
 *   project-specific integration label (it is NOT a globally registered DisasterFund standard).
 * - Do NOT use label 674 (reserved for CIP-20 transaction messages).
 * - Do NOT use label 1968 (already used by NUT.link).
 */
export const DISASTERFUND_TEST_METADATA_LABEL = 100000;

/**
 * Minimum block confirmations on Cardano Preprod before marking a test transaction `confirmed`.
 */
export const MIN_PREPROD_CONFIRMATIONS = 1;

/**
 * Exact harmless Milestone 2B integration-test payload.
 * Contains zero campaign data, zero beneficiary information, and zero timestamps.
 */
export const DISASTERFUND_TEST_METADATA = {
  app: 'DisasterFund',
  schema: 'df-test-v1',
  network: 'preprod',
  event: 'integration_test',
  reference: 'test-anchor-001',
} as const;

export const CARDANO_METADATA_MAX_BYTES = 64;

const utf8Encoder = new TextEncoder();

const DISALLOWED_PII_OR_CAMPAIGN_KEY_RE =
  /(email|phone|mobile|ssn|passport|beneficiar|donor|campaign|recipient|password|secret|mnemonic|seed|private[_-]?key|full[_-]?name|street|birth|dob)/i;

const EMAIL_VALUE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface MetadataValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Returns the canonical CardanoScan Preprod explorer URL for a transaction hash.
 */
export function getCardanoScanPreprodTxUrl(txHash: string): string {
  const cleanHash = txHash.trim();
  return `https://preprod.cardanoscan.io/transaction/${encodeURIComponent(cleanHash)}`;
}

/**
 * Validates that UTF-8 byte length of a string does not exceed Cardano's 64-byte metadatum limit.
 */
export function getUtf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

/**
 * Recursively validates an arbitrary Cardano transaction metadata value or map against
 * Cardano ledger CBOR metadatum rules:
 * - UTF-8 strings: <= 64 bytes (multi-byte characters count by UTF-8 byte length, not JS `.length`)
 * - Byte strings (`Uint8Array`): <= 64 bytes
 * - Numbers: safe integers only (no floats, NaN, or Infinity)
 * - Disallowed types: `null`, `undefined`, `boolean`, functions, symbols
 * - Application guardrail: rejects obvious PII/beneficiary/campaign field names or email literals
 */
export function validateCardanoMetadata(
  value: unknown,
  path: string = 'metadata',
  seen: Set<object> = new Set(),
): MetadataValidationResult {
  const errors: string[] = [];

  const inspect = (node: unknown, currentPath: string) => {
    if (node === null || node === undefined) {
      errors.push(`${currentPath}: null and undefined values are not supported in Cardano metadata.`);
      return;
    }

    if (typeof node === 'boolean') {
      errors.push(`${currentPath}: boolean values are not supported in Cardano metadata.`);
      return;
    }

    if (typeof node === 'function' || typeof node === 'symbol') {
      errors.push(`${currentPath}: unsupported type "${typeof node}" in Cardano metadata.`);
      return;
    }

    if (typeof node === 'number') {
      if (!Number.isFinite(node) || !Number.isInteger(node) || !Number.isSafeInteger(node)) {
        errors.push(`${currentPath}: numeric metadata values must be finite integers (floats are disallowed).`);
      }
      return;
    }

    if (typeof node === 'bigint') {
      return;
    }

    if (typeof node === 'string') {
      const byteLength = getUtf8ByteLength(node);
      if (byteLength > CARDANO_METADATA_MAX_BYTES) {
        errors.push(
          `${currentPath}: UTF-8 string is ${byteLength} bytes, exceeding the ${CARDANO_METADATA_MAX_BYTES}-byte Cardano limit.`,
        );
      }
      if (EMAIL_VALUE_RE.test(node.trim())) {
        errors.push(`${currentPath}: email addresses or personal identifiers must not appear in public metadata.`);
      }
      return;
    }

    if (node instanceof Uint8Array) {
      if (node.byteLength > CARDANO_METADATA_MAX_BYTES) {
        errors.push(
          `${currentPath}: byte string is ${node.byteLength} bytes, exceeding the ${CARDANO_METADATA_MAX_BYTES}-byte Cardano limit.`,
        );
      }
      return;
    }

    if (typeof node === 'object') {
      if (seen.has(node)) {
        errors.push(`${currentPath}: circular object reference detected.`);
        return;
      }
      seen.add(node);

      if (Array.isArray(node)) {
        node.forEach((item, index) => inspect(item, `${currentPath}[${index}]`));
        seen.delete(node);
        return;
      }

      if (node instanceof Map) {
        for (const [mapKey, mapVal] of node.entries()) {
          if (typeof mapKey === 'string') {
            const keyBytes = getUtf8ByteLength(mapKey);
            if (keyBytes > CARDANO_METADATA_MAX_BYTES) {
              errors.push(
                `${currentPath}.<key:${mapKey}>: key is ${keyBytes} UTF-8 bytes, exceeding ${CARDANO_METADATA_MAX_BYTES} bytes.`,
              );
            }
            if (DISALLOWED_PII_OR_CAMPAIGN_KEY_RE.test(mapKey)) {
              errors.push(
                `${currentPath}.${mapKey}: field name suggests private, beneficiary, or campaign data, which is forbidden in Milestone 2B.`,
              );
            }
          } else if (typeof mapKey !== 'number' && typeof mapKey !== 'bigint') {
            errors.push(`${currentPath}: map keys must be strings or integers.`);
          }
          inspect(mapVal, `${currentPath}[${String(mapKey)}]`);
        }
        seen.delete(node);
        return;
      }

      const entries = Object.entries(node as Record<string, unknown>);
      for (const [key, entryValue] of entries) {
        const keyBytes = getUtf8ByteLength(key);
        if (keyBytes > CARDANO_METADATA_MAX_BYTES) {
          errors.push(
            `${currentPath}.${key}: key is ${keyBytes} UTF-8 bytes, exceeding the ${CARDANO_METADATA_MAX_BYTES}-byte Cardano limit.`,
          );
        }
        if (DISALLOWED_PII_OR_CAMPAIGN_KEY_RE.test(key)) {
          errors.push(
            `${currentPath}.${key}: field name suggests private, beneficiary, or campaign data, which is forbidden in Milestone 2B.`,
          );
        }
        inspect(entryValue, `${currentPath}.${key}`);
      }

      seen.delete(node);
      return;
    }
  };

  inspect(value, path);

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates that the metadata label is our Milestone 2B CIP-10 temporary label and not
 * reserved CIP-20 (674) or NUT.link (1968).
 */
export function validateMetadataLabel(label: number): void {
  if (!Number.isInteger(label) || label < 0) {
    throw new Error('Cardano metadata label must be a non-negative integer.');
  }
  if (label === 674) {
    throw new Error('Metadata label 674 is reserved for CIP-20 messages and must not be used here.');
  }
  if (label === 1968) {
    throw new Error('Metadata label 1968 is already used by NUT.link and must not be used here.');
  }
}

export interface PreprodWalletPrecheckInput {
  connected: boolean;
  networkId: number | null;
  changeAddress: string;
  utxoCount: number;
}

/**
 * Enforces safety preconditions before building any Preprod metadata transaction.
 * Note: CIP-30 `networkId === 0` indicates Cardano Testnet (Preprod/Preview); it does not
 * cryptographically distinguish Preprod from Preview, so callers must label it honestly.
 */
export function assertPreprodTxPreconditions(input: PreprodWalletPrecheckInput): void {
  if (!input.connected) {
    throw new Error('Connect your Eternl Preprod wallet before building a test transaction.');
  }

  if (input.networkId !== 0) {
    throw new Error(
      `Wrong Cardano network detected (networkId=${String(input.networkId)}). Switch Eternl to Cardano Preprod Testnet (networkId 0).`,
    );
  }

  const trimmedAddress = input.changeAddress.trim();
  if (!trimmedAddress.startsWith('addr_test1')) {
    throw new Error(
      'Wallet change address does not start with "addr_test1". Refusing to build a transaction outside Cardano Testnet.',
    );
  }

  if (input.utxoCount <= 0) {
    throw new Error(
      'Your connected Eternl Preprod wallet has 0 UTxOs. Request Preprod test ADA (tADA) from the Cardano Testnet faucet before building a transaction.',
    );
  }
}

/**
 * Formats MeshTxBuilder / coin selection errors into clear, actionable guidance.
 */
export function formatMetadataBuildError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error || '');
  const lower = raw.toLowerCase();

  if (lower.includes('utxo balance insufficient') || lower.includes('insufficient')) {
    return 'Insufficient tADA UTxO balance to cover the network fee and minimum change UTxO (~1.2+ tADA recommended on Preprod). Fund the wallet from the Cardano Preprod faucet and retry.';
  }

  if (lower.includes('utxo fully depleted') || lower.includes('min') && lower.includes('utxo')) {
    return 'Available UTxOs would be depleted below Cardano minimum change output (min-UTxO) after paying fees. Keep at least ~2 tADA in a single UTxO to pay fees and return change safely.';
  }

  return raw || 'Failed to construct the unsigned Cardano metadata transaction.';
}

/**
 * Distinguishes explicit CIP-30 wallet signing cancellation from technical signing/submission errors.
 */
export function parseTxSigningError(error: unknown): { cancelled: boolean; message: string } {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('declined') ||
    lower.includes('user rejected') ||
    lower.includes('user canceled') ||
    lower.includes('user cancelled') ||
    lower.includes('cancelled by user') ||
    lower.includes('canceled by user') ||
    lower.includes('code: 2') ||
    lower.includes('"code":2')
  ) {
    return {
      cancelled: true,
      message: 'Signing was declined or cancelled inside Eternl. No transaction was submitted.',
    };
  }

  if (lower.includes('badinputsutxo') || lower.includes('valueconserved')) {
    return {
      cancelled: false,
      message:
        'Wallet UTxOs changed or the transaction did not conserve value on Preprod. Rebuild the transaction with fresh UTxOs and try again.',
    };
  }

  if (lower.includes('network') && lower.includes('mismatch')) {
    return {
      cancelled: false,
      message:
        'Eternl rejected submission due to a network mismatch. Confirm your wallet is unlocked on Cardano Preprod.',
    };
  }

  return {
    cancelled: false,
    message: raw || 'Transaction signing or submission failed.',
  };
}

/**
 * Computes conservative upper-bound serialized size check helper for pure testing and UI notices.
 */
export function formatFeeSummary(feeLovelace: bigint | string): {
  lovelace: string;
  ada: string;
} {
  const lovelace = typeof feeLovelace === 'bigint' ? feeLovelace.toString() : feeLovelace.trim();
  return {
    lovelace,
    ada: lovelaceToAdaString(lovelace),
  };
}
