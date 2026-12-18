'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const server = fs.readFileSync(require.resolve('../server.js'), 'utf8');
const analysis = fs.readFileSync(require.resolve('../analysis.js'), 'utf8');
const ui = fs.readFileSync(require.resolve('../public/assets/app.js'), 'utf8');
function extract(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}
const helpers = extract(server, 'function fundsNumber(', "const { analyzeShortline }");
function context(extra = {}) {
  const ctx = vm.createContext({require:name=>name.startsWith('./')?require('../'+name.slice(2)):require(name),...extra});
  vm.runInContext(helpers, ctx);
  return ctx;
}

test('funds updates clear stale fields and preserve observed zero with separate provenance', () => {
  const ctx = context();
  const stock = {mainInflow: 50, mainPct: 2, superNet: 30, bigNet: 20, midNet: -20, smallNet: -30};
  ctx.applyObservedFunds(stock, {today: 0, pct: 0, superNet: null, bigNet: 0,
    upstream: 'eastmoney', fundsMethod: 'vendor-order-size-estimate', retrievedAt: 123});
  assert.equal(stock.mainInflow, 0);
  assert.equal(stock.mainPct, 0);
  assert.equal(stock.superNet, null);
  assert.equal(stock.bigNet, 0);
  assert.equal(stock.midNet, null);
  assert.equal(stock.smallNet, null);
  assert.equal(stock.fundsSource, 'eastmoney');
  assert.equal(stock.fundsRetrievedAt, 123);
  assert.equal(stock.fundsSourceTimestamp, null);
});

test('historical funds windows require every observation and retain zero and negative totals', () => {
  const ctx = context();
  assert.equal(ctx.fundsWindowSum([{main: 5}, {main: null}, {main: -1}], 3), null);
  assert.equal(ctx.fundsWindowSum([{main: 5}], 3), null);
  assert.equal(ctx.fundsWindowSum([{main: 5}, {main: 0}, {main: -5}], 3), 0);
  assert.equal(ctx.fundsWindowSum([{main: -5}, {main: 0}, {main: 1}], 3), -4);
  assert.equal(ctx.fundsWindowSum([{main: 1, big: 1, super: null}], 1, ['main', 'big', 'super']), null);
});

test('sector aggregation counts known zero but never mixes THS or unmarked funds into EM sum', () => {
  const stocks = [
    {code: '000001', name: 'A', pct: 1, mainInflow: 0, fundsSource: 'eastmoney', fundsMethod: 'vendor-order-size-estimate'},
    {code: '000002', name: 'B', pct: -1, mainInflow: 20, fundsSource: 'eastmoney', fundsMethod: 'vendor-order-size-estimate'},
    {code: '000003', name: 'C', pct: 0, mainInflow: null, thsNetAmt: 900},
    {code: '000004', name: 'D', pct: null, mainInflow: 700},
    {code: '000001', name: 'A', pct: 1, mainInflow: 500}
  ];
  const ctx = context({S: {stocks}, sectorOfStock: () => '行业'});
  vm.runInContext(extract(server, 'function aggregateSectorFlowFromStocks()', '// ---------------- 5. 定时任务'), ctx);
  const [row] = ctx.aggregateSectorFlowFromStocks();
  assert.equal(row.observedMainInflowSum, 20);
  assert.equal(row.knownFundsCount, 2);
  assert.equal(row.observedStockCount, 4);
  assert.equal(row.fundsCoverage, 0.5);
  assert.equal(row.mainInflow, null);
  assert.equal(row.totalCount, null);
  assert.equal(row.upCount, 1);
  assert.equal(row.downCount, 1);
  assert.equal(row.independentSource, false);
  stocks.splice(0, stocks.length, {code: '000003', name: 'C', thsNetAmt: 900});
  const [unknown] = ctx.aggregateSectorFlowFromStocks();
  assert.equal(unknown.observedMainInflowSum, null);
  assert.equal(unknown.knownFundsCount, 0);
  assert.equal(unknown.upCount, null);
});

