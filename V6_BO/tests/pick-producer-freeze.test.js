'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {captureProducerPublication,freezeProducerPublication}=require('../src/core/pick-producer-freeze');
const {dailyReview,freezeBoard,readPickReviewResearch}=require('../src/core/daily-pick-review');
const store=require('../src/core/research-workspace-store');
const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
const day='2026-11-20',at=Date.parse(day+'T18:45:00+08:00'),next='2026-11-23';
const allowed=()=>true;
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-producer-freeze-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root:path.join(root,'picks'),workspaceRoot:path.join(root,'workspace'),authorize:allowed};}
function rows(count=8,first=600000,date=day,receivedAt=at-5*3600000){return Array.from({length:count},(_,i)=>({code:String(first+i),name:'原研究'+i,price:10+i,
 canTrade:false,calibrationCertified:false,probKind:'model-estimate',risk:'原风险条件',
 researchEvidence:{source:'em',tradeDate:date,receivedAt},
 conditionEvidence:[{id:'original',value:i,threshold:1,updatedAt:at}],conditionInputs:[{producer:'original',evaluatedAt:at,values:{risk:{retained:true},score:i}}]}));}
function publication(producer='yier',list=rows(),capturedAt=at,patch={}){return captureProducerPublication({producer,sourceDay:day,rows:list,strategyVersion:'original-native-rule',ruleFingerprint:'a'.repeat(64),completePublishedList:true,...patch},{capturedAt});}
function write(root,p,now=p.capturedAt){return freezeProducerPublication(root,p,{now,authorize:allowed});}
function receipt(event,verifiedAt=event.recordedAt){return {ok:true,result:{hash:event.hash,key:event.data.key,producer:event.data.producer,day:event.data.day,recordedAt:event.recordedAt,capturedAt:event.data.capturedAt,reused:event.reused===true,verifiedAt,
 sourceRowCount:event.data.sourceRowCount,taskIds:event.data.rows.flatMap(r=>r.tasks.map(t=>t.id))}};}
const turn=()=>new Promise(setImmediate);
test('a conflicting reimport cannot replace, withdraw, or become an idempotent reply to a valid publication',t=>{
 const cfg=setup(t),dir=path.join(cfg.root,day),list=rows(2);
 const first=write(cfg.root,publication('yier',list,at));
 const other=write(cfg.root,publication('lianban',rows(1,600002),at+1));
 const replacement=publication('yier',list.slice(1),at+2);
 const original=write(path.join(cfg.root,'source'),replacement);
 const bad=structuredClone(original.data);
 bad.rows[0].raw.price=9;
 const imported=store.appendEvent(dir,'diagnostic',bad,{now:at+2,requestId:'conflicting_import'});
 const previous=store.readEvents(dir);
 const before=dailyReview({...cfg,day,now:at+3}).producerReview;
 assert.equal(before.unverifiedPublications,1);
 assert.deepEqual(before.sourceHashes,[first.hash,other.hash]);
 assert.equal(before.producerCounts.yier.currentSelected,2);
 assert.equal(before.producerCounts.yier.withdrawn,0);
 assert.equal(before.producerCounts.lianban.currentSelected,1);
 const good=write(cfg.root,replacement,at+3);
 assert.equal(good.reused,false);
 assert.notEqual(good.hash,imported.hash);
 assert.equal(good.data.withdrawn[0].from,first.hash);
 assert.equal(good.data.withdrawn[0].code,'600000');
 assert.deepEqual(store.readEvents(dir).slice(0,3),previous);
 const after=dailyReview({...cfg,day,now:at+4}).producerReview;
 assert.equal(after.producerCounts.yier.withdrawn,1);
 assert.equal(after.producerCounts.yier.currentSelected,1);
 assert.equal(after.producerCounts.lianban.currentSelected,1);
 assert.equal(write(cfg.root,replacement,at+4).hash,good.hash);
 const delayed=write(cfg.root,publication('yier',list,at+1),at+5);
 assert.equal(delayed.data.outOfOrder,true);
 assert.equal(delayed.data.completePublishedList,false);
 assert.deepEqual(delayed.data.withdrawn,[]);
 const late=dailyReview({...cfg,day,now:at+6}).producerReview;
 assert.equal(late.producerCounts.yier.withdrawn,1);
 assert.equal(late.producerCounts.yier.currentSelected,1);
 assert.equal(late.producerCounts.lianban.currentSelected,1);
});
test('a later publication of the same delayed inputs can replace the list without a second set of review windows',t=>{
 const cfg=setup(t),first=write(cfg.root,publication('yier',rows(1),at+20));
 const repeat=stamp=>publication('yier',rows(1,600001),stamp);
 const delayed=write(cfg.root,repeat(at+15),at+21);
 assert.equal(delayed.data.outOfOrder,true);
 assert.equal(write(cfg.root,repeat(at+15),at+22).hash,delayed.hash);
 const later=write(cfg.root,repeat(at+30));
 assert.equal(later.reused,false);
 assert.equal(later.data.key,delayed.data.key);
 assert.equal(later.data.completePublishedList,true);
 assert.equal(later.data.withdrawn[0].from,first.hash);
 assert.equal(write(cfg.root,repeat(at+30),at+31).hash,later.hash);
 const view=dailyReview({...cfg,day,now:at+32}).producerReview;
 assert.equal(view.freezeCount,3);
 assert.equal(view.taskCount,10);
 assert.equal(view.rows.find(r=>r.code==='600000').currentStatus,'withdrawn');
 const selected=view.rows.find(r=>r.code==='600001');
 assert.equal(selected.currentStatus,'selected');
 assert.equal(selected.firstFreezeHash,delayed.hash);
 assert.deepEqual(selected.tasks.map(t=>t.id),delayed.data.rows[0].tasks.map(t=>t.id));
});
test('every window remains bound to its captured issuer, target, horizon, status and calendar',t=>{
 const cfg=setup(t),frozen=write(cfg.root,publication('yier',rows(1),at));
 const {reviewProducerPublications}=require('../src/core/pick-producer-freeze');
 const inspect=event=>reviewProducerPublications({...cfg,events:[event],day,now:at+1});
 for(const change of [
  r=>r.registration.originalOrdinal++,r=>r.registration.capturedAt++,r=>r.registration.registeredAt++,
  r=>r.registration.prospective=false,r=>r.registration.calendarHash='0'.repeat(64),
  r=>r.tasks.pop(),r=>r.tasks.reverse(),r=>r.tasks[0].id='a'.repeat(64),r=>r.tasks[0].days++,
  r=>r.tasks[0].target='2026-11-24',r=>r.tasks[0].dueAt++,r=>r.tasks[0].status='observed',
  r=>r.tasks[0].code='600001',r=>r.tasks[0].observation={changePct:100},
  r=>r.tasks[0].producer='trend-pool',r=>r.tasks[1]={...r.tasks[0]}
 ]){
  const copy=structuredClone(frozen);
  change(copy.data.rows[0]);
  const view=inspect(copy);
  assert.equal(view.unverifiedPublications,1,String(change));
  assert.equal(view.taskCount,0);
  assert.equal(view.producerCounts.yier.selected,0);
 }
 assert.equal(inspect(frozen).taskCount,5);
});
test('same signal under conflicting original rule fingerprints remains unverified for producer evaluation',t=>{
 const cfg=setup(t),first=publication('yier',rows(1));
 write(cfg.root,first);
 write(cfg.root,publication('yier',rows(1),at+1000,{ruleFingerprint:'b'.repeat(64)}));
 const result=dailyReview({...cfg,day,now:at+2000});
 assert.equal(result.producerReview.rows.length,1,'preserve original signal identity');
 assert.equal(result.producerReview.rows[0].ruleFingerprintConflict,true);
 assert.equal(result.producerReview.rows[0].ruleFingerprint,'a'.repeat(64));
 const research=readPickReviewResearch({...cfg,day,now:at+2000});
 assert.equal(research.producerStrategyEvaluation.invalidOriginalRows,1);
 assert.ok(research.producerStrategyEvaluation.groups.every(g=>g.versionVerified===false&&g.observed===0));
});

