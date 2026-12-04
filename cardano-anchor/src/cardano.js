// The only file that talks to Cardano.
//
//  - submitAnchorTx():        builds + signs + submits a small transaction whose
//                             METADATA holds the record's hash (Mesh SDK).
//  - fetchOnChainMetadata():  reads that metadata back from the chain so anyone can
//                             check it independently.
//
// Chain data provider (CHAIN_PROVIDER in .env):
//   koios       (default) free, no account or key needed. Use this.
//   blockfrost  only for people who already have a key. Blockfrost closed to new
//               accounts on 1 Dec 2026 and shuts Preprod on 30 Dec 2026.
//
// The wallet's secret words are read from the environment on the server only.

export function explorerUrl(network, txHash) {
  const host = network === 'mainnet' ? 'cardanoscan.io' : `${network}.cardanoscan.io`;
  return `https://${host}/transaction/${txHash}`;
}

export function isCardanoConfigured(cfg) {
  if (!cfg.walletMnemonic) return false;
  return cfg.chainProvider === 'blockfrost' ? Boolean(cfg.blockfrostKey) : true;
}

async function makeProvider(cfg, mesh) {
  if (cfg.chainProvider === 'blockfrost') {
    return new mesh.BlockfrostProvider(cfg.blockfrostKey);
  }
  // Koios: "preprod" / "preview" / "api" (= mainnet) in Mesh.
  const koiosNetwork = cfg.network === 'mainnet' ? 'api' : cfg.network;
  return cfg.koiosKey
    ? new mesh.KoiosProvider(koiosNetwork, cfg.koiosKey)
    : new mesh.KoiosProvider(koiosNetwork);
}

export async function submitAnchorTx(cfg, metadata) {
  if (!isCardanoConfigured(cfg)) {
    const error = new Error(
      cfg.chainProvider === 'blockfrost'
        ? 'Cardano is not configured on the server (BLOCKFROST_API_KEY / CARDANO_WALLET_MNEMONIC missing).'
        : 'Cardano is not configured on the server (CARDANO_WALLET_MNEMONIC missing).',
    );
    error.status = 503;
    throw error;
  }

  // Imported lazily so the rest of the server (and the tests) work without Mesh.
  const mesh = await import('@meshsdk/core');
  const { MeshWallet, MeshTxBuilder } = mesh;

  const provider = await makeProvider(cfg, mesh);
  const wallet = new MeshWallet({
    networkId: 0, // 0 = testnets (preprod / preview), 1 = mainnet
    fetcher: provider,
    submitter: provider,
    key: { type: 'mnemonic', words: cfg.walletMnemonic.trim().split(/\s+/) },
  });
  if (typeof wallet.init === 'function') await wallet.init();

  // Different Mesh versions name these two helpers differently.
  const changeAddress =
    typeof wallet.getChangeAddressBech32 === 'function'
      ? await wallet.getChangeAddressBech32()
      : await wallet.getChangeAddress();
  const utxos =
    typeof wallet.getUtxosMesh === 'function' ? await wallet.getUtxosMesh() : await wallet.getUtxos();

  if (!utxos || utxos.length === 0) {
    const error = new Error(
      'The anchoring wallet has no test ADA. Fund it from the Cardano Preprod faucet.',
    );
    error.status = 503;
    throw error;
  }

  const txBuilder = new MeshTxBuilder({ fetcher: provider });
  const unsignedTx = await txBuilder
    .changeAddress(changeAddress)
    .metadataValue(cfg.metadataLabel, metadata)
    .selectUtxosFrom(utxos)
    .complete();

  const signedTx = await wallet.signTx(unsignedTx);
  const txHash = await wallet.submitTx(signedTx);
  return txHash;
}

// Returns the metadata stored under our label, or null if the transaction is not
// on the chain yet (a new transaction usually needs ~20-60 seconds).
export async function fetchOnChainMetadata(cfg, txHash) {
  return cfg.chainProvider === 'blockfrost'
    ? fetchViaBlockfrost(cfg, txHash)
    : fetchViaKoios(cfg, txHash);
}

async function fetchViaKoios(cfg, txHash) {
  const headers = { 'Content-Type': 'application/json', accept: 'application/json' };
  if (cfg.koiosKey) headers.Authorization = `Bearer ${cfg.koiosKey}`;

  const response = await fetch(`${cfg.koiosBaseUrl}/tx_metadata`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ _tx_hashes: [txHash] }),
  });
  if (!response.ok) {
    throw new Error(`Koios request failed (${response.status}).`);
  }
  const rows = await response.json();
  const row = Array.isArray(rows) ? rows.find((r) => r.tx_hash === txHash) : null;
  const meta = row && row.metadata ? row.metadata[String(cfg.metadataLabel)] : null;
  return meta || null;
}

async function fetchViaBlockfrost(cfg, txHash) {
  const response = await fetch(`${cfg.blockfrostBaseUrl}/txs/${txHash}/metadata`, {
    headers: { project_id: cfg.blockfrostKey },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Blockfrost request failed (${response.status}).`);
  }
  const entries = await response.json();
  const entry = Array.isArray(entries)
    ? entries.find((e) => String(e.label) === String(cfg.metadataLabel))
    : null;
  return entry ? entry.json_metadata : null;
}
