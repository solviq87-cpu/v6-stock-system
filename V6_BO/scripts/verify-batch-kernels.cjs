'use strict';
// Run with a trusted, separate baseline V6_BO checkout. No market or account IO.
const assert=require('node:assert/strict');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..');
if(!process.argv[2])throw Error('Pass a trusted baseline V6_BO directory');
const base=path.resolve(process.argv[2]);
assert.notEqual(base,root);
const dates=Array.from({length:501},(_,i)=>new Date(Date.UTC(2023,0,1+i)).toISOString().slice(0,10));
const asOf=Date.parse(dates[499]+'T20:00:00+08:00');
function history(id,n,late=false){
 let prev=10;
 const bars=dates.slice(0,n).map((date,i)=>{
  const close=10+Math.round(25*Math.sin(i*.14+id%23))/100;
  const knownAt=Date.parse(date+'T16:00:00+08:00');
  const delayed=late&&i%61===id%61&&i+5<n;
  const bar={date,open:prev,close,high:Math.max(prev,close),low:Math.min(prev,close),
   volume:10000+i,complete:true,knownAt,statusKnownAt:knownAt,
   corporateActionKnownAt:delayed?Date.parse(dates[i+5]+'T23:59:59.999+08:00'):knownAt,
   suspended:false,tradable:true,isST:false,corporateAction:false,noPriceLimit:false,
   limitUpPrice:+(prev*1.1).toFixed(2),limitReferencePrice:prev,limitKnownAt:knownAt-8*3600000};
  prev=close;
  return bar;
 });
 return {symbol:String(600000+id),source:'local-benchmark',priceBasis:'unadjusted',observedAt:asOf,bars};
}
function compare(name,file,run,rounds=3){
 const versions=[base,root].map(dir=>require(path.join(dir,'src',file)));
 const samples=[[],[]];
 const before=run(versions[0]),after=run(versions[1]);
 assert.deepStrictEqual(after,before,name);
 if(before instanceof Map){
  assert.deepStrictEqual([...after.keys()],[...before.keys()]);
  assert.equal(before.get('600000').length,6);
  assert.equal(before.size,5000);
 }else if(before[0].direction)assert.ok(before[0].direction.outOfSample.evaluated>0);
 else assert.ok(before.every(row=>row.valid));
 for(let r=0;r<rounds;r++)for(const k of r%2?[1,0]:[0,1]){
  const start=performance.now();
  const result=run(versions[k]);
  samples[k].push(performance.now()-start);
  assert.deepStrictEqual(result,before);
 }
 const [baselineMs,branchMs]=samples.map(xs=>Math.round(xs.sort((a,b)=>a-b)[rounds>>1]));
 console.log({name,rounds,baselineMs,branchMs});
}
const batch=Array.from({length:5000},(_,i)=>history(i,60));
compare('indicators 5000x60','strategy/historical-indicators',m=>batch.map(s=>m.barsToIndicators(s.bars)),5);
const series=Array.from({length:32},(_,i)=>history(i,500,true));
compare('learning 32x500','core/stock-intelligence-memory',m=>series.map(s=>m.analyzeStockHistory(s,{tradeDates:dates,asOf})));
const items=batch.map(({symbol})=>({symbol,quality:{usable:true,fresh:true,simulated:false}}));
// Reuse identical input series to bound fixture memory, while ranking distinct symbols.
const full=batch.map(({symbol},i)=>({...series[i%series.length],symbol,bars:series[i%series.length].bars.slice(-252)}));
compare('relative strength 5000x252','strategy/multihorizon-relative-strength',m=>m.relativeStrengthResearch(full,items,asOf));
// Compare the actual strategy and replay consumers as well as their numerical inputs.
const inputs=Array.from({length:12},(_,id)=>({
 trendScore:90,relativeStrengthScore:88,maAlignmentScore:84,momentumScore:82,volumeScore:80,riskScore:10,amount:100000000,
 symbol:String(600000+id),market:'main',priceBasis:'unadjusted',feed:{source:'imported',timestamp:asOf},
 bars:dates.slice(0,60).map((date,i)=>{
  const open=10+i*(id+1)/100;
  return {date,open,high:open+.3,low:open-.2,close:open+.1,volume:1000000,complete:true,
   availableAt:Date.parse(date+'T15:01:00+08:00')};
 })
}));
for(const file of ['universe-scanner','research-v2-universe-scanner','walk-forward-backtest']){
 const run=dir=>{
  const engine=require(path.join(dir,'src/strategy',file));
  return engine.scanUniverse?engine.scanUniverse({stocks:inputs,now:asOf}):
   engine.walkForward({stocks:inputs,start:27,end:45});
 };
 const prior=run(base),current=run(root);
 assert.deepStrictEqual(current,prior,file);
 if(current.items)assert.ok(current.items.every(row=>row.quality.usable&&row.strategy));
 else assert.ok(current.equity.length>1);
 console.log(file,'equal',current.items?.length??current.trades.length);
}
// Exercise fills too. This local selector consumes only the historical prefix.
function replay(dir){
 const {ledgerBacktest}=require(path.join(dir,'src/strategy/position-ledger-backtest'));
 const {barsToIndicators}=require(path.join(dir,'src/strategy/historical-indicators'));
 return ledgerBacktest({stocks:inputs,start:27,end:45,topN:2,selectCandidates:rows=>
  rows.filter(s=>{const {ma5,ma20}=barsToIndicators(s.bars);return ma5>ma20;}).map(s=>s.symbol)});
}
const ledger=replay(root);
assert.deepStrictEqual(ledger,replay(base));
assert.ok(ledger.trades.length>0);
console.log('ledger equal',ledger.trades.length);
