'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=x=>require(path.resolve('src/core',x));
const {captureProducerPublication,freezeProducerPublication}=req('pick-producer-freeze');
const {dailyReview}=req('daily-pick-review');
const {readResearchCalendar}=req('research-calendar-source');
const {digest,readEvents}=req('research-workspace-store');
const {horizons}=req('pick-review-horizons');
const read=f=>fs.readFileSync(f);
const sha=f=>crypto.createHash('sha256').update(read(f)).digest('hex');
const archived='../docs/validation/fayo-1151-browser/10584ca5/pick-review.json';
const evidence=JSON.parse(read(archived));
assert.equal(evidence.day,'2026-12-25');
const day=evidence.day;
const annual=['config/research-calendar-2026.json','config/research-calendar-2027.json'];
const annualData=JSON.parse(read(annual[1]));
const observed=annualData.firstObservedAt;
const before=Date.parse(day+'T15:05:00+08:00'),after=Date.parse(day+'T17:05:00+08:00'),asOf=Date.parse('2026-12-27T04:12:00Z');
assert.ok(before<Date.parse(observed)&&after>Date.parse(observed)&&after<asOf&&asOf<=Date.now());
const sources=Object.fromEntries([...annual,archived,...['research-calendar-source','pick-producer-freeze','pick-review-horizons','daily-pick-review']
 .map(x=>'src/core/'+x+'.js')].map(f=>[f,sha(f)]));
const reference=Object.values(evidence.producers);
assert.deepEqual(reference,[{producer:'yier',count:6},{producer:'lianban',count:2}]);
const targets=at=>{
 const data=readResearchCalendar({asOf:at});assert.equal(data.status,'available');
 const days=data.tradeDates.filter(d=>d>day);
 return horizons.map(daysAhead=>({days:daysAhead,target:days[daysAhead-1]||null}));
};
const result={sha:process.env.AUDIT_SHA,node:process.version,sources,
 scope:'The historical source gives an aggregate and hashes, without editable tasks. Eight synthetic rows exercise the original registration and later access paths in disposable archives. Recomputed targets do not alter any original task ID, clock, weight or ledger. No forward window collector.',
 timePrecision:'As recorded by source files. Test controls are 15:05 and 17:05 China time, not the publication times of the original 8 signals.',
 asOf:new Date(asOf).toISOString(),observed2027:observed,
   sourceLimits:{sourceAuthenticated:annualData.sourceAuthenticated,verifiedExternal:annualData.verifiedExternal,
    tradeEligible:annualData.tradeEligible,runtimeEligible:annualData.runtimeEligible,
    sources:annualData.sourceEvidence.map(x=>({id:x.documentId,publicationDate:x.sourcePublicationDate,type:x.sourceType,rawHash:x.rawHash}))},
 original:{base:evidence.baseVersion,centralStatus:evidence.centralStatus,centralFreezes:evidence.centralFreezes,independent:reference,windows:evidence.windows},
 atControl:targets(before),availableNow:targets(asOf),outbound:0,collections:0,forwardCounts:0};
assert.deepEqual(result.atControl,evidence.windows.map(({days,target})=>({days,target})));
assert.deepEqual(result.availableNow.map(r=>r.target),['2026-12-28','2026-12-30','2027-01-04','2027-01-11','2027-01-25']);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'review-calendar-'));
function trial(label,capturedAt){
 const root=path.join(tmp,label,'journal'),workspaceRoot=path.join(tmp,label,'market');
 let offset=1;
 for(const {producer,count} of reference){
  const rows=Array.from({length:count},(_,i)=>({code:String(600000+offset+i),name:'隔离'+i,price:10+i,
   canTrade:false,calibrationCertified:false,probKind:'model-estimate',risk:'合成条件',
   researchEvidence:{source:'em',tradeDate:day,receivedAt:before-3600000},
   conditionEvidence:[{id:'original',value:i,threshold:1,updatedAt:before}],
   conditionInputs:[{producer:'original',evaluatedAt:before,values:{risk:{retained:true},score:i}}]}));
  const pub=captureProducerPublication({producer,sourceDay:day,rows,strategyVersion:'isolated-test-rule',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt});
  const evt=freezeProducerPublication(root,pub,{now:capturedAt,authorize:()=>true});
  assert.equal(evt.data.rows.length,count);
  offset+=count;
 }
 const history=()=>digest(readEvents(path.join(root,day)));
 const initial=history();
 const run=now=>dailyReview({root,workspaceRoot,day,now,save:false});
 const old=run(capturedAt),current=run(asOf);
 assert.equal(initial,history());
 for(const item of [old,current]){
  assert.equal(item.rows.length,0);assert.equal(item.counts,null);
  assert.equal(item.producerReview.rows.length,8);
 }
 const compact=r=>r.producerReview.rows.flatMap(row=>row.tasks.map(t=>[t.id,t.days,t.target,t.dueAt,t.status]));
 assert.deepEqual(compact(old),compact(current));
 const tasks=compact(current);
 return {capturedAt:new Date(capturedAt).toISOString(),count:8,allTasks:tasks.length,
   distinctTaskIds:new Set(tasks.map(t=>t[0])).size,verbatimOnReread:true,originalJournalUnchanged:initial===history(),
   horizons:horizons.map(n=>{
    const subset=tasks.filter(t=>t[1]===n);assert.equal(subset.length,8);
    for(const ix of [2,3,4])assert.equal(new Set(subset.map(t=>t[ix])).size,1);
    return {days:n,target:subset[0][2],dueAt:subset[0][3],status:subset[0][4],count:subset.length};
   })};
}
try{
 result.early=trial('early',before);
 result.late=trial('late',after);
 for(const trial of [result.early,result.late])assert.equal(trial.distinctTaskIds,40);
 assert.deepEqual(result.early.horizons.map(t=>t.status),['pending-close','pending-close','calendar-unknown','calendar-unknown','calendar-unknown']);
 assert.ok(result.late.horizons.every((t,i)=>t.status==='pending-close'&&t.target===result.availableNow[i].target));
 const count=(trial,status)=>trial.horizons.reduce((n,x)=>n+(x.status===status?x.count:0),0);
 const summary={earlierPending:count(result.early,'pending-close'),earlierCalendarUnknown:count(result.early,'calendar-unknown'),
   newlyComputableTargets:result.availableNow.filter((r,i)=>r.target&&!result.atControl[i].target).length,
   laterPending:count(result.late,'pending-close'),originalRegistrationsAdded:0};
 assert.equal(summary.earlierCalendarUnknown,24);
 result.summary=summary;
}finally{fs.rmSync(tmp,{force:true,recursive:true})}
console.log(JSON.stringify(result,null,2));
