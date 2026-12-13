# DisasterFund — UniHack 2026 Judge Q&A

**Q1: Why use both Cardano and Midnight instead of just one blockchain?**
- Cardano excels at transparent, auditable public ledgers — ideal for anchoring immutable SHA-256 digests of public financial reports so any donor can verify that numbers were not altered after publication.
- Midnight excels at programmable zero-knowledge privacy — ideal for proving that aid went to eligible beneficiaries in an approved disaster zone without publishing names, national IDs, or addresses on-chain.

**Q2: How do you prevent an NGO from tampering with Supabase data after anchoring?**
- For Cardano, the public portal fetches the approved snapshot, recalculates its canonical SHA-256 digest in the browser, and compares it against the on-chain metadata retrieved from Koios Preprod. Any edit triggers a `Report Updated` / `Content Changed` warning.
- For Midnight, the public portal does not trust `distributions.midnight_proof_ref` from Supabase at face value — it independently queries the Midnight Preview GraphQL indexer to verify transaction success and contract address match.

**Q3: How do you prevent duplicate aid claims without storing beneficiary IDs?**
- The Compact circuit derives a deterministic campaign-scoped nullifier `persistentHash([policyId, beneficiarySecret])` and inserts it into the public `usedNullifiers` set. A second claim for the same beneficiary in the same campaign produces the identical nullifier and is rejected by the ZK circuit, while revealing nothing about who the beneficiary is.

**Q4: Do public donors need Eternl, Lace, or Docker installed?**
- **No.** Only authenticated NGO operators need Eternl, Lace, and the local Docker proof server (`localhost:6300`) when signing and proving transactions. Public donors can verify both Cardano report anchors and Midnight eligibility transactions in any standard browser.

**Q5: What happens if Supabase fails right after a Midnight transaction is confirmed?**
- DisasterFund records confirmed Midnight policy and claim transactions in a local reconciliation queue before attempting the Supabase write. If the database request fails or the browser refreshes, the UI surfaces a recovery button (`Retry Database Save` / `Sync Confirmed Policy to Database`) so the confirmed on-chain transaction is never lost.

**Q6: Does this prove that physical food packages actually reached people?**
- **No — and we state that explicitly in the UI.** Cryptography proves financial report integrity (Cardano) and eligibility rule compliance + uniqueness (Midnight). Real-world physical delivery still relies on field receipts, community oversight, and physical audits.
