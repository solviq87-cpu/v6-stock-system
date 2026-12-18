'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
function section(start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}
const at=Date.parse('2026-12-10T10:00:00+08:00');
function scanner(stocks,live=true) {
  const modelInputs = [], neutralInputs = [];
  const ctx = vm.createContext({
    require:require("node:module").createRequire(require.resolve("../server.js")),marketDisplaySession:()=>({trading:live,day:'20261210'}),
    Date:class extends Date{static now(){return at;}},exchangeRoster:{forDay:()=>null},
    S: {stocks,stocksAt:at,stocksVersion:'b'.repeat(64),candidatePool: []},
    A: {isJunkName: () => false, limitUpProbability: input => { modelInputs.push(input); return 0.5; }},
    sectorOfStock: () => '', sectorHeat: () => null, numGapRaw: () => 5,
    scoreSmoothOf: (_code, score) => ({score, rawScore: score, trend: 'flat', trendText: ''}),
    calibratedProb: probability => probability,
    numNeutral: (field, raw) => {
      neutralInputs.push({field, raw});
      return raw == null ? ({score: 50, profitRatio: 50, gap: 8}[field] ?? 0) : raw;
    },
    reviewSnapshotFields: require('../src/core/recommendation-evidence-review').reviewQuoteSnapshotFields,
    klineRows: async () => [], console
  });
  vm.runInContext(section('function fundsNumber(', 'function fundsWindowSum(') +
    section('const INTRADAY_STRONG_CACHE_MS', '// ── 洗盘趋势扫描') +
    '\nthis.scan = intradayStrongScan;', ctx);
  return {state:ctx.S, scan: ctx.scan, modelInputs, neutralInputs};
}
function stock(code = '000001', extra = {}) {
  return {code, name: '正常股票', price: 10, pct: 4, speed: 0.5, turnover: 5,
    amount: 3e8, floatCap: 1e10, quoteAt:at-1000,receivedAt:at-500,quoteSource:'eastmoney',priceBasis:'unadjusted',
    fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
    fundsSourceTimestamp:at-1000,fundsRetrievedAt:at-500,canNotify:true,...extra};
}

test('intraday strong rows keep missing and invalid funds unknown at the API boundary', async () => {
  for (const value of [undefined, null, NaN, Infinity, -Infinity, '', '3', false, [], {}]) {
    const api = scanner([stock('000001', {mainPct: value, mainInflow: value})]);
    const result = await api.scan();
    assert.equal(result.count, 1, 'missing funds do not remove an otherwise valid observation');
    assert.equal(result.items[0].mainPct, null, `mainPct ${String(value)}`);
    assert.equal(result.items[0].mainInflow, null, `mainInflow ${String(value)}`);
    assert.equal(result.items[0].reasons.some(reason => reason.startsWith('主力')), false);
  }
});

test('intraday strong keeps missing funds distinct before the existing model neutral-value boundary', async () => {
  const api = scanner([stock()]);
  await api.scan();
  assert.equal(api.neutralInputs.find(input => input.field === 'mainPct').raw, null);
  assert.equal(api.modelInputs[0].mainPct, 0, 'existing model neutral value and thresholds remain unchanged');
});

test('intraday strong preserves real zero and signed observed funds without changing valid scores', async () => {
  const api = scanner([
    stock('000001', {mainPct: 0, mainInflow: 0}),
    stock('000002', {mainPct: -2.45, mainInflow: -12345678}),
    stock('000003', {mainPct: 2.45, mainInflow: 12345678})
  ]);
  const result = await api.scan();
  const rows = new Map(result.items.map(row => [row.code, row]));
  assert.equal(rows.get('000001').mainPct, 0);
  assert.equal(rows.get('000001').mainInflow, 0);
  assert.equal(rows.get('000002').mainPct, -2.5);
  assert.equal(rows.get('000002').mainInflow, -12345678);
  assert.equal(rows.get('000003').mainPct, 2.5);
  assert.equal(rows.get('000003').mainInflow, 12345678);
  assert.equal(rows.get('000001').rawScore, 32);
  assert.equal(rows.get('000002').rawScore, 32);
  assert.equal(rows.get('000003').rawScore, 35);
  assert.ok(rows.get('000003').reasons.includes('主力净占比 2.5%'));
  assert.equal(api.modelInputs.find(input => input.mainPct === -2.45).mainPct, -2.45);
});

test('intraday strong validates each funds field independently and cache retains unknown values', async () => {
  const api = scanner([
    stock('000001', {mainPct: null, mainInflow: 12345678}),
    stock('000002', {mainPct: 2.45, mainInflow: null})
  ]);
  const initial = await api.scan();
  const rows = new Map(initial.items.map(row => [row.code, row]));
  assert.equal(rows.get('000001').mainPct, null);
  assert.equal(rows.get('000001').mainInflow, 12345678);
  assert.equal(rows.get('000002').mainPct, 2.5);
  assert.equal(rows.get('000002').mainInflow, null);
  assert.equal(rows.get('000002').fundsPercentOnly,true);
  assert.equal(rows.get('000002').rawScore,32);assert.equal(rows.get('000002').canNotify,false);
  assert.equal(api.modelInputs[1].mainPct,0);
  assert.equal(await api.scan(), initial, 'normal 30-second cache retains the same truthful rows');
});

test('same array cannot renew intraday evidence when the source clock or revision changes',async()=>{
 const rows=[stock()],api=scanner(rows,false);
 api.state.stocksAt=Date.now()-100;api.state.stocksVersion='a'.repeat(64);
 assert.equal((await api.scan()).count,1);
 rows[0].price=0;api.state.stocksVersion='b'.repeat(64);
 const missing=await api.scan();
 assert.equal(missing.status,'unavailable');
 assert.equal(missing.count,undefined);
 rows[0].price=10;api.state.stocksAt++;
 assert.equal((await api.scan()).count,1);
});
test('intraday scan errors cannot disclose internal messages or certify zero hits',async()=>{
 const row=stock();
 Object.defineProperty(row,'price',{get(){throw Error('sensitive path');}});
 const failure=await scanner([row]).scan();
 assert.equal(failure.status,'error');
 assert.equal(failure.ok,false);
 assert.equal(failure.count,undefined);
 assert.doesNotMatch(JSON.stringify(failure),/sensitive path/);
});

test('isolated percentage is display only and requires its own same-tick EM provenance',async()=>{
 for(const bad of [{fundsSourceTimestamp:null},{fundsSourceTimestamp:at-2000},{fundsMethod:'vendor-active-order-estimate'},
  {fundsConflict:true},{fundsUnit:'USD'},{fundsRetrievedAt:null},{fieldIssues:{f184:'invalid'}},{mainPctUnit:'ratio'}]){
  const api=scanner([stock('000001',{mainPct:8,mainInflow:null,...bad})]);
  const row=(await api.scan()).items[0];assert.equal(row.mainPct,null);assert.equal(row.rawScore,32);
 }
});
