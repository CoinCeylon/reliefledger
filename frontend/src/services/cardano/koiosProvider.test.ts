import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { Protocol } from '@meshsdk/common';
import {
  KOIOS_PREPROD_BASE_URL,
  KoiosMappingError,
  mapKoiosBlockInfoResponse,
  mapKoiosProtocolParams,
  mapKoiosTxInfoResponse,
} from '../../../../supabase/functions/cardano-preprod/koios';
import {
  fetchPreprodProtocolParametersWithInvoker,
  PreprodProviderError,
  verifyPreprodTxConfirmationWithInvoker,
} from './preprodVerification';

const require = createRequire(import.meta.url);
const { MeshTxBuilder } = require('../../../node_modules/@meshsdk/transaction/dist/index.cjs') as {
  MeshTxBuilder: new (opts: { params: Protocol }) => {
    selectUtxosFrom(utxos: unknown[]): unknown;
  };
};

const SAMPLE_TX_HASH = '60138c1dba3374e39bc1bca1d16551604c360057c7bb3e2bf770aa92799401b1';
const SAMPLE_BLOCK_HASH = 'f0da18dd2f67a8e0dbb85a1b9919e3f45b047a8cd6dfdd7811f78d2d3c5315ad';

// Exact field types observed from https://preprod.koios.rest/api/v1/epoch_params?order=epoch_no.desc&limit=1
const LIVE_KOIOS_EPOCH_PARAMS_ROW = {
  epoch_no: 329,
  era: 'Conway',
  min_fee_a: 44,
  min_fee_b: 155381,
  max_block_size: 90112,
  max_tx_size: 16384,
  max_bh_size: 1100,
  key_deposit: '2000000',
  pool_deposit: '500000000',
  decentralisation: 0,
  min_pool_cost: '75000000',
  price_mem: 0.0577,
  price_step: 7.21e-5,
  max_tx_ex_mem: 17500000,
  max_tx_ex_steps: 10000000000,
  max_block_ex_mem: 77500000,
  max_block_ex_steps: 20000000000,
  max_val_size: 5000,
  collateral_percent: 150,
  max_collateral_inputs: 3,
  coins_per_utxo_size: '4310',
  min_fee_ref_script_cost_per_byte: 15,
};

test('KOIOS_PREPROD_BASE_URL is pinned exclusively to Preprod v1 endpoint', () => {
  assert.equal(KOIOS_PREPROD_BASE_URL, 'https://preprod.koios.rest/api/v1');
});

test('mapKoiosProtocolParams maps live Koios /epoch_params array to Mesh Protocol types', () => {
  const mapped: Protocol = mapKoiosProtocolParams([LIVE_KOIOS_EPOCH_PARAMS_ROW]);

  assert.equal(mapped.epoch, 329);
  assert.equal(mapped.minFeeA, 44);
  assert.equal(mapped.minFeeB, 155381);
  assert.equal(mapped.maxBlockSize, 90112);
  assert.equal(mapped.maxTxSize, 16384);
  assert.equal(mapped.maxBlockHeaderSize, 1100);
  assert.equal(mapped.keyDeposit, 2000000);
  assert.equal(mapped.poolDeposit, 500000000);
  assert.equal(mapped.decentralisation, 0);
  assert.equal(mapped.minPoolCost, '75000000');
  assert.equal(mapped.priceMem, 0.0577);
  assert.equal(mapped.priceStep, 7.21e-5);
  assert.equal(mapped.maxTxExMem, '17500000');
  assert.equal(mapped.maxTxExSteps, '10000000000');
  assert.equal(mapped.maxBlockExMem, '77500000');
  assert.equal(mapped.maxBlockExSteps, '20000000000');
  assert.equal(mapped.maxValSize, 5000);
  assert.equal(mapped.collateralPercent, 150);
  assert.equal(mapped.maxCollateralInputs, 3);
  assert.equal(mapped.coinsPerUtxoSize, 4310);
  assert.equal(mapped.minFeeRefScriptCostPerByte, 15);

  // Confirm mapped Protocol initializes real MeshTxBuilder cleanly
  const builder = new MeshTxBuilder({ params: mapped });
  assert.equal(typeof builder.selectUtxosFrom, 'function');
});

