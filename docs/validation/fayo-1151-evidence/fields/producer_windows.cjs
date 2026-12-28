'use strict';
// #168 SYS42, STR13. Node 22 in V6_BO. Use the original five-window writer,
// its synthetic research calendar and compatible Tencent test bars.
// The archived bytes are read once, then reimported into isolated private roots.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('tests/pick-producer-freeze.test.js'));
const file=fs.readFileSync(path.resolve('tests/pick-producer-freeze.test.js'),'utf8');
const a=file.indexOf('\ntest('),b=file.indexOf(' const cfg=setup(t),originDay='),c=file.indexOf(' const early=',b),
 d=file.indexOf(' const dates=',c),e=file.indexOf(' const before=',d);
assert.ok(a>0&&b>a&&c>b&&d>c&&e>d);
const callbacks=[];
async function run(){
 const {cfg,originAt,frozen,originDay,now,store,dailyReview,readPickReviewResearch}=Function('require','t',
  file.slice(0,a)+file.slice(b,c)+file.slice(d,e)+'\nreturn {cfg,originAt,frozen,originDay,now,store,dailyReview,readPickReviewResearch}')(req,{after:f=>callbacks.push(f)});
 const rawOriginal=store.readEvents(path.join(cfg.root,originDay));
 assert.equal(rawOriginal.length,1);
 const writer=rawOriginal[0];assert.equal(writer.hash,frozen.hash);
 const worker=req('../src/server/research-workspace-job').runWorkspaceJob;

 const mutations=[
  ['entry-price',r=>r.raw.price=9],['risk',r=>r.raw.risk='high-risk'],
  ['source-clock',r=>r.raw.quoteAt=r.raw.receivedAt-=2000],
  ['quote-after-entry',r=>r.raw.quoteAt=originAt+1],
  ['revoked',r=>r.researchEvidence.revoked=true],
  ['withdrawn',r=>r.raw.withdrawn=true],
  ['grant',r=>r.raw.quality={authorized:false}],
  ['source',r=>r.researchEvidence.source='eastmoney'],
  ['ordinal',r=>r.ordinal=9],['input-hash',r=>r.inputHash='9'.repeat(64)],
  ['origin',r=>r.originalCode='600099'],
  ['state',(_,p)=>p.publicationStatus='published-empty-unconfirmed'],
  ['capture',(_,p)=>p.capturedAt+=1],
  ['day',(_,p)=>p.sourceDay='2026-10-22'],
  ['late-group',(_,p)=>p.sourceContext={day:originDay,stale:true}],
  ['receipt-key',(_,p)=>p.key='f'.repeat(64)],
  ['rule',(_,p)=>p.ruleFingerprint='2'.repeat(64)],
  ['version',(_,p)=>p.strategyVersion='unrelated'],
  ['producer',(_,p)=>p.producer='yier'],
  ['source-count',(_,p)=>p.sourceRowCount=0],
  ['task-issuer',r=>r.registration.producer='yier'],
  ['task-security',r=>r.registration.code='600099'],
  ['task-clock',r=>r.registration.capturedAt=originAt+10]
 ];
 const hits=[],realized=[],workerHits=[],controls=[],errors=[];
 let serial=0;
 for(const [name,edit,ok=false] of [['original',()=>{},true],...mutations,['restored',()=>{},true]]){
  const root=path.join(path.dirname(cfg.root),'isolated-'+(++serial)),part=path.join(root,originDay);
  const data=structuredClone(writer.data);
  edit(data.rows[0],data);
  const frozenCopy=store.appendEvent(part,writer.kind,data,{requestId:writer.requestId,now:writer.recordedAt});
  const options={...cfg,root,day:originDay,now:now+1000,includeAccountReview:false};
  try{
   const first=dailyReview({...options,save:true});
   const row=first.producerReview.rows[0],tasks=row?.tasks??[];
   const observations=tasks.filter(t=>t.status==='observed');
   const research=readPickReviewResearch(options),summary=research.producerStrategyEvaluation;
   const groups=summary.groups.filter(g=>g.observed);
   const result=await worker({root,workspaceRoot:cfg.workspaceRoot,calendarFile:cfg.calendarFile,
     action:'daily-pick-read',day:originDay,now:options.now},{authorize:cfg.authorize});
   assert.equal(result.ok,true);
   const released=result.result.producerStrategyEvaluation.groups.filter(g=>g.observed);
   assert.equal(first.producerReview.performanceCertified,false);
   assert.equal(summary.rankingCertified,false);
   assert.equal(summary.canTrade,false);
   assert.equal(research.strategyEvaluation.summary.selected,0);
   assert.equal(store.readEvents(part)[0].hash,frozenCopy.hash);
   if(ok){
    assert.equal(observations.length,5);
    assert.ok(observations.every(t=>Math.abs(t.changePct+5)<1e-8&&t.netReturn===null));
    assert.equal(groups.length,5);assert.equal(released.length,5);
    assert.ok([...groups,...released].every(g=>g.down===1&&g.netStrategyReturnPct===null));
    controls.push(name);
   }else{
    if(observations.length)hits.push(name);
    if(groups.length)realized.push(name);
    if(released.length)workerHits.push([name,released.length,released.filter(g=>g.up===1).length]);
   }
  }catch(e){errors.push({name,type:e.name,why:e.message.slice(0,72)})}
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,controls,denials:mutations.length,hits,realized,workerHits,errors}));
 if(errors.length||hits.length||realized.length||workerHits.length)process.exitCode=1;
 assert.deepEqual(store.readEvents(path.join(cfg.root,originDay)),rawOriginal);
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{for(const f of callbacks.reverse())f()});