test('K-line funds consumer keeps partial EM evidence unknown and handles THS zero without substitution', async () => {
  const {aShareCalendarDate}=require('../src/core/a-share-calendar');
  const now = Date.now();
  let readCount = 0;
  const ctx = context({Date, Map, aShareCalendarDate, KL_FLOW_TTL: 60000, _klFlowCache: new Map(),
    em: {fetchBatchFlowEM: async () => [{pct: null, today: 0, bigNet: 0,
      fundsMethod: 'vendor-order-size-estimate', retrievedAt: 123}],
      fetchThsActive: async () => assert.fail('Fallback must not make a supplier request'),
      readThsActiveObservation: code => {
        readCount++;
        return {code, netAmt: 0, activePct: 0, retrievedAt: now, providerTradeDate:aShareCalendarDate(now),providerUpdatedAt:now};
      }}});
  vm.runInContext(extract(server, 'async function klineFlowOf(code)', '// 洗盘 vs 出货'), ctx);
  const first = (await ctx.klineFlowOf('000001')).data;
  assert.equal(first.today, 0);
  assert.equal(first.mainPct, null);
  assert.equal(first.superNet, null);
  assert.equal(first.bigNet, 0);
  assert.equal(first.sourceTimestamp, null);
  assert.equal(readCount, 0);
  ctx.em.fetchBatchFlowEM = async () => { throw Object.assign(new Error(), {code:'FUNDS_SOURCE_UNAVAILABLE'}); };
  const alternate = await ctx.klineFlowOf('000002');
  assert.equal(alternate.data, null);
  const fallback = alternate.observation;
  assert.equal(fallback.source, 'ths');
  assert.equal(fallback.activeNetAmt, 0);
  assert.equal(fallback.activePct, 0);
  assert.equal(fallback.sourceTimestamp, null);
  assert.equal(fallback.providerUpdatedAt, now);
  assert.equal(fallback.retrievedAt, now);
  assert.equal(fallback.canTrade, false);
  assert.equal(fallback.canNotify, false);
  for (const field of ['today','mainPct','superNet','bigNet','midNet','smallNet']) assert.equal(field in fallback, false);
  assert.equal(readCount, 1);
  ctx.em.fetchBatchFlowEM = async () => { throw Object.assign(new Error(), {code:'MARKET_RESTRICTED'}); };
  assert.equal((await ctx.klineFlowOf('000003')).observation,undefined);
  assert.equal(readCount, 1);
  ctx.em.readThsActiveObservation=()=>null;
  assert.equal((await ctx.klineFlowOf('000002')).observation,undefined,'An invalidated receipt cannot be retained by the panel cache');
});

test('trend funds check distinguishes unknown history from three positive days', () => {
  const ctx = vm.createContext({ma: (values, count) => values.slice(-count).reduce((sum, value) => sum + value, 0) / count});
  vm.runInContext(extract(analysis, 'function trendCheck(', '// ---------- 趋势类榜单'), ctx);
  const rows = Array.from({length: 30}, () => ({close: 10, high: 11, volume: 100, pct: 0}));
  assert.equal(ctx.trendCheck({rows, price: 10, fundDays: [{main: 1}, {main: null}, {main: 1}]}).fund3d, null);
  assert.equal(ctx.trendCheck({rows, price: 10, fundDays: [{main: 1}, {main: 0}, {main: 1}]}).fund3d, false);
  assert.equal(ctx.trendCheck({rows, price: 10, fundDays: [{main: 1}, {main: 2}, {main: 1}]}).fund3d, true);
});

test('K-line funds UI renders unknown explicitly while displaying genuine zero', () => {
  const box = {innerHTML: ''};
  const ctx = vm.createContext({document: {getElementById: () => box},
    KL: {marks: {flow: {source: 'em', mainPct: null, superNet: null, bigNet: 0, midNet: -10, smallNet: 10}}},
    klMoney: value => String(value), esc: value => String(value)});
  vm.runInContext(extract(ui, 'function klRenderFlow()', 'function klRenderPaper()'), ctx);
  ctx.klRenderFlow();
  assert.match(box.innerHTML, /未知/);
  assert.doesNotMatch(box.innerHTML, /null|NaN/);
  assert.match(box.innerHTML, /大单 <b[^>]*>0<\/b>/);
});

test('known EM zero or outflow cannot fall through to positive THS or price-volume proxies', () => {
  const {trendPoolCheck} = require('../analysis');
  const rows = Array.from({length: 65}, (_, index) => ({
    date: `day-${index}`, open: 10, high: 11, low: 9.5, close: 10,
    pct: 0, volume: 10000, amount: 100000, turnover: 1
  }));
  const evaluate = extra => trendPoolCheck({rows, price: 10, fundDays: [],
    floatCap: 2e9, code: '000001', name: '样本', ...extra});
  for (const mainInflow of [0, -1, -1000000]) {
    for (const thsNetAmt of [null, 1000000]) {
      const result = evaluate({mainInflow, thsNetAmt});
      assert.equal(result.fundIn, false);
      assert.equal(result.source, 'em');
      assert.equal(result.proxy, false);
    }
  }
  assert.equal(evaluate({mainInflow: 100, thsNetAmt: -100}).fundIn, true);
  const fallback = evaluate({mainInflow: null, thsNetAmt: 100});
  assert.equal(fallback.fundIn, true);
  assert.equal(fallback.source, 'ths');
  const thsZero = evaluate({mainInflow: null, thsNetAmt: 0});
  assert.equal(thsZero.fundIn, false);
  assert.equal(thsZero.source, 'ths');
  const proxy = evaluate({mainInflow: null, thsNetAmt: null});
  assert.equal(proxy.fundIn, true);
  assert.equal(proxy.source, 'price');
  assert.equal(proxy.proxy, true);
  const history = evaluate({fundDays: [{main: -5}, {main: 0}, {main: 0}], mainInflow: 100, thsNetAmt: 100});
  assert.equal(history.fundIn, false);
  assert.equal(history.source, 'em');
});

