'use strict';

// Execute the original server functions. Network, persistent private state and
// outbound transport are isolated; the candidate loops and their gates are not.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {createRequire} = require('node:module');

const serverFile = path.resolve(__dirname, '..', 'server.js');
const baseRef = process.env.FAYO_REPAIR_BASELINE_REF;
const source = baseRef
  ? execFileSync('git', ['show', baseRef + ':V6_BO/server.js'], {
    cwd: path.resolve(__dirname, '../..'), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
  })
  : fs.readFileSync(serverFile, 'utf8');
const serverRequire = createRequire(serverFile);
const day = '2026-11-30';
const initialTime = Date.parse(day + 'T10:00:00+08:00');
const quiet = {log() {}, warn() {}, error() {}};

function productionFunction(name) {
  const marker = 'function ' + name + '(';
  const start = source.indexOf(marker);
  assert.ok(start >= 0, 'production function exists: ' + name);
  const end = source.indexOf('\n}', start);
  assert.ok(end > start, 'production function boundary exists: ' + name);
  return source.slice(source.slice(start - 6, start) === 'async ' ? start - 6 : start, end + 2);
}

function history() {
  const sessions = require('../config/research-calendar-2026.json').sessions
    .filter(session => session.open && session.date < day).slice(-80);
  assert.equal(sessions.length, 80, 'the fixture has 80 distinct research calendar sessions');
  return sessions.map(({date}, index) => {
    const close = 10 + index * .01;
    return {date, open: close, high: close * 1.01, low: close * .99,
      close, volume: 10000000, amount: 2e8, pct: -.8, complete: true,
      knownAt: Date.parse(date + 'T15:20:00+08:00')};
  });
}

function stock(patch = {}) {
  return {code: '600001', name: '隔离样本', price: 10.79, pct: -1,
    amount: 2e8, turnover: 3, floatCap: 8e9,
    quoteAt: initialTime - 1000, receivedAt: initialTime - 500,
    quoteSource: 'tencent', quoteMode: 'public-live-unverified', canTrade: true,
    tradeDate: day, ...patch};
}

function priorSignal(patch = {}) {
  return {signalId: 'prior-600001', symbol: '600001', code: '600001', name: '隔离样本',
    state: 'repair_candidate', status: 'repair_candidate', strategyVersion: 'repair-fixture-v1',
    lifecycle: 'active',
    source: 'tencent', sourceAt: initialTime - 60000, asOf: initialTime - 60000,
    validUntil: initialTime + 86400000, expiresAt: initialTime + 86400000,
    supportEvidence: [], contraryEvidence: [], confirmationConditions: [], invalidationConditions: [],
    referenceLevels: {support: 10, resistance: 11}, researchOnly: true, canTrade: false, ...patch};
}

