import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { Protocol, UTxO } from '@meshsdk/common';
import type { TxLifecycleStatus } from '../../types/cardano';
import {
  DISASTERFUND_TEST_METADATA,
  DISASTERFUND_TEST_METADATA_LABEL,
  getCardanoScanPreprodTxUrl,
  validateCardanoMetadata,
  validateMetadataLabel,
} from './txValidation';
import {
  buildMetadataOnlyTestTxCore,
  signAndSubmitTestTx,
  type CardanoSigningWallet,
  type TxBuilderFactory,
  type UnsignedTxInspector,
} from './txLifecycle';
import {
  evaluatePreprodTxConfirmation,
  fetchPreprodProtocolParametersWithInvoker,
  PreprodProviderError,
  verifyPreprodTxConfirmationWithInvoker,
} from './preprodVerification';

// Load MeshTxBuilder and core-cst CJS bundles cleanly in Node test runner to avoid browser ESM
// wasm/libsodium loader quirks while verifying real serialization, fee CBOR decoding, and UTxO selection.
const require = createRequire(import.meta.url);
const { MeshTxBuilder } = require('../../../node_modules/@meshsdk/transaction/dist/index.cjs') as {
  MeshTxBuilder: new (opts: { params: Protocol }) => ReturnType<TxBuilderFactory>;
};
const { DEFAULT_PROTOCOL_PARAMETERS } = require('../../../node_modules/@meshsdk/common/dist/index.cjs') as {
  DEFAULT_PROTOCOL_PARAMETERS: Protocol;
};
const { Transaction, TxCBOR } = require('../../../node_modules/@meshsdk/core-cst/dist/index.cjs') as {
  Transaction: {
    fromCbor(cbor: string): {
      toCore(): {
        body: {
          inputs: unknown[];
          outputs: Array<{ address: string; value: { coins: bigint | string } }>;
          fee: bigint | string;
        };
        auxiliaryData?: { blob?: Map<bigint, unknown> };
      };
    };
  };
  TxCBOR(hex: string): string;
};

const realUnsignedTxInspector: UnsignedTxInspector = (unsignedTxHex: string) => {
  const decodedTx = Transaction.fromCbor(TxCBOR(unsignedTxHex));
  const coreTx = decodedTx.toCore();
  const metadataMap = coreTx.auxiliaryData?.blob;

  return {
    inputCount: coreTx.body.inputs.length,
    outputs: coreTx.body.outputs.map((out) => ({
      address: String(out.address),
      lovelace: BigInt(out.value.coins.toString()),
    })),
    feeLovelace: BigInt(coreTx.body.fee.toString()),
    hasMetadataLabel: (label: number) => Boolean(metadataMap?.has(BigInt(label))),
  };
};

const SAMPLE_TESTNET_ADDR =
  'addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp';
const SAMPLE_MAINNET_ADDR =
  'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwqfjkjv7';
const SAMPLE_TX_HASH = 'a'.repeat(64);
const SAMPLE_BLOCK_HASH = 'b'.repeat(64);

const realTxBuilderFactory: TxBuilderFactory = (params) => new MeshTxBuilder({ params });

function makeSampleUtxo(lovelace: string, addr: string = SAMPLE_TESTNET_ADDR): UTxO {
  return {
    input: {
      outputIndex: 0,
      txHash: '1'.repeat(64),
    },
    output: {
      address: addr,
      amount: [{ unit: 'lovelace', quantity: lovelace }],
    },
  };
}

function makeMockWallet(overrides: Partial<CardanoSigningWallet> = {}): CardanoSigningWallet {
  return {
    async getNetworkId() {
      return 0;
    },
    async getUtxosMesh() {
      return [makeSampleUtxo('10000000')];
    },
    async getChangeAddressBech32() {
      return SAMPLE_TESTNET_ADDR;
    },
    async signTxReturnFullTx(unsignedTx: string) {
      return `${unsignedTx}00`;
    },
    async submitTx() {
      return SAMPLE_TX_HASH;
    },
    ...overrides,
  };
}

