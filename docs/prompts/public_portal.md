# DisasterFund: Public Transparency Portal Implementation

## 1. Project context

We are continuing development of DisasterFund, a disaster-relief operations and financial transparency platform.

The existing project is a React + Vite + JavaScript + Tailwind CSS application connected to Supabase PostgreSQL and Supabase Auth.

The NGO dashboard is already implemented and working.

Backend integration has been tested successfully:

- Supabase connection works.
- Organisation registration and authentication work.
- Campaign creation persists after browser refresh.
- Donations and expenses persist.
- Financial calculations update correctly.
- Logged-out users cannot access private NGO records.
- Supabase RLS has been tested.

**Your task is to build the public donor and transparency portal inside the existing application.**

Do not create a separate application.

## 2. Critical rules

Before modifying anything:

1. Inspect the complete existing project structure.
2. Understand the existing dashboard, routing, components, styling and Supabase integration.
3. Inspect the actual database schema, views, policies and existing queries.
4. Identify the current authenticated and unauthenticated application flows.
5. Reuse existing components and infrastructure where appropriate.

Preserve all existing working NGO dashboard functionality.

Do not rewrite the authentication system, database schema or dashboard just to simplify implementation.

Do not create duplicate Supabase clients.

Do not introduce another frontend framework.

Do not use mock data as a substitute for real Supabase data.

If a required database object or security policy is missing, explain the gap and implement the safest compatible solution.

Never expose Supabase service_role credentials in frontend code.

## 3. Product architecture

One application with two separate experiences:

### Public portal

Route: `/portal`

Accessible without a DisasterFund account.

Visitors can:
- Browse published relief campaigns.
- Open campaign details.
- View permitted financial information.
- Inspect available evidence.
- Make simulated LKR donations.

### NGO dashboard

Route: `/dashboard`

Existing authenticated experience.

NGO staff can:
- Manage their campaigns.
- Record donations and expenses.
- Manage aid distributions.
- Access private operational records.

Preserve the existing authentication and routing behaviour.

## 4. Visual design direction

Create a modern, premium, trustworthy humanitarian technology product.

Design references:
- High-quality fintech applications.
- Modern nonprofit fundraising platforms.
- Professional SaaS dashboards.

Visual identity:
- Deep navy as the primary text and navigation colour.
- Warm off-white or very light neutral backgrounds.
- Emerald green for positive financial and progress indicators.
- Subtle borders and restrained shadows.
- Clean typography with excellent readability.
- Consistent spacing and alignment.

Avoid:
- Excessive gradients.
- Glassmorphism.
- Overly rounded cards everywhere.
- Excessive animations.
- Generic AI-generated landing page layouts.
- Unnecessary decorative elements.

Use existing project fonts and design tokens where practical. Maintain consistent branding with the existing dashboard.

Design for desktop first while remaining fully responsive.

Interactive elements should have comfortable touch targets, ideally at least 48px high.

## 5. Public portal pages

### A. Public homepage: `/portal`

Create a professional landing page containing:

**Navigation**
- DisasterFund logo/name.
- Campaigns.
- How It Works.
- Transparency.
- NGO Sign In button.

**Hero section**
- Clear headline explaining transparent disaster relief.
- Short explanation of how the platform works.
- Primary CTA: Explore Campaigns.
- Secondary CTA: How Transparency Works.
- Relevant humanitarian campaign image.

**Impact summary**
Display platform-wide figures only when they can be calculated accurately from permitted data.

Examples:
- Active campaigns.
- Total reported donations.
- Total reported distributions.

Never invent statistics.

**Featured campaigns**
Show published campaigns retrieved from Supabase.

**How it works**
Explain:
1. NGOs publish relief campaigns.
2. Supporters contribute.
3. NGOs report expenses and distributions.
4. Public records and evidence improve transparency.

**Trust and transparency section**
Explain the difference between:
- Organisation-reported information.
- Evidence submitted by the organisation.
- Blockchain-anchored records.
- Independently verified information.

Do not imply that blockchain automatically verifies real-world activities.

**Footer**
Include About, Contact, Transparency, Privacy and NGO Login links.

### B. Campaign listing: `/portal/campaigns`

Display published campaigns from Supabase.

Include:
- Campaign image.
- Campaign title.
- Location.
- Short description.
- Funding target.
- Reported funds received.
- Funding progress.
- Campaign status.
- View Details button.

Include search and useful filtering if practical.

Only show campaigns explicitly published and approved for public display.

### C. Campaign details: `/portal/campaigns/:id`

