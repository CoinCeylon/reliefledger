import type { Protocol } from '@meshsdk/common';
import { supabase } from '../../lib/supabase';
import type { PreprodTxVerificationResult } from '../../types/cardano';
import { MIN_PREPROD_CONFIRMATIONS } from './txValidation';
import {
  type CardanoPreprodActionBody,
  type EdgeFunctionInvoker,
  type PreprodBlockLookupResponse,
  type PreprodTxLookupResponse,
  PreprodProviderError,
  evaluatePreprodTxConfirmation,
  fetchPreprodBlockInfoWithInvoker,
  fetchPreprodProtocolParametersWithInvoker,
  fetchPreprodTxInfoWithInvoker,
  verifyPreprodTxConfirmationWithInvoker,
} from './preprodVerification';

export {
  type CardanoPreprodActionBody,
  type EdgeFunctionInvoker,
  type PreprodBlockLookupResponse,
  type PreprodTxLookupResponse,
  PreprodProviderError,
  evaluatePreprodTxConfirmation,
};

async function extractFunctionsInvokeError(err: unknown): Promise<PreprodProviderError> {
  if (err instanceof PreprodProviderError) {
    return err;
  }

  const anyErr = err as {
    message?: string;
    context?: Response;
  } | null;

  if (anyErr?.context && typeof anyErr.context.json === 'function') {
    const status = anyErr.context.status;
    try {
      const cloned = anyErr.context.clone();
      const body = (await cloned.json()) as { error?: string; code?: string };
      if (body?.error) {
        return new PreprodProviderError(body.error, body.code, status);
      }
    } catch {
      // Fall back to default error message below.
    }
    return new PreprodProviderError(
      anyErr.message || `Cardano Preprod proxy request failed (${status}).`,
      undefined,
      status,
    );
  }

  return new PreprodProviderError(
    err instanceof Error ? err.message : 'Unable to reach Cardano Preprod provider proxy.',
  );
}

/**
 * Default authenticated Supabase Edge Function invoker for `cardano-preprod`.
 * Routes via the server-side Koios Preprod proxy; requires a signed-in NGO Supabase session.
 */
export async function invokeCardanoPreprodFunction<T>(
  actionBody: CardanoPreprodActionBody,
): Promise<T> {
  if (!supabase) {
    throw new PreprodProviderError(
      'Supabase client is not configured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to use the Preprod provider.',
      'SUPABASE_NOT_CONFIGURED',
    );
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.access_token) {
    throw new PreprodProviderError(
      'An active NGO Supabase sign-in session is required before querying the Preprod provider.',
      'AUTH_REQUIRED',
      401,
    );
  }

  const { data, error } = await supabase.functions.invoke<T>('cardano-preprod', {
    body: actionBody,
  });

  if (error) {
    throw await extractFunctionsInvokeError(error);
  }

  if (!data) {
    throw new PreprodProviderError('Cardano Preprod proxy returned an empty response.');
  }

  return data;
}

export async function fetchPreprodProtocolParameters(
  invokeFn: EdgeFunctionInvoker = invokeCardanoPreprodFunction,
): Promise<Protocol> {
  return fetchPreprodProtocolParametersWithInvoker(invokeFn);
}

export async function fetchPreprodTxInfo(
  txHash: string,
  invokeFn: EdgeFunctionInvoker = invokeCardanoPreprodFunction,
): Promise<PreprodTxLookupResponse> {
  return fetchPreprodTxInfoWithInvoker(txHash, invokeFn);
}

export async function fetchPreprodBlockInfo(
  blockHash: string,
  invokeFn: EdgeFunctionInvoker = invokeCardanoPreprodFunction,
): Promise<PreprodBlockLookupResponse> {
  return fetchPreprodBlockInfoWithInvoker(blockHash, invokeFn);
}

export async function verifyPreprodTxConfirmation(
  txHash: string,
  confirmationThreshold: number = MIN_PREPROD_CONFIRMATIONS,
  invokeFn: EdgeFunctionInvoker = invokeCardanoPreprodFunction,
): Promise<PreprodTxVerificationResult> {
  return verifyPreprodTxConfirmationWithInvoker(
    txHash,
    invokeFn,
    confirmationThreshold,
  );
}
