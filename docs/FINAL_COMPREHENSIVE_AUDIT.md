# DisasterFund (ReliefLedger) — Comprehensive Application, Architecture & UX Audit

**Audit Date:** 2026-12-14  
**Audit Scope:** Read-only, evidence-based audit of the entire DisasterFund application (`frontend/`, `midnight/`, `prototypes/midnight-eligibility/`, `supabase/`, and remote database state on `xjhbfwdikzbxzpthvcjs`).  
**Verification Basis:** All findings are **source-verified** against exact repository files and line numbers, **live-verified** against Supabase (`xjhbfwdikzbxzpthvcjs`) and Midnight Preview/Cardano Preprod where noted, or explicitly marked **browser-unverified** (Chrome DevTools MCP was unavailable because `DevToolsActivePort` was not active).

---

## 1. Executive Summary

DisasterFund is a dual-chain humanitarian relief transparency platform built with **React + Vite + TypeScript**, **Supabase (PostgreSQL + RLS + Edge Functions)**, **Cardano Preprod**, and **Midnight Preview**. The core engineering foundations—Cardano canonical SHA-256 report anchoring, Koios Preprod verification, and the newly deployed campaign-bound Midnight Protocol B v2 (`eligibility-v2.compact`)—work and have live verified testnet transactions.

However, because features were built incrementally across 8+ milestones and merged from two diverged hackathon branches (`thivi` and `blockchain-cardano`), the application currently exhibits **product fragmentation, competing Midnight workflows, developer/AI clutter, and incomplete UI-to-backend reconciliation**:

1. **Critical / High Architectural & UX Clashes:**
   - **Disjointed Aid Handoff Flow (`F-01`, Critical):** On `BeneficiariesPage.tsx:591-600`, clicking `"Record aid handoff"` on a claimed Protocol B v2 credential opens `RecordDistributionModal`, which does **not** select/link a `beneficiary_commitments` row or call `linkClaimToDistribution` (`POST /distributions/from-claim`), and instead still defaults to Protocol A synthetic local proving (`RecordDistributionModal.tsx:59, 479-679`).
   - **Unprotected `/distributions/from-claim` Validation (`F-02`, High):** `v2-handler.ts:228-264` does not check `row.claim_status === 'claimed'` or verify that `distributionId` belongs to the same `campaign_id` / `organization_id`, and does not populate `distributions.midnight_proof_ref`.
   - **Self-Join RLS Policy on `organization_members` (`F-03`, High):** `20261201000000_disasterfund_schema.sql:177-189` allows `INSERT` when `user_id = auth.uid()`, enabling any authenticated user who discovers an `organization_id` UUID to insert themselves into that organization.
   - **Frontend v2 Contract Allowlist Dependency (`F-04`, High):** `midnightClaimCodeService.ts:14-17` defaults `MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS` to `''` unless `VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS` is set; if unset, `midnightPublicVerification.ts:7-14` rejects live v2 (`4c33e685...`) transactions as `invalid`.
2. **Product & UX Coherence:** The application feels like **multiple independently developed applications combined into one dashboard**—an NGO financial tracker, a Cardano/Midnight developer testbench (`SettingsPage` + `MetadataTestTxPanel` + `MidnightWalletConnect`), a legacy Protocol A workflow (`RecordDistributionModal` + `CampaignsPage` policy registration), and the newer Protocol B v2 claim-code workflow (`BeneficiariesPage` + `ClaimAidPanel`).
3. **Submission Readiness:** Code, tests, and clean-machine build pass on `thivi` (`951bc33`), PR #4 (`thivi` → `main`) is conflict-free, and only **two external blockers** remain: supplying the **Demo Video URL** and merging PR #4 into `main` (or submitting `thivi` explicitly).

---

## 2. Actual Current Project State

- **Current Local Branch & Commit:** `thivi` at `951bc33` (`ux: unify Beneficiaries workflow around Protocol B v2`), pushed to `origin/thivi`.
- **Release Tags:** `v1.0.0-unihack2026` (`2576c4f` on earlier `thivi` merge) and `v1.0.1-unihack2026` (pointing to `951bc33`).
- **Uncommitted Changes:** Only untracked `supabase/.temp/` (Supabase CLI state); clean tracked working tree.
- **Default GitHub Branch (`origin/HEAD`):** `main` (`2e97156`, containing teammate `blockchain-cardano` PRs #1–#3). PR #4 (`thivi` → `main`) is open and conflict-free (`cd2b680` merged `origin/main` with `-s ours`).
- **Active Services During Audit:**
  - Midnight local ZK proof server (`disasterfund-midnight-proof-server`, Docker): **Up** at `http://127.0.0.1:6300` (`{"status":"ok"}`).
  - Independent Midnight v2 Node.js backend (`midnight/src/service/server-v2.ts`): **Up** at `http://127.0.0.1:8788` (`contractVersion: "v2"`, `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`).
  - Vite frontend dev server (`:3000`/`:3001`): **Stopped** during audit (`3001_DOWN`).
- **Deployed Blockchain Contracts & Verified Anchors:**
  - **Cardano Preprod Report Anchor:** `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`, `Pera flooad` `df-report-v1`).
  - **Midnight Protocol A:** `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2` (Claim `003e47333e80d2d54658d69a21185f36dd8e9ecf30f5e482434fa4d109625e5871`, Block `#513827`).
  - **Midnight Historical Protocol B v1:** `1bbdd86094c773238a46d95b00449eb9a06bc8ed906c39499d7d8ca0fde1e257`.
  - **Midnight Protocol B v2:** `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37` (Deploy `00a39574...`, Register `0052f863...`, Claim `007e0a62...`).
