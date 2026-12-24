'use strict';

// Execute the original server functions. Network, persistent private state and
// outbound transport are isolated; the candidate loops and their gates are not.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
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

function history(confirmed = false) {
  const sessions = require('../config/research-calendar-2026.json').sessions
    .filter(session => session.open && session.date < day).slice(-80);
  assert.equal(sessions.length, 80, 'the fixture has 80 distinct research calendar sessions');
  const tail = [13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13, 13, 13.02, 13.05, 13.08, 13.1, 13.15, 13.2, confirmed ? 13.7 : 13.22];
  return sessions.map(({date}, index) => {
    const close = index < 65 ? +(8.4 + index * .08).toFixed(4) : tail[index - 65];
    const previous = index ? index <= 65 ? +(8.4 + (index - 1) * .08).toFixed(4) : tail[index - 66] : null;
    return {date, open: close - .06, high: close + .02, low: close - .12,
      close, volume: index === 79 && confirmed ? 1500000 : index >= 65 ? 500000 : 1000000,
      amount: 2e8, pct: previous ? (close / previous - 1) * 100 : 0, complete: true,
      knownAt: Date.parse(date + 'T15:20:00+08:00')};
  });
}

function stock(patch = {}) {
  return {code: '600001', name: '隔离样本', price: 13.22, pct: -1,
    amount: 2e8, turnover: 3, floatCap: 8e9,
    quoteAt: initialTime - 1000, receivedAt: initialTime - 500,
    quoteSource: 'tencent', quoteMode: 'public-live-unverified', canTrade: true,
    tradeDate: day, ...patch};
}

function priorSignal({confirmed = false, priceBasis = 'qfq'} = {}) {
  const R = serverRequire('./src/strategy/repair-pattern-research');
  const signal = R.evaluateRepairPattern({code: '600001', name: '隔离样本', rows: history(confirmed),
    source: 'em', priceBasis, amountUnit: 'CNY', asOf: initialTime - 60000});
  R.validateRepairSignal(signal);
  assert.equal(signal.state, confirmed ? 'repair_confirmed' : 'repair_candidate');
  return signal;
}

function fixture({stocks = [stock()], tracked = [], newsBlocked = false, primary = false,
  flow = {today: 3e6, mainPct: 2, source: 'eastmoney'}, snapshotSource = 'em', extra = {}} = {}) {
  let now = initialTime;
  const calls = {klines: [], klineRequests: [], relay: [], push: [], captures: [], joins: [], errors: [], registeredPlans: []};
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
    getRepairObservationReader: () => ({read: () => null}),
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
    participationLifecycleRuntime: () => ({stateStore: {read: () => ({settings: {}})},
      registerCandidates(plans) { calls.registeredPlans.push(...plans); }}),
    ...extra
  };
  vm.createContext(context);
  vm.runInContext(productionFunction('relayWashOf'), context);
  const actualRelay = context.relayWashOf;
  context.relayWashOf = (...args) => {
    calls.relay.push({length: args[0].length, result: null});
    const result = actualRelay(...args); calls.relay.at(-1).result = result; return result;
  };
  vm.runInContext([productionFunction('capTooSmall'), productionFunction('repairHistoryInput'), productionFunction('washTrendScan'),
    productionFunction('boardHeight'),productionFunction('nextPlanUniverse')].join('\n'), context);
  return {context, state, calls, runtime, bars,
    scan: () => context.washTrendScan({force: true}),
    nextPlan: () => context.nextPlanUniverse(),
    now: () => now,
    advance(ms) { now += ms; }};
}

function installOriginalRuntime(t, x, signals = []) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-server-repair-wiring-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const runtime = serverRequire('./src/server/repair-pattern-runtime').createRepairPatternRuntime({
    root: path.join(directory, 'journal'), clock: x.now, isPrimary: () => true});
  if (signals.length) runtime.capture({signals, scan: {reason: 'frozen-prior-fixture'}, asOf: initialTime - 60000});
  x.runtime.read = options => runtime.read(options);
  // The production code and the journal normally share one realm. Marshal the
  // VM's plain JSON at this isolated boundary so canonical() sees native objects.
  x.runtime.capture = input => {x.calls.captures.push(input); return runtime.capture(JSON.parse(JSON.stringify(input)));};
  return runtime;
}

function attachDependentDraft(x, signal) {
  const draft = {code: signal.code, status: 'research-draft', repairSignalId: signal.signalId,
    validUntil: signal.validUntil, entry: [13.5, 13.8], stop: 12.8, target: 14.2,
    repairSignal: signal, canParticipate: false, canTrade: false};
  x.state.nextplan = {plan: {repairResearch: {drafts: [draft], updates: []}}};
  return draft;
}

