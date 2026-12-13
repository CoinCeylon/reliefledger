import test from 'node:test';
import assert from 'node:assert/strict';
import {
  balanceSubmitAndReconcileWithLace,
  selectMidnightExecutionMode,
} from './laceAssistedPocService';

test('selectMidnightExecutionMode chooses backend-automated, lace-assisted, or unavailable safely', () => {
  assert.equal(
    selectMidnightExecutionMode({ ok: true, blockchainReady: true, provingReady: true }),
    'backend-automated',
  );
  assert.equal(
    selectMidnightExecutionMode({ ok: true, blockchainReady: false, provingReady: true }),
    'lace-assisted',
  );
  assert.equal(
    selectMidnightExecutionMode({ ok: true, blockchainReady: false, provingReady: false }),
    'unavailable',
  );
  assert.equal(
    selectMidnightExecutionMode({ ok: false, blockchainReady: false, provingReady: true }),
    'unavailable',
  );
  assert.equal(selectMidnightExecutionMode(null), 'unavailable');
});

test('balanceSubmitAndReconcileWithLace translates Lace rejection errors safely', async () => {
  await assert.rejects(
    () =>
      balanceSubmitAndReconcileWithLace({
        connectedApi: {
          balanceUnsealedTransaction: async () => {
            throw {
              type: 'DAppConnectorAPIError',
              code: 'Rejected',
              reason: 'User declined',
            };
          },
          submitTransaction: async () => {},
        },
        preBindingTxHex: '00'.repeat(16),
        operationId: 'op-1',
        reconcileUrl: 'http://127.0.0.1:8789/poc/reconcile',
      }),
    /Connection or permission request was rejected in Lace Midnight\./,
  );
});
