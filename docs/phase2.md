# DISASTERFUND MASTER PROMPT
## Milestone 2: Supabase + PostgreSQL Backend Integration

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