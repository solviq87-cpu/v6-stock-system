import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyState, STATE_LABELS } from '../public/nova/muse-wiring-batch1.mjs';
import { extractRows, executeCardQuery } from '../public/nova/muse-wiring-cards.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';
import { noLookahead } from '../public/nova/takeover-05.mjs';

test('batch17c classifyState simulated never ok', () => {
  assert.equal(classifyState({ data: { simulated: true, rows: [1] } }), 'simulated');
  assert.equal(classifyState({ data: { data: { mock: true } } }), 'simulated');
  assert.equal(classifyState({ data: [{ simulated: true, code: '600000' }] }), 'simulated');
  assert.equal(STATE_LABELS.simulated, '模拟数据（非真实）');
});

test('batch17c extractRows simulated rows not usable', () => {
  assert.deepEqual(extractRows({ simulated: true, rows: [{ code: '600000' }] }), []);
  assert.equal(extractRows({ rows: [{ code: '600000' }] }).length, 1);
});

test('batch17c executeCardQuery simulated route not 数据正常', async () => {
  const client = { api: async () => ({ simulated: true, rows: [{ code: '600000', price: 10 }] }) };
  const r = await executeCardQuery(client, 'C01', { role: 'view' });
  assert.equal(r.routeStates['/api/state'].state, 'simulated');
  assert.notEqual(r.routeStates['/api/state'].label, '数据正常');
});

test('batch17c pipeline empty input blocked not crash', () => {
  const r = runPipeline({});
  assert.equal(r.verdict.status, 'blocked');
  assert.deepEqual(noLookahead([], undefined).violations, ['decision-time-missing']);
  assert.deepEqual(noLookahead('x', 1).violations, ['input-invalid']);
});
