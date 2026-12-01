# DisasterFund
## Project Plan and Technical Roadmap

**Event:** UniHack 2026  
**Theme:** Blockchain for Real-World Adoption  
**Project type:** Blockchain-enabled SaaS platform  
**Status:** Development in progress  
**Version:** 1.0

---

# 1. Project Overview

## 1.1 Project name

**DisasterFund**

### Tagline
Transparent Relief. Protected People.

## 1.2 Vision

Build a trusted disaster-relief management and transparency platform that allows organisations to manage relief operations, donors to verify how funds are used, and beneficiaries to retain control over their private information.

The long-term vision is to develop DisasterFund into a commercially viable SaaS platform for NGOs, charities, corporate CSR departments, foundations and disaster-relief organisations.

## 1.3 Problem Statement

During disaster-relief operations, organisations collect donations, purchase supplies and distribute assistance to affected communities.

However, several problems exist:

1. Donors often struggle to verify how their contributions are used.
2. Relief organisations manage financial and distribution records across disconnected systems.
3. Public reporting can expose sensitive beneficiary information.
4. Duplicate beneficiary claims can create operational difficulties.
5. Organisations need reliable evidence of how funds and resources are distributed.

Existing systems may provide donation management or financial reporting, but transparency and beneficiary privacy are often treated as separate concerns.

## 1.4 Proposed Solution

DisasterFund provides three connected capabilities:

- Organisation management: Manage campaigns, incoming funds, expenses and aid distributions.
- Public transparency: Allow anyone to browse campaigns and inspect their financial and distribution records without creating an account.
- Privacy-preserving verification: Allow authorised organisations to verify beneficiary eligibility without publicly revealing identities.

Blockchain technology provides verifiable records and privacy-preserving proofs where these capabilities offer meaningful advantages.

---

# 2. Product Architecture

DisasterFund will be developed as one web application with separate user experiences and permission levels.

## 2.1 Main website structure

### Public Transparency Portal

Route: `/portal`

Target users:
- General public
- Individual donors
- Corporate donors
- Independent observers

Features:
- Browse active relief campaigns.
- View campaign descriptions and funding targets.
- View funds received and recorded expenses.
- View remaining campaign balances.
- Track aid distribution progress.
- View supporting evidence and verification references.
- Make simulated donations in the hackathon prototype.

Public users do not need DisasterFund accounts to browse campaigns.

### Organisation Dashboard

Route: `/dashboard`

Target users:
- NGO administrators
- Relief coordinators
- Authorised organisation staff

Features:
- Organisation onboarding.
- Campaign creation and management.
- Record incoming donations.
- Record expenses and procurement.
- Record aid distributions.
- Manage beneficiary eligibility.
- Upload or reference supporting evidence.
- Generate campaign reports.
- View financial summaries.

Organisation staff must authenticate before accessing private organisational records.

### Beneficiary Verification

This is a private workflow inside the organisation platform.

For the initial prototype:
- Authorised NGO staff register fictional beneficiary records.
- Staff verify eligibility.
- Private beneficiary information remains outside public blockchain records.
- The platform demonstrates privacy-preserving eligibility verification.
- Campaign-specific identifiers help prevent duplicate claims.

Beneficiaries do not need to create public accounts in the initial MVP.

---

# 3. User Roles and Permissions

| User | Account required | Access |
|---|---|---|
| Public visitor | No | Browse public campaigns |
| Public donor | No DisasterFund account | Simulated contribution |
| NGO administrator | Yes | Full organisation management |
| NGO coordinator | Yes | Assigned operational permissions |
| NGO staff | Yes | Restricted operational permissions |
| Beneficiary | Not initially | Private eligibility verification |
| Public observer | No | View public campaign records |

Important:
- Public users must never access private organisation tables directly.
- NGO staff must only access records belonging to their authorised organisation.
- Beneficiary information must never be published on public pages.
- Public donation transactions and real payment processing are outside the initial prototype scope.

---

