'use strict';
// Local, temporary fixtures exercise the original journal format. No source,
// delivery call, real credential, model or production counter is involved.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createProductionSignalEvidence}=require('../src/core/signal-evidence-chain');
const {appendEvidence}=require('../src/core/production-signal-journal');
const {learningBatch}=require('../src/selection/learning');
const {saveLearning,learningView}=require('../src/server/personal-review');
const date='2026-11-12',following='2026-11-13',later='2026-11-16';
const stamp=(day,time='15:11:00')=>Date.parse(day+'T'+time+'+08:00');
const closed=stamp(following),code='000001';
const name=require('../src/server/personal-daily-store').security(code).name;
function workspace(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'personal-learn-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const stats=path.join(root,'stats.json'),file=path.join(root,'data','personal-learning.json');
 const journal=path.join(root,'data','signal-evidence');
 fs.mkdirSync(path.dirname(file),{mode:0o700});
 function original(type='trendsig',overrides={}){
  const event={trendsig:'up3Next',auczt:'ztToday',yier:'ztNext'}[type];
  const ts=stamp(date,type==='yier'?'15:31:00':'10:00:00'),price=type==='yier'?10:9.5;
  const prob=type==='auczt'?19:55;
  const rule={id:'flow',label:'资金增量',value:5,threshold:3,operator:'>',source:'test-rule',updatedAt:ts};
  const e=createProductionSignalEvidence({code,type,triggerAt:ts,capturedAt:ts,strategyVersion:'test-v1',
   recordKind:'observation',strategyDependencies:{status:'complete',files:[]},
   quote:{price,pct:1,quoteSource:'local-isolated',quoteAt:ts-1000,receivedAt:ts,canTrade:true},
   conditions:[rule,rule],conditionCoverage:{status:'complete',scope:'test',producers:['test'],covered:['flow']},
   inputs:{bars:[{date:'2026-11-11',close:9.09}],news:{originalEvidence:[{id:'test'}]},qualityEvidence:{canNotify:true}},
   model:{value:prob,kind:'model-estimate',target:event},risk:{invalidWhen:'条件失效'},...overrides});
  appendEvidence(journal,e,{clock:()=>ts+1});
  return {code,name,price,type,ts,date:'20261112',prob,void:false,signalId:e.signalId,
    evidenceFingerprint:e.evidenceFingerprint,evidenceArchiveStatus:'archived',strategyVersion:e.strategyVersion};
 }
 function put(signals){
  const raw=JSON.stringify({signals,hits:999,weights:{a:17}});
  fs.writeFileSync(stats,raw,{mode:0o600});return raw;
 }
 const series={code,name,sourceAt:stamp(following,'15:00:00'),receivedAt:closed,kind:'provider',src:'local-isolated',
  priceBasis:'unadjusted',adjust:'unadjusted',rows:[
   {date,open:9.3,high:10,low:9.2,close:10,pct:10,volume:4000},
   {date:following,open:10.1,high:10.45,low:10,close:10.2,pct:2,volume:3600}
  ]};
 const stage=(day=following,now=stamp(day),data=series)=>learningBatch(root,
   {day,klines:new Map(data?[[code,data]]:[])},now);
 const publish=(day=following,now=stamp(day),data)=>{
  saveLearning(root,stage(day,now,data),()=>true);
  return learningView(stats,now).learning;
 };
 return {stats,file,root,journal,series,put,original,stage,publish};
}
test('distinct auction, relay and trend outcomes reuse original targets and immutable conditions',t=>{
 const {stats,file,put,original,publish}=workspace(t);
 const raw=put([original(),original('auczt'),original('yier')]);
 const report=publish();
 assert.equal(report.matured,3);
 assert.equal(report.factors.length,3);
 assert.equal(report.weightsChanged,false);
 assert.equal(report.canPromote,false);
 assert.equal(report.independentlyVerified,false);
 const [trend,auction,relay]=report.samples;
 assert.deepEqual([trend.price,trend.ts,trend.result.maxGain,trend.result.closeGain,
   trend.result.quality,trend.hit],[9.5,stamp(date,'10:00:00'),4.5,2,'ok',true]);
 assert.deepEqual([auction.event,auction.hit,auction.result.date],['当日封板',true,date]);
 assert.deepEqual([relay.event,relay.hit,relay.result.hit],['次日封板',false,true]);
 assert.deepEqual(report.factors.map(f=>[f.samples,f.wins,f.averagePct]),[[1,1,2],[1,1,null],[1,0,2]]);
 assert.equal(fs.readFileSync(stats,'utf8'),raw);
 assert.equal(fs.statSync(file).mode&0o777,0o600);
});
test('no maturity before settlement, no day skipping, no restart duplication, history retains first reviewed day',t=>{
 const {put,original,publish,series,stage}=workspace(t);
 put([original()]);
 const early=publish(following,stamp(following,'15:09:59'));
 assert.deepEqual([early.pending,early.matured,early.added],[1,0,0]);
 assert.equal(publish(following,closed,null).pending,1);
 const [first,second]=[publish(),publish()];
 assert.deepEqual(first,second);
 assert.equal(stage(following,closed+1),null);
 assert.equal(second.added,1);
 assert.equal(second.history.length,1);
 const next=publish(later);
 assert.equal(next.added,0);
 assert.deepEqual(next.history.map(r=>[r.day,r.added,r.matured]),[[following,1,1],[later,0,1]]);
 const gap=structuredClone(series);
 gap.rows[1].date=later;gap.receivedAt=stamp(later);gap.sourceAt=stamp(later,'15:00:00');
 assert.equal(publish(later,stamp(later),gap).matured,0);
});
test('non-production, withdrawn, incomplete and post-hoc samples never receive weight or prediction credit',t=>{
 const {put,original,publish}=workspace(t);
 const s=original();
 for(const patch of [{hist:true},{category:'research'},{category:'observation'},
  {canRecommend:false},{canNotify:false},{canLearn:false},{category:'dated-stock-observation'},{imported:true},{backfill:true},{learningEligible:false},
  {kind:'archive'},{quoteSource:'WB122'},{evidenceArchiveStatus:'unavailable'},{void:true},{revoked:true},
  {riskBlocked:true},{eventTarget:'ztNext'},{type:'unrecognised'},{price:10},{name:'错误身份'},
  {strategyVersion:'mismatch'},{ts:s.ts+1},{resolved:{mode:'历史回测'}},{signalId:undefined},
  {nd:{hit:true,date:following,mode:'次日'}},{resolved:{limitUp:true,maxGain:.2}}]){
  put([{...s,...patch}]);
  const result=publish();
  assert.equal(result.matured,0,JSON.stringify(patch));
  assert.equal(result.excluded,1);
  assert.deepEqual(result.factors,[]);
 }
 put([original('trendsig',{conditions:[]})]);
 assert.equal(publish().excluded,1);
});
test('conflicts and identical duplicates stay separate from the original denominator',t=>{
 const {put,original,publish}=workspace(t);
 const s=original();
 put([s,s,null]);
 const first=publish();
 assert.deepEqual([first.excluded,first.matured,first.reasons.duplicate],[2,1,1]);
 put([s,{...s,price:8}]);
 assert.equal(publish().excluded,2);
 put([{...s,nd:{...first.samples[0].result,hit:false}}]);
 assert.equal(publish().reasons.conflict,1);
});
test('do not silently promote tampered journal, unsuitable provider or future receipt',t=>{
 const {put,original,publish,journal,series}=workspace(t);
 const s=original();
 put([s]);
 for(const patch of [{source:'archive'},{adjust:'qfq'},{receivedAt:closed+1},{symbol:'000002'},
   {name:'另一证券'},{src:'csv'},{sourceAt:null},{sourceAt:closed+1},{providerAuthenticated:false},
    {sourceTimestamp:closed+1},{sourceAt:stamp(following,'14:59:59')},{sourceAt:stamp(date)},
    {rows:[series.rows[0],{...series.rows[1],pct:10}]},
    {mock:true},{kind:'research'},{learningEligible:false}]){
  assert.equal(publish(following,closed,{...series,...patch}).matured,0);
 }
 const evidence=path.join(journal,date,code,s.signalId+'.json');
 fs.writeFileSync(evidence,'{}');
 assert.equal(publish().reasons.unverified,1);
});
test('stale worker, lost ownership and corrupt or changed archives fail closed without damaging existing evidence',t=>{
 const {stats,file,root,put,original,publish,stage}=workspace(t);
 assert.equal(stage(),null);
 put([original()]);
 const delayed=stage();
 assert.throws(()=>saveLearning(root,delayed,()=>false));
 assert.equal(fs.existsSync(file),false);
 publish();
 const originalReport=fs.readFileSync(file,'utf8');
 assert.throws(()=>saveLearning(root,delayed,()=>true));
 assert.equal(fs.readFileSync(file,'utf8'),originalReport);
 fs.writeFileSync(file,originalReport.replace('"weightsChanged":false','"weightsChanged":true'));
 assert.equal(learningView(stats,closed).learningUnavailable,true);
 assert.throws(()=>stage());
 fs.writeFileSync(file,originalReport);
 put([]);
 assert.equal(learningView(stats,closed).learning,null);
 assert.equal(fs.readFileSync(file,'utf8'),originalReport);
});