test('every original producer horizon consumes compatible frozen history, retaining negative outcomes and original identity',async t=>{
 const cfg=setup(t),originDay='2026-10-23',originAt=Date.parse(originDay+'T18:45:00+08:00'),quoteAt=originAt-1000;
 cfg.calendarFile=path.join(path.dirname(cfg.root),'synthetic-calendar.json');
 const sessions=require('../config/research-calendar-2026.json').sessions;
 fs.writeFileSync(cfg.calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-test-calendar-not-official',
  from:'2026-01-01',to:'2026-12-31',sessions,observedAt:'2026-01-01T00:00:00Z'}));
 const raw={code:'600000',name:'synthetic original',price:10,quoteSource:'tencent',tradeDate:originDay,
  quoteAt,receivedAt:quoteAt+1,priceBasis:'unadjusted',canTrade:false,calibrationCertified:false};
 const frozen=freezeProducerPublication(cfg.root,publication('candidate-pool',[raw],originAt,{sourceDay:originDay}),
  {now:originAt,authorize:allowed,calendarFile:cfg.calendarFile});
 const targets=frozen.data.rows[0].tasks.map(task=>task.target),last=targets.at(-1),now=Date.parse(last+'T16:10:00+08:00');
 const early=dailyReview({...cfg,day:originDay,now:Date.parse(targets[0]+'T15:09:00+08:00'),save:false});
 assert.equal(early.producerReview.rows[0].tasks[0].status,'pending-close');
 const missing=dailyReview({...cfg,day:originDay,now:now+1000,save:true});
 assert.deepEqual(missing.producerReview.needed,[{symbol:raw.code,provider:'tencent',target:targets[0]}]);
 const dates=require('../src/core/research-calendar-source').readResearchCalendar({asOf:now,symbol:raw.code,calendarFile:cfg.calendarFile}).tradeDates.filter(d=>d>originDay&&d<=last);
 for(const [i,target] of targets.entries()){
  const receiptAt=Date.parse(target+'T16:10:00+08:00');
  const bars=dates.filter(d=>d<=target).map(date=>({date,open:10,high:11,low:9,close:9.5,volume:1000,
   knownAt:Date.parse(date+'T15:20:00+08:00'),corporateAction:false,corporateActionKnownAt:receiptAt-4000}));
  store.appendEvent(cfg.workspaceRoot,'analysis',{asOf:receiptAt-2000,symbol:raw.code,provider:'tencent',
   observationHash:String(i+1).repeat(64),priceBasis:'unadjusted',bars},{requestId:'producer_observation_'+i,now:receiptAt});
 }
 const before=store.readEvents(path.join(cfg.root,originDay)).find(e=>e.hash===frozen.hash);
 const result=dailyReview({...cfg,day:originDay,now:now+1000,save:true});
 const row=result.producerReview.rows[0];
 assert.deepEqual(row.tasks.map(task=>task.id),frozen.data.rows[0].tasks.map(task=>task.id));
 assert.equal(row.firstFreezeHash,frozen.hash);assert.equal(row.price,10);
 for(const task of row.tasks){assert.equal(task.status,'observed');assert.ok(Math.abs(task.changePct+5)<1e-8);assert.equal(task.netReturn,null);}
 assert.equal(result.producerReview.performanceCertified,false);
 const originalRead=store.readEvents,reads=new Map();
 let unavailable=true;
 const probe=t.mock.method(store,'readEvents',(file,options)=>{
  reads.set(file,(reads.get(file)||0)+1);
  if(file===cfg.workspaceRoot&&unavailable)throw Error('workspace unavailable');
  return originalRead(file,options);
 });
 const request=()=>readPickReviewResearch({...cfg,day:originDay,now:now+1000});
 assert.equal(request().producerReview.historyStatus,'unavailable');
 assert.equal(reads.get(cfg.workspaceRoot),1,'no second, inconsistent attempt inside a failed request');
 unavailable=false;
 const research=request();
 assert.equal(reads.get(cfg.workspaceRoot),2,'new request reopens the verified observation chain once');
 assert.equal(reads.get(path.join(cfg.root,originDay)),2,'one frozen journal pass per request');
 probe.mock.restore();
 assert.deepEqual(research.producerReview.rows[0].tasks.map(t=>t.originalWindowVerified),[true,true,true,true,true]);
 assert.ok(row.tasks.every(t=>!Object.hasOwn(t,'originalWindowVerified')));
 assert.equal(research.strategyEvaluation.summary.selected,0,'independent selections do not acquire central admission');
 const evaluation=research.producerStrategyEvaluation;
 assert.equal(evaluation.mode,'independent-producer-strategy-evidence-v1');
 assert.equal(evaluation.summary.selected,1);
 assert.equal(evaluation.groups.length,5);
 for(const group of evaluation.groups){
  assert.equal(group.observed,1);assert.equal(group.down,1);assert.equal(group.originalRuleFingerprint,'a'.repeat(64));
  assert.equal(group.strategyVersion,'original-native-rule');assert.equal(group.netStrategyReturnPct,null);
 }
 assert.equal(evaluation.rankingCertified,false);assert.equal(evaluation.canTrade,false);
 const worker=await require('../src/server/research-workspace-job').runWorkspaceJob({root:cfg.root,workspaceRoot:cfg.workspaceRoot,calendarFile:cfg.calendarFile,action:'daily-pick-read',day:originDay,now:now+1000},{authorize:allowed});
 assert.equal(worker.ok,true);assert.equal(worker.result.producerStrategyEvaluation.summary.selected,1);
 assert.equal(worker.result.producerStrategyEvaluation.groups.filter(g=>g.down===1).length,5);
 assert.deepEqual(store.readEvents(path.join(cfg.root,originDay)).find(e=>e.hash===frozen.hash),before);
 const hash=result.producerReview.reviewHash;
 assert.equal(dailyReview({...cfg,day:originDay,now:now+2000,save:true}).producerReview.reviewHash,hash);
 const futureView=dailyReview({...cfg,day:originDay,now:Date.parse(targets[0]+'T15:09:00+08:00')});
 assert.equal(futureView.producerReview.rows[0].tasks[0].status,'pending-close');
 const altered={date:targets[0],open:10,high:11,low:9,close:9.6,volume:1000,
  knownAt:now+3000,corporateAction:false,corporateActionKnownAt:now+3000};
 store.appendEvent(cfg.workspaceRoot,'analysis',{asOf:now+4000,symbol:raw.code,provider:'tencent',observationHash:'e'.repeat(64),
  priceBasis:'unadjusted',bars:[altered]},{requestId:'producer_conflicting_revision',now:now+5000});
 const revised=dailyReview({...cfg,day:originDay,now:now+6000,save:true});
 assert.equal(revised.producerReview.rows[0].tasks[0].status,'conflict');
 assert.equal(revised.producerReview.rows[0].tasks[0].changePct,null);
 assert.notEqual(revised.producerReview.reviewHash,hash);
 assert.ok(store.readEvents(path.join(cfg.root,originDay)).some(e=>e.hash===hash));
});