# 4. Core Application Workflows

## 4.1 Campaign creation

1. NGO administrator signs in.
2. Administrator creates a relief campaign.
3. Organisation enters campaign name, location, description and funding target.
4. Campaign is saved to PostgreSQL.
5. Campaign receives a unique identifier.
6. Campaign becomes available through the public transparency portal once published.
7. A public campaign reference can eventually be anchored to Cardano.

Example:

Campaign: Flood Relief - Central Province

Funding target: LKR 1,000,000

Goal: 500 emergency food packages.

## 4.2 Public campaign discovery

1. A donor visits DisasterFund.
2. Donor browses active campaigns without registering.
3. Donor selects a campaign.
4. Donor sees its funding target, recorded contributions, expenses and distribution progress.
5. Donor can initiate a simulated contribution.
6. The contribution is recorded in the demonstration environment.

## 4.3 Donation recording

For the hackathon prototype:

- Donations are simulated in LKR.
- The public portal provides a simulated donation interface.
- The application records the contribution.
- The contribution is associated with a specific campaign.
- The organisation dashboard displays the updated amount.
- The public portal displays the updated transparency information.

No real money will be collected.

Future possibilities:
- Bank payment integrations.
- Local payment gateways.
- Cardano ADA donations.
- Corporate donation integrations.

## 4.4 Expense recording

1. Authorised organisation staff record an expense.
2. Staff enter the expense description, category and amount.
3. Supporting evidence can be attached or referenced.
4. The database records the expense.
5. Campaign financial totals are updated.
6. The public portal displays the expense summary and permitted evidence.

## 4.5 Aid distribution

1. Organisation staff create a distribution record.
2. Staff record the type and quantity of aid distributed.
3. The record is associated with a campaign.
4. Supporting evidence is attached or referenced.
5. The distribution record is stored.
6. Public users can view aggregate distribution progress.

## 4.6 Beneficiary verification

1. Authorised NGO staff register a beneficiary privately.
2. The organisation verifies eligibility using its trusted process.
3. The system creates an appropriate private eligibility record or commitment.
4. A privacy-preserving proof can demonstrate that the beneficiary satisfies the campaign's eligibility rules.
5. Campaign-specific nullifiers can help prevent duplicate claims.
6. Public users cannot access the beneficiary's identity or personal details.

The proof establishes a claim about trusted input records. It does not independently establish someone's real-world identity or prove that physical aid was delivered.

---

# 5. Technology Stack

## 5.1 Frontend

- React
- Vite
- JavaScript
- Tailwind CSS
- Lucide React

## 5.2 Backend and database

- Supabase
- PostgreSQL
- Supabase Auth
- Row Level Security
- Supabase Storage where appropriate

## 5.3 Blockchain

### Cardano
- Cardano Preprod testnet
- Mesh SDK
- Cardano wallet integration where required
- Transaction references
- Evidence hashes
- Public campaign event records

### Midnight
- Compact
- Midnight.js
- Local Proof Server
- Midnight test environment
- Privacy-preserving eligibility proofs

## 5.4 Development tools

- Visual Studio Code
- Git
- GitHub
- Node.js
- npm
- Browser developer tools

---

# 6. Database Architecture

The initial PostgreSQL schema should include the following tables.

## 6.1 organisations

Stores organisation information.

Fields:
- id
- name
- created_by
- created_at

## 6.2 organisation_members

Connects authenticated users to organisations.

Fields:
- id
- organisation_id
- user_id
- role
- created_at

## 6.3 campaigns

Stores campaign information.

Fields:
- id
- organisation_id
- name
- location
- description
- funding_target
- funds_received
- total_expenses
- distribution_progress
- status
- created_at
- updated_at

Financial totals should preferably be derived from their underlying transaction records or updated through secure database functions. Avoid inconsistent duplicate sources of truth.

## 6.4 donations

Stores incoming contribution records.

Fields:
- id
- campaign_id
- amount
- currency
- donation_reference
- donation_type
- created_at

