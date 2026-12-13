/**
 * Hardcoded Cardano Preprod Koios REST API v1 base URL.
 * Mainnet, Preview, or client-supplied URLs are never permitted.
 */
export const KOIOS_PREPROD_BASE_URL = "https://preprod.koios.rest/api/v1";
export const HEX_64_REGEX = /^[0-9a-f]{64}$/i;

export class KoiosMappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KoiosMappingError";
  }
}

export interface MappedProtocolParameters {
  epoch: number;
  minFeeA: number;
  minFeeB: number;
  maxBlockSize: number;
  maxTxSize: number;
  maxBlockHeaderSize: number;
  keyDeposit: number;
  poolDeposit: number;
  decentralisation: number;
  minPoolCost: string;
  priceMem: number;
  priceStep: number;
  maxTxExMem: string;
  maxTxExSteps: string;
  maxBlockExMem: string;
  maxBlockExSteps: string;
  maxValSize: number;
  collateralPercent: number;
  maxCollateralInputs: number;
  coinsPerUtxoSize: number;
  minFeeRefScriptCostPerByte: number;
}

export interface MappedTxInfoResponse {
  network: "preprod";
  found: boolean;
  tx: {
    hash: string;
    block: string | null;
    blockHeight: number | null;
    blockTime: number | null;
    slot: number | null;
    fees: string | null;
    size: number | null;
    metadata?: Record<string, unknown> | null;
  } | null;
}

export interface MappedBlockInfoResponse {
  network: "preprod";
  found: boolean;
  block: {
    hash: string;
    height: number | null;
    slot: number | null;
    epoch: number | null;
    time: number | null;
    confirmations: number;
  } | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireFiniteNumber(row: Record<string, unknown>, field: string): number {
  const raw = row[field];
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      throw new KoiosMappingError(`Koios field "${field}" must be a finite number.`);
    }
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      throw new KoiosMappingError(`Koios field "${field}" is not a valid numeric string.`);
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      throw new KoiosMappingError(`Koios field "${field}" overflowed finite number range.`);
    }
    return parsed;
  }
  throw new KoiosMappingError(`Koios response is missing required numeric field "${field}".`);
}

function requireNonNegativeFiniteNumber(row: Record<string, unknown>, field: string): number {
  const value = requireFiniteNumber(row, field);
  if (value < 0) {
    throw new KoiosMappingError(`Koios field "${field}" must be non-negative.`);
  }
  return value;
}

function requireNumericString(row: Record<string, unknown>, field: string): string {
  const raw = row[field];
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      throw new KoiosMappingError(`Koios field "${field}" must be a finite number.`);
    }
    return String(raw);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
      throw new KoiosMappingError(`Koios field "${field}" is not a valid numeric string.`);
    }
    return trimmed;
  }
  throw new KoiosMappingError(`Koios response is missing required field "${field}".`);
}

function requireHex64(row: Record<string, unknown>, field: string): string {
  const raw = row[field];
  if (typeof raw !== "string" || !HEX_64_REGEX.test(raw.trim())) {
    throw new KoiosMappingError(`Koios response has missing or invalid 64-hex field "${field}".`);
  }
  return raw.trim().toLowerCase();
}

function optionalFiniteNumber(row: Record<string, unknown>, field: string): number | null {
  const raw = row[field];
  if (raw === null || raw === undefined) {
    return null;
  }
  return requireFiniteNumber(row, field);
}

function optionalNumericString(row: Record<string, unknown>, field: string): string | null {
  const raw = row[field];
  if (raw === null || raw === undefined) {
    return null;
  }
  return requireNumericString(row, field);
}

function optionalHex64(row: Record<string, unknown>, field: string): string | null {
  const raw = row[field];
  if (raw === null || raw === undefined) {
    return null;
  }
  return requireHex64(row, field);
}

/**
 * Validates and maps Koios `/epoch_params` array output into the exact `Protocol` object
 * expected by `preprodProvider.ts` and `MeshTxBuilder`, with zero fabricated fallback values.
 */
