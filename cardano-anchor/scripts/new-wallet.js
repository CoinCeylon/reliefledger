// Creates a brand-new TESTNET wallet and prints its words and address.
// Run once:  npm run new-wallet
// Then paste the 24 words into .env as CARDANO_WALLET_MNEMONIC and fund the
// address from the Cardano Preprod faucet.

import { MeshWallet } from '@meshsdk/core';

const words = MeshWallet.brew();
const wallet = new MeshWallet({
  networkId: 0,
  key: { type: 'mnemonic', words },
});
if (typeof wallet.init === 'function') await wallet.init();

const address =
  typeof wallet.getChangeAddressBech32 === 'function'
    ? await wallet.getChangeAddressBech32()
    : await wallet.getChangeAddress();

console.log('\nSecret words (TESTNET ONLY, keep private, put in .env):\n');
console.log(words.join(' '));
console.log('\nAddress to fund with test ADA (Preprod faucet):\n');
console.log(address);
console.log('\nFaucet: https://docs.cardano.org/cardano-testnets/tools/faucet/\n');
