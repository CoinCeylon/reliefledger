import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  HEX_64_REGEX,
  KOIOS_PREPROD_BASE_URL,
  KoiosMappingError,
  mapKoiosBlockInfoResponse,
  mapKoiosProtocolParams,
  mapKoiosTxInfoResponse,
} from "./koios.ts";

const KOIOS_REQUEST_TIMEOUT_MS = 12_000;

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

class KoiosUpstreamError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number = 502) {
    super(message);
    this.name = "KoiosUpstreamError";
    this.statusCode = statusCode;
  }
}

async function fetchKoiosPreprodJson(
  path: string,
  init: { method: "GET" | "POST"; body?: Record<string, unknown> },
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), KOIOS_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${KOIOS_PREPROD_BASE_URL}${path}`, {
      method: init.method,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      const rawError = (await response.text()).slice(0, 300);
      throw new KoiosUpstreamError(
        `Koios Preprod upstream error (${response.status}): ${rawError || response.statusText}`,
        502,
      );
    }

    try {
      return await response.json();
    } catch {
      throw new KoiosUpstreamError("Koios Preprod returned malformed JSON.", 502);
    }
  } catch (err) {
    if (err instanceof KoiosUpstreamError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new KoiosUpstreamError("Koios Preprod request timed out.", 504);
    }
    throw new KoiosUpstreamError(
      err instanceof Error ? err.message : "Failed to reach Koios Preprod API.",
      502,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  // Verify authenticated Supabase session
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: "Supabase runtime environment variables missing." }, 500);
  }

  const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await supabaseClient.auth.getUser();

  if (authError || !user) {
    return jsonResponse({ error: "Invalid or expired Supabase session." }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const action = typeof payload.action === "string" ? payload.action : "";

  try {
    if (action === "protocol-parameters") {
      const rawParams = await fetchKoiosPreprodJson(
        "/epoch_params?order=epoch_no.desc&limit=1",
        { method: "GET" },
      );

      return jsonResponse({
        network: "preprod",
        protocolParameters: mapKoiosProtocolParams(rawParams),
      });
    }

    if (action === "tx-info") {
      const txHash = typeof payload.txHash === "string" ? payload.txHash.trim() : "";
      if (!HEX_64_REGEX.test(txHash)) {
        return jsonResponse(
          { error: "Invalid txHash: expected a 64-character hexadecimal hash." },
          400,
        );
      }

      const normalizedTxHash = txHash.toLowerCase();
      const rawTxList = await fetchKoiosPreprodJson("/tx_info", {
        method: "POST",
        body: { _tx_hashes: [normalizedTxHash], _metadata: true },
      });

      return jsonResponse(
        mapKoiosTxInfoResponse(rawTxList, normalizedTxHash) as unknown as Record<string, unknown>,
      );
    }

    if (action === "block-info") {
      const blockHash = typeof payload.blockHash === "string" ? payload.blockHash.trim() : "";
      if (!HEX_64_REGEX.test(blockHash)) {
        return jsonResponse(
          { error: "Invalid blockHash: expected a 64-character hexadecimal hash." },
          400,
        );
      }

      const normalizedBlockHash = blockHash.toLowerCase();
      const rawBlockList = await fetchKoiosPreprodJson("/block_info", {
        method: "POST",
        body: { _block_hashes: [normalizedBlockHash] },
      });

      return jsonResponse(
        mapKoiosBlockInfoResponse(
          rawBlockList,
          normalizedBlockHash,
        ) as unknown as Record<string, unknown>,
      );
    }

    return jsonResponse(
      {
        error: "Unsupported action. Allowed actions: protocol-parameters, tx-info, block-info.",
      },
      400,
    );
  } catch (err) {
    if (err instanceof KoiosUpstreamError) {
      return jsonResponse({ error: err.message }, err.statusCode);
    }
    if (err instanceof KoiosMappingError) {
      return jsonResponse({ error: err.message }, 502);
    }
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unexpected Preprod proxy error.",
      },
      500,
    );
  }
});
