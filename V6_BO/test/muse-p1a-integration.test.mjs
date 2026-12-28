import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dispatchP1a, p1aRemaining, p1aCoreChain, P1A_CLASSIFICATION,
  P1A_CLOSEOUT_IDS, P1A_EXTRACTOR_IDS, P1A17_IDS, P1A_LEDGER7_IDS,
  P1A_SOURCE_ROUTES, p1aSourceRouteFor,
} from '../public/nova/muse-p1a-closeout.mjs';
import { createP1aLedger7, P1A_LEDGER7_IDS as LEDGER7_SRC_IDS }
  from '../public/nova/muse-p1a-ledger7.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import {
  dispatchIntegrated, dispatchP1a43, INTEGRATION_WIRED,
} from '../public/nova/muse-integration-hub.mjs';
import { P1A43_COMPLEX22_IDS } from '../public/nova/muse-p1a43-extract.mjs';
import { M09X_IDS, extractM09x, m09Coverage }
  from '../public/nova/muse-p1a-m09x.mjs';

const ALL = Object.values(P1A_CLASSIFICATION).flat();

test('P1-A 116 retained, 115 wired via integration hub, none fake-ready', () => {
  assert.equal(ALL.length, 116);
  assert.equal(INTEGRATION_WIRED.p1a, 115);
  for (const id of ALL) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, id !== 'FN072', id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.ok(r.tier, id);
    if (!P1A_EXTRACTOR_IDS.includes(id))
      assert.notEqual(r.state, 'ready', id);
  }
});

test('remaining counts: 93 code-complete / 115 extractors(52专用+63规格) / 1 retired / 22 external', () => {
  assert.deepEqual(p1aRemaining(), {
    total: 116, wired: 115, retiredIds: ['FN072'], extractorWired: 115,
    dedicatedExtractorWired: 52, specExtractorWired: 63,
    codeCompleteAwaitingIntegration: 93, extractionRemaining: 0,
    blockedBackendOrExternal: 22, complexExtractionWired: 22,
    sourceOrExternalBlocked: 22, realPayloadUnverified: 115,
    formallyAcceptedNew: 0,
  });
  assert.equal(INTEGRATION_WIRED.p1aCodeComplete, 93);
  assert.equal(INTEGRATION_WIRED.p1aExtractionRemaining, 0);
  assert.equal(INTEGRATION_WIRED.p1aBlocked, 22);
  assert.equal(INTEGRATION_WIRED.p1aExtractor, 115);
  assert.equal(INTEGRATION_WIRED.p1a43, 43);
  assert.equal(INTEGRATION_WIRED.p1aComplexExtractionWired, 22);
  assert.equal(INTEGRATION_WIRED.p1aSourceOrExternalBlocked, 22);
});

test('closeout 10 run real extractors through hub', () => {
  const fn091 = dispatchIntegrated('FN091',
    { day: '2026-12-19', riskLevel: 'high', evidenceCount: 0 });
  assert.equal(fn091.extractor, true);
  assert.equal(fn091.state, 'conflict'); // 无证据不得定级
  const fn049 = dispatchIntegrated('FN049',
    { bound: true, masked: '13812345678', findState: 'bound' });
  assert.equal(fn049.phoneMasked, null);
  assert.equal(JSON.stringify(fn049).includes('13812345678'), false);
  const review = dispatchIntegrated('REVIEW01',
    { day: '2026-12-19', upCount: 3000, downCount: 2000, sampleTotal: 5582 });
  assert.equal(review.state, 'ready');
  assert.equal(review.flatCount, 582);
  assert.equal(review.flatDerived, true);
});