test('metadata validation accepts Milestone 2B payload and enforces 64-byte UTF-8, numeric, and non-PII rules', () => {
  validateMetadataLabel(DISASTERFUND_TEST_METADATA_LABEL);
  assert.throws(() => validateMetadataLabel(674), /CIP-20/);
  assert.throws(() => validateMetadataLabel(1968), /NUT\.link/);

  const ok = validateCardanoMetadata(DISASTERFUND_TEST_METADATA);
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, []);

  const tooLongAscii = validateCardanoMetadata({ note: 'x'.repeat(65) });
  assert.equal(tooLongAscii.valid, false);
  assert.match(tooLongAscii.errors[0], /64-byte/);

  // 22 UTF-8 3-byte characters = 66 bytes even though `.length === 22`
  const tooLongUtf8 = validateCardanoMetadata({ note: 'अ'.repeat(22) });
  assert.equal(tooLongUtf8.valid, false);
  assert.match(tooLongUtf8.errors[0], /66 bytes/);

  const tooLongBytes = validateCardanoMetadata({ raw: new Uint8Array(65) });
  assert.equal(tooLongBytes.valid, false);

  const floatRejected = validateCardanoMetadata({ amount: 12.5 });
  assert.equal(floatRejected.valid, false);

  const boolRejected = validateCardanoMetadata({ active: true });
  assert.equal(boolRejected.valid, false);

  const nullRejected = validateCardanoMetadata({ empty: null });
  assert.equal(nullRejected.valid, false);

  const piiKeyRejected = validateCardanoMetadata({ beneficiaryName: 'Jane' });
  assert.equal(piiKeyRejected.valid, false);
});

test('buildMetadataOnlyTestTxCore rejects wrong network (Mainnet / non-testnet address)', async () => {
  const states: TxLifecycleStatus[] = [];
  const mainnetWallet = makeMockWallet({
    async getNetworkId() {
      return 1;
    },
    async getChangeAddressBech32() {
      return SAMPLE_MAINNET_ADDR;
    },
  });

  await assert.rejects(
    () =>
      buildMetadataOnlyTestTxCore({
        wallet: mainnetWallet,
        protocolParams: DEFAULT_PROTOCOL_PARAMETERS,
        createTxBuilder: realTxBuilderFactory,
        inspectUnsignedTx: realUnsignedTxInspector,
        onStatusChange: (s) => states.push(s),
      }),
    /Wrong Cardano network/i,
  );

  assert.deepEqual(states, ['building', 'failed']);
});

test('buildMetadataOnlyTestTxCore handles empty UTxO set cleanly', async () => {
  const states: TxLifecycleStatus[] = [];
  const emptyWallet = makeMockWallet({
    async getUtxosMesh() {
      return [];
    },
  });

  await assert.rejects(
    () =>
      buildMetadataOnlyTestTxCore({
        wallet: emptyWallet,
        protocolParams: DEFAULT_PROTOCOL_PARAMETERS,
        createTxBuilder: realTxBuilderFactory,
        inspectUnsignedTx: realUnsignedTxInspector,
        onStatusChange: (s) => states.push(s),
      }),
    /0 UTxOs/i,
  );

  assert.deepEqual(states, ['building', 'failed']);
});

test('buildMetadataOnlyTestTxCore handles insufficient UTxO balance cleanly via real MeshTxBuilder', async () => {
  const states: TxLifecycleStatus[] = [];
  const lowFundsWallet = makeMockWallet({
    async getUtxosMesh() {
      // 0.5 tADA cannot pay ~0.17 tADA fee + ~1 tADA min-UTxO change
      return [makeSampleUtxo('500000')];
    },
  });

  await assert.rejects(
    () =>
      buildMetadataOnlyTestTxCore({
        wallet: lowFundsWallet,
        protocolParams: DEFAULT_PROTOCOL_PARAMETERS,
        createTxBuilder: realTxBuilderFactory,
        inspectUnsignedTx: realUnsignedTxInspector,
        onStatusChange: (s) => states.push(s),
      }),
    /(Insufficient tADA|minimum change output)/i,
  );

  assert.deepEqual(states, ['building', 'failed']);
});