test('next-day plan scores only a bound closing receipt or verified dated funds', async () => {
  const close=Date.parse(day+'T15:00:00+08:00');
  const receipt={priceBasis:'unadjusted',quoteSource:'eastmoney',quoteAt:close,receivedAt:close+2000,
    mainInflow:2e7,mainPct:2,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
    fundsUnit:'CNY',fundsSourceTimestamp:close,fundsRetrievedAt:close+2000};
  const original=stock(receipt);
  const untimed=stock({...receipt,code:'600002',fundsSourceTimestamp:null});
  const dated=stock({...receipt,code:'600003',mainInflow:null,quoteAt:close+2700000,receivedAt:close+2701000});
  const x=fixture({stocks:[original,untimed,dated]});
  x.advance(6*60*60000);
  x.state.ztPool=[original,untimed,dated];
  x.state.ztDay=day;
  const bars=[...x.bars,{...x.bars.at(-1),date:day,knownAt:close+1200000}];
  x.state.fundDays=new Map([[dated.code,[{date:day,code:dated.code,source:'eastmoney',fundsMethod:'vendor-order-size-estimate',
    fundsUnit:'CNY',retrievedAt:close+1200000,main:2e7,super:1e7,big:1e7,mid:-1e7,small:-1e7}]]]);
  const NP=serverRequire('./nextplan'), inputs=[];
  Object.assign(x.context,{
    NP:{...NP,buildPlan(universe,options){inputs.push(...universe);return NP.buildPlan(universe,options);}},
    em:{pool:(rows,worker)=>Promise.all(rows.map(worker))}, klineRows:async()=>bars,
    themeStrengthOf:()=>({theme:'电子',sectorZT:0,inflowSum:null}),
    researchQuoteFields:row=>row,nextTradeDay:()=> '2026-12-01',staleMark(){},marketReady:()=>true
  });
  vm.runInContext(productionFunction('computeNextPlan'),x.context);
  await x.context.computeNextPlan(80);
  const byCode=new Map(inputs.map(input=>[input.stock.code,input]));
  const evaluate=code=>NP.evaluate(byCode.get(code),{allowLimitUp:true});
  assert.equal(evaluate(untimed.code).dims.资金,0);
  assert.equal(byCode.get(untimed.code).stock.mainInflow,null);
  assert.equal(evaluate(original.code).dims.资金,8);
  assert.equal(evaluate(dated.code).dims.资金,10);
  assert.equal(byCode.get(dated.code).fundDays.length,1);
});

