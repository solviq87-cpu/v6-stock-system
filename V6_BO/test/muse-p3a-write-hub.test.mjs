import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
// 中央集成5：P3-A 写链89（simple12 idem + 77 write-loop）接汇总层回归。
// 原反例经 hub dispatchP3aWriteIsolated/runP3aWriteSummary 复跑，不只直调
// 子模块；同步 dispatchIntegrated 只贴标不执行写。全内存 mock，
// 零真实 POST，封顶 partial、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchIntegrated, dispatchP3aWriteIsolated,
  runP3aWriteSummary, p3aWriteTier, P3A_WRITE_IDS, P3A_WRITE_WIRING,
  INTEGRATION_WIRED } from '../public/nova/muse-integration-hub.mjs';
import { P3A_GROUPS } from '../public/nova/muse-p3a-write-classify.mjs';

test('P3AHUB-1 计数对账:89=12+4+15+35+23 与 classify 三档零重叠', () => {
  assert.equal(P3A_WRITE_IDS.length, 89);
  assert.equal(new Set(P3A_WRITE_IDS).size, 89);
  assert.deepEqual({ ...P3A_WRITE_WIRING }, { total: 89, simple: 12,
    lockDryRun: 4, queryRead: 15, poolResponse: 35, sensitiveGate: 23,
    proof: 'isolated', countsAsReal: false, realPost: false,
    acceptance: 'not-formally-accepted', signoffDelta: 0 });
  assert.equal(INTEGRATION_WIRED.p3aWrite, 89);
  assert.equal(INTEGRATION_WIRED.p3aIdem, 12);
  assert.equal(INTEGRATION_WIRED.p3a77, 77);
  const classified = [...P3A_GROUPS.simple, ...P3A_GROUPS.medium,
    ...P3A_GROUPS.complex];
  assert.deepEqual([...P3A_WRITE_IDS].sort(), [...classified].sort());
  assert.equal(p3aWriteTier(' fd163 '), 'simple');
  assert.equal(p3aWriteTier('FD064'), 'lockDryRun');
  assert.equal(p3aWriteTier('FN055'), 'queryRead');
  assert.equal(p3aWriteTier('FD187'), 'poolResponse');
  assert.equal(p3aWriteTier('FD264'), 'sensitiveGate');
  assert.equal(p3aWriteTier('FD999'), null);
});

