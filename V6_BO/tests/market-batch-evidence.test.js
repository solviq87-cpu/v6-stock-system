'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
const {intradayMoveEvidence}=require('../src/core/abnormal-move-evidence');
const at=Date.parse('2026-11-16T14:00:00+08:00');
const quote=(code='600000',patch={})=>({code,name:'样本',price:10,pct:0,turnover:3,amount:3e8,floatCap:9e9,
 priceBasis:'unadjusted',quoteSource:'tencent',preClose:10,quoteAt:at,receivedAt:at,tradeDate:'2026-11-16',
 volume:100,volumeUnit:'lots',canTrade:true,canNotify:true,...patch});
function stage(options={}){
 return createMarketBatchEvidence({clock:()=>at,active:()=>true,candidates:()=>[],prior:()=>null,
  readFunds:()=>null,readHistory:()=>new Map(),...options});
}
const version='f'.repeat(64);
test('one acquisition separates policy exclusions, missing inputs, stale records and expiry at commit',async()=>{
 const rows=[quote(),quote('600001',{amount:1000}),quote('600002',{turnover:null}),
  quote('600003',{quoteAt:at-15001,quoteFreshness:'stale'})];
 const calls=[],work=stage({readHistory:stocks=>{calls.push(stocks.map(s=>s.code));return new Map();}});
 await work.onBatch(rows.slice(0,2));await work.onBatch(rows.slice(2));await work.finish();
 const roster={codes:new Set(['600000','600001','600004']),day:'2026-11-16',receivedAt:at};
 const {result:r,prepared}=work.commit(rows,version,at+15001,roster);
 assert.deepEqual(r.listings,{expected:3,covered:2,missing:1,day:roster.day,receivedAt:at});
 for(const shape of r.patterns)assert.equal(shape.checked+shape.excluded+shape.insufficient,r.assessedInBatches);
 assert.deepEqual(calls,[['600000']]);
 assert.equal(r.assessedInBatches,3);assert.equal(r.excluded,1);assert.equal(r.insufficient,2);
 assert.equal(r.completed,0);assert.equal(r.notAssessed,1);
 assert.equal(r.staleAtPublication,4);assert.equal(r.patterns.length,6);
 assert.equal(r.fullMarketCertified,false);assert.equal(r.canNotify,false);assert.equal(prepared.size,0);
 assert.equal(rows[0].receivedAt,at);
});
test('replaced, withdrawn, duplicated and older observations cannot be promoted from a prior computation',async()=>{
 const rows=Array.from({length:5},(_,i)=>quote('60000'+i,{amount:100}));
 const work=stage({prior:c=>c==='600003'?{quoteAt:at+1}:null});
 await work.onBatch(rows);await work.finish();
 const {result:r,prepared}=work.commit([{...rows[0],volume:1},{...rows[1],withdrawn:true},rows[2],rows[2],rows[3],rows[4]],version,at);
 assert.equal(r.received,6);assert.equal(r.distinct,5);assert.equal(r.duplicateCodes,1);
 assert.equal(r.assessedInBatches,1);assert.deepEqual([...prepared.keys()],['600004']);
 const later=stage({prior:c=>prepared.get(c)});
 await later.onBatch([rows[4]]);await later.finish();
 assert.equal(later.commit([rows[4]],version,at).result.reusedInBatches,1);
});
test('incomplete movement coverage does not establish zero, including after a failed history read or market close',async()=>{
 const rows=[quote(),quote('600001',{canNotify:false})];
 for(const extra of [{},{active:()=>false},{readHistory:()=>{throw Error('disk');}}]){
  const work=stage({movement:{candidate:()=>true,evaluate:()=>({hit:false})},...extra});
  await work.onBatch(rows);await work.finish();
  const {result:r}=work.commit(rows,version,at);
  assert.equal(r.movement.hits,null);assert.equal(r.movement.candidates,2);
  assert.equal(r.movement.evaluated+(r.movement.missingByReason.notAssessed||0),2);
  assert.equal(r.errors,extra.readHistory?1:0);
 }
});
test('intraday endpoint requires original receipt, calendar adjacency, identity and previous close agreement',()=>{
 const dates=['2026-11-11','2026-11-12','2026-11-13','2026-11-16'];
 const rows=dates.map(date=>({date,open:10,high:11,low:9,close:10,volume:60}));
 const k={rows,frequency:'1d',adjust:'qfq',src:'tx',receivedAt:at-600000};
 const run=(q={},history={},now=at,continuous=()=>true)=>intradayMoveEvidence(quote('600000',q),
   {...k,...history},{now,previous:d=>dates[dates.indexOf(d)-1],continuous});
 assert.equal(run().expiresAt,at+15000);
 assert.equal(run({}, {}, at+15000).start.date,dates[0]);
 assert.equal(run({}, {}, at+15001).reason,'unusableQuote');
 assert.equal(run({}, {}, at,()=>false).reason,'outsideContinuousSession');
 assert.equal(run({preClose:9.9}).reason,'previousCloseMismatch');
 assert.equal(run({volume:0}).reason,'quoteBasis');
 assert.equal(run({volumeUnit:null}).reason,'quoteBasis');
 assert.equal(run({suspended:true}).reason,'unusableQuote');
 assert.equal(run({}, {receivedAt:at+1}).reason,'historyUnavailableAtTick');
 assert.equal(run({}, {code:'600123'}).reason,'historyUnverified');
 assert.equal(run({}, {rows:[{...rows[0],date:'2026-11-10'},...rows.slice(1)]}).reason,'sessionGap');
 assert.equal(run({}, {rows:rows.slice(1)}).reason,'shortHistory');
 assert.equal(run({}, {rows:[rows[0],{...rows[1],corporateAction:true},rows[2]]}).reason,'historyUnverified');
});

test('retained closing quotes veto inconsistent prices, bases and volumes without becoming live',()=>{
 const {closingMoveConflict:conflict}=require('../src/core/abnormal-move-evidence');
 const tick=at+3600000,now=tick+1800000;
 const q=quote('600000',{quoteAt:tick,receivedAt:tick+500,quoteFreshness:'stale',canTrade:false,canNotify:false});
 const k={src:'ths',adjust:'qfq',receivedAt:now,volumeUnit:'lots',
   rows:[{date:'2026-11-13',close:10},{date:q.tradeDate,close:10,volume:100,reportedVolumeShares:9970}]};
 assert.equal(conflict(q,k,now),null);
 assert.equal(conflict({...q,preClose:10.01},k,now),'closingBasisConflict');
 assert.equal(conflict({...q,price:9.99},k,now),'closingPriceConflict');
 const shares={...q,volume:20000,volumeUnit:'shares'};
 assert.equal(conflict(shares,k,now),'closingVolumeConflict');
 assert.equal(conflict(shares,{...k,receivedAt:tick-1},now),null);
 for(const patch of [{quoteAt:tick-1},{receivedAt:now+1},{tradeDate:'2026-11-17'},{mock:true},{sourceConflict:true}]){
   assert.equal(conflict({...shares,...patch},k,now),null);
 }
 assert.equal(q.canNotify,false);
 assert.equal(k.rows.at(-1).reportedVolumeShares,9970);
});
