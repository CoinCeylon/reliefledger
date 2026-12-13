# DisasterFund: Cardano Integration, Milestone 1
## Implement Eternl Preprod Wallet Connection

You are working on my existing DisasterFund project.

Your task is to implement the first stage of Cardano integration: connecting the existing React application to the user's Eternl wallet on Cardano Preprod.

IMPORTANT: This is an existing working application. Do not rebuild it, replace its architecture, or unnecessarily modify existing features.

## 1. Existing project information

- Frontend: React + Vite + TypeScript
- Existing source folders:
  - `src/components`
  - `src/data`
  - `src/lib`
  - `src/pages`
  - `src/services`
  - `src/types`
  - `src/utils`
- Existing entry point: `src/main.tsx`
- Main application: `src/App.tsx`
- Backend: Supabase
- Authentication: Supabase Auth
- Database: PostgreSQL with RLS
- Existing functionality: NGO dashboard, public transparency portal, campaign management, financial records and simulated donations.
- Installed dependency:
  - `@meshsdk/react`: `^2.0.0-beta.2`

Do not assume the project uses an older Mesh SDK API. Inspect the actual installed package, its exported types, and its documentation before implementation.

## 2. Scope of this milestone

Implement only:

1. Cardano wallet detection.
2. Eternl wallet connection.
3. Wallet address retrieval.
4. Wallet network identification.
5. ADA balance retrieval, if supported reliably by the installed SDK.
6. Wallet disconnection.
7. Connection status and error handling.

Do not implement transaction creation, signing, submission, metadata anchoring, smart contracts, or Midnight integration in this milestone.

## 3. First inspect the project

Before editing:

- Read `src/main.tsx`.
- Inspect `src/App.tsx` and identify the existing routing and authentication structure.
- Inspect the current NGO dashboard and its design system.
- Inspect installed Mesh SDK package versions and TypeScript definitions.
- Identify the correct provider and wallet API for the installed version.
- Check whether the application already has a suitable Cardano service or component.

Do not overwrite existing providers, authentication logic, routing, or Supabase configuration.

If the installed Mesh beta API is unsuitable or its required dependencies are missing, explain the issue and recommend the smallest safe solution before making major dependency changes.

## 4. Wallet connection architecture

Use the supported Mesh SDK React integration for the installed version.

Create a reusable wallet integration component and keep Cardano-specific logic separate from unrelated dashboard components.

Suggested organization, adapt to the existing project where appropriate:

- `src/components/cardano/WalletConnect.tsx`
- `src/services/cardano/walletService.ts`
- `src/types/cardano.ts`

Do not create duplicate files if equivalent structures already exist.

Use the correct provider setup in the application entry point only if required by the installed SDK.

The component should:

- Detect whether Eternl is available in the browser.
- Display a Connect Eternl button.
- Request wallet connection through the supported wallet API.
- Retrieve the connected wallet's public address.
- Retrieve its network ID or network information.
- Retrieve the ADA balance where supported.
- Display a shortened wallet address.
- Display the network clearly.
- Provide a Disconnect button.
- Handle rejected connection requests gracefully.
- Handle missing wallet extensions.
- Handle wallet locking or unavailable wallet data.
- Prevent duplicate connection requests.

Never request, read, store, log, or transmit the wallet recovery phrase or private keys.

## 5. Preprod safety

Our development wallet is configured for Cardano Preprod.

The application must clearly identify the connected network.

Use the SDK's actual network identification mechanism. Do not assume that a wallet is on Preprod simply because the user says so.

For this milestone:

- Do not initiate transactions.
- Do not spend ADA.
- Do not request signatures.
- Do not connect to Mainnet for development operations.
- Clearly warn if the wallet is connected to Mainnet or another unsupported network.

Do not pretend the network is Preprod if it cannot be verified.

## 6. UI requirements

Integrate the wallet connection into the authenticated NGO dashboard, preferably in an appropriate blockchain integration/settings section.

Do not expose NGO wallet management to unauthenticated public visitors.

Keep the existing DisasterFund design language.

The UI should communicate:

- Disconnected
- Eternl detected
- Connecting
- Connected
- Wrong network
- Connection error

When connected, display:

- Wallet provider: Eternl
- Network: Preprod
- Shortened public address
- ADA balance, if reliably available
- Disconnect action

Do not expose the full address unnecessarily in the dashboard. If useful, allow copying the public address.

