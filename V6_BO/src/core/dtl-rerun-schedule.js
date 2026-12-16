'use strict';
/**
 * Scheduled-entry wiring for the DTL incremental rerun (Issue #168).
 *
 * The original research agent (factor-research-agent, driven by the
 * not-yet-deployed templates in V6_BO/deploy/dtl-research/) is the scheduled
 * entry. When its private config carries a `dtlRerun` section, every
 * scheduled run: loads the owner-supplied evidence file, assesses readiness,
 * plans against the sealed previous state, dispatches through the original
 * runDailyCycle entry into executeDtlIncrementalRerun (plan journal ->
 * dispatch -> sealed result), then re-verifies the evidence is unchanged and
 * only then advances the sealed state. Failures/missing consumers never
 * advance state, so the next scheduled run retries exactly the keys that
 * never completed; completed keys are never re-dispatched for one plan.
 *
 * Consumers are original functions registered in code (or injected by a
 * code caller). Market consumers require a private original bound by actual
 * file SHA-256; unsupported keys continue to report missing-consumer. Nothing here trades, notifies,
 * changes formal strategy/weights/thresholds, or claims acceptance.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {assessDtlDataReceiptReadiness,planDtlIncrementalRerun,
 executeDtlIncrementalRerun,dtlRerunConsumerMap,DTL_READINESS_CATALOG}
 =require('./dtl-data-receipt-readiness');
const {readJson}=require('./forward-tracking-store');
const {safeNew}=require('../../scripts/factor-shadow-evolution');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sealed=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const inside=(a,b)=>a===b||a.startsWith(b+path.sep);

// Original-owner consumer registry: key -> consume fn or {consume,withdraw}.
// Owners register here in code review; config JSON can never inject code.
const {createOriginalMarketConsumers,originalMarketInputIdentities}=require('./dtl-original-market-consumers');
const {createOriginalResearchConsumers,originalResearchInputIdentities}=require('./dtl-original-research-consumers');
const originalConsumers=options=>Object.freeze({...createOriginalMarketConsumers(options),...createOriginalResearchConsumers(options)});
const originalInputIdentities=(evidence,options)=>[
 ...originalMarketInputIdentities(evidence,options),...originalResearchInputIdentities(evidence,options)];
const DTL_RERUN_CONSUMERS=originalConsumers();
// Explicit gaps from PR-C remain for each original key without a real consumer.
const DTL_RERUN_CONSUMER_GAPS=Object.freeze(DTL_READINESS_CATALOG.filter(c=>
 !DTL_RERUN_CONSUMERS[c.key]).map(c=>
 Object.freeze({key:c.key,conditionIds:Object.freeze([...c.conditionIds]),
  owner:c.owner,kind:c.kind,missingActions:Object.freeze(['consume','withdraw']),
  gap:'no-original-consumer-in-repo',
  resolution:'catalog owner registers consume/withdraw in code review'})));
// Machine-readable registry state: which keys have a real handler (injected
// or registered above) and which remain explicit gaps. A key leaves the
// gap list per action only when a real function is present.
function dtlRerunRegistryReport(consumers){
 const map=dtlRerunConsumerMap(consumers??DTL_RERUN_CONSUMERS);
 const gaps=map.rows.filter(r=>r.missingActions.length).map(r=>({
  key:r.key,conditionIds:r.conditionIds,owner:r.owner,kind:r.kind,
  missingActions:r.missingActions,gap:'no-original-consumer-in-repo',
  resolution:'catalog owner registers consume/withdraw in code review'}));
 return{schemaVersion:1,scope:'dtl-rerun-consumer-registry-report',
  registryValid:map.registryValid,totalKeys:map.totalKeys,
  registeredConsume:map.registeredConsume,
  registeredWithdraw:map.registeredWithdraw,
  fullyRegistered:map.rows.filter(r=>!r.missingActions.length).length,
  gaps,acceptanceClaimed:false,canTrade:false,researchOnly:true};
}


function validateDtlRerunSection(section,{outputDir,cycle}={}){
 if(!record(section)||section.schemaVersion!==1||
    section.mode!=='v6-dtl-rerun-schedule'||
    Object.keys(section).some(k=>!['schemaVersion','mode','evidenceFile',
     'journalDir','admission'].includes(k))||
    !record(section.admission)||
    Object.keys(section.admission).some(k=>!['authorized','researchOnly',
     'canTrade'].includes(k))||
    section.admission.authorized!==true||
    section.admission.researchOnly!==true||
    section.admission.canTrade!==false)
  throw Error('dtl-rerun-config-rejected');
 const evidenceFile=safeNew(section.evidenceFile);
 const journalDir=safeNew(section.journalDir);
 const out=safeNew(outputDir);
 // Journal/state live inside the agent's private outputDir (held under the
 // agent lock); evidence is an owner original outside it, like the config.
 if(!inside(journalDir,out)||journalDir===out)
  throw Error('dtl-rerun-journal-outside-agent-output-rejected');
 if(inside(evidenceFile,out))
  throw Error('dtl-rerun-evidence-inside-agent-output-rejected');
 for(const value of Object.values(cycle??{})){
  if(typeof value!=='string')continue;
  const target=path.resolve(value);
  if(inside(evidenceFile,target)||inside(target,evidenceFile))
   throw Error('dtl-rerun-evidence-overlap-rejected');
 }
 return section;
}

function loadEvidence(section){
 let value;
 try{value=readJson(safeNew(section.evidenceFile));}
 catch(e){
  if(e.code==='ENOENT')return{status:'evidence-missing',evidence:null,
   evidenceHash:null};
  return{status:'evidence-invalid',evidence:null,evidenceHash:null};
 }
 if(!record(value)||value.schemaVersion!==1||
    value.mode!=='v6-dtl-rerun-evidence'||!record(value.evidence)||
    Object.keys(value).some(k=>!['schemaVersion','mode','evidence'].includes(k)))
  return{status:'evidence-invalid',evidence:null,evidenceHash:null};
 return{status:'evidence-loaded',evidence:value.evidence,
  evidenceHash:hash(value.evidence)};
}

const stateFileOf=section=>path.join(safeNew(section.journalDir),
 'dtl-rerun-state.json');
function readState(section){
 let value;
 try{value=readJson(stateFileOf(section));}
 catch(e){
  if(e.code==='ENOENT')return{status:'no-state',previous:null};
  return{status:'state-blocked',previous:null};
 }
 const{fingerprint,...body}=record(value)?value:{};
 if(!record(value)||value.schemaVersion!==1||
    value.mode!=='v6-dtl-rerun-state'||!sealed(fingerprint)||
    hash(body)!==fingerprint||!record(value.readiness)||
    !sealed(value.readiness.fingerprint)||
    !Array.isArray(value.readiness.rows))
  return{status:'state-blocked',previous:null};
 return{status:'state-loaded',previous:value.readiness};
}
function writeState(section,current,now){
 const dir=safeNew(section.journalDir);
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const body={schemaVersion:1,mode:'v6-dtl-rerun-state',updatedAt:now,
  readiness:current,acceptanceClaimed:false,canTrade:false,researchOnly:true};
 const sealedBody={...body,fingerprint:hash(body)};
 const file=stateFileOf(section);
 const tmp=path.join(dir,'.dtl-rerun-state-'+process.pid+'-'+
  crypto.randomBytes(6).toString('hex')+'.tmp');
 try{
  const fd=fs.openSync(tmp,'wx',0o600);
  try{fs.writeFileSync(fd,JSON.stringify(sealedBody,null,2)+'\n');
   fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  fs.renameSync(tmp,file);
  const dfd=fs.openSync(dir,'r');
  try{fs.fsyncSync(dfd);}finally{fs.closeSync(dfd);}
 }catch(e){try{fs.unlinkSync(tmp);}catch{}throw e;}
 return sealedBody.fingerprint;
}

// Bounded summary that may ride on the agent event/status surface. Never
// carries evidence payloads or private paths.
function dtlSummary(status,{actualDispatch=false,planFingerprint=null,
    stateAdvanced=false,reverified=false}={}){
 return{dtlRerunStatus:status,dtlActualDispatch:actualDispatch===true,
  dtlPlanFingerprint:sealed(planFingerprint)?planFingerprint:null,
  dtlStateAdvanced:stateAdvanced===true,dtlReverified:reverified===true};
}
const RETRYABLE=new Set(['completed-with-failures','evidence-missing',
 'evidence-invalid','state-blocked','journal-blocked',
 'interrupted-plan-requires-audit','admission-rejected']);

// Perception identity for the scheduled entry: evidence content + consumer
// registration, so an evidence correction or a newly registered consumer
// re-triggers the rerun instead of reading as an unchanged replay.
function dtlPerception(section,consumers){
 const loaded=loadEvidence(section);
 const map=dtlRerunConsumerMap(consumers??DTL_RERUN_CONSUMERS);
 return{evidenceStatus:loaded.status,evidenceHash:loaded.evidenceHash,
  originalInputs:originalInputIdentities(loaded.evidence),
  consumerRegistration:map.rows.map(r=>[r.key,r.registered.consume,
   r.registered.withdraw])};
}

// Prepare the dtlRerun argument for runDailyCycle. Read-only: loads
// evidence + sealed previous state, assesses current readiness. A missing /
// invalid evidence file or corrupt state blocks only the rerun (fail-closed,
// actualDispatch:false); the research cycle itself is unaffected.
function prepareDtlRerun(section,{now,consumers}={}){
 const loaded=loadEvidence(section);
 if(loaded.status!=='evidence-loaded')
  return{ready:false,summary:dtlSummary(loaded.status)};
 const state=readState(section);
 if(state.status==='state-blocked')
  return{ready:false,summary:dtlSummary('state-blocked')};
 const current=assessDtlDataReceiptReadiness({asOf:now,
  evidence:loaded.evidence});
 return{ready:true,current,previous:state.previous,
  evidenceHash:loaded.evidenceHash,
  originalInputs:originalInputIdentities(loaded.evidence,
   {readyKeys:current.rows.filter(r=>r.status==='ready-to-consume').map(r=>r.key)}),
  arg:{previous:state.previous,current,
   consumers:consumers??originalConsumers({evidence:loaded.evidence,asOf:now,journalDir:safeNew(section.journalDir)}),
   admission:{authorized:true,researchOnly:true,canTrade:false},
   journalDir:safeNew(section.journalDir),now}};
}
function previewDtlRerun(section,{now,consumers}={}){
 const prepared=prepareDtlRerun(section,{now,consumers});
 if(!prepared.ready)return prepared.summary;
 const plan=planDtlIncrementalRerun(prepared.previous,prepared.current);
 return dtlSummary(plan.rerunOriginalConsumers.length||
  plan.withdrawPriorProjection.length?'preview-plan-ready'
  :'preview-nothing-to-dispatch',
  {planFingerprint:plan.planFingerprint});
}

// After dispatch: re-verify the evidence file still assesses to the same
// readiness fingerprint (an original corrected mid-run must be replanned,
// not sealed over), then advance state only on a fully sealed success.
// already-executed advances only when the sealed prior result succeeded.
function settleDtlRerun(section,{now,prepared,dtlDispatch}={}){
 if(!prepared?.ready)return prepared?.summary??dtlSummary('evidence-invalid');
 const dispatch=record(dtlDispatch)?dtlDispatch:{};
 const status=typeof dispatch.status==='string'?dispatch.status
  :'journal-blocked';
 const loaded=loadEvidence(section);
 let reverified=false;
 if(loaded.status==='evidence-loaded'){
  try{
   const originalInputs=originalInputIdentities(loaded.evidence,
    {readyKeys:prepared.current.rows.filter(r=>r.status==='ready-to-consume').map(r=>r.key)});
   reverified=assessDtlDataReceiptReadiness({asOf:now,
    evidence:loaded.evidence}).fingerprint===prepared.current.fingerprint&&
    originalInputs.every(r=>r.status==='bound'||r.status==='unbound')&&
    hash(originalInputs)===hash(prepared.originalInputs);
  }
  catch{reverified=false;}
 }
 const succeeded=(status==='completed'||status==='nothing-to-dispatch'||
  (status==='already-executed'&&
   ['completed','nothing-to-dispatch'].includes(dispatch.priorStatus)))&&
  dispatch.journal?.resultPersisted!==false;
 let stateAdvanced=false;
 const expectedPlan=planDtlIncrementalRerun(prepared.previous,
  prepared.current).planFingerprint;
 const planBound=dispatch.planFingerprint===expectedPlan;
 const currentState=readState(section);
 const monotonic=currentState.status!=='state-blocked'&&
  (currentState.previous?.fingerprint??null)===
   (prepared.previous?.fingerprint??null);
 if(succeeded&&reverified&&planBound&&monotonic){
  try{writeState(section,prepared.current,now);stateAdvanced=true;}
  catch{/* state stays behind; next run replans idempotently */}
 }
 return dtlSummary(status,{actualDispatch:dispatch.actualDispatch,
  planFingerprint:dispatch.planFingerprint,stateAdvanced,reverified});
}

