// 中央共享接线：8路成果真接候选系统（只改 candidate/hub/
// dispatch-truth/core-chain+中央测试，不新增独立模块，零真实
// POST，不签收）。五项：1 P2A52逐卡喂数注入到逐卡；2 P3A69
// 入口展示50条（69/69）；3 backend10 owner10 登记 +
// batch72-only20 唯一 owner 防双判定；4 card-gap 合并出口接
// candidate 证据区；5 source core-bridge/multitimeframe 真进
// candidate/core-chain 调用。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  p2a52CardFeedView, p2a52CardsFeedView, cardGapCentral,
  dispatchIntegrated, dispatchP1bBackend10Isolated,
  createP1bBackend10HubBackend, P1B_BACKEND10_IDS,
  P1B_BACKEND10_WIRING, P3A69_WIRING, P3A69_IDS,
  P3A69_INTERNAL50_IDS, dispatchP3a69EntryDisplay,
  createP3a69DisplayGuard, SOURCE_BRIDGE_WIRING,
  INTEGRATION_WIRED,
} from '../public/nova/muse-integration-hub.mjs';
import {
  dispatchTruthFor, dispatchByTruth, summarizeDispatchTruth,
  verifyDispatchTruth, BATCH72_ONLY_P1B20_IDS,
  P1B_BACKEND10_OWNER_IDS,
} from '../public/nova/muse-dispatch-truth.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { runRoutedCoreChain }
  from '../public/nova/muse-source-core-bridge.mjs';

