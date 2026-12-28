import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE10_SOURCES, wave10Primary, wave10UsableAsPrimary,
         labelDelayed, checkConstituentWeights, edgarGuard }
  from '../public/nova/muse-source-wave10.mjs';

test('only verified official delayed/daily are primary', () => {
  assert.equal(wave10Primary('hk-quote-breadth')?.id, 'hkex-securities-delayed');
  assert.equal(wave10Primary('index-constituent-weights'), null);
  assert.equal(wave10UsableAsPrimary('sgx-a50-night'), false);
  assert.ok(WAVE10_SOURCES.every(s => s.id && s.field && s.status));
});

test('delayed labelling never realtime, evidence only', () => {
  const r = labelDelayed('hkex-securities-delayed', { price: 100 });
  assert.equal(r.usable, true); assert.equal(r.delayMin, 15);
  assert.equal(r.asRealtime, false); assert.equal(r.evidenceOnly, true);
  assert.equal(labelDelayed('ftse-russell-constituent-weights', {}).usable, false);
  assert.equal(labelDelayed('cme-equity-futures-delayed', {}).delayMin, 60);
});

test('constituent weights must be full ~100%', () => {
  assert.equal(checkConstituentWeights([{code:'A',weightPct:60},{code:'B',weightPct:40}]).usable, true);
  assert.equal(checkConstituentWeights([{code:'A',weightPct:60}]).usable, false);
  assert.equal(checkConstituentWeights([]).usable, false);
});

test('edgar guard UA + rate', () => {
  assert.equal(edgarGuard('Fayo research contact@example.com', 0).usable, true);
  assert.equal(edgarGuard('', 0).usable, false);
  assert.equal(edgarGuard('x y z', 10).usable, false);
});