test('mapKoiosProtocolParams rejects empty arrays, non-arrays, and missing required fields without fabricating defaults', () => {
  assert.throws(() => mapKoiosProtocolParams([]), KoiosMappingError);
  assert.throws(() => mapKoiosProtocolParams({}), KoiosMappingError);

  const missingMaxTxSize = { ...LIVE_KOIOS_EPOCH_PARAMS_ROW } as Record<string, unknown>;
  delete missingMaxTxSize.max_tx_size;
  assert.throws(() => mapKoiosProtocolParams([missingMaxTxSize]), /max_tx_size/);

  const missingCoinsPerByte = { ...LIVE_KOIOS_EPOCH_PARAMS_ROW } as Record<string, unknown>;
  delete missingCoinsPerByte.coins_per_utxo_size;
  assert.throws(() => mapKoiosProtocolParams([missingCoinsPerByte]), /coins_per_utxo_size/);

  const invalidFee = { ...LIVE_KOIOS_EPOCH_PARAMS_ROW, min_fee_a: 'not-a-number' };
  assert.throws(() => mapKoiosProtocolParams([invalidFee]), /min_fee_a/);
});

test('mapKoiosTxInfoResponse maps empty, valid, and malformed /tx_info responses cleanly', () => {
  const notFound = mapKoiosTxInfoResponse([], SAMPLE_TX_HASH);
  assert.deepEqual(notFound, {
    network: 'preprod',
    found: false,
    tx: null,
  });

  const found = mapKoiosTxInfoResponse(
    [
      {
        tx_hash: SAMPLE_TX_HASH.toUpperCase(),
        block_hash: SAMPLE_BLOCK_HASH,
        block_height: 5480236,
        absolute_slot: 140505447,
        tx_timestamp: 1796188647,
        fee: '182353',
        tx_size: 608,
      },
    ],
    SAMPLE_TX_HASH,
  );
  assert.deepEqual(found, {
    network: 'preprod',
    found: true,
    tx: {
      hash: SAMPLE_TX_HASH,
      block: SAMPLE_BLOCK_HASH,
      blockHeight: 5480236,
      blockTime: 1796188647,
      slot: 140505447,
      fees: '182353',
      size: 608,
      metadata: null,
    },
  });

  assert.throws(() => mapKoiosTxInfoResponse({}, SAMPLE_TX_HASH), KoiosMappingError);
  assert.throws(
    () => mapKoiosTxInfoResponse([{ tx_hash: 'f'.repeat(64) }], SAMPLE_TX_HASH),
    /mismatched transaction hash/i,
  );
});

test('mapKoiosBlockInfoResponse maps empty, unconfirmed (0), confirmed (>=1), and missing confirmation fields', () => {
  const missingBlock = mapKoiosBlockInfoResponse([], SAMPLE_BLOCK_HASH);
  assert.deepEqual(missingBlock, {
    network: 'preprod',
    found: false,
    block: null,
  });

  const unconfirmedBlock = mapKoiosBlockInfoResponse(
    [
      {
        hash: SAMPLE_BLOCK_HASH,
        block_height: 5480236,
        abs_slot: 140505447,
        epoch_no: 329,
        block_time: 1796188647,
        num_confirmations: 0,
      },
    ],
    SAMPLE_BLOCK_HASH,
  );
  assert.equal(unconfirmedBlock.found, true);
  assert.equal(unconfirmedBlock.block?.confirmations, 0);

  const confirmedBlock = mapKoiosBlockInfoResponse(
    [
      {
        hash: SAMPLE_BLOCK_HASH,
        block_height: 5480236,
        abs_slot: 140505447,
        epoch_no: 329,
        block_time: 1796188647,
        num_confirmations: 4,
      },
    ],
    SAMPLE_BLOCK_HASH,
  );
  assert.deepEqual(confirmedBlock, {
    network: 'preprod',
    found: true,
    block: {
      hash: SAMPLE_BLOCK_HASH,
      height: 5480236,
      slot: 140505447,
      epoch: 329,
      time: 1796188647,
      confirmations: 4,
    },
  });

  assert.throws(
    () => mapKoiosBlockInfoResponse([{ hash: SAMPLE_BLOCK_HASH, block_height: 5480236 }], SAMPLE_BLOCK_HASH),
    /num_confirmations/,
  );
});

