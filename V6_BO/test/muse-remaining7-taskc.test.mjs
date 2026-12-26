// remaining7 任务C：第2/3/5组贯通 + 架构门禁 + 后台持久化闭环核查。
// 四模块（market-scheduling/workbench-market/kline-business/
// selfcalc-signal）须被正式业务调用（core-chain/pipeline/live 入口），
// 策略证据（六形态/十四/36/22池挂载、突破站稳回踩）进决策；
// 后台写闭环以文件型幂等存储模拟重启重放核查（隔离，不连生产）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, existsSync }
  from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCoreChain } from '../public/nova/muse-core-chain.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';
import { parseSinaKline, SINA_SCALES }
  from '../public/nova/muse-multitimeframe-kline.mjs';
import { poolBoard } from '../public/nova/muse-wiring-shell.mjs';
import { MarketScheduler, KlineCache }
  from '../public/nova/muse-market-scheduling.mjs';
import { createRefreshGuard }
  from '../public/nova/muse-workbench-market.mjs';
import { createServerAuth }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor }
  from '../server/muse-server-write.mjs';
import { createServerHandler }
  from '../server/muse-server-handler.mjs';
import { readPushHistorySlices, projectPrivateChannel,
  projectChannelOverview }
  from '../public/nova/push-log-readout.mjs';

const nova = f => readFileSync(
  new URL(`../public/nova/${f}`, import.meta.url), 'utf8');

test('正式业务调用方：四模块非仅测试引用', () => {
  const core = nova('muse-core-chain.mjs');
  for (const m of ['muse-market-scheduling', 'muse-workbench-market',
    'muse-kline-business', 'muse-selfcalc-signal'])
    assert.ok(core.includes(`from './${m}.mjs'`), `core-chain 未接 ${m}`);
  const live = nova('muse-live.html');
  for (const s of ['new MarketScheduler()', 'new KlineCache({',
    'planCache: coreSharedCache', 'scanCache: coreSharedCache',
    'createRefreshGuard()', 'workbenchFetchImpl', 'poolsView,',
    'strategyEvidence'])
    assert.ok(live.includes(s), `live 入口未接 ${s}`);
  const pipe = nova('muse-pipeline.mjs');
  assert.ok(pipe.includes('strategyEvidence'), 'pipeline 未消费策略证据');
});

