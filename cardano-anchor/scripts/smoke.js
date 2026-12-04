// One-off check that your wallet, chain provider (Koios) and Mesh setup really work.
// Sends ONE tiny transaction to Preprod with a fake record hash, then reads it
// back from the chain.   Run:  npm run smoke
//
// This is the only part of the project that could not be tested without internet
// access, so run it before wiring up the UI.

import { createHash } from 'node:crypto';
import { loadConfig } from '../src/server.js';
import { submitAnchorTx, fetchOnChainMetadata, explorerUrl } from '../src/cardano.js';

const cfg = loadConfig();
const fakeHash = createHash('sha256').update(`smoke-test-${Date.now()}`).digest('hex');
const metadata = {
  app: 'DisasterFund',
  v: 1,
  type: 'smoke-test',
  campaign: '00000000-0000-4000-8000-000000000000',
  record: '00000000-0000-4000-8000-000000000001',
  hash: fakeHash,
};

console.log('Sending test transaction to', cfg.network, '...');
const txHash = await submitAnchorTx(cfg, metadata);
console.log('Submitted:', txHash);
console.log('Explorer :', explorerUrl(cfg.network, txHash));

console.log('Waiting for it to appear on-chain (up to ~2 minutes)...');
for (let i = 0; i < 24; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const found = await fetchOnChainMetadata(cfg, txHash);
  if (found) {
    console.log('On-chain metadata:', JSON.stringify(found));
    console.log(found.hash === fakeHash ? 'SUCCESS: hash matches.' : 'MISMATCH: check the metadata above.');
    process.exit(found.hash === fakeHash ? 0 : 1);
  }
}
console.log('Not seen yet. The transaction may still confirm; open the explorer link above.');
