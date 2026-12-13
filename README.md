# DisasterFund

**Transparent funds. Private beneficiaries. Verifiable accountability.**

- **Live Demo:** https://disasterfund-five.vercel.app/dashboard
- **Public Portal:** https://disasterfund-five.vercel.app/portal
- **Demo Video:** https://youtu.be/ZA9RuMzRCjs

---

## Project Overview

DisasterFund is a humanitarian relief management platform that connects donor transparency with beneficiary privacy. During disaster response, donors and auditors need verifiable proof that relief funds were spent and accounted for, while vulnerable beneficiaries need to prove aid eligibility without exposing their identities, national IDs, or locations on a public ledger.

DisasterFund pairs **Cardano Preprod** (for tamper-evident financial report anchoring) with **Midnight Preview** (for zero-knowledge beneficiary eligibility and duplicate-claim prevention) over a role-isolated **Supabase** workspace.

### Target Audience

- **NGOs and humanitarian organizations** managing relief campaigns, procurement, inventory, and aid distribution.
- **Disaster relief coordinators** issuing private eligibility credentials and reconciling physical handoffs.
- **Disaster-affected beneficiaries** redeeming aid packages privately without needing a crypto wallet during normal operation.
- **Individual and institutional donors** verifying financial reports and campaign utilization on the public portal.
- **Auditors and accountability organizations** independently checking Cardano report digests and Midnight transaction proofs.

---

## Live Demo and Demo Video

- **NGO Dashboard (includes Demo Sandbox & Auth):** https://disasterfund-five.vercel.app/dashboard
- **Public Transparency Portal (no login or wallet required):** https://disasterfund-five.vercel.app/portal
- **Demo Video:** https://youtu.be/ZA9RuMzRCjs

---

## Key Features

- **Campaign & Donation Management:** Create and publish relief campaigns, track funding targets, and record demo donations.
- **Procurement & Invoice Evidence:** Record itemized supply purchases with supporting invoice uploads (SHA-256 file fingerprints and safe filename validation).
- **Inventory & Aid Package Management:** Track purchased stock in campaign inventory and bundle items into assignable aid packages.
- **Anonymous Beneficiary Registration:** Register campaign-bound commitments on Midnight and issue one-time private claim codes and QR codes for field handoff.
- **Midnight Zero-Knowledge Eligibility Verification:** Beneficiaries preview their assigned entitlement and redeem their claim code via zero-knowledge proofs without exposing personal identity.
- **Campaign-Specific Duplicate Claim Prevention:** Deterministic campaign-bound nullifiers (`nullifierOf(secret, campaignId)`) prevent double-claiming both on-chain and at the service layer.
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

1. **Automated Backend Funding (`blockchainReady=true`):** When the Midnight backend wallet (`server-v2.ts`) is synchronized and funded with `tDUST`, it generates ZK proofs via the local proof server (`127.0.0.1:6300`) and submits `registerBeneficiary` and `claimAid` transactions automatically. NGOs and beneficiaries remain completely wallet-free.
2. **Lace-Assisted Fallback (`blockchainReady=false` and `provingReady=true`):** If the backend wallet is still synchronizing `tDUST`, the server constructs and proves a `PreBinding` transaction using its server-side `organizerSecret` (never exposed to the browser). The user can fund and submit that transaction via **Lace Midnight Preview** (`balanceUnsealedTransaction` + `submitTransaction`), and the backend reconciles the confirmed transaction against the Preview indexer's `raw` `ContractCall` fingerprint.

Both funding modes target the **same deployed v2 contract** (`4c33e685...`) and share durable Supabase operation reservations (`midnight_operation_reservations`) to enforce concurrency locks, replay protection, and idempotent reconciliation. Historical verification support for earlier contract records is preserved in the public verification service.

---

## Installation and Configuration

### Prerequisites

- **Node.js** `>= 22.0.0` and `npm`
- **Git**
- **Docker** (for the Midnight ZK proof server `midnightntwrk/proof-server:9.0.2`)

### 1. Clone the Repository

```bash
git clone https://github.com/CoinCeylon/reliefledger.git
cd reliefledger
```