test('medium/complex extraction wired, external not upgraded; unknown null', () => {
  assert.equal(dispatchP1a('EV08', {}).state, 'missing'); // 21条已补提取
  // 中央集成2：complex22 空载荷走提取器报 missing（不填零），
  // 分档仍 complex、externalRemaining 保留，不冒充已解除阻断。
  const c03 = dispatchP1a('C03', {});
  assert.equal(c03.state, 'missing');
  assert.equal(c03.tier, 'complex');
  assert.equal(c03.extractor, true);
  assert.ok(c03.externalRemaining);
  assert.equal(c03.remaining, c03.externalRemaining);
  // D组：POOL01规格提取器已接，空载荷逐字段missing不恒awaiting
  const pool01 = dispatchP1a('POOL01', {});
  assert.equal(pool01.state, 'missing');
  assert.equal(pool01.extractor, true);
  assert.ok(pool01.missing.includes('denominator'));
  assert.equal(dispatchP1a('NOPE99', {}), null);
  assert.equal(dispatchIntegrated('NOPE99', {}).wired, false);
});

test('central2: complex22+m09x8 single source via dispatchP1a/hub', () => {
  assert.equal(P1A43_COMPLEX22_IDS.length, 22);
  assert.equal(P1A_EXTRACTOR_IDS.length, 53);
  assert.equal(new Set(P1A_EXTRACTOR_IDS).size, 53);
  for (const id of P1A43_COMPLEX22_IDS) {
    const viaHub = dispatchIntegrated(id, {});
    const viaP1a = dispatchP1a(id, {});
    const via43 = dispatchP1a43(id, {});
    assert.equal(viaHub.extractor, true, id);
    assert.equal(viaHub.tier, 'complex', id);
    assert.equal(viaHub.p1a43, 'complex22-new', id);
    // wave20：hub 另挂 producer 描述符（证据层，不改判定），
    // 剥离后与 p1a 单源逐字段一致；描述符本身须如实标注 stillNeeds。
    const { producer, ...hubCore } = viaHub;
    if (producer) assert.ok(producer.stillNeeds, id);
    assert.deepEqual(hubCore, viaP1a, id);
    assert.deepEqual(via43, viaP1a, id);
    assert.notEqual(viaHub.state, 'ready', id); // 空载荷不假 ready
    assert.ok(viaHub.externalRemaining, id);
  }
  // m09x 8条与 hub 同源：正样本 ready、反例 conflict 两路一致，
  // 仅状态词形状差（missing↔unjudged）。
  const ready = {
    C22: { taskId: 't1', resultTaskId: 't1', cancelQueried: true, claimedStopped: false },
    C31: { scanState: 'done', cacheState: 'hit', persisted: true, writeConfirmed: true, readbackOk: true, priorStateKept: true },
    C37: { decisionId: 'd1', batchId: 'b1', version: 'v2', denominator: 100, selected: 60, rejected: 30, pending: 10, arrived: 55 },
    C39: { mode: 'preview', historyAvailable: true, historyShownEmpty: false, deliveredClaimed: false },
    REVIEW09: { day: '2026-12-18', denominator: 100, selected: 60, hitCount: 30 },
    REVIEW11: { day: '2026-12-18', strategyId: 's1', sampleSize: 100, winCount: 55, claimedWinRate: 55 },
    REVIEW12: { day: '2026-12-18', planDay: '2026-12-21', watchCodes: ['600000', '000001'] },
    REVIEW13: { day: '2026-12-18', archiveDay: '2026-12-17', source: 'archive' },
  };
  for (const id of M09X_IDS) {
    assert.equal(dispatchIntegrated(id, ready[id]).state, 'ready', id);
    assert.equal(extractM09x(id, ready[id]).state, 'ready', id);
    assert.equal(dispatchIntegrated(id, {}).state, 'missing', id);
    assert.equal(extractM09x(id, {}).state, 'unjudged', id);
  }
  const bad = { ...ready.C37, pending: 9 };
  assert.equal(dispatchIntegrated('C37', bad).state, 'conflict');
  assert.equal(extractM09x('C37', bad).state, 'conflict');
  const cov = m09Coverage();
  assert.equal(cov.extractorWired, 19);
  assert.equal(cov.dispatchRoute, 'dispatchP1a');
  assert.equal(cov.formallyAcceptedNew, 0);
});

