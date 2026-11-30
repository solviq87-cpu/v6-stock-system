'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Follow=require('../src/core/stock-research-followups');
const Watch=require('../src/core/stock-research-watchlist');
const at=s=>Date.parse(s+'+08:00');
const hashA='a'.repeat(64),hashB='b'.repeat(64);
const created=at('2026-11-02T16:30:00'),due=at('2026-11-03T16:10:00');
function setup(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-lifecycle-cutoff-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 let clock=created;t.mock.method(Date,'now',()=>clock);
 return {root:path.join(base,'private'),set:n=>{clock=n;}};
}
function job(){return {symbol:'600001',provider:'eastmoney',priceBasis:'unadjusted',
 targetDate:'2026-11-03',dueAt:due,hypothesisHash:hashA,calendarHash:hashB,createdAt:created};}
function captured(now,targetDate='2026-11-03'){
 return {status:'captured',history:{provider:'eastmoney',source:'eastmoney',rawHash:hashA,retrievedAt:now},
  stock:{symbol:'600001',provider:'eastmoney',source:'eastmoney',priceBasis:'unadjusted',observedAt:now,
   bars:[{date:targetDate,open:10,high:12,low:9,close:11,volume:100,knownAt:at(targetDate+'T15:11:00')}]},
  observation:{observationHash:hashB,revision:1},priceEventResearch:{status:'research-observation-recorded',revision:1}};
}
const files=root=>fs.readdirSync(root,{recursive:true}).filter(n=>n.endsWith('.json')).map(n=>path.join(root,n));
const bytes=root=>files(root).map(file=>[file,fs.readFileSync(file).toString('base64')]);

test('followup historical cutoff cannot expose a later enqueued intent or a later completion',async t=>{
 const x=setup(t);x.set(created+1000);const scheduled=Follow.scheduleStockResearchFollowup(x.root,job());
 x.set(due);await Follow.processStockResearchFollowups(x.root,{now:due,capture:async()=>captured(due)});
 const before=bytes(x.root);
 assert.equal(Follow.readStockResearchFollowups(x.root,{now:created}).counts.total,0);
 const pending=Follow.readStockResearchFollowups(x.root,{now:due-1});
 assert.equal(pending.counts.pending,1);assert.equal(pending.counts.completed,0);assert.equal(pending.counts.attempts,0);
 assert.equal(pending.pending[0].id,scheduled.id);assert.equal(pending.pending[0].hypothesisHash,hashA);assert.equal(pending.lastSuccess,null);
 const completed=Follow.readStockResearchFollowups(x.root,{now:due});
 assert.equal(completed.counts.completed,1);assert.equal(completed.completed[0].id,scheduled.id);
 assert.deepEqual(bytes(x.root),before,'read projection never rewrites immutable evidence');
});
test('followup historical cutoff retains the known failure and retry before a later success',async t=>{
 const x=setup(t);Follow.scheduleStockResearchFollowup(x.root,job());x.set(due);
 const first=await Follow.processStockResearchFollowups(x.root,{now:due,capture:async()=>({status:'unavailable'})});
 const later=first.results[0].nextAttemptAt;x.set(later);
 await Follow.processStockResearchFollowups(x.root,{now:later,capture:async()=>captured(later)});
 const past=Follow.readStockResearchFollowups(x.root,{now:due});
 assert.equal(past.counts.pending,1);assert.equal(past.counts.attempts,1);assert.equal(past.lastFailure.reason,'SOURCE_UNAVAILABLE');
 assert.equal(past.lastSuccess,null);assert.equal(past.pending[0].nextAttemptAt,later);
 assert.equal(Follow.readStockResearchFollowups(x.root,{now:later}).counts.completed,1);
});
test('a corrupted later followup is still rejected when requesting an older cutoff',async t=>{
 const x=setup(t);Follow.scheduleStockResearchFollowup(x.root,job());x.set(due);
 await Follow.processStockResearchFollowups(x.root,{now:due,capture:async()=>captured(due)});
 const file=files(x.root).find(f=>f.includes(path.sep+'attempts'+path.sep)),record=JSON.parse(fs.readFileSync(file));
 record.proof.bar.close=999;fs.writeFileSync(file,JSON.stringify(record));
 assert.throws(()=>Follow.readStockResearchFollowups(x.root,{now:created}),/校验/);
});

