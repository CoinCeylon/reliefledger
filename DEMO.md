# DisasterFund — 3-Minute UniHack 2026 Demo Script & Recording Checklist

> **Recording Rule:** Never display `midnight/.env.preview`, `midnight/deployment-v2.preview.json`, `SUPABASE_SERVICE_ROLE_KEY`, wallet seed phrases, or unredacted private claim codes in permanent screenshots/recordings if avoidable (or use 100% synthetic test codes only).

---

## Synthetic Sri Lankan Flood-Relief Dataset (Zero Real PII)
- **Live Campaign:** `Pera flooad` (`0bb68ad0-8798-42e4-84b8-82b303e68888`, published)
- **Cardano Preprod Anchor:** `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe` (Block `5517008`)
- **Midnight Preview Protocol B v2 Contract:** `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`
  - **Deploy Tx:** `00a39574f3c2501c524f521c8fc66bef87ad71ebd0d3a50fd86de7ede5f42f818b` (Block `#520399`)
  - **Verified Registration Tx:** `0052f86327e9035ce79ae3af65249e1a836f7a1770a116e2674f538698604ac6bc` (Block `#527365`)
  - **Verified Claim Tx:** `007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b` (Block `#527370`)
- **Midnight Protocol A (Advanced Policy Demo):** `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2` (Claim `003e47333e80d2d54658d69a21185f36dd8e9ecf30f5e482434fa4d109625e5871`, Block `#513827`)

---

## 3-Minute Live Script

1. **0:00 – 0:25 | Humanitarian Problem & DisasterFund Solution**
   - Open `/portal` (no wallet required).
   - Explain the core dilemma: donors need verifiable financial transparency, while vulnerable beneficiaries need strict privacy.
   - State the principle: **Transparent funds on Cardano. Private beneficiaries on Midnight.**

2. **0:25 – 0:55 | NGO Campaign Management & Anonymous Registration (`/dashboard`)**
   - Show **Pera flooad** financials (Funds Received, Expenses, Remaining Balance).
   - Open **Beneficiaries** → click **Register Beneficiary** with a synthetic label (e.g. `synthetic-demo-01`).
   - Show the **one-time private claim code & QR handoff**; note that the plaintext code is never stored in Supabase.

3. **0:55 – 1:35 | Wallet-Free Midnight Claim, Duplicate Rejection & Distribution Reconciliation**
   - Switch to an incognito `/portal/0bb68ad0-8798-42e4-84b8-82b303e68888` window.
   - Redeem the claim code → show the confirmed Midnight Preview transaction (`claimAid`).
   - Re-submit the same claim code → show **409 Conflict** duplicate-claim rejection (enforced by campaign-bound nullifiers in `eligibility-v2.compact`).
   - Back in `/dashboard` → **Beneficiaries**, link the claimed record to an aid distribution (`fulfilled`).

4. **1:35 – 2:25 | Cardano Financial Report Verification & Read-Only Tamper Detection**
   - On `/portal/0bb68ad0-8798-42e4-84b8-82b303e68888`, walk through the 3-step Cardano verification timeline (`d40e53ec...`, Block `5517008`) and CardanoScan Preprod link.
   - Expand the **Approved Public Snapshot JSON** and demonstrate **read-only tamper detection** (recomputing SHA-256 and showing how any mismatch is flagged immediately).

5. **2:25 – 3:00 | Sustainability, Adoption & Honest Limitations**
   - Highlight Apache 2.0 open-source adoption, free beneficiary/donor access, affordable Vercel + single-VPS hosting, and honest testnet/synthetic-data/physical-delivery boundaries.

---

## Pre-Recording Checklist
- [ ] `http://127.0.0.1:6300/health` returns `{"status":"ok"}`.
- [ ] `http://127.0.0.1:8788/health` returns `{"ok":true,"contractVersion":"v2","contractAddress":"4c33e685..."}`.
- [ ] `http://localhost:3001/portal` shows only `Pera flooad` (no `landslide`).
- [ ] No terminal/editor tabs showing `.env.preview`, `deployment-v2.preview.json`, or `SUPABASE_SERVICE_ROLE_KEY`.
- [ ] Verify audio clarity and capture both desktop (`1280px`) and mobile (`375px`) portal views.
