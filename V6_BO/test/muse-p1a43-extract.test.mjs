import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/nova/muse-p1a43-extract.mjs';
// 中央集成2：统一派发入口在 closeout（dispatchP1a 同一真源），
// 本文件提取器为复杂22唯一实现。
import * as D from '../public/nova/muse-p1a-closeout.mjs';

const DAY = '2026-12-18';
const routePool = (code) => ({ rows: [{ code, day: DAY }], day: DAY,
  count: 1, totalScanned: 5582, hasMore: false });
const OK = {
  C03: [{ '/api/quant-picks': routePool('600000'),
    '/api/auction-resonance': routePool('000001'),
    '/api/intraday-strong': routePool('600001'),
    '/api/wash-trend': routePool('600002'),
    '/api/preseal': routePool('600003'),
    '/api/shortline': routePool('600004'),
    '/api/v6/matches': routePool('600005') }, { day: DAY, role: 'edit' }],
  EV09: [{ poolId: 'POOL13', modelVersion: 'v9',
    learningProfileDay: '2026-12-17', day: DAY }],
  EV10: [{ inputCount: 518, keptCount: 463, invalidatedCount: 55 }],
  EV12: [{ pools: [
    { poolId: '05', sealedAmount: 1e8, promoted: true, sealVerified: true },
    { poolId: '06', sealedAmount: 5e7, promoted: false, sealVerified: true },
    { poolId: '07', sealedAmount: 2e7, promoted: false, sealVerified: false },
  ] }],
  C26: [{ code: '000001', provider: 'tencent', mode: 'read-archive',
    impactChecked: true }],
  C04: [{ code: '600000', auctionDay: '2026-12-17',
    frozenSignal: { signal: 'buy', hash: 'abc' },
    nextTradingDay: DAY }],
  C18: [{ amount: 12.5, unit: '亿元', source: 'etf-flow',
    clockAt: '2026-12-18T15:00:00+08:00', isEstimate: true,
    claimedAsTrade: false }],
  C19: [{ publishedAt: '2026-12-18T09:00:00+08:00',
    knownAt: '2026-12-18T09:05:00+08:00', source: 'wire',
    withdrawn: false, conclusion: '关注' }],
  R14: [{ runId: 'run-1', logLines: ['start', 'scan done'],
    startedAt: '2026-12-18T09:30:00+08:00',
    lastLineAt: '2026-12-18T09:31:00+08:00' }],
  R15: [{ strategyId: 's1', params: { window: 20 }, scanning: false,
    lastScanAt: '2026-12-18T15:00:00+08:00' }],
  R17: [{ strategyId: 's1',
    factors: [{ name: 'mom', score: 30 }, { name: 'vol', score: 20 }],
    totalScore: 50 }],
  R18: [{ day: DAY, signalCount: 100, hitCount: 60,
    claimedHitRate: 60 }, { day: DAY }],
  R20: [{ rankedBy: 'return', sampleFrom: '2026-01-01',
    sampleTo: DAY, rows: [
      { strategyId: 'a', value: 9 }, { strategyId: 'b', value: 5 }] }],
  R22: [{ desktopOk: true, mobileOk: true, desktopDay: DAY,
    mobileDay: DAY, sameDataDay: true }],
  C22: [{ taskId: 't1', resultTaskId: 't1', cancelQueried: true,
    claimedStopped: false }],
  C31: [{ scanState: 'done', cacheState: 'ready', persisted: true,
    writeConfirmed: true, readbackOk: true, priorStateKept: true }],
  C37: [{ decisionId: 'd1', batchId: 'b1', version: 'v2', day: DAY,
    denominator: 100, selected: 60, rejected: 30, pending: 10,
    arrived: 55 }, { day: DAY }],
  C39: [{ mode: 'preview', historyAvailable: true,
    historyShownEmpty: false, deliveredClaimed: false }],
  REVIEW09: [{ day: DAY, denominator: 100, selected: 60,
    hitCount: 30 }, { day: DAY }],
  REVIEW11: [{ day: DAY, strategyId: 's1', sampleSize: 100,
    winCount: 55, claimedWinRate: 55 }, { day: DAY }],
  REVIEW12: [{ day: DAY, planDay: '2026-12-21',
    watchCodes: ['600000', '000001'], planSource: 'plan' }],
  REVIEW13: [{ day: DAY, archiveDay: '2026-12-17', source: 'archive' }],
};

