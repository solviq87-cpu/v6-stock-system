// 中央集成7 回归（2026-12-19）：12路落盘模块接 hub
// （p3a58/p3bc15/p1b82/backend-producers/source-bridge）+
// live-entry/p1b82/router 判定真源 + p3a58 去 node:crypto。
// 子集不抢 owner、不重复计数；p1b82 只认领无 owner 编号；
// 隔离证据不计真实/签收，signoffDelta 恒 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dispatchIntegrated, INTEGRATION_WIRED,
  P3A58_WIRING, dispatchP3a58Isolated, runP3a58Summary,
  P3BC15_WIRING, dispatchP3bc15Isolated, runP3bc15Summary,
  P1B82_WIRING, P1B82_HUB_IDS, dispatchP1b82Isolated,
  createP1b82HubBackend, PRODUCER_WIRING, producerCoverage,
  SOURCE_BRIDGE_WIRING, planParallelDispatch,
  healthySourceIdsFromProbes, runRoutedCoreChain,
} from '../public/nova/muse-integration-hub.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { dispatchTruthFor }
  from '../public/nova/muse-dispatch-truth.mjs';

test('接线计数：58/15/82/74/桥场景分开统计，签收新增0', () => {
  assert.equal(INTEGRATION_WIRED.p3a58, 58);
  assert.equal(INTEGRATION_WIRED.p3a58Sensitive15, 15);
  assert.equal(INTEGRATION_WIRED.p3a58External8, 8);
  assert.equal(INTEGRATION_WIRED.p3bc15, 15);
  assert.equal(INTEGRATION_WIRED.p3bc15Internal, 8);
  assert.equal(INTEGRATION_WIRED.p3bc15External, 7);
  assert.equal(INTEGRATION_WIRED.p1b82, 82);
  assert.equal(INTEGRATION_WIRED.p1b82Research, 38);
  assert.equal(INTEGRATION_WIRED.p1b82Backend, 44);
  assert.equal(INTEGRATION_WIRED.p1b82HubBranch, 39);
  assert.equal(INTEGRATION_WIRED.backendProducers, 74);
  assert.equal(P3A58_WIRING.signoffDelta, 0);
  assert.equal(P3BC15_WIRING.signoffDelta, 0);
  assert.equal(P1B82_WIRING.signoffDelta, 0);
  assert.equal(PRODUCER_WIRING.total, 74);
  assert.equal(producerCoverage().registered, 74);
  assert.ok(SOURCE_BRIDGE_WIRING.scenarios >= 6);
});

test('p3a58：owner 结果挂隔离描述，命名入口 edit 门+外部 pending', async () => {
  const classified = dispatchIntegrated('FN078', {}, { role: 'edit' });
  assert.equal(classified.route, 'p3a-write-isolated');
  assert.equal(classified.p3a58.tier, 'sensitive15');
  assert.equal(classified.p3a58.countsAsReal, false);
  const ext = dispatchIntegrated('FD074', {}, { role: 'edit' });
  assert.equal(ext.p3a58.tier, 'external8');
  // view/缺失零调用拒绝
  assert.equal((await dispatchP3a58Isolated('FN078', 'ok',
    { role: 'view' })).state, 'rejected');
  assert.equal((await dispatchP3a58Isolated('FN078', 'ok', {}))
    .state, 'rejected');
  const ok = await dispatchP3a58Isolated('FN078', 'ok', { role: 'edit' });
  assert.equal(ok.ok, true, ok.state);
  assert.equal(ok.realPost, false);
  const pending = await dispatchP3a58Isolated('FD074', 'ok',
    { role: 'edit' });
  assert.equal(pending.state, 'pending-external-channel');
  assert.equal(pending.calls, 0);
  const summary = await runP3a58Summary({ role: 'edit' });
  assert.equal(summary.total, 58);
  assert.equal(summary.internal, 50);
  assert.equal(summary.externalPending, 8);
  assert.equal(summary.signoffDelta, 0);
});

