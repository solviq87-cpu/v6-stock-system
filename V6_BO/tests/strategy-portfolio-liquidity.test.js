'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replayStrategyPortfolios,comparisonConfig}=require('../src/core/strategy-portfolio-lab');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',volumeUnit:'shares',bars:dates.map(date=>({date,open:10,close:10,high:10.1,low:9.9,volume:10000,amount:100000,amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover'}))}]});
const signal={system:'fourteen',symbol:'600001',date:dates[31],observedThrough:dates[31],verdict:'pass',provenance:'fixture',evaluatorVersion:'v1'};
const run=(h,config={})=>replayStrategyPortfolios(h,[signal],{config:{maxParticipationPct:2,...config}}).systems.fourteen;
test('participation caps purchases using previous-day shares rather than today volume',()=>{
 const h=history();h.stocks[0].bars[32].volume=9999999;
 const p=run(h),buy=p.fills.find(f=>f.side==='buy');assert.equal(buy.qty,200);assert.equal(buy.requestedQty>buy.qty,true);assert.match(buy.liquidityReason,/参与率/);
});
test('explicit unknown volume units cannot inherit a stock unit or fabricate fills',()=>{
 const h=history();h.stocks[0].bars[31].volumeUnit=null;
 const p=run(h);assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/单位未知/);
});
test('sub-lot participation rejects the order and retains a reason',()=>{
 const h=history();h.stocks[0].bars[31].volume=100;
 const p=run(h);assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/参与率/);
});
test('turnover threshold rejects explicit unknown amount units',()=>{
 const h=history();h.stocks[0].bars[31].amountUnit=null;
 const p=run(h,{minPriorTurnover:1});assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/成交额/);
});
test('partial exits preserve remaining cost and quantity, fees and cash conservation',()=>{
 const h=history();h.stocks[0].bars[31].volume=20000;
 for(let i=32;i<h.stocks[0].bars.length;i++)h.stocks[0].bars[i].volume=5000;
 const p=run(h,{slippageBps:0,feeBps:0,sellTaxBps:0,minCommission:0});
 const buy=p.fills.find(f=>f.side==='buy'),sells=p.fills.filter(f=>f.side==='sell');
 assert.equal(buy.qty,400);assert.equal(sells.length,4);assert.ok(sells.every(f=>f.qty===100));
 assert.equal(sells.reduce((n,f)=>n+f.qty,0),buy.qty);assert.equal(p.positions.length,0);assert.equal(p.equity.at(-1).cash,p.metrics.initialCash);assert.equal(p.metrics.realizedPnl,0);
});
test('blocked exit preserves holdings until previous-day liquidity recovers',()=>{
 const h=history();for(let i=32;i<h.stocks[0].bars.length;i++)h.stocks[0].bars[i].volumeUnit=null;
 const p=run(h);assert.equal(p.positions[0].qty,200);assert.equal(p.fills.filter(f=>f.side==='sell').length,0);assert.ok(p.orders.some(o=>o.side==='sell'&&o.status==='blocked'));
});
test('liquidity parameters are validated and accepted by the common comparison config',()=>{
 for(const config of [{maxParticipationPct:0},{maxParticipationPct:101},{minPriorTurnover:-1}])assert.throws(()=>run(history(),config),/参与率|成交额/);
 assert.equal(comparisonConfig({maxParticipationPct:2,minPriorTurnover:100}).maxParticipationPct,2);
});
test('no explicit participation setting preserves original quantities',()=>{
 const h=history(),p=replayStrategyPortfolios(h,[signal]).systems.fourteen;
 assert.ok(p.fills.find(f=>f.side==='buy').qty>200);
});
test('each partial exit pays its own minimum commission and realizes only its cost slice',()=>{
 const h=history();h.stocks[0].bars[31].volume=20000;
 for(let i=32;i<h.stocks[0].bars.length;i++)h.stocks[0].bars[i].volume=5000;
 const p=run(h,{slippageBps:0,feeBps:0,sellTaxBps:0,minCommission:5});
 assert.equal(p.fills.length,5);assert.equal(p.fills.reduce((n,f)=>n+f.fees,0),25);
 assert.equal(p.metrics.realizedPnl,-25);assert.equal(p.equity.at(-1).cash,p.metrics.initialCash-25);
});
test('lot-valued volume is never silently interpreted as shares',()=>{
 const h=history();h.stocks[0].bars[31].volumeUnit='lots';
 const p=run(h);assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/单位未知/);
});
test('an exit whose fees exceed proceeds and cash cannot overdraw an account',()=>{
 const h=history();for(const b of h.stocks[0].bars){b.open=b.close=.01;b.high=.011;b.low=.009;}
 const p=run(h,{initialCash:101,allocationPct:1,minCommission:100,feeBps:0,sellTaxBps:0,slippageBps:0});
 assert.ok(p.equity.every(e=>e.cash>=0));assert.equal(p.fills.filter(f=>f.side==='sell').length,0);
 assert.ok(p.orders.some(o=>o.side==='sell'&&/费用.*现金/.test(o.reason)));
 assert.equal(p.positions[0].qty,100);
});