- **Database Migration Status:** All 12 migrations (`20261201000000` through `20261213200000`) match 1:1 between local and remote `xjhbfwdikzbxzpthvcjs`.
- **Deprecated/Unused Files Still Present in Repo:** `frontend/src/components/ModulePlaceholder.tsx`, `frontend/src/services/cardanoService.ts`, `frontend/src/services/midnightService.ts`, duplicate `.js` files (`supabase.js`, `campaignService.js`, `distributionService.js`, `donationService.js`, `expenseService.js`), `midnight/src/service/server.ts` (v1), `midnight/supabase/migrations/20261212000000_beneficiary_commitments.sql`.
- **Public Deployment Status:** Not yet deployed to Vercel; `frontend/vercel.json` and `docs/deployment/hosting-guide.md` are prepared.

---

## 3. Complete Architecture Diagram

```mermaid
flowchart LR
  subgraph PublicUsers["Public Users (No Wallet Required)"]
    DONOR["Donor / Public Auditor (/portal)"]
    BEN["Beneficiary (Claim Code / QR)"]
  end

  subgraph NGO["NGO Staff (Authenticated /dashboard)"]
    STAFF["NGO Operator"]
    ETERN["Eternl Wallet (Cardano Preprod)"]
    LACE["Lace Wallet + Local Prover (:6300) [Legacy Protocol A]"]
  end

  subgraph Frontend["React + Vite + TypeScript (frontend/)"]
    APP["SPA + Vercel Rewrites"]
  end

  subgraph Backend["Backend & Verification"]
    SB["Supabase (Auth + Postgres RLS + RPCs)"]
    EDGE["Supabase Edge Functions (cardano-preprod, cardano-public-verify)"]
    MNB["Independent Midnight v2 Node Backend (:8788)"]
    PROVER["Internal Docker Proof Server (:6300)"]
  end

  subgraph Chains["Testnet Blockchains"]
    ADA["Cardano Preprod (Label 100000)"]
    KOIOS["Koios Preprod v1 API"]
    MNV2["Midnight Preview Protocol B v2 (4c33e685...)"]
    MNA["Midnight Preview Protocol A (b208cc65...)"]
    MNIDX["Midnight Preview GraphQL Indexer"]
  end

  DONOR --> APP
  BEN --> APP
  STAFF --> APP
  APP -->|"Anon RPCs / Auth RLS"| SB
  APP -->|"Verify Cardano Anchor"| EDGE --> KOIOS --> ADA
  APP -->|"Register / Claim / Fulfill (Protocol B v2)"| MNB --> PROVER
  MNB -->|"Submit Txs"| MNV2
  MNB -->|"service_role writes"| SB
  STAFF --> ETERN --> ADA
  STAFF -.->|"Legacy Protocol A"| LACE -.-> MNA
  APP -->|"Direct GraphQL Verify (Protocol A, B v1, B v2)"| MNIDX --> MNV2
  MNIDX --> MNA
```

---

## 4. Complete Route and Feature Inventory