test('actual retained unadjusted evidence reaches a bounded original planner draft and later withdrawal', async t => {
  const x = fixture({stocks: [stock({price: 13.7, turnover: 6, mainInflow: 2e7})]});
  t.mock.method(Date, 'now', x.now);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-original-repair-bridge-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const observedRows = history(true).map(row => ({...row, volume: row.volume * 10,
    amount: row.volume * 10 * row.close}));
  const raw = Buffer.from(JSON.stringify({rc: 0, data: {code: '600001', market: 1, name: '隔离样本',
    klines: observedRows.map(row => [row.date, row.open, row.close, row.high, row.low,
      row.volume / 100, row.amount, 0, 0, 0, 0].join(','))}}));
  const archived = await serverRequire('./src/core/public-stock-history').fetchPublicStockHistory(
    {symbol: '600001', provider: 'eastmoney', historyDays: 80},
    {now: x.now, requestJson: async () => ({raw})});
  assert.equal(archived.status, 'observed-unverified');
  const rawEvidence = serverRequire('./src/core/stock-observation-research').archiveRawEvidence(directory, archived.rawEvidence);
  const retained = serverRequire('./src/core/stock-observation-store').retainStockObservation(directory,
    {stock: archived.stock, observedAt: archived.retrievedAt,
      context: {sourceEvidence: archived.provenance, units: archived.units, rawEvidence, trigger: 'manual-research'}});
  const reader = serverRequire('./src/server/repair-pattern-observation-reader').createRepairObservationReader({root: directory, clock: x.now});
  x.context.getRepairObservationReader = () => reader;
  installOriginalRuntime(t, x);
  const scanned = await x.scan();
  assert.equal(scanned.repairSignals.length, 1);
  const thesis = scanned.repairSignals[0];
  assert.equal(thesis.state, 'repair_confirmed'); assert.equal(thesis.priceBasis, 'unadjusted');
  assert.equal(thesis.eligibleForPlanReview, true);
  assert.equal(x.calls.captures.at(-1).scan.historyEvidence['600001'].observationHash, retained.observationHash);
  assert.equal(x.context._klineReadMeta.get('600001').snapshot.priceBasis, 'qfq', 'legacy cache was not relabelled');
  // Fill all 80 original slots. The separate research review must still run
  // without increasing the original main-pick universe or lowering minScore.
  x.state.ztPool = Array.from({length: 80}, (_, index) => stock({code: String(601000 + index), mainInflow: 2e7}));
  x.state.sectors = [{name: '电子', pct: 3}];
  x.state.fundDays = new Map([['600001', observedRows.slice(-3).map(row => ({date: row.date,
    code:'600001',source:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:initialTime-2000,
    main: 2e7, super: 1e7, big: 1e7, mid: -1e7, small: -1e7}))]]);
  const NP = serverRequire('./nextplan'), planCalls = [];
  Object.assign(x.context, {
    NP: {...NP, buildPlan(universe, options) { planCalls.push({universe, options}); return NP.buildPlan(universe, options); }},
    em: {pool: (rows, worker) => Promise.all(rows.map(worker))},
    themeStrengthOf: () => ({theme: '电子', sectorZT: 4, inflowSum: 1e8}),
    researchQuoteFields: row => row, nextTradeDay: () => '2026-12-01', staleMark() {}, marketReady: () => true
  });
  vm.runInContext(productionFunction('computeNextPlan'), x.context);
  const planned = await x.context.computeNextPlan(80);
  assert.equal(planCalls[0].universe.length, 80);
  assert.equal(planCalls[0].options.minScore, 55);
  assert.equal(planCalls[1].universe.length, 1);
  assert.equal(planCalls[1].universe[0].rowsPriceBasis, 'unadjusted');
  assert.equal(planned.plan.repairResearch.drafts.length, 1);
  const draft = planned.plan.repairResearch.drafts[0];
  assert.equal(draft.repairSignalId, thesis.signalId); assert.equal(draft.canTrade, false);
  assert.ok(x.calls.registeredPlans.every(p => p.code !== thesis.code), 'research-only draft never registers a formal participation candidate');
  assert.equal(Object.hasOwn(draft, 'participationPlan'), false);
  // A research extension can also be an original limit-up candidate beyond
  // the normal budget. Its original from label cannot restore formal access.
  x.state.ztPool.push(stock({price: 13.7, turnover: 6, mainInflow: 2e7}));
  const offset = planCalls.length;
  const extended = await x.context.computeNextPlan(80);
  const [formalCall, researchCall, relayCall] = planCalls.slice(offset);
  assert.equal(formalCall.universe.length, 80);
  assert.ok(formalCall.universe.every(row => row.stock.code !== thesis.code));
  assert.equal(researchCall.universe.length, 1);
  assert.equal(researchCall.universe[0].stock.code, thesis.code);
  assert.equal(relayCall.options.allowLimitUp, true);
  assert.equal(relayCall.universe.length, 80);
  assert.ok(relayCall.universe.every(row => row.stock.code !== thesis.code && !row.stock.repairResearchOnly),
    'research-only limit-up candidate outside the original budget must never enter formal relay');
  assert.ok(x.calls.registeredPlans.every(p => p.code !== thesis.code));
  assert.equal(extended.plan.repairResearch.drafts.length, 1);
  assert.equal(extended.plan.repairResearch.drafts[0].repairSignalId, thesis.signalId);
  assert.equal(extended.plan.repairResearch.drafts[0].canParticipate, false);
  const originalLevels = JSON.stringify([draft.entry, draft.stop, draft.target]);
  x.context.newsWarnsCode = () => true;
  x.advance(60000);
  const failed = await x.scan();
  assert.equal(failed.repairSignals[0].eligibleForPlanReview, false);
  assert.equal(x.state.nextplan.plan.repairResearch.drafts[0].status, 'invalidated');
  assert.equal(JSON.stringify([draft.entry, draft.stop, draft.target]), originalLevels);
  assert.equal(x.calls.push.length, 0, 'this isolated research chain never sends a message');
});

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
  const signal = priorSignal({confirmed: true});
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

  // The same original scanner must neither reuse an older live publication
  // nor commit its pending results after a new generation is published.
  const firstVersion='a'.repeat(64), secondVersion='b'.repeat(64), thirdVersion='c'.repeat(64);
  const y=fixture();
  y.state.stocksAt=initialTime; y.state.stocksVersion=firstVersion;
  const first=await y.scan();
  assert.equal(first.stockSnapshotVersion,firstVersion);
  const count=y.calls.klines.length;
  assert.equal((await y.context.washTrendScan()).stockSnapshotVersion,firstVersion);
  assert.equal(y.calls.klines.length,count,'same publication retains the original bounded cache');
  y.advance(1000);
  y.state.stocks=[stock({price:13.23})]; y.state.stocksAt=y.now(); y.state.stocksVersion=secondVersion;
  const refreshed=await y.context.washTrendScan();
  assert.equal(refreshed.stockSnapshotVersion,secondVersion);
  assert.equal(refreshed.items[0].price,13.23);
  const captureCount=y.calls.captures.length;
  const originalReader=y.context.klineRows;
  let entered, release;
  const started=new Promise(resolve=>{entered=resolve;});
  const pending=new Promise(resolve=>{release=resolve;});
  y.context.klineRows=async (...args)=>{entered(); await pending; return originalReader(...args);};
  const running=y.scan();
  await started;
  y.advance(1000);
  y.state.stocks=[stock({price:13.24})]; y.state.stocksAt=y.now(); y.state.stocksVersion=thirdVersion;
  try {
    const busy=await y.context.washTrendScan();
    assert.equal(busy.status,'computing');
    assert.equal(busy.items.length,0,'an old live pool is not the current publication');
  } finally {release();}
  const raced=await running;
  assert.equal(raced.status,'computing');
  assert.equal(raced.items.length,0);
  assert.equal(y.calls.captures.length,captureCount,'no mixed-generation research commit');
  assert.equal(y.calls.push.length,0);
  assert.equal(y.context._washTrendCache.all.busy,false);
  y.context.klineRows=originalReader;
  const latest=await y.scan();
  assert.equal(latest.stockSnapshotVersion,thirdVersion);
  assert.equal(latest.items[0].price,13.24);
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
  const expired = {...signal, lifecycle: 'expired', eligibleForPlanReview: false};
  x.advance(signal.validUntil - initialTime);
  x.context._washTrendCache.all.data.frozen = true;
  x.state.nextplan = {plan: {repairResearch: {drafts: [{code: signal.code, status: 'research-draft',
    repairSignalId: signal.signalId, validUntil: signal.validUntil, entry: [10, 10.2], stop: 9.5}]}}};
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

