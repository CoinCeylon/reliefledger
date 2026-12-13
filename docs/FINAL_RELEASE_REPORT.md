# DisasterFund — Final Release, Reproducibility & Deployment Report

**Date:** 2026-12-14  
**Default & Submission Branch (`main`):** `a62be84` (`Merge pull request #4 from CoinCeylon/thivi`)  
**Previous Preserved Tags:** `v1.0.0-unihack2026`, `v1.0.1-unihack2026` *(tag `v1.0.2-unihack2026` held pending hosted Vercel + HTTPS tunnel acceptance)*

---

## 1. GitHub Integration & PR #4 Status
- `fix/final-consolidation` merged into `thivi` (`eef5d45`) and pushed to `origin/thivi`.
- PR #4 (`thivi` → `main`) merged into `main` (`a62be84`) and pushed to `origin/main` without force-pushing or overwriting any existing tags.
- `main` contains the complete application, compiled Midnight contracts, Supabase migrations, Edge Functions, Apache 2.0 `LICENSE`, and documentation.

---

## 2. Fresh Clone Reproducibility (`main` @ `a62be84`)
Cloned `https://github.com/CoinCeylon/reliefledger.git` into a clean temporary directory without reusing `node_modules` or `.env` files:
- **`prototypes/midnight-eligibility` (`npm ci && npm run typecheck && npm test`):** **8/8 passed**
- **`midnight` (`npm install --legacy-peer-deps && npx vitest run src/test/eligibility-v2.test.ts src/test/server-v2.test.ts`):** **8/8 passed**
- **`frontend` (`npm ci && npm run lint && npm test && npm run build`):** `tsc --noEmit` **passed**, **50/50 passed**, `vite build` **passed**
- **Total Automated Tests:** **66/66 passed**

---

## 3. Complete Live Browser & Backend Acceptance Results
Executed in headless Google Chrome (`e2e_full_journey.mjs`) against `vite preview` (`http://localhost:5173`) + live `server-v2.ts` (`http://127.0.0.1:8788`) + Docker proof server (`http://127.0.0.1:6300`) + Supabase (`xjhbfwdikzbxzpthvcjs`) using an isolated synthetic organization and published campaign (deleted in cleanup):
1. Isolated synthetic org (`E2E Isolated Relief Org`) & published campaign (`E2E Synthetic Flood Test`) created.
2. Authenticated NGO staff signed into `/dashboard`.
3. Registered synthetic beneficiary on Midnight Preview v2 (`4c33e685...`) and displayed one-time credential & QR.
4. Wallet-free beneficiary redeemed private credential on `/portal/campaigns/<id>`.
5. Duplicate claim redemption rejected on public portal (`Already Claimed for This Campaign`).
6. Recorded atomic aid handoff (`fulfill_claim_distribution`) and verified `Aid handoff recorded` in Beneficiaries UI.
7. Public portal reflected `1 Confirmed Private Claims` and `1 Fulfilled Handoffs`.
8. Direct authenticated RPC call attempting duplicate fulfillment rejected (`409`).

**Reconciled Commitment Evidence (`c0f89510-b780-4fe0-89c4-3e808f96ff86`):**
- Linked to live Preview `claimAid` tx `007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b` (Block `#527370`, Indexer ID `212674`), directly observed during the live `POST /register` (`0052f863...`) → `POST /claim` (`007e0a62...`) E2E run prior to the `supaRoot` fix.

---

## 4. Database Migration & Security Verification
- All 14 migrations (`20261201000000` through `20261214010000`) applied cleanly to `xjhbfwdikzbxzpthvcjs`.
- All 54 unpublished test/draft campaigns and 13 test organizations preserved untouched per instruction.
- Isolated multi-org tests verified `F-03` self-join rejection (`403`), cross-org read/write rejection, unclaimed fulfillment rejection (`400`), cross-campaign rejection (`409`), and concurrent fulfillment atomic locking (`1` succeeded, `1` rejected).

---

## 5. Vercel Deployment Status (Manual Step Required)
`vercel` CLI is not installed/authenticated in this environment. To deploy `main` on Vercel (free Hobby tier):
1. Import `CoinCeylon/reliefledger` (`main` branch) in `https://vercel.com/new`.
2. Set **Root Directory:** `frontend`, **Framework:** `Vite`, **Install Command:** `npm ci`, **Build Command:** `npm run build`, **Output Directory:** `dist` (`frontend/vercel.json` handles SPA routing).
3. Add **only** client-safe environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS=4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`
   - `VITE_MIDNIGHT_API_URL=<your-https-tunnel-or-vps-url>` (after Step 6 below)

---

## 6. Midnight HTTPS Backend Configuration (Awaiting Approval Before Activation)
`cloudflared` is not installed/activated yet. Proposed temporary hackathon tunnel architecture:
- **Public Exposure:** `https://<tunnel-host>` → `http://127.0.0.1:8788` (`server-v2.ts`) **only**. Port `6300` (`disasterfund-midnight-proof-server`) remains bound strictly to `127.0.0.1:6300` and is **never** exposed.
- **Authentication:** `/register` and `/distributions/from-claim` require valid Supabase JWT + `is_org_member`. `/claim`, `/health`, `/stats` are public.
- **Allowed Frontend Origins (`ALLOWED_ORIGINS`):** Set to your exact Vercel URL (`https://<your-app>.vercel.app`) plus `http://localhost:3000,http://localhost:5173`.
- **Rate Limits:** Bounded in-memory limiter (`/claim`: 6/min per IP; `/register` & `/distributions/from-claim`: 20/min per IP; set `TRUST_PROXY=true` when behind Cloudflare Tunnel).
- **Health Endpoint:** `GET /health` returns `{"ok":true,"network":"preview","contractAddress":"4c33e685...","contractVersion":"v2"}`.
- **Restart & URL Stability:** Quick tunnels (`cloudflared tunnel --url http://127.0.0.1:8788`) generate a **new random `*.trycloudflare.com` URL on every restart** and require updating `VITE_MIDNIGHT_API_URL` in Vercel; a named Cloudflare Tunnel preserves a static hostname. Both stay online only while your local machine + `server-v2.ts` + Docker Desktop remain running.

---

## 7. Actual Public URLs & Remaining Manual Actions
- **GitHub Repository (`main`):** `https://github.com/CoinCeylon/reliefledger`
- **Cardano Preprod Verified Tx:** `https://preprod.cardanoscan.io/transaction/d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe`
- **Live Vercel Frontend URL:** *Pending manual Vercel connection/deployment.*
- **Live Midnight HTTPS URL:** *Pending approval to install/start `cloudflared` tunnel.*
- **Demo Video URL:** *Pending recording & upload.*

### Final Submission Checklist
- [x] `main` updated (`a62be84`) & PR #4 merged cleanly
- [x] Fresh-clone reproducibility passed (66/66 tests + lint + build)
- [x] Complete live E2E browser + Midnight Preview + Supabase acceptance passed
- [ ] Approve & start HTTPS tunnel (`cloudflared`) for `:8788`
- [ ] Deploy `frontend/` on Vercel with `VITE_*` env vars and verify from remote browser
- [ ] Record & add Demo Video URL to `README.md`
- [ ] Publish final `v1.0.2-unihack2026` tag after hosted acceptance
