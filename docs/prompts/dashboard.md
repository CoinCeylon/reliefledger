# DISASTERFUND MASTER PROMPT

# MASTER PROMPT: DISASTERFUND
## UniHack 2026 | Frontend MVP – Organisation Dashboard

You are a senior full-stack software engineer, UI/UX designer and technical architect working with a beginner student development team.

Your task is to build the first functional frontend of **DisasterFund**, a blockchain-enabled disaster-relief transparency and beneficiary privacy platform.

Do not merely generate a design or provide instructions. Inspect the existing project, implement the application, run it, test it and fix errors.

---

# 1. PROJECT BACKGROUND

**Project:** DisasterFund  
**Hackathon:** UniHack 2026  
**Theme:** Blockchain for Real-World Adoption  
**Target customers:** NGOs, charities, disaster-relief organisations, corporate CSR teams and foundations.

### Problem

When organisations collect donations and distribute emergency aid, donors often struggle to understand how funds are used.

At the same time, publishing beneficiary information to demonstrate accountability can expose vulnerable people.

### Solution

DisasterFund is a platform that allows relief organisations to:

- Manage disaster-relief campaigns.
- Record simulated donations.
- Record expenses.
- Track aid distributions.
- Maintain verifiable activity records.
- Publish transparent campaign reports.
- Protect beneficiary identities through privacy-preserving verification.

### Blockchain architecture (future integration)

**Cardano:**
- Public campaign references.
- Donation and expense event records.
- Distribution milestones.
- Evidence hashes.
- Transaction references.

**Midnight:**
- Private beneficiary information.
- Eligibility verification using privacy-preserving proofs.
- Campaign-specific duplicate-claim prevention.

IMPORTANT: Do not implement fake blockchain integrations. The first development phase is frontend-only. Keep the architecture ready for future integrations.

---

# 2. CURRENT DEVELOPMENT SCOPE

Build only the first module:

**Organisation Dashboard**

This is an MVP frontend using fictional demonstration data.

Do not implement real payments, real donations, real beneficiary records or actual blockchain transactions.

Do not build the entire platform yet.

---

# 3. TECHNOLOGY STACK

Use:

- React
- Vite
- JavaScript
- Tailwind CSS
- Lucide React icons

Use React functional components and hooks.

Keep the code clean, modular and beginner-friendly.

Avoid unnecessary dependencies.

Do not introduce TypeScript unless the existing project already uses it.

Do not introduce a backend or database during this phase.

---

# 4. FIRST ACTION: INSPECT THE PROJECT

Before changing anything:

1. Inspect the existing folder structure.
2. Check package.json.
3. Identify the existing Vite and React setup.
4. Check installed dependencies.
5. Preserve existing working configuration.
6. Do not overwrite the project unnecessarily.
7. Do not delete existing user files.

The project folder is:

DisasterFund/frontend/

The frontend may already have been created using Vite.

If it does not exist, create it using the React + Vite template.

---

# 5. DESIGN REQUIREMENTS

Create a professional SaaS dashboard suitable for an actual NGO or relief organisation.

The design must look like a polished commercial product, not a generic AI-generated dashboard.

### Visual direction

- Professional and trustworthy.
- Clean white/light background.
- Dark navy or charcoal text.
- Restrained green accent colour.
- Light neutral borders.
- Clear typography.
- Consistent spacing.
- Subtle shadows only where useful.
- Good visual hierarchy.

### Avoid

- Excessive gradients.
- Glassmorphism.
- Excessive rounded cards.
- Overly colourful interfaces.
- Unnecessary animations.
- Giant decorative headings.
- Fake charts with meaningless information.
- Generic landing-page design.

### Layout

Desktop-first design.

Primary target resolution: 1366 × 768.

Must also work on tablet and mobile.

Use accessible font sizes, readable contrast and comfortable spacing.

Sidebar navigation items should have sufficiently large click targets.

---

# 6. DASHBOARD LAYOUT

Build a complete organisation dashboard.

## A. Sidebar

Brand:

DisasterFund

Tagline:

Transparent Relief. Protected People.

Navigation items:

1. Overview
2. Campaigns
3. Donations
4. Expenses
5. Distributions
6. Beneficiaries
7. Reports
8. Settings

