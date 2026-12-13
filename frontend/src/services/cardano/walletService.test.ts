import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatShortAddress,
  formatWalletError,
  identifyCardanoNetwork,
  lovelaceToAdaString,
} from './walletUtils';

test('identifyCardanoNetwork separates Preprod testnet (ID 0) from Mainnet (ID 1) and unknown', () => {
  const preprod = identifyCardanoNetwork(
    0,
    'addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp',
  );
  assert.equal(preprod.kind, 'preprod-testnet');
  assert.equal(preprod.isAllowedForPreprod, true);

  const mainnet = identifyCardanoNetwork(
    1,
    'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwqfjkjv7',
  );
  assert.equal(mainnet.kind, 'mainnet');
  assert.equal(mainnet.isAllowedForPreprod, false);

  const mismatchedAddr = identifyCardanoNetwork(
    0,
    'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwqfjkjv7',
  );
  assert.equal(mismatchedAddr.kind, 'mainnet');
  assert.equal(mismatchedAddr.isAllowedForPreprod, false);

  const unknown = identifyCardanoNetwork(undefined, '');
  assert.equal(unknown.kind, 'unknown');
  assert.equal(unknown.isAllowedForPreprod, false);
});

test('lovelaceToAdaString converts lovelace BigInt accurately without floating-point drift', () => {
  assert.equal(lovelaceToAdaString('0'), '0.00 ADA');
  assert.equal(lovelaceToAdaString('2500000'), '2.50 ADA');
  assert.equal(lovelaceToAdaString('1000000001'), '1,000.000001 ADA');
  assert.throws(() => lovelaceToAdaString('-10'));
});

test('formatShortAddress abbreviates long Cardano Bech32 addresses safely', () => {
  const full =
    'addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp';
  const short = formatShortAddress(full);
  assert.equal(short, 'addr_test1qz2f...wq2ytjqp');
});

test('formatWalletError produces clear user-friendly messages for rejections and locked state', () => {
  assert.match(
    formatWalletError(new Error('{"code":-3,"info":"User declined sign tx"}')),
    /cancelled or rejected/i,
  );
  assert.match(formatWalletError(new Error('Wallet account is locked')), /locked/i);
});
