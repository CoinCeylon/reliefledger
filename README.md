# DisasterFund

**Transparent funds. Private beneficiaries. Verifiable accountability.**

- **Live Demo:** https://disasterfund-five.vercel.app/dashboard
- **Public Portal:** https://disasterfund-five.vercel.app/portal
- **Demo Video:** https://youtu.be/ZA9RuMzRCjs

---

## Project Overview

DisasterFund is a humanitarian relief management platform that connects donor financial transparency with beneficiary privacy. Donors and auditors need verifiable proof that relief funds were spent and accounted for, while vulnerable beneficiaries need to prove aid eligibility without exposing their identities, national IDs, or locations on a public ledger.

DisasterFund pairs **Cardano Preprod** (for tamper-evident financial report anchoring) with **Midnight Preview** (for zero-knowledge beneficiary eligibility and duplicate-claim prevention) over a role-isolated **Supabase** workspace.

### Target Audience

- **NGOs and humanitarian organizations** managing relief campaigns, procurement, inventory, and aid distribution.
- **Disaster relief coordinators** issuing private eligibility credentials and reconciling physical handoffs.
- **Disaster-affected beneficiaries** redeeming aid packages privately without needing a crypto wallet during automated backend operation.
- **Individual and institutional donors** verifying financial reports and campaign utilization on the public portal.
- **Auditors and accountability organizations** independently checking Cardano report digests and Midnight transaction proofs.

---

## Key Features

- **Campaign & Donation Management:** Create and publish relief campaigns, track funding targets, and record demonstration donations.
- **Procurement & Invoice Evidence:** Record itemized supply purchases with supporting invoice uploads (SHA-256 file fingerprints and safe filename validation).
- **Inventory & Aid Package Management:** Track purchased stock in campaign inventory and bundle items into assignable aid packages.
- **Anonymous Beneficiary Registration:** Register campaign-bound commitments on Midnight and issue one-time private claim codes and QR codes for field handoff.
- **Midnight Zero-Knowledge Eligibility Verification:** Beneficiaries preview their assigned entitlement and redeem their claim code via zero-knowledge proofs without exposing personal identity.
- **Campaign-Specific Duplicate Claim Prevention:** Deterministic campaign-bound nullifiers (`nullifierOf(secret, campaignId)`) prevent reusing the same registered credential within a campaign both on-chain and at the service layer.
- **Inventory-Linked Aid Distribution & Acknowledgement:** Record actual delivered quantities against confirmed claims and allow beneficiaries to acknowledge receipt or report discrepancies.
- **Cardano Financial Report Anchoring & Tamper Detection:** Canonicalize approved campaign financials (`df-report-v1` / `df-report-v2`), anchor their SHA-256 digest on Cardano Preprod, and verify integrity on the public portal.
- **Hybrid Midnight Transaction Funding:** Supports automated backend-funded transactions (`blockchainReady=true`) and an optional Lace-assisted fallback (`blockchainReady=false` and `provingReady=true`) against the same v2 contract.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS (`frontend/`)
- **Database, Auth & Edge Functions:** Supabase PostgreSQL with Row Level Security (RLS), Supabase Storage, and Deno Edge Functions (`supabase/`)
- **Financial Anchoring:** Cardano Preprod, Eternl wallet (`@meshsdk/core`, `@meshsdk/transaction`), Koios Preprod API
- **Privacy & ZK Proofs:** Midnight Preview, Compact (`eligibility-v2.compact`), Midnight Proof Server (`9.0.2`), Lace Midnight Preview DApp Connector (`@midnight-ntwrk/dapp-connector-api`), Node.js service (`midnight/`)

---

## Cardano Integration

Approved campaign financial reports are serialized into a deterministic canonical JSON snapshot and hashed with **SHA-256**. NGOs anchor that 64-character digest to **Cardano Preprod** in a metadata-only transaction signed with Eternl under CIP-10 label `100000`.

Anyone visiting the Public Portal can recompute the snapshot's SHA-256 digest in the browser and verify it against the on-chain metadata retrieved by the `cardano-public-verify` Edge Function (backed by Koios Preprod v1). Any post-publication edit to underlying report figures produces a hash mismatch.

