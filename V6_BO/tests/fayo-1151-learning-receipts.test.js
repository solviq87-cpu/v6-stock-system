'use strict';
// #168 FN099 EV09 STR08. A late outcome receipt may mature later, but a
// late observation cannot be backdated into a predictive sample.
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),vm=require('node:vm');
const L=require('../src/core/learning-outcome-integrity');
const {createModelValidator}=require('../src/core/learning-model-source');
const day='2026-11-09',next='2026-11-10',code='600000';
const stamp=(day,t)=>Date.parse(day+'T'+t+':00+08:00');
const ts=stamp(day,'09:25'),receipt=stamp(next,'15:20'),now=stamp('2026-11-11','16:00');
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
const meta=(r,path)=>path?path.split('.').reduce((a,k)=>a[k]??={},r):r;
const bar=date=>({date,code,pct:0,open:10,high:11,low:9,close:10,volume:1e5});
const history=()=>({code,src:'tx',frequency:'1d',adjust:'unadjusted',receivedAt:receipt,rows:[bar(day),bar(next)]});
function sample(same){
 const target=same?day:next;
 const result={date:target,hit:false,limitUp:false,nextPct:0,maxGain:0,closeGain:0,openGap:0,
  integrity:{version:'calendar-final-ohlcv-v1',targetDate:target}};
 const signal={code,type:same?'auczt':'trend',ts,price:10,date:day,[same?'resolved':'nd']:result};
 return {signal,result};
}
test('auction and next-session reviews preserve losses, zeroes, original quality classes and later outcomes',()=>{
 for(const same of [true,false]){
  for(const quality of ['strong','ok','fake','miss']){
   const {signal,result}=sample(same);result.quality=quality;
   assert.equal(L.hasOutcome(signal,now),true);
   delete signal.ts;assert.equal(L.hasOutcome(signal,now),true);
  }
  for(const layer of layers){
   const {signal,result}=sample(same);
   meta(result,layer).publishedAt=now;
   meta(signal,layer).firstKnownAt=ts;
   meta(signal,layer).expiresAt=ts;
   assert.equal(L.outcomeWindow(signal,same,now-1),'pending');
   assert.equal(L.outcomeWindow(signal,same,now),'matured');
   meta(result.integrity,layer).withdrawn=true;
   const original=structuredClone(signal);
   assert.equal(L.statusCategory(signal,now),'invalid');assert.deepEqual(signal,original);
   for(const key of ['firstKnownAt','firstObservedAt','publishedAt']){
    const {signal:late}=sample(same);
    meta(late,layer)[key]=stamp(same?day:next,'15:31');
    assert.equal(L.hasOutcome(late,now),false);
    delete late.ts;assert.equal(L.hasOutcome(late,now),false);
   }
  }
 }
 const a=sample(true).signal;a.ts=stamp(day,'15:31');
 assert.equal(L.statusCategory(a,now),'posthoc');assert.equal(L.hasOutcome(a,now),false);
 const b=sample(false).signal;b.ts=stamp(day,'15:40');b.type='yier';
 assert.equal(L.statusCategory(b,now),'matured');
 b.hist=true;b.ts=now;assert.equal(L.statusCategory(b,now),'backtest');
});
test('raw K, envelope and training windows use the captured receipt, not the latest retry',()=>{
 const {signal}=sample(false);
 for(const layer of layers)for(const kind of ['envelope','bar']){
  const k=history(),source=kind==='envelope'?k:k.rows[1];
  const receiptMeta=meta(source,layer);
  Object.assign(receiptMeta,{publishedAt:receipt,knownAt:receipt,validUntil:receipt});
  assert.ok(L.usableBars(signal,k,now));
  assert.equal(L.usableFollowingBar(signal,k,now),k.rows[1]);
  assert.equal(L.trainingBar(k.rows[1],code,receipt),true);
  for(const fault of [{publishedAt:receipt+1},{firstKnownAt:receipt+1},{validUntil:receipt-1},
   {withdrawn:true},{conflict:true},{symbol:'600001'},{quoteRevokedAt:receipt}]){
   const copy=structuredClone(k);
   Object.assign(meta(kind==='envelope'?copy:copy.rows[1],layer),fault);
   assert.equal(L.usableBars(signal,copy,now),null,String(layer));
   assert.equal(L.usableFollowingBar(signal,copy,now),null);
   if(kind==='bar')assert.equal(L.trainingBar(copy.rows[1],code,receipt),false);
   else assert.equal(L.trainingSource(copy,code,now),false);
   assert.equal(L.usableSameDayBar(signal,copy,now)!=null,kind==='bar');
  }
 }
});
test('the original descriptive resolver cannot store a withdrawn, future, duplicate or wrong-session bar',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const block=src.slice(src.indexOf('function resolveWithKline('),src.indexOf('// ⚠️ 口径分离'));
 class Clock extends Date{static now(){return now;}getHours(){return 16;}getMinutes(){return 0;}}
 const run=vm.runInNewContext(block+'\nresolveWithKline',{Date:Clock,LearningIntegrity:L,A:{isLimitUp:()=>false},
  HIT_THR:3,normDate:d=>String(d).replaceAll('-','')});
 for(const same of [true,false]){
  const k=history();if(!same)k.rows.shift();
  const s=sample(false).signal;
  assert.equal(run(s,k),true);assert.equal(s.resolved.date,(same?day:next).replaceAll('-',''));
  assert.equal(s.resolved.integrity.receivedAt,receipt);
  for(const edit of [r=>r.feed={quality:{withdrawn:true}},r=>r.sourceReceipt={publishedAt:receipt+1},
    r=>r.rows[0].sourceReceipt={quality:{symbol:'600002'}},r=>r.rows.push({...r.rows[0]})]){
   const bad=structuredClone(k),signal=sample(false).signal;
   edit(bad);assert.equal(run(signal,bad),false);assert.equal(signal.resolved,undefined);
  }
 }
 const gap=history();gap.rows=[bar('2026-11-11')];
 assert.equal(run(sample(false).signal,gap),false);
});
test('model provenance never moves ahead of the original model and keeps the legacy shape file readable',()=>{
 const check=model=>createModelValidator([])(model,1,['zt','hit']);
 const model={ver:1,updatedAt:receipt,days:{},prog:{},stat:{},n:0,zt:0,hit:0,baseZt:0,baseHit:0};
 assert.equal(check(model),model);
 for(const path of [...layers,'provenance','provenance.quality']){
  const copy=structuredClone(model),r=meta(copy,path);
  Object.assign(r,{publishedAt:receipt,knownAt:receipt});
  assert.equal(check(copy),copy);
  for(const fault of [{publishedAt:receipt+1},{firstKnownAt:receipt+1},{withdrawn:true},{conflict:true},{expiresAt:receipt-1}]){
   const bad=structuredClone(copy);Object.assign(meta(bad,path),fault);
   assert.throws(()=>check(bad),/停写/);
  }
 }
});
test('a failed journal receipt stays outside same-day, following, review and inherited learning counts',()=>{
 for(const same of [true,false])for(const layer of layers){
  const {signal}=sample(same),k=history();
  const source=meta(signal,layer);
  assert.equal(L.hasOutcome(signal,now),true);
  source.evidenceArchiveStatus='archived';
  assert.equal(L.hasOutcome(signal,now),true);
  assert.ok(L.usableSameDayBar(signal,k,now));
  assert.ok(L.usableFollowingBar(signal,k,now));
  assert.ok(L.usableBars(signal,k,now));
  const successor=structuredClone(signal);
  source.evidenceArchiveStatus='unavailable';
  const before=structuredClone(signal);
  assert.equal(L.usableSameDayBar(signal,k,now),null);
  assert.equal(L.usableFollowingBar(signal,k,now),null);
  assert.equal(L.usableBars(signal,k,now),null);
  assert.equal(L.hasOutcome(signal,now),false);
  assert.equal(L.outcomeWindow(signal,same,now),'invalid');
  assert.equal(L.statusCategory(signal,now),'void');
  const {counts}=L.status([signal,successor],null,now);
  assert.equal(counts.total,2);assert.equal(counts.live,1);
  assert.equal(counts.void,1);assert.equal(counts.matured,1);
  assert.deepEqual(signal,before);
  delete signal.nd;delete signal.resolved;
  assert.equal(L.dueForDeepReview(signal,now),false);
  assert.equal(L.statusCategory(signal,now),'void');
 }
});
