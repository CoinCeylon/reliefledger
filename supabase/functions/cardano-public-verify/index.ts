import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  extractKoiosMetadataLabel,
  HEX_64_REGEX,
  KOIOS_PREPROD_BASE_URL,
  KoiosMappingError,
  mapKoiosBlockInfoResponse,
  mapKoiosTxInfoResponse,
} from "./koios.ts";

const KOIOS_TIMEOUT_MS = 12_000;
const REPORT_ANCHOR_METADATA_LABEL = 100000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

async function postKoiosPreprodJson(
  path: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), KOIOS_TIMEOUT_MS);

  try {
    const res = await fetch(`${KOIOS_PREPROD_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = (await res.text()).slice(0, 250);
      throw new Error(`Koios Preprod upstream error (${res.status}): ${errBody || res.statusText}`);
    }

    return await res.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Read-only public verification proxy for DisasterFund Public Transparency Portal.
 * Requires only a 64-char Preprod txHash and reads exclusively from hardcoded Koios Preprod v1.
 */
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const rawHash = typeof payload.txHash === "string" ? payload.txHash.trim() : "";
  if (!HEX_64_REGEX.test(rawHash)) {
    return jsonResponse(
      { error: "Invalid txHash: expected a 64-character hexadecimal transaction hash." },
      400,
    );
  }

  const txHash = rawHash.toLowerCase();

  try {
    const rawTxList = await postKoiosPreprodJson("/tx_info", {
      _tx_hashes: [txHash],
      _metadata: true,
    });
    const txMapped = mapKoiosTxInfoResponse(rawTxList, txHash);

    if (!txMapped.found || !txMapped.tx) {
      return jsonResponse({
        network: "preprod",
        found: false,
        confirmed: false,
        confirmations: 0,
        txHash,
        blockHash: null,
        blockHeight: null,
        blockTimeUnix: null,
        metadataLabel100000: null,
      });
    }

    const metadataLabel100000 = extractKoiosMetadataLabel(
      txMapped.tx.metadata ?? null,
      REPORT_ANCHOR_METADATA_LABEL,
    );

    if (!txMapped.tx.block) {
      return jsonResponse({
        network: "preprod",
        found: true,
        confirmed: false,
        confirmations: 0,
        txHash,
        blockHash: null,
        blockHeight: txMapped.tx.blockHeight,
        blockTimeUnix: txMapped.tx.blockTime,
        metadataLabel100000,
      });
    }

    const rawBlockList = await postKoiosPreprodJson("/block_info", {
      _block_hashes: [txMapped.tx.block],
    });
    const blockMapped = mapKoiosBlockInfoResponse(rawBlockList, txMapped.tx.block);

    const confirmations =
      blockMapped.found && blockMapped.block ? blockMapped.block.confirmations : 0;
    const confirmed = Boolean(txMapped.tx.block) && confirmations >= 1;

    return jsonResponse({
      network: "preprod",
      found: true,
      confirmed,
      confirmations,
      txHash,
      blockHash: txMapped.tx.block,
      blockHeight:
        blockMapped.found && blockMapped.block?.height !== null
          ? blockMapped.block.height
          : txMapped.tx.blockHeight,
      blockTimeUnix:
        blockMapped.found && blockMapped.block?.time !== null
          ? blockMapped.block.time
          : txMapped.tx.blockTime,
      metadataLabel100000,
    });
  } catch (err) {
    if (err instanceof KoiosMappingError) {
      return jsonResponse({ error: err.message }, 502);
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      return jsonResponse({ error: "Koios Preprod verification request timed out." }, 504);
    }
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Failed to verify Preprod transaction.",
      },
      502,
    );
  }
});