const {publication}=require('../src/selection/publication');
const {rememberFirst,firstObservations}=require('../src/selection/learning-observations');
const {followUp}=require('../src/selection/follow-up');
const {fixture,day:realisticDay,now:realisticTime}=require('./fixtures/personal-relay.cjs');
const {targetFor,digest,savedView}=require('../src/selection/checkpoint');
function persistPools(root,view){
 const file=targetFor(path.join(root,'data'),view.day);
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 const data={view,quotes:[]};
 fs.writeFileSync(file,JSON.stringify({...data,sha256:digest(data)}),{mode:0o600});
 return savedView(path.join(root,'data'),view.day);
}
test('first observed score survives pool revisions, exits, restart and re-entry without any sample admission',t=>{
 const {root,stage}=workspace(t);
 const views=publication(fixture(),realisticTime).view;
 views.completedAt=realisticTime;
 rememberFirst(views,null,realisticTime);
 assert.deepEqual(views.firstObservations,[]);
 const a=persistPools(root,views);
 const original=firstObservations(a).find(r=>r.poolId==='relay-first');
 assert.ok(original);
 const b=structuredClone(a);
 const pool=b.pools.find(p=>p.id==='relay-first');
 const row=pool.items.find(r=>r.code===original.code);
 Object.assign(row,{score:1,signalId:'a'.repeat(64),entry:{price:42,changePct:null},selectedAt:realisticTime+1});
 row.risks.push('新增风险');
 b.completedAt++;
 rememberFirst(b,a,b.completedAt);
 assert.deepEqual(b.firstObservations,[original]);
 const c=structuredClone(b);
 for(const p of c.pools)p.items=[];
 c.completedAt++;
 rememberFirst(c,b,c.completedAt);
 const restored=persistPools(root,c);
 assert.deepEqual(firstObservations(restored).find(r=>r.poolId==='relay-first'&&r.code===original.code),original);
 b.completedAt=restored.completedAt+1;
 rememberFirst(b,restored,b.completedAt);
 assert.deepEqual(b.firstObservations,[original]);
 const day='2026-12-28',at=stamp(day),today=publication({day},at).view;
 today.completedAt=at;
 rememberFirst(today,b,at);
 assert.deepEqual(firstObservations(today),[]);
 const reviewed=followUp(today,b,{klines:new Map()},at).find(r=>r.signalId===original.signalId);
 assert.deepEqual([reviewed.entry,reviewed.score,reviewed.risks],[original.entry,original.score,original.risks]);
 assert.equal(reviewed.category,'observation');
 assert.equal(reviewed.state,'unknown');
 assert.equal(reviewed.sinceEntryPct,null);
 assert.equal(reviewed.learningEligible,false);
 assert.equal(stage(),null);
});
test('retained cards, invalid clocks and inconsistent first records cannot create new observations',()=>{
 const v=publication(fixture(),realisticTime).view;
 v.completedAt=realisticTime;
 rememberFirst(v,null,realisticTime);
 const row=firstObservations(v)[0];
 assert.equal(row.day,realisticDay);
 assert.throws(()=>firstObservations({...v,firstObservations:[{...row,learningEligible:true}]}));
 assert.throws(()=>firstObservations({...v,firstObservations:[{...row,selectedAt:realisticTime+1}]}));
 assert.throws(()=>firstObservations({...v,firstObservations:[row,row]}));
 assert.throws(()=>rememberFirst({...v},v,realisticTime-1));
 for(const p of v.pools)p.status='retained';
 assert.deepEqual(firstObservations(v),[]);
});
test('the shared worker updates an original archive without a page and restores the same counts after restart',async t=>{
 const {createPools}=require('../src/server/personal-pools');
 const {scan}=require('../src/selection/scan');
 const {root,put,original,series,stats}=workspace(t);
 const source=original();
 const raw=put([source]);
 const dir=path.join(root,'.kline_cache');
 fs.mkdirSync(dir,{mode:0o700});
 fs.writeFileSync(path.join(dir,code+'.json'),JSON.stringify(series),{mode:0o600});
 let runs=0;
 async function cycle(){
  const scheduler=createPools({file:path.join(root,'data','personal-daily.json'),engine:'isolated',
   clock:()=>closed,read:async request=>{
    runs++;
    const result=scan(root,request.now);
    return {status:200,result};
   }});
  try{await scheduler.poll(()=>true,()=>{});}
  finally{scheduler.close();}
  return learningView(stats,closed).learning;
 }
 const initial=await cycle();
 assert.equal(initial?.added,1);
 assert.equal(initial.samples[0].signalId,source.signalId);
 assert.deepEqual(await cycle(),initial);
 assert.equal(runs,1);
 assert.equal(fs.readFileSync(stats,'utf8'),raw);
 put([{...source,withdrawn:true}]);
 const revoked=await cycle();
 assert.deepEqual([revoked?.matured,revoked?.added,revoked?.excluded],[0,0,1]);
 assert.equal(runs,2);
});