test('P3AHUB-2 同步派发89全贴标不执行:ok:false/隔离/不计真实', () => {
  for (const id of P3A_WRITE_IDS) {
    const r = dispatchIntegrated(id, { role: 'edit' });
    assert.equal(r.wired, !retiredOwnerItem(id), id);
    assert.equal(r.route, 'p3a-write-isolated', id);
    assert.equal(r.state,retiredOwnerItem(id)?'retired':'classified',id);
    assert.equal(r.ok, false, id + ' 同步贴标不得冒充写成功');
    assert.equal(r.proof, 'isolated', id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.realPost, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.equal(r.writeTier, p3aWriteTier(id), id);
  }
  // 串项/非 edit fail-closed，不贴 classified
  assert.equal(dispatchIntegrated('FD187', { id: 'FD999' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', { role: 'view' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', { role: 'unknown' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', { id: 'fd163', role: 'edit' })
    .state, 'classified');
  // rejected 载荷仍被判定真源先挡
  assert.equal(dispatchIntegrated('FD163', { ok: false }).state,
    'rejected');
});

test('P3AHUB-3 异步隔离派发:五档原反例经 hub 复跑', async () => {
  const simple = await dispatchP3aWriteIsolated('fd163', 'replay', { role: 'edit' });
  assert.equal(simple.ok, true);
  assert.equal(simple.state, 'done');
  assert.equal(simple.applyCount, 1);
  assert.equal(simple.replayed, true);
  const lock = await dispatchP3aWriteIsolated('FD086', 'unknown-retry', { role: 'edit' });
  assert.equal(lock.ok, true);
  assert.equal(lock.sameKey, true);
  assert.equal(lock.applyCount, 1);
  const query = await dispatchP3aWriteIsolated('FN086', 'ok', { role: 'edit' });
  assert.equal(query.state, 'isolated-query-ok');
  assert.notEqual(query.state, 'done');
  const pool = await dispatchP3aWriteIsolated('FD187', 'conflict', { role: 'edit' });
  assert.equal(pool.state, 'conflict');
  assert.equal(pool.writeState, 'pending-backend-contract');
  const sensitive = await dispatchP3aWriteIsolated('FD264', 'ok', { role: 'edit' });
  assert.equal(sensitive.state, 'pending-backend-contract');
  assert.equal(sensitive.calls, 0);
  for (const r of [simple, lock, query, pool, sensitive]) {
    assert.equal(r.route, 'p3a-write-isolated');
    assert.equal(r.countsAsReal, false);
    assert.equal(r.realPost, false);
    assert.equal(r.acceptance, 'not-formally-accepted');
  }
  // 不支持场景/未知编号零调用不假通过
  const bad = await dispatchP3aWriteIsolated('FN086', 'conflict', { role: 'edit' });
  assert.equal(bad.state, 'unsupported-scenario');
  assert.equal(bad.ok, false);
  const unknown = await dispatchP3aWriteIsolated('FD999', 'ok', { role: 'edit' });
  assert.equal(unknown.state, 'undecided');
  assert.equal(unknown.wired, false);
});

test('P3AHUB-4 汇总层89:done14/query9/撤销8/待契约58 分开报不混签收',
  async () => {
    const s = await runP3aWriteSummary({ role: 'edit' });
    assert.equal(s.total, 89);
    assert.equal(s.unique, 89);
    assert.equal(s.okCount, 81, JSON.stringify(
      s.results.filter((r) => r.ok !== true)));
    assert.equal(s.doneCount, 14); // simple12 + 本人设备2 隔离闭环
    assert.equal(s.queryOkCount, 9);
    assert.equal(s.pendingBackendCount, 58); // pool35 + sensitive23
    assert.deepEqual(s.byTier, { simple: 12, lockDryRun: 4,
      queryRead: 15, poolResponse: 35, sensitiveGate: 23 });
    assert.equal(s.byState.done, 14);
    assert.equal(s.byState.retired,8);
    for(const row of s.results.filter(r=>retiredOwnerItem(r.id))){
      assert.equal(row.state,'retired');assert.equal(row.ok,false);assert.equal(row.calls,0);
    }
    assert.equal(s.byState['isolated-query-ok'], 9);
    assert.equal(s.byState['response-ok'], 35);
    assert.equal(s.byState['pending-backend-contract'], 23);
    assert.equal(s.proof, 'isolated');
    assert.equal(s.countsAsReal, false);
    assert.equal(s.realPost, false);
    assert.equal(s.formalSignoff, '453/1229');
    assert.equal(s.signoffDelta, 0);
    assert.ok(s.results.every((r) => r.countsAsReal === false
      && r.proof === 'isolated'));
  });

// 红队 P3-A H1/H3 + P2-A §4 原反例永久回归（2026-12-19）：
// view/缺失角色零 done、同步守卫拒数组/嵌套/getter/强转、
// P2-A 载荷 id 不一致拒绝、含 /api/ 键歧义显式拒绝。
test('P3AHUB-5 H1 异步入口 role fail-closed:view/缺失/强转零 done',
  async () => {
    // 原反例：第三参 {role:'view'} 曾被静默忽略拿到 done/ok
    const v = await dispatchP3aWriteIsolated('FD163', 'ok',
      { role: 'view' });
    assert.equal(v.state, 'rejected');
    assert.equal(v.ok, false);
    assert.equal(v.applyCount, 0);
    // 89 条全档 view 零 done/零 ok
    for (const id of P3A_WRITE_IDS) {
      const r = await dispatchP3aWriteIsolated(id, 'ok',
        { role: 'view' });
      assert.equal(r.state, retiredOwnerItem(id) ? 'retired' : 'rejected', id);
      assert.equal(r.ok, false, id);
      assert.notEqual(r.state, 'done', id);
    }
    // 缺失/null/未知/大小写/强转/getter role 一律拒绝
    for (const opts of [undefined, {}, { role: null },
      { role: 'unknown' }, { role: 'EDIT' }, { role: ['edit'] },
      { role: { toString: () => 'edit' } },
      { session: { role: 'view' } },
      { role: 'edit', session: { role: 'view' } }]) {
      const r = await dispatchP3aWriteIsolated('FD163', 'ok', opts);
      assert.equal(r.state, 'rejected', JSON.stringify(opts));
      assert.equal(r.ok, false);
    }
    let reads = 0;
    const flip = {};
    Object.defineProperty(flip, 'role',
      { get: () => (++reads === 1 ? 'edit' : 'view') });
    assert.equal((await dispatchP3aWriteIsolated('FD163', 'ok', flip))
      .state, 'rejected');
    assert.equal(reads, 0, 'getter 不得被触发');
    // 汇总入口同门：view/缺失零 done
    for (const opts of [{ role: 'view' }, undefined]) {
      const s = await runP3aWriteSummary(opts);
      assert.equal(s.state, 'rejected');
      assert.equal(s.doneCount, 0);
      assert.equal(s.okCount, 0);
      assert.deepEqual(s.results, []);
    }
    // edit 正常跑且标自报证据，不冒充会话验证
    const ok = await dispatchP3aWriteIsolated('FD163', 'ok',
      { session: { role: 'edit' } });
    assert.equal(ok.state, 'done');
    assert.equal(ok.evidenceIssuer, 'self-asserted');
  });

test('P3AHUB-6 H3 同步串项守卫:数组/嵌套/getter/强转/缺失全拒', () => {
  const cases = [
    [{ id: 'FD999', role: 'view' }], // 数组载荷
    { result: { id: 'FD999' }, session: { role: 'view' },
      role: 'edit' }, // 嵌套串项+非 edit
    { id: ['FD163'], role: 'edit' }, // id 数组强转
    { id: { toString: () => 'FD163' }, role: 'edit' }, // id 对象强转
    { id: 'FD163', role: ['edit'] }, // role 强转
    { role: null },
    { id: null, role: 'edit' },
    { session: { role: 'view' }, role: 'edit' }, // 冲突声明取严
  ];
  for (const p of cases)
    assert.equal(dispatchIntegrated('FD163', p).state, 'rejected',
      JSON.stringify(p));
  // opts 角色不忽略
  assert.equal(dispatchIntegrated('FD163', {}, { role: 'view' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', {}, { role: 'edit' }).state,
    'classified');
  assert.equal(dispatchIntegrated('FD163', { opts: { role: 'view' },
    role: 'edit' }).state, 'rejected');
  // getter 翻转：守卫不触发 getter，访问器声明直接拒
  let idReads = 0;
  const g1 = { role: 'edit' };
  Object.defineProperty(g1, 'id',
    { get: () => (++idReads === 1 ? 'FD999' : 'FD163') });
  assert.equal(dispatchIntegrated('FD163', g1).state, 'rejected');
  assert.equal(idReads, 0);
  let roleReads = 0;
  const g2 = { id: 'FD163' };
  Object.defineProperty(g2, 'role',
    { get: () => (++roleReads === 1 ? 'view' : 'edit') });
  assert.equal(dispatchIntegrated('FD163', g2).state, 'rejected');
  assert.equal(roleReads, 0);
  // role 完全缺失：仅贴标且显式 unknown，不冒充 edit（异步入口拒）
  const noRole = dispatchIntegrated('FD163', {});
  assert.equal(noRole.state, 'classified');
  assert.equal(noRole.role, 'unknown');
  assert.equal(noRole.ok, false);
  // 合法 edit + 一致 id 仍 classified（不误杀）
  assert.equal(dispatchIntegrated('FD163',
    { id: 'fd163', session: { role: 'edit' } }).state, 'classified');
});

test('P3AHUB-7 P2-A §4:载荷 id 不一致拒绝 + /api/ 键歧义显式拒绝',
  () => {
    const OPT = { now: Date.parse('2026-12-19T10:00:00Z'),
      tradeDay: '2026-12-19' };
    // 原反例：FD178 载荷 id=FD999 曾 consumed
    const cross = dispatchIntegrated('FD178',
      { id: 'FD999', items: [{ code: '600000' }], count: 1 }, OPT);
    assert.equal(cross.state, 'rejected');
    assert.equal(cross.ok, false);
    assert.equal(cross.success, false);
    // id 强转/getter 同拒；一致 id 不误杀
    assert.equal(dispatchIntegrated('FD178',
      { id: ['FD178'], items: [{ code: '600000' }], count: 1 },
      OPT).state, 'rejected');
    let reads = 0;
    const g = { items: [{ code: '600000' }], count: 1 };
    Object.defineProperty(g, 'id', { get: () => (++reads, 'FD178') });
    assert.equal(dispatchIntegrated('FD178', g, OPT).state, 'rejected');
    assert.equal(reads, 0);
    assert.notEqual(dispatchIntegrated('FD178',
      { id: 'FD178', items: [{ code: '600000' }], count: 1 },
      OPT).state, 'rejected', '一致 id 不得被守卫误拒');
    // 简单档 FD 同口径
    assert.equal(dispatchIntegrated('FD001',
      { id: 'FD999', ok: true }, OPT).state, 'rejected');
    // 原反例：单载荷混 /api/ 表与自身 items 曾静默取表忽略自身
    const amb = dispatchIntegrated('FD178', {
      '/api/quant-picks': { items: [{ code: '600000' }], count: 1 },
      items: [{ code: '000001' }], count: 1 }, OPT);
    assert.equal(amb.state, 'rejected');
    assert.match(amb.reason, /歧义/);
    assert.equal(amb.codes, undefined, '歧义不得静默取任一侧');
    // 纯全量表与显式 opts.payloadByRoute 不误杀
    assert.notEqual(dispatchIntegrated('FD178', {
      '/api/quant-picks': { items: [{ code: '600000' }], count: 1 } },
      OPT).state, 'rejected', '纯全量表不得被守卫误拒');
    assert.notEqual(dispatchIntegrated('FD178', {}, { ...OPT,
      payloadByRoute: { '/api/quant-picks':
        { items: [{ code: '600000' }], count: 1 } } }).state,
      'rejected', '显式 payloadByRoute 不得被守卫误拒');
  });

// 红队 P3-A 高：隔离环 role 入口门 + 串项守卫绕过（原反例复跑）。
// 此前直调隔离环无角色即内部自建 edit 会话出 done/ok，hub 门可
// 绕过；串项守卫只看顶层/一层包装，深层/data/别名键/原型链/
// 数组·函数型容器可藏串项 id 与非 edit role。
import { runP3aIdem, runP3aIdemAll }
  from '../public/nova/muse-p3a-idem.mjs';
import { runLockWriteLoop, runQueryRepeatLoop, runPoolContractLoop,
  runSensitiveRetryLoop, runP3a77WriteLoop }
  from '../public/nova/muse-p3a77-write-loop.mjs';
import { runLockDryRun, runQueryIsolated, runPoolResponse,
  runSensitiveGate, runP3a77Isolated }
  from '../public/nova/muse-p3a-write-closeout.mjs';
import { runP3aDryRun } from '../public/nova/muse-p3a-write-classify.mjs';
import { runPoolContract, runPool35ContractAll }
  from '../public/nova/muse-p3a-pool-contract.mjs';

test('P3AHUB-8 隔离环直调 role 门:缺失/view/串项零done零ok', async () => {
  const entries = [
    () => runP3aIdem('FD163', 'ok'),
    () => runP3aIdem('FD163', 'ok', { role: 'view' }),
    () => runLockWriteLoop('FD086', 'ok'),
    () => runLockWriteLoop('FD086', 'ok', { role: 'view' }),
    () => runQueryRepeatLoop('FN086'),
    () => runQueryRepeatLoop('FN086', { role: 'view' }),
    () => runPoolContractLoop('FD187', 'ok'),
    () => runSensitiveRetryLoop('FD264'),
    () => runLockDryRun('FD086', 'ok'),
    () => runQueryIsolated('FN086'),
    () => runQueryIsolated('FN086', { role: 'view' }),
    () => runPoolResponse('FD187'),
    () => runSensitiveGate('FD264'),
    () => runP3aDryRun('FD163', 'ok'),
    () => runPoolContract('FD187', 'ok'),
    // edit 但夹带串项 id / 冲突 role 同样拒绝
    () => runP3aIdem('FD163', 'ok', { role: 'edit', id: 'FD999' }),
    () => runLockWriteLoop('FD086', 'ok',
      { role: 'edit', session: { role: 'view' } }),
    () => runQueryIsolated('FN086',
      { role: 'edit', data: { role: 'view' } }),
  ];
  for (const run of entries) {
    const r = await run();
    assert.equal(r.state, 'rejected', JSON.stringify(r));
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.notEqual(r.state, 'done');
    const calls = Array.isArray(r.calls) ? r.calls.length : r.calls;
    assert.equal(calls ?? 0, 0, JSON.stringify(r));
    assert.equal(r.applyCount ?? 0, 0, JSON.stringify(r));
  }
  // 聚合入口同门：缺失/view 不出结果集
  for (const run of [() => runP3aIdemAll(), () => runP3a77WriteLoop(),
      () => runP3a77Isolated(), () => runPool35ContractAll(),
      () => runP3aIdemAll({ role: 'view' })]) {
    const r = await run();
    assert.equal(r.state, 'rejected');
    assert.deepEqual(r.results, []);
  }
  // 对照：显式 edit 直调仍可跑（不误杀）
  assert.equal((await runP3aIdem('FD163', 'ok', { role: 'edit' })).state,
    'done');
  assert.equal((await runQueryIsolated('FN086', { role: 'edit' })).state,
    'isolated-query-ok');
});

test('P3AHUB-9 串项守卫深层绕过:嵌套/data/别名/原型/容器型全拒',
  async () => {
    const syncCases = [
      { role: 'edit', result: { result: { id: 'FD999', role: 'view' } } },
      { role: 'edit', data: { id: 'FD999', role: 'view' } },
      { role: 'edit', context: { session: { role: 'view' } } },
      { role: 'edit', ID: 'FD999' },
      { role: 'edit', caseId: 'FD999' },
      { role: 'edit', userRole: 'view' },
      Object.assign(Object.create({ id: 'FD999' }), { role: 'edit' }),
      Object.assign(Object.create({ role: 'view' }), { role: 'edit' }),
    ];
    for (const p of syncCases)
      assert.equal(dispatchIntegrated('FD163', p).state, 'rejected',
        JSON.stringify(p));
    // 数组/函数型 opts 不再静默忽略
    assert.equal(dispatchIntegrated('FD163', {}, [{ role: 'view' }])
      .state, 'rejected');
    assert.equal(dispatchIntegrated('FD163', {},
      Object.assign(() => {}, { role: 'view' })).state, 'rejected');
    assert.equal(dispatchIntegrated('FD163',
      Object.assign(() => {}, { id: 'FD999', role: 'view' })).state,
      'rejected');
    // 异步入口深层夹带同样拒绝，零 done
    for (const opts of [
        { role: 'edit', data: { id: 'FD999', role: 'view' } },
        { role: 'edit', session: { session: { role: 'view' } } },
        { role: 'edit', ID: 'FD999' }]) {
      const r = await dispatchP3aWriteIsolated('FD163', 'ok', opts);
      assert.equal(r.state, 'rejected', JSON.stringify(opts));
      assert.equal(r.ok, false);
      assert.equal(r.applyCount, 0);
    }
    // P2-A：显式 payloadByRoute 不再跳过串项守卫；表内/嵌套 id 同拒
    const OPT = { now: Date.parse('2026-12-19T10:00:00Z'),
      tradeDay: '2026-12-19' };
    const table = { '/api/quant-picks':
      { items: [{ code: '600000' }], count: 1 } };
    assert.equal(dispatchIntegrated('FD178',
      { id: 'FD999', items: [{ code: '000001' }], count: 1 },
      { ...OPT, payloadByRoute: table }).state, 'rejected');
    assert.equal(dispatchIntegrated('FD178',
      { result: { id: 'FD999' }, items: [{ code: '600000' }], count: 1 },
      OPT).state, 'rejected');
    assert.equal(dispatchIntegrated('FD178',
      { '/api/quant-picks': { id: 'FD999',
        items: [{ code: '600000' }], count: 1 } }, OPT).state, 'rejected');
    // 对照：一致 id + 合法 edit 仍 classified（不误杀）
    assert.equal(dispatchIntegrated('FD163',
      { role: 'edit', data: { id: 'FD163', role: 'edit' } }).state,
      'classified');
  });
