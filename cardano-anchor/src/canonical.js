// Turns a database record into a fixed, repeatable "fingerprint" (SHA-256 hash).
//
// The same record must ALWAYS give the same hash, otherwise verification would
// fail for honest data. So we:
//   * pick an exact list of fields per record type,
//   * format money and dates in one fixed way,
//   * sort the keys before hashing.
// If you add a field here later, bump `v` so old anchors can still be verified.

import { createHash } from 'node:crypto';

export const RECORD_TYPES = {
  donation: { table: 'donations' },
  expense: { table: 'expenses' },
  distribution: { table: 'distributions' },
};

const money = (value) => Number(value).toFixed(2);
const isoTime = (value) => new Date(value).toISOString();
const textOrNull = (value) => (value === undefined || value === null ? null : String(value));

export function buildPayload(recordType, row) {
  if (!RECORD_TYPES[recordType]) {
    throw new Error(`Unsupported record type: ${recordType}`);
  }
  if (!row || !row.id || !row.campaign_id) {
    throw new Error('Record is missing id or campaign_id.');
  }

  const base = { v: 1, type: recordType, id: row.id, campaign_id: row.campaign_id };

  switch (recordType) {
    case 'donation':
      return {
        ...base,
        amount: money(row.amount),
        currency: textOrNull(row.currency),
        reference: textOrNull(row.donation_reference),
        donation_type: textOrNull(row.donation_type),
        created_at: isoTime(row.created_at),
      };
    case 'expense':
      return {
        ...base,
        amount: money(row.amount),
        category: textOrNull(row.category),
        description: textOrNull(row.description),
        created_at: isoTime(row.created_at),
      };
    case 'distribution':
      return {
        ...base,
        quantity: money(row.quantity),
        description: textOrNull(row.description),
        distribution_date: textOrNull(row.distribution_date),
        created_at: isoTime(row.created_at),
      };
    default:
      throw new Error(`Unsupported record type: ${recordType}`);
  }
}

// JSON with keys in sorted order, so key order can never change the hash.
export function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashPayload(payload) {
  return createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}

// Cardano metadata strings are limited to 64 bytes each. Every value below fits:
// uuid = 36 chars, sha-256 hex = exactly 64 chars.
export function buildChainMetadata(recordType, row, payloadHash) {
  return {
    app: 'DisasterFund',
    v: 1,
    type: recordType,
    campaign: row.campaign_id,
    record: row.id,
    hash: payloadHash,
  };
}