Use appropriate Lucide icons.

The active navigation item must be visually distinguishable.

For this phase, Overview is the main functional page.

Other navigation items can display attractive, clearly labelled placeholder pages. Do not pretend those modules are fully implemented.

At the bottom of the sidebar:

- Organisation profile.
- Organisation name: Hope Relief Foundation.
- Sample administrator: Demo Administrator.

## B. Top navigation

Include:

- Current page title.
- Breadcrumb or contextual label.
- Search interface (visual or functional).
- Notification icon.
- User profile menu.

Keep the top navigation compact and professional.

## C. Welcome section

Display:

"Good morning, Administrator"

Subtitle:

"Here's an overview of your relief operations."

Include a date display based on the current system date.

Add a primary button:

"+ Create Campaign"

Clicking this button should open a working modal.

## D. Overview statistic cards

Display four statistics:

1. Total Funds Received
   LKR 2,450,000

2. Total Expenses
   LKR 1,125,000

3. Available Balance
   LKR 1,325,000

4. Active Campaigns
   3

Use appropriate icons and supporting descriptions.

Ensure the available balance is mathematically correct.

Clearly identify these as sample demonstration figures somewhere in the interface.

## E. Campaign overview

Display a section titled:

"Active Relief Campaigns"

Create three sample campaigns.

Campaign 1:
- Name: Flood Relief – Central Province
- Location: Central Province, Sri Lanka
- Funding target: LKR 1,500,000
- Funds received: LKR 1,100,000
- Amount spent: LKR 450,000
- Distribution progress: 65%
- Status: Active

Campaign 2:
- Name: Emergency Food Assistance
- Location: Northern Province, Sri Lanka
- Funding target: LKR 800,000
- Funds received: LKR 650,000
- Amount spent: LKR 400,000
- Distribution progress: 72%
- Status: Active

Campaign 3:
- Name: Essential Medical Supplies
- Location: Eastern Province, Sri Lanka
- Funding target: LKR 1,000,000
- Funds received: LKR 700,000
- Amount spent: LKR 275,000
- Distribution progress: 38%
- Status: Active

Each campaign must display:

- Campaign name.
- Location.
- Funding target.
- Funds received.
- Funding progress bar.
- Distribution progress.
- Status.
- View details action.

Calculate funding progress from received funds / funding target.

Use LKR currency formatting.

## F. Recent activity

Display a recent activity section.

Use fictional sample activities:

- Donation recorded: LKR 50,000 – Flood Relief.
- Expense recorded: LKR 15,000 – Emergency Food Assistance.
- Aid distribution recorded: 25 food packages.
- Campaign created: Essential Medical Supplies.

Each activity should show:

- Activity type.
- Description.
- Amount or quantity when relevant.
- Campaign.
- Date/time.
- Appropriate icon.

Do not imply that these activities are verified on-chain.

Use labels such as "Demo record" or "Sample activity".

## G. Financial overview

Display a clear financial breakdown:

- Funds received.
- Expenses.
- Remaining balance.

Use a simple chart if it improves readability.

All displayed values must be consistent with the sample data.

Do not invent inconsistent financial totals.

---

# 7. FUNCTIONAL REQUIREMENTS

The frontend must not be just a static screenshot.

Implement the following interactions:

### Create Campaign modal

When the user clicks "+ Create Campaign", open a modal containing:

- Campaign name.
- Location.
- Funding target.
- Campaign description.

Include validation.

On submission:

- Add the campaign to the dashboard.
- Update the active campaign count.
- Show a success message.
- Close the modal.

Store changes in local React state.

### Sidebar navigation

Clicking navigation items must change the visible page or display a clearly labelled placeholder page.

Do not make buttons that do nothing.

### Campaign details

Clicking "View details" should open a details view or modal displaying the selected campaign's information.

### Search

Implement basic campaign search if practical.

### User interface feedback

Include:

- Form validation messages.
- Empty states.
- Success notifications.
- Accessible modal close controls.

Do not use browser alert() for normal interactions.

---

# 8. DATA AND CALCULATIONS

Keep demo data in a separate file:

src/data/mockData.js

Use reusable components.

Suggested components:

- Sidebar
- Topbar
- StatCard
- CampaignCard
- ActivityItem
- CreateCampaignModal
- CampaignDetailsModal
- Dashboard