For the prototype, donation_type can identify simulated contributions.

## 6.5 expenses

Stores campaign expenses.

Fields:
- id
- campaign_id
- description
- amount
- category
- evidence_reference
- created_at

## 6.6 distributions

Stores aid distribution events.

Fields:
- id
- campaign_id
- description
- quantity
- distribution_date
- evidence_reference
- created_at

## 6.7 beneficiaries

Stores private beneficiary information.

Fields:
- id
- organisation_id
- campaign_id
- private_reference
- eligibility_status
- private_commitment
- created_at

The implementation must use appropriate access restrictions and avoid unnecessary collection of sensitive personal data.

## 6.8 activity_logs

Stores important operational events.

Fields:
- id
- campaign_id
- activity_type
- description
- reference_id
- created_at

## 6.9 Database security

Implement Row Level Security.

Requirements:
- Authenticated users can only access authorised organisation records.
- Organisation membership must be checked securely.
- Public campaign access must be read-only and limited to approved published information.
- Public access must not expose private tables.
- Sensitive beneficiary data must be protected.
- Never expose Supabase service-role credentials in frontend code.

A dedicated public database view or carefully designed backend endpoint should provide approved campaign information.

---

# 7. Blockchain Architecture

Blockchain must provide meaningful functionality rather than simply storing the entire application database on-chain.

## 7.1 Cardano: Public accountability

Cardano will provide tamper-evident references to important campaign events.

Potential records:
- Campaign creation reference.
- Donation batch or contribution event references.
- Expense summary references.
- Distribution milestone references.
- Evidence hashes.
- Campaign closure records.

The application database remains responsible for operational records.

Cardano provides independently verifiable public transaction references.

Do not store confidential information or personal beneficiary data on-chain.

## 7.2 Midnight: Privacy-preserving verification

Midnight will demonstrate that beneficiary eligibility can be verified without revealing the underlying private information.

Potential demonstration:

An organisation defines an eligibility rule.

A beneficiary's private record satisfies that rule.

The application produces a proof that the eligibility condition is satisfied without publicly revealing the beneficiary's personal information.

Campaign-specific nullifiers can help prevent repeated claims without publishing the identity.

## 7.3 Important limitations

- Blockchain cannot independently verify physical deliveries.
- Hashes only demonstrate that data matches a previously committed value.
- ZK proofs establish statements about their inputs, not the truth of unverified real-world information.
- Trustworthy identity and eligibility verification still require authorised processes.
- Evidence collection and trusted organisation attestations remain necessary.

---

# 8. Public Transparency Design

The public portal must provide enough information for meaningful accountability without exposing confidential information.

For each published campaign, show:

- Organisation name.
- Campaign name.
- Campaign location at an appropriate level of detail.
- Funding target.
- Funds received.
- Recorded expenses.
- Remaining balance.
- Distribution progress.
- Campaign status.
- Supporting evidence status.
- Cardano transaction references when available.

Example campaign:

Flood Relief - Central Province

Funding target: LKR 1,000,000

Funds received: LKR 750,000

Expenses recorded: LKR 350,000

Remaining balance: LKR 400,000

Aid packages distributed: 200

All demonstration values must be internally consistent.

Clearly distinguish:
- Organisation-reported information.
- Evidence submitted by the organisation.
- Blockchain-anchored information.
- Independently verified information.

Never label a record independently verified merely because it has a blockchain transaction reference.

---

# 9. UI/UX Requirements

## 9.1 Organisation Dashboard

The existing dashboard is the first completed frontend milestone.

Maintain:
- Professional SaaS appearance.
- Clear sidebar navigation.
- Financial summary cards.
- Campaign management.
- Donation and expense records.
- Distribution tracking.
- Responsive layouts.

## 9.2 Public Transparency Portal

Create a separate public experience.

Suggested pages:

- `/portal`
- `/portal/campaigns`
- `/portal/campaigns/:id`
- `/portal/about`
- `/portal/verify`

