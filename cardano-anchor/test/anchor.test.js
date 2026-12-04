// Run with: npm test   (no network, no Cardano, no Supabase needed)
// The real Cardano call and the real database are replaced with simple stand-ins
// so we can test every decision the server makes.

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildPayload, canonicalJson, hashPayload, buildChainMetadata } from '../src/canonical.js';
import { createAnchorServer, loadConfig } from '../src/server.js';
import { createRest } from '../src/supabaseRest.js';

const CAMPAIGN = '11111111-1111-4111-8111-111111111111';
const EXPENSE = '22222222-2222-4222-8222-222222222222';
const TX = 'a'.repeat(64);

const expenseRow = () => ({
  id: EXPENSE,
  campaign_id: CAMPAIGN,
  amount: 20000,
  category: 'Medical',
  description: 'First-aid kits',
  created_at: '2026-12-02T08:30:00.123456+00:00',
  evidence_reference: 'private-note',
});

// ---------- canonical hashing ----------------------------------------------

test('hash does not depend on key order', () => {
  assert.equal(hashPayload({ a: 1, b: 2 }), hashPayload({ b: 2, a: 1 }));
  assert.equal(canonicalJson({ b: [2, { d: 1, c: 2 }], a: null }), '{"a":null,"b":[2,{"c":2,"d":1}]}');
});

test('same record gives same hash, formats are normalised', () => {
  const a = hashPayload(buildPayload('expense', expenseRow()));
  const b = hashPayload(
    buildPayload('expense', { ...expenseRow(), amount: '20000.00', created_at: '2026-12-02T14:00:00.123+05:30' }),
  );
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
});

test('changing any anchored field changes the hash', () => {
  const base = hashPayload(buildPayload('expense', expenseRow()));
  assert.notEqual(base, hashPayload(buildPayload('expense', { ...expenseRow(), amount: 20001 })));
  assert.notEqual(base, hashPayload(buildPayload('expense', { ...expenseRow(), description: 'Other' })));
});

test('private fields are not part of the payload', () => {
  assert.equal('evidence_reference' in buildPayload('expense', expenseRow()), false);
});

test('chain metadata strings all fit Cardano 64 byte limit', () => {
  const hash = hashPayload(buildPayload('expense', expenseRow()));
  const meta = buildChainMetadata('expense', expenseRow(), hash);
  for (const value of Object.values(meta)) {
    if (typeof value === 'string') assert.ok(Buffer.byteLength(value) <= 64, value);
  }
});

test('unknown record type is rejected', () => {
  assert.throws(() => buildPayload('beneficiary', expenseRow()));
});

// ---------- server behaviour -----------------------------------------------

function makeFakes({ chain = null, published = true, row = expenseRow(), userCanRead = true } = {}) {
  const state = { anchors: [], submits: [], rpcs: [], row, chain, published };
  const rest = {
    async userGetRow(table, id, jwt) {
      return userCanRead && jwt === 'good-jwt' && id === state.row?.id ? state.row : null;
    },
    async serviceGetRow(table, id) {
      if (table === 'campaigns') return { id, is_published: state.published };
      return state.row && state.row.id === id ? state.row : null;
    },
    async serviceFindAnchor(type, id) {
      return state.anchors.find((a) => a.record_type === type && a.record_id === id) || null;
    },
    async serviceGetAnchor(id) {
      return state.anchors.find((a) => a.id === id) || null;
    },
    async serviceRpc(name, args) {
      state.rpcs.push(name);
      if (name === 'record_chain_anchor') {
        const anchor = {
          id: '33333333-3333-4333-8333-333333333333',
          campaign_id: CAMPAIGN,
          record_type: args.p_record_type,
          record_id: args.p_record_id,
          payload_hash: args.p_payload_hash,
          cardano_tx_hash: args.p_tx_hash,
          network: args.p_network,
          status: 'submitted',
          anchored_at: '2026-12-03T00:00:00Z',
        };
        state.anchors.push(anchor);
        return anchor;
      }
      return null;
    },
  };
  const deps = {
    rest,
    async submitAnchorTx(cfg, metadata) {
      state.submits.push(metadata);
      await new Promise((r) => setTimeout(r, 30));
      return TX;
    },
    async fetchOnChainMetadata() {
      return state.chain;
    },
  };
  return { state, deps };
}

