import test from 'node:test';
import assert from 'node:assert/strict';
import { payloadRejection, rowRejection } from '../public/nova/muse-wiring-state.mjs';

test('market snapshot flags never override account or session rejection', () => {
  for (const reject of [payloadRejection, rowRejection]) {
    assert.equal(reject({ marketFrozen: true, status: 'market-frozen' }), null);
    for (const flag of [{ accountFrozen: true }, { sessionFrozen: true },
      { locked: true }, { accountStatus: 'market-frozen' }, { status: 'frozen' },
      { status: 'market-frozen-denied' }, { marketFrozen: 'yes' }]) {
      assert.ok(reject({ marketFrozen: true, ...flag }), JSON.stringify(flag));
    }
  }
});
