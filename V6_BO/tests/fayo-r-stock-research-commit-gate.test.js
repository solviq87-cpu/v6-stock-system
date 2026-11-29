'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Q=require('../src/core/stock-observation-queue'),F=require('../src/core/stock-research-followups'),W=require('../src/core/stock-research-watchlist');
const t=s=>Date.parse(s+'+08:00'),a='a'.repeat(64),b='b'.repeat(64),created=t('2026-01-05T11:00:00'),now=t('2026-01-06T16:10:00'),calendar=()=>({status:'available',tradeDates:['2026-01-05','2026-01-06','2026-01-09'],metadata:{sha256:a}});
function setup(context,kind){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-commit-gate-'));context.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const original=Date.now;Date.now=()=>created;try{
  if(kind==='queue')Q.enqueueStockObservation(root,{symbol:'600001',decisionAt:created,trigger:'push-attempt'});
  if(kind==='followups')F.scheduleStockResearchFollowup(root,{symbol:'600001',provider:'eastmoney',priceBasis:'unadjusted',targetDate:'2026-01-06',dueAt:now,hypothesisHash:a,calendarHash:b,createdAt:created});
  if(kind==='watch')W.registerResearchWatch(root,{symbol:'600001',provider:'eastmoney',registeredAt:created});
 }finally{Date.now=original;}
 const full=()=>({status:'captured',asOf:now,history:{provider:'eastmoney',source:'eastmoney',rawHash:b,retrievedAt:now},observation:{revision:1,observationHash:a},stock:{symbol:'600001',source:'eastmoney',provider:'eastmoney',priceBasis:'unadjusted',observedAt:now,bars:[{date:'2026-01-06',open:10,high:12,low:9,close:11,volume:100,knownAt:t('2026-01-06T15:11:00')}]},priceEventResearch:{status:'research-observation-recorded',revision:1}});
 return {root,result:full,run:options=>kind==='queue'?Q.processStockObservationQueue(root,{now,...options}):kind==='followups'?F.processStockResearchFollowups(root,{now,...options}):W.processResearchWatchlist(root,{now,readCalendar:calendar,...options}),
  read:()=>kind==='queue'?Q.readStockObservationQueue(root,{now}):kind==='followups'?F.readStockResearchFollowups(root,{now}):W.readResearchWatchlist(root)};
}
for(const kind of ['queue','followups','watch']){
 test('original '+kind+' keeps its authorized successful collection and history',async t=>{
  const f=setup(t,kind);await f.run({authorize:()=>true,capture:async()=>f.result()});assert.equal(f.read().counts.completed,1);assert.equal(f.read().counts.attempts,1);
 });
 for(const permission of ['false','throws'])test('original '+kind+' cannot start or write when explicit authorization '+permission,async t=>{
  const f=setup(t,kind),before=f.read();let calls=0;await f.run({authorize:()=>{if(permission==='throws')throw Error('private authorization failure');return false;},capture:async()=>{calls++;return f.result();}});
  assert.equal(calls,0);assert.deepEqual(f.read(),before);
 });
 test('original '+kind+' cannot acknowledge a capture revoked while awaiting, and fresh authorization can retry',async t=>{
  const f=setup(t,kind),before=f.read();let resolve,allowed=true;const run=f.run({authorize:()=>allowed,capture:()=>new Promise(r=>resolve=r)});
  for(let n=0;n<10&&!resolve;n++)await new Promise(setImmediate);assert.ok(resolve);allowed=false;resolve(f.result());await run;assert.deepEqual(f.read(),before);
  allowed=true;await f.run({authorize:()=>allowed,capture:async()=>f.result()});assert.equal(f.read().counts.completed,1);assert.equal(f.read().counts.attempts,1);
 });
 test('original '+kind+' rechecks after proof projection before publishing an attempt',async t=>{
  const f=setup(t,kind),before=f.read();let allowed=true,projected=false;const result=f.result();
  Object.defineProperty(result,'status',{get(){projected=true;allowed=false;return 'captured';}});
  await f.run({authorize:()=>allowed,capture:async()=>result});assert.equal(projected,true);assert.deepEqual(f.read(),before);
 });
 test('original '+kind+' does not charge a revoked producer rejection as a source failure',async t=>{
  const f=setup(t,kind),before=f.read();let allowed=true;
  await f.run({authorize:()=>allowed,capture:async()=>{allowed=false;throw Error('isolated producer failure');}});assert.deepEqual(f.read(),before);
 });
}
test('original daily watch rechecks after an asynchronous calendar before any capture or attempt',async t=>{
 const f=setup(t,'watch'),before=f.read();let resolve,allowed=true,calls=0;const run=f.run({authorize:()=>allowed,readCalendar:()=>new Promise(r=>resolve=r),capture:async()=>{calls++;return f.result();}});
 assert.ok(resolve);allowed=false;resolve(calendar());await run;assert.equal(calls,0);assert.deepEqual(f.read(),before);
});
test('revocation never rewrites or removes a previously authorized committed receipt',async t=>{
 for(const kind of ['queue','followups','watch']){
  const f=setup(t,kind);await f.run({authorize:()=>true,capture:async()=>f.result()});const before=f.read();assert.equal(before.counts.completed,1);
  await f.run({authorize:()=>false,capture:async()=>{throw Error('must not capture');}});assert.deepEqual(f.read(),before);
 }
});