test('producer-only missing history enters the original worker demand and collection slot, respecting through date',async t=>{
 const cfg=setup(t),quoteAt=at-1000;
 const raw={code:'600000',price:10,quoteSource:'tencent',tradeDate:day,quoteAt,receivedAt:quoteAt+1,
  priceBasis:'unadjusted',canTrade:false};
 write(cfg.root,publication('candidate-pool',[raw]));
 const jobs=require('../src/server/research-workspace-job');
 const {authorize:unused,...paths}=cfg;
 const result=await jobs.runWorkspaceJob({...paths,action:'daily-pick-update',through:next,now:Date.parse(next+'T16:10:00+08:00'),guardWorkspaceWrite:true},{authorize:allowed});
 assert.equal(result.ok,true,JSON.stringify(result));assert.deepEqual(result.result.needed,[{symbol:raw.code,provider:'tencent'}]);
 const collected=[];let clock=Date.parse(next+'T16:10:00+08:00');
 const runtime=createDailyPickRuntime({enabled:allowed,session:()=>({day:next,openDay:true,calendarKnown:true,minute:970}),now:()=>clock,
  decision:()=>{throw Error('must not need a live center board');},options:()=>cfg,job:async()=>result,
  collect:async row=>{collected.push(row);return {ok:false};}});
 await runtime.tick();clock+=60000;await runtime.tick();
 assert.deepEqual(collected,[{symbol:raw.code,provider:'tencent'}]);
});

test('the original 870-stock scope saves all 4350 matured windows within the unchanged event budget',t=>{
 const cfg=setup(t),originDay='2026-10-23',originAt=Date.parse(originDay+'T18:45:00+08:00');
 cfg.calendarFile=path.join(path.dirname(cfg.root),'synthetic-capacity-calendar.json');
 fs.writeFileSync(cfg.calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-capacity-not-official',
  from:'2026-01-01',to:'2026-12-31',sessions:require('../config/research-calendar-2026.json').sessions,observedAt:'2026-01-01T00:00:00Z'}));
 const raw=Array.from({length:870},(_,i)=>({code:String(600000+i),price:10,quoteSource:'tencent',tradeDate:originDay,
  quoteAt:originAt-1000,receivedAt:originAt-999,priceBasis:'unadjusted',canTrade:false}));
 const frozen=freezeProducerPublication(cfg.root,publication('trend-pool',raw,originAt,{sourceDay:originDay}),
  {now:originAt,authorize:allowed,calendarFile:cfg.calendarFile});
 const last=frozen.data.rows[0].tasks.at(-1).target,now=Date.parse(last+'T16:10:00+08:00');
 const dates=require('../src/core/research-calendar-source').readResearchCalendar({asOf:now,symbol:'600000',calendarFile:cfg.calendarFile})
  .tradeDates.filter(d=>d>originDay&&d<=last);
 const bars=dates.map(date=>({date,open:10,high:11,low:9,close:9.5,volume:1000,
  knownAt:Date.parse(date+'T15:20:00+08:00'),corporateAction:false,corporateActionKnownAt:now-4000}));
 // In-memory synthetic input isolates serialization capacity; the original
 // producer freeze and derived-outcome writer below really commit/read back.
 // The real validated-source reader has separate original tests, not replaced.
 const observations=raw.map((row,i)=>({kind:'analysis',hash:store.digest(['synthetic',row.code]),recordedAt:now,
  data:{asOf:now-2000,symbol:row.code,provider:'tencent',observationHash:String(i).padStart(64,'0'),priceBasis:'unadjusted',bars}}));
 const read=store.readEvents;let result;
 store.readEvents=function(root,...args){return root===cfg.workspaceRoot?observations:read.call(this,root,...args);};
 try{result=dailyReview({...cfg,day:originDay,now:now+1000,save:true});}
 finally{store.readEvents=read;}
 assert.equal(result.producerReview.rows.length,870);assert.equal(result.producerReview.taskCount,4350);
 assert.equal(result.producerReview.rows.flatMap(row=>row.tasks).filter(task=>task.status==='observed').length,4350);
 const event=store.readEvents(path.join(cfg.root,originDay)).find(e=>e.hash===result.producerReview.reviewHash);
 assert.equal(event.data.facts.flatMap(row=>row.tasks).length,4350);
 assert.ok(event.data.outcomeReceipts.length<=870);assert.ok(Buffer.byteLength(JSON.stringify(event))<2*1024*1024);
 assert.equal(event.data.performanceCertified,false);assert.equal(event.data.netReturn,null);
});

