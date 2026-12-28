'use strict';
// C03 / POOL22. Controlled inputs exercise the real quote-review branch.
// No claim about a natural market occurrence, paid feeds or trading authority.
const test=require('node:test');
const assert=require('node:assert/strict');
const {submitted,openHost,now,day,at,finishedAt,priorDay}=require('./helpers/shortline-published-zero.cjs');
async function clients(){
 const {shortlineScope,shortlineExpiry,emptyPoolOutcome,verifiedEmptyPool}=await import('../public/nova/pool-receipt.mjs');
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const panel=(d,t=now,role='edit',expectDay=day)=>poolBoard({'/api/shortline':d},role,{now:t,expectDay}).find(p=>p.id==='shortline');
 const archive={state:'live',day};
 return {shortlineScope,shortlineExpiry,panel,
  outcome:(d,t=now,a=archive)=>emptyPoolOutcome(d,'shortline',a,t),
  empty:(d,t=now,a=archive)=>verifiedEmptyPool(d,'shortline',a,t)};
}

test('same published candidates have three admitted, one unresolved or a bounded verified zero across both readers',async()=>{
 const {shortlineScope,shortlineExpiry,panel,outcome,empty}=await clients();
 const f=submitted([1,2,1]),accepted=f.read();
 assert.deepEqual(f.stocks.map(q=>q.mktCap/1e8),[29,200,500]);
 assert.deepEqual(accepted.candidates.map(r=>r.code),f.stocks.map(q=>q.code));
 assert.equal(panel(accepted).count,3);assert.equal(empty(accepted),false);
 const ranked=submitted(Array(12).fill(1)).read();
 assert.equal(panel(ranked).count,10);assert.equal(panel(ranked).meta.reportedCount,12);
 assert.equal(panel(ranked).meta.totalScanned,12);assert.equal(panel(ranked).meta.truncated,2);
 assert.match(shortlineScope(ranked),/另有 2 条未展示/);
 const partial=submitted([3,4,3]).read();
 assert.deepEqual([partial.screening.excluded,partial.screening.unjudged],[2,1]);
 assert.equal(panel(partial).count,null);assert.equal(empty(partial),false);
 assert.equal(outcome(partial).state,'unjudged');
 const z=submitted();z.stocks[1].feed={quality:{validUntil:now+60}};
 const d=z.read();
 assert.equal(d.scope,'shortline-published-candidates');
 assert.equal(d.zeroHitsVerified,true);assert.equal(d.completeForScope,true);
 assert.deepEqual([d.ran,d.judged,d.totalScanned,d.count,d.liveCertified,d.canTrade,d.canNotify],[true,true,3,0,false,false,false]);
 assert.deepEqual(d.candidates,[]);
 assert.deepEqual(d.screening.heightExclusions.map(x=>[x.originalRank,x.code,x.boards,x.receivedAt,x.evidenceAt]),
  z.stocks.map((q,i)=>[i+1,q.code,3,q.receivedAt,finishedAt]));
 assert.match(shortlineScope(d),/送评 3 条.*符合 0 条.*排除 3 条.*未判定 0 条.*亢奋期高位排除 3 条/);
 assert.equal(shortlineExpiry(d,now).deadline,now+61);
 assert.equal(outcome(d).state,'zero-hit');assert.equal(empty(d,now+60),true);
 assert.deepEqual([panel(d).state,panel(d,now+60).count],['empty',0]);
 assert.equal(panel(d).meta.reportedCount,0);
 assert.match(panel(d).label,/原池送评.*零命中/);
 assert.equal(empty(d,now+61),false);assert.equal(panel(d,now+61).count,null);
 assert.equal(outcome(d,now+61).state,'unjudged');
 assert.equal(empty(d,now,{state:'historical',day}),false);
 assert.equal(empty(d,now,{state:'same-session',day}),true);
 assert.equal(empty(d,now,{state:'live',day:priorDay}),false);
 assert.equal(panel(d,now,'edit',priorDay).count,null);
 assert.equal(panel(d,now,'view').count,null);
 assert.equal(JSON.stringify(d).includes('never-sent-to-screen'),false);
});