test('buildMetadataOnlyTestTxCore builds valid unsigned tx and extracts finalized CBOR body.fee', async () => {
  const states: TxLifecycleStatus[] = [];
  const wallet = makeMockWallet();

  const built = await buildMetadataOnlyTestTxCore({
    wallet,
    protocolParams: DEFAULT_PROTOCOL_PARAMETERS,
    createTxBuilder: realTxBuilderFactory,
    inspectUnsignedTx: realUnsignedTxInspector,
    onStatusChange: (s) => states.push(s),
  });

  const decodedTx = Transaction.fromCbor(TxCBOR(built.unsignedTxHex));
  const coreTx = decodedTx.toCore();
  const cborBodyFee = coreTx.body.fee.toString();

  assert.deepEqual(states, ['building', 'built']);
  assert.equal(built.metadataLabel, 100000);
  assert.deepEqual(built.metadataPayload, DISASTERFUND_TEST_METADATA);
  assert.equal(built.changeAddress, SAMPLE_TESTNET_ADDR);
  assert.equal(built.inputCount, 1);
  assert.equal(built.outputCount, 1);
  assert.equal(coreTx.body.outputs.length, 1);
  assert.equal(coreTx.body.outputs[0].address, SAMPLE_TESTNET_ADDR);
  assert.ok(/^[0-9a-f]+$/i.test(built.unsignedTxHex));

  // Verify finalized CBOR body.fee is used rather than preliminary getActualFee()
  assert.equal(built.finalFeeLovelace, cborBodyFee);
  assert.equal(built.finalFeeLovelace, '171661');
  assert.equal(built.finalFeeAda, '0.171661 ADA');
  assert.equal(built.preliminaryFeeEstimateLovelace, '171485');
  assert.notEqual(built.finalFeeLovelace, built.preliminaryFeeEstimateLovelace);
  assert.equal(
    10_000_000n,
    BigInt(coreTx.body.outputs[0].value.coins) + BigInt(built.finalFeeLovelace),
  );
  assert.ok(built.txSizeBytes > 0 && built.txSizeBytes <= built.maxTxSizeBytes);
});

test('fetchPreprodProtocolParametersWithInvoker rejects without falling back to default parameters on provider failure', async () => {
  await assert.rejects(
    () =>
      fetchPreprodProtocolParametersWithInvoker(async () => {
        throw new PreprodProviderError('Koios Preprod protocol parameters error (502)', undefined, 502);
      }),
    /protocol parameters error \(502\)/i,
  );

  await assert.rejects(
    () =>
      fetchPreprodProtocolParametersWithInvoker(async () => ({
        network: 'mainnet',
        protocolParameters: DEFAULT_PROTOCOL_PARAMETERS,
      }) as never),
    /missing expected fields/i,
  );
});

test('signAndSubmitTestTx transitions cleanly to cancelled when user rejects signing in Eternl', async () => {
  const states: TxLifecycleStatus[] = [];
  let submittedCalled = false;

  const rejectingWallet = makeMockWallet({
    async signTxReturnFullTx() {
      throw { code: 2, info: 'User declined to sign the transaction.' };
    },
    async submitTx() {
      submittedCalled = true;
      return SAMPLE_TX_HASH;
    },
  });

  const result = await signAndSubmitTestTx({
    wallet: rejectingWallet,
    unsignedTxHex: '84a4008182',
    onStatusChange: (s) => states.push(s),
  });

  assert.equal(submittedCalled, false);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.txHash, null);
  assert.deepEqual(states, ['awaiting_signature', 'cancelled']);
});