test('accumulation path displays actual big-plus-super net without counting main again', () => {
  const paths = [];
  const day='2026-12-11',asOf=Date.parse(day+'T16:00:00+08:00');
  const days = ['09','10','11'].map(d => ({date:'2026-12-'+d,main:1e6,big:4e5,super:6e5,
    source:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:asOf}));
  const ctx = context({S: {fundDays: new Map([['000001', days]]),flow5d:new Map()},
    fundReview:require('../src/core/candidate-fund-evidence').createCandidateFundReview({day,asOf}),fundWindows:new Map(),
    s: {code: '000001'}, k: {rows: [{pct: 1}, {pct: 1}, {pct: 1}]},
    pushPath: (name, detail) => paths.push({name, detail})});
  const block = extract(server, '    const {window:fd,evidence:poolFunds}=fundReview.review(', '    // 大单流入：当日主力净占比');
  const declaration = extract(server, '    const conditionPathInputs=[];', '    // CONDITION_EVIDENCE_END');
  vm.runInContext(`{${declaration}${block}}`, ctx);
  assert.equal(paths.length, 1);
  assert.match(paths[0].detail, /净额300万/);
  assert.doesNotMatch(paths[0].detail, /480万/);
  days[1].super = null;
  paths.length = 0;
  vm.runInContext(`{${declaration}${block}}`, ctx);
  assert.equal(paths.length, 0);
});

test('sector surge requires two observed amounts and treats real zero as comparable', () => {
  const ctx = context();
  vm.runInContext(extract(server, 'function pickNotableSectors(', 'async function sectorSurgeScan()'), ctx);
  const pick = (current, previous) => ctx.pickNotableSectors([{name: '行业', pct: 1, mainInflow: current}], new Map([['行业', previous]]), true, 2.5);
  for (const missing of [null, undefined, NaN, '-', '']) {
    assert.equal(pick(5e7, missing).length, 0);
    assert.equal(pick(missing, -5e7).length, 0);
  }
  assert.equal(pick(5e7, 0)[0].kind, 'surge');
  assert.equal(pick(5e7, 0)[0].delta, 5e7);
  const strong = ctx.pickNotableSectors([{name: '行业', pct: 3, mainInflow: 5e7}], null, false, 2.5)[0];
  assert.equal(strong.kind, 'strong');
  assert.equal(strong.delta, null);
});

test('sample histories never bridge missing funds, including a missing interior observation', () => {
  const ctx = context();
  vm.runInContext(extract(server, 'function countStreak(h)', 'function sectorZTCountFor('), ctx);
  const start = Date.parse('2026-11-13T10:00:00+08:00');
  const observation = (i, mainInflow) => ctx.fundsHistoryObservation({mainInflow,
    fundsSource: 'eastmoney', fundsMethod: 'vendor-order-size-estimate',fundsUnit:'CNY',
    fundsRetrievedAt: start + i * 5000}, start + i * 5000);
  const rows = Array.from({length: 12}, (_, i) => observation(i, i * 1e7));
  assert.equal(ctx.fundsWindowDelta(rows, 12), 11e7);
  assert.equal(ctx.countStreak(rows), 1);
  for (const index of [0, 5, 11]) {
    const gap = rows.map(row => ({...row}));
    gap[index].mainInflow = null;
    assert.equal(ctx.fundsWindowDelta(gap, 12), null);
  }
  const afterGap = rows.map(row => ({...row}));
  afterGap[8].mainInflow = null;
  assert.equal(ctx.countStreak(afterGap), 0);
  for (let i = 0; i < 12; i++) afterGap.push(observation(i + 12, i));
  assert.equal(ctx.fundsWindowDelta(afterGap, 12), 11);
});

test('funds observations store unknown and replace prior sector baseline with unknown', () => {
  const h = [], ctx = context();
  h.push(ctx.fundsHistoryObservation({mainInflow: null, pct: 1}, 123));
  assert.equal(h[0].mainInflow, null);
  h.push(ctx.fundsHistoryObservation({mainInflow: 0, pct: 1}, 123));
  assert.equal(h[1].mainInflow, 0);
  ctx.S = {sectors: [{name: '行业', mainInflow: null}]};
  vm.runInContext(extract(server, '  const cur = new Map(S.sectors.map(', '  // ⛔ 基线必须') + '\nthis.baseline = cur;', ctx);
  assert.equal(ctx.baseline.get('行业'), null);
});