test('both complete independent lists retain original raw rows and five task identities without certifying an unavailable center',t=>{
 const cfg=setup(t),centralAt=Date.parse(day+'T10:10:00+08:00');
 const center=freezeBoard(cfg.root,{authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:centralAt,sessionOpen:true,
  ruleVersion:'original-center',scan:{status:'unconfirmed',outcome:'incomplete'},weather:{status:'unknown'},reasons:[],cards:[]},{now:centralAt,authorize:allowed});
 const yi=publication(),lb=publication('lianban',rows(5,600020));
 const one=write(cfg.root,yi),two=write(cfg.root,lb);
 assert.equal(one.data.rows.length,8);assert.equal(two.data.rows.length,5);
 assert.deepEqual(one.data.rows[0].raw,yi.rows[0]);
 assert.equal(one.data.rows[0].raw.researchEvidence.receivedAt,at-5*3600000);
 assert.equal(one.data.rows[0].raw.quoteAt,undefined);assert.equal(one.data.rows[0].raw.priceBasis,undefined);
 assert.equal(one.data.rows[0].canObserve,true);
 assert.deepEqual(one.data.rows[0].tasks.map(t=>t.days),[1,3,5,10,20]);
 assert.equal(one.data.rows[0].tasks[0].target,next);assert.equal(one.data.rows[0].registration.registeredAt,at);
 const review=dailyReview({...cfg,day,now:at,save:true});
 assert.equal(review.status,'coverage-incomplete');assert.equal(review.counts.selected,0);assert.equal(review.fullSessionCertified,false);
 assert.equal(review.producerReview.rows.length,13);assert.equal(review.producerReview.taskCount,65);
 assert.equal(review.producerReview.centralCoverageCertified,false);assert.equal(review.producerReview.performanceCertified,false);
 assert.ok(review.producerReview.reviewHash);
 assert.equal(review.producerReview.rows[0].tasks[0].status,'pending-close');
 assert.equal(store.readEvents(path.join(cfg.root,day)).find(e=>e.hash===center.hash).data.status,'unavailable');
 const nextReview=dailyReview({...cfg,day,now:Date.parse(next+'T16:00:00+08:00'),save:true});
 assert.equal(nextReview.producerReview.rows[0].tasks[0].status,'awaiting-original-evidence');
 assert.equal(nextReview.producerReview.rows[0].tasks[0].changePct,null);
 assert.notEqual(nextReview.producerReview.reviewHash,review.producerReview.reviewHash);
});

test('semantic retries reuse the last producer event; changes, withdrawals and A→B→A keep original versions',t=>{
 const cfg=setup(t),raw=rows(2),a=write(cfg.root,publication('yier',raw));
 const repeated=structuredClone(raw);repeated[0].conditionEvidence[0].updatedAt+=1000;repeated[0].conditionInputs[0].evaluatedAt+=1000;
 assert.equal(write(cfg.root,publication('yier',repeated,at+1000)).hash,a.hash);
 const changed=structuredClone(raw);changed[0].price=22;
 const b=write(cfg.root,publication('yier',changed,at+2000));assert.notEqual(b.hash,a.hash);
 const removed=write(cfg.root,publication('yier',[changed[0]],at+3000));
 assert.equal(removed.data.withdrawn[0].code,raw[1].code);
 const restore=write(cfg.root,publication('yier',raw,at+4000));assert.notEqual(restore.hash,a.hash);
 const incomplete=write(cfg.root,publication('yier',[raw[0]],at+5000,{completePublishedList:false}));
 assert.deepEqual(incomplete.data.withdrawn,[]);
 const explicit=structuredClone(raw);explicit[0].retracted=true;
 const retracted=write(cfg.root,publication('yier',explicit,at+6000));assert.equal(retracted.data.rows[0].status,'withdrawn');
 const lb=write(cfg.root,publication('lianban',raw,at+7000));assert.equal(lb.data.rows.length,2);
 const review=dailyReview({...cfg,day,now:at+7000});
 assert.equal(review.status,'no-freeze');assert.equal(review.counts,null);
 assert.ok(review.producerReview.rows.some(r=>r.producer==='lianban'&&r.code===raw[0].code));
 assert.ok(review.producerReview.rows.some(r=>r.producer==='yier'&&r.price===10&&r.versions.some(v=>v.freezeHash===a.hash)));
 assert.ok(review.producerReview.rows.some(r=>r.producer==='yier'&&r.price===22));
 assert.equal(store.readEvents(path.join(cfg.root,day)).find(e=>e.hash===a.hash).data.rows[0].raw.price,10);
 const context={snapshotVersion:'original-generation',receivedAt:at-1000,finishedAt:at,strategyAttribution:{asOf:at,count:2}};
 const pool=write(cfg.root,publication('candidate-pool',raw,at+8000,{sourceContext:context}));
 const repeatContext={...context,finishedAt:at+9000,strategyAttribution:{...context.strategyAttribution,asOf:at+9000}};
 assert.equal(write(cfg.root,publication('candidate-pool',raw,at+9000,{sourceContext:repeatContext})).hash,pool.hash);
 assert.notEqual(write(cfg.root,publication('candidate-pool',raw,at+10000,{sourceContext:{...repeatContext,receivedAt:at-999}})).hash,pool.hash);
});