| Route / Component | Source File | Intended User | Data / Backend / Chain Deps | Status | Overlapping / Incomplete | Disposition |
|---|---|---|---|---|---|---|
| `/` & `/portal` | `pages/portal/PortalHomePage.tsx` | Public donors, judges | `get_public_portal_summary`, `get_public_campaigns` | Active | Clean, wallet-free | **Keep** |
| `/portal/campaigns` | `pages/portal/PortalCampaignsPage.tsx` | Public donors | `get_public_campaigns` | Active | Clean | **Keep** |
| `/portal/campaigns/:id` | `pages/portal/PortalCampaignDetailPage.tsx` | Public donors, beneficiaries, auditors | `get_public_campaign_detail`, `cardano-public-verify`, Midnight indexer, `MNB /claim` | Active | Midnight summary counts Protocol A `midnightProofRef` only, not Protocol B claims (`L504-540`) | **Simplify** (unify counts & hide dev labels) |
| `/dashboard` (`overview`) | `pages/Dashboard.tsx` | NGO staff | `campaigns`, `distributions`, `activity_logs` | Active | Duplicates campaign grid from `CampaignsPage`; shows `"Awaiting Midnight Policy"` (`L181`) | **Simplify** |
| `/dashboard` (`campaigns`) | `pages/CampaignsPage.tsx` | NGO staff | `campaigns` CRUD + RPCs | Active | Edit modal still shows Protocol A `"Midnight Preview Eligibility Policy"` (`L667-758`) | **Simplify** (move policy to Advanced) |
| `/dashboard` (`donations`) | `pages/DonationsPage.tsx` | NGO staff | `donations`, `record_donation_transaction` | Active | Demo Mode `INITIAL_CAMPAIGNS` mismatch (`0 LKR` vs `2,450,000 LKR`) | **Keep** (fix Demo Mode consistency) |
| `/dashboard` (`expenses`) | `pages/ExpensesPage.tsx` | NGO staff | `expenses`, `record_expense_transaction` | Active | Same Demo Mode mismatch | **Keep** (fix Demo Mode consistency) |
| `/dashboard` (`distributions`) | `pages/DistributionsPage.tsx` | NGO staff | `distributions`, `record_distribution_transaction` | Active | `RecordDistributionModal` doesn't link Protocol B `beneficiary_commitments` | **Keep** (wire B v2 fulfillment) |
| `/dashboard` (`beneficiaries`) | `pages/BeneficiariesPage.tsx` | NGO staff | `beneficiary_commitments`, `MNB /register`, `distributions` | Active (Unified) | `"Record aid handoff"` opens `RecordDistributionModal` without commitment pre-selection | **Keep** (complete modal handoff link) |
| `/dashboard` (`reports`) | `pages/ReportsPage.tsx` | NGO staff | `get_campaign_report_anchor_context`, `reserve/attach/cancel_report_anchor`, Eternl, `cardano-preprod` | Active | References `PostgreSQL (with RLS)`, `"Open Wallet & Test Tx Settings"` (`L799`) | **Simplify** (remove tech stack copy) |
| `/dashboard` (`settings`) | `pages/SettingsPage.tsx` | NGO staff / Devs | Auth status, `WalletConnect`, `MetadataTestTxPanel`, `MidnightWalletConnect` | Active | Exposes dev test tx panel, Lace contract deploy, and synthetic claim test (`L53-55`) | **Restrict / Move** dev panels to Advanced |
| `RecordDistributionModal` | `components/RecordDistributionModal.tsx` | NGO staff | `record_distribution_transaction`, Protocol A (`midnightWorkflowService`) | Active | Missing Protocol B v2 commitment selector / `linkClaimToDistribution` call | **Simplify** (switch default to B v2 handoff) |
| `ClaimAidPanel` | `components/portal/ClaimAidPanel.tsx` | Beneficiaries | `MNB /claim`, Midnight GraphQL indexer | Active | Clean; exposes `Entry Point` inside `<details>` | **Keep** |
| `PublicReportVerificationPanel` | `components/portal/PublicReportVerificationPanel.tsx` | Public auditors | `cardano-public-verify`, WebCrypto SHA-256 | Active | Includes `"Test Tamper Detection (Local Copy)"` (`L527`) | **Keep** (useful judge demo) |
| `MetadataTestTxPanel` | `components/cardano/MetadataTestTxPanel.tsx` | Developers | Eternl, `cardano-preprod` | Dev tool | Milestone 2B test tx panel exposed in NGO Settings | **Restrict / Remove** from primary NGO UI |
| `MidnightWalletConnect` | `components/midnight/MidnightWalletConnect.tsx` | Developers | Lace Midnight, `localhost:6300`, `midnightDeployService` | Dev tool | Exposes `"Deploy eligibility.compact"` & synthetic claim test in Settings | **Restrict / Move** behind developer toggle |
| `ModulePlaceholder`, `cardanoService.ts`, `midnightService.ts`, `*.js` | Multiple | None (dead code) | None | Unused | Leftover pre-migration / placeholder files | **Remove** |

---

## 5. Page-by-Page Visible Content Inventory (Source-Verified)

*(Browser rendering was unavailable because Chrome `DevToolsActivePort` was not active; all strings below are **source-verified** from JSX.)*