### 2. Frontend Configuration (`frontend/.env.local`)

Copy `frontend/.env.example` to `frontend/.env.local`:

```env
VITE_SUPABASE_URL=https://xjhbfwdikzbxzpthvcjs.supabase.co
VITE_SUPABASE_ANON_KEY=<public-supabase-anon-key>
VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS=4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37
VITE_MIDNIGHT_API_URL=http://localhost:8788
```

> **Hosted Demo vs. Independent Self-Hosting:**  
> The `VITE_SUPABASE_URL` and contract address above point to the hosted demonstration environment (with a client-safe public anon key subject to PostgreSQL RLS). For an independent self-hosted deployment, create your own Supabase project, apply the migrations in `supabase/migrations/`, deploy the Edge Functions (`cardano-public-verify`, `cardano-preprod`), and deploy `midnight/contracts/eligibility-v2.compact` under your own organizer key.
>
> Never publish or commit Supabase `service_role` keys, wallet seeds, `organizerSecretHex`, private auth credentials, or real beneficiary claim codes.

### 3. Midnight Backend Configuration (`midnight/.env.preview`)

Copy `midnight/.env.example` to `midnight/.env.preview` and configure your own Midnight Preview seed (`npm run new-wallet:preview`), Supabase project credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), and `ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173`.

If deploying your own contract instance:

```bash
cd midnight
npm install --legacy-peer-deps
npm run deploy:v2:preview
```

---

## Running Locally

1. **Start the Midnight Proof Server (`127.0.0.1:6300`):**

   ```bash
   docker run -d --name disasterfund-midnight-proof-server --restart unless-stopped -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
   ```

2. **Start the Midnight v2 Backend (`http://127.0.0.1:8788`):**

   ```bash
   cd midnight
   npm install --legacy-peer-deps
   npm run serve:v2:preview
   ```

3. **Start the Frontend (`http://localhost:3000`):**

   ```bash
   cd frontend
   npm ci
   npm run dev -- --port 3000
   ```

---

## Testing

### Frontend Tests & Build

```bash
cd frontend
npm test
npx tsx --test src/services/midnight/laceAssistedPocService.test.ts
npm run build
```

### Midnight Service & Durable Reservation Tests

```bash
cd midnight
MIDNIGHT_NETWORK=preview npx vitest run src/service/lace-assisted-poc.test.ts src/service/supabaseReservationStore.test.ts
```

*(Note: `lace-assisted-poc.test.ts` requires the local Midnight proof server on `127.0.0.1:6300` and network access to the Midnight Preview indexer.)*

---

## Sustainability and Future Development

- **Cost-Effective Operations:** Static frontend hosting paired with a single backend node and local proof server keeps recurring infrastructure costs low while keeping beneficiary and donor access free.
- **Open-Source Adoption:** Licensed under Apache 2.0 so humanitarian organizations can audit, self-host, and adapt the platform without vendor lock-in.
- **Future Roadmap:** Multi-organizer contract governance for independent NGOs, reusable multi-period beneficiary credentials, and formal third-party security audits prior to any mainnet deployment.

---

## Current Limitations

- **Testnet Deployment:** Currently runs exclusively on **Cardano Preprod** and **Midnight Preview** testnets (`tADA`, `tNIGHT`, `tDUST`).
- **Simulated Donations:** Public portal donations are demonstration records; no real fiat or card payments are processed.
- **Synthetic Beneficiaries:** All demonstration beneficiaries and claim credentials are synthetic; no real-world PII is collected.
- **Service Availability:** Automated Midnight transactions require the backend service and local proof server to be online; when the backend wallet is syncing `tDUST`, Lace-assisted fallback requires the Lace Midnight Preview browser extension with `tDUST`.
- **Blockchain Verification Scope:** Cardano anchoring proves a published report has not changed since anchoring, and Midnight proofs verify eligibility-rule satisfaction; neither proves the truthfulness of off-chain receipts or physical deliveries.

---

## License

Licensed under the **Apache License, Version 2.0**. See [LICENSE](./LICENSE).