---

## Midnight Integration

Beneficiary privacy is powered by a single deployed Midnight Preview contract (`eligibility-v2.compact`, address `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`):

1. **Automated Backend Funding (`blockchainReady=true`):** When the Midnight backend wallet (`server-v2.ts`) is synchronized and funded with `tDUST`, it generates ZK proofs via the local proof server (`127.0.0.1:6300`) and submits `registerBeneficiary` and `claimAid` transactions automatically. Under this mode, NGOs and beneficiaries remain wallet-free.
2. **Lace-Assisted Fallback (`blockchainReady=false` and `provingReady=true`):** While the backend wallet is still synchronizing `tDUST`, the server constructs and proves a `PreBinding` transaction using its server-side `organizerSecret` (never exposed to the browser). The user approves fee funding and submission via **Lace Midnight Preview** (`balanceUnsealedTransaction` + `submitTransaction`), and the backend reconciles the confirmed transaction against the Preview indexer's `raw` `ContractCall` fingerprint.

Both funding modes target the **same deployed v2 contract** (`4c33e685...`) and share durable Supabase operation reservations (`midnight_operation_reservations`) to enforce concurrency locks, replay protection, and idempotent reconciliation. Historical verification support for earlier contract records is preserved in the public verification service.

---

## Blockchain Verification Evidence

All transactions below are independently verifiable on Cardano Preprod and Midnight Preview:

- **Cardano Preprod (`df-report-v1` Financial Report Anchor):**
  - **Transaction Hash:** `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`, `confirmed`, Metadata Label `100000`)
  - **Explorer:** https://preprod.cardanoscan.io/transaction/d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe
- **Midnight Preview (Protocol B v2 `eligibility-v2.compact`):**
  - **Contract Address:** `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`
  - **Beneficiary Registration (`registerBeneficiary`):** `0052f86327e9035ce79ae3af65249e1a836f7a1770a116e2674f538698604ac6bc` (Block `#527365`, `SUCCESS`)
  - **Beneficiary Claim (`claimAid`):** `007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b` (Block `#527370`, `SUCCESS`)
  - **Public Indexer:** `https://indexer.preview.midnight.network/api/v4/graphql`

---

## Installation and Running Locally

> **Shell Note:** Scripts in `midnight/package.json` use POSIX inline environment syntax (`MIDNIGHT_NETWORK=preview ...`). On Windows PowerShell, set `$env:MIDNIGHT_NETWORK="preview"` before running `vite-node` or `vitest`, or run the scripts from Git Bash / WSL2.

### 1. Prerequisites

- **Node.js** `>= 22.0.0` and `npm`
- **Git**
- **Docker** (for the Midnight ZK proof server `midnightntwrk/proof-server:9.0.2`)

### 2. Clone the Repository

```bash
git clone https://github.com/CoinCeylon/reliefledger.git
cd reliefledger
```

### 3. Configure Supabase and Apply Migrations

For an independent self-hosted deployment, create your own Supabase project, link it, push the database migrations, and deploy the Cardano Edge Functions:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push --remote --include-all
npx supabase functions deploy cardano-public-verify
npx supabase functions deploy cardano-preprod
```

In **Supabase Dashboard → Authentication → URL Configuration**, add `http://localhost:3000` and `http://localhost:3000/**` (plus your hosted URL if applicable) to **Redirect URLs**. Both Edge Functions query public Koios Preprod REST endpoints (`https://preprod.koios.rest/api/v1`) and require no extra Cardano API keys.

### 4. Install Midnight Dependencies

```bash
cd midnight
npm install --legacy-peer-deps
```

### 5. Start the Docker Proof Server (`127.0.0.1:6300`)

```bash
docker run -d --name disasterfund-midnight-proof-server --restart unless-stopped -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
```

### 6. Generate and Fund a Midnight Preview Wallet

```bash
npm run new-wallet:preview
```

Fund the generated `mn_addr_preview...` address with `tNIGHT` from the Midnight Preview faucet and allow time for `tDUST` generation before submitting automated transactions.

### 7. Configure the Backend Environment (`midnight/.env.preview`)