test('complex22 all dispatch to new extractors, ok sample ready', () => {
  assert.equal(M.P1A43_COMPLEX22_IDS.length, 22);
  assert.equal(M.P1A43_IDS.length, 43);
  assert.equal(new Set(M.P1A43_IDS).size, 43);
  for (const c of M.p1a43SpecCoverage()) {
    assert.equal(c.hasSpec, true, c.id);
    assert.equal(c.hasExtractor, true, c.id);
  }
  for (const id of M.P1A43_COMPLEX22_IDS) {
    const [payload, opts] = OK[id];
    const r = D.dispatchP1a43(id, payload, opts ?? {});
    assert.equal(r.extractor, true, id);
    assert.equal(r.state, 'ready', `${id}: ${JSON.stringify(r)}`);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.ok(r.externalRemaining, id);
    const empty = D.dispatchP1a43(id, {});
    assert.notEqual(empty.state, 'ready', id);
  }
  assert.deepEqual(D.p1a43Remaining(), { total: 43,
    extractionWired: 43, priorMedium21: 21, newComplex22: 22,
    extractionRemaining: 0, sourceOrExternalBlocked: 22,
    realPayloadUnverified: 43, formallyAcceptedNew: 0 });
});

test('medium21 delegated to prior closeout extractors, unknown null', () => {
  const r = D.dispatchP1a43('FN080',
    { queued: 1, running: 2, failed: 0, done: 3 });
  assert.equal(r.state, 'ready');
  assert.equal(r.p1a43, 'medium21-prior');
  assert.equal(D.dispatchP1a43('POOL01', {}), null);
  assert.equal(D.dispatchP1a43('NOPE', {}), null);
});

test('C03 seven pools via poolBoard: denominator/pagination/dedup', () => {
  const [payload, opts] = OK.C03;
  const r = M.extractC03(payload, opts);
  assert.equal(r.poolCount, 7);
  assert.equal(r.rowTotal, 7);
  assert.equal(r.denominatorTotal, 5582 * 7);
  // 缺分母不以行数冒充、缺档不计零
  const noDen = M.extractC03({ ...payload,
    '/api/quant-picks': { rows: [{ code: '600000', day: DAY }],
      day: DAY, count: 1 } }, opts);
  assert.equal(noDen.state, 'missing');
  assert.equal(noDen.denominatorTotal, null);
  assert.ok(noDen.missing.some(m => m.includes('denominator')));
  // 锁池不冒充零命中
  const locked = M.extractC03({ ...payload,
    '/api/shortline': { locked: true } }, opts);
  assert.notEqual(locked.state, 'ready');
  assert.equal(locked.rowTotal, null);
});