test('big-money cache and in-flight funds enrichment cannot cross a committed market publication', async () => {
  const mk = (price) => ({code:'000001',name:'样本',price,pct:3,floatCap:5e9,quoteAt:Date.parse('2026-12-10T02:00:00Z'),receivedAt:Date.parse('2026-12-10T02:00:00Z'),quoteSource:'tencent',canNotify:true});
  const initial = [mk(10)];
  const S = {stocks:initial,stocksAt:100,stocksVersion:'a',bigMoney:{time:null,items:[]}};
  const marks=[], tasks=[];
  const ctx=context({S,Date:class extends Date{static now(){return initial[0].quoteAt;}},console:{error(){},log(){}},staleMark:(pool,kind)=>marks.push(kind),
    taskSet:(pool,value)=>tasks.push(value),outN:()=>1,outWhy:()=>'',A:{isJunkName:()=>false},
    capTooSmall:()=>false,_govCfg:()=>6,marketReady:()=>true});
  vm.runInContext(extract(server,'let _bmBusy = false','// 取K线（内存'),ctx);
  const original=ctx.scanBigMoneyInner;
  let runs=0;
  ctx.scanBigMoneyInner=async()=>{runs++;S.bigMoney={time:'10:00',items:[{price:S.stocks[0].price}]};return S.bigMoney.items;};
  assert.equal((await ctx.scanBigMoney(true))[0].price,10);
  assert.equal((await ctx.scanBigMoney())[0].price,10);
  assert.equal(runs,1);
  S.stocks=[mk(11)];S.stocksAt=101;S.stocksVersion='b';
  ctx.bigMoneyPublicationChanged();
  assert.equal(marks.at(-1),'held');
  assert.equal((await ctx.scanBigMoney())[0].price,11);
  assert.equal(runs,2);
  // The same array and version with a changed receipt clock is also a new identity.
  S.stocksAt=102;
  assert.equal((await ctx.scanBigMoney())[0].price,11);
  assert.equal(runs,3);
  const retained=S.bigMoney;
  ctx.scanBigMoneyInner=original;
  let release, fallbackCalls=0, applied=0;
  ctx.em={fetchBatchFlowEM:()=>new Promise(resolve=>{release=resolve;}),
    fetchThsActiveBatch:async()=>{fallbackCalls++;return new Map();}};
  ctx.applyObservedFunds=()=>{applied++;};
  const pending=ctx.scanBigMoney(true);
  assert.equal(typeof release,'function');
  S.stocks=[mk(12)];S.stocksAt=103;S.stocksVersion='c';
  assert.equal((await ctx.scanBigMoney()).length,0);
  release([{code:'000001',pct:8,today:1000}]);
  assert.equal((await pending).length,0);
  assert.equal(applied,0);
  assert.equal(fallbackCalls,0);
  assert.equal(S.bigMoney,retained);
  assert.equal(marks.at(-1),'held');
  assert.equal(tasks.at(-1).ok,false);
  assert.match(tasks.at(-1).error,/BIGMONEY_MARKET_PUBLICATION_CHANGED/);
  // No stale rows are returned when the upstream universe is absent.
  S.stocks=[];S.stocksAt=104;S.stocksVersion='d';ctx.marketReady=()=>false;
  assert.equal((await ctx.scanBigMoney(true)).length,0);
  assert.equal(S.bigMoney,retained);
  assert.equal((await ctx.scanBigMoney()).length,0);
});

test('funds inspection preserves raw zero and never renews stale observations from cache',async()=>{
 const {aShareCalendarDate}=require('../src/core/a-share-calendar');
 let now=Date.parse('2026-12-17T10:00:00+08:00');
 const original=now;let calls=0;
 const ctx=context({Date:class extends Date{static now(){return now}},Map,aShareCalendarDate,KL_FLOW_TTL:30000,_klFlowCache:new Map(),
  em:{fetchBatchFlowEM:async ([code])=>{calls++;return [{code,today:0,pct:0,sourceTimestamp:code==='000001'?original:null,retrievedAt:now}]}}});
 vm.runInContext(extract(server,'async function klineFlowOf(code)','// 洗盘 vs 出货'),ctx);
 const undated=await ctx.klineFlowOf('000002');
 assert.equal(undated.observation.today,0);assert.equal(undated.observation.canNotify,false);
 assert.equal((await ctx.klineFlowOf('000001')).observation,undefined);
 now+=15000;
 assert.equal((await ctx.klineFlowOf('000001')).observation,undefined);
 now++;
 const old=await ctx.klineFlowOf('000001');
 assert.equal(old.observation.sourceTimestamp,original);assert.equal(old.observation.canTrade,false);assert.equal(calls,2);
});
