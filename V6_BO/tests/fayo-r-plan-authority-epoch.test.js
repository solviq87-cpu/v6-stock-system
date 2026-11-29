'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDecisionEvidenceRuntime}=require('../src/server/decision-evidence-runtime');
const day='2026-11-25',at=Date.parse(day+'T10:00:00+08:00');
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
function fixture(stage){
 let primary=true,authority=0;const entered=deferred(),release=deferred();
 const counts={archive:0,context:0,writes:0,sends:0};const alerts=new Set();
 const archive={ok:true,state:{plans:[{id:'isolated-plan',intendedDate:day,decisionAuthority:'fayo-decision-center'}]}};
 const pause=async(name,value)=>{if(stage===name){entered.resolve();await release.promise;}return value;};
 const runtime=createDecisionEvidenceRuntime({clock:()=>at,isPrimary:()=>primary,getAuthorityVersion:()=>authority,
  session:()=>({day,continuous:true}),privateReady:()=>true,
  readArchive:()=>{counts.archive++;return pause('archive',archive);},
  readContext:()=>{counts.context++;return pause('context',{now:at});},
  observe:()=>({records:[{id:'isolated-observation'}],alerts:[{id:'isolated-alert',day,quoteAt:at}]}),
  store:{append:async batch=>{
   counts.writes++;const fresh=batch.alerts.filter(a=>!alerts.has(a.id));fresh.forEach(a=>alerts.add(a.id));
   return pause('persist',{added:batch.records.length,duplicate:0,alerts:fresh});
  }},sendPrivate:async()=>{counts.sends++;return true;}});
 return {runtime,counts,entered:entered.promise,release:()=>release.resolve(),
  revokeAndRestore:()=>{primary=false;authority++;primary=true;}};
}
test('plan archive awaited across revoked and restored authority cannot start context or notify',async()=>{
 const x=fixture('archive'),pending=x.runtime.tick();await x.entered;x.revokeAndRestore();x.release();await pending;
 assert.equal(x.counts.context,0);assert.equal(x.counts.writes,0);assert.equal(x.counts.sends,0);
 assert.equal(x.runtime.status().completedSequence,null);
});
test('plan context awaited across authority ABA cannot persist or notify',async()=>{
 const x=fixture('context'),pending=x.runtime.tick();await x.entered;x.revokeAndRestore();x.release();await pending;
 assert.equal(x.counts.writes,0);assert.equal(x.counts.sends,0);assert.equal(x.runtime.status().completedSequence,null);
});
test('old observation receipt cannot publish success or notify after authority ABA',async()=>{
 const x=fixture('persist'),pending=x.runtime.tick();await x.entered;x.revokeAndRestore();x.release();await pending;
 assert.equal(x.counts.writes,1,'the original historical append may already have committed');
 assert.equal(x.counts.sends,0);assert.equal(x.runtime.status().lastSuccessAt,null);
 assert.equal(x.runtime.status().completedSequence,null);
});
test('a new authorized tick reloads the archive after a role transition and keeps original dedupe',async()=>{
 const x=fixture();await x.runtime.tick();assert.equal(x.counts.archive,1);assert.equal(x.counts.sends,1);
 x.revokeAndRestore();await x.runtime.tick();
 assert.equal(x.counts.archive,2);assert.equal(x.counts.writes,2);assert.equal(x.counts.sends,1);
});
test('existing explicit invalidation still cancels a pending plan context',async()=>{
 const x=fixture('context'),pending=x.runtime.tick();await x.entered;x.runtime.invalidate();x.release();await pending;
 assert.equal(x.counts.writes,0);assert.equal(x.counts.sends,0);
});
test('unchanged authority admits a fresh observation and sends only the original new alert',async()=>{
 const x=fixture();await x.runtime.tick();await x.runtime.tick();
 assert.deepEqual(x.counts,{archive:1,context:2,writes:2,sends:1});
 assert.equal(x.runtime.status().lastSuccessAt,at);
});
test('notice review receives an authority-bound availability callback, not only a restored Boolean',async()=>{
 // Isolate the caller contract. The original core's actual archived-plan,
 // account-epoch, quote and expiry checks run in paper-plan-observer.test.js.
 const core=require('../src/core/paper-plan-notice-review'),original=core.reviewPlanNotice;
 const entered=deferred(),release=deferred(),x=fixture();
 core.reviewPlanNotice=async(ref,{available})=>{entered.resolve();await release.promise;return {currentAllowed:available()};};
 try{
  const pending=x.runtime.reviewNotice({},()=>true);await entered.promise;x.revokeAndRestore();release.resolve();
  assert.equal((await pending).currentAllowed,false);
 }finally{core.reviewPlanNotice=original;}
});
test('actual saveCfg and centerEvidenceRuntime wiring fence the original plan job after re-promotion',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const cfg=source.match(/const saveCfg = \(\) => \{[\s\S]*?\n\};/)[0];
 const factory=source.match(/function centerEvidenceRuntime\(\)\{[\s\S]*?\n\}/)[0];
 const scheduler=require('../src/research/shortline-notice-scheduler'),entered=deferred(),release=deferred();
 let contexts=0;
 const context={S:{config:{pushRole:'primary'}},CFG_FILE:'isolated-config',atomicWrite:()=>true,userConfigStore:{persist:()=>1},_diskFail:()=>false,
  decisionEvidenceRuntime:null,centerEvidenceEnabled:()=>true,privReady:()=>false,
  marketDisplaySession:()=>({day:'20261125'}),isContinuousTrading:()=>true,planObservationStore:()=>({}),
  shortlineResearchDir:()=>'',isReplica:()=>context.S.config.pushRole==='replica',
  require:name=>{
   if(name.includes('shortline-notice-scheduler'))return scheduler;
   if(name.includes('decision-evidence-runtime'))return {createDecisionEvidenceRuntime:o=>createDecisionEvidenceRuntime({...o,clock:()=>at,
    readContext:async()=>{contexts++;return {now:at};},observe:()=>({records:[],alerts:[]}),
    store:{append:async()=>({added:0,duplicate:0,alerts:[]})}})};
   if(name.includes('limit-reason-evidence'))return {normalizeDay:()=>day};
   if(name.includes('research-workspace-job'))return {runWorkspaceJob:()=>{entered.resolve();return release.promise;}};
   throw Error('unexpected isolated dependency');
  }};
 vm.createContext(context);vm.runInContext(cfg+'\n'+factory+'\nthis.save=saveCfg;',context);
 const runtime=context.centerEvidenceRuntime(),pending=runtime.tick();await entered.promise;
 context.S.config.pushRole='replica';context.save();context.S.config.pushRole='primary';context.save();
 release.resolve({ok:true,state:{plans:[{id:'isolated-plan',intendedDate:day,decisionAuthority:'fayo-decision-center'}]}});await pending;
 assert.equal(contexts,0);assert.equal(runtime.status().planCount,0);assert.equal(runtime.status().completedSequence,null);
});