Keep the public transparency portal working exactly as before.

## 7. Security requirements

- Never expose Supabase service-role credentials.
- Never add wallet secrets to `.env` files.
- Never store wallet private keys or recovery phrases.
- Do not weaken Supabase RLS.
- Do not add a wallet connection requirement to ordinary public portal visitors.
- Do not treat connecting a wallet as proof of NGO identity or authorisation.
- Do not save wallet information to Supabase yet. Persistent wallet association will be considered in a later milestone.

## 8. Testing

After implementation:

1. Run TypeScript/build checks.
2. Fix any errors introduced by your changes.
3. Verify that the existing application still starts.
4. Verify that the public portal still works.
5. Verify that the NGO authentication and dashboard still work.
6. Verify that Eternl can be detected.
7. Verify that the wallet can connect on Preprod.
8. Verify that the address and network are displayed correctly.
9. Verify that disconnect works.
10. Verify that rejected connection requests are handled without crashing.

Do not claim browser-based tests passed if you did not actually perform them.

## 9. Final report

When finished, provide:

1. Files created.
2. Files modified.
3. Explanation of the wallet connection architecture.
4. Exact Mesh SDK APIs used and why.
5. Commands and tests executed, with actual results.
6. Any limitations or outstanding issues.
7. Manual testing instructions for me.

Do not continue to transaction implementation.

STOP after completing the wallet connection milestone. Wait for my approval before proceeding to transaction construction and signing.

Remember: I am learning Cardano development. Keep the implementation understandable, avoid unnecessary abstractions, and explain important technical decisions.


# DisasterFund Milestone 2: Real Report Hash Anchoring

## Objective

Extend the existing working Cardano Preprod integration to anchor the SHA-256 hash of an approved public DisasterFund report.

The existing metadata-only test transaction must continue working.

## Requirements

### 1. Report snapshot
- Identify the existing campaign and financial-report data structures.
- Create a versioned, deterministic JSON snapshot containing only approved public information.
- Exclude beneficiary PII, private NGO information, authentication data and internal database fields.
- Ensure identical report content produces an identical canonical JSON representation.

### 2. Hash generation
- Calculate SHA-256 of the canonical UTF-8 JSON snapshot.
- Use a lowercase 64-character hexadecimal representation.
- Add tests proving identical snapshots produce identical hashes and meaningful content changes produce different hashes.

### 3. Cardano metadata
Use the existing temporary metadata label 100000.

Create a versioned payload containing:
- app: DisasterFund
- schema: df-report-v1
- network: preprod
- event: report_anchor
- reference: a stable report reference
- report_hash: the 64-character SHA-256 digest

Respect Cardano metadata size constraints, including the 64-byte limit for individual text and byte strings.

Do not include the complete report or private information on-chain.

### 4. Wallet workflow
Reuse the existing working:
- Eternl connection
- MeshTxBuilder
- Koios Preprod provider
- Transaction signing and submission
- Confirmation verification

The user must explicitly approve each transaction in Eternl.

Do not introduce automatic signing or submission.

### 5. Supabase integration
- Store the snapshot and its version in the existing appropriate database/storage structure.
- Store the SHA-256 hash, Cardano transaction hash, network, confirmation status and relevant report reference.
- Do not mark an anchor confirmed immediately after submission.
- Update confirmation status only after independent on-chain verification.
- Prevent accidental duplicate anchors for the same report version.

### 6. Public verification
Create a verification workflow that:
1. Retrieves the approved public report snapshot.
2. Recalculates its SHA-256 hash.
3. Retrieves the corresponding Cardano transaction.
4. Extracts the expected metadata.
5. Compares both hashes.
6. Displays a clear result.

Distinguish:
- Hash matches
- Transaction confirmed
- Report content changed
- Transaction not found or not confirmed

Do not claim that a matching hash proves the real-world expense or delivery was truthful.

## Safety and scope
- No real payments.
- No beneficiary PII on-chain.
- No Mainnet transactions.
- No changes to unrelated wallet functionality.
- Preserve RLS and authenticated NGO permissions.
- Inspect the existing schema before designing new tables.
- Do not invent database columns or bypass existing security policies.

## Testing
- Canonicalization tests.
- Hash consistency tests.
- PII exclusion tests.
- Metadata validation tests.
- Transaction lifecycle tests.
- Public verification tests.
- Typecheck, lint and production build.