Design direction:
- Public trust and transparency.
- Simple campaign discovery.
- Clear financial breakdowns.
- Visible evidence and verification status.
- Accessible information for non-technical users.

## 9.3 Visual design

Use:
- White or light neutral backgrounds.
- Navy or charcoal text.
- Restrained green accent colours.
- Consistent typography.
- Clear spacing.
- Large accessible interaction targets.

Avoid:
- Excessive gradients.
- Glassmorphism.
- Unnecessary animations.
- Generic AI-generated dashboard layouts.

---

# 10. Development Milestones

## Milestone 1: Organisation Dashboard

Status: Completed.

Deliverable:
- Working React + Vite dashboard.
- Campaign overview.
- Sample financial records.
- Campaign creation interface.
- Basic navigation.

## Milestone 2: Backend and Database

Status: Next.

Deliverables:
- Supabase project.
- PostgreSQL schema.
- Authentication.
- Organisation onboarding.
- RLS policies.
- Persistent campaign records.
- Donation recording.
- Expense recording.
- Distribution recording.
- Data retrieval.

Success condition:

A campaign created in the dashboard remains saved after refreshing the browser and is correctly stored in PostgreSQL.

## Milestone 3: Public Transparency Portal

Deliverables:
- Public campaign listing.
- Public campaign details.
- Anonymous campaign browsing.
- Simulated LKR donation workflow.
- Public financial summaries.
- Public distribution progress.
- Restricted read-only database access.

Success condition:

A person without a DisasterFund account can browse campaigns and simulate a donation. The donation is recorded and appears in the organisation dashboard.

## Milestone 4: Cardano Integration

Deliverables:
- Preprod testnet setup.
- Campaign event anchoring.
- Transaction references.
- Evidence hash recording.
- Public verification interface.

Success condition:

At least one meaningful campaign event is recorded on Cardano Preprod and can be independently inspected.

## Milestone 5: Midnight Integration

Deliverables:
- Midnight development environment.
- Compact eligibility logic.
- Proof generation.
- Proof verification.
- Campaign-specific duplicate-claim prevention demonstration.

Success condition:

Demonstrate a valid eligibility proof without exposing the underlying private beneficiary information.

## Milestone 6: Integration and Testing

Deliverables:
- Complete public and private workflows.
- Database and blockchain integration.
- Security testing.
- Responsive UI testing.
- Error handling.
- Demo data.
- Final bug fixes.

## Milestone 7: UniHack Submission

Deliverables:
- Public GitHub repository.
- Apache 2.0 licence.
- Complete README.
- Architecture documentation.
- Setup instructions.
- 2–4 minute demonstration video.
- Adoption and business brief.

---

# 11. Startup and Business Model

DisasterFund should be designed as a potential commercial SaaS product.

## 11.1 Target customers

1. NGOs and charities.
2. Corporate CSR departments.
3. Disaster-relief organisations.
4. Foundations and grant providers.
5. Government relief agencies, subject to procurement and regulatory requirements.

## 11.2 Revenue model

Potential revenue sources:

### Organisation subscriptions
Monthly subscriptions based on organisation size and functionality.

### Campaign management
Paid campaign creation or advanced campaign management features.

### Reporting and analytics
Premium financial reporting, transparency reports and impact dashboards.

### Enterprise integrations
Custom integrations and reporting APIs for larger organisations.

### White-label platform
Branded versions for larger charities and foundations.

## 11.3 Possible pricing structure

These are initial pricing hypotheses, not validated market prices.

| Plan | Possible monthly price |
|---|---:|
| Starter | LKR 5,000 |
| Growth | LKR 15,000 |
| Professional | LKR 35,000 |
| Enterprise | Custom |

Actual pricing must be validated through customer interviews and pilot deployments.

## 11.4 Market validation

After the hackathon:

