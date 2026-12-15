'use strict';
// Existing scheduler integration only: no new timer, worker, data provider,
// database, or wire call. All bindings come from the existing trusted owner.
// Adapter success is not evidence; reread the original archive after a call.
//
// Consumer status (batch40 #15, verified): RESEARCH-ISOLATED, deliberately
// not wired into the health/evidence main chain. No production owner exists
// yet that can supply the trusted bindings this executor requires
// (authorize, readExisting archive, cadence, routeFor, ownerEpoch) without
// inventing a new scheduler, archive or authorization surface — and the
// DTL rerun consumer registry that might one day own it is a separate
// batch/boundary. Wiring it to a fabricated owner would manufacture
// evidence activity, so it stays test-only until a real owner registers.
// tests/ops-consumer-status.test.js locks both halves: no production file
// references this module, and the isolation metadata below stays truthful.
// Activation requires: a named production owner, its original archive
// readback, original cadence/route bindings, and owner-epoch revocation —
// then this block and the isolation test must be updated together.
const EVIDENCE_FOLLOWUP_ISOLATION=Object.freeze({
 status:'research-isolated',productionConsumer:null,
 researchOnly:true,canTrade:false,canNotify:false,canTrain:false,
 accountMutated:false,productionWeightsChanged:false,independentlyVerified:false,
 activationRequirements:Object.freeze([
  'named-production-owner','original-archive-readback',
  'original-cadence-and-route-bindings','owner-epoch-revocation']),
});
const {assessEvidence,matchEvidenceSupply,planEvidenceFollowup,compareEvidenceAssessments}=require('./evidence-contract');
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=253402300799999;
const epochOK=v=>Number.isSafeInteger(v)&&v>=0||typeof v==='string'&&v.length>0&&v.length<=128;
const flags={researchOnly:true,canTrade:false,canNotify:false,canTrain:false,accountMutated:false,productionWeightsChanged:false,independentlyVerified:false};
async function runEvidenceFollowup(demand,{clock=Date.now,ownerEpoch,authorize,readExisting,verifyReceipt,verifyChange,verifyCounterSearch,
 cadence,routeFor,healthFor=()=>null,requestReanalysis,maxTasks=3,deadlineAt}={}){
 if(![clock,ownerEpoch,authorize,readExisting,verifyReceipt,cadence,routeFor,healthFor].every(f=>typeof f==='function')||
  requestReanalysis!==undefined&&typeof requestReanalysis!=='function'||
  !Number.isSafeInteger(maxTasks)||maxTasks<1||maxTasks>10||!stamp(deadlineAt))throw Error('E1 executor bindings or budget invalid');
 // Snapshot normalized demand before the first asynchronous archive read.
 demand=matchEvidenceSupply(demand).demand;
 const epoch=ownerEpoch(),startedAt=clock();
 if(!epochOK(epoch)||!stamp(startedAt)||deadlineAt<=startedAt||deadlineAt-startedAt>120000)throw Error('E1 owner or deadline invalid');
 let highWater=startedAt;
 const now=()=>{try{const t=clock();if(!stamp(t)||t<highWater)return null;highWater=t;return t;}catch{return null;}};
 const allowed=(action,proposal=null)=>{try{const t=now();return t!==null&&t<deadlineAt&&ownerEpoch()===epoch&&authorize(Object.freeze({action,proposal,demand,epoch,asOf:t}))===true;}catch{return false;}};
 const options={verifyReceipt,verifyChange,verifyCounterSearch};
 let before=null,after=null,archive=null,reason='complete',reanalysisRequested=false;
 const attempts=[],used=new Set();
 const read=async()=>{
  if(!allowed('read-archive'))return false;
  const cutoff=now();
  if(cutoff===null||cutoff>=deadlineAt)return false;
  const value=await readExisting(demand,{asOf:cutoff,epoch});
  if(!allowed('read-archive'))return false;
  if(!value||!Array.isArray(value.records))throw Error('E1 archive unavailable');
  const next={records:value.records,changes:value.changes??[],counterSearch:value.counterSearch??[]};
  const result=assessEvidence(demand,next.records,{...options,asOf:cutoff,changes:next.changes,counterSearch:next.counterSearch});
  archive=next;after=result;return true;
 };
 const finish=()=>({schemaVersion:1,status:reason,startedAt,finishedAt:now(),before,after,attempts,
  dispatchPerformed:attempts.some(x=>x.dispatched),transition:before&&after?compareEvidenceAssessments(before,after):null,
  reanalysisRequested,reanalysisExecuted:false,originalConclusionPreserved:true,...flags});
 try{
  if(!await read()){reason='owner-or-budget-invalid';return finish();}
  before=after;
  for(let i=0;i<maxTasks;i++){
   if(!allowed('plan')){reason='owner-or-budget-invalid';return finish();}
   const routes=new Map();
   const plan=planEvidenceFollowup(demand,archive.records,{...options,asOf:after.asOf,changes:archive.changes,counterSearch:archive.counterSearch,
    maxTasks:1,healthFor,sourceEligible:c=>{
     // Registration is not permission. Non-enabled routes remain unavailable.
     if(c.access!=='guarded-research'||used.has(c.group)||!allowed('select-source',c))return false;
     let r;try{r=routeFor(c);}catch{return false;}
     if(!r||typeof r.key!=='string'||!r.key||typeof r.session!=='string'||!r.session||
      !Number.isSafeInteger(r.minIntervalMs)||r.minIntervalMs<=0||typeof r.collect!=='function')return false;
     routes.set(c.sourceId,{key:r.key,session:r.session,minIntervalMs:r.minIntervalMs,collect:r.collect});return true;
    }});
   const proposal=plan.proposals[0];
   if(!proposal){reason=plan.purpose?'no-authorized-route':'complete';break;}
   const route=routes.get(proposal.sourceId);used.add(proposal.group);
   const attempt={sourceId:proposal.sourceId,group:proposal.group,purpose:proposal.purpose,dispatched:false,reused:false,transport:'not-dispatched'};
   attempts.push(attempt);
   if(!allowed('dispatch',proposal)){reason='owner-or-budget-invalid';return finish();}
   try{
    const result=await cadence(route.key,route.session,route.minIntervalMs,async()=>{
     if(!allowed('dispatch',proposal))throw Error('E1 dispatch revoked');
     attempt.dispatched=true;
     return route.collect(Object.freeze({demand,proposal,epoch,deadlineAt,guard:()=>allowed('dispatch',proposal)}));
    });
    attempt.reused=result?.reused===true;
    attempt.transport=result?.status==='fulfilled'?'fulfilled':result?.status==='rejected'?'rejected':'unknown';
   }catch{attempt.transport='rejected';}
   if(!allowed('read-archive')){reason='owner-or-budget-invalid';return finish();}
   if(!await read()){reason='owner-or-budget-invalid';return finish();}
   reason='attempt-budget-reached';
  }
  const transition=compareEvidenceAssessments(before,after);
  if(transition.reanalysisRequired&&requestReanalysis!==undefined){
   if(!allowed('request-reanalysis')){reason='owner-or-budget-invalid';return finish();}
   // The owner must deduplicate and recheck this guard at its original queue
   // write boundary. Acceptance is not actual analysis or correction execution.
   const receipt=await requestReanalysis(Object.freeze({demand,transition,epoch,deadlineAt,guard:()=>allowed('request-reanalysis')}));
   reanalysisRequested=allowed('request-reanalysis')&&receipt?.accepted===true;
  }
  return finish();
 }catch{reason='archive-or-owner-callback-failed';return finish();}
}
module.exports={runEvidenceFollowup,EVIDENCE_FOLLOWUP_ISOLATION};