- **Sidebar (`Sidebar.tsx:24-31, 139-185`):** Brand `"DisasterFund"` / `"Transparent Relief. Protected People."`; Groups: `"Relief Operations"` (`Overview`, `Campaigns`, `Donations`, `Expenses`, `Distributions`), `"Governance & Trust"` (`Beneficiaries`, `Reports`, `Settings`).
- **Topbar (`Topbar.tsx:116-385`):** Breadcrumb `{organisation.name} / {breadcrumbLabel}`, search `"Search campaigns or provinces..."`, notifications dropdown rendering hardcoded `SAMPLE_NOTIFICATIONS` (`mockData.ts:114-142`: `"Demo environment active"`, `"Blockchain services in planned phase"` / `"will be connected in Phase 2."`), `"Public Portal"` link, `"Connected"`/`"Demo Workspace"` badge.
- **Dashboard (`Dashboard.tsx:82-347`):** `"Relief Operations Overview"`, `+ Create Campaign`, KPIs (`Available Balance`, `Total Funds Received`, `Total Expenses`, `Active Campaigns`), priority strips (`Draft Campaigns (Unpublished)`, `Awaiting Midnight Policy`, `Mean Distribution Progress`), Campaign grid, `FinancialOverview`, `Recent Activity`.
- **Beneficiaries (`BeneficiariesPage.tsx:268-757`):** `"Beneficiaries"` / `"Manage private aid claims and track distributions."`, buttons (`Overview`, `Record distribution`, `Register beneficiary`), privacy note (`"Private claim credentials are issued once..."`), 4 cards (`Registered credentials`, `Confirmed claims`, `Awaiting aid handoff`, `Completed handoffs`), registration panel (`Register beneficiary`, QR + Copy + hide button), `Beneficiary Records`, collapsed `Historical eligibility records` & `Advanced verification`.
- **Reports (`ReportsPage.tsx:409-916`):** `"Financial Reports & Cardano Anchoring"`, `"Connect Eternl Preprod"`, `"Build Unsigned Anchor Tx"`, `"Sign & Submit in Eternl"`, `"Recheck Koios"`, copy mentioning `"PostgreSQL (with RLS)"` (`L441`) and `"CIP-10 temporary label 100000"` (`L646`).
- **Settings (`SettingsPage.tsx:30-133`):** `"Organisation & Wallet Settings"`, `"Sign in with your Supabase NGO account..."` (`L68`), `"Active organisation configuration and roadmap phase boundaries"` (`L94`), plus `WalletConnect`, `MetadataTestTxPanel`, and `MidnightWalletConnect`.
- **Public Portal (`PortalHomePage.tsx`, `PortalCampaignsPage.tsx`, `PortalCampaignDetailPage.tsx`):** Hero, 6-step relief journey, Cardano & Midnight summary boxes, `"Simulated LKR donations only — no real funds or payment cards processed."` (`PortalFooter.tsx:62`), `"Eligibility Verification Mode"` (`Private claim-code verification` or `midnightPolicyId`), `PublicReportVerificationPanel`, `ClaimAidPanel`, `PublicDonationPanel`.

---

## 6. Page-by-Page UX Findings

| ID | Severity | Page / Component | Line Ref | Observed Behavior | Expected Behavior |
|---|---|---|---|---|---|
| `F-01` | **Critical** | `BeneficiariesPage` / `RecordDistributionModal` | `BeneficiariesPage.tsx:591-600`, `RecordDistributionModal.tsx:479-679` | Clicking `"Record aid handoff"` opens `RecordDistributionModal`, which has no commitment selector, never calls `linkClaimToDistribution()`, and still shows Protocol A synthetic proving. | Modal should accept/select the claimed commitment and invoke `linkClaimToDistribution(commitmentId, distributionId)` after creating the distribution. |
| `F-05` | **High** | `Dashboard` | `Dashboard.tsx:181` | Displays `"Awaiting Midnight Policy"` counting campaigns without `midnightPolicyId`. | Protocol B v2 campaigns do not use `midnightPolicyId`; this misleads NGOs into thinking published campaigns are incomplete. |
| `F-06` | **High** | `CampaignsPage` (Edit Modal) | `CampaignsPage.tsx:667-758` | Exposes `"Midnight Preview Eligibility Policy"` (`Register Midnight Policy on Preview`) directly in campaign editing. | Move legacy Protocol A policy registration to Advanced Settings or restrict to legacy campaigns. |
| `F-07` | **Medium** | `Topbar` | `Topbar.tsx:196-235`, `mockData.ts:114-142` | Notification bell shows hardcoded `"Blockchain services in planned phase"` / `"Phase 2"` even though Cardano & Midnight are live. | Remove mock Phase 2 notifications or derive notifications from real campaign/anchor state. |
| `F-08` | **Medium** | `BeneficiariesPage` | `BeneficiariesPage.tsx:89, 345-385` | Changing `selectedCampaignId` in the records table also filters the top 4 overview KPI cards without labeling them as campaign-filtered. | Clearly label KPI cards with the active campaign scope or compute overview stats across all org commitments. |
| `F-09` | **Medium** | `DonationsPage` / `ExpensesPage` (Demo Mode) | `mockData.ts`, `DonationsPage.tsx:57`, `ExpensesPage.tsx:57` | In Demo Mode, `INITIAL_CAMPAIGNS` starts with `2,450,000 LKR` received and `1,125,000 LKR` spent, while `donations` and `expenses` arrays start empty (`0 LKR`). | Seed matching demo donation/expense rows or clearly label demo sandbox scope. |

---

## 7. AI-Generated and Development Clutter Inventory

1. **Database / Backend Stack Advertisements (Remove from ordinary UI):**
   - `"persist into PostgreSQL (with RLS)"` (`ReportsPage.tsx:441`), `"recorded in PostgreSQL"` (`PublicDonationPanel.tsx:136`), `"from Supabase"` (`PortalHomePage.tsx:166`), `"without storing beneficiary PII in Supabase"` (`RecordDistributionModal.tsx:495`), `"Policy Registered in DB"` (`RecordDistributionModal.tsx:574`), `"Supabase confirmation link"` / `"Supabase Authentication settings"` (`AuthModal.tsx:49, 88`), `"Supabase NGO account"` (`SettingsPage.tsx:68`), `"sign in with Supabase"` (`App.tsx:441`).
