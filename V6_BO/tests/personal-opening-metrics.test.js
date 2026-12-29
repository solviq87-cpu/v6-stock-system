'use strict';
// Encoded synthetic envelopes exercise the offline parser only. No request,
// owner evidence, mailbox or installation is used by these tests.
const test=require('node:test'),assert=require('node:assert/strict');
const {summarize}=require('../scripts/personal-opening-metrics.cjs');
const day='2026-12-25',at=t=>Date.parse(day+'T'+t+'+08:00');
const now=at('15:00:00'),code='600007',name='隔离记录';
function page(key,t,{focus=false,elapsed=1000,age=1000,extra={},request=[code]}={}){
 const target='https://push2.eastmoney.com/api/qt/'+(focus?'ulist.np/get?secids='+request.map(c=>'1.'+c).join(','):'clist/get?pn=1')+'&fltt=2';
 const r={f12:code,f13:1,f14:name,f2:10.4,f17:10.4,f3:4,f5:5000,f6:5200000,f18:10,
  f124:(t+elapsed-age)/1000,f8:3,f10:1.2,f21:50e8,f22:.4,...extra};
 const original=Buffer.from(JSON.stringify({rc:0,data:{total:1,diff:[r]}})).toString('base64');
 return {type:focus?'focus':'base',packetHash:key.repeat(64),sample:{target,original,startedAt:t,receivedAt:t+elapsed,
  ...(focus?{requested:request}:{pn:1,last:true,total:1})}};
}
function scan(p,{abnormal=[],duration=500,live=true,move='partial'}={}){
 const {packetHash,sample:{receivedAt,startedAt}}=p;
 const completedAt=receivedAt+duration;
 return {day,packetHash,type:'scan',completedAt,abnormal,roster:1,
  round:{receivedAt,startedAt,pages:1,total:1,received:1,active:live,complete:true,disputed:0},
  pools:[{id:'movement',observed:abnormal.length,status:move},
   {id:startedAt<at('09:30:00')?'auction':'intraday',status:'partial',observed:1}]};
}
test('no evidence remains unknown, including response timeouts, real delivery and movement results',()=>{
 const r=summarize([],day,now);
 assert.deepEqual(summarize([{type:'index'}],day,now),r);
 for(const k of ['auction','continuous','focus','abnormal','delivery'])assert.equal(r[k],null);
 assert.throws(()=>summarize([],day,null));
 assert.equal(summarize([page('f',at('10:00:00'))],'2026-12-26',now).rejected,1);
});
test('same hash binds receipt and publication, distinct session and source clocks, no identifier disclosure',()=>{
 const a=page('a',at('09:25:20'));
 const t=at('09:30:00'),b=page('b',t,{age:17000,elapsed:30000}),c=page('c',t+600000);
 const records=[scan(c),scan(a),a,b,c,scan(b,{duration:2500})];
 const copy=structuredClone(records);
 const r=summarize(records,day,now);
 assert.deepEqual(records,copy);
 assert.equal(r.auction.usableObservations,1);assert.equal(r.auction.processedPoolScans,1);
 assert.equal(r.auction.requestMs.p95Ms,1000);
 const h=r.continuous;
 assert.equal(h.pages,2);assert.equal(h.rosterCompleteRounds,2);
 assert.equal(h.requestMs.p50Ms,1000);assert.equal(h.requestMs.p95Ms,30000);
 assert.equal(h.requestMs.overLimitRatio,.5);assert.equal(h.requestTimeoutRatio,null);
 assert.equal(h.sourceAgeAtReceipt.p95Ms,17000);assert.equal(h.sourceAgeAtReceipt.overLimitRatio,.5);
 assert.equal(h.sourceAgeAtCompletion.p95Ms,19500);
 assert.equal(h.roundStartGap.p50Ms,600000);assert.equal(h.roundStartGap.overLimitRatio,0);
 assert.equal(h.firstPageToScanMs.p95Ms,2500);assert.equal(h.sourceEligible,0);
 assert.equal(h.missingFields.fundsSourceTimestamp,2);
 assert.equal(r.abnormal,null);
 for(const v of [code,name,b.packetHash,b.sample.original,b.sample.target])assert.ok(!JSON.stringify(r).includes(v));
});
test('per-stock focus cadence separates repeated old ticks, abnormal request and first fresh response',()=>{
 const t=at('09:30:00'),b=page('b',t);
 const f=page('c',t+5000,{focus:true,age:6000});
 const g=page('d',t+10000,{focus:true,age:11000});
 const h=page('e',t+22000,{focus:true,request:[code,'600008']});
 const r=summarize([h,scan(b,{abnormal:[code]}),g,b,f],day,now);
 assert.equal(r.focus.perStockRequestGap.samples,2);assert.equal(r.focus.perStockRequestGap.p50Ms,5000);
 assert.equal(r.focus.perStockReceiptGap.p95Ms,12000);assert.equal(r.focus.perStockRequestGap.overLimitRatio,.5);
 assert.equal(r.focus.perStockSourceGap.samples,1);assert.equal(r.focus.unchangedOrOlder,1);
 assert.equal(r.focus.missingRequested,1);assert.equal(r.focus.sourceEligible,0);
 assert.equal(r.abnormal.hitToRequest.p50Ms,3500);assert.equal(r.abnormal.hitToFreshReceipt.p50Ms,21500);
 assert.equal(r.abnormal.hitToFreshReceipt.overLimitRatio,1);assert.equal(r.abnormal.withoutFreshReceipt,0);
 const retained=summarize([b,scan(b,{abnormal:[code],move:'retained'}),f],day,now);
 assert.equal(retained.abnormal,null);
});
test('a rejected response or a stale scan cannot certify processing, zero hits, or the wrong trading window',()=>{
 const t=at('09:30:00'),q=page('a',t,{extra:{f124:null}}),other=page('b',t);
 const fake=page('d',t);fake.sample.original='not-base64';
 const r=summarize([q,scan(other),scan(q,{live:false}),page('c',at('09:29:59')),fake,
  page('e',at('11:45:00')),page('f',at('14:00:00'))],day,t+60000);
 assert.equal(r.rejected,4);assert.equal(r.unpairedScans,2);
 assert.equal(r.continuous.pairedScans,0);assert.equal(r.continuous.firstPageToScanMs,null);
 assert.equal(r.continuous.rejectedRows,1);assert.equal(r.continuous.sourceEligible,null);
 assert.equal(r.abnormal,null);
 const adjusted=page('1',at('09:25:22'),{extra:{f17:10.2}});
 assert.equal(summarize([adjusted],day,now).auction.missingSessionProof,1);
});