test('round2: 15:02 legacy freezing preserves prices while later final daily bars still update repair research', async t => {
  const prior = priorSignal(), x = fixture({primary: true, tracked: [prior]});
  const runtime = installOriginalRuntime(t, x, [prior]);
  const intraday = await x.scan();
  assert.equal(intraday.items.length, 1);
  const frozenQuotes = JSON.parse(JSON.stringify(intraday.items.map(row => ({code: row.code, price: row.price,
    pct: row.pct, quoteAt: row.quoteAt, quoteSource: row.quoteSource}))));
  x.advance(Date.parse(day + 'T15:02:00+08:00') - x.now());
  x.context.isTradingTime = () => false;
  const frozen = await x.scan();
  assert.equal(frozen.frozen, true);
  assert.equal(runtime.read().signals[0].lifecycle, 'expired', 'Friday close expires after its original 72 hours');

  const completedAt = Date.parse(day + 'T15:12:00+08:00');
  x.advance(completedAt - x.now());
  const finished = {date: day, open: 13.64, high: 13.72, low: 13.58, close: 13.7,
    volume: 1500000, amount: 2e8, pct: (13.7 / 13.22 - 1) * 100,
    complete: true, knownAt: completedAt - 1000};
  x.bars.push(finished); x.bars.shift();
  Object.assign(x.state.stocks[0], {price: finished.close, pct: finished.pct,
    quoteAt: completedAt - 1000, receivedAt: completedAt - 500});
  x.context._klineReadMeta.set('600001', {snapshot: {source: 'em', priceBasis: 'qfq',
    receivedAt: completedAt - 500}});
  const result = await x.scan();
  assert.equal(result.frozen, true, 'the original quotation pool remains frozen');
  assert.deepEqual(JSON.parse(JSON.stringify(result.items.map(row => ({code: row.code, price: row.price,
    pct: row.pct, quoteAt: row.quoteAt, quoteSource: row.quoteSource})))), frozenQuotes,
  'updating research must not rewrite the frozen quotation result');
  const current = result.repairSignals.find(signal => signal.code === '600001');
  assert.equal(current.signalDate, day, '15:10 finality must remain reachable after the earlier 15:02 display freeze');
  assert.notEqual(current.lifecycle, 'expired', 'new completed data is evaluated independently; no promise that its pattern confirms');
  assert.equal(current.dataAt, Date.parse(day + 'T15:00:00+08:00'));
  assert.notEqual(current.signalId, prior.signalId);
  assert.equal(runtime.read().signals.find(signal => signal.code === '600001').signalId, current.signalId);
  assert.equal(x.state.washTrend.repairSignals.find(signal => signal.code === '600001').signalId, current.signalId);
});

test('round2: a failed capture pauses an existing dependent draft without rewriting its original boundaries or archive', async t => {
  const prior = priorSignal({confirmed: true, priceBasis: 'unadjusted'});
  assert.equal(prior.eligibleForPlanReview, true);
  const x = fixture({primary: true, tracked: [prior], newsBlocked: true, stocks: [stock({pct: -8})]});
  const runtime = installOriginalRuntime(t, x, [prior]);
  const original = attachDependentDraft(x, prior);
  x.runtime.capture = input => {x.calls.captures.push(input); throw Error('isolated second-round journal write failure');};
  const result = await x.scan();
  assert.equal(x.calls.captures.length, 1); assert.equal(result.items.length, 0); assert.equal(x.calls.push.length, 0);
  const changed = x.state.nextplan.plan.repairResearch.drafts[0];
  assert.equal(changed.status, 'invalidated', 'an uncommitted negative reassessment cannot leave its dependent draft apparently current');
  assert.deepEqual(changed.entry, original.entry); assert.equal(changed.stop, original.stop); assert.equal(changed.target, original.target);
  assert.equal(changed.repairSignalId, original.repairSignalId); assert.equal(changed.canParticipate, false);
  assert.equal(runtime.read().signals[0].signalId, prior.signalId, 'the failed write never rewrites the original durable signal');
});