2. **Phase / Milestone / Prototype / Localhost Clutter (Remove from ordinary UI):**
   - `"Phase 2"` / `"Blockchain services in planned phase"` (`mockData.ts:135-137` shown in `Topbar.tsx`), `"roadmap phase boundaries"` (`SettingsPage.tsx:94`), `"localhost:6300"` (`RecordDistributionModal.tsx:632`), `"start Docker proof-server"` (`MidnightWalletConnect.tsx:228`), `"Deploy eligibility.compact to Preview"` (`MidnightWalletConnect.tsx:306`), `"Supabase Edge Function Provider Notice"` / `"States: building → built → ..."` (`MetadataTestTxPanel.tsx:430, 664`).
3. **Legitimate Disclosures (Keep, keep concise):**
   - `"Simulated LKR donations only — no real funds or payment cards processed."` (`PortalFooter.tsx:62`), `"Testnet only"` / `"Preprod"` / `"Preview"` badges, `"Cryptographic proofs verify eligibility rules and report integrity, not physical aid delivery."` (`PortalCampaignDetailPage.tsx:563`), `"Do not enter personal names, national IDs, phone numbers, or addresses..."` (`BeneficiariesPage.tsx:338`).

---

## 8. Midnight Protocol Comparison

| Dimension | Protocol A (`b208cc65...`) | Historical Protocol B v1 (`1bbdd860...`) | Protocol B v2 (`4c33e685...`) |
|---|---|---|---|
| **Status** | Optional / Legacy Advanced | Historical Verification Only | **Primary Default** |
| **Contract** | `prototypes/midnight-eligibility/.../eligibility.compact` | `midnight/contracts/eligibility.compact` | `midnight/contracts/eligibility-v2.compact` |
| **Entry Points** | `registerCampaignPolicy`, `claimAidPackage` | `registerBeneficiary`, `claimAid` | `registerBeneficiary`, `claimAid` |
| **Commitment Binding** | `credentialDigest` (`policyId`, `secret`, `zoneCode`, `tier`) | `commitmentOf(secret)` (**not bound to `campaignId`**) | `commitmentOf(secret, campaignId)` |
| **Nullifier** | Per `(policyId, secret)` | `nullifierOf(secret, campaignId)` | `nullifierOf(secret, campaignId)` |
| **Wallet / Prover** | Lace Midnight + user's `localhost:6300` | Node backend (`server.ts`) | Node backend (`server-v2.ts`) + internal `:6300` |
| **DB Storage** | `campaigns.midnight_policy_id`, `distributions.midnight_proof_ref` | `beneficiary_commitments` (`status`, `tx_id`) | `beneficiary_commitments` + `contract_version`, `contract_address`, `claim_status`, `claim_tx_id`, `distribution_id` |

---

## 9. Remaining Protocol Clashes

1. **`F-02` (High — Incomplete Backend Fulfillment Guards):** `v2-handler.ts:228-264` allows `POST /distributions/from-claim` on `'unclaimed'` commitments and does not verify that `distributionId` belongs to the same `campaign_id` / `organization_id`, nor does it set `distributions.midnight_proof_ref`.
2. **`F-10` (High — Cross-Protocol Fulfillment):** Protocol A attaches `distributions.midnight_proof_ref` in `RecordDistributionModal`, while Protocol B v2 attaches `beneficiary_commitments.distribution_id`. They do **not** share nullifiers or block fulfilling the same distribution via both protocols.
3. **`F-04` (High — Env-Dependent v2 Trust):** `midnightClaimCodeService.ts:14-17` defaults `MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS` to `''`; without `VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS`, `midnightPublicVerification.ts:7-14` rejects v2 (`4c33e685...`) transactions.
4. **`F-11` (Medium — Public Portal Protocol Blindness):** `PortalCampaignDetailPage.tsx:504-540` counts only `publicDistributions` with `midnightProofRef` (Protocol A), so Protocol B v2 claims (`beneficiary_commitments`) do not appear in the campaign's public Midnight verification count.

---

## 10. Cardano Integration Assessment

- **What Works:** `reportSnapshot.ts` deterministically canonicalizes `df-report-v1` snapshots, strips PII keys/emails, computes SHA-256, validates label `100000` metadata (<= 64 bytes/string), `txService.ts` + `txLifecycle.ts` build self-send Preprod CBOR verified via `@meshsdk/core-cst`, Eternl signs explicitly, and `cardano-preprod` / `cardano-public-verify` Edge Functions query hardcoded `https://preprod.koios.rest/api/v1`.
- **Findings:**
  - `F-12` (**Low**, `ReportsPage.tsx:605` vs `PortalCampaignDetailPage.tsx:671`): `ReportsPage` computes `Approved Public Items` as `approvedEvidence.length + approvedExpenses.length + approvedDistributions.length`, while `PortalCampaignDetailPage` passes `detail.approvedEvidence.length` as `liveApprovedRecordCount` to `PublicReportVerificationPanel`, which can cause mismatched record-count warnings in `compareLiveCampaignToAnchoredSnapshot`.
  - **Honest Limits:** Cardano proves snapshot immutability since anchoring, not the truthfulness of original off-chain receipts or physical aid delivery.