1. Interview 5–10 NGO or CSR representatives.
2. Understand their current donation reporting processes.
3. Identify administrative problems.
4. Determine whether transparency and privacy are significant pain points.
5. Demonstrate DisasterFund.
6. Secure one pilot organisation.
7. Measure actual operational value.
8. Refine pricing based on willingness to pay.

Do not assume customers will pay simply because the product uses blockchain.

---

# 12. Team Responsibilities

For a team of 2–3:

| Role | Responsibility |
|---|---|
| Member 1 | Frontend, UI/UX and public portal |
| Member 2 | Backend, PostgreSQL and authentication |
| Member 3 | Cardano, Midnight and blockchain integration |

For a two-person team, combine frontend and product integration responsibilities, while dividing backend and blockchain work.

All members should understand the complete application workflow and be prepared to explain their contributions during judging.

---

# 13. Security and Development Rules

1. Never use real money in the hackathon prototype.
2. Use fictional beneficiary data.
3. Never commit private keys or seed phrases.
4. Never expose Supabase service-role credentials.
5. Never store beneficiary personal information on Cardano.
6. Never expose private database tables to anonymous users.
7. Enforce organisation-level permissions using RLS.
8. Validate all financial inputs.
9. Prevent negative monetary amounts.
10. Use secure database operations for financial updates.
11. Keep secrets in local environment variables.
12. Clearly label simulated data.
13. Do not claim unverified physical deliveries are independently verified.
14. Keep the application usable without blockchain services where practical.

---

# 14. Definition of a Successful UniHack MVP

The final prototype should demonstrate this complete scenario:

1. An NGO administrator registers and signs in.
2. The administrator creates a disaster-relief campaign.
3. The campaign becomes publicly visible.
4. A public visitor opens the campaign without logging in.
5. The visitor makes a simulated LKR donation.
6. The donation is recorded in PostgreSQL.
7. The organisation dashboard reflects the new donation.
8. The organisation records an expense.
9. The organisation records an aid distribution.
10. The public portal reflects the updated financial and distribution records.
11. A campaign event is anchored to Cardano Preprod.
12. A beneficiary eligibility proof is demonstrated using Midnight without exposing private information.

The application must clearly identify which actions are simulated, which records are organisation-reported and which have blockchain evidence.

---

# 15. Project Priorities

When development time is limited, follow this order:

**Priority 1:** Complete organisation dashboard and persistent backend.

**Priority 2:** Complete public campaign discovery and simulated donation workflow.

**Priority 3:** Implement a meaningful Cardano Preprod integration.

**Priority 4:** Demonstrate one working Midnight privacy use case.

**Priority 5:** Polish the application, test the complete workflow and prepare the pitch.

Do not sacrifice a working end-to-end application for unnecessary technical complexity.

---

# 16. Current Project Status

| Component | Status |
|---|---|
| Project idea | Confirmed |
| Product architecture | Confirmed |
| Organisation dashboard | Created |
| Local frontend | Available |
| GitHub repository | Available |
| Supabase project | Created |
| Supabase credentials | Obtained |
| Local environment configuration | Created |
| PostgreSQL schema | Pending |
| Authentication | Pending |
| Public portal | Pending |
| Simulated donation workflow | Pending |
| Cardano integration | Pending |
| Midnight integration | Pending |
| Final demo | Pending |

## Confirmed architectural decisions

- One website with separate public portal and NGO dashboard.
- Public users can browse without an account.
- Organisation staff require authentication.
- Hackathon donations use simulated LKR.
- Cardano Preprod is used for blockchain demonstration.
- NGO staff register beneficiaries privately.
- Midnight demonstrates privacy-preserving eligibility verification.
- No real money or real beneficiary information is used.

---

# 17. Final Product Vision

DisasterFund is not simply a donation website.

It is a disaster-relief operations and accountability platform that connects:

- The organisations managing relief.
- The public funding relief operations.
- The beneficiaries receiving assistance.

Its core value is combining operational management, transparent financial reporting and privacy-preserving verification.

**The long-term goal is to make disaster-relief operations easier to manage, easier to audit and safer for the people receiving help.**