test('counterexamples: no impersonation / no zero-fill / no write', () => {
  // EV09 未来档案 + 命名冲突; EV10 计数不闭合 + 隔离失效
  assert.equal(M.extractEV09({ poolId: 'POOL14', modelVersion: 'v',
    learningProfileDay: '2026-12-19', day: DAY }).state, 'conflict');
  assert.equal(M.extractEV10({ inputCount: 518, keptCount: 463,
    invalidatedCount: 54 }).state, 'conflict');
  assert.equal(M.extractEV10({ inputCount: 2, keptCount: 1,
    invalidatedCount: 1, keptCodes: ['600000'],
    invalidatedCodes: ['600000'] }).overlapCount, 1);
  // EV12 未核封单称晋级
  assert.equal(M.extractEV12({ poolId: '05', sealedAmount: 1e8,
    promoted: true, sealVerified: false }).state, 'conflict');
  // C26 写动作未授权 blocked 不执行; 前导零丢失冲突
  const cap = M.extractC26({ code: '600000', provider: 'x',
    mode: 'capture', impactChecked: true });
  assert.equal(cap.state, 'blocked'); assert.equal(cap.writeExecuted, false);
  assert.equal(M.extractC26({ code: 600000, provider: 'x',
    mode: 'read-archive', impactChecked: true }).state, 'conflict');
  // C04 缺档给原因仍 missing 不冒充; 次日表现无冻结信号冲突
  const miss = M.extractC04({ code: '600000',
    auctionDay: '2026-12-17', nextTradingDay: DAY,
    missingReason: '无存档' });
  assert.equal(miss.state, 'missing'); assert.equal(miss.frozenSignal, null);
  assert.equal(M.extractC04({ code: '600000',
    auctionDay: '2026-12-17', nextTradingDay: DAY,
    nextDayReturnPct: 3 }).state, 'conflict');
  // C18 估计冒充成交; C19 撤回结论抑制
  assert.equal(M.extractC18({ amount: 1, unit: '亿', source: 's',
    clockAt: '2026-12-18T15:00:00+08:00', isEstimate: true,
    claimedAsTrade: true }).state, 'conflict');
  const wd = M.extractC19({ publishedAt: '2026-12-18T09:00:00+08:00',
    knownAt: '2026-12-18T09:05:00+08:00', source: 's',
    withdrawn: true, conclusion: '买' });
  assert.equal(wd.state, 'conflict'); assert.equal(wd.conclusion, null);
  // R14 通知日志冒充运行日志; R15 过期称扫描中, 参数值不透传
  assert.equal(M.extractR14({ runId: 'r', source: 'push-log',
    logLines: ['x'], startedAt: '2026-12-18T09:00:00+08:00',
    lastLineAt: '2026-12-18T09:01:00+08:00' }).state, 'conflict');
  const r15 = M.extractR15({ strategyId: 's',
    params: { secretKey: 'v' }, scanning: true,
    lastScanAt: '2026-12-18T09:00:00+08:00' },
    { nowAt: '2026-12-18T15:00:00+08:00' });
  assert.equal(r15.state, 'conflict');
  assert.deepEqual(r15.paramKeys, ['secretKey']);
  assert.ok(!JSON.stringify(r15).includes('"v"'));
  // R17 总分复算; R18 率复算 + 零分母未判定不填零
  assert.equal(M.extractR17({ strategyId: 's',
    factors: [{ name: 'a', score: 1 }], totalScore: 99 }).state,
    'conflict');
  const r18 = M.extractR18({ day: DAY, signalCount: 0, hitCount: 0,
    claimedHitRate: 0 });
  assert.notEqual(r18.state, 'ready');
  assert.equal(r18.recalculatedRate, null);
  // R20 未降序; R22 自报同日与复算不符, ready 不等于真机
  assert.equal(M.extractR20({ rankedBy: 'v', sampleFrom: '2026-01-01',
    sampleTo: DAY, rows: [{ strategyId: 'a', value: 1 },
      { strategyId: 'b', value: 2 }] }).state, 'conflict');
  assert.equal(M.extractR22({ desktopOk: true, mobileOk: true,
    desktopDay: DAY, mobileDay: '2026-12-17',
    sameDataDay: true }).state, 'conflict');
  assert.equal(M.extractR22(OK.R22[0]).realDeviceVerified, false);
  // C22 取消冒充停止 + 串任务; C31 未回读称持久化
  assert.equal(M.extractC22({ taskId: 't1', resultTaskId: 't2',
    cancelQueried: true, claimedStopped: true }).state, 'conflict');
  assert.equal(M.extractC31({ scanState: 'done', cacheState: 'ready',
    persisted: true, writeConfirmed: true, readbackOk: false,
    priorStateKept: true }).state, 'conflict');
  assert.equal(M.extractC31({ scanState: 'failed', cacheState: 'empty',
    persisted: false, writeConfirmed: false, readbackOk: false,
    priorStateKept: true }).state, 'ready');
  // C37 分母不闭合; C39 历史不可用显空 + 预览冒充送达
  assert.equal(M.extractC37({ decisionId: 'd', batchId: 'b',
    version: 'v', denominator: 100, selected: 60, rejected: 30,
    pending: 9, arrived: 1 }).state, 'conflict');
  assert.equal(M.extractC37({ decisionId: 'd', batchId: 'b',
    version: 'v', denominator: 2, selected: 0, rejected: 2,
    pending: 0, arrived: 2 }).state, 'conflict');
  assert.equal(M.extractC39({ mode: 'preview',
    historyAvailable: false, historyShownEmpty: true,
    deliveredClaimed: true }).state, 'conflict');
  // REVIEW09/11 计数关系与率; REVIEW12 重复代码; REVIEW13 快照冒充档案
  assert.equal(M.extractREVIEW09({ day: DAY, denominator: 10,
    selected: 20, hitCount: 1 }).state, 'conflict');
  assert.equal(M.extractREVIEW11({ day: DAY, strategyId: 's',
    sampleSize: 100, winCount: 55, claimedWinRate: 90 }).state,
    'conflict');
  assert.equal(M.extractREVIEW12({ day: DAY, planDay: '2026-12-21',
    watchCodes: ['600000', '600000'] }).state, 'conflict');
  assert.equal(M.extractREVIEW13({ day: DAY, archiveDay: DAY,
    source: 's', snapshot: true, claimedArchive: true }).state,
    'conflict');
});