Do not submit a transaction automatically during development.

Provide a report of changed files, database migrations, tests and any remaining manual steps.

# DisasterFund UniHack 2026 – Milestone 5: Midnight Testnet Deployment & End-to-End Integration

Continue from the completed Milestone 4.

## Current Status

- Cardano Preprod integration is working and independently verified.
- First Cardano anchor is verified.
- Midnight `eligibility.compact` contract is implemented.
- Midnight local proof server is running at `localhost:6300`.
- Synthetic beneficiary witnesses and privacy-proof tests are passing.
- Duplicate-claim prevention and eligibility verification are implemented.
- Existing Cardano integration must remain untouched.

## Objective

Move Midnight from an isolated local prototype to a genuine Midnight Preview/Preprod testnet integration.

The goal is to demonstrate a complete privacy-preserving beneficiary verification workflow inside DisasterFund.

## Phase A: Deployment Readiness Audit

1. Audit the completed Milestone 4 implementation.
2. Verify Compact contract compatibility with the target Midnight network.
3. Verify SDK versions and deployment tooling.
4. Inspect proof-server configuration.
5. Identify wallet requirements and deployment dependencies.
6. Review contract security and privacy assumptions.

Do not deploy until the audit is complete.

## Phase B: Midnight Wallet & Testnet Setup

Prepare integration with:

- Lace Midnight wallet.
- Midnight Preview/Preprod network.
- Testnet `tDUST` / `tNIGHT`.
- Existing local proof server (`localhost:6300`).

Keep `disasterfund-midnight-proof-server` running.

Never request or store wallet seed phrases or private keys.

If wallet connection or funding requires manual action, provide exact instructions.

## Phase C: Smart Contract Deployment

Deploy `eligibility.compact` to the selected supported Midnight testnet.

Requirements:

- Genuine contract compilation.
- Genuine ZK proof generation.
- Actual testnet transaction submission.
- Verified deployment transaction reference.
- Contract address and network identification.
- Independent confirmation of deployment.

Never simulate deployment success.

## Phase D: End-to-End Integration

Connect the deployed Midnight contract to DisasterFund.

Implement an isolated integration layer that:

1. Accepts synthetic beneficiary eligibility credentials.
2. Generates private witnesses locally.
3. Generates genuine ZK proofs.
4. Submits verification transactions to Midnight.
5. Prevents duplicate claims.
6. Retrieves actual verification results.
7. Returns a non-identifying proof reference.

Preserve existing database fields:

- `campaigns.midnight_policy_id`
- `distributions.midnight_proof_ref`

Do not expose beneficiary PII to Supabase, Cardano or the public portal.

## Phase E: Frontend Integration

Integrate Midnight into the NGO distribution workflow.

The NGO should be able to:

- Select a campaign.
- Verify beneficiary eligibility.
- Generate a privacy-preserving proof.
- Confirm successful verification.
- Record the distribution with its Midnight proof reference.

The public portal should display:

- Midnight verification status.
- Non-identifying proof reference.
- Campaign-level verified distribution count.
- Appropriate verification details.

Never display beneficiary identities.

## Phase F: Testing & Security

Test:

- Successful eligible claim.
- Ineligible beneficiary.
- Invalid credential.
- Duplicate claim.
- Different campaigns.
- Failed transaction.
- Network unavailable.
- Proof-server unavailable.
- Wallet disconnected.
- Privacy leakage.
- Cardano integration regression.

Run all existing tests, new integration tests, lint and production build.

## Strict Rules

- Preserve all existing Cardano functionality.
- Never use real beneficiary information.
- Never fabricate blockchain transactions or verification.
- Never expose private credentials.
- Never commit wallet secrets.
- Avoid unnecessary database migrations.
- Keep blockchain interactions independently testable.
- Maintain clear separation between Cardano and Midnight responsibilities.

## Final Deliverables

Provide:

1. Deployment audit.
2. Actual Midnight testnet deployment details.
3. Contract address and transaction reference.
4. Proof-generation and verification evidence.
5. Frontend integration results.
6. Automated test results.
7. Security assessment.
8. Updated architecture documentation.
9. Remaining production-readiness gaps.

**Important:** Work incrementally. Begin with Phase A. Do not assume wallet funding, network access or deployment succeeded until independently verified. If manual wallet approval is needed, pause and give me the exact action required.