function fixture({stocks = [stock()], tracked = [], newsBlocked = false, primary = false,
  flow = {today: 3e6, mainPct: 2, source: 'eastmoney'}, snapshotSource = 'em', extra = {}} = {}) {
  let now = initialTime;
  const calls = {klines: [], klineRequests: [], relay: [], push: [], captures: [], joins: [], errors: []};
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
    getHours() { return new Date(super.getTime() + 28800000).getUTCHours(); }
    getMinutes() { return new Date(super.getTime() + 28800000).getUTCMinutes(); }
  }
  const bars = history();
  const state = {stocks, klines: new Map(stocks.map(row => [row.code, {rows: bars,
    source: snapshotSource, priceBasis: 'qfq', quoteAt: now - 1000, receivedAt: now - 500}])),
  ztPool: [], trendPool: [], bigMoney: {items: []},
  washTrend: {repairSignals: tracked, items: [], day: day.replaceAll('-', '')}};
  const runtime = {
    read() { return {signals: tracked, events: []}; },
    capture(input) { calls.captures.push(input); return {signals: input.signals, changes: [], events: [], persisted: true}; }
  };
  const context = {
    Date: Clock, Map, Set, console: {...quiet, error(...args) { calls.errors.push(args.join(' ')); }},
    path, __dirname: path.dirname(serverFile), require: serverRequire,
    process: {env: {}}, S: state,
    WASH_TREND_MAX_SCAN: 48, WASH_TREND_CONC: 6, WASH_TREND_MAX_PUSH: 3,
    WASH_TREND_CACHE_MS: 5 * 60000,
    _washTrendCache: {}, _washTrendPushed: new Set(), _washTrendPushDay: '',
    todayStr: () => day.replaceAll('-', ''), quoteDayOf: () => day.replaceAll('-', ''),
    isTradingTime: () => true, isDataWindow: () => true, isReplica: () => !primary,
    getRepairPatternRuntime: () => runtime,
    RepairRuntime: serverRequire('./src/server/repair-pattern-runtime'),
    RepairPatterns: serverRequire('./src/strategy/repair-pattern-research'),
    _klineReadMeta: new Map(stocks.map(row => [row.code, {snapshot: {source: snapshotSource,
      priceBasis: 'qfq', receivedAt: now - 500}}])),
    RepairPlans: {...serverRequire('./src/strategy/repair-pattern-plan'), joinRepairCandidates(rows, signals, options) {
      calls.joins.push({rows, signals, options});
      return serverRequire('./src/strategy/repair-pattern-plan').joinRepairCandidates(rows, signals, options);
    }},
    A: {isJunkName: name => /ST|退/.test(name), chipPeakOf: () => null, volTenOf: () => null},
    sectorOfStock: row => row.sector || '电子', sectorHeat: () => ({hot: true, rank: 1, ztN: 3, short: '热'}),
    newsWarnsCode: () => newsBlocked,
    async klineRows(code, minimumBars) { calls.klines.push(code); calls.klineRequests.push({code, minimumBars}); return bars; },
    async klineFlowOf() { return {data: flow}; }, async klineFlowHistOf() { return []; },
    washVsDistribute: () => ({verdict: 'wash', score: 3, reasons: [{side: 'wash', text: '隔离量价证据'}]}),
    accumulateOf: () => ({verdict: 'none', score: 0, reasons: []}),
    aKillOf: () => null, fundsNumber: value => Number.isFinite(value) ? value : null,
    klineMaOf: rows => Object.fromEntries([5, 10, 20].map(period => ['ma' + period,
      rows.map((_, index) => index + 1 < period ? null :
        rows.slice(index - period + 1, index + 1).reduce((sum, row) => sum + row.close, 0) / period)])),
    reviewSnapshotFields: serverRequire('./src/core/recommendation-evidence-review').reviewQuoteSnapshotFields,
    reviewRecommendation: () => ({canRecommend: true, canObserve: true}),
    recommendationSendOptions: (_rows, options) => options,
    pushAll(...args) { calls.push.push(args); return true; },
    _washTrendPersist() {}, buzhangItems: () => [],
    ...extra
  };
  vm.createContext(context);
  vm.runInContext(productionFunction('relayWashOf'), context);
  const actualRelay = context.relayWashOf;
  context.relayWashOf = (...args) => {
    calls.relay.push({length: args[0].length, result: null});
    const result = actualRelay(...args); calls.relay.at(-1).result = result; return result;
  };
  vm.runInContext([productionFunction('capTooSmall'), productionFunction('washTrendScan'),
    productionFunction('nextPlanUniverse')].join('\n'), context);
  return {context, state, calls, runtime, bars,
    scan: () => context.washTrendScan({force: true}),
    nextPlan: () => context.nextPlanUniverse(),
    advance(ms) { now += ms; }};
}

test('production wash scan supplies enough history for its original relay consumer', async () => {
  const x = fixture(); await x.scan();
  assert.deepEqual(x.calls.klines, ['600001']);
  assert.equal(x.calls.relay.length, 1, 'the real scanner reaches the relay consumer');
  assert.ok(x.calls.relay[0].length >= 35,
    'the original minimum is 35; caller must not truncate every usable history to 30');
  assert.equal(x.calls.klineRequests[0].minimumBars, 80, 'a cold cache must fetch the necessary feature window');
});

test('production wash scan continues tracking a prior repair candidate on a positive confirmation day', async () => {
  const x = fixture({stocks: [stock({pct: 3})], tracked: [priorSignal()]});
  await x.scan();
  assert.deepEqual(x.calls.klines, ['600001'], 'a tracked +3% day must be assessed even outside both legacy prescreens');
  assert.equal(x.calls.captures.length, 1);
  const signal = x.calls.captures[0].signals[0];
  assert.equal(signal.source, 'em'); assert.notEqual(signal.state, 'insufficient_evidence');
  assert.equal(signal.availableAt, initialTime - 500, 'the cache receipt remains explicit, not rewritten to evaluation time');
});

test('production wash scan continues tracking a broken candidate with adverse news and outflow', async () => {
  const x = fixture({stocks: [stock({pct: -8})], tracked: [priorSignal()], newsBlocked: true,
    flow: {today: -3e6, mainPct: -2}});
  const result = await x.scan();
  assert.deepEqual(x.calls.klines, ['600001'], 'negative evidence must reach tracking, not disappear at the old prescreen');
  assert.equal(result.items.length, 0, 'tracking a failed signal does not admit a legacy recommendation');
  assert.equal(x.calls.push.length, 0);
  assert.equal(result.repairSignals.length, 1, 'risk-excluded evaluations remain in the actual sample archive');
  assert.ok(result.repairSignals[0].independentRisks.some(risk => risk.id === 'original-news-risk'));
  assert.equal(result.repairSignals[0].canTrade, false);
});

