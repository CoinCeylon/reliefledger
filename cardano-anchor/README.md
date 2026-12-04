# DisasterFund - Cardano anchor service

Writes a **fingerprint (SHA-256 hash)** of a donation, expense or distribution to the
Cardano **Preprod testnet**, saves the transaction reference in Supabase, and lets
anyone verify it later. No beneficiary data ever goes on-chain.

```
NGO dashboard --"Anchor"--> this service --hash in metadata--> Cardano Preprod
Public portal --"Verify"--> this service --re-hash DB record + read chain--> verdict
```

## One-time setup

1. **Database.** In the Supabase SQL Editor run
   `supabase/migrations/20261203000000_chain_anchors.sql`.
2. **Chain data provider.** Nothing to sign up for. The service uses **Koios**
   (free, no key). Blockfrost closed to new accounts on 1 Dec 2026 and shuts Preprod
   on 30 Dec 2026, so it is only a legacy option (`CHAIN_PROVIDER=blockfrost`).
3. **Install.**
   ```
   cd cardano-anchor
   npm install
   cp .env.example .env      # then fill it in
   ```
   You need the Supabase **service-role** key in `.env` (Project Settings -> API).
   It is secret: server only, never in `frontend/`, never committed.
4. **Wallet (testnet only).** `npm run new-wallet` prints 24 words and an address.
   Put the words in `.env` as `CARDANO_WALLET_MNEMONIC`, then paste the address into the
   Cardano Preprod faucet to get free test ADA.
5. **Check it works.** `npm run smoke` sends one test transaction and reads it back.
   Do this before anything else; if it prints `SUCCESS` the Cardano side is good.
6. **Run.** `npm start` -> http://localhost:8787 (`/health` should answer).
7. **Frontend.** Add `VITE_ANCHOR_API_URL="http://localhost:8787"` to `frontend/.env.local`.

## Tests

`npm test` runs 15 tests with no internet, wallet or database (Cardano and Supabase are
replaced by stand-ins). The real Mesh transaction code is exercised only by `npm run smoke`.

## API

| Call | Who | What |
|---|---|---|
| `POST /anchor` `{recordType, recordId}` + `Authorization: Bearer <supabase token>` | NGO staff | Hash record, send to Cardano, save tx. Safe to click twice (one transaction per record). |
| `GET /verify/:anchorId` | Public | `verdict`: `verified`, `pending_confirmation`, `record_changed`, `record_missing`, `chain_mismatch` |
| `GET /health` | Anyone | Status |

Public listing of anchors for the portal: Supabase function `get_public_chain_anchors(campaign_id)`
(published campaigns only).

## What goes on-chain

Under metadata label `1337`:

```json
{ "app": "DisasterFund", "v": 1, "type": "expense",
  "campaign": "<uuid>", "record": "<uuid>", "hash": "<sha-256 hex>" }
```

The hash covers the record's amount, category/description, ids and timestamp. If anyone
edits the record in the database afterwards, `verify` reports `record_changed`.

## Honest limits (say these in the pitch)

- Anchoring proves *this record existed in this form at this time*. It does **not** prove
  the aid was physically delivered.
- The NGO controls what it records. Evidence and trusted attestations still matter.
- One Cardano transaction per record is fine for a demo; production would batch.
