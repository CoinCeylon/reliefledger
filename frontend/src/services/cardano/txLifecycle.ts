import type { Protocol, UTxO } from '@meshsdk/common';
import type { BuiltMetadataTestTx, TxLifecycleStatus } from '../../types/cardano';
import {
  assertPreprodTxPreconditions,
  DISASTERFUND_TEST_METADATA,
  DISASTERFUND_TEST_METADATA_LABEL,
  formatFeeSummary,
  formatMetadataBuildError,
  parseTxSigningError,
  validateCardanoMetadata,
  validateMetadataLabel,
} from './txValidation';

/**
 * Minimal Cardano CIP-30 + Mesh wallet contract required for Milestone 2B.
 * Matches `@meshsdk/react` / `@meshsdk/wallet` (`MeshCardanoBrowserWallet`) methods.
 */
export interface CardanoSigningWallet {
  getNetworkId(): Promise<number>;
  getUtxosMesh(): Promise<UTxO[]>;
  getChangeAddressBech32(): Promise<string>;
  signTxReturnFullTx(unsignedTx: string, partialSign?: boolean): Promise<string>;
  submitTx(tx: string): Promise<string>;
}

export interface TxBuilderLike {
  selectUtxosFrom(extraInputs: UTxO[]): this;
  changeAddress(addr: string): this;
  setNetwork(network: 'preprod'): this;
  metadataValue(label: number, metadata: unknown): this;
  complete(): Promise<string>;
  getActualFee(): bigint;
  getSerializedSize(): number;
}

export type TxBuilderFactory = (protocolParams: Protocol) => TxBuilderLike;

export interface DecodedUnsignedTxInspection {
  inputCount: number;
  outputs: Array<{ address: string; lovelace: bigint }>;
  feeLovelace: bigint;
  hasMetadataLabel: (label: number) => boolean;
}

export type UnsignedTxInspector = (unsignedTxHex: string) => DecodedUnsignedTxInspection;

export interface BuildMetadataTestTxCoreOptions {
  wallet: CardanoSigningWallet;
  protocolParams: Protocol;
  createTxBuilder: TxBuilderFactory;
  inspectUnsignedTx: UnsignedTxInspector;
  metadataPayload?: Record<string, string>;
  onStatusChange?: (status: TxLifecycleStatus) => void;
}

export interface SignAndSubmitTestTxOptions {
  wallet: CardanoSigningWallet;
  unsignedTxHex: string;
  onStatusChange?: (status: TxLifecycleStatus) => void;
}

export interface SignAndSubmitTestTxResult {
  status: 'submitted' | 'cancelled';
  txHash: string | null;
  message: string;
}

/**
 * Builds an unsigned metadata-only test transaction targeting Cardano Preprod
 * using an injected `TxBuilderFactory` (`MeshTxBuilder` in browser, or CJS/mock in tests).
 *
 * Security & correctness invariants:
 * - Zero external recipients: no ADA or native assets leave the connected wallet.
 * - Zero smart contracts and zero token minting.
 * - Never signs or submits automatically; returns unsigned CBOR hex for user approval.
 */