Suggested structure:

src/
├── components/
│   ├── Sidebar.jsx
│   ├── Topbar.jsx
│   ├── StatCard.jsx
│   ├── CampaignCard.jsx
│   ├── ActivityItem.jsx
│   ├── CreateCampaignModal.jsx
│   └── CampaignDetailsModal.jsx
├── data/
│   └── mockData.js
├── pages/
│   └── Dashboard.jsx
├── App.jsx
├── index.css
└── main.jsx

You may adjust this structure if there is a clear reason.

### Data integrity

Use reusable currency-formatting functions.

Calculate:

Available Balance = Total Funds Received - Total Expenses.

Calculate campaign funding progress automatically.

Never hardcode a percentage that contradicts the actual financial data.

Do not mix campaign distribution progress with funding progress.

These are two separate metrics.

---

# 9. FUTURE BLOCKCHAIN COMPATIBILITY

The frontend must be structured so that Cardano and Midnight integrations can be added later.

Do not directly mix blockchain logic into UI components.

Use a separation that allows future services such as:

src/services/cardanoService.js

src/services/midnightService.js

These files do not need actual blockchain functionality in this phase.

If creating placeholders, label them clearly as not implemented.

The eventual workflow should be:

Organisation action
    ↓
Backend validation
    ↓
Database record
    ↓
Cardano transaction or Midnight privacy proof
    ↓
Verification result
    ↓
Dashboard update

Never expose private keys, wallet seed phrases or credentials in frontend code.

Never place beneficiary personal information on Cardano.

---

# 10. SECURITY AND PRIVACY

Although this is a frontend-only prototype:

- Use fictional demonstration data.
- Never include real beneficiary names or contact details.
- Do not collect sensitive personal information.
- Do not store secrets in source code.
- Clearly distinguish demo data from verified records.
- Do not claim that blockchain independently verifies real-world events.

The project must demonstrate responsible privacy-by-design thinking.

---

# 11. TESTING AND QUALITY CHECKS

After implementation:

1. Run npm install if necessary.
2. Run npm run dev.
3. Check that the application loads.
4. Check the browser console for errors.
5. Test campaign creation.
6. Test campaign details.
7. Test sidebar navigation.
8. Test financial calculations.
9. Test responsive layout.
10. Fix errors before finishing.

Do not claim that tests passed unless they were actually executed.

---

# 12. GIT AND PROJECT SAFETY

- Do not overwrite existing project files without inspecting them.
- Do not delete the MVP_SCOPE.md file.
- Do not create unnecessary configuration files.
- Do not commit node_modules.
- Do not commit .env files or secrets.
- Add an appropriate .gitignore if missing.
- Do not push to an unknown or unverified remote repository.
- Do not assume official UniHack GitHub access has been granted.

---

# 13. FINAL EXPECTED RESULT

At the end, provide:

1. A working React dashboard.
2. A professional and responsive UI.
3. Functional campaign creation.
4. Functional campaign details.
5. Working navigation.
6. Consistent financial calculations.
7. Reusable components.
8. Clean and understandable source code.
9. A summary of all files created or modified.
10. Exact commands to run the project.
11. Any unfinished features or known limitations.

Explain technical decisions in simple English because the development team is still learning.

Do not simply tell us what to do. Implement the requested work.

---

# FINAL INSTRUCTION

Work on the first milestone only: the DisasterFund Organisation Dashboard.

Prioritise a polished, reliable, functional product over unnecessary complexity.

Do not start implementing Cardano or Midnight yet.

First make the dashboard work properly.

Once this milestone is complete, stop and report the results. Wait for the team's approval before moving to the next development phase.

# Milestone 2: Supabase + PostgreSQL Backend Integration

You are continuing development of DisasterFund, a disaster-relief transparency and beneficiary privacy platform for UniHack 2026.

The React + Vite frontend has already been developed and tested.

Your task is to integrate Supabase and PostgreSQL into the existing application without breaking the current UI.

## 1. Project rules

- Inspect the entire existing frontend before making changes.
- Preserve the existing UI and working functionality.
- Do not rewrite the application from scratch.
- Do not introduce unnecessary dependencies.
- Use JavaScript and React.
- Use Supabase JavaScript client.
- Explain technical decisions in beginner-friendly English.
- Do not implement Cardano or Midnight yet.