test('invalid, duplicate and incomplete source rows remain counted and cannot invent a withdrawal or security',t=>{
 const cfg=setup(t);write(cfg.root,publication());
 const invalid=[{code:'bad',price:10,researchEvidence:{source:'em',tradeDate:day,receivedAt:at-1000}},...rows(2,600050),rows(1,600050)[0],null];
 const event=write(cfg.root,publication('yier',invalid,at+1000));
 assert.equal(event.data.sourceRowCount,5);assert.equal(event.data.rows.length,5);assert.equal(event.data.completePublishedList,false);
 assert.equal(event.data.rows[0].code,null);assert.equal(event.data.rows[0].originalCode,'bad');assert.deepEqual(event.data.rows[0].tasks,[]);
 assert.equal(event.data.rows[1].canObserve,false);assert.equal(event.data.rows[3].canObserve,false);
 assert.deepEqual(event.data.withdrawn,[]);
 const future=rows(1);future[0].researchEvidence.receivedAt=at+10000;
 const rejected=write(cfg.root,publication('yier',future,at+2000));
 assert.equal(rejected.data.completePublishedList,false);assert.deepEqual(rejected.data.withdrawn,[]);
});

test('weekend and late captures preserve actual availability and original next session without backfilling',t=>{
 const cfg=setup(t),weekend=Date.parse('2026-11-21T12:00:00+08:00');
 const event=write(cfg.root,publication('yier',rows(1),weekend));
 assert.equal(event.data.capturedAt,weekend);assert.equal(event.recordedAt,weekend);assert.equal(event.data.rows[0].tasks[0].target,next);
 assert.equal(event.data.rows[0].registration.prospective,true);
 assert.equal(store.readEvents(path.join(cfg.root,day),{asOf:at}).length,0);
 const late=Date.parse(next+'T09:31:00+08:00'),other=write(cfg.root,publication('lianban',rows(1),late));
 assert.equal(other.data.rows[0].tasks[0].target,next);assert.equal(other.data.rows[0].tasks[0].status,'late-observation');
 assert.equal(other.data.rows[0].registration.prospective,false);
 const delayed=freezeProducerPublication(cfg.root,publication('yier',rows(1,600001),at),{now:late,authorize:allowed});
 assert.equal(delayed.data.rows[0].registration.prospective,false);
 const view=dailyReview({...cfg,day,now:late});assert.equal(view.producerReview.rows.find(r=>r.producer==='lianban').tasks[0].status,'late-observation');
 assert.equal(captureProducerPublication({producer:'yier',sourceDay:'2026-11-24',rows:[]},{capturedAt:late}).sourceDay,null);
});

test('busy original worker admission retains every detached pending version in FIFO order',async t=>{
 const cfg=setup(t);let clock=at,busy=true;
 const runtime=createDailyPickRuntime({enabled:allowed,now:()=>clock,session:()=>({day,openDay:true,calendarKnown:true,minute:1125}),options:()=>cfg,
  job:async(p,{authorize})=>p.action==='daily-pick-producer-freeze'?(busy?{ok:false,code:'WORKSPACE_BUSY'}:receipt(freezeProducerPublication(cfg.root,p.publication,{now:clock,authorize}))):{ok:true,result:{day,needed:[]}}});
 const a=rows(1),first=runtime.publish({producer:'yier',sourceDay:day,rows:a,strategyVersion:'native',completePublishedList:true});
 const repeat=runtime.publish({producer:'yier',sourceDay:day,rows:a,strategyVersion:'native',completePublishedList:true});assert.equal(first,repeat);
 const b=structuredClone(a);b[0].price=20;
 const second=runtime.publish({producer:'yier',sourceDay:day,rows:b,strategyVersion:'native',completePublishedList:true});
 const third=runtime.publish({producer:'yier',sourceDay:day,rows:a,strategyVersion:'native',completePublishedList:true});
 a[0].price=99;b[0].price=88;
 await turn();assert.equal(runtime.status().pendingProducerPublications,3);assert.equal(runtime.status().producerIssue,'WORKSPACE_BUSY');
 busy=false;clock+=1000;await runtime.tick();await Promise.all([first,second,third]);
 const frozen=store.readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-producer-freeze');
 assert.deepEqual(frozen.map(e=>e.data.rows[0].raw.price),[10,20,10]);assert.equal(runtime.status().pendingProducerPublications,0);
});

test('revocation and unconfirmed receipts never claim a queued publication was frozen',async t=>{
 const cfg=setup(t);let enabled=true,busy=true,clock=at,invalid=false;
 const runtime=createDailyPickRuntime({enabled:()=>enabled,now:()=>clock,session:()=>({day,openDay:true,minute:1125}),options:()=>cfg,
  job:async(p,{authorize})=>{
   if(p.action!=='daily-pick-producer-freeze')return {ok:true,result:{day,needed:[]}};
   if(busy)return {ok:false,code:'WORKSPACE_BUSY'};
   if(invalid)return {ok:true,result:{hash:'a'.repeat(64),key:'bad',taskIds:[]}};
   return receipt(freezeProducerPublication(cfg.root,p.publication,{now:clock,authorize}));
  }});
 const pending=runtime.publish({producer:'yier',sourceDay:day,rows:rows(1)});const rejected=assert.rejects(pending,/授权/);
 await turn();enabled=false;await runtime.tick();await rejected;
 assert.equal(store.readEvents(path.join(cfg.root,day)).length,0);
 enabled=true;busy=false;invalid=true;
 const retried=runtime.publish({producer:'yier',sourceDay:day,rows:rows(1)});
 await assert.rejects(retried,/回执/);assert.equal(runtime.status().pendingProducerPublications,0);
 assert.equal(runtime.status().producerFailures.at(-1).reason,'FREEZE_RECEIPT_UNCONFIRMED');
 assert.equal(runtime.status().producerFailures.at(-1).snapshotRetained,true);
 invalid=false;clock+=1000;const next=runtime.publish({producer:'lianban',sourceDay:day,rows:rows(1)});assert.equal((await next).ok,true);
});