const resp = text => {
  const b = new TextEncoder().encode(text);
  return { ok: true, status: 200,
    arrayBuffer: async () =>
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
const T = (h, m, s = 0) => Date.parse(
  `2026-12-19T${String(h).padStart(2, '0')}:` +
  `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}+08:00`);
const NOW = T(10, 4, 20);
const quoteLine = 'var hq_str_sh600000="PF,10.00,9.70,10.08,10.20,9.95,' +
  `10.07,10.08,123456,1234567.89,${'0,'.repeat(20)}2026-12-19,10:04:10,00";`;
const indexLines = [
  'var hq_str_sh000001="IDX,3615,3616.04,3625,3630,3610,0,0,1,1,' +
    `${'0,'.repeat(20)}2026-12-19,10:04:10,00";`,
  'var hq_str_sz399001="IDX,10800,10813.26,10850,10860,10790,0,0,1,1,' +
    `${'0,'.repeat(20)}2026-12-19,10:04:10,00";`,
  'var hq_str_sz399006="IDX,2350,2366.46,2370,2380,2340,0,0,1,1,' +
    `${'0,'.repeat(20)}2026-12-19,10:04:10,00";`].join('\n');
function klineRows(scale) {
  return Array.from({ length: 30 }, (_, i) => {
    const day = `2026-11-${String(i + 1).padStart(2, '0')}`;
    let o = 9.85, h = 10, l = 9.8, c = 9.9, v = 1000000;
    if (i === 27) { o = 9.9; h = 10.4; l = 9.85; c = 10.3; v = 2000000; }
    else if (i === 28) { o = 10.3; h = 10.35; l = 10.0; c = 10.2; }
    else if (i === 29) { o = 10.2; h = 10.3; l = 10.05; c = 10.25; v = 3000000; }
    return { day: scale >= 240 ? day : `${day} 10:00:00`,
      open: String(o), high: String(h), low: String(l),
      close: String(c), volume: String(v) };
  });
}
const dailyBars = [
  ...Array.from({ length: 25 }, (_, i) => ({
    code: '600000',
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    open: 9.85, high: 10, low: 9.8, close: 9.9, volume: 1000000 })),
  { code: '600000', date: '2026-12-19', open: 10, high: 10.2,
    low: 9.95, close: 10.08, volume: 2000000 }];
const series = [[9, 55, 9.90], [9, 56, 9.95], [9, 57, 9.98],
  [9, 58, 9.99], [9, 59, 10.00], [10, 0, 10.10], [10, 1, 10.12],
  [10, 2, 10.11], [10, 3, 10.02], [10, 4, 10.08]]
  .map(([h, m, p], i) => ({ code: '600000', price: p, at: T(h, m),
    vol: 1000 + i * 200, source: 'tencent-minute',
    granularity: 'minute' }));

test('核心链贯通：调度门/K线五挂载/工作台异动/自算提示进 pipeline', async () => {
  const scheduler = new MarketScheduler();
  const cache = new KlineCache();
  const byScale = Object.fromEntries(SINA_SCALES.map(s =>
    [s, parseSinaKline(klineRows(s), 'sh600000', s,
      { now: '2026-12-19 10:04:10' }).bars]));
  const r = await runCoreChain({
    code: '600000', market: 'sh', now: NOW, role: 'edit',
    targetDay: '2026-12-19', isTradingDay: true, minutes: 604,
    fetchImpl: async () => resp(quoteLine),
    series: [...series], bars: dailyBars,
    multiTimeframeBars: byScale,
    poolsView: poolBoard({}, 'edit', { expectDay: '2026-12-19' }),
    fourteenRecheck: { code: '600000', total: 14, hit: 14,
      miss: 0, unknown: 0 },
    rules36: Array.from({ length: 36 }, (_, i) =>
      ({ code: '600000', id: `S${i + 1}` })),
    marketScheduler: scheduler, klineCache: cache,
    workbenchFetchImpl: async () => resp(`${quoteLine}\n${indexLines}`),
    workbenchRefreshGuard: createRefreshGuard(),
    workbenchUnacked: new Set(),
  });
  const se = r.strategyEvidence;
  assert.ok(se, 'strategyEvidence 缺失');
  assert.equal(se.gate.state, 'eligible');
  assert.equal(se.gate.canSignal, true);
  assert.equal(se.scheduling.dispatch.outcomeStatus, 'ok');
  assert.equal(se.scheduling.dispatch.coverage, 1);
  assert.equal(se.klineBusiness.status, 'ok');
  assert.equal(se.klineBusiness.okScales.length, 7);
  assert.equal(r.klineBusinessCardRows.length, 7);
  for (const k of ['patterns6', 'fourteen', 'rules36', 'pools22',
    'radar']) {
    assert.equal(se.attachments[k].status, 'attached',
      `${k} 未挂载: ${se.attachments[k].reason}`);
    assert.equal(se.attachments[k].votesAdded, 0);
    assert.equal(se.attachments[k].membershipChanged, false);
    assert.equal(se.attachments[k].eventsCreated, 0);
  }
  assert.equal(se.workbench.supplyStatus, 'ok');
  assert.equal(se.workbench.indices.length, 3);
  assert.equal(se.workbench.refresh.accepted, true);
  assert.ok(se.workbench.anomalies.some(e => e.type === 'pct-move'));
  assert.ok(se.workbench.anomalies.every(e => e.signal === false));
  assert.ok(se.scheduling.anomalyEnqueue.taskIds.length >= 1,
    '异动未排调度复核');
  assert.equal(se.selfCalc.structure.level, 10);
  assert.equal(se.selfCalc.structure.levelSource,
    'calculated:daily-bars-prior-20d-high');
  assert.equal(se.selfCalc.structure.state, 'pullback-held');
  assert.equal(se.selfCalc.structure.promptEligible, true);
  assert.equal(se.selfCalc.overall, 'signal-prompt');
  // pipeline 真消费：证据详情 + trace + 正式计数不被辅助证据改写
  const evStage = r.stages.evidence;
  assert.ok(evStage.detail.strategyEvidence);
  assert.equal(evStage.detail.fourteen.counts.unknown, 14);
  assert.equal(evStage.detail.rules36.counts.unknown, 36);
  for (const t of ['muse-market-scheduling:decisionGate',
    'muse-kline-business:attach5consumers',
    'muse-workbench-market:detectWorkbenchAnomalies',
    'muse-selfcalc:evaluateSelfCalcSignal'])
    assert.ok(r.stages.evidence.trace.includes(t), `trace 缺 ${t}`);
  assert.match(r.summary, /策略证据:调度门eligible/);
  assert.equal(r.marketScheduler, scheduler);
  assert.equal(r.klineCache, cache);
  assert.ok(se.scheduling.klineCache.merges.length >= 7);
});

test('核心链 stale：调度门未判定排复核，裁决仍 blocked', async () => {
  const staleLine = quoteLine.replace('2026-12-19,10:04:10',
    '2026-12-18,15:00:00');
  const r = await runCoreChain({
    code: '600000', market: 'sh', now: NOW, role: 'edit',
    targetDay: '2026-12-19', isTradingDay: true, minutes: 604,
    fetchImpl: async () => resp(staleLine),
    series: [...series], bars: dailyBars,
  });
  assert.equal(r.verdict.status, 'blocked');
  assert.equal(r.strategyEvidence.gate.state, 'undetermined');
  assert.equal(r.strategyEvidence.gate.canSignal, false);
  assert.deepEqual(r.strategyEvidence.scheduling.requeuedCodes,
    ['600000']);
  assert.ok(r.missingInputs.includes('decisionGate-undetermined'));
});

// pipeline 决策效应：完整候选夹具（模拟标注）+ 策略证据三态
const PNOW = 1797600000000;
const evRows = (prefix, n, hit) => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${i + 1}`, code: '600000', value: hit(i) ? 2 : 0,
  threshold: 1, op: '>=', time: PNOW - 1000, basis: '量价齐升证据' }));
function candidateInput(strategyEvidence) {
  const ledger = { account: 'SIM-ACC', date: '2026-12-18', revision: 1,
    fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100000,
    availableCash: 80000, reservedCash: 20000, equity: 110000,
    marketValue: 10000,
    positions: [{ code: '600000', shares: 1000, cost: 9, available: 1000, frozen: 0 }] };
  return { provenance: 'simulated', now: PNOW, code: '600000',
    role: 'edit', dataDay: '2026-12-18', targetDay: '2026-12-18',
    isTradingDay: true, minutes: 600,
    request: { id: 'req-1', code: '600000' },
    response: { id: 'req-1', code: '600000' },
    quotes: [{ code: '600000', price: 10, prevClose: 9.9,
      at: PNOW - 2000, source: 'sim-a' },
      { code: '600000', price: 10.01, prevClose: 9.9,
        at: PNOW - 1000, source: 'sim-b' }],
    primary: { code: '600000', price: 10, quoteAt: PNOW - 2000 },
    backup: { code: '600000', price: 10.01, quoteAt: PNOW - 1000 },
    series: [{ code: '600000', price: 9.9, at: PNOW - 59000 },
      { code: '600000', price: 10, at: PNOW - 1000 }],
    trades: [{ code: '600000', amount: 2000000, side: 'buy' }],
    largeThreshold: 1000000,
    book: { code: '600000', at: PNOW - 1000,
      bids: [{ price: 9.99, vol: 100 }],
      asks: [{ price: 10.01, vol: 80 }] },
    pools: { '系统精选': { date: '2026-12-18',
      rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } },
    bars: [{ code: '600000', date: '2026-12-17', open: 9.8,
      high: 10.1, low: 9.7, close: 10, volume: 100000 }],
    patterns: evRows('P', 6, i => i < 2),
    fourteen: evRows('F', 14, () => true),
    rules36: evRows('R', 36, () => true),
    radar: [{ code: '600000', type: 'surge', at: PNOW - 3000 }],
    ledgerA: ledger, ledgerB: JSON.parse(JSON.stringify(ledger)),
    positions: [{ code: '600000', qty: 1000, cost: 9,
      date: '2026-12-17' }],
    account: { accountId: 'SIM-ACC', verified: true, locked: false },
    order: { code: '600000', side: 'buy', amount: 10000, qty: 1000 },
    limitUp: 10.89, limitDown: 8.91, volume: 100000,
    peakEquity: 115000, drawdownThresholdPct: 10,
    notify: { current: 'pending', next: 'sent' },
    reviewPrices: [10, 10.2, 10.5, 11, 11.5, 12, 12.5],
    signalIndex: 0, costPct: 0.1,
    reviewReturns: [1, 2, -0.5, 3, 0.5],
    reviewEvidence: { code: '600000', signalDate: '2026-12-11',
      window: 'T+5', returnPct: 15, source: 'simulated-fixture' },
    reviewFeatures: [{ name: 'close', time: PNOW - 86400000 }],
    strategyEvidence };
}
const seFixture = over => ({
  code: '600000', gate: { state: 'eligible', canSignal: true },
  attachments: { patterns6: { status: 'attached', votesAdded: 0 } },
  klineBusiness: { code: '600000', status: 'ok', okScales: [240],
    missingScales: [], summary: {}, structureVotes: 1, cardRows: [] },
  workbench: { anomalies: [] },
  selfCalc: { overall: 'signal-prompt',
    structure: { state: 'pullback-held', promptEligible: true } },
  votesAdded: 0, canUpgradeVerdict: false, ...over });

test('决策：提示进裁决说明不改计数；门未判定/伪造票数降 incomplete', () => {
  const ok = runPipeline(candidateInput(seFixture()));
  assert.equal(ok.verdict.status, 'candidate-simulated',
    ok.verdict.explain);
  assert.match(ok.verdict.explain, /策略证据调度门eligible/);
  assert.match(ok.verdict.explain, /自算signal-prompt结构pullback-held/);
  assert.equal(ok.stages.evidence.detail.fourteen.counts.hit, 14);
  assert.equal(ok.stages.evidence.detail.rules36.counts.hit, 36);

  const gated = runPipeline(candidateInput(seFixture({
    gate: { state: 'undetermined', canSignal: false,
      reason: 'stale' } })));
  assert.equal(gated.verdict.status, 'incomplete');
  assert.ok(gated.stages.evidence.reasons
    .some(x => x.startsWith('strategy-gate-undetermined')));

  const forged = runPipeline(candidateInput(seFixture({
    votesAdded: 7 })));
  assert.equal(forged.verdict.status, 'incomplete');
  assert.ok(forged.stages.evidence.reasons
    .some(x => x.startsWith('strategy-evidence-forged')));

  const invalidated = runPipeline(candidateInput(seFixture({
    selfCalc: { overall: 'evidence-invalidated',
      structure: { state: 'invalidated', promptEligible: false } } })));
  assert.equal(invalidated.verdict.status, 'candidate-simulated');
  assert.ok(invalidated.stages.evidence.reasons
    .some(x => x.startsWith('breakout-hold-pullback-invalidated')));
});

test('后台持久化闭环：文件型幂等存储重启重放不重执行', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fayo-taskc-'));
  const file = join(dir, 'idem.json');
  const fileStore = () => {
    const load = () => existsSync(file)
      ? JSON.parse(readFileSync(file, 'utf8')) : {};
    const save = m => writeFileSync(file, JSON.stringify(m));
    return {
      get: k => load()[k] ?? null,
      set: (k, v) => { const m = load(); m[k] = v; save(m); },
      delete: k => { const m = load(); delete m[k]; save(m); },
      entries: () => Object.entries(load()),
      size: () => Object.keys(load()).length,
    };
  };
  const SECRET = 'taskc-test-secret-0123456789abcdef-0123456789';
  const RECORD_SECRET = 'taskc-record-secret-0123456789abcdef-0123';
  let applied = 0;
  const body = { action: 'add', code: '600000', qty: 100,
    price: 10.5, accountId: 'acc-1' };
  const build = () => {
    const auth = createServerAuth({ ownerSubject: 'ed-taskc', secret: SECRET,
      now: () => PNOW });
    const writeExecutor = createWriteExecutor({
      store: fileStore(), now: () => PNOW,
      recordSecret: RECORD_SECRET,
      sessionAuthority: auth.sessionAuthority,
      accountAuthority: async () => true });
    const handler = createServerHandler({ auth, writeExecutor,
      writeHandlers: { '/api/holdings': {
        apply: async b => { applied++; return { ok: true, ...b }; },
        readback: async () => ({ positions: [{ ...body }] }),
      } } });
    return { auth, handler };
  };
  const first = build();
  const s1 = first.auth.createSession(
    { sub: 'ed-taskc', role: 'edit', ttlMs: 60000 });
  const req = token => ({ method: 'POST', url: '/api/holdings',
    headers: { authorization: `Bearer ${token}`,
      'x-idempotency-key': 'key-taskc-0001' }, body });
  const r1 = await first.handler.handle(req(s1.token));
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.state, 'verified');
  assert.equal(applied, 1);
  assert.ok(existsSync(file), '幂等记录未落盘');
  // 模拟进程重启：全新 auth/executor/handler + 同一文件存储。
  // 会话存储为内存（重启后须重新登录，如实），幂等终态跨重启保留。
  const second = build();
  const s2 = second.auth.createSession(
    { sub: 'ed-taskc', role: 'edit', ttlMs: 60000 });
  const r2 = await second.handler.handle(req(s2.token));
  assert.equal(r2.body.replayed, true, JSON.stringify(r2.body));
  assert.equal(r2.body.state, 'verified');
  assert.equal(applied, 1, '重启重放不得重执行 apply');
});

test('架构门禁原反例：push-log 信封拒绝接真源，行内失败仍是历史', async () => {
  // SYS24 原反例 + 嵌套/键名变体/模拟标记不得绕过信封真源
  for (const extra of [{ ok: 'false' }, { error: 'denied' },
    { ok: true, locked: true }, { status: 403 }, { ok: null },
    { success: false }, { status: 'blocked' },
    { ok: true, meta: { ok: false } }, { OK: false },
    { ok: true, simulated: true },
    { ok: true, provenance: 'simulated' }]) {
    const pair = await readPushHistorySlices(
      async () => ({ ...extra, log: [] }), true);
    assert.deepEqual(pair, { overview: null, list: null },
      JSON.stringify(extra));
  }
  // getter 信封 fail-closed 且不触发 getter（TOCTOU）
  let getterCalls = 0;
  const evil = { log: [] };
  Object.defineProperty(evil, 'ok',
    { enumerable: true, get() { getterCalls++; return true; } });
  assert.equal((await readPushHistorySlices(async () => evil))
    .overview, null);
  assert.equal(getterCalls, 0);
  // log 行内失败投递是合法历史；明确未锁定不误杀
  const legit = { ok: true, locked: 'unlocked',
    log: [{ ok: false, error: 'x', status: '发送失败' }] };
  assert.equal((await readPushHistorySlices(async () => legit))
    .overview, legit);
  // 通道设置：嵌套拒绝不报 configured，业务 missing 不误杀
  const rejected = { ok: true, meta: { ok: false }, revision: 1,
    private: { configured: true, ownerBound: true, status: 'configured' } };
  assert.equal(projectPrivateChannel(rejected, false).status,
    'unknown');
  assert.equal(projectChannelOverview(rejected, 'private', false)
    .status, 'unknown');
  const missing = { ok: true, revision: 1,
    private: { configured: false, ownerBound: false, status: 'unconfigured' } };
  assert.equal(projectPrivateChannel(missing, false).status,
    'missing');
  assert.equal(projectChannelOverview(missing, 'private', false)
    .status, 'missing');
});