// Dispatch when the research cycle itself is not ready to run: the rerun
// must not depend on (or be lost inside) a needs-data cycle throw. When the
// cycle is ready the agent passes prepared.arg to runDailyCycle instead, so
// dispatch stays inside the original entry either way.
const executePreparedDtlRerun=prepared=>
 executeDtlIncrementalRerun(prepared.arg);

// Read-only evidence supply for the formal system-readiness caller
// (server.js systemReadinessFor -> buildSystemReadiness({dtlEvidence})).
// Reuses the same dtlRerun section contract and evidence envelope as the
// scheduled rerun, so readiness and rerun can never read different
// originals. Never throws and never writes: unconfigured/missing evidence
// is {} (every check waiting), a corrupt config/section/evidence original
// is a non-object marker the assessor verdicts invalid-receipt for every
// check (fail-closed, visible, not silently waiting). No private path or
// evidence payload is disclosed beyond the evidence object itself, which
// the assessor only validates and fingerprints.
const INVALID_EVIDENCE=Object.freeze([]);
function dtlEvidenceForReadiness(section){
 try{
  if(section===null||section===undefined)
   return{status:'evidence-unconfigured',dtlEvidence:{}};
  if(!record(section)||section.schemaVersion!==1||
     section.mode!=='v6-dtl-rerun-schedule'||
     Object.keys(section).some(k=>!['schemaVersion','mode','evidenceFile',
      'journalDir','admission'].includes(k))||
     typeof section.evidenceFile!=='string'||!section.evidenceFile||
     typeof section.journalDir!=='string'||!section.journalDir||
     !record(section.admission)||
     Object.keys(section.admission).some(k=>!['authorized','researchOnly',
      'canTrade'].includes(k))||
     section.admission.authorized!==true||
     section.admission.researchOnly!==true||
     section.admission.canTrade!==false)
   return{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};
  const loaded=loadEvidence(section);
  if(loaded.status==='evidence-loaded')
   return{status:'evidence-loaded',dtlEvidence:loaded.evidence};
  if(loaded.status==='evidence-missing')
   return{status:'evidence-missing',dtlEvidence:{}};
  return{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};
 }catch{return{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};}
}
// configFile is the same private factor-research-agent config JSON the
// scheduled entry consumes; only its dtlRerun section is read. An unset
// path is unconfigured (waiting), a pointed-at but unreadable/corrupt
// config is invalid (fail-closed), a valid config without the section is
// unconfigured. A missing config file is evidence-missing (waiting): the
// owner original has not been supplied yet, which is not corruption.
function readDtlEvidenceForReadiness(configFile){
 try{
  if(configFile===null||configFile===undefined||configFile==='')
   return{status:'evidence-unconfigured',dtlEvidence:{}};
  if(typeof configFile!=='string')
   return{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};
  let config;
  try{config=readJson(safeNew(configFile));}
  catch(e){
   return e.code==='ENOENT'
    ?{status:'evidence-missing',dtlEvidence:{}}
    :{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};
  }
  if(!record(config))
   return{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};
  return dtlEvidenceForReadiness(config.dtlRerun??null);
 }catch{return{status:'evidence-invalid',dtlEvidence:INVALID_EVIDENCE};}
}
module.exports={DTL_RERUN_CONSUMERS,DTL_RERUN_CONSUMER_GAPS,
 dtlRerunRegistryReport,validateDtlRerunSection,loadEvidence,
 executePreparedDtlRerun,dtlEvidenceForReadiness,readDtlEvidenceForReadiness,
 readState,writeState,dtlPerception,prepareDtlRerun,previewDtlRerun,
 settleDtlRerun,dtlSummary,DTL_RERUN_RETRYABLE:RETRYABLE};