test('actual two producer hooks reach the original authorized worker, journal, metadata and next-session registration',async t=>{
 const cfg=setup(t),now=Date.now(),today=require('../src/core/a-share-calendar').aShareCalendarDate(now);
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),start=source.indexOf('function refreshStrategyCards('),end=source.indexOf('// 一进二·竞价检测',start);
 const jobs=require('../src/server/research-workspace-job');
 const runtime=createDailyPickRuntime({enabled:allowed,session:()=>({day:today,openDay:false,calendarKnown:true,minute:1125}),
  decision:async()=>{throw Error('must not request center decision');},options:()=>({root:cfg.root,workspaceRoot:cfg.workspaceRoot}),job:jobs.runWorkspaceJob});
 const data={ztDay:today.replaceAll('-',''),yierList:[],lianbanList:[]};let saved=0,observerCalls=0;
 const yi=rows(8,600000,today,now-1000),lb=rows(5,600020,today,now-1000);
 const context=vm.createContext({S:data,console,todayStr:()=>today.replaceAll('-',''),scanYiEr:()=>yi,scanLianbanRelay:()=>lb,
  freezePublishedPickRows:(producer,list,sourceDay,meta)=>{void runtime.publish({producer,rows:list,sourceDay,...meta,strategyVersion:'native-worker-fixture',ruleFingerprint:'b'.repeat(64)}).catch(()=>{});},dailyPickRuntime:()=>runtime,productionSignalVersion:()=> 'native-worker-fixture',SIGNAL_RULE_SOURCE_HASH:'b'.repeat(64),
  queuePublishedStockObservations:async()=>{observerCalls++;},saveStrategyCards:()=>saved++});
 vm.runInContext(source.slice(start,end)+'\nthis.refresh=refreshStrategyCards;',context);
 assert.equal(context.refresh('original-fixture'),2);await runtime.tick();await runtime.tick();
 assert.equal(saved,1);assert.equal(observerCalls,2);
 const events=store.readEvents(path.join(cfg.root,today)),frozen=events.filter(e=>e.data.type==='daily-pick-producer-freeze');
 assert.deepEqual(frozen.map(e=>e.data.sourceRowCount),[8,5]);assert.equal(frozen.flatMap(e=>e.data.rows).length,13);
 for(const event of frozen){
  assert.equal(event.executionReceipt.job.action,'daily-pick-producer-freeze');
  assert.equal(event.executionReceipt.worker.kind,'node-worker-thread');
  assert.ok(event.data.rows.every(r=>r.tasks.length===5));
 }
 assert.ok(events.some(e=>e.data.type==='daily-pick-producer-outcomes'&&e.executionReceipt.job.action==='daily-pick-update'));
 const read=await jobs.runWorkspaceJob({root:cfg.root,workspaceRoot:cfg.workspaceRoot,action:'daily-pick-read',day:today,summaryOnly:true});
 assert.equal(read.ok,true);assert.equal(read.result.status,'no-freeze');assert.equal(read.result.producerReview.taskCount,65);
 assert.deepEqual(read.result.producerReview.rows,[]);
});

test('all seven actual publication boundaries freeze raw scope independently of observer filtering or opt-in',async t=>{
 const cfg=setup(t);let clock=at;
 const runtime=createDailyPickRuntime({enabled:allowed,now:()=>clock,options:()=>cfg,session:()=>({day,openDay:false}),
  job:async(p,{authorize})=>p.action==='daily-pick-producer-freeze'?receipt(freezeProducerPublication(cfg.root,p.publication,{now:clock,authorize})):{ok:true,result:{day,needed:[]}}});
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),start=source.indexOf('function freezePublishedPickRows('),end=source.indexOf('async function queuePublishedStockObservations(',start);
 const context=vm.createContext({dailyPickRuntime:()=>runtime,productionSignalVersion:()=> 'native-scope',SIGNAL_RULE_SOURCE_HASH:'c'.repeat(64),console});
 vm.runInContext(source.slice(start,end)+'\nthis.publish=freezePublishedPickRows;',context);
 const names=['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban'];
 for(const name of names)context.publish(name,rows(1),day);
 await runtime.tick();
 const events=store.readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-producer-freeze');
 assert.deepEqual(events.map(e=>e.data.producer),names);
 assert.ok(events.every(e=>e.data.rows[0].raw.price===10&&e.data.rows[0].tasks.length===5));
 const assignment=source.indexOf("trace.sync('candidate.publish'");
 assert.ok(source.indexOf("freezePublishedPickRows('candidate-pool',picked",assignment)<source.indexOf('await followSystemPicks',assignment));
 for(const [field,basis] of [['ztPre','ztPreBasis'],['trendScan','trendScanBasis'],['steadyUp','steadyUpBasis']]){
  const publish=source.indexOf("freezePublishedPickRows('"+field+"',S."+field+",S."+basis);
  assert.ok(publish>source.indexOf('S.'+basis+' = basisOf'));
  assert.ok(publish<source.indexOf("publishIndependentScanObservations('"+field+"',S."+field));
 }
});

test('mixed and missing source dates keep the raw batch denominator and each original cohort',t=>{
 const cfg=setup(t),mixed=rows(3);
 mixed[0].code=mixed[1].code;mixed[0].researchEvidence.tradeDate='2026-11-19';mixed[0].researchEvidence.receivedAt=Date.parse('2026-11-19T13:00:00+08:00');
 delete mixed[2].researchEvidence.tradeDate;
 const event=write(cfg.root,publication('trendScan',mixed,at,{completePublishedList:false,sourceContext:{day,totalN:3,freshN:1}}));
 assert.equal(event.data.sourceRowCount,3);assert.equal(event.data.completePublishedList,false);
 assert.equal(event.data.rows[0].canObserve,true);assert.equal(event.data.rows[1].canObserve,true);
 assert.equal(event.data.rows[0].sourceDay,'2026-11-19');assert.equal(event.data.rows[0].tasks[0].target,day);
 assert.equal(event.data.rows[0].tasks[0].status,'late-observation');
 assert.equal(event.data.rows[1].tasks[0].target,next);
 assert.equal(event.data.rows[2].sourceDay,null);assert.equal(event.data.rows[2].canObserve,false);
 assert.equal(event.data.rows[2].tasks[0].target,null);
 assert.deepEqual(event.data.withdrawn,[]);
});

test('same-original-quote rows use their own provenance without inventing a research quote clock or basis',t=>{
 const cfg=setup(t),quoteAt=at-1000;
 const raw={code:'600000',price:12,quoteSource:'tencent',tradeDate:day,quoteAt,receivedAt:quoteAt+1,canTrade:false,calibrationCertified:false};
 const event=write(cfg.root,publication('candidate-pool',[raw]));
 const row=event.data.rows[0];assert.equal(row.evidenceKind,'same-original-quote-fields');assert.equal(row.canObserve,true);
 assert.deepEqual(row.raw,raw);assert.equal(row.raw.priceBasis,undefined);assert.equal(row.raw.researchEvidence,undefined);
 assert.equal(row.researchEvidence.source,'tencent');assert.equal(row.researchEvidence.receivedAt,quoteAt+1);
 const bad={...raw,tradeDate:'2026-11-19'};
 const invalid=write(cfg.root,publication('candidate-pool',[bad],at+1000));
 assert.equal(invalid.data.rows[0].canObserve,false);
 assert.ok(invalid.data.rows[0].reasons.includes('ORIGINAL_QUOTE_DATE_CONFLICT'));
 const wrongTime={...raw,quoteAt:at+2000,receivedAt:at-1000};
 const future=write(cfg.root,publication('candidate-pool',[wrongTime],at+1000));
 assert.equal(future.data.rows[0].canObserve,false);
 assert.ok(future.data.rows[0].reasons.includes('ORIGINAL_QUOTE_TIME_CONFLICT'));
});