export function mapKoiosProtocolParams(rawResponse: unknown): MappedProtocolParameters {
  if (!Array.isArray(rawResponse)) {
    throw new KoiosMappingError("Koios /epoch_params response was not a JSON array.");
  }
  if (rawResponse.length === 0 || !isRecord(rawResponse[0])) {
    throw new KoiosMappingError("Koios /epoch_params returned no epoch parameter records.");
  }

  const row = rawResponse[0];

  return {
    epoch: requireNonNegativeFiniteNumber(row, "epoch_no"),
    minFeeA: requireNonNegativeFiniteNumber(row, "min_fee_a"),
    minFeeB: requireNonNegativeFiniteNumber(row, "min_fee_b"),
    maxBlockSize: requireNonNegativeFiniteNumber(row, "max_block_size"),
    maxTxSize: requireNonNegativeFiniteNumber(row, "max_tx_size"),
    maxBlockHeaderSize: requireNonNegativeFiniteNumber(row, "max_bh_size"),
    keyDeposit: requireNonNegativeFiniteNumber(row, "key_deposit"),
    poolDeposit: requireNonNegativeFiniteNumber(row, "pool_deposit"),
    decentralisation: requireNonNegativeFiniteNumber(row, "decentralisation"),
    minPoolCost: requireNumericString(row, "min_pool_cost"),
    priceMem: requireNonNegativeFiniteNumber(row, "price_mem"),
    priceStep: requireNonNegativeFiniteNumber(row, "price_step"),
    maxTxExMem: requireNumericString(row, "max_tx_ex_mem"),
    maxTxExSteps: requireNumericString(row, "max_tx_ex_steps"),
    maxBlockExMem: requireNumericString(row, "max_block_ex_mem"),
    maxBlockExSteps: requireNumericString(row, "max_block_ex_steps"),
    maxValSize: requireNonNegativeFiniteNumber(row, "max_val_size"),
    collateralPercent: requireNonNegativeFiniteNumber(row, "collateral_percent"),
    maxCollateralInputs: requireNonNegativeFiniteNumber(row, "max_collateral_inputs"),
    coinsPerUtxoSize: requireNonNegativeFiniteNumber(row, "coins_per_utxo_size"),
    minFeeRefScriptCostPerByte: requireNonNegativeFiniteNumber(
      row,
      "min_fee_ref_script_cost_per_byte",
    ),
  };
}

function normalizeTxMetadataObject(rawMeta: unknown): Record<string, unknown> | null {
  if (rawMeta === null || rawMeta === undefined) {
    return null;
  }
  if (isRecord(rawMeta)) {
    return rawMeta;
  }
  if (Array.isArray(rawMeta)) {
    const out: Record<string, unknown> = {};
    for (const item of rawMeta) {
      if (isRecord(item) && (typeof item.key === "string" || typeof item.key === "number")) {
        out[String(item.key)] = item.json ?? item.value ?? null;
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  }
  return null;
}

/**
 * Extracts a single metadata label object from a normalized or raw Koios metadata field.
 */
export function extractKoiosMetadataLabel(
  rawMeta: unknown,
  label: number | string,
): Record<string, unknown> | null {
  const normalized = normalizeTxMetadataObject(rawMeta);
  if (!normalized) {
    return null;
  }
  const entry = normalized[String(label)];
  return isRecord(entry) ? entry : null;
}

/**
 * Validates and maps Koios `/tx_info` array output into `PreprodTxLookupResponse`.
 * Empty arrays mean not indexed on-chain (`found: false`), never `confirmed`.
 */
export function mapKoiosTxInfoResponse(
  rawResponse: unknown,
  requestedTxHash: string,
): MappedTxInfoResponse {
  if (!Array.isArray(rawResponse)) {
    throw new KoiosMappingError("Koios /tx_info response was not a JSON array.");
  }
  if (rawResponse.length === 0) {
    return {
      network: "preprod",
      found: false,
      tx: null,
    };
  }
  if (!isRecord(rawResponse[0])) {
    throw new KoiosMappingError("Koios /tx_info returned a malformed transaction entry.");
  }

  const row = rawResponse[0];
  const hash = requireHex64(row, "tx_hash");
  if (hash !== requestedTxHash.trim().toLowerCase()) {
    throw new KoiosMappingError("Koios /tx_info returned a mismatched transaction hash.");
  }

  return {
    network: "preprod",
    found: true,
    tx: {
      hash,
      block: optionalHex64(row, "block_hash"),
      blockHeight: optionalFiniteNumber(row, "block_height"),
      blockTime: optionalFiniteNumber(row, "tx_timestamp"),
      slot: optionalFiniteNumber(row, "absolute_slot"),
      fees: optionalNumericString(row, "fee"),
      size: optionalFiniteNumber(row, "tx_size"),
      metadata: normalizeTxMetadataObject(row.metadata),
    },
  };
}

/**
 * Validates and maps Koios `/block_info` array output into `PreprodBlockLookupResponse`.
 * Maps Koios `num_confirmations` to `confirmations` strictly without fabrication.
 */
export function mapKoiosBlockInfoResponse(
  rawResponse: unknown,
  requestedBlockHash: string,
): MappedBlockInfoResponse {
  if (!Array.isArray(rawResponse)) {
    throw new KoiosMappingError("Koios /block_info response was not a JSON array.");
  }
  if (rawResponse.length === 0) {
    return {
      network: "preprod",
      found: false,
      block: null,
    };
  }
  if (!isRecord(rawResponse[0])) {
    throw new KoiosMappingError("Koios /block_info returned a malformed block entry.");
  }

  const row = rawResponse[0];
  const hash = requireHex64(row, "hash");
  if (hash !== requestedBlockHash.trim().toLowerCase()) {
    throw new KoiosMappingError("Koios /block_info returned a mismatched block hash.");
  }

  const confirmations = requireNonNegativeFiniteNumber(row, "num_confirmations");

  return {
    network: "preprod",
    found: true,
    block: {
      hash,
      height: optionalFiniteNumber(row, "block_height"),
      slot: optionalFiniteNumber(row, "abs_slot"),
      epoch: optionalFiniteNumber(row, "epoch_no"),
      time: optionalFiniteNumber(row, "block_time"),
      confirmations,
    },
  };
}