test('neither an empty input list nor incomplete or conflicting original evidence is a completed shortline zero',async()=>{
 const {panel,empty}=await clients();
 for(const edit of [
  f=>f.state.candidatePool=[],f=>f.receipt.published--,f=>f.receipt.scanEvidence.funnelReconciled=false,
  f=>f.receipt.evidenceMissing=1,f=>f.receipt.scanEvidence.quality={withdrawn:true},
  f=>f.pool[0].boardRiskEvidence={...f.pool[0].boardRiskEvidence,reviewedAt:finishedAt+1},
  f=>f.stocks[0].boardRiskEvidence={revoked:true},
  f=>f.stocks[0].boardRiskEvidence={code:'600000',maximumKnownConsecutive:4},
  f=>f.stocks[0].boardRiskEvidence={code:'600000',sourceReceipt:{withdrawn:true}},
  f=>f.stocks[0].boardRiskEvidence={code:'600000',reviewedAt:at+1},
  f=>f.pool[0].feed={quality:{sourceObservedAt:finishedAt+1}},
  f=>f.receipt.sourceReceipt={sourceObservedAt:finishedAt+1},
  f=>f.stocks[0].sourceObservedAt=at+1,
  f=>f.pool[0].boardRiskEvidence={...f.pool[0].boardRiskEvidence,evidence:[{...f.pool[0].boardRiskEvidence.evidence[0],code:'600001'}]},
  f=>f.prior.sha256='missing',f=>f.prior.source=f.seal.source='',f=>f.prior.scope=f.seal.scope='',
  f=>f.prior.withdrawn=true,f=>f.prior.knownAt=now+1,
  f=>f.seal.records[0].symbol=600000,f=>f.seal.records[0].lastSealTime='00:00:00',
  f=>f.seal.records[0].firstSealTime='14:00:00',f=>f.seal.records[0].lastSealTime='12:01:00',
  f=>f.seal.records[0].feed={quality:{sourceObservedAt:now}},
  f=>f.seal.batchId='different',f=>f.stocks[1].code=f.stocks[0].code,
  f=>f.pool[1].code=f.pool[0].code
 ]){
  const f=submitted();f.packet.pool.batchId='test-current-book';edit(f);
  const d=f.read();
  assert.notEqual(d.zeroHitsVerified,true,String(edit));
  assert.equal(empty(d),false,String(edit));assert.equal(panel(d).count,null,String(edit));
 }
});

test('both clients refuse to convert stale, contradictory or alternate inputs to an empty or a positive pool',async()=>{
 const {panel,outcome,empty}=await clients();
 for(const edit of [
  d=>delete d.screening,d=>delete d.screening.heightExclusions,d=>d.screening.heightExclusions.pop(),
  d=>d.screening.heightExclusions[0].code='600001',d=>d.screening.heightExclusions[0].boards=2,
  d=>d.screening.heightExclusions[1].originalRank=1,d=>d.screening.heightExclusions[0].evidenceAt++,
  d=>d.screening.heightExclusions[0].quoteAt=at+1,d=>d.screening.heightExclusions[0].quality={withdrawn:true},
  d=>d.screening.heightExclusions[0].validUntil--,d=>d.screening.heightExclusions[0].feed={sourceObservedAt:now+1},
  d=>d.screening.heightExclusions[0].canNotify=true,d=>d.screening.reasons={height:2,board:1},
  d=>d.screening.heightExclusions[0].feedStatus='withdrawn',
  d=>d.screening.heightExclusions[0].sourceReceipt={quality:{riskBlocked:true}},
  d=>d.screening.heightExclusions[0].quality={tradeStatus:'halted'},d=>d.screening.bound='false',
  d=>d.evidence.priorKnownAt=now+1,d=>d.evidence.archiveHash='',d=>d.evidence.priorDay=day,
  d=>d.evidence.priorCount++,d=>d.evidence.continued.push('600000'),d=>d.evidence.receivedAt=now+1,
  d=>d.evidence.quality={withdrawn:true},d=>d.evidence.knownAt=now+1,d=>d.evidence.scope='',
  d=>d.evidence.source='elsewhere',d=>d.evidence=null,d=>d.cycle.stage='冰点期',d=>d.cycle.stage=null,
  d=>d.strongPositiveRate=0,d=>d.cycle.quality={revoked:true},
  d=>d.scope='market',d=>d.totalScanned++,d=>d.count++,d=>d.ran=false,
  d=>d.judged=false,d=>d.completeForScope=false,d=>d.zeroHitsVerified=false,d=>d.pending=true,
  d=>d.snapshotRetained=true,d=>d.isSnapshot=true,d=>d.marketFrozen=true,d=>d.quality={partial:true},
  d=>d.unjudged=1,d=>d.reportedHits=1,d=>d.missingInputs=1,d=>d.scanCoverage={unresolved:1},
  d=>d.evidence.status='incomplete',d=>d.cycle.feed={quality:{status:'pending'}},
  d=>d.nextCursor='later',d=>d.hasMore=true,d=>d.rows=[{code:'600009'}],d=>d.items=[],
  d=>d.snapshotDay=priorDay.replaceAll('-',''),d=>d.screening.finishedAt++,
  d=>d.evidence.sourceReceipt={quality:{expiresAt:now-1}},d=>d.screening.revoked=true
 ]){
  const d=submitted().read();edit(d);
  assert.equal(panel(d).count,null,String(edit));
  assert.equal(empty(d),false,String(edit));assert.equal(outcome(d).state,'unjudged',String(edit));
 }
});