test('p3bc15：overlay 挂描述，STATE/UI05 隔离 ok、外部 pending', () => {
  const state = dispatchIntegrated('STATE01', {});
  assert.equal(state.route, 'p3bc-overlay49');
  assert.equal(state.p3bc15.tier, 'state7');
  assert.equal(dispatchIntegrated('80.p', {}).p3bc15.tier, 'external7');
  const injected = dispatchP3bc15Isolated('STATE01', null,
    { nowMs: 1766100000000 });
  assert.equal(injected.ok, true, injected.state);
  assert.equal(injected.countsAsReal, false);
  assert.equal(dispatchP3bc15Isolated('UI05').ok, true);
  const pending = dispatchP3bc15Isolated('ACT11', { ok: true });
  assert.equal(pending.state, 'pending-external');
  assert.equal(pending.calls, 0);
  const summary = runP3bc15Summary({ nowMs: 1766100000000 });
  assert.equal(summary.total, 15);
  assert.equal(summary.internalOk, 8);
  assert.equal(summary.externalPending, 7);
});

test('p1b82：无 owner 39 入 hub 分支，已有 owner 不翻不降级', () => {
  assert.equal(P1B82_HUB_IDS.length, 39);
  assert.equal(new Set(P1B82_HUB_IDS).size, 39);
  for (const id of P1B82_HUB_IDS) {
    const truth = dispatchTruthFor(id);
    assert.equal(truth.owner, 'integrated', id);
    assert.equal(truth.ownerRoute, 'p1b82-isolation', id);
    const r = dispatchIntegrated(id, {});
    assert.equal(r.route, 'p1b82-isolation', id);
    assert.equal(r.wired, true, id);
    assert.notEqual(r.state, 'undecided', id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
  }
  // batch72 已有判定者 owner 不变（FN110 wire01）
  assert.equal(dispatchTruthFor('FN110').owner, 'batch72');
  // 后端契约同步只贴标不执行写
  const backend = dispatchIntegrated('FN022', {});
  assert.equal(backend.state, 'classified-isolated-contract');
  assert.equal(backend.ok, false);
  assert.equal(backend.contract.route, '/api/holdings');
  // 研究样本拒绝信封经判定真源拒绝，不算样本
  const rejected = dispatchIntegrated('12.a',
    { meta: { ok: false }, rows: [] });
  assert.equal(rejected.state, 'rejected');
  assert.ok(rejected.errors.includes('envelope-rejected-by-truth-source'));
  // recon-health 已有 owner 结果挂 p1b82 描述
  const recon = dispatchIntegrated('09.a', {});
  assert.equal(recon.p1b82.group, 'research38');
  assert.equal(recon.p1b82.hubBranch, false);
  // 命名派发全82补充证据 + 工厂隔离执行（权限只认 ctx）
  assert.equal(dispatchP1b82Isolated('FN110').state,
    'classified-isolated-contract');
  const be = createP1b82HubBackend();
  const denied = be.dispatch('FN022',
    { method: 'POST', route: '/api/holdings',
      payload: { code: '600000', qty: 100, cost: 10, ok: false },
      idempotencyKey: 'k1', expectedRevision: 0 },
    { accountId: 'a1', permissions: ['E'] });
  assert.equal(denied.state, 'rejected');
  assert.equal(denied.error, 'envelope-rejected-by-truth-source');
});

test('backend-producers：FD/P1-A owner 结果挂生产者描述', () => {
  const fd = dispatchIntegrated('FD105', {});
  assert.equal(fd.producer.autonomy, 'derived');
  assert.ok(fd.producer.stillNeeds);
  const p1a = dispatchIntegrated('C03', {});
  assert.ok(p1a.producer, 'C03 应挂生产者描述');
  assert.equal(dispatchIntegrated('FD003', {}).producer, undefined);
});

test('source-bridge：计划/探针健康/路由核心链经 hub', async () => {
  const plan = planParallelDispatch({ scenario: 'focus-5-10s',
    symbolCount: 30 });
  assert.deepEqual(plan.dispatch.quote.map((x) => x.sourceId),
    ['tencent', 'sina']);
  // 探针拒绝信封不计 healthy（判定真源）
  assert.deepEqual([...healthySourceIdsFromProbes({
    tencent: { ok: true }, sina: { ok: false },
    eastmoney: { status: 'error' }, bad: null })], ['tencent']);
  const routed = await runRoutedCoreChain({ code: '600000',
    scenario: 'focus-5-10s', now: Date.parse('2026-12-19T10:00:00+08:00'),
    targetDay: '2026-12-19', fetchersByField: {} });
  assert.equal(routed.acceptance, 'not-formally-accepted');
  assert.ok(routed.missing.length > 0, '无取数器如实缺失不冒充接通');
});

test('live-entry 判定真源：拒绝信封降计数、拒绝路由登记降级', () => {
  const today = new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date());
  const m = createLiveEntryMount({ getSessionRole: () => 'edit',
    getCtx: () => ({ now: Date.now(), tradeDay: today, roster: {} }) });
  // 单载荷 ok=false：owner 原判定保留，计数判定降 rejected
  const single = m.dispatchLive('FD064',
    { manualText: '{"ok":false}' });
  assert.equal(single.countingVerdict, 'rejected');
  assert.equal(single.envelopeRejected, true);
  assert.match(single.displayState, /判定真源拒绝信封/);
  const nested = m.dispatchLive('FD064',
    { manualText: '{"meta":{"ok":false}}' });
  assert.equal(nested.countingVerdict, 'rejected');
  // 注入拒绝路由：登记+快照可见+展示降级，不回显值
  const inj = m.injectRealPayloads(
    { '/api/state': { ok: false, error: 'SECRET-CANARY' },
      '/api/fast-stock-moves/watch': { items: [
        { code: '600000', name: '平安银行' }] } },
    { source: 'host', tradeDay: today });
  assert.equal(inj.accepted, true);
  assert.deepEqual([...inj.envelopeRejectedRoutes], ['/api/state']);
  assert.deepEqual([...m.realPayloadSnapshot().envelopeRejectedRoutes],
    ['/api/state']);
  const r = m.dispatchLive('FD160', {});
  assert.deepEqual([...r.envelopeRejectedRoutes], ['/api/state']);
  assert.match(r.displayState, /拒绝信封路由/);
  assert.doesNotMatch(r.payloadSource.sourceLabel, /SECRET-CANARY/);
  assert.doesNotMatch(JSON.stringify(m.realPayloadSnapshot()),
    /SECRET-CANARY/);
});

test('浏览器安全：hub 传递依赖无 node: 引用（候选页可加载）', () => {
  const nova = new URL('../public/nova/', import.meta.url);
  const seen = new Set();
  const stack = ['muse-integration-hub.mjs', 'muse-live-entry.mjs'];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const s = readFileSync(new URL(f, nova), 'utf8');
    assert.doesNotMatch(s, /from\s*'node:/, `${f} 含 node: 引用`);
    for (const m of s.matchAll(/from\s*'(\.\/[^']+\.mjs)'/g))
      stack.push(m[1].slice(2));
  }
  assert.ok(seen.has('muse-p3a58-sensitive-isolated.mjs'));
  assert.ok(seen.size > 100);
});

test('候选页展示中央集成7 描述符（静态规格，不回显载荷）', () => {
  const html = readFileSync(
    new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  for (const marker of ['integrated.producer.autonomy',
    'integrated.p3a58.tier', 'integrated.p3bc15.tier',
    'integrated.p1b82.group'])
    assert.ok(html.includes(marker), marker);
  assert.ok(!html.includes('JSON.stringify(integrated.producer)'));
});