---

## 11. Actual User Journeys

1. **NGO Administrator:** `AuthModal` → `Dashboard` / `CampaignsPage` (create & publish) → `BeneficiariesPage` (register beneficiary → copy/QR one-time code) → beneficiary redeems → `BeneficiariesPage` `"Record aid handoff"` → **broken transition (`F-01`)** because `RecordDistributionModal` doesn't link the commitment → `ReportsPage` (connect Eternl → reserve → sign → attach → verify on Koios). *First-time NGO staff can complete campaign & reporting, but aid handoff linkage requires manual/API reconciliation.*
2. **Beneficiary:** Receive QR/64-hex code from NGO → open `/portal/campaigns/:id` → paste code in `ClaimAidPanel` → `MNB /claim` submits ZK proof → confirmed (`409` on duplicate). *Genuinely functional without wallet or login when `server-v2.ts` is online.*
3. **Donor:** `/portal` → `/portal/campaigns/:id` → `PublicDonationPanel` (simulated LKR donation via `submit_public_simulated_donation`) → inspect financials & Cardano verification. *Genuinely functional.*
4. **Public Auditor:** `/portal/campaigns/:id` → inspect `PublicReportVerificationPanel` (recomputes SHA-256, verifies via `cardano-public-verify`, optional local tamper demo) + inspect Midnight `txId`s via `midnightPublicVerification.ts`. *Genuinely functional without wallet or Docker.*

---

## 12. Statistics and Calculation Audit

*(Verified against source and remote DB `xjhbfwdikzbxzpthvcjs`: 14 orgs, 55 campaigns [1 published: `Pera flooad`], 21 donations, 17 expenses, 14 distributions, 1 `report_anchors`, 1 `beneficiary_commitments`.)*
- **Beneficiaries Overview (`BeneficiariesPage.tsx:345-385`):** `Registered credentials` (1), `Confirmed claims` (1), `Awaiting aid handoff` (1), `Completed handoffs` (0) — scoped to `selectedCampaignId`, computed from `beneficiary_commitments` (Protocol B only).
- **Historical Protocol A (`BeneficiariesPage.tsx:626`):** `claimDistributions` (1 on `Pera flooad`: `d533e0e4...` with `midnight_proof_ref`) — separated into collapsed `"Historical eligibility records"`, **not** summed with Protocol B v2.
- **Dashboard (`Dashboard.tsx:141-196`):** `Available Balance`, `Total Funds Received`, `Total Expenses`, `Active Campaigns`, `Draft Campaigns`, `Awaiting Midnight Policy` (`F-05`), `Mean Distribution Progress` (arbitrary `+max(1, round(qty/5))` heuristic in `RecordDistributionModal`).

---

## 13. Database and Data Integrity Findings

- `F-03` (**High**, `20261201000000_disasterfund_schema.sql:177-189`): `organization_members` `INSERT` policy allows `user_id = auth.uid()`, permitting self-join to any known `organization_id` UUID.
- `F-13` (**Medium**, Remote DB `beneficiary_commitments`): Row `c0f89510-...` has `claim_status = 'claimed'` with `claim_tx_id = null` (from earlier test before `supaRoot` fix in `server-v2.ts`), and remote DB contains 54 unpublished test/seed campaigns across 13 test orgs.
- `F-14` (**Low**, `supabase/migrations/` vs `midnight/supabase/migrations/`): Duplicate initial migration `20261212000000_beneficiary_commitments.sql` exists in `midnight/supabase/migrations/` alongside root `20261212000001_beneficiary_commitments.sql`.
- **Positive Controls:** `report_anchors` and `beneficiary_commitments` block `anon` writes; `beneficiary_commitments` restricts `INSERT/UPDATE/DELETE` to `service_role`; all `SECURITY DEFINER` RPCs pin `SET search_path = public`.

---

## 14. Security and Privacy Findings

- `F-15` (**High**, `midnightReconciliationService.ts:4-5`): Hardcoded `DEFAULT_MIDNIGHT_ORGANIZER_SECRET_SEED = 'synthetic-ngo-organizer-secret-01'` in frontend source for Protocol A.
- `F-16` (**Medium**, `v2-handler.ts:78-88`): In-memory `/claim` rate limiter (`max = 6/min`) keyed by `req.socket.remoteAddress` grows unboundedly, is bypassable behind reverse proxies without `X-Forwarded-For` handling, and leaves `/register` and `/distributions/from-claim` unthrottled.
- `F-17` (**Medium**, `BeneficiariesPage.tsx:444-452`): Optional `label` field in `beneficiary_commitments` is stored in Supabase; while UI warns against PII, no server-side PII filter prevents staff from typing a name/phone into `label`.
- **Trust Boundary:** In Protocol B v2, the Node service operator (`server-v2.ts`) generates `claimCode` and holds `organizerSecret`, meaning the operator is trusted not to correlate `claimCode` ↔ `label` ↔ `txId` or forge registrations.