test('preprodProvider verification integrates seamlessly with Koios-mapped payloads across pending, confirming, confirmed, and error flows', async () => {
  // 1. Provider upstream error propagates without fallback
  await assert.rejects(
    () =>
      fetchPreprodProtocolParametersWithInvoker(async () => {
        throw new PreprodProviderError('Koios Preprod upstream error (502)', undefined, 502);
      }),
    /Koios Preprod upstream error \(502\)/,
  );

  // 2. Empty tx_info -> stays submitted (mempool), NOT confirmed
  const mempoolState = await verifyPreprodTxConfirmationWithInvoker(
    SAMPLE_TX_HASH,
    async () => mapKoiosTxInfoResponse([], SAMPLE_TX_HASH) as never,
    1,
  );
  assert.equal(mempoolState.status, 'submitted');
  assert.equal(mempoolState.foundOnChain, false);
  assert.equal(mempoolState.confirmations, 0);

  // 3. num_confirmations === 0 -> confirming (not confirmed)
  const confirmingState = await verifyPreprodTxConfirmationWithInvoker(
    SAMPLE_TX_HASH,
    async (req) => {
      if (req.action === 'tx-info') {
        return mapKoiosTxInfoResponse(
          [
            {
              tx_hash: SAMPLE_TX_HASH,
              block_hash: SAMPLE_BLOCK_HASH,
              block_height: 5480236,
              absolute_slot: 140505447,
              tx_timestamp: 1796188647,
              fee: '182353',
              tx_size: 608,
            },
          ],
          SAMPLE_TX_HASH,
        ) as never;
      }
      return mapKoiosBlockInfoResponse(
        [
          {
            hash: SAMPLE_BLOCK_HASH,
            block_height: 5480236,
            abs_slot: 140505447,
            epoch_no: 329,
            block_time: 1796188647,
            num_confirmations: 0,
          },
        ],
        SAMPLE_BLOCK_HASH,
      ) as never;
    },
    1,
  );
  assert.equal(confirmingState.status, 'confirming');
  assert.equal(confirmingState.foundOnChain, true);
  assert.equal(confirmingState.confirmations, 0);

  // 4. num_confirmations >= 1 -> confirmed
  const confirmedState = await verifyPreprodTxConfirmationWithInvoker(
    SAMPLE_TX_HASH,
    async (req) => {
      if (req.action === 'tx-info') {
        return mapKoiosTxInfoResponse(
          [
            {
              tx_hash: SAMPLE_TX_HASH,
              block_hash: SAMPLE_BLOCK_HASH,
              block_height: 5480236,
              absolute_slot: 140505447,
              tx_timestamp: 1796188647,
              fee: '182353',
              tx_size: 608,
            },
          ],
          SAMPLE_TX_HASH,
        ) as never;
      }
      return mapKoiosBlockInfoResponse(
        [
          {
            hash: SAMPLE_BLOCK_HASH,
            block_height: 5480236,
            abs_slot: 140505447,
            epoch_no: 329,
            block_time: 1796188647,
            num_confirmations: 2,
          },
        ],
        SAMPLE_BLOCK_HASH,
      ) as never;
    },
    1,
  );
  assert.equal(confirmedState.status, 'confirmed');
  assert.equal(confirmedState.confirmations, 2);
  assert.equal(confirmedState.blockHeight, 5480236);
  assert.equal(confirmedState.blockTimeUnix, 1796188647);
});
