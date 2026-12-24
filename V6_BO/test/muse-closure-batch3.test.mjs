// 第三批永久回归：FD逐卡/模拟契约不冒充真实/写闭环隔离/入口候选/RT095如实。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fdSpecsForCard, fdCardCoverage, validateCardPayload, simulateContract,
  createIsolatedWriteLoop, candidateEntryPlan, rt095Status, closureBatch3Summary }
  from '../public/nova/muse-closure-batch3.mjs';

test('FD逐卡覆盖如实：40卡23有绑定17为0不虚构', () => {
  const cov = fdCardCoverage();
  assert.equal(cov.cards, 40); assert.equal(cov.totalFieldBindings, 268);
  assert.equal(cov.cardsWithFields, 23);
  assert.equal(fdSpecsForCard('C36').length, 0);
  assert.ok(fdSpecsForCard('C01').length > 0);
  assert.equal(fdSpecsForCard('NOPE'), null);
});

test('无回包全missing不假成功；业务拒绝rejected', () => {
  const r = validateCardPayload('C01', {});
  assert.equal(r.state, 'missing'); assert.equal(r.summary.ok, 0);
  const rej = validateCardPayload('C01', { '/api/diag': { ok: false }, '/api/state': { ok: false } });
  assert.equal(rej.state, 'rejected');
});

test('模拟契约恒标注simulated不计真实', () => {
  const s = simulateContract('C01', { '/api/diag': { ok: true } });
  assert.equal(s.simulated, true); assert.equal(s.countsAsReal, false);
  assert.equal(s.level, 'partial');
});

test('写闭环隔离：确认/幂等/回读/重放/冲突/查看拒绝', async () => {
  let applied = 0; const store = {};
  const loop = createIsolatedWriteLoop({
    apply: async (route, body) => { applied++; Object.assign(store, body); return { ok: true, applied: true, id: 'w1', ...body }; },
    readback: async () => ({ items: [{ ...store }] }),
  });
  const body = { code: '600000', enabled: true };
  assert.equal((await loop.execute({ route: '/api/fast-stock-moves/watch', role: 'edit', body, idempotencyKey: 'key-0001' })).state, 'needs-confirm');
  assert.equal((await loop.execute({ route: '/api/fast-stock-moves/watch', role: 'view', body, confirmed: true, idempotencyKey: 'key-0001' })).state, 'rejected');
  const ok = await loop.execute({ route: '/api/fast-stock-moves/watch', role: 'edit', body, confirmed: true, subject: 'u1', idempotencyKey: 'key-0001' });
  assert.equal(ok.state, 'verified-isolated'); assert.equal(applied, 1);
  const replay = await loop.execute({ route: '/api/fast-stock-moves/watch', role: 'edit', body, confirmed: true, subject: 'u1', idempotencyKey: 'key-0001' });
  assert.equal(replay.replayed, true); assert.equal(applied, 1);
  const conflict = await loop.execute({ route: '/api/fast-stock-moves/watch', role: 'edit', body: { code: '000001', enabled: false }, confirmed: true, subject: 'u1', idempotencyKey: 'key-0001' });
  assert.equal(conflict.state, 'conflict'); assert.equal(applied, 1);
});

test('写回读不一致不报成功；未注入不假执行', async () => {
  const bad = createIsolatedWriteLoop({ apply: async () => ({ ok: true, applied: true, id: 'w2' }),
    readback: async () => ({ code: '000001', enabled: false }) });
  const r = await bad.execute({ route: '/api/fast-stock-moves/watch', role: 'edit',
    body: { code: '600000', enabled: true }, confirmed: true, subject: 'u1', idempotencyKey: 'key-0002' });
  assert.equal(r.ok, false); assert.equal(r.state, 'readback-mismatch');
  const none = createIsolatedWriteLoop({});
  assert.equal((await none.execute({ route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'paper-a' }, confirmed: true, subject: 'u1', idempotencyKey: 'key-0003' })).state, 'missing');
});

test('入口候选四步不切生产；RT095冲突如实不放开', () => {
  const plan = candidateEntryPlan('view');
  assert.equal(plan.productionSwitch, false);
  assert.deepEqual(plan.steps.map(s => s.step), ['market', 'pools', 'stock', 'kline']);
  assert.ok(plan.steps.every(s => s.fdFields > 0));
  const rt = rt095Status();
  assert.equal(rt.state, 'conflict-pending-main');
  assert.equal(rt.viewAllowed, false); assert.equal(rt.editAllowed, true);
  assert.equal(closureBatch3Summary().level, 'partial');
});
