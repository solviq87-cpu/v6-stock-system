'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replayStrategyPortfolios,executionBlock,describeStrategyComparison}=require('../src/core/strategy-portfolio-lab');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map(date=>({date,open:10,close:10,high:10.1,low:9.9,volume:100000}))}]});
const signal={system:'fourteen',symbol:'600001',date:dates[31],observedThrough:dates[31],verdict:'pass',provenance:'fixture',evaluatorVersion:'v1'};
const run=h=>replayStrategyPortfolios(h,[signal],{config:{slippageBps:100}}).systems.fourteen;
test('a later intraday unlock does not prove an opening buy at the upper limit',()=>{
 const h=history();Object.assign(h.stocks[0].bars[32],{open:11,high:11,low:10.5,close:10.8,upperLimit:11,lowerLimit:9});
 const p=run(h);assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/开盘.*涨跌停/);
});
test('an opening lower-limit sell stays held despite a later rebound',()=>{
 const h=history();Object.assign(h.stocks[0].bars[33],{open:9,high:9.5,low:9,close:9.2,upperLimit:11,lowerLimit:9});
 const p=run(h);assert.ok(p.orders.some(o=>o.side==='sell'&&o.date===dates[33]&&o.status==='blocked'));
 assert.equal(p.fills.find(f=>f.side==='sell').date,dates[34]);
});
test('explicit unknown daily limits cannot borrow a current stock limit',()=>{
 const h=history(),s=h.stocks[0];s.tradingLimitPct=.2;s.bars[32].limitPct=null;
 assert.match(executionBlock(s,32,'buy'),/制度|涨跌停/);
});
test('declared no-limit sessions do not silently use the limited-price model',()=>{
 const h=history();h.stocks[0].bars[32].noPriceLimit=true;
 assert.match(executionBlock(h.stocks[0],32,'buy'),/不适用/);
});
test('slippage respects supplied upper and lower price boundaries',()=>{
 const h=history();Object.assign(h.stocks[0].bars[32],{open:10.99,high:11,low:10.9,close:10.99,upperLimit:11,lowerLimit:9});
 Object.assign(h.stocks[0].bars[33],{open:9.01,high:9.1,low:9,close:9.01,upperLimit:12,lowerLimit:9});
 const p=run(h);assert.equal(p.fills[0].price,11);assert.equal(p.fills[1].price,9);assert.ok(p.fills.every(f=>f.executionCertified===false));
});
test('replays from an older execution model cannot be relabeled by a new comparison',()=>{
 const h=history(),p=replayStrategyPortfolios(h,[]);
 p.executionModelVersion='native-paper-prior-liquidity-v1';
 assert.throws(()=>describeStrategyComparison(h,{signals:[]},p),/回放输入指纹/);
});
