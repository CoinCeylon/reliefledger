// DisasterFund - Cardano anchoring service
//
//   POST /anchor            (NGO staff, needs Supabase login token)
//        body: { recordType: "donation"|"expense"|"distribution", recordId: "<uuid>" }
//        -> hashes the record, writes the hash to Cardano, saves the tx reference.
//   GET  /verify/:anchorId  (public, no login)
//        -> re-hashes the record from the database, reads the hash back from
//           Cardano, and says whether they match. Never returns record details.
//   GET  /health
//
// Plain Node http server, no web framework needed.

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { RECORD_TYPES, buildPayload, hashPayload, buildChainMetadata } from './canonical.js';
import { createRest, isUuid } from './supabaseRest.js';
import { submitAnchorTx, fetchOnChainMetadata, explorerUrl, isCardanoConfigured } from './cardano.js';

export function loadConfig(env = process.env) {
  const network = env.CARDANO_NETWORK || 'preprod';
  return {
    port: Number(env.PORT || 8787),
    supabaseUrl: env.SUPABASE_URL || '',
    supabaseAnonKey: env.SUPABASE_ANON_KEY || '',
    supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
    chainProvider: (env.CHAIN_PROVIDER || 'koios').toLowerCase(),
    koiosKey: env.KOIOS_API_KEY || '',
    koiosBaseUrl:
      env.KOIOS_BASE_URL ||
      `https://${network === 'mainnet' ? 'api' : network}.koios.rest/api/v1`,
    blockfrostKey: env.BLOCKFROST_API_KEY || '',
    blockfrostBaseUrl: env.BLOCKFROST_BASE_URL || `https://cardano-${network}.blockfrost.io/api/v0`,
    walletMnemonic: env.CARDANO_WALLET_MNEMONIC || '',
    network,
    metadataLabel: Number(env.CARDANO_METADATA_LABEL || 1337),
    allowedOrigins: (env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export function createAnchorServer(cfg, deps = {}) {
  const rest = deps.rest || createRest(cfg);
  const submit = deps.submitAnchorTx || submitAnchorTx;
  const readChain = deps.fetchOnChainMetadata || fetchOnChainMetadata;

  // Stops two clicks on the same record from sending two transactions.
  const inFlight = new Set();

  function cors(req, res) {
    const origin = req.headers.origin;
    if (origin && cfg.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }

  function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      let data = '';
      req.on('data', (chunk) => {
        data += chunk;
        if (data.length > 10_000) {
          reject(Object.assign(new Error('Request body too large.'), { status: 413 }));
          req.destroy();
        }
      });
      req.on('end', () => {
        try {
          resolve(data ? JSON.parse(data) : {});
        } catch {
          reject(Object.assign(new Error('Body must be valid JSON.'), { status: 400 }));
        }
      });
      req.on('error', reject);
    });
  }

  function anchorView(anchor) {
    return {
      id: anchor.id,
      recordType: anchor.record_type,
      recordId: anchor.record_id,
      payloadHash: anchor.payload_hash,
      cardanoTxHash: anchor.cardano_tx_hash,
      network: anchor.network,
      status: anchor.status,
      anchoredAt: anchor.anchored_at,
      explorerUrl: explorerUrl(anchor.network, anchor.cardano_tx_hash),
    };
  }

  // ---- POST /anchor -------------------------------------------------------
  async function handleAnchor(req, res) {
    const auth = req.headers.authorization || '';
    const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!jwt) return send(res, 401, { error: 'Sign in first.' });

    const { recordType, recordId } = await readJson(req);
    if (!RECORD_TYPES[recordType]) {
      return send(res, 400, { error: 'recordType must be donation, expense or distribution.' });
    }
    if (!isUuid(recordId)) return send(res, 400, { error: 'recordId must be a UUID.' });

    // 1. Is this user allowed to see this record? (Row Level Security decides.)
    let row;
    try {
      row = await rest.userGetRow(RECORD_TYPES[recordType].table, recordId, jwt);
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        return send(res, 401, { error: 'Your session is not valid. Sign in again.' });
      }
      throw error;
    }
    if (!row) return send(res, 404, { error: 'Record not found, or you do not have access to it.' });

    // 2. Already anchored? Return the existing one, never pay twice.
    const existing = await rest.serviceFindAnchor(recordType, recordId);
    if (existing) return send(res, 200, { alreadyAnchored: true, anchor: anchorView(existing) });

    const lockKey = `${recordType}:${recordId}`;
    if (inFlight.has(lockKey)) {
      return send(res, 409, { error: 'This record is already being anchored. Try again in a moment.' });
    }
    inFlight.add(lockKey);

    try {
      // 3. Fingerprint the record and put the fingerprint on Cardano.
      const payloadHash = hashPayload(buildPayload(recordType, row));
      const metadata = buildChainMetadata(recordType, row, payloadHash);
      const txHash = await submit(cfg, metadata);

      // 4. Remember the transaction. If this step fails the transaction exists
      //    on-chain, so the error tells the caller the hash instead of losing it.
      let saved;
      try {
        saved = await rest.serviceRpc('record_chain_anchor', {
          p_record_type: recordType,
          p_record_id: recordId,
          p_payload_hash: payloadHash,
          p_tx_hash: txHash,
          p_network: cfg.network,
          p_label: cfg.metadataLabel,
        });
      } catch (error) {
        console.error('Anchor was sent but could not be saved:', txHash, error.message);
        return send(res, 500, {
          error: `The transaction was sent (${txHash}) but saving it failed: ${error.message}`,
          cardanoTxHash: txHash,
        });
      }

      return send(res, 201, { alreadyAnchored: false, anchor: anchorView(saved) });
    } finally {
      inFlight.delete(lockKey);
    }
  }

  // ---- GET /verify/:anchorId ----------------------------------------------
  async function handleVerify(anchorId, res) {
    if (!isUuid(anchorId)) return send(res, 400, { error: 'Invalid anchor id.' });

    const anchor = await rest.serviceGetAnchor(anchorId);
    if (!anchor) return send(res, 404, { error: 'Anchor not found.' });

    // Only campaigns the NGO has published are publicly verifiable.
    const campaign = await rest.serviceGetRow('campaigns', anchor.campaign_id);
    if (!campaign || campaign.is_published !== true) {
      return send(res, 404, { error: 'Anchor not found.' });
    }

    // A. Does the database record still hash to the anchored value?
    const row = await rest.serviceGetRow(RECORD_TYPES[anchor.record_type].table, anchor.record_id);
    let recomputedHash = null;
    let recordUnchanged = false;
    if (row) {
      recomputedHash = hashPayload(buildPayload(anchor.record_type, row));
      recordUnchanged = recomputedHash === anchor.payload_hash;
    }

    // B. Is that same hash really on the Cardano chain?
    let onChain = { found: false, matches: false };
    const chainMetadata = await readChain(cfg, anchor.cardano_tx_hash);
    if (chainMetadata) {
      onChain = {
        found: true,
        matches:
          chainMetadata.hash === anchor.payload_hash && chainMetadata.record === anchor.record_id,
      };
    }

    let status = anchor.status;
    if (onChain.found && onChain.matches && status !== 'confirmed') {
      await rest.serviceRpc('confirm_chain_anchor', { p_anchor_id: anchor.id });
      status = 'confirmed';
    }

    let verdict;
    if (!onChain.found) verdict = 'pending_confirmation';
    else if (!onChain.matches) verdict = 'chain_mismatch';
    else if (!row) verdict = 'record_missing';
    else if (!recordUnchanged) verdict = 'record_changed';
    else verdict = 'verified';

    return send(res, 200, {
      verdict,
      anchorId: anchor.id,
      recordType: anchor.record_type,
      anchoredHash: anchor.payload_hash,
      recomputedHash,
      recordUnchanged,
      onChain,
      status,
      cardanoTxHash: anchor.cardano_tx_hash,
      network: anchor.network,
      explorerUrl: explorerUrl(anchor.network, anchor.cardano_tx_hash),
      checkedAt: new Date().toISOString(),
    });
  }

  return http.createServer(async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    try {
      const path = new URL(req.url, 'http://localhost').pathname;

      if (req.method === 'GET' && path === '/health') {
        return send(res, 200, {
          ok: true,
          network: cfg.network,
          provider: cfg.chainProvider,
          cardanoConfigured: isCardanoConfigured(cfg),
        });
      }
      if (req.method === 'POST' && path === '/anchor') return await handleAnchor(req, res);

      const verify = req.method === 'GET' && path.match(/^\/verify\/([^/]+)$/);
      if (verify) return await handleVerify(verify[1], res);

      return send(res, 404, { error: 'Not found.' });
    } catch (error) {
      console.error('Request failed:', error.message);
      return send(res, error.status && error.status < 600 ? error.status : 500, {
        error: error.message || 'Unexpected error.',
      });
    }
  });
}

// Start the server when run with `node src/server.js`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cfg = loadConfig();
  const missing = [
    ['SUPABASE_URL', cfg.supabaseUrl],
    ['SUPABASE_ANON_KEY', cfg.supabaseAnonKey],
    ['SUPABASE_SERVICE_ROLE_KEY', cfg.supabaseServiceKey],
  ].filter(([, value]) => !value);
  if (missing.length) {
    console.error(`Missing required settings: ${missing.map(([k]) => k).join(', ')}. See .env.example.`);
    process.exit(1);
  }
  if (!isCardanoConfigured(cfg)) {
    console.warn('Warning: Cardano is not configured yet, so /anchor will answer 503 until you add the wallet words (CARDANO_WALLET_MNEMONIC) to .env.');
  }
  createAnchorServer(cfg).listen(cfg.port, () => {
    console.log(`Cardano anchor service on http://localhost:${cfg.port} (${cfg.network})`);
  });
}