test('empty or duplicate task acknowledgements fail explicitly and do not poison another producer',async t=>{
 const cfg=setup(t);let bad=true;
 const runtime=createDailyPickRuntime({enabled:allowed,now:()=>at,session:()=>({day,openDay:false}),options:()=>cfg,
  job:async(p,{authorize})=>{
   const result=receipt(freezeProducerPublication(cfg.root,p.publication,{now:at,authorize}));
   if(bad){bad=false;result.result.taskIds=[];}
   return result;
  }});
 const one=runtime.publish({producer:'yier',sourceDay:day,rows:rows(1)});
 const two=runtime.publish({producer:'lianban',sourceDay:day,rows:rows(1)});
 await assert.rejects(one,/回执/);assert.equal((await two).ok,true);
 assert.equal(runtime.status().producerFailures.length,1);assert.equal(runtime.status().pendingProducerPublications,0);
 const again=runtime.publish({producer:'yier',sourceDay:day,rows:rows(1)});
 assert.equal((await again).ok,true);
 assert.equal(store.readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-producer-freeze'&&e.data.producer==='yier').length,1);
});

test('a later semantic retry rechecks original journal durability and acknowledges the original event clock',async t=>{
 const cfg=setup(t);let clock=at;
 const runtime=createDailyPickRuntime({enabled:allowed,now:()=>clock,session:()=>({day,openDay:false}),options:()=>cfg,
  job:async(p,{authorize})=>receipt(freezeProducerPublication(cfg.root,p.publication,{now:clock,authorize}),clock)});
 const input={producer:'yier',sourceDay:day,rows:rows(1)};
 const first=await runtime.publish(input);clock+=1000;
 const again=await runtime.publish(input);
 assert.equal(again.result.hash,first.result.hash);assert.equal(again.result.reused,true);
 assert.equal(again.result.recordedAt,at);assert.equal(again.result.verifiedAt,clock);
 const sync=fs.fsyncSync;let attempted=false;
 fs.fsyncSync=function(fd){if(fs.fstatSync(fd).isDirectory()){attempted=true;throw Error('isolated repeated directory sync failure');}return sync.call(this,fd);};
 try{clock+=1000;await assert.rejects(runtime.publish(input),/冻结失败/);assert.equal(attempted,true);}
 finally{fs.fsyncSync=sync;}
 clock+=1000;assert.equal((await runtime.publish(input)).result.hash,first.result.hash);
 assert.equal(store.readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-producer-freeze').length,1);
});

test('the original scanner limits of 129 and 200 rows freeze completely through the existing runtime and writer',async t=>{
 const cfg=setup(t),runtime=createDailyPickRuntime({enabled:allowed,now:()=>at,session:()=>({day,openDay:false}),options:()=>cfg,
  job:async(p,{authorize})=>receipt(freezeProducerPublication(cfg.root,p.publication,{now:at,authorize}),at)});
 for(const [producer,count] of [['ztPre',129],['trendScan',200]]){
  const result=await runtime.publish({producer,sourceDay:day,rows:rows(count),strategyVersion:'original-scanner-max'});
  assert.equal(result.ok,true);assert.equal(result.result.sourceRowCount,count);
  assert.equal(result.result.taskIds.length,count*5);assert.equal(new Set(result.result.taskIds).size,count*5);
 }
 const frozen=store.readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-producer-freeze');
 assert.deepEqual(frozen.map(e=>e.data.sourceRowCount),[129,200]);
 assert.deepEqual(frozen.map(e=>e.data.rows.length),[129,200]);
 assert.equal(frozen[1].data.rows[199].raw.code,'600199');
 assert.equal(frozen[1].data.rows[199].canObserve,true);
 assert.throws(()=>captureProducerPublication({producer:'trendScan',sourceDay:day,rows:rows(201)},{capturedAt:at}));
 const canonical=store.canonical;let canonicalCalls=0;
 store.canonical=function(value){canonicalCalls++;return canonical(value);};
 try{assert.throws(()=>captureProducerPublication({producer:'trendScan',sourceDay:day,rows:rows(1),sourceContext:{oversize:'x'.repeat(512*1024)}},{capturedAt:at}),/512KiB/);assert.equal(canonicalCalls,0);}
 finally{store.canonical=canonical;}
});

test('the original 870-row trend scope writes 4350 compact registrations and the reader preserves old full-task meaning',async t=>{
 const cfg=setup(t),now=Date.now(),today=require('../src/core/a-share-calendar').aShareCalendarDate(now);
 const raw=Array.from({length:870},(_,i)=>({code:String(600000+i),price:10,researchEvidence:{source:'em',tradeDate:today,receivedAt:now-1000}}));
 const jobs=require('../src/server/research-workspace-job');
 const runtime=createDailyPickRuntime({enabled:allowed,options:()=>({root:cfg.root,workspaceRoot:cfg.workspaceRoot}),
  session:()=>({day:today,openDay:false}),job:jobs.runWorkspaceJob});
 const reply=await runtime.publish({producer:'trend-pool',sourceDay:today,rows:raw});
 assert.equal(reply.result.sourceRowCount,870);assert.equal(reply.result.taskIds.length,4350);
 assert.equal(new Set(reply.result.taskIds).size,4350);
 const event=store.readEvents(path.join(cfg.root,today)).find(e=>e.hash===reply.result.hash);
 assert.equal(event.data.rows.length,870);assert.equal(event.data.rows[869].raw.code,'600869');
 assert.ok(Buffer.byteLength(JSON.stringify(event))<2*1024*1024);
 for(const row of event.data.rows)for(const task of row.tasks){
  assert.deepEqual(Object.keys(task).sort(),['days','dueAt','id','status','target']);
  const {id,dueAt,...window}=task;assert.equal(id,store.digest({...row.registration,...window}));
 }
 const readAt=Date.now(),read=dailyReview({...cfg,day:today,now:readAt});
 assert.equal(read.producerReview.rows.length,870);assert.equal(read.producerReview.taskCount,4350);
 assert.equal(read.producerReview.rows[869].tasks[0].producer,'trend-pool');
 assert.equal(read.producerReview.rows[869].tasks[0].code,'600869');
 assert.equal(read.producerReview.rows[869].tasks[0].registeredAt,event.recordedAt);
 const first=event.data.rows[0],legacyRow={...first,tasks:first.tasks.map(task=>({...first.registration,...task}))};delete legacyRow.registration;
 const legacyRoot=path.join(cfg.root,'legacy-full-tasks');
 const key=captureProducerPublication({producer:'trend-pool',sourceDay:today,rows:[first.raw]},{capturedAt:event.data.capturedAt}).key;
 store.appendEvent(path.join(legacyRoot,today),'diagnostic',{...event.data,key,rows:[legacyRow],sourceRowCount:1,
  coverage:{...event.data.coverage,sourceRowCount:1,selected:1,sourceGroups:[{sourceDay:today,sourceRowCount:1,selected:1,completeReplacement:false}]}},
  {requestId:'legacy_full_producer_tasks',now:event.recordedAt});
 const old=dailyReview({...cfg,root:legacyRoot,day:today,now:readAt});
 assert.deepEqual(old.producerReview.rows[0].tasks,read.producerReview.rows[0].tasks);
 assert.equal(old.producerReview.rows[0].price,read.producerReview.rows[0].price);
 assert.throws(()=>captureProducerPublication({producer:'trend-pool',sourceDay:day,rows:Array(871).fill(raw[0])},{capturedAt:now}));
});

test('repeat close scan does not register again, but new evidence, model and discrepancies remain distinct',t=>{
 const cfg=setup(t),firstRow=rows(1)[0];
 for(const producer of ['trendScan','steadyUp','ztPre']){
  const make=(stamp,raw={},context={})=>publication(producer,[{...firstRow,trendScannedAt:stamp,...raw}],stamp,{
   sourceContext:{day,stale:false,publication:{model:'b'.repeat(64),codes:[firstRow.code],scannedAt:stamp,...context}}
  });
  const a=make(at),b=make(at+1);
  assert.equal(a.key,b.key);
  assert.equal(b.sourceContext.publication.scannedAt,at+1);
  assert.equal(b.rows[0].trendScannedAt,at+1);
  const stored=write(cfg.root,a,at+10),again=write(cfg.root,b,at+10);
  assert.equal(again.reused,true);
  assert.equal(again.hash,stored.hash);
  assert.equal(again.data.rows[0].tasks[0].id,stored.data.rows[0].tasks[0].id);
  for(const other of [make(at+1,{price:11}),make(at+1,{researchEvidence:{...firstRow.researchEvidence,receivedAt:at-1}}),
   make(at+1,{trendScannedAt:at}),make(at+1,{}, {model:'c'.repeat(64)}),make(at+1,{}, {codes:['600001']})])
   assert.notEqual(other.key,a.key);
 }
});

test('an independent close binds only on first registration and never retrofits a superseded receipt',t=>{
 const cfg=setup(t),code='600000',quoteAt=Date.parse(day+'T15:00:01+08:00'),receivedAt=quoteAt+1000;
 const raw={code,name:'测试证券',price:10,researchEvidence:{tradeDate:day,source:'tx',receivedAt:at-5000}};
 const q={status:'aligned',code,tradeDate:day,source:'tencent',quoteAt,receivedAt,preClose:10,adjustedPrevious:10,
  historyReceivedAt:at-5000,price:10,adjustedClose:10,label:null,reportedPct:0,changePct:0,canTrade:false,canNotify:false,canTrain:false,retrospective:true};
 q.quoteRecordId=require('../src/core/quote-observation-view').quoteRecordId({...q,quoteSource:q.source,priceBasis:'unadjusted'});
 function record(producer,stamp,proof){
  const sourceContext={day,stale:false,publication:{model:'b'.repeat(64),codes:[code],scannedAt:stamp}};
  if(proof)sourceContext.originalCloses={0:proof};
  return write(cfg.root,publication(producer,[{...raw,trendScannedAt:stamp}],stamp,{sourceContext}));
 }
 record('trendScan',at,null);
 record('trendScan',at+1,q);
 record('steadyUp',at+2,q);
 record('ztPre',at+3,{...q,quoteRecordId:'0'.repeat(64)});
 const report=dailyReview({...cfg,day,now:at+4}).producerReview;
 assert.equal(report.rows.length,3);
 for(const r of report.rows){
  if(r.producer==='steadyUp'){
   assert.equal(r.source,'tencent');assert.equal(r.originalClose.quoteRecordId,q.quoteRecordId);
   assert.equal(r.priceBasis,'unadjusted');assert.equal(r.tasks[0].status,'pending-close');
  }else{assert.equal(r.source,'tx');assert.equal(r.priceBasis,null);assert.equal(r.originalClose,undefined);}
 }
});

test('candidate attribution from another day cannot reuse the same publication or register outcomes',t=>{
 const {root}=setup(t);
 const capture=asOf=>publication('candidate-pool',rows(1),at,{sourceContext:{day,strategyAttribution:{asOf}}});
 const good=write(root,capture(at-1));
 assert.equal(good.data.completePublishedList,true);
 assert.equal(write(root,capture(at)).hash,good.hash);
 for(const bad of [at-86400000,at+1,'invalid',Number.MAX_SAFE_INTEGER]){
  const result=write(root,capture(bad));
  assert.notEqual(result.hash,good.hash);
  assert.equal(result.data.sourceContext.strategyAttribution.asOf,bad);
  assert.equal(result.data.completePublishedList,false);
  assert.equal(result.data.rows[0].canObserve,false);
  assert.ok(result.data.rows[0].reasons.includes('ORIGINAL_ATTRIBUTION_TIME_CONFLICT'));
  assert.ok(result.data.rows[0].tasks.every(t=>t.status==='original-evidence-incomplete'));
  assert.deepEqual(result.data.withdrawn,[]);
 }
});
