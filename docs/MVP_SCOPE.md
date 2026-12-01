
# DisasterFund - MVP Scope

## 1. Problem
Donors and organisations often lack a simple way to verify how disaster-relief funds are used. At the same time, publishing beneficiary information can expose vulnerable people.

## 2. Solution
DisasterFund is a transparency and privacy platform for disaster-relief organisations.

It allows organisations to record relief campaigns, funds received, expenses and aid distributions while protecting beneficiary identities.

## 3. Target users
- NGOs and charities
- Corporate CSR departments
- Disaster-relief organisations
- Donors

## 4. Core features

### Organisation dashboard
- Create a relief campaign
- Set a funding target
- Record simulated donations
- Record expenses
- Record aid distributions
- Attach evidence

### Public transparency page
- Display campaign information
- Display funds received and expenses
- Display remaining funds
- Display distribution progress
- Display verifiable blockchain references

### Private beneficiary verification
- Register beneficiary information privately
- Verify eligibility using a privacy-preserving proof
- Prevent duplicate claims within a campaign

## 5. Blockchain architecture

### Cardano
- Record campaign references
- Record important campaign events
- Store evidence hashes and transaction references

### Midnight
- Protect beneficiary information
- Demonstrate eligibility verification without exposing private details
- Demonstrate campaign-specific duplicate-claim prevention

## 6. Privacy and security rules
- Never publish beneficiary names, phone numbers or addresses.
- Never put private documents on the blockchain.
- Use fictional data for the prototype.
- Do not use real donations or real money.
- Blockchain records represent submitted evidence, not independently verified physical deliveries.

## 7. MVP success criteria
A user should be able to:
1. Create a relief campaign.
2. Record a simulated donation.
3. Record an expense.
4. Record an aid distribution.
5. View the campaign's public transparency page.
6. Verify a privacy-preserving beneficiary eligibility proof.
7. Inspect at least one real Cardano testnet record.