async function withServer(fakes, fn) {
  const cfg = loadConfig({ SUPABASE_URL: 'http://x', ALLOWED_ORIGINS: 'http://localhost:3000' });
  const server = createAnchorServer(cfg, fakes.deps);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const post = (base, body, jwt = 'good-jwt') =>
  fetch(`${base}/anchor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify(body),
  });

test('anchor: needs login, valid input and access to the record', async () => {
  await withServer(makeFakes(), async (base) => {
    assert.equal((await post(base, { recordType: 'expense', recordId: EXPENSE }, null)).status, 401);
    assert.equal((await post(base, { recordType: 'beneficiary', recordId: EXPENSE })).status, 400);
    assert.equal((await post(base, { recordType: 'expense', recordId: 'not-a-uuid' })).status, 400);
    assert.equal((await post(base, { recordType: 'expense', recordId: EXPENSE }, 'other-org-jwt')).status, 404);
  });
  const blocked = makeFakes({ userCanRead: false });
  await withServer(blocked, async (base) => {
    assert.equal((await post(base, { recordType: 'expense', recordId: EXPENSE })).status, 404);
  });
  assert.equal(blocked.state.submits.length, 0, 'nothing may be sent to Cardano without access');
});

test('anchor: success sends the hash once, and a second call does not pay again', async () => {
  const fakes = makeFakes();
  await withServer(fakes, async (base) => {
    const first = await post(base, { recordType: 'expense', recordId: EXPENSE });
    assert.equal(first.status, 201);
    const body = await first.json();
    assert.equal(body.anchor.cardanoTxHash, TX);
    assert.match(body.anchor.explorerUrl, /preprod\.cardanoscan\.io\/transaction\//);

    const expectedHash = hashPayload(buildPayload('expense', expenseRow()));
    assert.equal(fakes.state.submits[0].hash, expectedHash);
    assert.equal(fakes.state.submits[0].record, EXPENSE);
    assert.equal(body.anchor.payloadHash, expectedHash);

    const second = await post(base, { recordType: 'expense', recordId: EXPENSE });
    assert.equal(second.status, 200);
    assert.equal((await second.json()).alreadyAnchored, true);
    assert.equal(fakes.state.submits.length, 1);
  });
});

test('anchor: two simultaneous clicks send only one transaction', async () => {
  const fakes = makeFakes();
  await withServer(fakes, async (base) => {
    const [a, b] = await Promise.all([
      post(base, { recordType: 'expense', recordId: EXPENSE }),
      post(base, { recordType: 'expense', recordId: EXPENSE }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal(fakes.state.submits.length, 1);
  });
});

async function anchored(fakes, base) {
  const res = await post(base, { recordType: 'expense', recordId: EXPENSE });
  return (await res.json()).anchor;
}

test('verify: pending until the transaction is on-chain, then verified', async () => {
  const fakes = makeFakes();
  await withServer(fakes, async (base) => {
    const anchor = await anchored(fakes, base);

    let result = await (await fetch(`${base}/verify/${anchor.id}`)).json();
    assert.equal(result.verdict, 'pending_confirmation');

    fakes.state.chain = { hash: anchor.payloadHash, record: EXPENSE };
    result = await (await fetch(`${base}/verify/${anchor.id}`)).json();
    assert.equal(result.verdict, 'verified');
    assert.equal(result.recordUnchanged, true);
    assert.equal(result.status, 'confirmed');
    assert.ok(fakes.state.rpcs.includes('confirm_chain_anchor'));
    assert.equal('description' in result, false, 'public result must not leak record details');
  });
});

test('verify: detects a record that was edited after anchoring', async () => {
  const fakes = makeFakes();
  await withServer(fakes, async (base) => {
    const anchor = await anchored(fakes, base);
    fakes.state.chain = { hash: anchor.payloadHash, record: EXPENSE };
    fakes.state.row = { ...expenseRow(), amount: 999999 };
    const result = await (await fetch(`${base}/verify/${anchor.id}`)).json();
    assert.equal(result.verdict, 'record_changed');
    assert.equal(result.recordUnchanged, false);
    assert.equal(result.onChain.matches, true);
  });
});

test('verify: detects deleted record and wrong on-chain hash', async () => {
  const fakes = makeFakes();
  await withServer(fakes, async (base) => {
    const anchor = await anchored(fakes, base);

    fakes.state.chain = { hash: 'f'.repeat(64), record: EXPENSE };
    assert.equal((await (await fetch(`${base}/verify/${anchor.id}`)).json()).verdict, 'chain_mismatch');

    fakes.state.chain = { hash: anchor.payloadHash, record: EXPENSE };
    fakes.state.row = null;
    assert.equal((await (await fetch(`${base}/verify/${anchor.id}`)).json()).verdict, 'record_missing');
  });
});

test('verify: unpublished campaigns and bad ids are not public', async () => {
  const fakes = makeFakes();
  await withServer(fakes, async (base) => {
    const anchor = await anchored(fakes, base);
    fakes.state.published = false;
    assert.equal((await fetch(`${base}/verify/${anchor.id}`)).status, 404);
    assert.equal((await fetch(`${base}/verify/not-a-uuid`)).status, 400);
  });
});

test('CORS only allows configured origins', async () => {
  await withServer(makeFakes(), async (base) => {
    const ok = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:3000' } });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    const bad = await fetch(`${base}/health`, { headers: { Origin: 'http://evil.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
  });
});

// ---------- the Supabase helper, against a fake REST server ------------------

test('createRest sends the right requests and rejects bad ids', async () => {
  const seen = [];
  const fake = http.createServer((req, res) => {
    seen.push({ url: req.url, auth: req.headers.authorization, key: req.headers.apikey });
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/rest/v1/expenses')) return res.end(JSON.stringify([{ id: EXPENSE }]));
    if (req.url.startsWith('/rest/v1/rpc/')) return res.end(JSON.stringify({ ok: true }));
    res.statusCode = 401;
    res.end(JSON.stringify({ message: 'JWT expired' }));
  });
  await new Promise((r) => fake.listen(0, r));
  const rest = createRest({
    supabaseUrl: `http://127.0.0.1:${fake.address().port}`,
    supabaseAnonKey: 'anon',
    supabaseServiceKey: 'service',
  });
  try {
    const row = await rest.userGetRow('expenses', EXPENSE, 'user-jwt');
    assert.equal(row.id, EXPENSE);
    assert.equal(seen[0].auth, 'Bearer user-jwt');
    assert.equal(seen[0].key, 'anon');

    await rest.serviceRpc('confirm_chain_anchor', { p_anchor_id: EXPENSE });
    assert.equal(seen[1].auth, 'Bearer service');

    await assert.rejects(rest.userGetRow('expenses', "x' or 1=1", 'jwt'), /Invalid id/);
    await assert.rejects(rest.userGetRow('donations', EXPENSE, 'jwt'), /JWT expired/);
  } finally {
    await new Promise((r) => fake.close(r));
  }
});

