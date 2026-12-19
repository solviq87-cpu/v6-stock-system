import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { semanticsEntryGate } from '../public/nova/muse-wiring-envelope.mjs';
import { gate71, COLLISION_EXEMPT_71 } from '../public/nova/muse-batch71-envelope-collision.mjs';

test('batch73 EV10/FN080 合法碰撞字段不再被共享 gate 误杀', () => {
  assert.equal(dispatch423('EV10',
    { inputCount: 10, keptCount: 7, invalidatedCount: 3 }).state, 'partial');
  assert.equal(dispatch423('FN080',
    { route: '/api/research/stock-observation-status',
      queued: 1, running: 1, failed: 2, done: 3 }).state, 'partial');
});

test('batch73 值域外/勾稽错/嵌套模拟仍拒绝，不洗白', () => {
  assert.equal(dispatch423('EV10',
    { inputCount: 10, keptCount: 7, invalidatedCount: 2 }).state, 'rejected');
  assert.equal(dispatch423('EV10',
    { inputCount: 10, keptCount: 13, invalidatedCount: -3 }).state, 'rejected');
  assert.equal(dispatch423('FN080',
    { route: '/api/research/stock-observation-status',
      queued: 1, running: 1, failed: -1, done: 3 }).state, 'rejected');
  assert.equal(dispatch423('FN080',
    { route: '/api/research/stock-observation-status', queued: 1, running: 1,
      failed: 2, done: 3, extra: { simulated: true } }).state, 'rejected');
  // 其他编号同名字段不豁免
  assert.equal(semanticsEntryGate('EV12', { failed: 2 }).ok, false);
});

test('batch73 gate71 与直调 gate 一致，表仍 21 编号', () => {
  assert.equal(Object.keys(COLLISION_EXEMPT_71).length, 21);
  const p = { inputCount: 10, keptCount: 7, invalidatedCount: 3 };
  assert.equal(gate71('EV10', p).ok, semanticsEntryGate('EV10', p).ok);
  assert.deepEqual(gate71('EV10', p).stripped, ['invalidatedCount']);
  assert.equal(p.invalidatedCount, 3); // 原载荷不修改
});
