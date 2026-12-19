// 326 波16 C5a 四池 POST 35：池语义裁决前只做本地执行回读，
// 不转完整。原反例：伪造 pool 结果（零 apply/串字段/串档状态）
// 此前可展示 ok；quote 字段名册值被通用正则误杀。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dispatchP3a58Isolated }
  from '../public/nova/muse-integration-hub.mjs';
import { P3A50_POOL35_IDS, P3A50_POOL35_CASES,
  runPool35LocalExecutionReadback }
  from '../public/nova/muse-p3a50-task11-pool35.mjs';
import { p3a69DisplayModel }
  from '../public/nova/muse-p3a69-entry-display.mjs';

test('W16-1 本地执行回读35逐编号:四池9/9/9/8,裁决前不转', () => {
  const r = runPool35LocalExecutionReadback({ role: 'edit' });
  assert.equal(r.total, 35);
  assert.equal(r.localOkCount, 35);
  assert.deepEqual(Object.fromEntries(Object.entries(r.byRoute)
    .map(([k, v]) => [k, [v.total, v.localOk]])), {
    '/api/quant-picks': [9, 9], '/api/auction-resonance': [9, 9],
    '/api/intraday-strong': [9, 9], '/api/wash-trend': [8, 8] });
  assert.deepEqual(r.rows.map((x) => x.id), [...P3A50_POOL35_IDS]);
  for (const row of r.rows) {
    assert.equal(row.ok, true, row.id);
    assert.equal(row.state, 'response-ok', row.id);
    assert.equal(row.applyCount, 1, row.id);
    assert.equal(row.replayed, true, row.id);
    assert.equal(row.readbackOk, true, row.id);
    assert.equal(row.poolRoute, P3A50_POOL35_CASES[row.id].route);
    assert.equal(row.field, P3A50_POOL35_CASES[row.id].field);
    assert.equal(row.realPost, false, row.id);
    assert.equal(row.countsAsReal, false, row.id);
    for (const k of ['fieldValue', 'stats', 'note', 'reason',
      'readbackBinding']) assert.equal(k in row, false, `${row.id}:${k}`);
  }
  // 语义未裁决：本地 ok 不转完整、不计签收
  assert.equal(r.semanticsStatus, 'pending-adjudication');
  assert.equal(r.transferable, false);
  assert.equal(r.signoffDelta, 0);
  assert.equal(r.writeState, 'pending-backend-contract');
  assert.ok(r.blockers.includes('pool-semantics-vs-production'));
  // 非 edit 零执行
  for (const opts of [{}, { role: 'view' }, { role: 'EDIT' }]) {
    const bad = runPool35LocalExecutionReadback(opts);
    assert.equal(bad.ok, false);
    assert.equal(bad.total, 0);
    assert.equal(bad.transferable, false);
  }
});

test('W16-2 原反例:伪造pool ok(零apply/串字段/串档)未判定', async () => {
  const base = await dispatchP3a58Isolated('FD187', 'ok',
    { role: 'edit' });
  assert.equal(p3a69DisplayModel('FD187', base).ok, true);
  const cases = [
    [{ ...base, applyCount: 0 }, 'pool-apply-missing'],
    [{ ...base, applyCount: undefined }, 'pool-apply-missing'],
    [{ ...base, field: 'count' }, 'pool-field-mismatch'],
    [{ ...base, field: undefined }, 'pool-field-mismatch'],
    [{ ...base, state: 'isolated-ok' }, 'pool-state-mismatch'],
    [{ ...base, state: 'done' }, 'pool-state-mismatch'],
  ];
  for (const [input, code] of cases) {
    const m = p3a69DisplayModel('FD187', input);
    assert.equal(m.state, 'undecided', code);
    assert.equal(m.ok, false, code);
    assert.equal(m.reasonCode, code);
  }
});

test('W16-3 全35真派发展示ok且field逐编号绑定(含quote三条)', async () => {
  for (const id of P3A50_POOL35_IDS) {
    const r = await dispatchP3a58Isolated(id, 'ok', { role: 'edit' });
    const m = p3a69DisplayModel(id, r);
    assert.equal(m.ok, true, id);
    assert.equal(m.state, 'response-ok', id);
    assert.equal(m.field, P3A50_POOL35_CASES[id].field, id);
    assert.equal(m.applyCount, 1, id);
    assert.equal(m.writeState, 'pending-backend-contract', id);
    assert.equal(m.realPost, false, id);
  }
  // wash 无 quote 字段不对称如实保留，不擅自统一
  assert.equal(Object.values(P3A50_POOL35_CASES)
    .filter((c) => c.route === '/api/wash-trend'
      && c.field.includes('quote')).length, 0);
});

test('W16-4 零真实POST:pool面源码无网络调用面', () => {
  for (const f of ['muse-p3a50-task11-pool35.mjs',
    'muse-p3a69-entry-display.mjs']) {
    const src = readFileSync(new URL(
      `../public/nova/${f}`, import.meta.url), 'utf8');
    const code = src.split('\n')
      .filter((l) => !l.trim().startsWith('//')).join('\n');
    assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/
      .test(code), false, f);
  }
});
