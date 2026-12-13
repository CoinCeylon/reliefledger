import type { APIError, ConnectedAPI, InitialAPI } from '@midnight-ntwrk/dapp-connector-api';
import type {
  DetectedMidnightWallet,
  MidnightWalletSnapshot,
} from '../../types/midnight';

export const MIDNIGHT_EXPECTED_NETWORK = 'preview' as const;

export type MidnightWalletRegistry = Record<string, InitialAPI>;

function getGlobalMidnightRegistry(
  overrideRegistry?: MidnightWalletRegistry,
): MidnightWalletRegistry | undefined {
  if (overrideRegistry) {
    return overrideRegistry;
  }
  if (typeof window === 'undefined') {
    return undefined;
  }
  return (window as unknown as { midnight?: MidnightWalletRegistry }).midnight;
}

/**
 * Detects installed Midnight-compatible wallets injected under `window.midnight`.
 * Does not request permissions or read private keys.
 */
export function detectMidnightWallets(
  overrideRegistry?: MidnightWalletRegistry,
): DetectedMidnightWallet[] {
  const registry = getGlobalMidnightRegistry(overrideRegistry);
  if (!registry || typeof registry !== 'object') {
    return [];
  }

  return Object.entries(registry)
    .filter(([, api]) => Boolean(api && typeof api.connect === 'function'))
    .map(([key, api]) => ({
      key,
      rdns: String(api.rdns || key),
      name: String(api.name || 'Midnight Wallet'),
      apiVersion: String(api.apiVersion || 'unknown'),
      icon: String(api.icon || ''),
    }));
}

export function formatShortMidnightAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length <= 22) {
    return trimmed;
  }
  return `${trimmed.slice(0, 12)}...${trimmed.slice(-8)}`;
}

export function isDAppConnectorApiError(err: unknown): err is APIError {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { type?: string }).type === 'DAppConnectorAPIError'
  );
}

/**
 * Translates `@midnight-ntwrk/dapp-connector-api` errors into clear, safe messages.
 */
export function formatMidnightWalletError(err: unknown): string {
  if (isDAppConnectorApiError(err)) {
    switch (err.code) {
      case 'Rejected':
      case 'PermissionRejected':
        return 'Connection or permission request was rejected in Lace Midnight.';
      case 'InsufficientFunds':
        return 'Insufficient testnet tDUST/tNIGHT balance in Lace Midnight Preview to submit a transaction.';
      case 'Disconnected':
        return 'Lace Midnight wallet disconnected. Reconnect to continue.';
      case 'InvalidRequest':
        return `Invalid Midnight wallet request: ${err.reason || 'malformed parameters'}`;
      default:
        return err.reason || 'Midnight wallet connector encountered an internal error.';
    }
  }

  if (err instanceof Error) {
    return err.message;
  }
  return 'Unable to communicate with Midnight browser wallet.';
}

/**
 * Connects to an installed Midnight wallet targeting the `preview` network,
 * validates network ID, and reads public addresses and tDUST balance.
 */
export async function connectMidnightWallet(options?: {
  walletKey?: string;
  registry?: MidnightWalletRegistry;
}): Promise<{ api: ConnectedAPI; snapshot: MidnightWalletSnapshot }> {
  const registry = getGlobalMidnightRegistry(options?.registry);
  const detected = detectMidnightWallets(registry);

  if (detected.length === 0 || !registry) {
    throw new Error(
      'No Midnight-compatible browser wallet detected. Install Lace (Midnight edition) and switch it to Midnight Preview.',
    );
  }

  const chosen =
    (options?.walletKey && detected.find((w) => w.key === options.walletKey)) ||
    detected.find((w) => w.name.toLowerCase().includes('lace')) ||
    detected[0];

  const initialApi = registry[chosen.key];
  const connectedApi = await initialApi.connect(MIDNIGHT_EXPECTED_NETWORK);

  const [config, shielded, unshielded, dust] = await Promise.all([
    connectedApi.getConfiguration(),
    connectedApi.getShieldedAddresses(),
    connectedApi.getUnshieldedAddress().catch(() => ({ unshieldedAddress: null })),
    connectedApi.getDustBalance().catch(() => ({ balance: 0n, cap: 0n })),
  ]);

  const normalizedNetwork = String(config.networkId || '').trim().toLowerCase();
  const isPreviewNetwork = normalizedNetwork === MIDNIGHT_EXPECTED_NETWORK;

  const snapshot: MidnightWalletSnapshot = {
    walletKey: chosen.key,
    walletName: chosen.name,
    rdns: chosen.rdns,
    apiVersion: chosen.apiVersion,
    networkId: config.networkId || 'unknown',
    isPreviewNetwork,
    shieldedAddress: shielded.shieldedAddress,
    shortAddress: formatShortMidnightAddress(shielded.shieldedAddress),
    unshieldedAddress: unshielded.unshieldedAddress,
    dustBalance: dust.balance.toString(),
    dustCap: dust.cap.toString(),
    hasSufficientDust: dust.balance > 0n,
    indexerUri: config.indexerUri,
  };

  if (!isPreviewNetwork) {
    throw new Error(
      `Wrong Midnight network detected ("${snapshot.networkId}"). Switch Lace Midnight to "${MIDNIGHT_EXPECTED_NETWORK}" before continuing.`,
    );
  }

  return { api: connectedApi, snapshot };
}
