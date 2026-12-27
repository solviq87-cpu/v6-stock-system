import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
// P3-A 入口异步展示适配专项（中央集成路5）：19 已接 + 内部50，
// 派发由测试注入 hub 真函数（只读 import，不改共享 candidate/hub），
// 全内存零真实 POST。原反例：sensitive15 双路由状态分叉、
// 串项/自称真实、敏感字段回显、在途结果串项写回。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dispatchP3aWriteIsolated, dispatchP3a58Isolated }
  from '../public/nova/muse-integration-hub.mjs';
import { P3A58_EXTERNAL8_IDS }
  from '../public/nova/muse-p3a58-sensitive-isolated.mjs';
import { P3A69_IDS, P3A69_WIRED19_IDS, P3A69_INTERNAL50_IDS,
  P3A69_ENTRY_WIRING, p3a69Reconcile, p3a69Group,
  p3a69DisplayModel, createP3a69DisplayGuard,
  runP3a69EntryDisplay, runP3a69EntrySummary }
  from '../public/nova/muse-p3a69-entry-display.mjs';

const INJECT = { role: 'edit',
  dispatchWrite: dispatchP3aWriteIsolated,
  dispatch58: dispatchP3a58Isolated };

test('P3A69-1 对账 69=19+50(pool35+sensitive15) 互斥,零真实POST', () => {
  const r = p3a69Reconcile();
  assert.deepEqual([r.total, r.unique, r.wired19, r.internal50,
    r.pool35, r.sensitive15], [69, 69, 19, 50, 35, 15]);
  assert.deepEqual(r.overlap, []);
  assert.equal(r.disjoint, true);
  // 现状如实：候选页异步展示仍 19，50 待中央接线，不冒充已覆盖
  assert.equal(P3A69_ENTRY_WIRING.candidateAsyncDisplay, 19);
  assert.equal(P3A69_ENTRY_WIRING.pendingCentralWiring, 50);
  assert.equal(P3A69_ENTRY_WIRING.signoffDelta, 0);
  for (const id of P3A58_EXTERNAL8_IDS)
    assert.equal(p3a69Group(id), null, id);
  const src = readFileSync(new URL(
    '../public/nova/muse-p3a69-entry-display.mjs', import.meta.url),
    'utf8');
  const code = src.split('\n')
    .filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(code),
    false);
  assert.equal(/muse-integration-hub|muse-candidate/.test(
    src.split('\n').filter((l) => l.startsWith('import')).join('\n')),
  false);
});

test('P3A69-2 hub真派发注入:69个原编号保留，61项隔离执行与8项撤销分列,状态分档如实', async () => {
  const s = await runP3a69EntrySummary(INJECT);
  assert.equal(s.total, 69);
  assert.deepEqual(s.byGroup, { wired19: 19, internal50: 50 });
  assert.deepEqual(s.byState, { retired:8,done:2,'isolated-query-ok':9,
    'response-ok': 35, 'isolated-ok': 15 });
  assert.equal(s.isolatedOkCount, 61);
  assert.equal(s.pendingWriteStateCount, 50);
  assert.equal(s.realPost, false);
  assert.equal(s.countsAsReal, false);
  assert.equal(s.signoffDelta, 0);
  for (const r of s.results) {
    if(retiredOwnerItem(r.id)){
      assert.equal(r.state,'retired');assert.equal(r.ok,false);assert.equal(r.realPost,false);
      assert.equal(r.callCount,0);assert.equal(r.applyCount,0);assert.match(r.text,/取消/);continue;
    }
    assert.equal(r.ok, true, r.id);
    assert.equal(r.realPost, false, r.id);
    assert.match(r.text, /不执行真实写/);
    assert.match(r.text, /not-formally-accepted/);
    for (const k of ['fieldValue', 'ack', 'stats', 'note', 'reason',
      'calls']) assert.equal(k in r, false, `${r.id}:${k}`);
  }
  assert.deepEqual(s.results.map((r) => r.id), [...P3A69_IDS]);
});

test('P3A69-3 role/场景/未知编号零派发 fail-closed', async () => {
  let calls = 0;
  const spy = async () => { calls++; return {}; };
  for (const opts of [{}, { role: 'view' }, { role: 'EDIT' },
    { role: ' edit ' }, { role: null },
    { role: 'edit', scenario: 'conflict' },
    { role: 'edit', scenario: 'replay' }]) {
    const r = await runP3a69EntryDisplay('FD187',
      { ...opts, dispatchWrite: spy, dispatch58: spy });
    assert.equal(r.ok, false, JSON.stringify(opts));
  }
  for (const id of [P3A58_EXTERNAL8_IDS[0], 'FD999', '', null, 42]) {
    const r = await runP3a69EntryDisplay(id,
      { role: 'edit', dispatchWrite: spy, dispatch58: spy });
    assert.equal(r.state, 'undecided');
    assert.equal(r.reasonCode, 'not-p3a69');
  }
  // 缺对应组派发函数零调用（19 不得借道 58、50 不得借道 write）
  assert.equal((await runP3a69EntryDisplay(P3A69_WIRED19_IDS.find(id => !retiredOwnerItem(id)),
    { role: 'edit', dispatch58: spy })).reasonCode,
  'dispatch-missing');
  assert.equal((await runP3a69EntryDisplay(P3A69_INTERNAL50_IDS[0],
    { role: 'edit', dispatchWrite: spy })).reasonCode,
  'dispatch-missing');
  assert.equal(calls, 0);
});