test('round2: a missing tracked quote records loss of evidence and withdraws the dependent draft', async t => {
  for (const quotes of [[], [stock({code: '600002', amount: 1e7})]]) {
    const prior = priorSignal({confirmed: true, priceBasis: 'unadjusted'});
    const x = fixture({primary: true, stocks: quotes, tracked: [prior]});
    const runtime = installOriginalRuntime(t, x, [prior]);
    const original = attachDependentDraft(x, prior);
    const result = await x.scan();
    assert.ok(x.calls.captures.some(call => call.signals.some(signal => signal.code === prior.code)),
      'missing from the entire quote snapshot or only the tracked symbol must remain an evaluated outcome');
    const current = runtime.read().signals.find(signal => signal.code === prior.code);
    assert.equal(current.state, 'insufficient_evidence'); assert.equal(current.eligibleForPlanReview, false);
    assert.equal(current.lifecycle, 'invalidated'); assert.notEqual(current.signalId, prior.signalId);
    assert.equal(current.supersedesSignalId, prior.signalId); assert.equal(result.items.length, 0);
    const changed = x.state.nextplan.plan.repairResearch.drafts[0];
    assert.equal(changed.status, 'invalidated'); assert.equal(changed.stop, original.stop);
    assert.equal(changed.repairSignalId, original.repairSignalId); assert.equal(x.calls.push.length, 0);
  }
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

test('round2: three pending positive notices cannot consume the current withdrawal correction budget', async t => {
  const R = serverRequire('./src/strategy/repair-pattern-research');
  const RT = serverRequire('./src/server/repair-pattern-runtime');
  const plans = serverRequire('./src/strategy/repair-pattern-plan');
  const quotes = Array.from({length: 4}, (_, index) => stock({code: String(600001 + index), price: 13.7, pct: 3}));
  const originalAt = initialTime - 60000;
  const readMeta = {snapshot: {source: 'em', priceBasis: 'qfq', receivedAt: originalAt}};
  const signals = quotes.map(quote => R.evaluateRepairPattern(RT.repairInputFromCachedBars({
    stock: quote, rows: history(true), readMeta, now: originalAt})));
  assert.ok(signals.every(signal => signal.state === 'repair_confirmed'));
  // The first stock disappears this scan. The other three have valid old
  // positive events waiting at the producer's independently tested boundary.
  const x = fixture({primary: true, stocks: quotes.slice(1), tracked: signals});
  x.bars.splice(0, x.bars.length, ...history(true));
  for (const quote of x.state.stocks) x.context._klineReadMeta.set(quote.code, readMeta);
  const runtime = installOriginalRuntime(t, x, signals);
  const priorEvents = runtime.read().state.events;
  const alreadyAccepted = priorEvents.find(event => event.code === signals[0].code).eventId;
  assert.equal(priorEvents.filter(event => event.eventId !== alreadyAccepted && event.kind === 'confirmed').length, 3);
  const reserved = new Set([alreadyAccepted]), acceptedBoundary = [];
  x.context.getRepairNoticeJournal = () => ({
    reserve(event) {
      if (reserved.has(event.eventId)) return {reserved: false};
      reserved.add(event.eventId); return {reserved: true, eventId: event.eventId};
    },
    recordReceipt() {}
  });
  const originalRequire = x.context.require;
  x.context.require = id => id === './src/server/assistant-repair-pattern-producer' ? {
    // This case tests scheduling after the shared producer accepted a notice.
    // The actual producer's authorization, stale-evidence and subscription
    // gates have their own tests; no external sender is used here.
    createRepairPatternNotice({event}) {
      const message = plans.repairChangeMessage(event);
      if (!message) return null;
      return {text: message.text, beforeSend: () => {acceptedBoundary.push(event.eventId); return {ok: true};},
        options: {repairPatternEvent: {eventId: event.eventId, kind: event.kind, code: event.code}}};
    }
  } : originalRequire(id);
  const result = await x.scan();
  const withdrawal = result.repairChanges.find(event => event.code === signals[0].code && event.kind === 'withdrawn');
  assert.ok(withdrawal, 'the real capture must produce the missing-stock withdrawal in this scan');
  const sent = x.calls.push.map(([, , options]) => options.repairPatternEvent);
  assert.equal(sent.length, 3, 'the original three-attempt ceiling remains in force');
  assert.equal(sent[0].eventId, withdrawal.eventId, 'current correction must precede every queued old positive');
  assert.equal(sent.filter(event => event.kind === 'confirmed').length, 2);
  assert.ok(acceptedBoundary.includes(withdrawal.eventId));
  assert.equal(runtime.read().signals.find(signal => signal.code === signals[0].code).lifecycle, 'invalidated');
});

test('round2: an exception reading tracked history records insufficient evidence and withdraws the dependent draft', async t => {
  const prior = priorSignal({confirmed: true, priceBasis: 'unadjusted'});
  const x = fixture({primary: true, tracked: [prior]});
  const runtime = installOriginalRuntime(t, x, [prior]);
  const original = attachDependentDraft(x, prior);
  x.context.klineRows = async () => {throw Error('isolated per-stock history read failure');};
  const result = await x.scan();
  assert.ok(x.calls.captures.some(call => call.signals.some(signal => signal.code === prior.code)),
    'a thrown stock-history read must remain an explicit assessed outcome, not a missing loop iteration');
  const current = runtime.read().signals.find(signal => signal.code === prior.code);
  assert.equal(current.state, 'insufficient_evidence');
  assert.equal(current.lifecycle, 'invalidated'); assert.equal(current.eligibleForPlanReview, false);
  assert.equal(current.source, prior.source); assert.equal(current.priceBasis, prior.priceBasis);
  assert.equal(current.supersedesSignalId, prior.signalId);
  assert.notEqual(current.signalId, prior.signalId);
  assert.ok(current.missingEvidence.length > 0);
  assert.ok(result.repairChanges.some(event => event.code === prior.code && event.kind === 'withdrawn'));
  const draft = x.state.nextplan.plan.repairResearch.drafts[0];
  assert.equal(draft.status, 'invalidated'); assert.equal(draft.repairSignalId, prior.signalId);
  assert.deepEqual(draft.entry, original.entry); assert.equal(draft.stop, original.stop); assert.equal(draft.target, original.target);
  assert.equal(x.calls.push.length, 0, 'the unstubbed shared producer still applies its original subscription gate');
});

test('confirmation regression uses the original correction priority and only bypasses the positive-news gate', async t => {
  const R = serverRequire('./src/strategy/repair-pattern-research');
  const RT = serverRequire('./src/server/repair-pattern-runtime');
  const plans = serverRequire('./src/strategy/repair-pattern-plan');
  const quotes = Array.from({length: 4}, (_, i) => stock({code: String(600001 + i), price: 13.7, pct: 3}));
  const originalAt = initialTime - 60000, readMeta = {snapshot: {source: 'em', priceBasis: 'qfq', receivedAt: originalAt}};
  const signals = quotes.map(quote => R.evaluateRepairPattern(RT.repairInputFromCachedBars({
    stock: quote, rows: history(true), readMeta, now: originalAt})));
  assert.ok(signals.every(signal => signal.state === 'repair_confirmed'));
  const x = fixture({primary: true, stocks: quotes, tracked: signals});
  x.context.privReady = () => true;
  const runtime = installOriginalRuntime(t, x, signals);
  const at = initialTime - 1000;
  const candidate = R.evaluateRepairPattern(RT.repairInputFromCachedBars({stock: quotes[0],
    rows: history(false), readMeta, now: at}));
  assert.equal(candidate.state, 'repair_candidate');
  const changed = runtime.capture({signals: [candidate], scan: {reason: 'regression'}, asOf: at});
  const event = changed.changes[0];
  assert.equal(event.kind, 'candidate');
  assert.equal(plans.isRepairCorrection(event), true);
  x.context.newsWarnsCode = code => code === quotes[0].code;
  x.context.isTradingTime = () => false;
  const cache = {asOf: initialTime, count: 0, total: 0, items: [], day: day.replaceAll('-', ''), frozen: true, board: 'all'};
  x.context._washTrendCache.all = {data: cache, ts: initialTime, busy: false};
  const checked = [], originalRequire = x.context.require;
  x.context.getRepairNoticeJournal = () => ({reserve: () => ({reserved: true}), recordReceipt() {}});
  x.context.require = id => id === './src/server/assistant-repair-pattern-producer' ? {
    createRepairPatternNotice({event: pending, readSignal, isAuthorized}) {
      const text = plans.repairChangeMessage(pending);
      if (!text) return null;
      return {text: text.text, beforeSend: () => {
        const allowed = isAuthorized(), current = readSignal(pending.code, x.now());
        checked.push({eventId: pending.eventId, allowed, current: !!current});
        return {ok: allowed && !!current};
      }, options: {repairPatternEvent: {eventId: pending.eventId}}};
    }
  } : originalRequire(id);
  await x.context.washTrendScan({interactive:true,force:true});
  assert.equal(x.calls.push.length,0,"a page cannot flush even priority corrections");
  await x.scan();
  const sent = x.calls.push.map(([, , options]) => options.repairPatternEvent?.eventId).filter(Boolean);
  assert.equal(sent.length, 3);
  assert.equal(sent[0], event.eventId);
  assert.ok(checked.some(row => row.eventId === event.eventId && row.allowed && row.current));
  assert.equal(sent.includes(runtime.read().changes.find(row => row.code === quotes[0].code && row.kind === 'confirmed').eventId), false);
});

test('real klineRows rejects cross-stock metadata and rows on every cache or source path', async () => {
  const good = {...snapshot(), code: '600001', symbol: '600001'};
  const badInputs = [
    {...snapshot(), code: '600002'},
    {...snapshot(), symbol: '600002'},
    {...snapshot(), code: '600001', symbol: '600002'},
    snapshot(history().map((row, index) => index === 20 ? {...row, symbol: '600002'} : row))
  ];
  for (const bad of badInputs) {
    for (const layer of ['memory', 'disk', 'response']) {
      const x = historyReader({[layer]: bad, response: layer === 'response' ? bad : null});
      assert.equal((await x.read('600001', 80)).length, 0, layer);
      assert.equal(x.calls.writes.length, 0, 'a contradictory snapshot is never persisted');
      assert.equal(x.calls.fetch.length, 1);
    }
    const recovered = historyReader({memory: bad, disk: bad, response: good});
    assert.equal((await recovered.read('600001', 80)).length, 80);
    assert.equal(recovered.calls.writes.length, 1);
    assert.equal(recovered.context._klineReadMeta.get('600001').snapshot.code, '600001');
    assert.equal(recovered.context._klineReadMeta.get('600001').snapshot.symbol, '600001');
  }
  const memory = historyReader({memory: good, response: null});
  assert.equal((await memory.read('600001', 80)).length, 80);
  assert.equal(memory.calls.fetch.length, 0);
  assert.equal(memory.context._klineReadMeta.get('600001').snapshot.code, '600001');
  const disk = historyReader({disk: good, response: null});
  assert.equal((await disk.read('600001', 80)).length, 80);
  assert.equal(disk.calls.fetch.length, 0);
  assert.equal(disk.context._klineReadMeta.get('600001').snapshot.symbol, '600001');
});

test('real candidate and plan projections preserve explicit quote identity and basis for both universes', async () => {
  const R = serverRequire('./src/strategy/repair-pattern-research');
  const RT = serverRequire('./src/server/repair-pattern-runtime');
  const NP = serverRequire('./nextplan');
  for (const originalCandidate of [true, false]) {
    for (const [patch, allowed] of [
      [{symbol: '600001', priceBasis: 'unadjusted'}, true],
      [{symbol: '600001', priceBasis: 'qfq'}, false],
      [{symbol: '600002', priceBasis: 'unadjusted'}, false]
    ]) {
      const clean = stock({price: 13.7, pct: 3, turnover: 6, mainInflow: 2e7});
      const quote = {...clean, ...patch};
      const rows = history(true);
      const readMeta = {snapshot: {source: 'em', priceBasis: 'unadjusted', receivedAt: initialTime - 500}};
      const signal = R.evaluateRepairPattern(RT.repairInputFromCachedBars({
        stock: clean, rows, readMeta, now: initialTime}));
      assert.equal(signal.state, 'repair_confirmed');
      assert.equal(signal.eligibleForPlanReview, true);
      const x = fixture({stocks: [quote], tracked: [signal]});
      x.bars.splice(0, x.bars.length, ...rows);
      if (originalCandidate) x.state.trendPool = [quote];
      x.state.sectors = [{name: '电子', pct: 3}];
      x.state.fundDays = new Map([['600001', rows.slice(-3).map(row => ({date: row.date,
        main: 2e7, super: 1e7, big: 1e7, mid: -1e7, small: -1e7}))]]);
      x.context.getRepairObservationReader = () => ({read: () => ({
        rows, readMeta, observationHash: 'fixture-observation-hash'})});
      const planCalls = [];
      const originalPlans = serverRequire('./src/strategy/repair-pattern-plan');
      let repairUniverse;
      x.context.RepairPlans.buildRepairResearchPlans = options => {
        repairUniverse = options.universe;
        return originalPlans.buildRepairResearchPlans(options);
      };
      Object.assign(x.context, {
        NP: {...NP, buildPlan(universe, options) {
          planCalls.push({universe, options}); return NP.buildPlan(universe, options);
        }},
        em: {pool: (items, worker) => Promise.all(items.map(worker))},
        themeStrengthOf: () => ({theme: '电子', sectorZT: 4, inflowSum: 1e8}),
        researchQuoteFields: row => row, nextTradeDay: () => '2026-12-01',
        staleMark() {}, marketReady: () => true
      });
      const candidates = x.nextPlan();
      assert.equal(candidates.length, 1);
      assert.equal(candidates[0].symbol, patch.symbol);
      assert.equal(candidates[0].priceBasis, patch.priceBasis);
      vm.runInContext(productionFunction('computeNextPlan'), x.context);
      const planned = await x.context.computeNextPlan(80);
      assert.equal(repairUniverse.length, 1);
      assert.equal(repairUniverse[0].stock.symbol, patch.symbol);
      assert.equal(repairUniverse[0].stock.priceBasis, patch.priceBasis);
      assert.equal(planCalls[1].universe.length, allowed ? 1 : 0);
      if (!allowed) {
        assert.equal(planned.plan.repairResearch.drafts.length, 0);
        assert.ok(planned.plan.repairResearch.blocked.some(row => row.code === '600001'));
      }
      assert.equal(x.calls.push.length, 0);
    }
  }
});

test('wash screens count missing sector and quote once, never as cold or zero-hit',async()=>{
 const x=fixture({stocks:[stock(),stock({code:'600002',turnover:null})],
  extra:{sectorHeat:()=>({unknown:true,hot:false,rank:null})}});
 const d=await x.scan();
 assert.equal(d.washCoverage.unjudged,2);
 assert.equal(d.washCoverage.reasons.sector,1);
 assert.equal(d.washCoverage.reasons.quote,1);
 assert.equal(d.nCold,0);assert.equal(d.count,null);
 assert.equal(d.completeForScope,false);assert.equal(x.calls.klines.length,0);
});
test('wash screens distinguish absent, observation-only and reported negative main funds',async()=>{
 for(const data of [null,{today:0},{today:0,mainPct:0},{today:3e6,mainPct:2}]){
  const observation=data?.today>0;
  const x=fixture({extra:{klineFlowOf:async()=>({data,observation})}});
  const d=await x.scan();
  const known=data?.mainPct===0;
  assert.equal(d.washCoverage.reasons.funds,known?0:1);
  assert.equal(d.scanned,known?1:0);
  assert.equal(d.count,known?0:null);assert.equal(d.items.length,0);
 }
});
test('expired base quote never enters wash ranking or depresses the market average',async()=>{
 const x=fixture({stocks:[stock({quoteAt:initialTime-600001,pct:-4})]});
 const d=await x.scan();
 assert.equal(d.washCoverage.reasons.quote,1);
 assert.equal(d.count,null);assert.equal(x.calls.klines.length,0);
});

test('wash rechecks missing sector evidence without a new quote and rejects detached limit groups',async()=>{
  const row={code:'600003',sector:'电子'};
  const x=fixture({stocks:[stock(),stock({code:'600002'})],extra:{
    sectorRankMap:()=>new Map(),sectorOfStock:s=>s.code==='600002'?'未知':'电子'
  }});
  vm.runInContext(productionFunction('sectorHeat'),x.context);
  Object.assign(x.state,{ztDay:'20200101',ztPool:[row],ztBySector:{电子:[row]}});
  const first=await x.scan();
  assert.equal(first.washCoverage.reasons.sector,2);
  assert.deepEqual({...first.washCoverage.sectorGaps},{membership:1,heat:1,market:0});
  x.state.ztDay=x.context.todayStr();
  x.state.ztPool=[{...row}];
  assert.equal(await x.context.washTrendScan(),first);
  x.state.ztBySector={电子:x.state.ztPool};
  const ready=await x.context.washTrendScan();
  assert.equal(ready.washCoverage.reasons.sector,1);
  assert.equal(ready.items.length,1);
  x.state.ztPool=[];
  assert.equal((await x.context.washTrendScan()).items.length,0);
});

test('wash drops delayed analysis if sector membership changes before commit',async()=>{
  let name='电子';
  const x=fixture({extra:{sectorOfStock:()=>name}});
  x.context.klineRows=async()=>{name='证券';return x.bars;};
  assert.equal((await x.scan()).status,'computing');
  assert.equal(x.calls.captures.length,0);
  assert.equal(x.calls.registeredPlans.length,0);
  assert.equal((await x.scan()).items.length,0);
});

test('wash cannot pick a theme using yesterday’s limit group or reuse an expired rank',async()=>{
  let ranks=new Map([['电子',5],['化工',80]]);
  const x=fixture({extra:{sectorRankMap:()=>ranks}});
  for(const name of ['sectorOfStock','pickTopSector','sectorHeat'])
    vm.runInContext(productionFunction(name),x.context);
  const member={code:x.state.stocks[0].code},other={code:'600003',sector:'化工'};
  Object.assign(x.state,{ztDay:'20200101',ztPool:[other],ztBySector:{化工:[other]},
    sectorsDay:'20200101',sectors:[{leaderCode:member.code,name:'证券'}],
    secStocks:new Map(['化工','电子'].map(name=>[name,{list:[member]}]))});
  assert.equal((await x.scan()).items[0].sector,'电子');
  ranks=new Map();
  const expired=await x.context.washTrendScan();
  assert.equal(expired.count,null);
  assert.equal(expired.washCoverage.sectorGaps.heat,1);
  assert.equal(expired.nCold,0);
});

test('wash and accumulation enforce the raw capitalization floor before rounding and after tracking',async()=>{
 for(const pct of [-1,1.75]){
  const x=fixture({stocks:[stock({pct,floatCap:3999000000}),stock({pct,code:'600002',floatCap:4000000000}),
   stock({pct,code:'600003',floatCap:null})]});
  const result=await x.scan();
  assert.deepEqual(x.calls.klines,['600002']);
  assert.equal(result.washCoverage.belowCap,1);
  assert.equal(result.washCoverage.reasons.quote,1);
  assert.equal(result.washCoverage.unjudged,1);
  assert.ok(result.note.includes('流通市值低于40亿 1 只'));
 }
 const x=fixture({stocks:[stock({floatCap:3999000000})],tracked:[priorSignal()]});
 const result=await x.scan();
 assert.equal(x.calls.klines.length,1);
 assert.equal(result.items.length,0);
 assert.equal(x.calls.captures.at(-1).signals.length,1);
});