test('production plan source passes repair signals and unchanged legacy candidates to the shared adapter', () => {
  const signal = priorSignal({state: 'repair_confirmed', status: 'repair_confirmed'});
  const x = fixture({tracked: [signal]});
  x.state.trendPool = [stock({score: 72})];
  const result = x.nextPlan();
  assert.equal(x.calls.joins.length, 1, 'repair evidence must reach the real next-plan source');
  const call = x.calls.joins[0];
  assert.equal(call.signals, x.state.washTrend.repairSignals);
  assert.equal(call.options.stocks, x.state.stocks);
  assert.equal(call.options.now, initialTime);
  assert.equal(result.length, 1); assert.equal(result[0].code, '600001');
  assert.equal(result[0].fourteenRaw.score, 72);
});

test('untracked low liquidity, small capitalization and ST still fail the original wash admission gates', async () => {
  for (const patch of [{amount: 1e7}, {floatCap: 1e9}, {name: 'ST隔离样本'}]) {
    const x = fixture({stocks: [stock(patch)], primary: true});
    const result = await x.scan();
    assert.equal(result.items.length, 0, JSON.stringify(patch));
    assert.equal(x.calls.push.length, 0, 'no speculative rule can bypass original risk admission');
  }
});

test('original next-plan junk-name and capitalization gates remain effective', () => {
  const x = fixture();
  x.state.trendPool = [stock({name: 'ST隔离样本'}), stock({code: '600002', floatCap: 1e9}),
    stock({code: '600003', score: 70})];
  const rows = x.nextPlan();
  assert.deepEqual(Array.from(rows, row => row.code), ['600003']);
});

test('original replica scan does not dispatch and row quote time remains the source time', async () => {
  const original = stock(); const x = fixture({stocks: [original]});
  const result = await x.scan();
  assert.equal(x.calls.push.length, 0);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].quoteAt, original.quoteAt);
  assert.equal(result.items[0].quoteSource, original.quoteSource);
});

test('an adverse original flow gate still rejects a research-observable candidate and preserves its sample', async () => {
  const x = fixture({flow: {today: -3e6, mainPct: -2}, primary: true});
  const result = await x.scan();
  assert.equal(result.items.length, 0); assert.equal(x.calls.push.length, 0);
  assert.equal(x.calls.captures.length, 1); assert.equal(result.repairSampleCount, 1);
  assert.notEqual(result.repairSignals[0].state, 'insufficient_evidence');
});

test('an approximate daily amount source is retained as insufficient and cannot enter recommendation rows', async () => {
  const x = fixture({snapshotSource: 'tencent', primary: true});
  const result = await x.scan();
  assert.equal(result.items.length, 0); assert.equal(x.calls.push.length, 0);
  assert.equal(result.repairSignals[0].state, 'insufficient_evidence');
  assert.equal(result.repairSignals[0].eligibleForPlanReview, false);
});

test('archive write failure prevents publishing the freshly computed repair thesis', async () => {
  const x = fixture({primary: true});
  const prior = x.state.washTrend;
  x.runtime.capture = input => {x.calls.captures.push(input); throw Error('isolated durable write failure');};
  const result = await x.scan();
  assert.equal(x.calls.captures.length, 1); assert.equal(result.items.length, 0);
  assert.equal(x.calls.push.length, 0);
  assert.notEqual(x.state.washTrend?.repairSignals?.[0]?.signalId, x.calls.captures[0].signals[0].signalId);
  assert.ok(result.note.includes('异常') || result.repairStatus === 'archive-unavailable');
  assert.equal(x.context._washTrendCache.all.busy, false);
  assert.equal(prior.items.length, 0);
});

test('archive read failure blocks publication and invalidates dependent drafts without changing price boundaries', async () => {
  const x = fixture({primary: true});
  x.state.nextplan = {plan: {repairResearch: {drafts: [{code: '600001', status: 'research-draft',
    repairSignalId: 'previous', validUntil: initialTime + 86400000, entry: [10, 10.2], stop: 9.5, target: 11}]}}};
  x.runtime.read = () => {throw Error('isolated invalid archive');};
  const result = await x.scan();
  assert.equal(result.repairStatus, 'archive-unavailable'); assert.equal(result.items.length, 0);
  const plan = x.state.nextplan.plan.repairResearch.drafts[0];
  assert.equal(plan.status, 'invalidated'); assert.equal(plan.stop, 9.5);
  assert.deepEqual(plan.entry, [10, 10.2]); assert.equal(x.calls.push.length, 0);
});

