import { MeshCardanoBrowserWallet } from '@meshsdk/react';
import type {
  CardanoWalletSnapshot,
  DetectedCardanoWallet,
} from '../../types/cardano';
import {
  formatShortAddress,
  formatWalletError,
  identifyCardanoNetwork,
  lovelaceToAdaString,
} from './walletUtils';

export {
  formatShortAddress,
  formatWalletError,
  identifyCardanoNetwork,
  lovelaceToAdaString,
};

/**
 * Checks whether the Eternl browser extension is injected into `window.cardano`
 * using the installed Mesh v2 browser wallet discovery API.
 */
export function detectEternlWallet(): {
  installed: boolean;
  wallet: DetectedCardanoWallet | null;
  installedWalletsCount: number;
} {
  try {
    const installedWallets = MeshCardanoBrowserWallet.getInstalledWallets();
    const eternlMatch = installedWallets.find(
      (item) =>
        item.id.toLowerCase() === 'eternl' ||
        item.name.toLowerCase().includes('eternl'),
    );

    if (eternlMatch) {
      return {
        installed: true,
        wallet: {
          id: eternlMatch.id,
          name: eternlMatch.name || 'Eternl',
          icon: eternlMatch.icon,
          version: eternlMatch.version,
        },
        installedWalletsCount: installedWallets.length,
      };
    }

    // Secondary direct CIP-30 check if an extension omits optional metadata fields
    if (typeof window !== 'undefined' && window.cardano?.eternl) {
      const raw = window.cardano.eternl;
      return {
        installed: true,
        wallet: {
          id: 'eternl',
          name: raw.name || 'Eternl',
          icon: raw.icon,
          version: raw.apiVersion,
        },
        installedWalletsCount: Math.max(1, installedWallets.length),
      };
    }

    return {
      installed: false,
      wallet: null,
      installedWalletsCount: installedWallets.length,
    };
  } catch {
    return {
      installed: false,
      wallet: null,
      installedWalletsCount: 0,
    };
  }
}

/**
 * Reads public address, CIP-30 network ID, and ADA balance from a connected
 * MeshCardanoBrowserWallet instance without requesting signatures or transactions.
 */
export async function readConnectedWalletDetails(
  wallet: MeshCardanoBrowserWallet,
): Promise<CardanoWalletSnapshot> {
  if (!wallet || typeof wallet.getNetworkId !== 'function') {
    throw new Error('Connected Eternl instance is unavailable. Please reconnect.');
  }

  const networkId = await wallet.getNetworkId();

  // Prefer used Bech32 addresses, then unused (brand-new wallets), then change address
  let address = '';
  try {
    const used = await wallet.getUsedAddressesBech32();
    if (Array.isArray(used) && used.length > 0 && used[0]) {
      address = used[0];
    }
  } catch {
    // Continue to fallback address queries
  }

  if (!address) {
    try {
      const unused = await wallet.getUnusedAddressesBech32();
      if (Array.isArray(unused) && unused.length > 0 && unused[0]) {
        address = unused[0];
      }
    } catch {
      // Continue to change address fallback
    }
  }

  if (!address) {
    address = await wallet.getChangeAddressBech32();
  }

  if (!address) {
    throw new Error(
      'Eternl did not return a public address. Check that your wallet is unlocked and has an active account.',
    );
  }

  const network = identifyCardanoNetwork(networkId, address);

  let balanceLovelace: string | null = null;
  let balanceAda: string | null = null;
  let balanceUnavailableReason: string | null = null;

  try {
    const assets = await wallet.getBalanceMesh();
    const lovelaceAsset = Array.isArray(assets)
      ? assets.find((asset) => asset.unit === 'lovelace')
      : undefined;
    balanceLovelace = lovelaceAsset?.quantity ?? '0';
    balanceAda = lovelaceToAdaString(balanceLovelace);
  } catch {
    balanceUnavailableReason =
      'ADA balance could not be read right now. Make sure Eternl is unlocked and synced.';
  }

  const nowTime = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date());

  return {
    providerId: 'eternl',
    providerLabel: 'Eternl',
    address,
    shortAddress: formatShortAddress(address),
    network,
    balanceLovelace,
    balanceAda,
    balanceUnavailableReason,
    lastSyncedAt: nowTime,
  };
}