Copy `midnight/.env.example` to `midnight/.env.preview` and set your generated `MIDNIGHT_PREVIEW_SEED`, your Supabase credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), and `ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173`.

Never commit `midnight/.env.preview`, wallet seeds, `SUPABASE_SERVICE_ROLE_KEY`, `organizerSecretHex`, or real beneficiary claim codes.

### 8. Deploy the v2 Contract (Independent Installations)

Independent deployments must deploy their own contract instance so they hold its `organizerAuthority` (the hosted contract `4c33e685...` cannot be operated with an independently generated organizer secret):

```bash
npm run deploy:v2:preview
```

### 9. Start the Midnight Backend (`127.0.0.1:8788`)

```bash
npm run serve:v2:preview
```

Verify readiness at `http://127.0.0.1:8788/health`:
- `provingReady: true` indicates the local proof server (`127.0.0.1:6300`) is healthy and Lace-assisted proving is available.
- `blockchainReady: true` indicates the backend wallet has finished syncing `tDUST` and automated wallet-free transactions are active.

### 10. Configure and Start the Frontend (`frontend/.env.local`)

Copy `frontend/.env.example` to `frontend/.env.local`.

- **Hosted Demonstration Configuration** (connects to the public RLS-protected demo Supabase project and hosted contract):

```env
VITE_SUPABASE_URL=https://xjhbfwdikzbxzpthvcjs.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_IwmOEvsKv0QUySjTAv8w4A_WBoYKyEh
VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS=4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37
VITE_MIDNIGHT_API_URL=http://localhost:8788
```

- **Independent Self-Hosted Configuration:** Replace `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS` with your own Supabase project values and your deployed v2 contract address from Step 8.

Install dependencies and start the frontend:

```bash
cd ../frontend
npm ci
npm run dev -- --port 3000
```

---

## Testing

### Frontend Unit & Workflow Tests

```bash
cd frontend
npm test
npx tsx --test src/services/midnight/laceAssistedPocService.test.ts
npm run build
```

### Midnight Compact Circuit & Service Tests

```bash
cd midnight
MIDNIGHT_NETWORK=preview npx vitest run src/test/eligibility-v2.test.ts src/test/server-v2.test.ts src/service/lace-assisted-poc.test.ts src/service/supabaseReservationStore.test.ts
```

*(Note: `lace-assisted-poc.test.ts` requires the local Midnight proof server on `127.0.0.1:6300` and network access to the Midnight Preview indexer.)*

---

## Sustainability and Future Development

- **Infrastructure & Funding Model:** Keeping the frontend static while running a single backend service and local proof server keeps hosting overhead low, though operators must still budget for VPS compute and testnet/mainnet transaction fees (`ADA` / `DUST`) when running automated wallet-free flows.
- **Open-Source Adoption:** Licensed under Apache 2.0 so humanitarian organizations can audit, self-host, and adapt the platform without vendor lock-in.
- **Future Roadmap:** Multi-organizer contract governance for independent NGOs, reusable multi-period beneficiary credentials, and third-party security audits prior to any mainnet deployment.

---

## Current Limitations

- **Testnet Deployment:** Currently runs exclusively on **Cardano Preprod** and **Midnight Preview** testnets (`tADA`, `tNIGHT`, `tDUST`).
- **Credential-Level Uniqueness:** Duplicate claim prevention applies to the same registered credential within a campaign, not necessarily the same real-world person without an external identity issuer.
- **Simulated Donations & Synthetic Beneficiaries:** Public portal donations are demonstration records (no real fiat or card processing), and all beneficiary credentials are synthetic with no real-world PII collected.
- **Service Availability:** Automated Midnight transactions require the backend service and local proof server to be online; when the backend wallet is syncing `tDUST`, Lace-assisted fallback requires the Lace Midnight Preview browser extension with `tDUST`.
- **Blockchain Verification Scope:** Cardano anchoring proves a published report has not changed since anchoring, and Midnight proofs verify eligibility-rule satisfaction; neither proves the original truthfulness of off-chain invoices or physical aid deliveries.

---

## License

Licensed under the **Apache License, Version 2.0**. See [LICENSE](./LICENSE).
