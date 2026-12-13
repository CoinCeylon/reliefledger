# DisasterFund (ReliefLedger) — UniHack 2026 Submission & Demo Guide

**Core Principle:** *Transparency for public funds. Privacy for vulnerable people.*

DisasterFund is a disaster-relief transparency platform combining **Supabase** (PostgreSQL + RLS + Edge Functions), **Cardano Preprod** (public financial report integrity), and **Midnight Preview** (zero-knowledge beneficiary eligibility verification).

---

## 1. System Architecture

```mermaid
flowchart LR
  NGO["NGO Operator (Dashboard)"] -->|"1. Create Campaign & Manage Funds"| SB["Supabase (Postgres + RLS)"]
  NGO -->|"2. Register Policy & Submit Eligibility Proof"| LACE["Lace Midnight Wallet + Local Prover (:6300)"]
  LACE -->|"ZK Proof (Zero PII)"| MN["Midnight Preview Contract (b208cc65...)"]
  NGO -->|"3. Anchor Canonical Report SHA-256"| ETERN["Eternl Wallet (Cardano Preprod)"]
  ETERN -->|"Metadata Label 100000 (df-report-v1)"| ADA["Cardano Preprod Ledger"]
  DONOR["Public Donor Portal (/portal)"] -->|"Read Approved Public Data"| SB
  DONOR -->|"Verify Report Hash"| KOIOS["Supabase Edge Function -> Koios Preprod"]
  KOIOS --> ADA
  DONOR -->|"Inspect Proof Ref & Count"| MN
```

### Dual-Chain Separation of Responsibilities
| Layer | Responsibility | Verified Live Reference |
| :--- | :--- | :--- |
| **Cardano Preprod** | Public financial report integrity via deterministic canonical JSON SHA-256 digests (`df-report-v1`, label `100000`). | Tx `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`) |
| **Midnight Preview** | Privacy-preserving beneficiary eligibility verification & duplicate-claim nullifiers (`eligibility.compact`). | Contract `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2` · Claim Tx `0027ef9ef1d90c575fdd8050accb74038dc9ed0cdf042191dd91d3c6f0548b0d11` (Block `#513427`) |
| **Supabase** | Authenticated NGO operations, PostgreSQL RLS, public-only RPCs (`get_public_campaigns`, `get_public_campaign_detail`), and Koios proxy Edge Function (`cardano-preprod`). | Project `xjhbfwdikzbxzpthvcjs` |

---

## 2. Security & Privacy Guarantees

- **Zero Beneficiary PII On-Chain or Public:** Beneficiary names, national IDs, phone numbers, and addresses are never written to Cardano, Midnight public state, or public Supabase views.
- **Organizer Authorization:** `eligibility.compact` enforces `organizerAuthority` in the constructor and `organizerSecret()` witness checks in `registerCampaignPolicy`.
- **Duplicate-Claim & Duplicate-Policy Protection:** Deterministic nullifiers (`9d6719c7...`) prevent double-claiming per campaign on Midnight; the campaign editor locks `campaigns.midnight_policy_id` once registered.
- **Database/Blockchain Reconciliation:** Confirmed Midnight policy and claim transactions are persisted in browser reconciliation storage before Supabase writes, ensuring a transient DB error or browser refresh never loses a confirmed on-chain transaction.
- **Honest Scope Disclaimer:** Cryptographic proofs verify financial report integrity (Cardano) and eligibility rule compliance (Midnight); they do not independently prove real-world physical delivery of goods.

---

## 3. Environment Configuration & Deployment

### Prerequisites
- Node.js 20+
- Docker Desktop (for local Midnight ZK proof server)
- Browser extensions: **Eternl** (Cardano Preprod) and **Lace Midnight** (Midnight Preview)

### Environment Variables (`frontend/.env`)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase publishable anon key (no service-role keys in frontend)

### Start Local Services
1. Start the Midnight proof server (`9.0.2`):
   ```bash
   docker run -d --name disasterfund-midnight-proof-server -p 6300:6300 midnightntwrk/proof-server:9.0.2
   ```
2. Install & run the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

---

## 4. Synthetic Demo Dataset (Zero Real PII)

Use only synthetic identifiers during live demonstrations:
- **Contract Address (Midnight Preview):** `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`
- **Approved Disaster Zone:** `zone-kandy-04`
- **Max Eligibility Tier:** `2`
- **Eligible Synthetic Beneficiary:** `synthetic-ben-001` (Zone: `zone-kandy-04`, Tier: `1`)
- **Ineligible Synthetic Beneficiary (Tier Test):** `synthetic-ben-tier3` (Zone: `zone-kandy-04`, Tier: `3` -> rejected)
- **Wrong-Zone Synthetic Beneficiary:** `synthetic-ben-zone9` (Zone: `zone-colombo-09`, Tier: `1` -> rejected)

---

## 5. End-to-End Demo Script

1. **NGO Campaign Setup (`/dashboard` -> Campaigns):** Create or open a relief campaign, open **Edit Campaign**, and register its Midnight Eligibility Policy (`disasterfund-campaign-<id>`). Confirm `campaigns.midnight_policy_id` is saved and locked.
2. **Aid Distribution + Midnight ZK Proof (`/dashboard` -> Record Distribution):** Select the campaign, enter a relief batch (e.g. *50 dry-ration packs*), enable **Attach Midnight Privacy Eligibility Proof**, choose **Live Midnight Preview** (or **Local Privacy Proof** for offline demos), prove via `localhost:6300`, approve in Lace, and save the `mn-preview-tx-...` reference.
3. **Financial Report Anchoring (`/dashboard` -> Reports):** Generate the canonical public report snapshot for the campaign, review the SHA-256 digest, and anchor it to **Cardano Preprod** via Eternl (`df-report-v1`, label `100000`).
4. **Public Donor Verification (`/portal` -> Campaign Detail):**
   - Show the **3-step Cardano verification timeline** (Report Created -> Fingerprint Recorded -> Blockchain Confirmed) and CardanoScan link.
   - Show the **Midnight Privacy & Eligibility Verification** panel (Registered Policy ID, On-Chain Verified distribution count, non-identifying `mn-preview-tx-...` reference, and zero-PII guarantee).

---

## 6. Innovation & Real-World Impact

Traditional blockchain charity platforms force an impossible trade-off: publishing beneficiary lists on-chain violates human dignity and puts vulnerable people at risk, while keeping everything off-chain invites donor skepticism. DisasterFund resolves this by pairing **Cardano** for radical financial transparency with **Midnight** for zero-knowledge beneficiary accountability.
