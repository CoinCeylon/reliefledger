# DisasterFund — Final Consolidation & Security Remediation Report

**Remediation Branch:** `fix/final-consolidation` (branched from `thivi` `951bc33`, preserving `v1.0.0-unihack2026` & `v1.0.1-unihack2026`)  
**Remote Supabase Project:** `xjhbfwdikzbxzpthvcjs`  
**Date:** 2026-12-14

---

## 1. Finding-by-Finding Remediation Status (F-01 through F-17)

| ID | Original Issue & Root Cause | Implemented Correction & Modified Files | DB / Tests / Evidence | Status |
|---|---|---|---|---|
| **F-01** | Clicking `Record aid handoff` on `BeneficiariesPage` opened `RecordDistributionModal` without commitment linkage, defaulting to Protocol A. | Wired `fulfillCommitment` from `BeneficiariesPage.tsx` → `App.tsx` → `RecordDistributionModal.tsx`; locked campaign, displayed anonymous claim ref, and called `fulfillClaimDistribution()`. | `20261214000000` RPC + Playwright acceptance (`dashboard-beneficiaries-1440.png`). | **RESOLVED** |
| **F-02** | `handleFulfillClaim` (`v2-handler.ts`) lacked `claim_status === 'claimed'`, `claim_tx_id`, and campaign/org checks. | Added `link_claim_to_existing_distribution` & `fulfill_claim_distribution` RPCs (`20261214000000`); updated `v2-handler.ts` & `server-v2.ts`. | `server-v2.test.ts` (8/8) + live isolated `security_remediation_tests.mjs` (unclaimed `400`, cross-org `403`, cross-campaign `409`, concurrent `1/1`). | **RESOLVED** |
| **F-03** | `organization_members` `INSERT` policy (`Owners and admins can add organization members`) allowed `user_id = auth.uid()` self-join. | Added `is_org_admin(UUID)` (`SECURITY DEFINER`, `SET search_path = public`) and replaced `INSERT`/`UPDATE`/`DELETE` policies (`20261214000000` + `20261214010000`). | Verified 14 existing rows are legitimate owners; live isolated test proved self-join rejected (`403`) and cross-org read/write rejected. | **RESOLVED** |
| **F-04** | `MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS` defaulted to `''`, breaking v2 verification when env var unset. | Added `DEFAULT_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS = '4c33e685...'` and `TRUSTED_MIDNIGHT_CONTRACT_REGISTRY` in `midnightClaimCodeService.ts` & `midnightPublicVerification.ts`. | `midnightIntegration.test.ts` (`F-04 contract registry...` passed, 50/50 frontend tests). | **RESOLVED** |
| **F-05** | `Dashboard.tsx` showed `Awaiting Midnight Policy` (Protocol A metric) and `Mean Distribution Progress`. | Replaced with `Draft Campaigns (Unpublished)`, `Published Campaigns`, and `Aid Units Distributed` in `Dashboard.tsx`. | Playwright verified `hasAwaitingPolicy: 0` on `dashboard-overview-1440.png`. | **RESOLVED** |
| **F-06** | Protocol A policy registration & dev testbenches exposed in `CampaignsPage.tsx` and `SettingsPage.tsx`. | Removed Protocol A policy UI from `CampaignsPage.tsx` Edit Modal; removed `MetadataTestTxPanel` & `MidnightWalletConnect` from `SettingsPage.tsx`. | Playwright verified `hasLegacyDeploy: 0` on `dashboard-settings-1440.png`. | **RESOLVED** |
| **F-07** | `Topbar.tsx` showed hardcoded `SAMPLE_NOTIFICATIONS` (`Phase 2`). | Emptied `SAMPLE_NOTIFICATIONS` in `mockData.ts`, initialized `notifications` to `[]` in `App.tsx`, added empty state in `Topbar.tsx`. | Source-verified + `tsc --noEmit` & `vite build` passed. | **RESOLVED** |
| **F-08** | `BeneficiariesPage` overview cards & records were unified around Protocol B v2 with consistent status labels. | Completed in `951bc33` + `Record aid handoff` wired to `fulfillCommitment`. *(Note: cards reflect the active campaign filter dropdown.)* | `midnightIntegration.test.ts` (`Unified Beneficiaries overview stats...`) + Playwright. | **RESOLVED** |
| **F-09** | Demo Mode `INITIAL_CAMPAIGNS` had `2,450,000` received / `1,125,000` spent while `donations`/`expenses` started empty (`0`). | Added matching `INITIAL_DONATIONS`, `INITIAL_EXPENSES`, and `INITIAL_DISTRIBUTIONS` in `mockData.ts` and loaded them in `App.tsx`. | Source-verified + `formatters.test.ts` passed. | **RESOLVED** |
| **F-10** | Protocol A & B v2 could fulfill overlapping distributions; no cross-protocol guard. | Removed Protocol A creation from `RecordDistributionModal.tsx`; `link_claim_to_existing_distribution` rejects `midnight_proof_ref IS NOT NULL`. | `20261214000000` RPC + `tsc --noEmit` + `vite build`. | **RESOLVED** |
| **F-11** | Public portal counted only Protocol A `midnightProofRef`, omitting Protocol B v2 claim counts. | Updated `get_public_campaign_detail` (`20261214000000`), `types/disasterFund.ts`, `publicPortalService.ts`, and `PortalCampaignDetailPage.tsx` to display `verifiedClaimCount` & `fulfilledClaimCount`. | Live RPC returned `verified_claim_count = 1` for `Pera flooad`; Playwright verified `Confirmed Private Claims` rendered. | **RESOLVED** |
| **F-12** | `ReportsPage` vs `PortalCampaignDetailPage` approved count basis needed audit. | Verified `get_public_campaign_detail` `approved_evidence` unions `campaign_evidence` + approved `expenses` + approved `distributions`, matching `ReportsPage` snapshot totals. | Source-verified (`20261211000000:474-531`) + `reportSnapshot.test.ts` passed. | **RESOLVED** |
| **F-13** | Commitment `c0f89510-...` had `claim_status = 'claimed'` with `claim_tx_id = null`; 54 test/seed draft campaigns in DB. | Reconciled `c0f89510-...` `claim_tx_id` to verified Preview tx `007e0a62...` (`20261214000000`). Remote test-data cleanup plan documented below (no destructive DB delete executed without separate approval). | Live DB query confirmed `claim_tx_id = 007e0a62...` (`66` chars). | **RESOLVED** |
| **F-14** | Duplicate migration in `midnight/supabase/migrations/` and dead `.js`/placeholder files in `frontend/src/`. | Removed duplicate `midnight/supabase/migrations/20261212000000_beneficiary_commitments.sql`, `ModulePlaceholder.tsx`, `cardanoService.ts`, `midnightService.ts`, and 5 duplicate `.js` files. | `git grep` confirmed zero imports; `tsc --noEmit` & `vite build` passed. | **RESOLVED** |
| **F-15** | Hardcoded `DEFAULT_MIDNIGHT_ORGANIZER_SECRET_SEED` in frontend bundle. | Removed from `midnightReconciliationService.ts` and `midnightWorkflowService.ts`. *(Historical note: prior commits in Git history and deployed Protocol A `b208cc65...` used that test key; removing from source does not revoke historical on-chain authority.)* | `git grep` secret scan returned 0 matches. | **RESOLVED** |
| **F-16** | Unbounded `/claim` rate limiter and unthrottled `/register` & `/distributions/from-claim` in `v2-handler.ts`. | Added bounded map (`MAX_TRACKED_KEYS = 5_000`), expired-entry eviction, proxy-safe `TRUST_PROXY`, and limits on `/claim` (`6/min`) + auth routes (`20/min`). | `server-v2.test.ts` verified `429` & spoofed `X-Forwarded-For` ignored. | **RESOLVED** |
| **F-17** | Optional free-text `label` had no server-side PII guard. | Capped `label` at 40 chars and rejected emails (`@`) and 9+ digit sequences in `v2-handler.ts`. *(Limitation: regex cannot detect all PII such as plain names.)* | `server-v2.test.ts` verified `400` rejection on email label. | **RESOLVED** |