---

## 15. Infrastructure and Deployment Dependencies

| Feature | Vercel | Supabase | Koios / Edge | Midnight Indexer | Node Backend (`:8788`) | Docker Prover (`:6300`) | Eternl / Lace |
|---|---|---|---|---|---|---|---|
| Public Portal & Cardano Verify | Yes | Yes | Yes | No | No | No | No |
| Public Midnight Tx Verify | Yes | Yes | No | Yes | No | No | No |
| Public Aid Claim (Protocol B v2) | Yes | Yes | No | Yes | **Yes (HTTPS)** | **Yes (via `:8788`)** | No |
| NGO Report Anchoring (Cardano) | Yes | Yes | Yes | No | No | No | **Eternl** |
| Legacy Protocol A Claim | Yes | Yes | No | Yes | No | **Local `:6300`** | **Lace** |

- **Remaining Localhost Dependencies:** `VITE_MIDNIGHT_API_URL` defaults to `http://localhost:8788` (`midnightClaimCodeService.ts:21`); Protocol A uses `/midnight-prover` → `127.0.0.1:6300` (`vite.config.ts:89-93`). Public Vercel deployment requires hosting `server-v2.ts` + internal `:6300` over HTTPS per `docs/deployment/hosting-guide.md`.

---

## 16. Test Coverage and Runtime Evidence

- **Freshly Verified (`thivi` @ `951bc33`):**
  - `prototypes/midnight-eligibility`: **8/8** compiled Compact circuit tests (`Protocol A`).
  - `midnight`: **7/7** Vitest tests (`eligibility-v2.test.ts` compiled v2 circuit + `server-v2.test.ts` mocked HTTP handler).
  - `frontend`: `tsc --noEmit` + **49/49** `tsx --test` unit/mocked tests + `vite build`.
- **Live Testnet Evidence:** Cardano Preprod anchor `d40e53ec...`; Midnight Protocol A `003e4733...`; Midnight Protocol B v2 deploy `00a39574...`, register `0052f863...`, claim `007e0a62...` (verified on Midnight Preview GraphQL indexer).
- **Missing Coverage:** No automated React component/Playwright E2E tests (browser inspection was unavailable), no Deno tests for Edge Functions, and no pgTAP RLS tests.

---

## 17. Duplicate and Unnecessary Functionality

- **Duplicate `.js` + `.ts` files:** `supabase.js`, `campaignService.js`, `distributionService.js`, `donationService.js`, `expenseService.js` alongside `.ts` equivalents.
- **Dead / Legacy Components:** `ModulePlaceholder.tsx`, `cardanoService.ts`, `midnightService.ts`, `MOCK_ORGANISATION`/`SAMPLE_NOTIFICATIONS` (`mockData.ts`), `MetadataTestTxPanel.tsx` (dev tool in Settings), `MidnightWalletConnect.tsx` dev deploy/test harness in Settings.
- **Duplicate Workflows:** Protocol A policy registration (`CampaignsPage`, `RecordDistributionModal`, `SettingsPage`) competing with Protocol B v2 (`BeneficiariesPage`, `ClaimAidPanel`).

---

## 18. Missing or Incomplete Functionality

1. **`RecordDistributionModal` ↔ `BeneficiariesPage` Protocol B v2 Fulfillment Linkage (`F-01`)**: No UI selector to attach a `claimed` commitment to a newly recorded distribution.
2. **Backend Fulfillment Validation (`F-02`)**: `v2-handler.ts` lacks `claim_status === 'claimed'` and campaign/org ownership checks on `distributionId`.
3. **Public Portal Protocol B v2 Claim Count (`F-11`)**: `get_public_campaign_detail` / `PortalCampaignDetailPage` does not surface Protocol B v2 confirmed claim counts alongside physical distributions.
4. **Demo Video URL & Public Vercel URL**: Both pending final submission.

---

## 19. Recommended Product Architecture

- **Primary Path:** React SPA (Vercel) → Supabase (Auth + Postgres RLS + `cardano-public-verify` / `cardano-preprod`) + Independent Midnight v2 Service (HTTPS VPS + internal `:6300` prover) → Cardano Preprod & Midnight Preview.
- **Legacy / Historical Path:** Keep Protocol A (`b208cc65...`) and Protocol B v1 (`1bbdd860...`) **read-only in public/historical verification allowlists**, removing Protocol A creation/deployment controls from ordinary NGO workflows.

---

## 20. Recommended User-Facing Page Structure