// ---------- chain providers (Koios default, Blockfrost legacy) ----------------

import { fetchOnChainMetadata, isCardanoConfigured } from '../src/cardano.js';

test('Koios: reads our metadata label, and returns null until the tx is on-chain', async () => {
  const seen = [];
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, body: JSON.parse(body || '{}') });
      const { _tx_hashes } = JSON.parse(body);
      res.setHeader('Content-Type', 'application/json');
      if (_tx_hashes[0] === 'b'.repeat(64)) {
        return res.end(JSON.stringify([{ tx_hash: _tx_hashes[0], metadata: { 1337: { hash: 'h1', record: 'r1' }, 674: { msg: 'other' } } }]));
      }
      if (_tx_hashes[0] === 'c'.repeat(64)) {
        return res.end(JSON.stringify([{ tx_hash: _tx_hashes[0], metadata: null }]));
      }
      res.end('[]');
    });
  });
  await new Promise((r) => fake.listen(0, r));
  const cfg = loadConfig({ KOIOS_BASE_URL: `http://127.0.0.1:${fake.address().port}/api/v1` });
  try {
    assert.equal(cfg.chainProvider, 'koios');
    assert.deepEqual(await fetchOnChainMetadata(cfg, 'b'.repeat(64)), { hash: 'h1', record: 'r1' });
    assert.equal(await fetchOnChainMetadata(cfg, 'c'.repeat(64)), null);
    assert.equal(await fetchOnChainMetadata(cfg, 'd'.repeat(64)), null);
    assert.equal(seen[0].method, 'POST');
    assert.equal(seen[0].url, '/api/v1/tx_metadata');
  } finally {
    await new Promise((r) => fake.close(r));
  }
});

