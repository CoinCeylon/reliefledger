# reliefledger


Step-by-Step Workflow

1. Switch to the target branch. Ensure you are working on the correct local branch before pulling or making changes:bash
```
git switch <branch-name>
```  
Use code with caution.
(If the branch does not exist locally yet, use git switch -c <branch-name> to create and switch to it).
2. Pull the latest updates. Fetch and merge any remote changes so your local branch is up to date and avoids push rejections:bash
```
git pull origin <branch-name>
``` 
Use code with caution.
(Tip: Using git pull --rebase origin <branch-name> keeps your commit history clean and linear.)
3. Stage and commit your local changes. If you have modified files, add and save them to your local branch:bash
```
git add .
git commit -m "Describe your changes"
``` 
Use code with caution.
4. Push to the remote branch. Upload your local commits to the remote repository:bash
```
git push -u origin <branch-name>
``` 
Use code with caution.
(The -u flag links your local branch to the remote branch, allowing you to use shorter git pull and git push commands in the future.)

To run the application locally:
# 1. Navigate into the frontend folder
cd frontend

# 2. Install dependencies (if not already installed)
npm install

# 3. Run the development server
npm run dev

The application will be live at: http://localhost:3000

Additional Useful Commands:
# Run pure utility and calculation unit tests:
npm test

# Check TypeScript types without emitting code:
npm run lint

# Create an optimized production build:
npm run build

To run the production build:
cd frontend
npm run build
npm run preview


1. The complete DisasterFund platform
Imagine a flood occurs in Sri Lanka. An NGO launches a campaign to provide food packages to affected families.

There are three types of users.










1. NGO / Relief Organisation
Private dashboard
Creates campaigns, records incoming funds, expenses and physical aid distributions.













2. Public / Donors
Public portal
Browse campaigns, contribute funds and track how donations are used.













3. Beneficiaries
Privacy protected
Receive assistance and prove eligibility without exposing personal information publicly.



2. How the actual system works
Let's use one example.

An NGO called Hope Relief Foundation wants to raise LKR 1,000,000 for flood victims.
Step 1. NGO creates a campaign








themnific.com


The coordinator signs in to the private dashboard and creates:
- Campaign: Flood Relief, Central Province
- Target: LKR 1,000,000
- Goal: 500 emergency food packages
- Duration: 30 days
The campaign gets a unique public page.

Step 2. Public donors discover it








blink.new


A donor visits the public website without creating an account.

They can see:
- NGO name and campaign description.
- Funding target and amount raised.
- Planned use of funds.
- Distribution progress.
- Organisation's verification status.
They can contribute without creating a DisasterFund account. A payment provider or supported wallet handles the actual transaction.

Step 3. NGO records incoming funds
The organisation receives donations through supported payment channels.

The platform records the transaction and associates it with the campaign.

During our hackathon prototype, we'll simulate the donation process rather than accept real money.

Step 4. NGO records expenses
Example:
Expense	Amount
Food supplies	LKR 200,000
Transport	LKR 50,000
Medical supplies	LKR 100,000
Total	LKR 350,000

Evidence is attached to support the expense records.

Step 5. NGO records aid distribution
The NGO records that 200 food packages were distributed.

The public can see the distribution count and supporting evidence status, without seeing the recipients' names, phone numbers or addresses.

Step 6. Public verifies the campaign
The public transparency page displays the campaign's financial and distribution history.

Cardano provides tamper-evident public records, while Midnight helps prove beneficiary eligibility without exposing private information.

3. What are we actually building for UniHack?
We should build three connected interfaces, not one dashboard.
DisasterFund product architecture
Public Transparency Portal

No public account required to browse
- Browse campaigns
- Campaign details
- Simulated donation flow
- Financial transparency
- Distribution tracking

Controlled data sharing

Organisation Dashboard

Authenticated NGO coordinators
- Campaign management
- Donation records
- Expense records
- Distribution records
- Reports and evidence

Privacy-preserving verification

Beneficiary Verification

Private identity and eligibility data
- Eligibility registration by authorised staff
- Private verification
- Duplicate-claim prevention
- No public beneficiary identity exposure


Shared infrastructure

PostgreSQL + Supabase + Cardano + Midnight

4. How do we handle accounts?
Not everyone needs an account.
User	Account required?	Permissions
Public donor	No	Browse, contribute, view reports
NGO coordinator	Yes	Manage organisation and campaigns
NGO staff	Yes	Assigned operational permissions
Beneficiary	Not necessarily	Private eligibility verification
Public auditor	No	View public records

For the prototype, we'll use Supabase Auth for NGO staff. Public campaign browsing will use a carefully designed read-only database view. Public users will not get direct access to private organisation tables.

One distinction: browsing can be anonymous, but making a real payment will still require whatever verification the payment provider or bank requires.
5. What needs to change in our development plan?
Your frontend is already built. We do not need to throw it away.

We'll expand it.
Phase	Deliverable	Priority
1	NGO Organisation Dashboard	Created
2	Supabase backend, authentication and private records	Next
3	Public Transparency Portal	Essential
4	Cardano testnet integration	Essential
5	Midnight privacy proof	Essential
6	Complete demonstration and pitch	Final

My recommendation: We should build Phase 2 and Phase 3 before attempting blockchain integration. Otherwise, we risk having blockchain technology without a complete product to demonstrate.
6. One architectural decision before coding
I recommend that DisasterFund has one main website with two separate experiences:
- disasterfund.com/portal for the public.
- disasterfund.com/dashboard for NGO staff.
They share the same backend, but their permissions and information access are different.