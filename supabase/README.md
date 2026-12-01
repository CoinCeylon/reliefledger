# DisasterFund — Database Migrations (Milestone 2)

This directory contains the PostgreSQL schema migrations for **DisasterFund** (UniHack 2026).

## Schema Overview

- `organizations`: Multi-tenant organization records created by authenticated users.
- `organization_members`: Role-based membership linking `auth.users` to organizations.
- `campaigns`: Disaster-relief campaigns with financial goals, actual receipts, expenditures, and progress.
- `donations`: Simulated & verifiable donation inflows mapped to campaigns.
- `expenses`: Relief procurement and logistics expense records.
- `distributions`: Field aid packages dispatched to verified local hubs.
- `activity_logs`: Complete audit trail of all relief actions.
- `campaign_evidence`: Explicitly approved public evidence artifacts (receipts, reports, photographs, supporting documents, blockchain references).

## Security & Privacy (Row Level Security)

Row Level Security (RLS) is enabled on all tables:
- Organization members can only view and update records belonging to their organization.
- Cross-tenant data leakage is prevented via non-recursive security definer functions.
- Beneficiary personal identifiable information (PII) is **never** stored in public tables.
- Public Transparency Portal reads/simulated donations use strictly scoped `SECURITY DEFINER` RPCs (`get_public_portal_summary`, `get_public_campaigns`, `get_public_campaign_detail`, `submit_public_simulated_donation`) that expose only `is_published = true` campaigns and `is_public_approved / is_public_evidence = true` evidence.

---

## Instructions to Apply Migrations

### Method 1: Via Supabase Web Dashboard (Recommended)

1. Open your Supabase Project Dashboard: [https://supabase.com/dashboard/project/xjhbfwdikzbxzpthvcjs](https://supabase.com/dashboard/project/xjhbfwdikzbxzpthvcjs)
2. In the left navigation menu, click **SQL Editor**.
3. Click **New Query**.
4. First run [20261201000000_disasterfund_schema.sql](./migrations/20261201000000_disasterfund_schema.sql) (if starting from a fresh project).
5. Next run [20261201153000_public_transparency_portal.sql](./migrations/20261201153000_public_transparency_portal.sql) to add campaign publishing flags, public evidence controls, and the secure Public Portal RPCs.
6. Finally run [20261201214500_fix_rpc_overloads_and_delete.sql](./migrations/20261201214500_fix_rpc_overloads_and_delete.sql) to clean up overloaded RPC signatures and enable organisation-scoped campaign deletion.
7. Click **Run** (or press `Ctrl+Enter`). You will see `Success. No rows returned`.

### Note on Supabase Auth Settings:
In **Authentication -> Providers -> Email**:
- If you wish to allow demo signups without checking an email inbox during development, turn off **Confirm email** (set to disabled).
