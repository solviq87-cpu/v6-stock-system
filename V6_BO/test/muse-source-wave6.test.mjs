import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE6_SOURCES, wave6UsableAsPrimary, etfPremium, ahPremium,
  guardEventEvidence, guardLianbanRow } from '../public/nova/muse-source-wave6.mjs';

test('wave6 registry pending never primary', () => {
  assert.equal(WAVE6_SOURCES.length, 8);
  assert.equal(wave6UsableAsPrimary('lianban-ccby'), true);
  assert.equal(wave6UsableAsPrimary('wmshare'), false);
  assert.equal(wave6UsableAsPrimary('tqsdk-free'), false);
  assert.equal(wave6UsableAsPrimary('nope'), false);
});
test('etf premium calculated, missing iopv undetermined', () => {
  const r = etfPremium({ price: 1.02, iopv: 1.0, priceTs: 1000, iopvTs: 2000, underlyingOpen: true });
  assert.equal(r.status, 'ok'); assert.ok(Math.abs(r.value - 2) < 1e-9);
  assert.equal(etfPremium({ price: 1, iopv: null, priceTs: 1, iopvTs: 1 }).usable, false);
  assert.equal(etfPremium({ price: 1, iopv: 1, priceTs: 0, iopvTs: 999999 }).usable, false);
});
test('ah premium calculated with aligned ts', () => {
  const r = ahPremium({ aPrice: 11, hPrice: 10, hkdCny: 0.92, aTs: 1000, hTs: 2000, fxTs: 3000 });
  assert.equal(r.status, 'ok'); assert.ok(r.value > 19 && r.value < 20);
  assert.equal(ahPremium({ aPrice: 11, hPrice: 10, hkdCny: 0.92, aTs: 0, hTs: 9999999, fxTs: 0 }).usable, false);
});
test('event evidence lookahead guard', () => {
  const row = { source: 'cninfo', sourceId: 'a1', publishTs: 5000 };
  assert.equal(guardEventEvidence(row, { decisionTs: 4000 }).usable, false);
  assert.equal(guardEventEvidence(row, { decisionTs: 6000 }).usable, true);
  assert.equal(guardEventEvidence({ publishTs: 1 }, { decisionTs: 2 }).usable, false);
});
test('lianban attribution attached', () => {
  const r = guardLianbanRow({ code: '600000' });
  assert.equal(r.usable, true); assert.match(r.attribution, /CC BY 4\.0/);
});