test('a frozen legacy pool cannot preserve an expired research thesis or dependent plan as active', async () => {
  const x = fixture({primary: true});
  const original = await x.scan();
  const signal = original.repairSignals[0];
  const expired = {...signal, lifecycle: 'expired', validUntil: initialTime - 1};
  x.context._washTrendCache.all.data.frozen = true;
  x.state.nextplan = {plan: {repairResearch: {drafts: [{code: signal.code, status: 'research-draft',
    repairSignalId: signal.signalId, validUntil: initialTime - 1, entry: [10, 10.2], stop: 9.5}]}}};
  x.runtime.read = () => ({signals: [expired], pendingExpiry: [{kind: 'expired'}], changes: []});
  x.runtime.capture = input => {x.calls.captures.push(input); return {signals: [expired], changes: [], persisted: true};};
  const count = x.calls.klines.length;
  const result = await x.scan();
  assert.equal(x.calls.captures.at(-1).scan.reason, 'original-signal-expiry');
  assert.equal(result.repairSignals[0].lifecycle, 'expired');
  assert.equal(x.state.washTrend.repairSignals[0].lifecycle, 'expired');
  assert.equal(x.calls.klines.length, count, 'legacy close freezing remains intact');
  assert.equal(x.state.nextplan.plan.repairResearch.drafts[0].status, 'invalidated');
  assert.equal(x.state.nextplan.plan.repairResearch.drafts[0].stop, 9.5);
});

function historyReader({memory = null, disk = null, response} = {}) {
  let now = initialTime;
  let nextResponse = response;
  const calls = {fetch: [], writes: []};
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
    getHours() { return new Date(super.getTime() + 28800000).getUTCHours(); }
    getMinutes() { return new Date(super.getTime() + 28800000).getUTCMinutes(); }
  }
  const target = history().at(-1).date;
  const state = {klines: new Map(memory ? [['600001', memory]] : [])};
  const context = vm.createContext({Date: Clock, S: state, path,
    _klineAt: new Map(), _klineFreshGate: new Map(), _klineReadMeta: new Map(),
    KLINE_CACHE: '/isolated-cache', KLINE_INTRADAY_TTL: 5 * 60000,
    latestTradeDate: () => target, isMarketOpenNow: () => true,
    klineLastDate: rows => rows?.at(-1)?.date || '',
    klineSet(code, snapshot) { state.klines.set(code, snapshot); },
    _klineWriteErr() {},
    fs: {
      readFileSync() { if (disk) return JSON.stringify(disk); throw Error('isolated cache miss'); },
      statSync() { return {mtimeMs: now - 500}; },
      writeFileSync(...args) { calls.writes.push(args); }
    },
    em: {async fetchKline(code, minimumBars) {
      calls.fetch.push({code, minimumBars}); return nextResponse;
    }}
  });
  vm.runInContext(productionFunction('klineRows'), context);
  return {calls, state, context, read: (...args) => context.klineRows(...args),
    next(value) { nextResponse = value; now++; }};
}

function snapshot(rows = history()) {
  return {rows, source: 'tencent', priceBasis: 'qfq', frequency: '1d', receivedAt: initialTime - 500};
}

test('real klineRows upgrades a fresh 30-row memory cache when repair asks for 80', async () => {
  const memory = snapshot(history().slice(-30));
  const x = historyReader({memory, response: snapshot()});
  const rows = await x.read('600001', 80);
  assert.equal(rows.length, 80);
  assert.deepEqual(x.calls.fetch, [{code: '600001', minimumBars: 80}]);
  assert.equal(x.context._klineReadMeta.get('600001').snapshot.receivedAt, initialTime - 500);
});

test('real klineRows upgrades a 30-row disk cache instead of calling it sufficient', async () => {
  const x = historyReader({disk: snapshot(history().slice(-30)), response: snapshot()});
  const rows = await x.read('600001', 80);
  assert.equal(rows.length, 80);
  assert.deepEqual(x.calls.fetch, [{code: '600001', minimumBars: 80}]);
});

test('real klineRows does not let an earlier 30-row source failure suppress the first 80-row request', async () => {
  const x = historyReader({response: null});
  assert.equal((await x.read('600001')).length, 0);
  x.next(snapshot());
  assert.equal((await x.read('600001', 80)).length, 80);
  assert.deepEqual(x.calls.fetch.map(call => call.minimumBars), [30, 80]);
});

test('real klineRows default caller retains its existing 30-row memory behavior', async () => {
  const memory = snapshot(history().slice(-30));
  const x = historyReader({memory, response: snapshot()});
  assert.equal(await x.read('600001'), memory.rows);
  assert.equal(x.calls.fetch.length, 0);
});
