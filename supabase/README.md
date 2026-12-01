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

## Security & Privacy (Row Level Security)

Row Level Security (RLS) is enabled on all tables:
- Organization members can only view and update records belonging to their organization.
- Cross-tenant data leakage is prevented via non-recursive security definer functions.
- Beneficiary personal identifiable information (PII) is **never** stored in public tables.

---

## Instructions to Apply Migrations

### Method 1: Via Supabase Web Dashboard (Recommended)

1. Open your Supabase Project Dashboard: [https://supabase.com/dashboard/project/xjhbfwdikzbxzpthvcjs](https://supabase.com/dashboard/project/xjhbfwdikzbxzpthvcjs)
2. In the left navigation menu, click **SQL Editor**.
3. Click **New Query**.
4. Open [20261201000000_disasterfund_schema.sql](./migrations/20261201000000_disasterfund_schema.sql), copy its entire content, and paste it into the SQL Editor.
5. Click **Run** (or press `Ctrl+Enter`).
6. You will see `Success. No rows returned`. All tables, indexes, RLS policies, and stored procedures are now created!

### Note on Supabase Auth Settings:
In **Authentication -> Providers -> Email**:
- If you wish to allow demo signups without checking an email inbox during development, turn off **Confirm email** (set to disabled).