test('P3A69-4 原反例:sensitive15双路由分叉只认p3a58,write结果未判定', async () => {
  const id = 'FD088';
  const via58 = await dispatchP3a58Isolated(id, 'ok', { role: 'edit' });
  const viaWrite = await dispatchP3aWriteIsolated(id, 'ok',
    { role: 'edit' });
  assert.equal(via58.state, 'isolated-ok');
  assert.equal(viaWrite.state, 'pending-backend-contract');
  const good = p3a69DisplayModel(id, via58);
  assert.equal(good.ok, true);
  assert.equal(good.tier, 'sensitive15');
  assert.equal(good.writeState, 'pending-backend-contract');
  const bad = p3a69DisplayModel(id, viaWrite);
  assert.equal(bad.state, 'undecided');
  assert.equal(bad.reasonCode, 'route-mismatch');
  // ack.codeId/fieldValue 不回显
  assert.equal(JSON.stringify(good).includes('iso-code'), false);
});

test('P3A69-5 串项/自称真实/ok矛盾/getter一律未判定不回显', async () => {
  const base = await dispatchP3a58Isolated('FD187', 'ok',
    { role: 'edit' });
  const cases = [
    [{ ...base, id: 'FD188' }, 'id-mismatch'],
    [{ ...base, realPost: true }, 'claim-mismatch'],
    [{ ...base, countsAsReal: true }, 'claim-mismatch'],
    [{ ...base, proof: 'real' }, 'claim-mismatch'],
    [{ ...base, signoffDelta: 1 }, 'claim-mismatch'],
    [{ ...base, state: 'rejected' }, 'state-ok-inconsistent'],
    [{ ...base, ok: false }, 'state-ok-inconsistent'],
    [{ ...base, state: '<script>alert(1)</script>' },
      'state-ok-inconsistent'],
    [{ ...base, tier: 'sensitiveGate' }, 'tier-mismatch'],
    [{ ...base, writeState: 'done' }, 'write-state-mismatch'],
    [{ ...base, writeState: undefined }, 'write-state-mismatch'],
    [{ ...base, role: 'view' }, 'wired-role-mismatch'],
    [{ ...base, applyCount: -1 }, 'count-invalid'],
    [null, 'missing-or-accessor-result'],
    ['ok', 'missing-or-accessor-result'],
  ];
  for (const [input, code] of cases) {
    const r = p3a69DisplayModel('FD187', input);
    assert.equal(r.state, 'undecided', code);
    assert.equal(r.ok, false, code);
    assert.equal(r.reasonCode, code);
  }
  let getterHit = false;
  const evil = { ...base };
  Object.defineProperty(evil, 'state', { enumerable: true,
    get() { getterHit = true; return 'response-ok'; } });
  assert.equal(p3a69DisplayModel('FD187', evil).reasonCode,
    'missing-or-accessor-result');
  assert.equal(getterHit, false);
  // note/reason/calls 明细夹带敏感值不进入模型，calls 只折次数
  const lock = await dispatchP3aWriteIsolated('FD086', 'ok',
    { role: 'edit' });
  const m = p3a69DisplayModel('FD086', { ...lock,
    note: 'SECRET-NOTE', reason: 'SECRET-REASON' });
  assert.equal(m.ok, true);
  assert.equal(m.callCount, lock.calls.length);
  assert.equal(JSON.stringify(m).includes('SECRET'), false);
  assert.equal(JSON.stringify(m).includes('p3a77-fd086'), false);
});

test('P3A69-6 代际守卫:刷新/新校验失效在途结果,异常不回显', async () => {
  const guard = createP3a69DisplayGuard();
  const token = guard.begin('FD187');
  let release;
  const slow = () => new Promise((res) => { release = res; });
  const pending = runP3a69EntryDisplay('FD187',
    { role: 'edit', dispatch58: slow, guard, token });
  guard.invalidate(); // 同身份刷新也失效（wave20 低3）
  release(await dispatchP3a58Isolated('FD187', 'ok', { role: 'edit' }));
  const stale = await pending;
  assert.equal(stale.state, 'stale');
  assert.equal(stale.ok, false);
  // token 串项（begin 的 id 与派发 id 不符）零派发
  let calls = 0;
  const t2 = guard.begin('FD188');
  const cross = await runP3a69EntryDisplay('FD187', { role: 'edit',
    dispatch58: async () => { calls++; return {}; },
    guard, token: t2 });
  assert.equal(cross.state, 'stale');
  assert.equal(calls, 0);
  // 当前 token 正常展示
  const t3 = guard.begin('FD187');
  const ok = await runP3a69EntryDisplay('FD187',
    { ...INJECT, guard, token: t3 });
  assert.equal(ok.ok, true);
  // 派发异常信息不回显
  const err = await runP3a69EntryDisplay('FD187', { role: 'edit',
    dispatch58: async () => { throw new Error('SECRET-ERR'); } });
  assert.equal(err.reasonCode, 'dispatch-error');
  assert.equal(JSON.stringify(err).includes('SECRET'), false);
});
