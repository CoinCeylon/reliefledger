# UniHack 2026 – Milestone 4: Midnight Privacy Proof Research & Prototype

You are continuing development of **DisasterFund**, our UniHack 2026 project.

## 1. Project Goal

Build a transparent disaster-relief platform where:

- NGOs create and manage disaster campaigns.
- Donors contribute and track how funds are used.
- NGOs publish financial reports and aid-distribution records.
- Cardano provides independently verifiable integrity proofs for published reports.
- Midnight will provide privacy-preserving verification for sensitive beneficiary information.

The fundamental principle:

**Transparency for public funds. Privacy for vulnerable people.**

## 2. Current Architecture

### Already implemented

- React + TypeScript frontend.
- Supabase authentication and PostgreSQL database.
- NGO campaign management dashboard.
- Donation and expense tracking.
- Aid package tracking.
- Public campaign reporting.
- Cardano Preprod wallet integration.
- Eternl wallet transaction signing.
- Cardano transaction anchoring.
- Koios Preprod transaction verification.
- Public donor verification interface.
- Five verification outcome states.
- Snapshot inspection and live-versus-anchored comparison.
- Campaign verification badges.
- Accessibility and responsive UX improvements.

The first Cardano anchor has been independently verified.

Existing regression suite: 37 tests passing, with lint and production build passing at the last checkpoint.

## 3. Your Mission

Investigate and prototype how Midnight can add privacy-preserving beneficiary verification.

Potential use case:

An NGO needs to demonstrate that aid was distributed to eligible beneficiaries without publicly exposing:

- Beneficiary names.
- National identity numbers.
- Phone numbers.
- Addresses.
- Sensitive eligibility information.

A donor or auditor should be able to verify that the distribution followed defined eligibility rules without accessing individual beneficiary records.

## 4. Important Architecture Decision

Keep the responsibilities separate:

**Cardano**
- Public campaign report integrity.
- Financial report anchoring.
- Publicly verifiable transaction references.

**Midnight**
- Privacy-preserving beneficiary eligibility verification.
- Selective disclosure.
- Zero-knowledge or other privacy-preserving proofs, where supported.

Do not migrate or replace the existing Cardano implementation.

## 5. Development Tasks

### Phase A: Repository Audit

Before changing anything:

1. Inspect the entire existing project architecture.
2. Identify the current Cardano integration.
3. Inspect database tables and beneficiary-related data.
4. Identify sensitive information and existing privacy protections.
5. Inspect existing tests and development scripts.
6. Identify where a Midnight integration could fit.

Produce a concise architecture assessment.

### Phase B: Midnight Technical Research

Investigate the current official Midnight developer documentation.

Understand:

- Midnight architecture.
- Compact smart contract language.
- Private and public state.
- Proof generation and verification.
- Wallet integration.
- Development environment.
- Current testnet availability and deployment workflow.

Use official documentation and verify that APIs and SDK versions are current.

Do not invent SDK methods or assume outdated tutorials still work.

### Phase C: Privacy Proof Design

Design one realistic beneficiary eligibility verification scenario.

Example:

An NGO distributes emergency food packages.

The platform should demonstrate that a beneficiary satisfies predefined eligibility conditions without revealing their personal identity or private records.

Document:

1. Private inputs.
2. Public inputs.
3. Verification conditions.
4. What information is revealed.
5. What information remains private.
6. Who generates the proof.
7. Who verifies the proof.
8. Potential privacy leaks and limitations.

### Phase D: Prototype

Build a small, isolated Midnight prototype using the officially supported development environment.

Requirements:

- Use synthetic beneficiary data only.
- Never use actual beneficiary information.
- Demonstrate the privacy-preserving verification concept.
- Demonstrate successful and unsuccessful eligibility cases.
- Include meaningful tests.
- Keep the prototype separate from the production application.
- Do not submit real transactions or spend real funds.

If the Midnight environment or tooling prevents implementation, document the blocker and produce a technically accurate prototype design instead. Do not fake blockchain verification.

### Phase E: Integration Proposal

Explain how the prototype could eventually integrate with DisasterFund.

Include:

- Proposed frontend flow.
- Backend responsibilities.
- Database changes, if necessary.
- Smart contract responsibilities.
- Proof verification workflow.
- Security considerations.
- Cost and performance considerations.

Do not implement production integration in this milestone.

## 6. Strict Development Rules

- Preserve all existing working functionality.
- Do not modify the verified Cardano anchor.
- Do not create unnecessary database migrations.
- Do not introduce breaking changes.
- Do not expose private beneficiary information.
- Do not submit unnecessary blockchain transactions.
- Do not add fake blockchain or proof verification.
- Do not use fabricated success states.
- Keep changes isolated and maintainable.

## 7. Final Deliverables

At completion, provide:

1. Repository architecture findings.
2. Midnight technology research with official references.
3. Privacy-proof architecture diagram.
4. Working prototype, if technically feasible.
5. Automated test results.
6. Security and privacy assessment.
7. Integration roadmap.
8. List of completed work and remaining blockers.

Work incrementally. Explain important technical decisions in simple language because this is our first hands-on Midnight development experience.

**Start with Phase A. Do not jump directly into coding.**