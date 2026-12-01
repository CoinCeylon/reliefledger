/**
 * DisasterFund — Future Cardano Integration Service (NOT IMPLEMENTED)
 *
 * Phase 1 Scope:
 * This file is an architectural placeholder only. No real Cardano wallet,
 * transaction submission, or testnet API calls exist in this frontend-only MVP.
 *
 * Intended Production Architecture:
 *   Organisation UI action
 *     -> Backend API validation & authentication
 *     -> Database persistence
 *     -> Server-side Cardano transaction builder (Cardano Preprod / Preview testnet)
 *     -> Transaction hash & verification status returned to Dashboard
 *
 * Security & Privacy Rules:
 * - NEVER store private keys, seed phrases, or signing credentials in frontend code.
 * - NEVER write beneficiary names, phone numbers, addresses, or identity documents to Cardano.
 * - Public Cardano metadata is strictly limited to campaign references, donation/expense
 *   summaries, distribution milestones, and SHA-256 evidence hashes.
 */

export interface CardanoAnchorResult {
  implemented: false;
  network: 'unconnected-mvp';
  transactionHash: null;
  message: string;
}

export async function anchorCampaignReference(
  _campaignId: string,
): Promise<CardanoAnchorResult> {
  return {
    implemented: false,
    network: 'unconnected-mvp',
    transactionHash: null,
    message:
      'Cardano integration is not yet implemented. This record currently exists only in local demo state.',
  };
}

export async function recordTransparencyEventHash(
  _eventType: 'donation' | 'expense' | 'distribution',
  _payloadHash: string,
): Promise<CardanoAnchorResult> {
  return {
    implemented: false,
    network: 'unconnected-mvp',
    transactionHash: null,
    message:
      'Cardano event anchoring is scheduled for Phase 2 via backend services.',
  };
}
