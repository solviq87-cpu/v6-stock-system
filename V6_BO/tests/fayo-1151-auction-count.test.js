'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const fixture=require.resolve('./auction-resonance-read-isolation.test.js');
const text=fs.readFileSync(fixture,'utf8');
const {engine,now}=new Function('require','__dirname',
 text.slice(0,text.indexOf("test('viewer GET"))+'return {engine,now};')(createRequire(fixture),path.dirname(fixture));
const {rememberOpeningScope}=require('../src/core/auction-resonance-basis');
const day='2026-11-09',archive={day,state:'live'};
function setup(){
 const {S,scan,events}=engine();
 S.stocks=Array.from({length:5},(_,i)=>({...S.stocks[0],code:'00000'+(i+1),receivedAt:now-100,pct:1}));
 S.stocksAt=now;
 Object.assign(S.auction,{strong:[],newGateUnknown:0,coverageScope:'same-session-provider-opening-fields',
   validCount:S.stocks.length,publishedAt:now-10,signalObservedAt:now-800,time:'09:25:44'});
 rememberOpeningScope(S.auction,S.stocks);
 return {S,scan,events};
}
test('auction: all five unjudged have null counts in the first response and a smaller cached page',async()=>{
 const {scan,S,events}=setup();
 for(const s of S.stocks)delete s.pct;
 for(const max of [50,5]){
  const r=await scan({max});
  assert.equal(r.completeForScope,false);assert.equal(r.screening.unjudged,5);
  assert.equal(r.count,null);assert.equal(r.candidateCount,null);
  assert.equal(r.zeroHitsVerified,false);assert.equal(r.status,'partial');
  assert.match(r.note,/候选数待核实/);assert.doesNotMatch(r.note,/候选\s*0|TOP\s*0/);
 }
 assert.equal(events.computed,1);assert.equal(events.pushed,0);assert.equal(events.logged,0);
});
test('auction: zero requires aligned original opening coverage, no gaps and a consistent current session',async()=>{
 const {emptyPoolOutcome,poolReportedCount}=await import('../public/nova/pool-receipt.mjs');
 const {scan}=setup();const r={...await scan(),snapshotDay:day};
 assert.equal(r.count,0);assert.equal(r.zeroHitsVerified,true);assert.equal(r.judged,true);
 assert.equal(emptyPoolOutcome(r,'auction',archive).state,'zero-hit');assert.equal(poolReportedCount(r,'auction',archive),0);
 for(const change of [{screening:{...r.screening,unjudged:1}},{candidateCount:1},{totalScanned:4},
    {auctionEvidence:{...r.auctionEvidence,stale:true}},{expired:true},{revoked:true},{completeForScope:false},{snapshotDay:'2026-11-06'}]){
  const bad={...r,...change};
  assert.notEqual(emptyPoolOutcome(bad,'auction',archive).state,'zero-hit');
  assert.equal(poolReportedCount(bad,'auction',archive),null);
 }
 for(const change of [s=>s.stocks[0].code='000019',s=>s.stocks[0].receivedAt=now+1,s=>s.auction.strong=[],
    s=>s.stocks[1].withdrawn=true,s=>s.auction.newGateUnknown++,s=>s.auction.date='20261106',s=>s.stocksVersion=null]){
  const t=setup();change(t.S);const d=await t.scan();
  assert.equal(d.count,null,String(change));assert.equal(d.completeForScope,false);assert.doesNotMatch(d.note,/候选\s*0|TOP\s*0/);
 }
});
test('auction: unavailable, computing, not-run and expired are distinct, known partial hits remain readable',async()=>{
 const {emptyPoolOutcome}=await import('../public/nova/pool-receipt.mjs');
 const {scan,S}=setup();S.stocks=[];
 const missing=await scan();assert.equal(missing.status,'unavailable');assert.equal(missing.count,null);assert.equal(missing.completeForScope,false);
 const outcome=extra=>emptyPoolOutcome({...missing,...extra},'auction',archive);
 assert.match(outcome({status:'computing'}).label,/计算/);assert.equal(outcome({status:'not-run',ran:false}).state,'not-run');
 assert.equal(outcome({status:'expired'}).reason,'expired');
 const m=setup();m.S.stocks[0].pct=3;delete m.S.stocks[2].pct;
 const partial=await m.scan();assert.equal(partial.count,1);assert.equal(partial.items[0].code,'000001');
 assert.equal(partial.completeForScope,false);assert.match(partial.note,/已确认候选 1/);
});