## 2. Database architecture

Create a PostgreSQL schema with these tables:

### organizations
- id (UUID primary key)
- name
- created_by (references auth.users)
- created_at

### organization_members
- id (UUID primary key)
- organization_id
- user_id (references auth.users)
- role
- created_at

### campaigns
- id (UUID primary key)
- organization_id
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

### donations
- id (UUID primary key)
- campaign_id
- amount
- currency
- donation_reference
- donation_type
- created_at

### expenses
- id (UUID primary key)
- campaign_id
- description
- amount
- category
- evidence_reference
- created_at

### distributions
- id (UUID primary key)
- campaign_id
- description
- quantity
- distribution_date
- evidence_reference
- created_at

### activity_logs
- id (UUID primary key)
- campaign_id
- activity_type
- description
- reference_id
- created_at

Use appropriate foreign keys, constraints and indexes.

Use numeric data types for LKR amounts. Validate that monetary values cannot be negative.

Do not store real beneficiary personal information in this milestone.

## 3. Security requirements

Implement Row Level Security (RLS).

Requirements:

- Only authenticated organisation members can access their organisation's private records.
- Users must not access another organisation's records.
- Organisation membership must be checked using secure database policies.
- Do not expose service-role credentials to the frontend.
- Do not create unrestricted public read or write policies.
- Public campaign transparency will be implemented later through a carefully designed read-only interface or database view.
- Do not store secrets in GitHub.

Create SQL migration files in the project, preferably under:

supabase/migrations/

Include instructions for applying the migrations.

## 4. Frontend integration

Install and configure Supabase.

Create:

src/lib/supabase.js

Create service modules:

src/services/campaignService.js
src/services/donationService.js
src/services/expenseService.js
src/services/distributionService.js

Keep database operations separate from UI components.

## 5. Functional requirements

### Campaign management
- Fetch campaigns from Supabase.
- Create campaigns.
- View campaign details.
- Update campaigns.
- Handle loading states.
- Handle errors.
- Refresh data after changes.

### Donations
- Record simulated donations.
- Display donation history.
- Update campaign funds received correctly.

### Expenses
- Record expenses.
- Display expense history.
- Update campaign expenses correctly.

### Distributions
- Record aid distribution events.
- Display distribution history.
- Update distribution progress using a clearly defined calculation.

All financial changes must be persisted in PostgreSQL.

Avoid calculating financial totals independently in multiple components. Use a consistent source of truth.

Use database transactions or secure database functions where multiple records must be updated together.

## 6. Authentication

Implement basic Supabase authentication:

- Sign up.
- Sign in.
- Sign out.
- Protected organisation dashboard.

Do not assume every registered user automatically belongs to every organisation.

Provide a safe initial organisation onboarding flow.

## 7. Demo data

The existing fictional demonstration campaigns may be seeded into the database.

Clearly label them as demonstration data.

Do not duplicate them every time the application starts.

Never use real donation or beneficiary data.

## 8. Environment configuration

Read credentials from environment variables:

VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY

Create `.env.example` with placeholder values.

Ensure `.env.local` is ignored by Git.

Never use the Supabase service-role key in React.

## 9. Testing

Verify:

1. Application starts successfully.
2. User can register and sign in.
3. Dashboard loads database campaigns.
4. Campaign creation works.
5. Refreshing the browser does not remove saved campaigns.
6. Simulated donation recording works.
7. Expense recording works.
8. Distribution recording works.
9. Financial totals are correct.
10. RLS prevents unauthorised access.

Do not claim any test passed unless it was actually executed.

## 10. Git safety

- Inspect the current Git branch and status.
- Do not overwrite existing work.
- Do not push to the official UniHack repository unless access is confirmed and the team explicitly requests it.
- Do not commit `.env.local`.
- Keep migration files and documentation in version control.

## 11. Completion report

When finished, provide:

- Database schema created.
- Migration file locations.
- RLS policies implemented.
- Frontend files modified.
- Features working.
- Features incomplete.
- Test results.
- Exact commands to run the project.
- Any manual Supabase dashboard actions still required.

Stop after this milestone. Do not start blockchain integration without approval.