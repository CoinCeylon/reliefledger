# Midnight Preview Deployment & On-Chain Verification Record

This document records the first live **Midnight Preview** deployment and on-chain privacy-preserving beneficiary eligibility verification for **DisasterFund** (Milestone 5).

> **Privacy & Safety Notice:** All beneficiary data used in this verification was 100% synthetic. No personal identifiable information (PII), wallet seed phrases, or private keys are stored on-chain, in Supabase, or in this repository.

---

## 1. Deployment & Contract Details

- **Network:** Midnight Preview (`preview`)
- **Indexer:** `https://indexer.preview.midnight.network/api/v4/graphql`
- **Local Proof Server:** `midnightntwrk/proof-server:9.0.2` at `http://127.0.0.1:6300` (proxied via `/midnight-prover` in Vite)
- **Contract Source:** `prototypes/midnight-eligibility/src/eligibility.compact`
- **Compact Compiler:** `0.37.0`
- **Compact Runtime:** `0.22.0`
- **Deployed Contract Address:** `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`

---

## 2. Independently Verified Preview Transactions

All three transactions below were signed by the connected **Lace (Midnight)** browser wallet on Midnight Preview, proved locally via `localhost:6300`, submitted to the Preview network, and independently verified via the Midnight Preview GraphQL Indexer (`https://indexer.preview.midnight.network/api/v4/graphql`).

### A. Contract Deployment (`ContractDeploy`)
- **Transaction ID:** `00b55f4c84edfe9192c82401278eabb92f68767c4f1d5150dc784c247de0f99c4f`
- **Indexer Tx Record ID:** `205292`
- **Indexer Tx Hash:** `e21d1c31981e959db9e2757a4560a3b519c045e99766534779ebe8e5b7411dac`
- **Block Height:** `513407`
- **Block Hash:** `0b280cc017e7f9fd8fb6ec0ffc95f8b60129c29079cebb9ea67e610996d74d87`
- **Timestamp (ms):** `1797101274000`
- **Action:** `ContractDeploy` -> `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`

### B. Campaign Policy Registration (`registerCampaignPolicy`)
- **Transaction ID:** `00ead96f611b896fbf71660d84056594b0045c80b61c2751abc72032dc2d792fe5`
- **Indexer Tx Record ID:** `205300`
- **Indexer Tx Hash:** `74be99cb6675b40b49f988d7824864ab89e871468622633aa633d0068a25ff89`
- **Block Height:** `513416`
- **Block Hash:** `f640ed819443a03f01a32ab090fbf575742928f81f41cf51d886ef487da7042a`
- **Timestamp (ms):** `1797101328000`
- **Action:** `ContractCall` -> `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`

### C. Synthetic Beneficiary Eligibility Claim (`verifyAndRecordEligibility`)
- **Transaction ID:** `0027ef9ef1d90c575fdd8050accb74038dc9ed0cdf042191dd91d3c6f0548b0d11`
- **Indexer Tx Record ID:** `205309`
- **Indexer Tx Hash:** `0a7e90d9fdb6d8db416528765134a1ae3fd31876b2364f20c3472b2023b60186`
- **Block Height:** `513427`
- **Block Hash:** `c0e8723772e7283bf1029962b98825b73752b68653e2e9655bfdb26c61e031d5`
- **Timestamp (ms):** `1797101394001`
- **Action:** `ContractCall` -> `b208cc658da70df6ab5fb8db536e9964cf99d604902f7b11a6569b22c2daf7d2`
- **Public Proof Reference:** `mn-preview-tx-0027ef9ef1d90c57`
- **Deterministic Nullifier:** `9d6719c7af56f24a2cdc116d066d846dacda9a7e3d779b956d9626071d3c5dbe`

### D. Milestone 8 End-to-End Acceptance Claim (`Pera flooad` — Full Tx ID)
- **Campaign:** `Pera flooad` (`0bb68ad0-8798-42e4-84b8-82b303e68888`)
- **Policy ID:** `disasterfund-campaign-0bb68ad0`
- **Distribution ID (Supabase):** `d533e0e4-33bb-4c36-a613-7f0e0e3bb47a` (`quantity: 25`)
- **Transaction ID:** `003e47333e80d2d54658d69a21185f36dd8e9ecf30f5e482434fa4d109625e5871`
- **Indexer Tx Record ID:** `205511`
- **Indexer Tx Hash:** `bd21df8f1957f973dc2cc3f1d36ce064e9e3321bcf1e66b935df4a0050b6c95b`
- **Block Height:** `513827`
- **Block Hash:** `fb2080975a558e8e28519b42db7c2e83ec59df8c75ea3b605066e4f84d9e6582`
- **Timestamp (ms):** `1797103794000`
- **Entry Point:** `claimAidPackage` (`status: SUCCESS`)
- **Public Proof Reference:** `mn-preview-tx-003e47333e80d2d54658d69a21185f36dd8e9ecf30f5e482434fa4d109625e5871`

---

## 3. Protocol B v2 — Independent Campaign-Bound Claim-Code Contract

- **Contract Source:** `midnight/contracts/eligibility-v2.compact`
- **Deployed Contract Address:** `4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37`
- **Deploy Transaction ID:** `00a39574f3c2501c524f521c8fc66bef87ad71ebd0d3a50fd86de7ede5f42f818b`
- **Indexer Tx Record ID:** `209283`
- **Indexer Tx Hash:** `b2cf4c14b5d585265784655d20e8c4e61e6e45c553171e37599ade8408300835`
- **Block Height:** `520399`
- **Block Hash:** `3d6c65193a26ffe827afef059dab4601f09f9527777b4525c8e48712739e75da`
- **Timestamp (ms):** `1797143250001`
- **Action:** `ContractDeploy` (`SUCCESS`)
- **Live Synthetic Registration (`registerBeneficiary`):**
  - **Transaction ID:** `0052f86327e9035ce79ae3af65249e1a836f7a1770a116e2674f538698604ac6bc`
  - **Indexer Tx Record ID:** `212669` (`hash`: `834f0ed8e91dd94e2ae9cffc2ee9e97fce1fb2a09199157cc6f97d55072852ad`)
  - **Block Height:** `527365` (`status: SUCCESS`)
- **Live Synthetic Claim (`claimAid` for `Pera flooad`):**
  - **Transaction ID:** `007e0a62d5432db8fa635066324d304ee2acc6b3dd1cacfa6d1c3c55b929569f4b`
  - **Indexer Tx Record ID:** `212674` (`hash`: `f1147e2323899b4b91f290cc2d24e9553a80388a3d0fe266a37f6db9075509dc`)
  - **Block Height:** `527370` (`status: SUCCESS`)
  - **Duplicate Claim Check:** Second submission with same one-time claim code rejected (`409 Conflict`).
- **Security Improvement over v1:** Leaf commitments are bound to `(secret, campaignId)` via `persistentHash(["df:leaf:v2:", secret, campaignId])`, preventing cross-campaign credential reuse at the ZK circuit level.
- **Preserved Historical Protocol B v1:** `1bbdd86094c773238a46d95b00449eb9a06bc8ed906c39499d7d8ca0fde1e257`

---

## 4. Separation of Responsibilities

- **Cardano Preprod** continues to anchor public financial report SHA-256 digests (`df-report-v1`, metadata label `100000`, verified anchor tx `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe`).
- **Midnight Preview** provides zero-knowledge beneficiary eligibility verification and duplicate-claim prevention via nullifiers without exposing beneficiary names, IDs, addresses, or eligibility attributes on-chain.