- **Public Portal:** `/` (Overview + Featured Campaigns), `/portal/campaigns` (All Published), `/portal/campaigns/:id` (Financials + Cardano Report Verification + Private Aid Claim + Eligibility Summary).
- **NGO Dashboard:** `Overview` (KPIs + Activity only, remove duplicate campaign grid), `Campaigns` (CRUD without Protocol A policy UI), `Donations`, `Expenses`, `Beneficiaries` (Register + Records + Aid Handoff + collapsed Historical), `Distributions` (with optional Claimed Credential link), `Reports` (Cardano Anchoring), `Settings` (Org + Eternl Wallet; hide dev test panels behind `?dev=1` or remove).

---

## 21. Keep / Simplify / Merge / Move / Restrict / Remove Matrix

| Item | Disposition | Rationale |
|---|---|---|
| `PortalHomePage`, `PortalCampaignsPage`, `PublicReportVerificationPanel`, `ClaimAidPanel` | **Keep** | Core donor & beneficiary experiences; clean and functional. |
| `BeneficiariesPage`, `ReportsPage`, `DonationsPage`, `ExpensesPage`, `DistributionsPage` | **Keep / Simplify** | Remove remaining DB/tech jargon (`PostgreSQL`, `Supabase`, `CIP-10`); wire B v2 handoff in `RecordDistributionModal`. |
| `Dashboard` campaign grid | **Merge / Simplify** | Avoid duplicating `CampaignsPage`; keep KPIs + Recent Activity. |
| `CampaignsPage` Midnight Policy UI & `RecordDistributionModal` Protocol A form | **Move / Restrict** | Prevent cross-protocol confusion; default strictly to B v2. |
| `MetadataTestTxPanel`, `MidnightWalletConnect` contract deploy/synthetic test | **Restrict / Remove** | Developer-only tools should not sit in NGO Settings. |
| `ModulePlaceholder.tsx`, `cardanoService.ts`, `midnightService.ts`, duplicate `*.js` services, `SAMPLE_NOTIFICATIONS` | **Remove** | Dead code and stale Phase 2 mock notifications. |

---

## 22. Hackathon Submission Readiness

- **Strengths:** Real live transactions on **both** Cardano Preprod (`d40e53ec...`) and Midnight Preview (`4c33e685...` + `b208cc65...`), compiled Compact v2 circuit tests proving cross-campaign & nullifier security, clean-machine reproducibility verified, Apache 2.0 `LICENSE`, comprehensive `README.md`.
- **Judge Risks:**
  1. **Demo Video missing** (`README.md` marks pending).
  2. **Default branch `main`** is behind `thivi` (PR #4 ready to merge).
  3. **Public hosted URL** not yet live (local `:8788` / `:3001` only).
  4. Clicking `"Record aid handoff"` in a live demo opens `RecordDistributionModal` without auto-linking the claimed credential (`F-01`).

---

## 23. Prioritized Remediation Plan

1. **P0 (Before Live Demo / Judging):**
   - Record & upload 3-minute demo video and add link to `README.md`.
   - Merge PR #4 (`thivi` → `main`) on GitHub so default branch has final code.
   - Fix `F-01` & `F-02`: Pass `commitmentId` into `RecordDistributionModal` → call `linkClaimToDistribution()`, and enforce `claim_status === 'claimed'` + `campaign_id` match in `v2-handler.ts`.
   - Set `VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS` fallback or default in `midnightClaimCodeService.ts` (`F-04`).
2. **P1 (Security & Data Integrity):**
   - Tighten `organization_members` `INSERT` RLS policy (`F-03`) to prevent arbitrary self-join.
   - Remove `Awaiting Midnight Policy` from `Dashboard.tsx` (`F-05`) and `SAMPLE_NOTIFICATIONS` from `Topbar.tsx` (`F-07`).
   - Fix `PortalCampaignDetailPage.tsx` `liveApprovedRecordCount` (`F-12`) and surface Protocol B v2 claim counts (`F-11`).
3. **P2 (Codebase Hygiene):**
   - Delete dead `*.js` duplicate services, `ModulePlaceholder.tsx`, `cardanoService.ts`, `midnightService.ts`, and restrict dev panels in `SettingsPage.tsx`.

---

## 24. Decisions Requiring User Approval

1. **Merge PR #4 (`thivi` → `main`)** on GitHub so `main` matches the final submission.
2. **Demo Video URL** to insert into `README.md`.
3. **Fix Scope Decision:** Whether to apply the P0/P1 fixes (`F-01`, `F-02`, `F-03`, `F-04`, `F-05`, `F-07`) before final submission or submit `thivi` as-is.
4. **Public Hosting:** Whether to deploy `frontend/` to Vercel + `server-v2.ts` to a VPS or temporary `cloudflared` tunnel for judging.

---

## 25. Remaining Limitations and Unknowns

- **Browser Rendering Unverified:** Automated Chrome DevTools inspection could not run (`DevToolsActivePort` inactive), so visual layout, 375px/768px/1440px responsiveness, and runtime console behavior in Chrome remain **browser-unverified** in this audit.
- **Trust & Scope Boundaries:** Single-organizer key in `eligibility-v2.compact`, trusted Node backend operator visibility into `claimCode`, synthetic credentials, simulated LKR donations, and off-chain physical delivery verification.
