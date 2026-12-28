'use strict';
// Only the repository's existing controlled fixture, original observer/runtime and a disposable filesystem.
// The final callback is an in-memory counter. Nothing below imports a delivery client, gateway or trading adapter.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{createRequire}=require('node:module');
const base=path.resolve('tests/decision-evidence-integration.test.js');
const source=fs.readFileSync(base,'utf8'),end=source.indexOf("\ntest('real runtime");
assert(end>100&&end<6000);
const {day,at,fixture,rawQuote,createPaperPlanObservationStore,observePaperPlans,createDecisionEvidenceRuntime}=
 new Function('require',source.slice(0,end)+'\nreturn {day,at,fixture,rawQuote,createPaperPlanObservationStore,observePaperPlans,createDecisionEvidenceRuntime};')(createRequire(base));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'persist-guard-')),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const out={sha:process.env.AUDIT_SHA,at:new Date().toISOString(),node:process.version,fixture:hash(source),files:{},scope:'temporary synthetic plan. Only original scheduler tick, observer and persistence. A private callback counts in memory and returns false. No transport, broker, account, registration or notification. Not evidence of actual repeated delivery.',transportCalls:0,scenarios:{}};
for(const p of ['src/core/paper-plan-observation-store.js','src/core/paper-plan-observer.js','src/server/decision-evidence-runtime.js','src/server/risk-workbench-runtime.js'])out.files[p]=hash(fs.readFileSync(p));
const {plan,book}=fixture(),input=hash(JSON.stringify({plan,book}));
let now=at(day,'10:00:01');const clock=()=>now;
function setup(dir,receipts){
 const store=createPaperPlanObservationStore({root:dir,clock,canWrite:()=>true});
 const runtime=createDecisionEvidenceRuntime({clock,isPrimary:()=>true,session:()=>({day,continuous:true}),readArchive:async()=>({ok:true,state:{plans:[plan]}}),readContext:async()=>{
  const quote=rawQuote(now-1000);
  return {now,book,quotes:{[plan.code]:quote},calendar:{isOpen:d=>d===day},exitEligibilityByPlan:{[plan.id]:{allowed:true,reason:'隔离试验，内存计数',checkedAt:now,quoteAt:quote.quoteAt}}};
 },observe:observePaperPlans,store,privateReady:()=>true,sendPrivate:async a=>{receipts.push({id:a.id,original:a.observationId,at:now});return false;}});
 return {store,runtime};
}
async function state(store){
 try{let d=await store.read({day});return{status:d.status,revision:d.revision,n:d.records.length,alerts:d.alerts.map(a=>a.id),seen:d.records.map(r=>r.observedAt)};}catch(e){return {error:e.message};}
}
(async()=>{
 const initial=path.join(root,'origin'),folder=path.join(initial,day),index=path.join(folder,'manifest.json');
 const seen=[],prior=setup(initial,seen);
 assert.equal((await prior.runtime.tick()).status,'observing');
 const v1=fs.readFileSync(index);
 now+=5000;assert.equal((await prior.runtime.tick()).status,'observing');
 const v2=fs.readFileSync(index),tip=JSON.parse(v2).head.file;
 assert.equal(seen.length,1);out.initial={persisted:await state(prior.store),callback:seen,first:hash(v1),second:hash(v2)};
 now+=5000;
 for(const mode of ['control','missingHead','missingOldest','manifestMissing','validEarlierIndex','damagedIndex']){
  const target=path.join(root,mode),file=path.join(target,day,'manifest.json'),home=path.dirname(file);
  fs.cpSync(initial,target,{recursive:true});
  if(mode.startsWith('missing'))fs.renameSync(path.join(home,mode==='missingHead'?tip:JSON.parse(v1).head.file),path.join(root,'saved-'+mode));
  if(mode==='manifestMissing')fs.renameSync(file,path.join(root,'saved-index'));
  if(mode==='validEarlierIndex')fs.writeFileSync(file,v1);
  if(mode==='damagedIndex')fs.writeFileSync(file,v2.subarray(0,11));
  const events=[],{runtime,store}=setup(target,events);const before=await state(store);
  const {status,lastSuccessAt,lastError,accountMutated}=await runtime.tick();
  const final=await state(setup(target,events).store);
  const batches=fs.readdirSync(home).filter(f=>/^\d+-/.test(f));
  out.scenarios[mode]={before,status,lastSuccessAt,lastError,accountMutated,final,callbacks:events,oldIdReintroduced:events.some(a=>a.id===seen[0].id),files:batches.length,revisions:batches.map(f=>parseInt(f))};
 }
 assert.equal(out.scenarios.control.callbacks.length,0);assert.equal(out.scenarios.control.final.n,3);
 assert.equal(out.scenarios.missingHead.callbacks.length,0);assert.equal(out.scenarios.damagedIndex.callbacks.length,0);
 assert.deepEqual(await state(prior.store),out.initial.persisted);assert.equal(input,hash(JSON.stringify({plan,book})));
 out.untouched=true;console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