test('core chain consumes REVIEW01 from state payload, missing not zero', () => {
  const ok = p1aCoreChain(
    { dashboard: { mood: { day: '2026-12-19', upCount: 10, downCount: 5, sampleTotal: 20 } } },
    { day: '2026-12-19' });
  assert.equal(ok.review01.state, 'ready');
  assert.match(ok.line, /剩余提取未补 0/);
  assert.match(ok.line, /正式签收新增 0/);
  const miss = p1aCoreChain(null, { day: '2026-12-19' });
  assert.equal(miss.review01.state, 'missing');
  assert.equal(miss.review01.upCount, null);
  const wrongDay = p1aCoreChain(
    { day: '2026-12-18', upCount: 1, downCount: 1, sampleTotal: 2 },
    { day: '2026-12-19' });
  assert.equal(wrongDay.review01.state, 'conflict');
});

test('candidate page actually calls p1a core chain + hub', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.match(html, /p1aCoreChain\(freshState \?\? statePayload/);
  assert.match(html, /liveEntry\.dispatchLive\(rawId/); // 唯一真源定版，ctx 经 getCtx 注入
  assert.match(html, /P1-A分档/);
});

// 中央集成路1（181 中 P1-A17 + 已接成果真接候选/hub/core-chain）：
// 原反例复跑——路由表不解包、ctx 口径错位、sourceRoute 被覆盖、
// 账本7/闭环10 孤儿、核心链只跑 REVIEW01，逐项永久回归。
test('central1: route-table unwrap + ctx mapping via hub/live-entry', () => {
  const table = { '/api/devices': { count: 0, devices: [] } };
  const viaHub = dispatchIntegrated('FN048', table);
  assert.equal(viaHub.state, 'ready');
  assert.equal(viaHub.sourceRoute, '/api/devices');
  assert.equal(viaHub.payloadSource, 'route-table');
  const mount = createLiveEntryMount({ getSessionRole: () => 'edit',
    getCtx: () => ({ now: Date.parse('2026-12-19T10:00:00+08:00'),
      tradeDay: '2026-12-19', roster: null }) });
  assert.equal(mount.injectRealPayloads(table,
    { tradeDay: '2026-12-19' }).accepted, true);
  const live = mount.dispatchLive('FN048', {});
  assert.equal(live.ownerRoute, 'p1a-dispatch');
  assert.equal(live.countingVerdict, 'ready');
  const wrong = dispatchP1a('FN048', { '/api/state': { count: 0, devices: [] } });
  assert.equal(wrong.state, 'missing');
  assert.ok(wrong.missing.includes('route:/api/devices'));
  assert.equal(dispatchP1a('FN072', {'/api/lock/pending-status': {pendingCount: 0}}).state, 'retired');
  // ctx 口径：tradeDay 锚定旧日自报不 ready；now 映射 nowAt。
  assert.equal(dispatchP1a('REVIEW01',
    { day: '2020-01-01', upCount: 1, downCount: 1, sampleTotal: 3 },
    { tradeDay: '2026-12-19' }).state, 'conflict');
  assert.equal(dispatchP1a('REVIEW01',
    { '/api/state': { day: '2026-12-19', upCount: 10, downCount: 5,
      sampleTotal: 20 } }, { tradeDay: '2026-12-19' }).state, 'ready');
  assert.equal(dispatchP1a('FN072', { pendingCount: 0 },
    { now: Date.parse('2026-12-19T10:00:00+08:00') }).state, 'retired');
  // ctx 自相矛盾不取其一。
  assert.equal(dispatchP1a('REVIEW01',
    { day: '2026-12-19', upCount: 1, downCount: 1, sampleTotal: 3 },
    { day: '2026-12-19', tradeDay: '2026-12-18' }).state, 'conflict');
  // 无声明路由条目遇路由表如实 missing，不整表假判。
  const noRoute = dispatchP1a('EV09', table);
  assert.equal(noRoute.state, 'missing');
  assert.ok(noRoute.missing.some(m => m.startsWith('sourceRoute:')));
});

test('central1: source-route registry single source, 53 extractors', () => {
  assert.equal(Object.keys(P1A_SOURCE_ROUTES).length, 53);
  const vals = Object.values(P1A_SOURCE_ROUTES);
  assert.equal(vals.filter(v => v === null).length, 25);
  assert.equal(vals.filter(Array.isArray).length, 1); // C03 七池
  assert.equal(p1aSourceRouteFor('C03').length, 7);
  assert.equal(p1aSourceRouteFor('POOL01'), null); // 已知无提取器
  assert.equal(p1aSourceRouteFor('NOPE99'), undefined); // 未知区分
  for (const id of P1A_EXTRACTOR_IDS)
    assert.deepEqual(dispatchP1a(id, {}).sourceRoute,
      P1A_SOURCE_ROUTES[id], id);
});

const LEDGER_ROUTES = ['/api/quant-picks', '/api/auction-resonance',
  '/api/intraday-strong', '/api/wash-trend', '/api/preseal',
  '/api/shortline', '/api/v6/matches'];
function filledLedger7() {
  const L = createP1aLedger7();
  L.recordC03({ day: '20261218', pools: LEDGER_ROUTES.map((route, i) =>
    ({ route, state: i === 0 ? 'ready' : 'empty',
      denominator: 100 + i, codes: i === 0 ? ['600000'] : [] })) });
  L.recordEV09({ poolId: 'POOL13', modelVersion: 'm2',
    learningProfileDay: '20261217', day: '20261218' });
  L.recordEV10({ day: '20261218',
    inputCodes: ['600000', '000001'], keptCodes: ['600000'],
    invalidatedCodes: ['000001'] });
  L.recordC04({ code: '000001', auctionDay: '20261218',
    tradingDays: ['20261218', '20261221'],
    frozenSignal: { signal: 'strong', frozenAt: 1766000000000 } });
  L.appendR14({ runId: 'run1', startedAt: 1000,
    lines: [{ at: 2000, level: 'info', text: 'start' }] });
  L.recordR15({ strategyId: 's1', params: { window: 20 },
    scanning: false, lastScanAt: 100000, scannedCount: 80,
    denominator: 100 });
  L.recordR18({ day: '20261218', signals: [
    { id: 'a', code: '600000', hit: true },
    { id: 'b', code: '000001', hit: false }] });
  return L;
}
const LEDGER_OPTS = { tradeDay: '2026-12-18', code: '000001',
  poolId: 'POOL13', runId: 'run1', strategyId: 's1' };

test('central1: ledger7 wired via hub opts, isolated not real', () => {
  // closeout 本地清单与 ledger7 导出逐条对账（防循环导入的代价）。
  assert.deepEqual([...P1A_LEDGER7_IDS], [...LEDGER7_SRC_IDS]);
  assert.equal(P1A17_IDS.length, 17);
  assert.equal(new Set(P1A17_IDS).size, 17);
  const L = filledLedger7();
  for (const id of ['C03', 'EV09', 'EV10', 'C04', 'R14', 'R15', 'R18']) {
    const r = dispatchIntegrated(id, {},
      { ...LEDGER_OPTS, p1aLedger7: L });
    assert.equal(r.state, 'ready', id);
    assert.equal(r.ledger.state, 'produced', id);
    assert.equal(r.ledger.countsAsReal, false, id);
    assert.equal(r.payloadSource, 'p1a-ledger7-isolated', id);
    assert.match(r.remaining, /countsAsReal=false/, id);
    // 未注入实例：如实 not-supplied + missing，不假 ready。
    const bare = dispatchIntegrated(id, {}, LEDGER_OPTS);
    assert.equal(bare.state, 'missing', id);
    assert.equal(bare.ledger.state, 'not-supplied', id);
    // 空账本注入：undetermined 缺口进 missing，不填零。
    const empty = dispatchIntegrated(id, {},
      { ...LEDGER_OPTS, p1aLedger7: createP1aLedger7() });
    assert.equal(empty.state, 'missing', id);
    assert.equal(empty.ledger.state, 'undetermined', id);
  }
  // 直供与账本双证据不一致标冲突（EV10 计数不同）。
  const clash = dispatchP1a('EV10',
    { inputCount: 3, keptCount: 2, invalidatedCount: 1,
      keptCodes: ['600000', '300750'], invalidatedCodes: ['000001'] },
    { ...LEDGER_OPTS, p1aLedger7: L });
  assert.equal(clash.state, 'conflict');
  assert.ok(clash.conflicts.some(c => c.includes('账本7回读')));
});

test('central1: internal-closure10 wired, step conflict downgrades', () => {
  const c31 = { scanState: 'done', cacheState: 'hit', persisted: true,
    writeConfirmed: true, readbackOk: true, priorStateKept: true };
  const steps = [{ kind: 'scan', at: 1 }, { kind: 'confirm', at: 2 },
    { kind: 'write', digest: 'h1', at: 3 },
    { kind: 'readback', digest: 'h1', readbackOk: true, at: 4 }];
  const closed = dispatchIntegrated('C31', c31, { steps });
  assert.equal(closed.state, 'ready');
  assert.equal(closed.closure.closure, 'closed');
  const open = dispatchIntegrated('C31', c31, {});
  assert.equal(open.closure.closure, 'open');
  assert.match(open.remaining, /内部闭环open/);
  const bad = dispatchIntegrated('C31', c31, { steps: [
    ...steps.slice(0, 3),
    { kind: 'readback', digest: 'h2', readbackOk: true, at: 4 }] });
  assert.equal(bad.closure.closure, 'conflict');
  assert.equal(bad.state, 'conflict'); // 步序矛盾不被提取 ready 掩盖
  for (const id of P1A17_IDS.slice(7)) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.closure.closure, 'unjudged', id);
    assert.equal(r.state, 'missing', id);
  }
});

