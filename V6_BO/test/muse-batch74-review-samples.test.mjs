import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveCoreInputs } from '../public/nova/muse-core-chain.mjs';
import { wireBatch71Line06, applyWire06ToCoreInputs } from '../public/nova/muse-batch72-wire06.mjs';
import { adaptCoreChainHealth } from '../public/nova/muse-batch72-wire04.mjs';

const rows = Array.from({length: 32}, (_, i) => ({
  code: String(600000 + i), freezeHash: 'h' + i,
  windows: [{days: 20, change: i % 3 === 0 ? -2 : 3},
            {days: 20, change: i === 0 ? 9 : (i % 3 === 0 ? -2 : 3)}],
}));
const payload = {result: {day: '2026-12-17', status: 'ok', rows}};

test('batch74 core-chain 逐样本溯源且冲突键剔除', () => {
  const d = deriveCoreInputs({code: '600001', role: 'edit', today: '2026-12-19', pickReviewPayload: payload});
  assert.equal(d.reviewSamples.length, 31); // 600000 同期限异值剔除
  assert.deepEqual(d.reviewReturns, d.reviewSamples.map(s => s.returnPct));
  for (const s of d.reviewSamples) {
    assert.match(s.code, /^\d{6}$/); assert.ok(s.freezeHash);
    assert.equal(s.horizonDays, 20); assert.equal(s.signalDate, '2026-12-17');
    assert.equal(s.source, '/api/decision-center/pick-review');
  }
  const health = adaptCoreChainHealth(d);
  assert.notEqual(health.status, 'unknown-no-provenance');
  assert.equal(health.acceptance, 'not-formally-accepted');
});

test('batch74 wire06 溯源样本同批填充不拼凑', () => {
  const wire = wireBatch71Line06({code: '600001', day: '2026-12-17', today: '2026-12-19',
    pickReviewPayload: JSON.parse(JSON.stringify(payload))});
  assert.ok(Array.isArray(wire.coreChain.reviewSamples));
  assert.deepEqual(wire.coreChain.reviewReturns, wire.coreChain.reviewSamples.map(s => s.returnPct));
  const applied = applyWire06ToCoreInputs({}, wire);
  assert.deepEqual(applied.reviewSamples, wire.coreChain.reviewSamples);
  const preset = applyWire06ToCoreInputs({reviewReturns: [1]}, wire);
  assert.equal(preset.reviewSamples, undefined); // 既有收益不拼外来溯源
});