const html = readFileSync(new URL(
  '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const CTX = { now: NOW, tradeDay: '2026-12-19',
  roster: { '600000': '浦发银行' } };
const MATCHES = { '/api/v6/matches': { snapshotId: 's1',
  totalScanned: 5582, totalStocks: 5582, totalSignals: 1,
  hasMore: false, nextCursor: null,
  items: [{ code: '600000', hit: [{ id: 'h1', text: 'x' }] }],
  completeForScope: true, liveCertified: false } };

test('1 注入回包经喂数适配真达逐卡，stale封顶，手动覆盖标注', () => {
  const mount = createLiveEntryMount({
    getSessionRole: () => 'view', getCtx: () => CTX });
  assert.equal(mount.injectRealPayloads(MATCHES,
    { tradeDay: '2026-12-19' }).accepted, true);
  const resolved = mount.resolvePayload({ manualText: '',
    fetchedByRoute: {} });
  assert.equal(resolved.sourceKind, 'injected');
  const v = p2a52CardFeedView('C03', { resolved }, CTX);
  assert.equal(v.feed.sourceKind, 'injected');
  assert.equal(v.feed.stale, false);
  assert.ok(v.feed.fedIds.includes('FD173'));
  assert.equal(v.feed.totalStocks, 5582);
  assert.equal(v.feed.totalStocksSource, 'matches-payload');
  assert.equal(v.success, false);
  assert.equal(v.responseVerified, false);
  // 40卡一次喂数同源
  const all = p2a52CardsFeedView({ resolved }, CTX);
  assert.equal(all.cards, 40);
  assert.equal(all.feed.sourceKind, 'injected');
  assert.equal(all.perCard.length, 40);
  // 注入交易日不一致 stale：逐卡封顶未判定，gate 不开
  const staleMount = createLiveEntryMount({
    getSessionRole: () => 'view', getCtx: () => CTX });
  staleMount.injectRealPayloads(MATCHES, { tradeDay: '2026-12-18' });
  const staleResolved = staleMount.resolvePayload(
    { manualText: '', fetchedByRoute: {} });
  assert.equal(staleResolved.stale, true);
  const sv = p2a52CardFeedView('C03', { resolved: staleResolved }, CTX);
  assert.equal(sv.feed.stale, true);
  assert.notEqual(sv.verdict, 'consumed-offline');
  assert.equal(sv.candidates.gateUsable, false);
  // 手动粘贴覆盖注入且标注非真实；非法 JSON 不落回注入
  const manual = mount.resolvePayload({
    manualText: JSON.stringify(MATCHES), fetchedByRoute: {} });
  assert.equal(manual.sourceKind, 'manual');
  assert.match(manual.sourceLabel, /非真实回包/);
  assert.ok(mount.resolvePayload({ manualText: '{bad',
    fetchedByRoute: {} }).error);
  // candidate 真调用（非仅模块存在）
  assert.match(html, /liveEntry\.resolvePayload\(\{/);
  assert.match(html, /p2a52CardFeedView\(id, \{ resolved: resolved\.live \}/);
  assert.match(html, /p2a52CardsFeedView\(\{ resolved: resolved\.live \}/);
});

test('2 P3A69入口展示69/69：内部50经hub注入隔离环，零真实POST', async () => {
  assert.equal(P3A69_WIRING.total, 69);
  assert.equal(P3A69_WIRING.candidateAsyncDisplay, 69);
  assert.equal(P3A69_WIRING.pendingCentralWiring, 0);
  assert.equal(P3A69_WIRING.realPost, false);
  assert.equal(INTEGRATION_WIRED.p3a69CandidateDisplay, 69);
  let ok50 = 0;
  for (const id of P3A69_INTERNAL50_IDS) {
    const m = await dispatchP3a69EntryDisplay(id, { role: 'edit' });
    assert.equal(m.group, 'internal50', id);
    assert.equal(m.writeState, 'pending-backend-contract', id);
    assert.equal(m.realPost, false, id);
    assert.equal(m.countsAsReal, false, id);
    if (m.ok) ok50++;
  }
  assert.equal(ok50, 50);
  // view 角色零派发拒绝；代际失效丢弃
  const view = await dispatchP3a69EntryDisplay(
    P3A69_INTERNAL50_IDS[0], { role: 'view' });
  assert.equal(view.ok, false);
  assert.equal(view.state, 'rejected');
  const guard = createP3a69DisplayGuard();
  const token = guard.begin(P3A69_INTERNAL50_IDS[0]);
  guard.invalidate();
  const stale = await dispatchP3a69EntryDisplay(P3A69_INTERNAL50_IDS[0],
    { role: 'edit', guard, token });
  assert.equal(stale.state, 'stale');
  assert.match(html, /dispatchP3a69EntryDisplay\(id,/);
  assert.match(html, /p3a69Guard\.invalidate\(\)/);
  assert.doesNotMatch(html, /outP3a19/);
});

test('3 backend10 owner10登记 + batch72-only20唯一owner防双判定', () => {
  assert.equal(P1B_BACKEND10_WIRING.total, 10);
  assert.equal(P1B_BACKEND10_WIRING.owner, 'integrated');
  assert.deepEqual([...P1B_BACKEND10_OWNER_IDS],
    [...P1B_BACKEND10_IDS]);
  for (const id of P1B_BACKEND10_IDS) {
    const t = dispatchTruthFor(id);
    assert.equal(t.owner, 'integrated', id);
    assert.equal(t.ownerRoute, 'p1b-backend10-isolation', id);
    assert.deepEqual([...t.shadowed], [], id);
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, true, id);
    assert.equal(r.route, 'p1b-backend10-isolation', id);
    assert.equal(r.state, 'classified-isolated-contract', id);
    assert.equal(r.realPost, false, id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(dispatchByTruth(id, {}).owner, 'integrated', id);
  }
  // 隔离执行须宿主注入单实例+可信ctx，缺失零执行
  assert.equal(dispatchP1bBackend10Isolated('R02', {}, {}).state,
    'rejected');
  const be = createP1bBackend10HubBackend({});
  const former = dispatchP1bBackend10Isolated('R02', {},
    { backend10: be, ctx: { accountId: 'a1', role: 'view' } });
  assert.equal(former.state, 'rejected');
  assert.equal(former.executed, false);
  const r02 = dispatchP1bBackend10Isolated('R02', {},
    { backend10: be, ctx: { accountId: 'a1', role: 'edit' } });
  // C2b中央验收：空注册表R02降missing不假绿（wave11语义）
  assert.equal(r02.state, 'missing');
  assert.equal(r02.countsAsReal, false);
  assert.equal(r02.realPost, false);
  // batch72-only20：唯一 owner=batch72，hub 不认领、不双跑
  assert.equal(BATCH72_ONLY_P1B20_IDS.length, 20);
  for (const id of BATCH72_ONLY_P1B20_IDS) {
    const t = dispatchTruthFor(id);
    assert.equal(t.owner, 'batch72', id);
    assert.equal(t.members.integrated, false, id);
    assert.deepEqual([...t.shadowed], [], id);
    assert.equal(t.dualRunRecommended, false, id);
    assert.equal(dispatchIntegrated(id, {}).state, 'undecided', id);
    assert.equal(dispatchByTruth(id, {}).owner, 'batch72', id);
  }
  const s = summarizeDispatchTruth();
  assert.equal(s.union, 741);
  assert.deepEqual({ ...s.byOwner },
    { integrated: 692, batch72: 49, dispatch423: 0 });
  assert.equal(s.p1bBackend10Owner, 10);
  assert.equal(s.batch72OnlyP1b20, 20);
  assert.equal(s.signoffDelta, 0);
  assert.equal(verifyDispatchTruth().ok, true,
    verifyDispatchTruth().issues.join('; '));
});

test('4 card-gap合并出口接candidate证据区：40卡同模型', () => {
  const gap = cardGapCentral(MATCHES, { role: 'view' });
  assert.equal(gap.cards, 40);
  assert.equal(gap.wiredToEntry, true);
  assert.equal(gap.route, 'card-gap-evidence-central');
  assert.equal(gap.reconciliation.ok, true);
  assert.deepEqual(gap.byGapVerdict, { 'contract-full-routes': 5,
    'contract-partial-routes': 17, 'note-only': 12,
    'no-evidence': 5, 'local-no-route': 1 });
  assert.equal(gap.responseVerifiedCards, 0);
  assert.equal(gap.formallyAcceptedNew, 0);
  assert.ok(gap.perCard.every((c) => c.gapVerdict
    && c.primaryOwner && c.nextAction && c.displayText));
  assert.match(gap.text, /responseVerified=0\/40/);
  assert.match(html, /cardGapCentral\(resolved\.payload,/);
  assert.match(html, /card-gap判定\/归属\/下一步/);
});

test('5 core-bridge真进candidate核心链调用，multitimeframe在core-chain', async () => {
  assert.equal(SOURCE_BRIDGE_WIRING.candidateRoutedCoreChain, true);
  assert.equal(SOURCE_BRIDGE_WIRING.multiTimeframeInCoreChain, true);
  assert.match(html, /runRoutedCoreChain\(\{ code, market,/);
  // 06接线有意直传供数单例(健康/熔断/同轮memo共用),不再展开复制;
  // 断言同步直传形并锁健康源同传,防回退绕健康记账。
  assert.match(html, /fetchersByField: coreMarketSupply\.fetchersByField\(/);
  assert.match(html, /healthySourceIds: coreMarketSupply\.dispatchableSourceIds\(\)/);
  assert.match(html, /klineFetchImpl: \(u, o\) => fetch\(u, o\)/);
  assert.match(html, /multiTimeframeCardRows/);
  const coreSrc = readFileSync(new URL(
    '../public/nova/muse-core-chain.mjs', import.meta.url), 'utf8');
  assert.match(coreSrc, /fetchMultiTimeframeKline/);
  assert.match(coreSrc, /multiTimeframeEvidence\(byScale, code/);
  // 桥真调用：quote 双源并行合并 + core 注入桩，冲突门禁
  const at = NOW;
  const routed = await runRoutedCoreChain({
    code: '600000', market: 'sh', scenario: 'focus-5-10s',
    now: at, targetDay: '2026-12-19',
    fetchersByField: { quote: {
      tencent: async () => ({ code: '600000', price: 10, at,
        date: '2026-12-19', time: '10:00:00' }),
      sina: async () => ({ code: '600000', price: 10.01, at,
        date: '2026-12-19', time: '10:00:00' }),
    } },
    coreArgs: {},
    runCoreChainImpl: async (args) => ({ status: 'partial',
      quote: { code: args.code, price: 10, at,
        date: '2026-12-19', time: '10:00:00' },
      summary: 'core-stub' }),
  });
  assert.equal(routed.quote.status, 'ok');
  assert.equal(routed.gate, 'not-blocked');
  assert.equal(routed.core.summary, 'core-stub');
  assert.equal(routed.acceptance, 'not-formally-accepted');
  // 未接字段如实 missing，不冒充接通
  assert.ok(routed.missing.some((m) => m.includes('mainForce')));
});

test('零真实POST：candidate仅GET，中央接线不签收', () => {
  assert.doesNotMatch(html, /method:\s*'POST'/);
  assert.doesNotMatch(html, /method:\s*"POST"/);
  assert.equal(P1B_BACKEND10_WIRING.signoffDelta, 0);
  assert.equal(P3A69_WIRING.signoffDelta, 0);
  assert.equal(SOURCE_BRIDGE_WIRING.signoffDelta, 0);
});