test('closing cards never substitute the archived cycle for a live inclusion count',async()=>{
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 for(const record of [submitted().read(),submitted([1,2,1]).read()]){
  const state={marketClock:{day},closeSession:{tradeDate:day,cards:{shortline:record}}};
  const item=poolBoard({'/api/state':state},'edit',{now,expectDay:day}).find(p=>p.id==='shortline');
  assert.equal(item.state,'stale');assert.equal(item.count,null);assert.equal(item.rows,null);
 }
});

test('only the original ten-row cap can account for the remaining qualified ranks',async()=>{
 const {panel,shortlineExpiry}=await clients();
 const f=submitted(Array(12).fill(1)),d=f.read();
 assert.deepEqual(d.screening.omittedRanks,[11,12]);
 const before=JSON.stringify(d);
 Object.freeze(d.screening);Object.freeze(d);
 assert.equal(panel(d).count,10);assert.equal(panel(d).meta.truncated,2);
 assert.equal(JSON.stringify(d),before);
 const mixed=submitted(Array(15).fill(1));
 mixed.pool[1].riskBlocked=true;mixed.pool[11].riskBlocked=true;mixed.pool[13].riskBlocked=true;
 const m=mixed.read();
 assert.equal(panel(m).count,10);assert.equal(panel(m).meta.unjudged,3);
 assert.deepEqual(m.screening.omittedRanks,[13,15]);assert.equal(panel(m).meta.reportedCount,12);
 for(const edit of [
  x=>delete x.screening.omittedRanks,x=>x.screening.omittedRanks=[11],
  x=>x.screening.omittedRanks=[11,11],x=>x.screening.omittedRanks=[10,11],
  x=>x.screening.omittedRanks=[11,13],x=>x.screening.omittedRanks.reverse(),
  x=>x.screening.truncated=1,x=>x.screening.truncated='2',x=>x.screening.qualified=10,
  x=>x.screening.submitted=13,x=>x.candidates.pop(),x=>x.candidates[9].originalRank=11,
  x=>x.screening.reasons=undefined,x=>x.screening.finishedAt++,
  x=>x.candidates[0].quality={withdrawn:true},x=>x.candidates[0].revoked=true
 ]){
  const r=f.read();edit(r);
  assert.equal(panel(r).count,null,String(edit));assert.throws(()=>shortlineExpiry(r,now),String(edit));
 }
 for(const edit of [
  x=>x.truncated=true,x=>x.screening.isTruncated=true,x=>x.screening.quality={truncated:true},
  x=>x.screening.omittedQualifiedRows={revoked:true},x=>x.screening.feed={quality:{truncated:1}},
  x=>x.sourceReceipt={truncated:2},x=>x.coverage={isTruncated:true},x=>x.screening.sourceReceipt={truncated:true},
  x=>Object.defineProperty(x,'truncated',{value:1,enumerable:false}),
  x=>Object.defineProperty(x.screening,'isTruncated',{value:1,enumerable:false}),
  x=>x.screening=Object.assign(Object.create({isTruncated:true}),x.screening)
 ]){
  const r=f.read();edit(r);assert.equal(panel(r).count,null,String(edit));
 }
});

test('editor reads the original bounded empty through a local HTTP response and a viewer cannot read its fields',async t=>{
 const {panel,empty}=await clients();
 const f=submitted(),host=await openHost(f);t.after(()=>host.close());
 const denied=await host.request('/api/shortline','GET',null,host.viewerToken);
 assert.equal(denied.status,403);
 const {status,body}=await host.request('/api/shortline');
 assert.equal(status,200);assert.deepEqual(body.screening,f.read().screening);
 assert.equal(body.zeroHitsVerified,true);assert.equal(empty(body),true);
 assert.equal(panel(body).count,0);
});