---

## 2. Verification & Runtime Evidence

1. **Automated Test Suites (All Freshly Executed After Final Edits):**
   - `frontend`: `npm run lint` (`tsc --noEmit`) **passed**, `npm test` **50/50 passed**, `npm run build` (`vite build`) **passed**.
   - `midnight`: `npx vitest run src/test/eligibility-v2.test.ts src/test/server-v2.test.ts` **8/8 passed** (`eligibility-v2.test.ts` 1/1 compiled Compact circuit suite, `server-v2.test.ts` 7/7 mocked HTTP handler tests).
   - `prototypes/midnight-eligibility`: `npm run typecheck && npm test` **8/8 passed**.
2. **Live Isolated Supabase Security & Concurrency Tests (`security_remediation_tests.mjs`):**
   - Isolated `Org A` & `Org B` created via `create_organization_with_owner`.
   - `F-03` self-join into `Org A` rejected (`403`); cross-org read (`0` rows) and write (`400`) rejected.
   - `F-02` / `F-10` unclaimed fulfillment rejected (`400`), cross-org fulfillment rejected (`403`), cross-campaign distribution link rejected (`409`), concurrent `Promise.all` fulfillment atomic lock verified (`1` succeeded, `1` rejected).
   - `F-13` & `F-11` verified on `Pera flooad` (`verified_claim_count = 1`).
