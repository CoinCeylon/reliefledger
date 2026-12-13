# DisasterFund (ReliefLedger)

**Transparent funds. Private beneficiaries. Verifiable accountability.**

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![Cardano Preprod](https://img.shields.io/badge/Cardano-Preprod-0033AD)](https://preprod.cardanoscan.io/transaction/d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe)
[![Midnight Preview](https://img.shields.io/badge/Midnight-Preview-6E56CF)](https://indexer.preview.midnight.network/api/v4/graphql)

> **Demo Video:** *Pending — Official demonstration video URL not yet supplied. See [DEMO.md](./DEMO.md) for the 3-minute recording script and checklist.*  
> **Live Demo:** https://disasterfund-five.vercel.app (Hosted on Vercel; Midnight Preview backend bridged via Cloudflare Quick Tunnel during live demos. See [docs/deployment/hosting-guide.md](./docs/deployment/hosting-guide.md).)

---

## Problem Statement

During humanitarian emergencies, relief organizations face an acute trust and privacy dilemma:
1. **Financial opacity:** Donors and auditors struggle to verify whether published financial reports match what was originally disclosed, or whether figures were quietly altered after publication.
2. **Beneficiary privacy risk:** Putting beneficiary names, national IDs, phone numbers, or addresses onto a public blockchain endangers vulnerable people.
3. **Duplicate aid claims:** Without privacy-preserving deduplication, coordinators either store centralized PII lists or risk double-dipping across distributions.
4. **Accountability gap:** Donors need proof that funds were accounted for and aid reached eligible recipients without exposing who those recipients are.

## Our Solution

**DisasterFund** combines a modern humanitarian relief management platform (React + TypeScript + Supabase PostgreSQL with Row-Level Security) with dual-chain verification:
- **Cardano Preprod** anchors canonical SHA-256 fingerprints of approved public financial reports so anyone can detect post-publication tampering without a wallet.
- **Midnight Preview** enables anonymous, campaign-bound zero-knowledge beneficiary registration and one-time claim-code redemption, preventing duplicate claims at the smart-contract level without storing beneficiary PII on-chain or in Supabase.

## Target Audience

- **NGOs and humanitarian organizations** managing disaster relief campaigns, donations, expenses, and aid distributions.
- **Disaster relief coordinators** issuing private one-time aid credentials and reconciling physical deliveries.
- **Disaster-affected beneficiaries** redeeming aid claims privately via QR code or claim code without needing a crypto wallet.
- **Individual and institutional donors** verifying financial report integrity and privacy-preserving eligibility proofs.
- **Auditors and accountability organizations** performing independent, zero-trust verification against public blockchain indexers.

## Key Features

- **Campaign management:** Create, fund, track, and publish disaster relief campaigns with strict organization-scoped RLS.
- **Donation and expense tracking:** Record simulated/demo donations and itemized expenses with live remaining-balance accounting.
- **Anonymous beneficiary registration:** NGO staff register synthetic/anonymous commitments on Midnight without storing beneficiary PII.
- **Private QR-code credential handoff:** One-time 64-hex claim codes and printable/scannable QR handoffs shown once to staff and never persisted in plaintext.
- **Wallet-free aid claims:** Beneficiaries redeem one-time credentials on the public portal without installing a browser wallet extension.
- **Campaign-bound eligibility proofs:** Protocol B v2 binds every commitment to `(secret, campaignId)` via `persistentHash(["df:leaf:v2:", secret, campaignId])`.
- **Contract-level duplicate-claim prevention:** Deterministic campaign-bound nullifiers (`nullifierOf(secret, campaignId)`) reject repeat claims in the Compact circuit.
- **Aid distribution reconciliation:** NGO staff link confirmed Midnight claims to physical aid distribution records (`/distributions/from-claim`).
- **Financial report anchoring:** Deterministic canonical JSON snapshots (`df-report-v1`) hashed with SHA-256 and anchored on Cardano Preprod (metadata label `100000`).
- **Independent public verification:** Donors verify Cardano anchors via Koios Preprod Edge Functions and Midnight claims directly via the Midnight Preview GraphQL indexer.
- **Read-only financial tamper detection:** Recomputes canonical SHA-256 digests in-browser and flags `content_changed` / `metadata_mismatch` / `tx_not_found` states.

---

## Architecture

```mermaid
flowchart LR
  NGO["NGO Operator (React Dashboard)"] -->|"Campaigns, Expenses, Distributions"| SB["Supabase (Auth + Postgres RLS)"]
  NGO -->|"Register Beneficiary (JWT)"| MNB["Independent Midnight v2 Backend (:8788)"]
  MNB -->|"ZK Proofs (Private Loopback)"| PROVER["Internal Docker Proof Server (:6300)"]
  MNB -->|"Submit Register & Claim Txs"| MN["Midnight Preview Contract (4c33e685...)"]
  NGO -->|"Anchor Report SHA-256 (Eternl)"| ADA["Cardano Preprod (Label 100000)"]
  DONOR["Public Donor / Beneficiary (/portal)"] -->|"Approved Public Data"| SB
  DONOR -->|"Wallet-Free Claim Code"| MNB
  DONOR -->|"Verify Report Digest"| KOIOS["Supabase Edge Function -> Koios Preprod"]
  KOIOS --> ADA
  DONOR -->|"Verify Eligibility Tx (No Wallet)"| MNIDX["Midnight Preview GraphQL Indexer"]
  MNIDX --> MN
```

---

## Why Cardano?

Cardano Preprod provides low-cost, deterministic **public financial integrity**:
1. Approved public campaign financials are serialized into a deterministic canonical JSON snapshot (`df-report-v1`, excluding all PII and internal DB fields).
2. The browser computes a 64-character lowercase **SHA-256** digest of the exact UTF-8 canonical bytes.
3. The NGO signs a metadata-only transaction in **Eternl** under CIP-10 private-use label `100000`.
4. Anyone on `/portal` can independently recompute the SHA-256 digest and compare it against the on-chain digest retrieved via `supabase/functions/cardano-public-verify` (Koios Preprod v1) to detect post-publication tampering.

## Why Midnight?

Midnight Preview provides **zero-knowledge privacy for vulnerable beneficiaries**:
1. **Primary Beneficiary Workflow — Protocol B v2 (`eligibility-v2.compact`, `4c33e685...`):** NGOs register anonymous campaign-bound commitments (`registerBeneficiary`) and issue one-time claim codes. Beneficiaries redeem them publicly (`claimAid`) without a wallet; the Compact circuit verifies Merkle membership, checks campaign binding, and inserts a deterministic nullifier (`nullifierOf(secret, campaignId)`) to prevent duplicate claims while keeping all secrets private.
   - **Hybrid Funding Modes (`server-v2.ts` + `midnight_operation_reservations`):**
     - **Automated Backend Mode (`blockchainReady=true`):** The backend wallet funds, balances, and submits transactions automatically so NGOs and beneficiaries remain completely wallet-free.
     - **Lace-Assisted Fallback Mode (`blockchainReady=false && provingReady=true`):** While the backend wallet's `tDUST` is synchronizing, the server still generates the ZK proof (`PreBinding` transaction) using its private `organizerSecret` (never exposed to the browser), and the user can fund and submit the transaction via **Lace Midnight Preview** (`balanceUnsealedTransaction` + `submitTransaction`). The server reconciles confirmed transactions against the Preview indexer's `raw` `ContractCall` fingerprint using durable Supabase operation reservations (`20261216000000_midnight_operation_reservations.sql`).
2. **Advanced Policy-Scoped Workflow — Protocol A (`b208cc65...`, preserved):** Supports NGO-side local proving (`localhost:6300` + Lace Midnight wallet) of disaster-zone and eligibility-tier policies (`claimAidPackage`).
3. **Historical Protocol B v1 (`1bbdd860...`, preserved in allowlist):** Retained strictly for independent verification of earlier testnet records; new campaigns default exclusively to Protocol B v2.

---

## Live Blockchain Evidence

| Network | Role | Contract / Metadata | Verified Transaction & Explorer / Indexer |
| --- | --- | --- | --- |
| **Cardano Preprod** | Financial Report Anchor (`df-report-v1`, `Pera flooad`) | Metadata Label `100000` | [`d40e53ec...4949c0fe`](https://preprod.cardanoscan.io/transaction/d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe) (Block `5517008`) |
| **Midnight Preview** | Protocol B v2 Deploy (`eligibility-v2.compact`) | `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37` | `00a39574f3c2501c524f521c8fc66bef87ad71ebd0d3a50fd86de7ede5f42f818b` (Block `#520399`, `SUCCESS`) |
| **Midnight Preview** | Protocol B v2 `registerBeneficiary` (`Pera flooad`) | `4c33e685...6ebf8b37` | `0052f86327e9035ce79ae3af65249e1a836f7a1770a116e2674f538698604ac6bc` (Block `#527365`, `SUCCESS`) |
| **Midnight Preview** | Protocol B v2 `claimAid` (`Pera flooad`) | `4c33e685...6ebf8b37` | `007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b` (Block `#527370`, `SUCCESS`) |
| **Midnight Preview** | Protocol A `claimAidPackage` (Preserved) | `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2` | `003e47333e80d2d54658d69a21185f36dd8e9ecf30f5e482434fa4d109625e5871` (Block `#513827`, `SUCCESS`) |
| **Midnight Preview** | Historical Protocol B v1 (Allowlist) | `1bbdd86094c773238a46d95b00449eb9a06bc8ed906c39499d7d8ca0fde1e257` | Preserved for historical verification |

Verify Midnight transactions directly against the public Midnight Preview GraphQL Indexer: `https://indexer.preview.midnight.network/api/v4/graphql`. See [docs/verification/midnight-preview-deployment.md](./docs/verification/midnight-preview-deployment.md) for full indexer hashes and block details.

---

## Sustainability and Adoption *(Proposed Roadmap — Not Existing Customers or Revenue)*

- **Initial NGO pilot deployments (proposed):** Partner with regional disaster-response NGOs for low-risk parallel pilots on testnets before any production rollout.
- **Affordable hosting and maintenance (proposed):** Static frontend on Vercel (\$0–\$20/mo) paired with a single 4–8 GB VPS (~\$12–\$24/mo) running the Midnight backend and internal proof server.
- **Free beneficiary and donor access:** Beneficiaries never pay gas or need crypto wallets; public verification is free for all donors.
- **Potential institutional support / managed hosting (proposed):** Optional managed SaaS tiers or humanitarian grant-funded instances for larger NGOs and institutional donors.
- **Open-source adoption (Apache 2.0):** Permissive licensing allows humanitarian organizations to audit, self-host, or extend DisasterFund without vendor lock-in.
- **Localized and mobile-first accessibility:** Responsive `375px` mobile UI with QR handoff for low-bandwidth field conditions, expandable to local languages.
- **Long-term infrastructure funding (proposed):** Ecosystem grants, humanitarian innovation funds, and institutional transparency sponsorships.
- **Responsible data governance:** Zero-PII on-chain design with strict database RLS and minimal retention of operational notes.
- **Future mainnet migration (proposed):** Only after formal security audits, multi-organizer governance upgrades, and external identity-issuer integration.
- **Reusable beneficiary credentials & recurring aid entitlements (proposed):** Future Midnight contract iterations will support reusable, multi-period credentials for recurring aid distributions while preserving campaign-bound nullifiers.

---

## Security and Limitations

1. **Testnet deployment:** Currently runs exclusively on **Cardano Preprod** and **Midnight Preview** testnets (`tADA`, `tNIGHT`, `tDUST`).
2. **Synthetic beneficiary credentials:** All demonstration beneficiaries and claim codes are 100% synthetic; no real-world PII is collected.
3. **Simulated donations:** Public portal donations are demo records; no real fiat or payment-card processing occurs.
4. **Single-organizer authority:** `eligibility-v2.compact` binds `organizer` to one key in the contract constructor; multi-NGO independent contracts require a future upgrade.
5. **Service operator trust assumptions:** In Protocol B v2, the Midnight backend (`server-v2.ts`) generates ZK proofs on behalf of beneficiaries (and submits transactions in automated mode, or delegates fee-balancing to Lace in fallback mode while keeping `organizerSecret` strictly on the server), so operators must protect `MIDNIGHT_PREVIEW_SEED`, `organizerSecretHex`, and `SUPABASE_SERVICE_ROLE_KEY`.
6. **Physical delivery remains NGO-reported:** Blockchain proofs verify report integrity and eligibility-claim rules, not real-world physical delivery of relief packages.
7. **Original record truthfulness:** Cardano anchoring proves a financial report has not changed since anchoring; it does not prove the original off-chain receipts were honest.
8. **Public indexer verification scope:** `midnightPublicVerification.ts` verifies transaction inclusion, `SUCCESS` status, and trusted contract address on the Preview indexer without decrypting private inputs.

---

## Evaluation & Reproduction Paths

Judges **do not** need our private wallet seed, organizer secret, Supabase service-role key, or laptop Cloudflare tunnel to inspect, test, or reproduce DisasterFund.

> **Important Security Note (Proof Server vs. Organizer Authority):**  
> Running a local Midnight proof server (`midnightntwrk/proof-server:9.0.2` on `127.0.0.1:6300`) only computes zero-knowledge proofs locally. It does **not** grant organizer authority over our existing deployed contract (`4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`), because `organizerAuthority` is cryptographically bound on-chain in the `eligibility-v2.compact` constructor (`persistentCommit`) to the original deployer's secret. To issue new registrations or claims on-chain independently, an evaluator deploys a fresh `eligibility-v2.compact` instance under their own organizer secret (Path 3).

---

### Path 1: Quick Evaluation (No Setup Required)
Evaluate the live product, public blockchain evidence, and UI immediately:
1. **Hosted Frontend:** Open https://disasterfund-five.vercel.app (or `/portal` for the public transparency portal).
2. **Existing Public Blockchain Evidence:**
   - **Cardano Preprod Report Anchor:** View campaign `Pera flooad` (`/portal/campaigns/0bb68ad0-8798-42e4-84b8-82b303e68888`) and verify transaction [`d40e53ec...49c0fe`](https://preprod.cardanoscan.io/transaction/d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe) independently via the deployed `cardano-public-verify` Edge Function (Koios Preprod) and run the read-only **Financial Tamper Detection** demo.
   - **Midnight Preview Verification:** Public Midnight claim proofs on `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37` verify directly against the public Midnight Preview GraphQL indexer (`https://indexer.preview.midnight.network/api/v4/graphql`) without any wallet or proof server.
3. **Demo Mode (No Account or Backend Needed):** Open `/dashboard` and click **Open Fictional Demo Sandbox** to explore NGO campaign, expense, beneficiary, and distribution workflows with consistent synthetic data.
4. **Demo Video:** *Pending — Official 3-minute demonstration video URL will be added here once supplied (see [DEMO.md](./DEMO.md)).*

---

### Path 2: Automated Technical Evaluation (Fresh Clone, 66 Tests, Zero Private Credentials)
Verify all TypeScript checks, compiled Compact circuit tests, backend handler tests, frontend unit tests, and the production build from a clean clone without any `.env` files, Docker containers, or wallet seeds:
1. **Prerequisites:** Node.js `>= 22.0.0`, npm, Git (tested on Windows 11 + PowerShell and Linux/macOS shells).
2. **Clone `main`:**
   ```bash
   git clone https://github.com/CoinCeylon/reliefledger.git
   cd reliefledger
   ```
3. **Compiled Midnight Protocol A prototype (`8/8` tests):**
   ```bash
   cd prototypes/midnight-eligibility
   npm ci
   npm run typecheck && npm test
   ```
4. **Midnight Protocol B v2 compiled circuits & backend handler (`8/8` tests):**
   ```bash
   cd ../../midnight
   npm install --legacy-peer-deps
   npx vitest run src/test/eligibility-v2.test.ts src/test/server-v2.test.ts
   ```
5. **Frontend lint, unit tests (`50/50`), and production build:**
   ```bash
   cd ../frontend
   npm ci
   npm run lint && npm test && npm run build
   ```

---

### Path 3: Independent Full-Stack Reproduction (Evaluator's Own Supabase & Midnight Authority)
Run the entire stack independently under your own Supabase project, Midnight Preview wallet, and `eligibility-v2.compact` contract deployment:

1. **Prerequisites:**
   - **OS:** Windows 10/11 (PowerShell 5.1+ / WSL2), macOS, or Linux.
   - **Runtime:** Node.js `>= 22.0.0`, npm, Git, Docker Desktop / Docker Engine (with `>= 4 GB` RAM allocated for the Midnight ZK proof server).
2. **Supabase Project & Migrations:**
   - Create a free Supabase project and link it via CLI:
     ```bash
     npx supabase link --project-ref <your-project-ref>
     npx supabase db push --remote --include-all
     ```
   - In **Supabase Dashboard → Authentication → URL Configuration**, add `http://localhost:3000` (and `http://localhost:3000/**`) to **Redirect URLs**.
3. **Deploy Cardano Verification Edge Functions:**
   ```bash
   npx supabase functions deploy cardano-public-verify --project-ref <your-project-ref>
   npx supabase functions deploy cardano-preprod --project-ref <your-project-ref>
   ```
4. **Start the Midnight Docker Proof Server (`127.0.0.1:6300` private loopback):**
   ```bash
   docker run -d --name disasterfund-midnight-proof-server --restart unless-stopped -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
   ```
   *(Or use `docker compose -f midnight/compose.yml up -d proof-server`. Verify with `curl http://127.0.0.1:6300/health`.)*
5. **Generate & Fund an Independent Midnight Preview Wallet:**
   ```bash
   cd midnight
   npm install --legacy-peer-deps
   npm run new-wallet:preview
   ```
   - Copy `midnight/.env.example` to `midnight/.env.preview`, set `MIDNIGHT_PREVIEW_SEED` to the generated seed, and fund the printed `mn_addr_preview...` address with `tNIGHT` from the Midnight Preview faucet (and wait for `tDUST` generation).
6. **Generate Organizer Secret & Deploy Your Own `eligibility-v2.compact` Contract:**
   - Optionally set `MIDNIGHT_ORGANIZER_SECRET_HEX` (64 hex chars) in `midnight/.env.preview`, or let the deploy script generate a fresh cryptographic secret automatically:
     ```bash
     npm run deploy:v2:preview
     ```
   - This deploys `midnight/contracts/eligibility-v2.compact` under your own `organizerAuthority` and writes `midnight/deployment-v2.preview.json` (gitignored).
7. **Configure & Start the Independent Midnight v2 Backend (`127.0.0.1:8788`):**
   - Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173` in `midnight/.env.preview`.
   - Start the backend:
     ```bash
     npm run serve:v2:preview
     ```
   - Wait for initial Preview wallet sync to complete and `http://127.0.0.1:8788/health` to return `{"ok":true,...}`.
8. **Configure & Start the Frontend (`frontend/.env.local`):**
   - Copy `frontend/.env.example` to `frontend/.env.local` and set:
     ```env
     VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
     VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
     VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS=<your-deployed-contract-address>
     VITE_MIDNIGHT_API_URL=http://localhost:8788
     ```
   - Start the dev server:
     ```bash
     cd ../frontend
     npm ci
     npm run dev -- --port 3000
     ```
9. **Execute Complete Workflow (Registration → Claim → Duplicate Rejection → Fulfillment):**
   - Sign up / sign in on `http://localhost:3000/dashboard`, create & publish a campaign, open **Beneficiaries → Register beneficiary** to register a synthetic commitment on-chain and receive a one-time claim code / QR.
   - Redeem the claim code on `http://localhost:3000/portal/campaigns/<id>`, confirm the Midnight transaction, attempt a second redemption with the same code to verify contract-level duplicate rejection, and record aid handoff in **Beneficiaries** (`/distributions/from-claim`).

#### Verification Status of Instructions
- **Verified in this environment:** Path 1 (hosted frontend HTTP routes, `cardano-public-verify` Edge Function, Midnight Preview GraphQL indexer), Path 2 (fresh-clone 66/66 tests, lint, typecheck, and production build), and individual Path 3 components (`midnight/compose.yml`, `proof-server:9.0.2` on `127.0.0.1:6300`, `deploy-v2.ts`, `server-v2.ts`, and Supabase migrations).
- **Not independently executed end-to-end by an external evaluator:** Running Path 3 from scratch against a brand-new external Supabase project and newly funded third-party Midnight Preview faucet wallet has not been executed by an external judge.

### Common Troubleshooting
- **First Midnight wallet sync takes 20–35 minutes:** `deploy-v2.ts` and `server-v2.ts` sync Midnight Preview dust state on cold start; wait for `"Midnight v2 service on http://localhost:8788"`.
- **Yarn 1 cache `ENOENT` on Windows in `midnight/`:** Use `npm install --legacy-peer-deps` instead of `yarn install`.
- **Port `3000` in use:** Vite automatically falls back to `3001`; add `http://localhost:3001` to `ALLOWED_ORIGINS` in `midnight/.env.preview` if needed.

---

## Further Documentation
- [DEMO.md](./DEMO.md) — 3-minute hackathon demo script and recording checklist.
- [SECURITY.md](./SECURITY.md) — Threat model, RLS, privacy guarantees, and honest limitations.
- [JUDGE_QA.md](./JUDGE_QA.md) — Technical & impact Q&A for judges.
- [docs/deployment/hosting-guide.md](./docs/deployment/hosting-guide.md) — Vercel + VPS production hosting guide.
- [docs/verification/midnight-preview-deployment.md](./docs/verification/midnight-preview-deployment.md) — Full Midnight Preview verification record.