export async function buildMetadataOnlyTestTxCore(
  options: BuildMetadataTestTxCoreOptions,
): Promise<BuiltMetadataTestTx> {
  const {
    wallet,
    protocolParams,
    createTxBuilder,
    inspectUnsignedTx,
    metadataPayload = DISASTERFUND_TEST_METADATA,
    onStatusChange,
  } = options;

  onStatusChange?.('building');

  try {
    validateMetadataLabel(DISASTERFUND_TEST_METADATA_LABEL);
    const metadataValidation = validateCardanoMetadata(metadataPayload);
    if (!metadataValidation.valid) {
      throw new Error(metadataValidation.errors.join(' '));
    }

    const [networkId, changeAddress, utxos] = await Promise.all([
      wallet.getNetworkId(),
      wallet.getChangeAddressBech32(),
      wallet.getUtxosMesh(),
    ]);

    assertPreprodTxPreconditions({
      connected: true,
      networkId,
      changeAddress,
      utxoCount: Array.isArray(utxos) ? utxos.length : 0,
    });

    const txBuilder = createTxBuilder(protocolParams);

    const unsignedTxHex = await txBuilder
      .selectUtxosFrom(utxos)
      .changeAddress(changeAddress)
      .setNetwork('preprod')
      .metadataValue(DISASTERFUND_TEST_METADATA_LABEL, metadataPayload)
      .complete();

    const preliminaryFee = txBuilder.getActualFee();
    const rawSize = txBuilder.getSerializedSize();
    const txSizeBytes =
      typeof rawSize === 'number' && rawSize > 0
        ? rawSize
        : Math.ceil(unsignedTxHex.length / 2);

    const maxTxSizeBytes = protocolParams.maxTxSize;
    if (txSizeBytes > maxTxSizeBytes) {
      throw new Error(
        `Built transaction size (${txSizeBytes} bytes) exceeds Preprod protocol maxTxSize (${maxTxSizeBytes} bytes).`,
      );
    }

    // Deserialize finalized unsigned CBOR to extract authoritative body.fee and verify outputs
    const inspected = inspectUnsignedTx(unsignedTxHex);

    if (inspected.outputs.length === 0) {
      throw new Error('Completed transaction CBOR contains zero outputs; aborting.');
    }

    const externalOutput = inspected.outputs.find((out) => out.address !== changeAddress);
    if (externalOutput) {
      throw new Error(
        'Safety check failed: completed transaction CBOR contains a recipient outside the connected wallet.',
      );
    }

    if (!inspected.hasMetadataLabel(DISASTERFUND_TEST_METADATA_LABEL)) {
      throw new Error(
        `Completed transaction CBOR is missing metadata label ${DISASTERFUND_TEST_METADATA_LABEL}.`,
      );
    }

    const finalFeeSummary = formatFeeSummary(inspected.feeLovelace);
    const preliminaryFeeSummary = formatFeeSummary(preliminaryFee);

    onStatusChange?.('built');

    return {
      unsignedTxHex,
      metadataLabel: DISASTERFUND_TEST_METADATA_LABEL,
      metadataPayload: { ...metadataPayload },
      changeAddress,
      inputCount: inspected.inputCount || utxos.length,
      outputCount: inspected.outputs.length,
      finalFeeLovelace: finalFeeSummary.lovelace,
      finalFeeAda: finalFeeSummary.ada,
      preliminaryFeeEstimateLovelace: preliminaryFeeSummary.lovelace,
      preliminaryFeeEstimateAda: preliminaryFeeSummary.ada,
      txSizeBytes,
      maxTxSizeBytes,
      epoch: protocolParams.epoch,
    };
  } catch (error) {
    onStatusChange?.('failed');
    throw new Error(formatMetadataBuildError(error));
  }
}

/**
 * Prompts Eternl for explicit CIP-30 transaction approval and submits the signed Preprod transaction.
 *
 * Notes:
 * - Never logs signed CBOR payloads or witness bytes.
 * - Handles wallet rejection explicitly as `cancelled`.
 * - A returned `txHash` means submitted to mempool (`submitted`), NOT confirmed.
 */
export async function signAndSubmitTestTx(
  options: SignAndSubmitTestTxOptions,
): Promise<SignAndSubmitTestTxResult> {
  const { wallet, unsignedTxHex, onStatusChange } = options;

  if (!unsignedTxHex || !/^[0-9a-fA-F]+$/.test(unsignedTxHex.trim())) {
    onStatusChange?.('failed');
    throw new Error('Cannot sign transaction: unsigned transaction CBOR hex is missing or invalid.');
  }

  const currentNetworkId = await wallet.getNetworkId();
  if (currentNetworkId !== 0) {
    onStatusChange?.('failed');
    throw new Error(
      'Eternl is no longer on Cardano Testnet (networkId 0). Switch Eternl to Preprod and rebuild.',
    );
  }

  onStatusChange?.('awaiting_signature');

  let signedTxHex: string;
  try {
    signedTxHex = await wallet.signTxReturnFullTx(unsignedTxHex.trim(), false);
  } catch (err) {
    const parsed = parseTxSigningError(err);
    if (parsed.cancelled) {
      onStatusChange?.('cancelled');
      return {
        status: 'cancelled',
        txHash: null,
        message: parsed.message,
      };
    }

    onStatusChange?.('failed');
    throw new Error(parsed.message);
  }

  onStatusChange?.('signed');

  try {
    const rawTxHash = await wallet.submitTx(signedTxHex);
    const txHash = rawTxHash.trim().toLowerCase();
    onStatusChange?.('submitted');

    return {
      status: 'submitted',
      txHash,
      message:
        'Transaction submitted via Eternl. Mempool acceptance is not final confirmation — verify block confirmations on Preprod below.',
    };
  } catch (err) {
    const parsed = parseTxSigningError(err);
    if (parsed.cancelled) {
      onStatusChange?.('cancelled');
      return {
        status: 'cancelled',
        txHash: null,
        message: parsed.message,
      };
    }

    onStatusChange?.('failed');
    throw new Error(parsed.message);
  }
}