test('central1: core chain dispatches P1-A17, candidate line shows it', () => {
  const bare = p1aCoreChain(
    { day: '2026-12-19', upCount: 1, downCount: 1, sampleTotal: 3 },
    { day: '2026-12-19' });
  assert.equal(bare.internal17.total, 17);
  assert.equal(bare.internal17.byState.missing, 17);
  assert.equal(bare.internal17.closure.unjudged, 10);
  assert.equal(bare.internal17.ledger['not-supplied'], 7);
  assert.match(bare.line, /P1-A17\(181内\)实派17/);
  const full = p1aCoreChain(null, { ...LEDGER_OPTS,
    p1aLedger7: filledLedger7(),
    payloadById: {
      C31: { scanState: 'done', cacheState: 'hit', persisted: true,
        writeConfirmed: true, readbackOk: true, priorStateKept: true },
      REVIEW09: { day: '2026-12-18', denominator: 100, selected: 10,
        hitCount: 6 },
    },
    stepsById: { C31: [{ kind: 'scan', at: 1 },
      { kind: 'confirm', at: 2 },
      { kind: 'write', digest: 'h1', at: 3 },
      { kind: 'readback', digest: 'h1', readbackOk: true, at: 4 }] },
    payloadByRoute: { '/api/state': { day: '2026-12-18', upCount: 10,
      downCount: 5, sampleTotal: 20 } } });
  assert.equal(full.review01.state, 'ready'); // 路由表解包
  assert.equal(full.internal17.ledger.produced, 7);
  assert.equal(full.internal17.closure.closed, 2); // C31+REVIEW09
  assert.equal(full.internal17.byState.ready, 9);
  assert.equal(full.internal17.formallyAcceptedNew, 0);
  assert.equal(full.internal17.realPayloadVerified, 0);
});