This is a critical page.

Display:

**Campaign overview**
- Campaign title.
- Main image.
- Location.
- Organisation name.
- Campaign description.
- Campaign status.
- Start and end dates where available.

**Financial transparency**
- Funding target.
- Reported donations received.
- Reported expenses.
- Reported remaining balance.
- Funding progress.

**Aid distribution**
- Reported aid packages or units distributed.
- Distribution progress.
- Relevant public updates.

**Evidence**
Display only evidence explicitly approved for public access.

Examples:
- Receipts.
- Reports.
- Public photographs.
- Supporting documents.
- Blockchain transaction references.

Do not expose private beneficiary information, internal notes or confidential documents.

Clearly label the status of each record.

### D. Simulated donation flow

A visitor should be able to support a campaign without creating a DisasterFund account.

Create a clean donation interface:

- Preset amounts: LKR 500, 1,000, 2,500, 5,000.
- Custom amount input.
- Campaign summary.
- Clear simulated payment notice.
- Confirm simulated donation button.

After confirmation:
- Validate the amount.
- Create a donation record using a secure backend operation.
- Update the campaign's reported donation total.
- Show a success confirmation and donation reference.
- Ensure the NGO dashboard reflects the donation.

This is a hackathon prototype.

Do not integrate real payment processing.
Do not request bank card details.
Do not represent a simulated donation as real money received.

Use a secure Supabase RPC or Edge Function if needed. Do not allow arbitrary anonymous direct writes to financial tables.

Validate campaign status, amount, permitted fields and duplicate submissions on the backend.

## 6. Supabase security requirements

This section is mandatory.

Public users must never have unrestricted access to private NGO tables.

Use an appropriately secured public view, backend endpoint or RPC that exposes only explicitly permitted campaign information.

For authenticated NGO users:
- Preserve organisation-level access restrictions.
- Preserve existing RLS policies.
- Ensure users can access only records belonging to their organisation.

For public users:
- Only published campaigns should be visible.
- Only explicitly public financial information should be accessible.
- Beneficiary information must remain private.
- Internal organisation records must remain private.
- Evidence must be explicitly approved for public display.

Never disable RLS to make the frontend work.

Never use a service_role key in browser code.

Before finishing, review all relevant RLS policies and public database objects for unintended data exposure.

## 7. Financial consistency

Use the database as the source of truth.

Do not calculate financial totals using arbitrary frontend sample data.

For each campaign:

Remaining balance = Reported donations received - Reported expenses.

Funding progress = Reported donations received / Funding target × 100.

Handle:
- Zero funding targets.
- Missing values.
- Decimal values.
- Invalid negative amounts.
- Campaigns with no donations or expenses.

Use consistent LKR formatting.

Avoid floating-point calculation errors in financial operations.

Ensure dashboard and portal figures are consistent.

## 8. Blockchain readiness

Do not implement Cardano or Midnight in this task.

However, design the portal so that future integration can display:

- Cardano transaction references.
- Evidence hashes.
- Blockchain anchoring status.
- Midnight eligibility verification status.

Do not create fake blockchain transaction references or claim verification has happened.

Use a clear pending/not yet anchored state where appropriate.

## 9. User experience requirements

Implement:
- Loading states.
- Empty states.
- Error states.
- Success feedback.
- Responsive layouts.
- Accessible forms.
- Clear navigation.
- Consistent typography.
- Proper image fallbacks.

Make the application feel production-quality, not like a hackathon template.

## 10. Testing and acceptance criteria

Test the following:

1. Public portal opens without authentication.
2. Published campaigns load from Supabase.
3. Unpublished campaigns remain hidden.
4. Campaign details display the correct financial figures.
5. Simulated donation is recorded successfully.
6. Donation appears in the NGO dashboard.
7. Refreshing the page preserves database records.
8. Unauthenticated users cannot access private dashboard data.
9. Beneficiary information is never exposed publicly.
10. Existing NGO dashboard functionality still works.
11. No secrets are exposed in frontend code.
12. No new browser console errors or failed network requests.

Run the existing build and relevant tests.

Do not claim a test passed unless you actually executed it.

## 11. Completion report

When finished, provide:

1. Files created.
2. Files modified.
3. Routes implemented.
4. Supabase changes made.
5. Security policies added or changed.
6. Tests executed and their actual results.
7. Any remaining issues.
8. Exact steps for manually testing the public portal.

Do not move to Cardano or Midnight integration yet.

**Priority: Build a beautiful, secure, fully functional public transparency portal while preserving the existing working NGO dashboard.**