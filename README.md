# DisasterFund (ReliefLedger)

**Transparency for public funds. Privacy for vulnerable people.**

DisasterFund is a humanitarian relief transparency platform built for **UniHack 2026** using **React + TypeScript + Vite**, **Supabase** (PostgreSQL + RLS + Edge Functions), **Cardano Preprod**, and **Midnight Preview**.

---

## Architecture Overview

```mermaid
flowchart LR
  NGO["NGO Operator (Dashboard)"] -->|"Campaigns, Expenses, Distributions"| SB["Supabase (Postgres + RLS)"]
  NGO -->|"ZK Eligibility Proofs"| LACE["Lace Midnight + Local Prover (:6300)"]
  LACE -->|"Private Witnesses Stay Local"| MN["Midnight Preview Contract (b208cc65...)"]
  NGO -->|"Anchor Report SHA-256"| ETERN["Eternl Wallet (Cardano Preprod)"]
  ETERN -->|"Metadata Label 100000 (df-report-v1)"| ADA["Cardano Preprod Ledger"]
  DONOR["Public Donor Portal (/portal)"] -->|"Approved Public Data"| SB
  DONOR -->|"Verify Report Digest"| KOIOS["Supabase Edge Function -> Koios Preprod"]
  KOIOS --> ADA
  DONOR -->|"Verify Eligibility Tx"| MNIDX["Midnight Preview GraphQL Indexer"]
  MNIDX --> MN
```

### Dual-Chain Responsibilities
1. **Cardano Preprod (Financial Report Integrity):**
   - NGOs generate deterministic canonical JSON snapshots of approved public campaign financials (`df-report-v1`), hash them with SHA-256, and anchor the digest under CIP-10 private-use metadata label `100000`.
   - Public donors verify report integrity through a server-side Koios Preprod proxy (`supabase/functions/cardano-public-verify`) without needing a wallet extension.
   - **Verified Live Anchor:** `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`).

2. **Midnight Preview (Privacy-Preserving Beneficiary Eligibility):**
   - **Policy-Scoped Distribution Claims (`b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`):** NGOs prove locally (`localhost:6300` + Lace) that a synthetic beneficiary satisfies the campaign's disaster-zone and eligibility-tier policy without exposing PII (`claimAidPackage`).
   - **Anonymous One-Time Claim Codes — Protocol B v2 (`4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`):** Independently operated Midnight v2 service (`midnight/contracts/eligibility-v2.compact`) where NGOs register campaign-bound commitments (`registerBeneficiary`) and beneficiaries redeem one-time 64-hex claim codes publicly without logging in (`claimAid`), with claims linked to physical distributions (`/distributions/from-claim`).
   - **Historical Protocol B v1 (`1bbdd86094c773238a46d95b00449eb9a06bc8ed906c39499d7d8ca0fde1e257`):** Preserved in the public verification allowlist alongside Protocol A (`b208cc65...`) and Protocol B v2 (`4c33e685...`).
   - All three contracts use deterministic campaign-scoped nullifiers to prevent duplicate claims and are kept strictly isolated.
   - **Verified Live Acceptance Claim (`b208cc65...`):** `003e47333e80d2d54658d69a21185f36dd8e9ecf30f5e482434fa4d109625e5871` (Block `#513827`, `Pera flooad`).
   - **Verified Live Protocol B v2 Deploy (`4c33e685...`):** `00a39574f3c2501c524f521c8fc66bef87ad71ebd0d3a50fd86de7ede5f42f818b` (Block `#520399`).

---

## Local Setup & Environment Configuration

### Prerequisites
- Node.js 20+
- Docker Desktop (only required for NGO local ZK proof generation)
- **Eternl** browser wallet (Cardano Preprod) and **Lace Midnight** browser wallet (Midnight Preview) — only required for NGO signing, **never** for public donors.

### Environment Variables (`frontend/.env`)
```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<supabase-anon-key>
# Optional override for NGO local Midnight ZK proof server (defaults to /midnight-prover on localhost or http://127.0.0.1:6300)
# VITE_MIDNIGHT_PROOF_SERVER_URL=http://127.0.0.1:6300
```

### Running Locally
```bash
# 1. Start local Midnight ZK Proof Server (for NGO proving)
docker run -d --name disasterfund-midnight-proof-server -p 6300:6300 midnightntwrk/proof-server:9.0.2

# 2. Install and run frontend
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` (Public Portal: `http://localhost:3000/portal`, NGO Dashboard: `http://localhost:3000/dashboard`).

### Verification & Build Commands
```bash
# Midnight Compact Protocol A contract typecheck & tests
cd prototypes/midnight-eligibility && npm run typecheck && npm test

# Midnight Protocol B v2 circuit & service tests
cd midnight && npx vitest run src/test/server-v2.test.ts src/test/eligibility-v2.test.ts

# Frontend TypeScript check, tests, and production build
cd frontend && npm run lint && npm test && npm run build
```

---

## Further Documentation
- [DEMO.md](./DEMO.md) — 3-minute hackathon demo script, synthetic Sri Lankan flood-relief dataset, and offline/fallback flow.
- [SECURITY.md](./SECURITY.md) — Threat model, RLS, privacy guarantees, and honest limitations.
- [JUDGE_QA.md](./JUDGE_QA.md) — Technical & impact Q&A for judges.
- [docs/unihack-2026-submission.md](./docs/unihack-2026-submission.md) — Full submission summary.
- [docs/verification/midnight-preview-deployment.md](./docs/verification/midnight-preview-deployment.md) — Midnight Preview live transaction record.
