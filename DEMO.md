# DisasterFund — 3-Minute UniHack 2026 Demo Script

## Synthetic Sri Lankan Flood-Relief Dataset (Zero Real PII)
Use only synthetic identifiers during live demonstrations:
- **Campaign:** `Kandy Monsoon Flood Relief 2026` (`Sri Lanka · Central Province`, Target: `LKR 2,500,000`)
- **Midnight Contract (Preview):** `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`
- **Approved Zone:** `zone-kandy-04` · **Max Eligibility Tier:** `2`
- **Eligible Beneficiary:** `synthetic-ben-001` (Zone `zone-kandy-04`, Tier `1`)
- **Duplicate Claim Test:** Re-submitting `synthetic-ben-001` for the same campaign -> rejected by nullifier.
- **Ineligible Tier Test:** `synthetic-ben-tier3` (Zone `zone-kandy-04`, Tier `3`) -> rejected locally & by circuit.

---

## 3-Minute Live Script

### 0:00 – 0:30 | The Problem & Core Principle
- Show `/portal`: explain the disaster-relief dilemma — donors demand radical financial transparency, but publishing beneficiary names or national IDs on a public blockchain endangers vulnerable people.
- State the core principle: **Cardano verifies public financial report integrity; Midnight verifies beneficiary eligibility with zero PII.**

### 0:30 – 1:15 | NGO Financial & Campaign Management (`/dashboard`)
- Open the authenticated NGO Dashboard -> **Campaigns**.
- Show campaign financials (Funds Received, Expenses, Remaining Balance, Distribution Progress) stored in Supabase with PostgreSQL RLS.
- Open **Edit Campaign** -> show the **Midnight Preview Eligibility Policy** section (`disasterfund-campaign-...`) locked to the campaign so duplicate policies cannot be registered accidentally.

### 1:15 – 2:00 | Midnight Privacy Proof & Duplicate-Claim Prevention
- Open **Record Distribution** -> select the campaign -> enter `50 dry-ration packs`.
- Enable **Attach Midnight Privacy Eligibility Proof (Synthetic)**.
- Point out that **private witnesses stay local** (`localhost:6300` prover + Lace Midnight Preview) and never touch Supabase or the public ledger.
- Submit (or show the live Preview transaction flow) -> explain how deterministic nullifiers reject any duplicate claim for the same beneficiary and campaign.

### 2:00 – 2:35 | Cardano Report Anchoring & Independent Public Verification (`/portal`)
- Switch to `/portal` (no wallet extension required!).
- Open the verified **Pera flooad** campaign (`0bb68ad0-8798-42e4-84b8-82b303e68888`):
  - Walk through the **3-step Cardano verification timeline** (Report Created -> Fingerprint Recorded -> Blockchain Confirmed, Tx `d40e53ec...`, Block `5517008`).
  - Point out the **Midnight Privacy & Eligibility Verification** panel showing independent Midnight Preview GraphQL indexer verification (`confirmed` / `pending` / `local-only` / `invalid`), zero-PII guarantee, and explicit scope disclaimer.

### 2:35 – 3:00 | Impact & Honest Limitations
- Emphasize what blockchain guarantees vs what remains off-chain: cryptographic proofs guarantee **report integrity** and **eligibility rule compliance**, not physical aid delivery.

---

## Fallback Demonstration (If Testnet Connectivity Is Slow)
> **Rule:** Never present previously recorded transactions as newly submitted ones. Explicitly state that you are inspecting previously verified testnet transactions.

1. **Cardano Preprod Verified Anchor (Historical):**
   - Campaign `Pera flooad` (`0bb68ad0-8798-42e4-84b8-82b303e68888`), Tx `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`, SHA-256 `2c11d18fd6160cc906e53075b7466b164c832ee36a039da7a9df4bbd53cfeb5b`).
2. **Midnight Preview Verified Transactions (Historical):**
   - Contract `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`
   - Deploy Tx: `00b55f4c84edfe9192c82401278eabb92f68767c4f1d5150dc784c247de0f99c4f` (Block `#513407`)
   - Policy Tx: `00ead96f611b896fbf71660d84056594b0045c80b61c2751abc72032dc2d792fe5` (Block `#513416`)
   - Claim Tx: `0027ef9ef1d90c575fdd8050accb74038dc9ed0cdf042191dd91d3c6f0548b0d11` (Block `#513427`, Nullifier `9d6719c7af56f24a2cdc116d066d846dacda9a7e3d779b956d9626071d3c5dbe`)
3. **Offline Local Proving:** Switch `RecordDistributionModal` to **Local Privacy Proof** (`mn-local-...`) and demonstrate eligibility/duplicate-claim rejection locally.