test('signAndSubmitTestTx separates submitted mempool txHash from confirmed settlement', async () => {
  const states: TxLifecycleStatus[] = [];
  const wallet = makeMockWallet();

  const result = await signAndSubmitTestTx({
    wallet,
    unsignedTxHex: '84a4008182',
    onStatusChange: (s) => states.push(s),
  });

  assert.equal(result.status, 'submitted');
  assert.equal(result.txHash, SAMPLE_TX_HASH);
  assert.deepEqual(states, ['awaiting_signature', 'signed', 'submitted']);
});

test('provider failure and error codes propagate cleanly', async () => {
  await assert.rejects(
    () =>
      fetchPreprodProtocolParametersWithInvoker(async () => {
        throw new PreprodProviderError(
          'Koios Preprod provider is temporarily unavailable.',
          'KOIOS_UNAVAILABLE',
          503,
        );
      }),
    (err: unknown) =>
      err instanceof PreprodProviderError &&
      err.code === 'KOIOS_UNAVAILABLE' &&
      err.status === 503,
  );
});

test('confirmation verification handles pending (submitted), confirming, and confirmed states cleanly', async () => {
  // 1. Not indexed yet in Koios -> stays `submitted` (mempool)
  const pendingResult = await verifyPreprodTxConfirmationWithInvoker(
    SAMPLE_TX_HASH,
    async () => ({ network: 'preprod', found: false, tx: null }) as never,
  );
  assert.equal(pendingResult.status, 'submitted');
  assert.equal(pendingResult.foundOnChain, false);
  assert.equal(pendingResult.confirmations, 0);
  assert.equal(pendingResult.explorerUrl, getCardanoScanPreprodTxUrl(SAMPLE_TX_HASH));

  // 2. Indexed in a block with 0 confirmations when threshold is 1 -> `confirming`
  const confirmingResult = evaluatePreprodTxConfirmation(
    SAMPLE_TX_HASH,
    {
      network: 'preprod',
      found: true,
      tx: {
        hash: SAMPLE_TX_HASH,
        block: SAMPLE_BLOCK_HASH,
        blockHeight: 2800001,
        blockTime: 1733100000,
        slot: 75000001,
        fees: '171485',
        size: 366,
      },
    },
    {
      network: 'preprod',
      found: true,
      block: {
        hash: SAMPLE_BLOCK_HASH,
        height: 2800001,
        slot: 75000001,
        epoch: 190,
        time: 1733100000,
        confirmations: 0,
      },
    },
    1,
  );
  assert.equal(confirmingResult.status, 'confirming');
  assert.equal(confirmingResult.foundOnChain, true);

  // 3. Indexed with confirmations >= 1 -> `confirmed` using authoritative block time
  const confirmedResult = await verifyPreprodTxConfirmationWithInvoker(
    SAMPLE_TX_HASH,
    async (body) => {
      if (body.action === 'tx-info') {
        return {
          network: 'preprod',
          found: true,
          tx: {
            hash: SAMPLE_TX_HASH,
            block: SAMPLE_BLOCK_HASH,
            blockHeight: 2800001,
            blockTime: 1733100000,
            slot: 75000001,
            fees: '171485',
            size: 366,
          },
        } as never;
      }
      return {
        network: 'preprod',
        found: true,
        block: {
          hash: SAMPLE_BLOCK_HASH,
          height: 2800001,
          slot: 75000001,
          epoch: 190,
          time: 1733100000,
          confirmations: 3,
        },
      } as never;
    },
    1,
  );

  assert.equal(confirmedResult.status, 'confirmed');
  assert.equal(confirmedResult.confirmations, 3);
  assert.equal(confirmedResult.blockHeight, 2800001);
  assert.equal(confirmedResult.blockTimeUnix, 1733100000);
});
