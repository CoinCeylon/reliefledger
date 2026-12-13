import type { Protocol } from '@meshsdk/common';
import { Transaction, TxCBOR } from '@meshsdk/core-cst';
import { MeshTxBuilder } from '@meshsdk/transaction';
import type {
  BuiltMetadataTestTx,
  ReportAnchorMetadataPayload,
  TxLifecycleStatus,
} from '../../types/cardano';
import {
  buildMetadataOnlyTestTxCore,
  signAndSubmitTestTx,
  type CardanoSigningWallet,
  type DecodedUnsignedTxInspection,
  type SignAndSubmitTestTxOptions,
  type SignAndSubmitTestTxResult,
  type TxBuilderFactory,
  type TxBuilderLike,
  type UnsignedTxInspector,
} from './txLifecycle';

export {
  signAndSubmitTestTx,
  type CardanoSigningWallet,
  type DecodedUnsignedTxInspection,
  type SignAndSubmitTestTxOptions,
  type SignAndSubmitTestTxResult,
  type TxBuilderFactory,
  type TxBuilderLike,
  type UnsignedTxInspector,
};

export interface BuildMetadataTestTxOptions {
  wallet: CardanoSigningWallet;
  protocolParams: Protocol;
  onStatusChange?: (status: TxLifecycleStatus) => void;
  createTxBuilder?: TxBuilderFactory;
  inspectUnsignedTx?: UnsignedTxInspector;
}

export interface BuildReportAnchorTxOptions extends BuildMetadataTestTxOptions {
  metadataPayload: ReportAnchorMetadataPayload;
}

function defaultCreateTxBuilder(protocolParams: Protocol): TxBuilderLike {
  return new MeshTxBuilder({ params: protocolParams });
}

function defaultInspectUnsignedTx(unsignedTxHex: string): DecodedUnsignedTxInspection {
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
}

/**
 * Browser entrypoint for building a Milestone 2B unsigned metadata-only Preprod transaction
 * backed by `@meshsdk/transaction`'s `MeshTxBuilder` and `@meshsdk/core-cst` CBOR decoding.
 */
export async function buildMetadataOnlyTestTx(
  options: BuildMetadataTestTxOptions,
): Promise<BuiltMetadataTestTx> {
  return buildMetadataOnlyTestTxCore({
    wallet: options.wallet,
    protocolParams: options.protocolParams,
    onStatusChange: options.onStatusChange,
    createTxBuilder: options.createTxBuilder ?? defaultCreateTxBuilder,
    inspectUnsignedTx: options.inspectUnsignedTx ?? defaultInspectUnsignedTx,
  });
}

/**
 * Browser entrypoint for building a Milestone 2 unsigned Preprod transaction anchoring
 * a canonical SHA-256 report hash under label 100000 (`df-report-v1`).
 */
export async function buildReportAnchorTx(
  options: BuildReportAnchorTxOptions,
): Promise<BuiltMetadataTestTx> {
  return buildMetadataOnlyTestTxCore({
    wallet: options.wallet,
    protocolParams: options.protocolParams,
    metadataPayload: options.metadataPayload,
    onStatusChange: options.onStatusChange,
    createTxBuilder: options.createTxBuilder ?? defaultCreateTxBuilder,
    inspectUnsignedTx: options.inspectUnsignedTx ?? defaultInspectUnsignedTx,
  });
}