test('Koios default URLs follow the network; Blockfrost reads json_metadata', async () => {
  assert.equal(loadConfig({}).koiosBaseUrl, 'https://preprod.koios.rest/api/v1');
  assert.equal(loadConfig({ CARDANO_NETWORK: 'mainnet' }).koiosBaseUrl, 'https://api.koios.rest/api/v1');

  const fake = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.includes('e'.repeat(64))) {
      return res.end(JSON.stringify([{ label: '1337', json_metadata: { hash: 'h2' } }]));
    }
    res.statusCode = 404;
    res.end('{}');
  });
  await new Promise((r) => fake.listen(0, r));
  const cfg = loadConfig({ CHAIN_PROVIDER: 'blockfrost', BLOCKFROST_API_KEY: 'k', BLOCKFROST_BASE_URL: `http://127.0.0.1:${fake.address().port}` });
  try {
    assert.deepEqual(await fetchOnChainMetadata(cfg, 'e'.repeat(64)), { hash: 'h2' });
    assert.equal(await fetchOnChainMetadata(cfg, 'f'.repeat(64)), null);
  } finally {
    await new Promise((r) => fake.close(r));
  }
});

test('configured check: Koios needs only wallet words, Blockfrost also needs its key', () => {
  assert.equal(isCardanoConfigured(loadConfig({})), false);
  assert.equal(isCardanoConfigured(loadConfig({ CARDANO_WALLET_MNEMONIC: 'a b c' })), true);
  assert.equal(isCardanoConfigured(loadConfig({ CHAIN_PROVIDER: 'blockfrost', CARDANO_WALLET_MNEMONIC: 'a b c' })), false);
  assert.equal(
    isCardanoConfigured(loadConfig({ CHAIN_PROVIDER: 'blockfrost', CARDANO_WALLET_MNEMONIC: 'a b c', BLOCKFROST_API_KEY: 'k' })),
    true,
  );
});

test('createRest tolerates a Supabase URL that already ends in /rest/v1 or a slash', async () => {
  const paths = [];
  const fake = http.createServer((req, res) => {
    paths.push(req.url);
    res.setHeader('Content-Type', 'application/json');
    res.end('[]');
  });
  await new Promise((r) => fake.listen(0, r));
  const origin = `http://127.0.0.1:${fake.address().port}`;
  try {
    for (const url of [origin, `${origin}/`, `${origin}/rest/v1`, `${origin}/rest/v1/`, ` ${origin} `]) {
      await createRest({ supabaseUrl: url, supabaseAnonKey: 'a', supabaseServiceKey: 's' }).userGetRow('expenses', EXPENSE, 'jwt');
    }
    assert.equal(paths.length, 5);
    for (const p of paths) assert.ok(p.startsWith('/rest/v1/expenses?'), p);
  } finally {
    await new Promise((r) => fake.close(r));
  }
});
