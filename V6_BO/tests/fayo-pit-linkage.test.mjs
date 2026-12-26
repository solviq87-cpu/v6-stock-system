import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUBSTANCE_SPECS, SUBSTANCE_EVIDENCE } from '../src/core/total-taskbook-closure-runtime.cjs';

const spec = SUBSTANCE_SPECS.find(s => s.id === 'S2-K1');
const day = '2026-12-21', next = '2026-12-22';
const beforeOpen = day + 'T09:25:00+08:00';
function condition(realInput) {
  const p = { a: {realInput}, foundation: {barsChecked: 0, historyCoverage: {complete:false}}, receipts: {} };
  return spec.conditions(p, (name, kind, observed, required, met) => ({name, kind, observed, required, met}))[1];
}
function bar(date) {
  const knownAt = date + 'T15:10:00+08:00';
  return {date, closed:true, priceBasis:'unadjusted', knownAt, observedAt:knownAt,
    volume:100, amount:1000, amountMethod:'reported', amountUnit:'CNY',
    totalMarketCap:29e8, floatMarketCap:20e8, capUnit:'CNY'};
}
function input(count=1, tradeDates=[day]) {
  const stocks = Array.from({length:count}, (_, i) => ({
    symbol:String(600000 + i), bars:tradeDates.map(bar)
  }));
  const universeHistory = stocks.map(({symbol}) => ({
    symbol, from:day, through:tradeDates.at(-1), eligible:true, knownAt:beforeOpen, source:'controlled-primary',
    securityMaster:{source:'controlled-primary', dataVersion:'v1', knownAt:beforeOpen, availableAt:beforeOpen,
      listedOn:'2020-01-01', delistedOn:null, board: symbol.startsWith('3')?'chinext':'main',
      isST:false, suspended:false, limitPct:10, priceBasis:'unadjusted', corporateActionStatus:'none',
      actionIds:[], feeVersion:'fee1', evidenceHash:'a'.repeat(64)}
  }));
  return {tradeDates,stocks,universeHistory};
}
test('S2-K1 rejects amount and cap on different stocks, no total cap even at the original count floor', () => {
  const stocks=Array.from({length:5000},(_,i)=>({symbol:String(600000+i),
    bars:[{date:day,...(i===0?{amount:1}:i===1?{floatMarketCap:10}:{})}]}));
  const r=condition({stocks,tradeDates:[day]});
  assert.equal(r.met,false);
  assert.equal(r.observed.barsWithAmount,1);
  assert.equal(r.observed.barsWithMarketCap,1);
  assert.equal(r.observed.matchedSymbolDays,0);
});
test('S2-K1 does not join days, pad with symbols, or accept self-reported verification', () => {
  const x=input(1,[day,next]);
  delete x.stocks[0].bars[0].amount;
  delete x.stocks[0].bars[1].totalMarketCap;
  assert.equal(condition(x).observed.matchedSymbolDays,0);
  const y=input(5000);
  y.fullHistoricalUniverseVerified=y.verifiedExternal=true;
  const r=condition(y);
  assert.equal(r.observed.declaredFieldsComplete,true);
  assert.equal(r.observed.matchedSymbolDays,5000);
  assert.equal(r.observed.fullHistoricalUniverseVerified,false);
  assert.equal(r.met,false);
  y.stocks[1]=y.stocks[0];
  assert.equal(condition(y).observed.declaredFieldsComplete,false);
});
test('S2-K1 requires exact security/day coverage in both directions and keeps a reported genuine zero', () => {
  const x=input(2,[day,next]);
  Object.assign(x.stocks[1].bars[1],{amount:0,volume:0,totalMarketCap:350e8});
  const exact=x.stocks[0].bars[1];
  delete exact.capUnit;
  Object.assign(exact,{totalMarketCapUnit:'CNY',floatMarketCapUnit:'CNY',sourceAt:next+'T07:00:00Z'});
  const r=condition(x).observed;
  assert.equal(r.declaredFieldsComplete,true);
  assert.equal(r.rosterSymbolDays,4);
  assert.equal(r.matchedSymbolDays,4);
  for (const change of [
    a=>a.stocks.pop(), a=>a.stocks[0].bars.pop(), a=>a.stocks[0].bars.reverse(),
    a=>a.stocks[0].bars[1].date=day, a=>a.stocks[0].bars[1].code='600001',
    a=>a.stocks[0].bars[1].exchange='SZSE', a=>a.tradeDates[1]=day,
    a=>a.universeHistory[0].receivedAt=day+'T09:31:00+08:00',
    a=>a.universeHistory[1].securityMaster.exchange='SZSE',
    a=>a.universeHistory[1].securityMaster.suspended=true,
    a=>a.universeHistory[0].securityId='CN:SSE:600001',
    a=>a.stocks[1].bars=[], a=>a.stocks[0].bars=[null], a=>a.stocks.push({}),
    a=>a.universeHistory.pop(), a=>a.universeHistory[0].through=day,
    a=>a.universeHistory[0].knownAt=day+'T09:31:00+08:00',
    a=>a.universeHistory[0].securityMaster.availableAt=day+'T09:31:00+08:00',
    a=>delete a.universeHistory[0].securityMaster, a=>a.universeHistory[0].securityMaster.board='bse',
    a=>a.universeHistory[1].symbol='600000', a=>delete a.universeHistory
  ]) {
    const a=structuredClone(x); change(a);
    assert.equal(condition(a).observed.declaredFieldsComplete,false,change.toString());
  }
});
test('S2-K1 no nulls, estimates, wrong units, late clocks, invalid caps, revocation or stale measurements', () => {
  for(const fields of [{amount:null},{amount:'1000'},{amount:0},{amount:Infinity},{amount:-1},
    {amountUnit:'万元'},{amountMethod:'estimated'},{capUnit:undefined},{capUnit:'亿元'},
    {floatMarketCapUnit:'万元'},{amountConflict:true},{tradeDate:next},{currency:'USD'},
    {totalMarketCapUnit:null},{knownAt:5e15},{suspended:true},{securityId:'CN:SZSE:600000'},
    {sourceAt:'2026-12-18T15:00:00+08:00'},{floatMarketCap:null},{floatMarketCap:-1},{totalMarketCap:0},
    {totalMarketCap:19e8},{knownAt:next+'T09:20:00+08:00'},{observedAt:day+'T15:09:59+08:00'},
    {observedAt:day+'T15:10:01+08:00'},{receivedAt:next+'T09:30:00+08:00'},
    {capKnownAt:next+'T09:30:00+08:00'},{withdrawn:true},{sourceConflict:true},{closed:false},
    {priceBasis:'qfq'}]) {
    const x=input();Object.assign(x.stocks[0].bars[0],fields);
    assert.equal(condition(x).observed.matchedSymbolDays,0,JSON.stringify(fields));
  }
});
test('S2-K1 original WB122 archive remains unresolved and no restored file is counted as PIT coverage', () => {
  const x=JSON.parse(readFileSync(new URL('../../docs/validation/'+SUBSTANCE_EVIDENCE.realInput,import.meta.url)));
  const r=condition(x);
  assert.equal(r.met,false);
  assert.equal(r.observed.symbols,24);
  assert.equal(r.observed.barsChecked,9336);
  assert.equal(r.observed.matchedSymbolDays,0);
  assert.equal(r.observed.rosterSymbolDays,null);
  assert.equal(r.observed.pitRosterField,'roster-not-supplied');
});
test('S2-K1 malformed, missing, empty and sparse bars stay unresolved without throwing', () => {
  for (const bars of [[],null,undefined,{},'invalid',0,[bar(day),null],[bar(day),1],[bar(day),{}],
    [bar(day),,bar(next)], [bar(day),bar(day)]]) {
    const x=input(1,[day,next]); x.stocks[0].bars=bars;
    let r;
    assert.doesNotThrow(()=>{r=condition(x);});
    assert.equal(r.met,false);
    assert.equal(r.observed.declaredFieldsComplete,false);
  }
  for (const stocks of [[],null,[null],{},[{}]]) {
    const x=input(); x.stocks=stocks;
    assert.equal(condition(x).observed.declaredFieldsComplete,false);
  }
});
test('S2-K1 compares actual instants across time zones and does not trust certification on the source', () => {
  const x=input();
  const b=x.stocks[0].bars[0];
  b.knownAt=day+'T07:10:00Z';
  x.universeHistory[0].fullHistoricalUniverseVerified=true;
  x.universeHistory[0].securityMaster.fullHistoricalUniverseVerified=true;
  const paired=condition(x);
  assert.equal(paired.observed.matchedSymbolDays,1);
  assert.equal(paired.observed.fullHistoricalUniverseVerified,false);
  b.observedAt=day+'T15:10:00.001+08:00';
  assert.equal(condition(x).observed.matchedSymbolDays,0);
  b.observedAt=day+'T15:10:00+08:00';
  b.knownAt=day+'T07:09:59.999Z';
  assert.equal(condition(x).observed.matchedSymbolDays,0);
});