const watchRegistered=at('2026-11-02T11:00:00'),watchDue=at('2026-11-02T16:10:00'),watchExpiry=at('2026-11-03T09:30:00');
const calendar=()=>({status:'available',tradeDates:['2026-11-02','2026-11-03','2026-11-04'],metadata:{sha256:hashB}});
function register(x){x.set(watchRegistered);return Watch.registerResearchWatch(x.root,{symbol:'600001',provider:'eastmoney',registeredAt:watchRegistered});}
test('an unfinished watch session expires at its frozen next-open boundary without disappearing or changing history',async t=>{
 const x=setup(t),original=register(x);x.set(watchDue);
 const attempt=await Watch.processResearchWatchlist(x.root,{now:watchDue,readCalendar:calendar,capture:async()=>({status:'unavailable'})});
 const before=bytes(x.root);x.set(watchExpiry);
 const prior=Watch.readResearchWatchlist(x.root,{now:watchExpiry-1}),current=Watch.readResearchWatchlist(x.root,{now:watchExpiry});
 assert.equal(prior.counts.pending,1);assert.equal(prior.counts.expired,0);
 assert.equal(current.counts.pending,0);assert.equal(current.counts.expired,1);assert.equal(current.counts.sessions,1);
 assert.equal(current.expired[0].id,attempt.results[0].id);assert.equal(current.expired[0].watchId,original.id);
 assert.equal(current.expired[0].recordHash,attempt.results[0].recordHash);assert.equal(current.expired[0].status,'pending','the signed receipt remains unchanged');
 assert.equal(current.expired[0].lifecycle.status,'expired');assert.equal(current.expired[0].lifecycle.expiredAt,watchExpiry);
 assert.equal(current.counts.sessions,current.counts.pending+current.counts.completed+current.counts.unknown+current.counts.expired);
 let calls=0;assert.equal((await Watch.processResearchWatchlist(x.root,{now:watchExpiry,readCalendar:calendar,capture:async()=>{calls++;return captured(watchExpiry);}})).processed,0);
 assert.equal(calls,0);assert.deepEqual(bytes(x.root),before);
});
test('watch cutoff excludes future registration and later results but preserves earlier failed attempt',async t=>{
 const x=setup(t);register(x);x.set(watchDue);
 const first=await Watch.processResearchWatchlist(x.root,{now:watchDue,readCalendar:calendar,capture:async()=>({status:'unavailable'})});
 const later=first.results[0].nextAttemptAt;x.set(later);
 await Watch.processResearchWatchlist(x.root,{now:later,readCalendar:calendar,capture:async()=>captured(later,'2026-11-02')});
 assert.equal(Watch.readResearchWatchlist(x.root,{now:watchRegistered-1}).counts.watches,0);
 const prior=Watch.readResearchWatchlist(x.root,{now:watchDue});
 assert.equal(prior.counts.pending,1);assert.equal(prior.counts.attempts,1);assert.equal(prior.counts.completed,0);assert.equal(prior.lastSuccess,null);
 assert.equal(prior.lastFailure.recordHash,first.results[0].recordHash);
 const current=Watch.readResearchWatchlist(x.root,{now:later});assert.equal(current.counts.completed,1);assert.equal(current.counts.attempts,2);
});
test('historical watch reads never suppress corruption in later immutable evidence',async t=>{
 const x=setup(t);register(x);x.set(watchDue);
 await Watch.processResearchWatchlist(x.root,{now:watchDue,readCalendar:calendar,capture:async()=>captured(watchDue,'2026-11-02')});
 const file=files(x.root).find(f=>f.includes(path.sep+'history'+path.sep)),record=JSON.parse(fs.readFileSync(file));
 record.proof.bar.close=999;fs.writeFileSync(file,JSON.stringify(record));
 assert.throws(()=>Watch.readResearchWatchlist(x.root,{now:watchRegistered}),/校验/);
});
