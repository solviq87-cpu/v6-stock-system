'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const backend=require('../src/strategy/historical-session'),browser=require('../../V6_WEB/src/vendor/historical-session');
const models=[require('../src/strategy/position-ledger-backtest'),require('../src/strategy/research-v2-position-ledger-backtest')];
const status='legacy-undeclared-approximation';
function input(){return {bar:{date:'2025-04-01',open:11},prior:{close:10.012345},stock:{market:'main',symbol:'600000'},dataset:{}};}
function check(x){const a=backend.atLockedLimit(x.bar,x.prior,x.stock,'buy',x.dataset),b=browser.atLockedLimit(x.bar,x.prior,x.stock,'buy',x.dataset);assert.deepEqual(a,b);return a;}
function history(){
 const dates=require('../config/research-calendar-2026.json').sessions.filter(row=>row.open&&row.date<='2026-12-03').slice(-31).map(row=>row.date);
 return {symbol:'600000',market:'main',bars:dates.map((date,i)=>{const open=10+i*.02+Math.sin(i)/1000,close=open+.001;
  return {date,open,close,high:close+.01,low:open-.01,volume:1000000,amount:10000000};})};
}
const options=stock=>({stocks:[stock],start:27,end:30,initialCash:100000,source:'simulated',feeBps:0,slippageBps:0,sellTaxBps:0,holdDays:1,selectCandidates:()=>[stock.symbol]});

test('undeclared legacy mathematical references retain their original approximation and explicit unverified output',()=>{
 const value=check(input());assert.equal(value.blocked,false);assert.equal(value.boundary,11.01);
 assert.equal(value.limitEvidenceStatus,status);assert.equal(value.executionCertified,false);
 const x=input();x.prior.close=10;x.bar.open=10.012345;
 assert.equal(check(x).limitEvidenceStatus,status,'a non-cent modeled opening cannot hide behind a cent-aligned reference');
});

test('every explicit dataset stock current or prior price-basis declaration must remain raw and cent-aligned',()=>{
 for(const place of ['dataset','stock','bar','prior']){
  for(const priceBasis of ['qfq','hfq','adjusted','unknown',null]){
   const x=input();x.prior.close=10;x.bar.open=10;x[place].priceBasis=priceBasis;
   const value=check(x);assert.equal(value.blocked,true,place+' '+priceBasis);assert.match(value.reason,/复权|priceBasis/);
   assert.notEqual(value.limitEvidenceStatus,status);
  }
  const x=input();x[place].priceBasis='unadjusted';assert.equal(check(x).blocked,true,place+' cannot certify fractional raw reference');
  x.prior.close=10;x.bar.open=10.0001;assert.equal(check(x).blocked,true,place+' cannot certify fractional raw opening');
 }
 const conflict=input();conflict.stock.priceBasis='unadjusted';conflict.bar.priceBasis='qfq';assert.equal(check(conflict).blocked,true);
});

test('existing adjustment guard is reused without inferring raw identity from provider names or reading future bars',()=>{
 const x=input();x.stock.provider='simulated';assert.equal(check(x).limitEvidenceStatus,status);
 for(const mode of ['qfq','hfq','unknown',null]){const y=input();y.dataset.priceAdjustment=mode===null?null:{mode};assert.equal(check(y).blocked,true);}
 const y=input();y.stock.provider='eastmoney-public-history-fqt-1';assert.equal(check(y).blocked,true);
 const before=check(x);x.stock.bars=[{date:'2025-04-02',priceBasis:'qfq',priceAdjustment:{mode:'hfq'}}];
 assert.deepEqual(check(x),before,'unused future declarations cannot alter an earlier opening');
});

test('both actual ledgers retain approximation tags on real modeled orders round trips metrics and reports',()=>{
 for(const {ledgerBacktest} of models){
  const stock=history(),frozen=structuredClone(stock),report=ledgerBacktest(options(stock));
  assert.ok(report.metrics.closedTrades>0);assert.equal(report.limitEvidenceStatus,status);assert.equal(report.executionCertified,false);
  assert.equal(report.metrics.limitEvidenceStatus,status);assert.equal(report.metrics.executionCertified,false);
  assert.ok(report.orders.some(order=>order.status==='filled'));
  for(const order of report.orders.filter(order=>order.status==='filled')){assert.equal(order.limitEvidenceStatus,status);assert.equal(order.executionCertified,false);}
  for(const trade of report.trades){assert.equal(trade.limitEvidenceStatus,status);assert.equal(trade.executionCertified,false);}
  assert.deepEqual(stock,frozen);
  for(const priceBasis of ['unadjusted','qfq','hfq','unknown',null]){
   const denied=ledgerBacktest({...options(stock),priceBasis});
   assert.equal(denied.orders.some(order=>order.status==='filled'),false);
   assert.equal(denied.metrics.closedTrades,0);assert.equal(denied.limitEvidenceStatus,undefined);
  }
 }
});