test('candidate/core adapters: missing payload undecided, C03 from routes', () => {
  const cand = D.p1a43Candidate({ R18: OK.R18[0] }, { day: DAY });
  assert.equal(cand.items.length, 1);
  assert.equal(cand.items[0].state, 'ready');
  assert.equal(cand.undecided.length, 42);
  const core = D.p1a43CoreChain(
    { payloadByRoute: OK.C03[0], payloadById: { REVIEW09: OK.REVIEW09[0] },
      role: 'edit', day: DAY });
  const c03 = core.items.find(i => i.id === 'C03');
  assert.equal(c03.state, 'ready');
  assert.ok(core.wiredLines.some(l => l.startsWith('p1a43:C03=ready')));
  assert.equal(core.undecided.length, 41);
  assert.equal(core.remaining.formallyAcceptedNew, 0);
});

test('C18 does not declare a retained row ready before its observation clock', () => {
  const p = OK.C18[0], at = Date.parse(p.clockAt);
  assert.equal(M.extractC18(p, {nowAt: at}).state, 'ready');
  assert.equal(M.extractC18(p, {nowAt: at - 1}).state, 'conflict');
  assert.equal(M.extractC18({...p,clockAt: null}, {nowAt: at}).state, 'missing');
});

test('C18 missing sources and contradictory claims cannot authorize a trade label', () => {
  const p = {...OK.C18[0], isEstimate: false, claimedAsTrade: true};
  assert.equal(M.extractC18(p, { nowAt: p.clockAt }).tradeClaimAllowed, true);
  for (const bad of [{source:null}, {caliber:'stock',claimedEtf:true}, {isEstimate:true}]) {
    const observed = M.extractC18({...p,...bad}, { nowAt: p.clockAt });
    assert.notEqual(observed.state, 'ready');
    assert.equal(observed.tradeClaimAllowed, false);
  }
});

test('C18 dispatch rejects a late or contradictory receipt without losing reported zero', () => {
  const p = { ...OK.C18[0], amount: 0, isEstimate: false, claimedAsTrade: true };
  const nowAt = Date.parse(p.clockAt);
  const good = D.dispatchP1a43('C18', p, { nowAt });
  assert.equal(good.amount, 0);
  assert.equal(good.state, 'ready');
  assert.equal(good.tradeClaimAllowed, true);
  assert.equal(good.realPayloadVerified, false);
  for (const [delta, opts] of [
    [{}, { now: nowAt - 1 }], [{}, { now: nowAt + 1, nowAt }],
    [{}, { nowAt: NaN }], [{}, { nowAt, day: DAY, tradeDay: '2026-12-17' }],
    [{ clockAt: '2026-02-30T15:00:00+08:00' }, { nowAt }],
    [{ clockAt: '2026-12-18T11:00:00' }, { nowAt }],
    [{ clockAt: 1e22 }, { nowAt }], [{ clockAt: null }, { nowAt }],
    [{ claimedEtf: true }, { nowAt }], [{ source: '' }, { nowAt }],
    [{ unit: '' }, { nowAt }], [{ isEstimate: true }, { nowAt }]
  ]) {
    const r = D.dispatchP1a43('C18', { ...p, ...delta }, opts);
    assert.notEqual(r.state, 'ready', JSON.stringify([delta, opts]));
    assert.equal(r.tradeClaimAllowed, false);
    assert.equal(r.formallyAcceptedNew, 0);
  }
});

test('C18 central dispatch keeps contradictory financial evidence out of every trade claim', async () => {
  const { dispatchIntegrated } = await import('../public/nova/muse-integration-hub.mjs');
  const p = { ...OK.C18[0], isEstimate: false, claimedAsTrade: true };
  const at = Date.parse(p.clockAt);
  for (const [row, nowAt, valid] of [
    [p, at, true], [p, at - 1, false], [{ ...p, source: null }, at, false],
    [{ ...p, caliber: 'stock', claimedEtf: true }, at, false],
    [{ ...p, isEstimate: true }, at, false],
  ]) {
    const result = dispatchIntegrated('C18', row, { nowAt });
    assert.equal(result.route, 'p1a-dispatch');
    assert.equal(result.tradeClaimAllowed, valid);
    assert.equal(result.state === 'ready', valid);
    assert.equal(result.ok, false);
    assert.equal(result.acceptance, 'not-formally-accepted');
  }
});
