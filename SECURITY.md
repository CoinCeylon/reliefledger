# DisasterFund — Security & Privacy Architecture

## 1. Data Separation & Zero-PII Guarantee
- **Public Portal (`/portal`):** Uses dedicated PostgreSQL `SECURITY DEFINER` RPCs (`get_public_campaigns`, `get_public_campaign_detail`, `get_public_portal_summary`) with `search_path` hardened. Private tables (`expenses`, `distributions` unapproved rows, `activity_logs`, `report_anchors` reserved/cancelled rows) are never exposed to `anon`.
- **Cardano Preprod (`df-report-v1`, label `100000`):** Stores only a 64-character SHA-256 digest of the canonical public report snapshot, schema version, network, and report reference.
- **Midnight Preview (`eligibility.compact`):** Private witnesses (`organizerSecret`, `beneficiarySecret`, `beneficiaryZoneCode`, `beneficiaryTier`, `credentialDigest`) remain strictly inside the NGO's browser and local proof server (`http://127.0.0.1:6300`). Only `organizerAuthority`, `campaignPolicies`, `usedNullifiers`, and `verifiedDistributionCount` are stored on-chain.

## 2. Independent Verification (Zero-Trust Against Supabase Tampering)
- **Cardano:** `PublicReportVerificationPanel` recalculates the canonical SHA-256 digest in-browser from the snapshot and independently verifies inclusion + metadata via `supabase/functions/cardano-public-verify` -> Koios Preprod v1.
- **Midnight:** `midnightPublicVerification.ts` queries `https://indexer.preview.midnight.network/api/v4/graphql` directly from the browser (no wallet or proof server needed) and verifies `transactionResult.status === 'SUCCESS'` and `ContractCall.address === b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`. Forged, failed, truncated, or mismatched-contract references are rejected and never shown as confirmed.

## 3. Infrastructure & Production Security
- **No Wallet Secrets in Code or DB:** Signing happens exclusively in Eternl (Cardano) and Lace (Midnight) browser extensions.
- **No Service-Role Keys in Frontend:** `frontend/.env` uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- **Local Proof Server Boundary:** Private beneficiary witnesses are sent only to the NGO's local Docker prover (`http://127.0.0.1:6300` or `/midnight-prover` in Vite dev/preview), never to an untrusted remote proving endpoint.
- **Blockchain/DB Reconciliation:** Confirmed Midnight policy and claim transactions are persisted to `localStorage` before Supabase writes, allowing safe retry if Supabase is temporarily unreachable or the browser refreshes.

## 4. Known Limitations & Honest Scope
1. **Self-Reported Off-Chain Inputs:** Midnight proves that the submitted synthetic credential satisfies the campaign's zone/tier policy and has not been double-claimed; in production, `credentialDigest` should be signed by an external humanitarian/government identity issuer.
2. **Single-Organizer Authority in Current Contract:** The deployed contract (`b208cc65...`) binds `organizerAuthority` to a single organizer key in its constructor. Multi-NGO policy registration requires a future contract upgrade with a multi-organizer registry.
3. **Physical Delivery:** Neither Cardano nor Midnight independently proves real-world physical delivery of relief packages; physical audits remain off-chain.
4. **Legacy Truncated Proof Ref:** The first Milestone 5 test claim stored a 16-char prefix (`mn-preview-tx-0027ef9ef1d90c57`); Milestone 7 now stores full 64+ char transaction identifiers so the Midnight indexer can resolve every new claim directly.
