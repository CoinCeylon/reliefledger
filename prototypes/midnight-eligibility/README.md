# DisasterFund Midnight Eligibility Prototype (Phase D & Phase E)

**Isolated Prototype — Synthetic Data Only — Zero Production Coupling**

## 1. Environment & Tooling Status

- **Compact CLI (`compact`):** `0.5.3` installed in WSL2 Ubuntu 24.04 (`/home/thivision/.local/bin/compact`)
- **Compact Compiler (`compact compile`):** `0.37.0` (`60d8bf030 2026-12-01`), compiled `contracts/eligibility.compact` cleanly into `managed/eligibility/` (JS/TS contract bindings, ZKIR circuits, and `.prover`/`.verifier` keys)
- **Runtime SDK:** `@midnight-ntwrk/compact-runtime@0.22.0` (exact match to compiler runtime check)
- **Local Proof Server (`midnightntwrk/proof-server`):** Docker `29.6.2` is installed, but Docker Desktop daemon is currently stopped; therefore, these tests verify **compiled Compact circuit execution, witness isolation, and ledger state transitions** via `@midnight-ntwrk/compact-runtime`, without generating live Groth16/Plonk proofs or submitting Midnight testnet transactions.

## 2. Phase D: Contract Architecture (`contracts/eligibility.compact`)

- **Public Ledger State (zero PII):**
  - `campaignPolicies: Map<Bytes<32>, CampaignPolicy>` (`approvedZoneCommitment`, `maxEligibilityTier`, `active`)
  - `usedNullifiers: Set<Bytes<32>>`
  - `verifiedDistributionCount: Counter`
- **Private Witnesses (stay on NGO device):**
  - `beneficiarySecret()`, `beneficiaryZoneCode()`, `beneficiaryTier()`, `credentialDigest()`
- **Verification Conditions (`claimAidPackage`):**
  1. Verifies credential integrity via `persistentHash([policyId, secret, zoneCode, tier])`.
  2. Verifies approved disaster zone via `persistentHash([policyId, zoneCode]) == policy.approvedZoneCommitment`.
  3. Verifies `tier <= policy.maxEligibilityTier`.
  4. Computes deterministic campaign-scoped nullifier `persistentHash([policyId, secret])`, discloses **only** the nullifier, rejects duplicates (`!usedNullifiers.member(...)`), and increments `verifiedDistributionCount`.

## 3. Phase E: DisasterFund Integration Proposal (Future Milestone)

### Interoperability Boundary: Cardano vs. Midnight
- **Cardano (Preprod/Mainnet):** Public financial report integrity (`df-report-v1` on label `100000`), aggregate campaign totals, and donor-verifiable SHA-256 report hashes (`public.report_anchors`).
- **Midnight:** Privacy-preserving beneficiary eligibility verification, duplicate-claim prevention, and selective disclosure of aggregate verified aid counts. **No beneficiary PII ever enters Cardano metadata or Supabase.**

### Proposed Integration Flow
1. **Campaign Setup (`campaigns.midnight_policy_id`):**
   - When an NGO enables Midnight verification on a campaign, the NGO registers the `CampaignPolicy` (`approvedZoneCommitment`, `maxEligibilityTier`) on Midnight and stores the resulting Midnight contract/policy identifier in `public.campaigns.midnight_policy_id`.
2. **NGO Distribution Workflow (`RecordDistributionModal.tsx`):**
   - NGO operator enters beneficiary credential locally in browser / local Midnight wallet (Lace Midnight + local Proof Server on `localhost:6300`).
   - Local Proof Server generates a ZK proof for `claimAidPackage(policyId)` using private witnesses; raw beneficiary inputs are immediately discarded from memory and never sent to Supabase.
3. **Midnight Submission & Persistence (`distributions.midnight_proof_ref`):**
   - Submitted Midnight transaction hash / proof reference is stored in `public.distributions.midnight_proof_ref` (alongside non-PII `quantity` and `distribution_date`).
4. **Public Donor Verification (`PortalCampaignDetailPage.tsx`):**
   - Donors inspect `midnight_policy_id` and `midnight_proof_ref` on approved public distributions and verify aggregate `verifiedDistributionCount` via Midnight Indexer GraphQL without ever seeing beneficiary identities.
5. **Security, Cost & Performance Considerations:**
   - **Local Proving:** Running `proof-server` locally keeps witness PII off external servers; requires Docker/browser prover UX or NGO desktop companion.
   - **Batching:** To reduce timing correlation and `tDUST` fees, NGOs can batch distribution claims at camp close rather than broadcasting one transaction per recipient in real time.
