// P3-A 写链 89 条分类 + 简单 12 条离线干跑（2026-12-19）。
// 全部 mock client，proof='isolated'、countsAsReal=false，不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P3A_GROUPS, classifyP3a, runP3aDryRun }
  from '../public/nova/muse-p3a-write-classify.mjs';

test('P3A-1 分类互斥合计 89', () => {
  assert.equal(P3A_GROUPS.simple.length, 12);
  assert.equal(P3A_GROUPS.medium.length, 19);
  assert.equal(P3A_GROUPS.complex.length, 58);
  const all = [...P3A_GROUPS.simple, ...P3A_GROUPS.medium,
    ...P3A_GROUPS.complex];
  assert.equal(new Set(all).size, 89);
  assert.equal(classifyP3a('FD163').tier, 'simple');
  assert.equal(classifyP3a('FD064').tier, 'medium');
  assert.equal(classifyP3a('FD187').tier, 'complex');
  assert.equal(classifyP3a('XX000'), null);
});

test('P3A-2 简单 12 条干跑闭环（plan+POST+回读+字段绑定）', async () => {
  for (const id of P3A_GROUPS.simple) {
    const r = await runP3aDryRun(id, 'ok', { role: 'edit' });
    assert.equal(r.ok, true, id + ' ' + JSON.stringify(r));
    assert.equal(r.state, 'done', id);
    assert.equal(r.calls, 2, id); // POST + GET 回读
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.proof, 'isolated', id);
  }
});

test('P3A-3 失败终态不报成功（每路由抽 1 条）', async () => {
  for (const id of ['FD163', 'FD128', 'FD113', 'FN019']) {
    const view = await runP3aDryRun(id, 'view', { role: 'edit' });
    assert.equal(view.ok, false, id);
    assert.equal(view.calls, 0, id);
    const disabled = await runP3aDryRun(id, 'disabled', { role: 'edit' });
    assert.equal(disabled.ok, false, id);
    assert.equal(disabled.state, 'disabled', id);
    assert.equal(disabled.calls, 0, id);
    const unknown = await runP3aDryRun(id, 'unknown', { role: 'edit' });
    assert.equal(unknown.ok, false, id);
    assert.equal(unknown.state, 'error-unknown', id);
    const mismatch = await runP3aDryRun(id, 'mismatch', { role: 'edit' });
    assert.equal(mismatch.ok, false, id);
    assert.notEqual(mismatch.state, 'done', id);
  }
});

test('P3A-4 非简单条不干跑、不调用', async () => {
  for (const id of ['FD187', 'FD064', 'FN055', 'FD264']) {
    const r = await runP3aDryRun(id, 'ok', { role: 'edit' });
    assert.equal(r.ok, false, id);
    assert.equal(r.state, 'not-simple', id);
    assert.equal(r.calls, 0, id);
  }
});

// 红队 P3-A H4 永久回归：直调未知场景 unsupported 零调用（不抛错）。
test('P3A-5 H4 runP3aDryRun未知场景unsupported零调用', async () => {
  for (const bogus of ['bogus', 'OK', ' ok', 'replay', ['ok'], null, 0,
      Object.create(null), Symbol('x')]) {
    const r = await runP3aDryRun('FD163', bogus, { role: 'edit' });
    assert.equal(r.state, 'unsupported-scenario', String(typeof bogus));
    assert.equal(r.ok, false, String(typeof bogus));
    assert.equal(r.calls, 0, String(typeof bogus));
  }
});
