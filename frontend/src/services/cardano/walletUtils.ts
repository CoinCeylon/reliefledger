import type { CardanoNetworkInfo } from '../../types/cardano';

/**
 * Identifies the connected Cardano network from CIP-30 `getNetworkId()` and Bech32 prefix.
 * Note: In CIP-30, networkId 0 indicates Testnet (Preprod/Preview) and 1 indicates Mainnet.
 */
export function identifyCardanoNetwork(
  networkId: number | null | undefined,
  address?: string | null,
): CardanoNetworkInfo {
  const normalizedAddr = (address || '').trim();

  if (networkId === 1 || normalizedAddr.startsWith('addr1')) {
    return {
      kind: 'mainnet',
      networkId: typeof networkId === 'number' ? networkId : 1,
      label: 'Mainnet (Unsupported)',
      isAllowedForPreprod: false,
      details:
        'Wallet is connected to Cardano Mainnet (Network ID 1). Switch Eternl to the Preprod Testnet before continuing.',
    };
  }

  if (
    networkId === 0 &&
    (!normalizedAddr || normalizedAddr.startsWith('addr_test1'))
  ) {
    return {
      kind: 'preprod-testnet',
      networkId: 0,
      label: 'Preprod / Testnet (ID 0)',
      isAllowedForPreprod: true,
      details:
        'CIP-30 verified Network ID 0 (Cardano Testnet) with a testnet address prefix. Confirm your Eternl account is switched to Preprod.',
    };
  }

  return {
    kind: 'unknown',
    networkId: typeof networkId === 'number' ? networkId : null,
    label: 'Unverified Network',
    isAllowedForPreprod: false,
    details:
      'Could not verify a Cardano Testnet network ID (expected ID 0 / addr_test1...).',
  };
}

/**
 * Formats a full Cardano Bech32 address into a shortened display form.
 */
export function formatShortAddress(
  address: string,
  headChars: number = 14,
  tailChars: number = 8,
): string {
  const clean = address.trim();
  if (clean.length <= headChars + tailChars + 3) {
    return clean;
  }
  return `${clean.slice(0, headChars)}...${clean.slice(-tailChars)}`;
}

/**
 * Converts a lovelace integer string to formatted ADA using exact BigInt division.
 * 1 ADA = 1,000,000 lovelace.
 */
export function lovelaceToAdaString(lovelaceRaw: string): string {
  const clean = lovelaceRaw.trim();
  if (!/^\d+$/.test(clean)) {
    throw new Error('Invalid lovelace balance format.');
  }

  const totalLovelace = BigInt(clean);
  const wholeAda = totalLovelace / 1_000_000n;
  const remainder = totalLovelace % 1_000_000n;

  const formattedWhole = wholeAda.toLocaleString('en-US');
  if (remainder === 0n) {
    return `${formattedWhole}.00 ADA`;
  }

  const fractionalFull = remainder.toString().padStart(6, '0');
  const trimmedFraction = fractionalFull.replace(/0+$/, '');
  const displayFraction =
    trimmedFraction.length < 2 ? fractionalFull.slice(0, 2) : trimmedFraction;

  return `${formattedWhole}.${displayFraction} ADA`;
}

/**
 * Converts low-level CIP-30 / Mesh connection errors into clear user-facing messages.
 */
export function formatWalletError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('declined') ||
    lower.includes('rejected') ||
    lower.includes('cancel') ||
    lower.includes('refused') ||
    lower.includes('user reject') ||
    lower.includes('"code":-3')
  ) {
    return 'Connection request was cancelled or rejected in Eternl. No wallet data was shared.';
  }

  if (lower.includes('locked') || lower.includes('password')) {
    return 'Your Eternl wallet appears locked. Unlock Eternl in your browser and try connecting again.';
  }

  if (
    lower.includes('no account') ||
    lower.includes('not initialized') ||
    lower.includes('empty')
  ) {
    return 'No active Preprod account was found in Eternl. Open Eternl, select an account on Preprod, and retry.';
  }

  if (lower.includes('cannot read properties of undefined') || lower.includes('enable')) {
    return 'Eternl wallet extension could not be initialized. Ensure Eternl is installed, enabled, and DApp access is turned on.';
  }

  return raw || 'Unable to connect to Eternl wallet. Check the extension and try again.';
}