3. **Browser Acceptance (Headless Chrome Playwright on `vite preview` `http://127.0.0.1:4173`):**
   - `1440px`, `768px`, and `375px` viewports checked: `tabletOverflow: false`, `mobileOverflow: false`, `hasLandslide: 0`, `tamperWorked: true`, `hasAwaitingPolicy: 0`, `hasLegacyDeploy: 0`, `pageErrorCount: 0`.
   - Sanitized screenshots saved in `docs/audit-screenshots/` (`portal-home-1440.png`, `portal-detail-1440.png`, `portal-detail-768.png`, `portal-detail-375.png`, `dashboard-overview-1440.png`, `dashboard-beneficiaries-1440.png`, `dashboard-settings-1440.png`).
4. **Live Blockchain Evidence (Preserved):**
   - Cardano Preprod Anchor: `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`)
   - Midnight Protocol B v2 (`4c33e685...`): Deploy `00a39574...`, Register `0052f863...`, Claim `007e0a62...`
   - Historical Protocol A (`b208cc65...`): Claim `003e4733...`
   - Historical Protocol B v1 (`1bbdd860...`): Preserved in verification allowlist
5. **Secret Scan:** `git grep` returned 0 secret matches in tracked source files.
6. **PR #4 (`origin/main` vs `thivi`) Review:** Verified `origin/main` only contained teammate's earlier `cardano-anchor/` prototype and un-integrated UI panels, all intentionally superseded by `thivi`.

---

## 3. Proposed Remote Test-Data Cleanup Plan (Not Yet Executed — Awaiting Approval)
- **Preserve:** `Pera flooad` (`0bb68ad0-8798-42e4-84b8-82b303e68888`), its organization (`c4fe9d71-5deb-4430-a8b8-eb322765a0c8`), `report_anchors` (`d40e53ec...`), `beneficiary_commitments` (`c0f89510-...`), and `distributions` (`d533e0e4...`).
- **Safe Cleanup Candidate (on approval):** 54 unpublished draft/test campaigns (`Sync Test Campaign...`, `Secret Draft...`, duplicate seed drafts) across 13 test organizations with `is_published = false` and zero `report_anchors`.

---

## 4. Remaining Submission Blockers & Decisions Requiring Approval
1. **Demo Video URL:** Still not supplied (`README.md` marks pending).
2. **Branch Integration:** Push `fix/final-consolidation` and merge into `thivi` / PR #4 → `main` when approved.
3. **Public Hosting:** Deploy `frontend/` to Vercel + `server-v2.ts` to an HTTPS host (or approved demo tunnel) if a live public URL is desired.
