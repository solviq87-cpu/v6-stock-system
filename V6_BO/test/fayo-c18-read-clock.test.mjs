import test from 'node:test';
import assert from 'node:assert/strict';
import {extractC18} from '../public/nova/muse-p1a43-extract.mjs';
import {dispatchP1a43} from '../public/nova/muse-p1a-closeout.mjs';
import {dispatchIntegrated} from '../public/nova/muse-integration-hub.mjs';

const t = '2026-12-25T15:00:00+08:00';
const at = Date.parse(t);
const row = { amount: 0, ratioPct: 0, unit: '元', source: 'sample', clockAt: t,
  isEstimate: false, claimedAsTrade: true };
for (const [label, opts, ready] of [
  ['valid timestamp', { nowAt: t }, true],
  ['valid equivalent clocks', { now: at, nowAt: t }, true],
  ['valid fallback', { now: t }, true],
  ['one millisecond early', { nowAt: at - 1 }, false],
  ['missing timezone', { nowAt: '2026-12-26T11:00:00' }, false],
  ['impossible date', { nowAt: '2027-02-30T21:10:00+08:00' }, false],
  ['rollover to next day', { nowAt: '2026-12-31T24:00:00Z' }, false],
  ['null plus valid fallback', { nowAt: null, now: at }, false],
  ['non-finite plus valid fallback', { nowAt: NaN, now: at }, false],
  ['conflicting clocks', { nowAt: at, now: at + 1 }, false]
]) {
  test('C18 reads the original cutoff consistently, ' + label, () => {
    const expected = extractC18(row, opts);
    assert.equal(expected.state === 'ready', ready);
    for (const dispatch of [dispatchP1a43, dispatchIntegrated]) {
      const r = dispatch('C18', row, opts);
      assert.equal(r.state, expected.state);
      assert.equal(r.tradeClaimAllowed, ready);
      assert.equal(r.amount, 0);
      assert.equal(r.ratioPct, 0);
      assert.equal(r.realPayloadVerified, false);
      assert.equal(r.signoffDelta, 0);
    }
  });
}