test('normal declared cent paths keep original metrics shape and exact new tick rules',()=>{
 for(const {ledgerBacktest} of models){
  const stock=history();stock.priceBasis='unadjusted';stock.bars=stock.bars.map(bar=>{
   const open=Math.round(bar.open*100)/100,close=open;return {...bar,open,close,high:open+.01,low:open-.01};
  });
  const report=ledgerBacktest({...options(stock),priceBasis:'unadjusted'});
  assert.ok(report.metrics.closedTrades>0);assert.equal(Object.hasOwn(report.metrics,'limitEvidenceStatus'),false);
  assert.equal(Object.hasOwn(report.metrics,'executionCertified'),false);assert.equal(report.limitEvidenceStatus,undefined);
 }
 const x=input();x.bar={date:'2026-12-03',open:.02,priceBasis:'unadjusted'};x.prior={close:.02};
 assert.deepEqual(check(x),{blocked:false,boundary:.03,reason:null});
});

test('original Web strategy consumer retains legacy order and report labels while refusing explicit adjusted datasets',async()=>{
 const {runStrategyResearch}=await import('../../V6_WEB/src/strategy-research.mjs');
 const dates=require('../config/research-calendar-2026.json').sessions.filter(row=>row.open&&row.date<='2026-12-03').slice(-32).map(row=>row.date);
 const data={source:'simulated',asOf:dates.at(-1)+'T15:00:00+08:00',stocks:[{symbol:'600000',market:'main',bars:dates.map((date,i)=>{
  const close=(i<20||i>=24?10:10.5)+.000123;return {date,open:close,close,high:close,low:close,volume:1000000,amount:10000000};
 })}]};
 const cfg={strategyId:'donchian20_atr',initialCash:10000,maxPositionPct:100,riskPct:1,feeBps:0,slippageBps:0,sellTaxBps:0};
 const report=runStrategyResearch(data,cfg);assert.ok(report.metrics.closedTrades>0);
 assert.equal(report.limitEvidenceStatus,status);assert.equal(report.metrics.limitEvidenceStatus,status);assert.equal(report.executionCertified,false);
 assert.ok(report.orders.filter(row=>row.status==='filled').every(row=>row.limitEvidenceStatus===status&&row.executionCertified===false));
 assert.ok(report.trades.every(row=>row.limitEvidenceStatus===status&&row.executionCertified===false));
 for(const priceBasis of ['unadjusted','qfq','hfq','unknown',null]){
  const denied=runStrategyResearch({...data,priceBasis},cfg);assert.equal(denied.metrics.closedTrades,0);
  assert.equal(denied.orders.some(row=>row.status==='filled'),false);assert.equal(denied.limitEvidenceStatus,undefined);
 }
});

test('execution honors adjusted price aliases on each observed scope and both ledger options',()=>{
 for(const name of ['adjust','adjustment','source'])for(const place of ['dataset','stock','bar','prior']){
  const x=input();x[place][name]=name==='source'?'eastmoney-public-history-fqt-1':'qfq';
  assert.equal(check(x).blocked,true,place+' '+name);
 }
 for(const {ledgerBacktest} of models)for(const field of ['adjust','adjustment']){
  const result=ledgerBacktest({...options(history()),[field]:'qfq'});
  assert.equal(result.orders.some(o=>o.status==='filled'),false);
  assert.ok(result.orders.some(o=>o.status==='blocked'&&/复权/.test(o.reason)));
 }
});

test('adjusted daily cache can be analyzed but cannot create a simulated execution',()=>{
 for(const {ledgerBacktest} of models){
  const raw=history(),now=Date.parse('2026-12-03T18:00:00+08:00');
  const stock=require('../src/strategy/cached-kline-adapter').adaptCachedKline(raw.symbol,{rows:raw.bars,adjust:'qfq',receivedAt:now},{now,cachedAt:now}).stock;
  assert.ok(stock);
  const report=ledgerBacktest(options(stock));
  assert.equal(report.orders.filter(o=>o.status==='filled').length,0);
  assert.ok(report.orders.some(o=>/复权/.test(o.reason)));
 }
});
