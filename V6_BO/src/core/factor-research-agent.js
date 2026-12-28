'use strict';
// Bounded research agent: perception -> fixed plan -> existing gated cycle ->
// reflection. Neither memory nor this controller can authorize a model/trade.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readJson}=require('./forward-tracking-store');
const {validatePaths,checkSource,runDailyCycle}=require('./factor-daily-research-cycle');
const {discoverCaptures}=require('./factor-maturity-manifest');
const {currentResearchCodeFingerprint,verifySeedRegistrationMetadata,SEED_MODE}=require('./factor-candidate-prereg');
const {safeNew,writeNew}=require('../../scripts/factor-shadow-evolution');
const {acquireAccountGuard}=require('./account-process-lock');
const {validateDtlRerunSection,dtlPerception,prepareDtlRerun,
 previewDtlRerun,settleDtlRerun,dtlSummary,executePreparedDtlRerun,
 DTL_RERUN_RETRYABLE}
 =require('./dtl-rerun-schedule');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sealed=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const inside=(a,b)=>a===b||a.startsWith(b+path.sep);
const day=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const clockOk=t=>Number.isSafeInteger(t)&&t>0&&t<253402271999999; // bounded to four-digit China dates
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function privatePath(file){
 const result=safeNew(file);
 if(result.split(path.sep).some(p=>['config','configs','strategy','strategies'].includes(p)))
  throw Error('agent-private-path-rejected');
 return result;
}
function validateConfig(config){
 if(!config||config.schemaVersion!==1||config.mode!=='v6-factor-research-agent'||
    config.researchOnly!==true||config.canTrade!==false||
    Object.keys(config).some(k=>!['schemaVersion','mode','researchOnly','canTrade','cycle','outputDir','dtlRerun'].includes(k)))
  throw Error('agent-config-rejected');
 validatePaths(config.cycle);
 const out=privatePath(config.outputDir);
 for(const [key,value] of Object.entries(config.cycle))if(typeof value==='string'&&key!=='mode'){
  const target=path.resolve(value);
  if(inside(target,out)||inside(out,target))throw Error('agent-path-overlap-rejected');
  if(!['historyFile','picksFile','factorsFile'].includes(key))privatePath(value);
 }
 if(config.dtlRerun!==undefined){
  validateDtlRerunSection(config.dtlRerun,{outputDir:out,cycle:config.cycle});
  privatePath(config.dtlRerun.evidenceFile);
  privatePath(config.dtlRerun.journalDir);
 }
 return config;
}
function names(dir,pattern){
 safeNew(path.join(dir,'.agent-read-guard'));
 if(!fs.existsSync(dir))return [];
 const all=fs.readdirSync(dir);
 if(all.length>2000)throw Error('agent-evidence-limit');
 // Reject aliases before traversing any evidence; never follow a symlink.
 for(const name of all)safeNew(path.join(dir,name));
 return all.filter(n=>pattern.test(n)).sort();
}
function lineage(dir){
 return names(dir,/^(shadow-|prereg-).*\.json$/).map(name=>{
  const item=readJson(path.join(dir,name)),{fingerprint,...body}=item;
  const seed=item.mode===SEED_MODE;
  const prereg=seed||item.mode==='v6-shadow-candidate-prereg-v1';
  const expected=prereg?`prereg-${fingerprint?.slice(0,12)}.json`:
   `shadow-${item.trainingEnd}-${fingerprint?.slice(0,12)}.json`;
  if(item.schemaVersion!==1||!sealed(fingerprint)||hash(body)!==fingerprint||name!==expected||
     (!prereg&&item.mode!=='v6-factor-shadow-evolution-v1')||
     item.canTrade!==false||item.productionWeightsChanged!==false||
     ['autoPromotion','eligibleForPromotion','productionStrategyChanged','canNotify','verifiedLive']
       .some(key=>Object.hasOwn(item,key)&&item[key]!==false)||
     ['shadowOnly','researchOnly'].some(key=>Object.hasOwn(item,key)&&item[key]!==true))
   throw Error('agent-lineage-integrity-rejected');
  if(seed)verifySeedRegistrationMetadata(item);
  if(prereg&&!seed&&(!sealed(item.packFingerprint)||!sealed(item.algorithmFingerprint)||
     item.sealedBeforeFutureSignals!==true||!Number.isSafeInteger(item.registeredAt)||
     !Number.isSafeInteger(item.lastFrozenCapturedAt)||item.registeredAt<item.lastFrozenCapturedAt||
     !Array.isArray(item.frozenPrefixFingerprints)||item.frozenPrefixFingerprints.length<36||
     item.frozenPrefixFingerprints.some(f=>!sealed(f))||
     !Array.isArray(item.factorIds)||item.factorIds.length<2||
     item.factorIds.some(id=>!Number.isFinite(item.candidateWeights?.[id])||
      !Number.isFinite(item.acceptedWeights?.[id]))))throw Error('agent-prereg-metadata-rejected');
  return {name,fingerprint}; // No performance-driven action selection.
 });
}
function perceive(config,now,dtlConsumers){
 const cycle=config.cycle;
 const captures=fs.existsSync(cycle.captureDir)?discoverCaptures(cycle.captureDir,{now}):[];
 const frozen=captures.map(c=>({day:c.date,featureFingerprint:c.features.fingerprint,
  cohortFingerprint:c.cohort.fingerprint}));
 const archives=[];
 for(const date of names(cycle.trackingDir,/^\d{4}-\d{2}-\d{2}$/)){
  const dir=path.join(cycle.trackingDir,date,'forward-tracking-history');
  // Filenames alone: H5 payloads stay unopened until worker prereg/budget gates.
  archives.push([date,names(dir,/^\d{8}-\d{4}-\d{2}-\d{2}\.json$/)]);
 }
 const modelLineage=lineage(cycle.modelDir),inputs={};
 for(const key of ['historyFile','picksFile','factorsFile']){
  safeNew(cycle[key]);
  inputs[key]=fs.existsSync(cycle[key])?hash(readJson(cycle[key])):null;
 }
 let capture,observe;
 try{capture=checkSource(cycle,'capture',now);}catch{capture={status:'needs-data'};}
 try{observe=checkSource(cycle,'observe',now);}catch{observe={status:'needs-data'};}
 const sourceDay=capture.asOf??observe.asOf??null;
 const mode=capture.status==='ready'&&!frozen.some(c=>c.day===day(now))?'capture':'observe';
 const check=mode==='capture'?capture:observe;
 const ready=check.status==='ready';
 const localModel=process.env.V6_LOCAL_LEARNING_MODEL?hash({model:process.env.V6_LOCAL_LEARNING_MODEL,endpoint:process.env.V6_LOCAL_LEARNING_ENDPOINT||'http://127.0.0.1:11434',digest:process.env.V6_LOCAL_LEARNING_DIGEST||null}):null;
 const dtl=config.dtlRerun?dtlPerception(config.dtlRerun,dtlConsumers):null;
 const fingerprint=hash({config,inputs,frozen,archives,modelLineage,day:day(now),
  ...(localModel?{localModel}:{}),...(dtl?{dtl}:{}),
  code:currentResearchCodeFingerprint(),controller:hash(fs.readFileSync(__filename,'utf8'))});
 return {fingerprint,mode,ready,sourceDay,captureDays:frozen.length,
  nextAction:ready?`run-${mode}-research-cycle`:
   (observe.status==='skip-no-captured-signal-days'&&captures.length===0?
    'provide-causal-current-day-picks-and-factor-evidence':'provide-current-day-authorized-source')};
}
const STAGES=new Set(['perception','planning','reflection','idle','unconfigured']);
const STATUSES=new Set(['preview-ready','needs-data','research-cycle-completed-not-certified',
 'failed-stop-and-audit-before-retry','unchanged','unconfigured','blocked-invalid-agent-journal']);
const ACTIONS=new Set(['run-capture-research-cycle','run-observe-research-cycle',
 'provide-current-day-authorized-source','provide-causal-current-day-picks-and-factor-evidence',
 'await-next-source-or-research-lineage','audit-private-research-artifacts-before-retry',
 'provide-sealed-prior-research-or-explicit-preregistration','await-signals-frozen-after-preregistration',
 'await-independent-matured-h5-days','await-preregistered-prefix-h5-maturity','await-global-trial-budget','configure-private-research-agent']);
const DTL_STATUSES=new Set(['completed','completed-with-failures',
 'nothing-to-dispatch','already-executed','admission-rejected',
 'journal-blocked','interrupted-plan-requires-audit','in-flight','retry-exhausted','evidence-missing',
 'evidence-invalid','state-blocked','preview-plan-ready',
 'preview-nothing-to-dispatch']);
const {researchBoundary,allowedShadowStatus}=require('./factor-research-boundary');
function summary(value={}){
 return {stage:STAGES.has(value.stage)?value.stage:'reflection',
  status:STATUSES.has(value.status)?value.status:'failed-stop-and-audit-before-retry',
  nextAction:ACTIONS.has(value.nextAction)?value.nextAction:'audit-private-research-artifacts-before-retry',
  sourceDay:dateOk(value.sourceDay)&&(!clockOk(value.checkTime)||value.sourceDay<=day(value.checkTime))?value.sourceDay:null,
  captureDays:Number.isSafeInteger(value.captureDays)&&value.captureDays>=0?value.captureDays:0,
  shadowStatus:allowedShadowStatus(value.shadowStatus)?value.shadowStatus:null,
  ...(typeof value.modelName==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(value.modelName)&&/^[a-f0-9]{64}$/.test(value.modelDigest||'')?{modelName:value.modelName,modelDigest:value.modelDigest}:{}),
  ...(DTL_STATUSES.has(value.dtlRerunStatus)?{dtlRerunStatus:value.dtlRerunStatus,
   dtlActualDispatch:value.dtlActualDispatch===true,
   dtlPlanFingerprint:sealed(value.dtlPlanFingerprint)?value.dtlPlanFingerprint:null,
   dtlStateAdvanced:value.dtlStateAdvanced===true,
   dtlReverified:value.dtlReverified===true}:{}),
  version:Number.isSafeInteger(value.version)&&value.version>=0?value.version:null,
  eventFingerprint:sealed(value.eventFingerprint)?value.eventFingerprint:null,
  checkTime:clockOk(value.checkTime)?value.checkTime:null,
  researchOnly:true,canTrade:false,productionWeightsChanged:false};
}
// Read the same bounded private regular file we inspected, never a FIFO or alias.
function readJournalEntry(file){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const before=fs.fstatSync(fd);
  if(!before.isFile()||before.nlink!==1||(before.mode&0o777)!==0o600||before.size>16384)
   throw Error('agent-journal-file-rejected');
  const buf=Buffer.alloc(16385);let n=0;
  while(n<buf.length){const read=fs.readSync(fd,buf,n,buf.length-n,null);if(!read)break;n+=read;}
  const after=fs.fstatSync(fd),named=fs.lstatSync(file);
  if(n!==before.size||n>16384||after.size!==before.size||after.mtimeMs!==before.mtimeMs||
     after.ctimeMs!==before.ctimeMs||after.nlink!==1||!named.isFile()||
     named.ino!==before.ino||named.dev!==before.dev||named.nlink!==1)
   throw Error('agent-journal-file-changed');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));
 }finally{fs.closeSync(fd);}
}
function validEventSemantics(event,prior){
 const s=event.summary;
 if(!researchBoundary(event)||!record(s)||!researchBoundary(s)||
    (event.outcome==='completed'?!allowedShadowStatus(s.shadowStatus):s.shadowStatus!==null)||
    s.stage!=='reflection'||!clockOk(s.checkTime)||
    (prior&&s.checkTime<prior.summary.checkTime)||
    (s.sourceDay!==null&&(!dateOk(s.sourceDay)||s.sourceDay>day(s.checkTime))))return false;
 const status={completed:'research-cycle-completed-not-certified','needs-data':'needs-data',failed:'failed-stop-and-audit-before-retry'}[event.outcome];
 if(s.status!==status||event.outcome==='failed'&&s.nextAction!=='audit-private-research-artifacts-before-retry')return false;
 const ready=event.outcome!=='needs-data';
 if(!ready&&!['provide-current-day-authorized-source','provide-causal-current-day-picks-and-factor-evidence'].includes(s.nextAction))return false;
 return event.decisionFingerprint===hash({action:event.action,ready,nextAction:ready?`run-${event.action}-research-cycle`:s.nextAction});
}
function requireClock(events,now){
 if(events.length&&now<events.at(-1).summary.checkTime)throw Error('agent-clock-rollback');
}
// Preserve the existing completed-not-certified contract, including old fixtures
// without optional authority fields, but never treat a contradictory reply as success.
function cycleReceipt(value){
 try{
  if(!record(value)||value.status!=='research-cycle-completed-not-certified'||!Array.isArray(value.stages)||
     !researchBoundary(value)||value.stages.some(s=>!record(s)||!researchBoundary(s)||
       typeof s.stage!=='string'||typeof s.status!=='string')||
     Object.hasOwn(value,'applied')&&value.applied!==true)
   return {status:'failed-stop-and-audit-before-retry'};
  const shadows=value.stages.filter(s=>s.stage==='independent-shadow-model');
  if(shadows.length!==1||!allowedShadowStatus(shadows[0].status))
   return {status:'failed-stop-and-audit-before-retry'};
  const shadow=shadows[0];
  return {status:value.status,stages:[{stage:shadow.stage,status:shadow.status,nextAction:shadow.nextAction,modelName:shadow.modelName,modelDigest:shadow.modelDigest}],shadowModelVersion:value.shadowModelVersion};
 }catch{return {status:'failed-stop-and-audit-before-retry'};}
}
const PENDING='.factor-agent-pending.json';
function pendingEntry(dir,events){
 const file=privatePath(path.join(dir,PENDING));
 try{fs.lstatSync(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 const entry=readJournalEntry(file),{fingerprint,...body}=entry;
 const seq=entry.sequence,prior=events[seq-2];
 if(!Number.isSafeInteger(seq)||seq<1||seq<events.length||seq>events.length+1||
    entry.schemaVersion!==1||entry.mode!=='v6-factor-research-agent-event'||
    !sealed(fingerprint)||hash(body)!==fingerprint||entry.parentMemory!==(prior?.fingerprint??null)||
    entry.outcome!=='failed'||!['capture','observe'].includes(entry.action)||
    !sealed(entry.inputFingerprint)||entry.settledFingerprint!==entry.inputFingerprint||
    (entry.acknowledgedFailure??null)!==(prior?.outcome==='failed'?prior.fingerprint:null)||
    !validEventSemantics(entry,prior)||hash(summary(entry.summary))!==hash(entry.summary)||entry.summary.eventFingerprint!==null)
  throw Error('agent-pending-integrity-rejected');
 const committed=events[seq-1];
 if(committed&&(!['completed','failed'].includes(committed.outcome)||
    ['parentMemory','inputFingerprint','acknowledgedFailure','decisionFingerprint','action'].some(k=>committed[k]!==entry[k])||
    committed.summary.checkTime!==entry.summary.checkTime))throw Error('agent-pending-conflicting-event');
 return {entry,committed};
}
function requirePrefix(dir,expected){
 const actual=readEvents(dir);
 if(actual.length!==expected.length||actual.some((e,i)=>e.fingerprint!==expected[i].fingerprint))
  throw Error('agent-journal-changed-during-run');
 return actual;
}
function appendEvent(dir,events,event,checkLock){
 checkLock();requirePrefix(dir,events);
 writeNew(path.join(dir,'event-'+String(event.sequence).padStart(8,'0')+'-'+event.fingerprint.slice(0,12)+'.json'),event);
 checkLock();requirePrefix(dir,[...events,event]);
}
function clearPending(dir,events,entry,checkLock){
 checkLock();requirePrefix(dir,events);
 const pending=pendingEntry(dir,events);
 if(!pending?.committed||pending.entry.fingerprint!==entry.fingerprint)throw Error('agent-pending-changed-during-run');
 fs.unlinkSync(privatePath(path.join(dir,PENDING)));
 const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function pendingStatus(pending){
 return summary({...pending.entry.summary,eventFingerprint:null});
}
function readEvents(dir){
 if(fs.existsSync(dir)&&(!fs.statSync(dir).isDirectory()||(fs.statSync(dir).mode&0o077)!==0))
  throw Error('agent-journal-directory-not-private');
 const files=names(dir,/^event-.*\.json$/),events=[];
 let parent=null;
 for(const name of files){
  const event=readJournalEntry(path.join(dir,name)),{fingerprint,...body}=event;
  const prior=events.at(-1),requiredAck=prior?.outcome==='failed'?prior.fingerprint:null;
  if(event.schemaVersion!==1||event.mode!=='v6-factor-research-agent-event'||
     !sealed(fingerprint)||hash(body)!==fingerprint||event.parentMemory!==parent||
     event.sequence!==events.length+1||!sealed(event.inputFingerprint)||
     !sealed(event.settledFingerprint)||!sealed(event.decisionFingerprint)||
     !['completed','needs-data','failed'].includes(event.outcome)||
     !['capture','observe'].includes(event.action)||
     (event.acknowledgedFailure??null)!==requiredAck||
     name!==`event-${String(event.sequence).padStart(8,'0')}-${fingerprint.slice(0,12)}.json`||
     !validEventSemantics(event,prior)||hash(summary(event.summary))!==hash(event.summary)||
     event.summary.eventFingerprint!==null)
   throw Error('agent-journal-integrity-rejected');
  events.push(event);parent=fingerprint;
 }
 return events;
}
function readAgentStatus(dir,{asOf}={}){
 // Policy projection only. Never rewrite sealed journal bytes.
 return {...readJournalStatus(dir,asOf),autoPromotion:false,canNotify:false,eligibleForPromotion:false};
}
// A cycle is evaluated at the same trusted clock supplied to runAgent.
// The status API never accepts this clock. Its asOf remains bounded by the
// wall clock, including when a later event is already present on disk.
function readResearchCycleStatus(dir,cycleTime){
 if(!clockOk(cycleTime))throw Error('agent-invalid-cycle-time');
 return {...readJournalStatus(dir,cycleTime,cycleTime),autoPromotion:false,canNotify:false,eligibleForPromotion:false};
}
function readJournalStatus(dir,asOf,now=Date.now()){
 if(!dir)return summary({stage:'unconfigured',status:'unconfigured',nextAction:'configure-private-research-agent'});
 try{
  privatePath(dir);
  const events=readEvents(dir),pending=pendingEntry(dir,events);
  // A historical read can ask for an earlier, verified prefix. A rollback
  // of the actual clock is different: never fall back to an older success
  // while a later check or an interrupted run is ahead of this machine.
  const cutoff=asOf===undefined?now:asOf;
  if(!clockOk(now)||!clockOk(cutoff)||cutoff>now)throw Error('agent-invalid-status-time');
  requireClock(events,now);
  if(pending&&pending.entry.summary.checkTime>now)throw Error('agent-clock-rollback');
  if(pending&&pending.entry.summary.checkTime<=cutoff)return pendingStatus(pending);
  const event=events.findLast(e=>e.summary.checkTime<=cutoff);
  return event?summary({...event.summary,eventFingerprint:event.fingerprint}):
   summary({stage:'unconfigured',status:'unconfigured',nextAction:'configure-private-research-agent'});
 }catch{return summary({stage:'reflection',status:'blocked-invalid-agent-journal',nextAction:'audit-private-research-artifacts-before-retry'});}
}
function runAgent(config,{apply=false,now=Date.now(),ackFailure,dtlConsumers}={}){
 if(process.env.V6_LOCAL_LEARNING_MODEL&&!/^(?:sha256:)?[a-f0-9]{64}$/.test(process.env.V6_LOCAL_LEARNING_DIGEST||''))throw Error('agent-local-model-digest-required');
 try{const value=run(config,{apply,now,ackFailure,dtlConsumers});return value&&typeof value.then==='function'?value.catch(()=>{throw Error('factor-research-agent-stopped-check-private-config-evidence-and-lock');}):value;}
 catch{throw Error('factor-research-agent-stopped-check-private-config-evidence-and-lock');}
}
function agentGuard(dir,{create}={}){
 // Stable kernel guard: process death releases ownership, not the journal.
 // Old wx sentinels have no provable owner lifetime and require offline audit.
 const legacy=privatePath(path.join(dir,'.factor-agent.lock'));
 const stem=privatePath(path.join(dir,'.factor-agent-kernel-v1')),file=privatePath(stem+'.guard');
 const checkLegacy=()=>{
  try{fs.lstatSync(legacy);}catch(e){if(e.code==='ENOENT')return;throw e;}
  throw Error('agent-legacy-lock-requires-offline-audit');
 };
 checkLegacy();
 let prior;try{prior=fs.lstatSync(file);}catch(e){if(e.code!=='ENOENT')throw e;}
 // Preview may share an existing guard but must never create a file.
 if(!create&&!prior)return {check:checkLegacy,release:checkLegacy};
 const fd=acquireAccountGuard(stem,'agent-runner-active',prior?{expectedGuardIdentity:prior.dev+':'+prior.ino}:undefined);
 const opened=fs.fstatSync(fd);let released=false;
 const check=()=>{
  checkLegacy();privatePath(file);
  const held=fs.fstatSync(fd),current=fs.lstatSync(file);
  if(!held.isFile()||!current.isFile()||held.nlink!==1||current.nlink!==1||
     (held.mode&0o777)!==0o600||(current.mode&0o777)!==0o600||held.size!==0||current.size!==0||
     held.ino!==opened.ino||held.dev!==opened.dev||current.ino!==opened.ino||current.dev!==opened.dev)
   throw Error('agent-lock-identity-changed');
 };
 try{check();}catch(e){fs.closeSync(fd);throw e;}
 return {check,release:()=>{if(released)return;released=true;try{check();}finally{fs.closeSync(fd);}}};
}
function run(config,{apply,now,ackFailure,dtlConsumers}){
 validateConfig(config);
 if(typeof apply!=='boolean'||!clockOk(now))throw Error('agent-options-rejected');
 if(ackFailure!==undefined&&(!apply||!sealed(ackFailure)))throw Error('agent-failure-ack-rejected');
 const dir=config.outputDir;
 // Preview reads all seals, but creates neither output directories nor locks.
 if(!apply){const guard=agentGuard(dir,{create:false});try{
  const events=readEvents(dir);requireClock(events,now);const pending=pendingEntry(dir,events);
  if(pending){if(now<pending.entry.summary.checkTime)throw Error('agent-clock-rollback');return pendingStatus(pending);}
  const failed=latchedFailure(events.at(-1),now);if(failed)return failed;
  const dtlPreview=config.dtlRerun?previewDtlRerun(config.dtlRerun,
   {now,consumers:dtlConsumers}):null;
  return plan(perceive(config,now,dtlConsumers),events,now,
   {dtlPreview}).output;
 }finally{guard.release();}}
 fs.mkdirSync(dir,{recursive:true,mode:0o700});privatePath(dir);
 const {check:checkLock,release}=agentGuard(dir,{create:true});
 try{
  const events=readEvents(dir),last=events.at(-1);requireClock(events,now);
  const pending=pendingEntry(dir,events);
  // After an interrupted run, recovery only reconciles its original intent.
  // The current invocation must not both reconcile and dispatch more work.
  if(pending){
   if(ackFailure!==undefined||now<pending.entry.summary.checkTime)throw Error('agent-pending-recovery-required');
   const event=pending.committed??pending.entry;
   if(!pending.committed)appendEvent(dir,events,event,checkLock);
   clearPending(dir,pending.committed?events:[...events,event],pending.entry,checkLock);
   const result=summary({...event.summary,eventFingerprint:event.fingerprint});release();return result;
  }
  if(ackFailure!==undefined&&(last?.outcome!=='failed'||last.fingerprint!==ackFailure))throw Error('agent-failure-ack-rejected');
  if(ackFailure===undefined){const failed=latchedFailure(last,now);if(failed){release();return failed;}}
  const before=perceive(config,now,dtlConsumers);
  // A sealed completed-with-failures rerun retries on the next scheduled
  // run even when perception is otherwise unchanged; the executor only
  // re-dispatches keys that never completed.
  const dtlRetry=!!config.dtlRerun&&
   (DTL_RERUN_RETRYABLE.has(last?.summary?.dtlRerunStatus)||
    (['completed','nothing-to-dispatch','already-executed']
     .includes(last?.summary?.dtlRerunStatus)&&
     last?.summary?.dtlStateAdvanced!==true));
  const planned=plan(before,events,now,
   {acknowledged:ackFailure!==undefined,allowRetry:dtlRetry});
  if(planned.repeated){release();return planned.output;}
  let after=before;
  const makeEvent=(outcome,dtl)=>{
  const shadow=outcome?.stages?.find(s=>s.stage==='independent-shadow-model');
  const status=!before.ready?'needs-data':outcome.status==='research-cycle-completed-not-certified'?
   outcome.status:'failed-stop-and-audit-before-retry';
  const output=summary({stage:'reflection',status,sourceDay:after.sourceDay,
   captureDays:after.captureDays,shadowStatus:shadow?.status,modelName:shadow?.modelName,modelDigest:shadow?.modelDigest,version:outcome?.shadowModelVersion,
   nextAction:status==='failed-stop-and-audit-before-retry'?'audit-private-research-artifacts-before-retry':
    !before.ready?before.nextAction:shadow?.nextAction??'await-next-source-or-research-lineage',checkTime:now,
   ...(dtl??{})});
  const body={schemaVersion:1,mode:'v6-factor-research-agent-event',sequence:events.length+1,
   parentMemory:events.at(-1)?.fingerprint??null,inputFingerprint:before.fingerprint,
   acknowledgedFailure:ackFailure??null,
   settledFingerprint:after.fingerprint,decisionFingerprint:hash({action:before.mode,ready:before.ready,nextAction:before.nextAction}),
   action:before.mode,outcome:!before.ready?'needs-data':status==='research-cycle-completed-not-certified'?'completed':'failed',
   summary:output};
  return {...body,fingerprint:hash(body)};
  };
  let intent=null;
  const finish=(outcome,dtl)=>{
   const event=makeEvent(outcome,dtl);
   if(intent){const active=pendingEntry(dir,events);if(!active||active.committed||active.entry.fingerprint!==intent.fingerprint)throw Error('agent-pending-changed-during-run');}
   appendEvent(dir,events,event,checkLock);
   if(intent)clearPending(dir,[...events,event],intent,checkLock);
   return summary({...event.summary,eventFingerprint:event.fingerprint});
  };
  const dtlPrepared=config.dtlRerun?prepareDtlRerun(config.dtlRerun,
   {now,consumers:dtlConsumers}):null;
  if(before.ready||dtlPrepared?.ready){
   // Persist a failure-shaped intent before executing the research cycle.
   // A crash or uncertain journal write cannot be converted into permission
   // to retry. A needs-data rerun dispatch needs no agent intent: the rerun
   // journal persists its plan before dispatch and fails closed on crash,
   // and the pending-intent protocol only admits failed/completed outcomes.
   if(before.ready){
    intent=makeEvent({status:'failed-stop-and-audit-before-retry'},
     dtlPrepared?dtlSummary('interrupted-plan-requires-audit'):undefined);
    checkLock();requirePrefix(dir,events);
    writeNew(privatePath(path.join(dir,PENDING)),intent);
    checkLock();requirePrefix(dir,events);
    const active=pendingEntry(dir,events);
    if(!active||active.committed||active.entry.fingerprint!==intent.fingerprint)throw Error('agent-pending-changed-before-run');
   }
   let outcome;
   try{outcome=!before.ready&&dtlPrepared?.ready
     ?executePreparedDtlRerun(dtlPrepared)
      .then(dtlDispatch=>({status:'needs-data',dtlDispatch}))
     :runDailyCycle(config.cycle,{mode:before.mode,apply:true,now,
       ...(dtlPrepared?.ready?{dtlRerun:dtlPrepared.arg}:{})});}
   catch{outcome={status:'failed-stop-and-audit-before-retry'};}
   const settle=value=>{
    const dtl=dtlPrepared?settleDtlRerun(config.dtlRerun,
     {now,prepared:dtlPrepared,dtlDispatch:value?.dtlDispatch}):undefined;
    if(!before.ready)return finish(null,dtl);
    let receipt=cycleReceipt(value);
    if(receipt.status==='research-cycle-completed-not-certified')try{after=perceive(config,now,dtlConsumers);}catch{receipt={status:'failed-stop-and-audit-before-retry'};}
    return finish(receipt,dtl);
   };
   let asyncResult;
   try{asyncResult=!!outcome&&typeof outcome.then==='function';}catch{outcome=null;asyncResult=false;}
   if(asyncResult)return Promise.resolve(outcome).then(settle,()=>settle(null)).finally(release);
   const value=settle(outcome);release();return value;
  }
  const value=finish(null,dtlPrepared?.summary);release();return value;
 }catch(e){release();throw e;}
}
// An unacknowledged failure is evaluated before reading fresh research evidence.
// Corrupt or changed input must not obscure the original audit requirement.
function latchedFailure(last,now){
 return last?.outcome==='failed'?summary({...last.summary,
  stage:'idle',status:'failed-stop-and-audit-before-retry',
  nextAction:'audit-private-research-artifacts-before-retry',eventFingerprint:last.fingerprint,checkTime:now}):null;
}
function plan(perception,events,now,{acknowledged=false,allowRetry=false,dtlPreview=null}={}){
 const last=events.at(-1);
 const repeated=!acknowledged&&!allowRetry&&!!last&&[last.inputFingerprint,last.settledFingerprint].includes(perception.fingerprint);
 // A non-adjacent previously completed perception is a replay, not new evidence.
 // Acknowledging a failure does not authorize replaying an older completed run.
 if(!repeated&&!allowRetry&&events.some(e=>e.outcome==='completed'&&
    [e.inputFingerprint,e.settledFingerprint].includes(perception.fingerprint)))
  throw Error('agent-historical-evidence-replay');
 if(repeated)return {repeated:true,output:summary({...last.summary,stage:'idle',
  status:last.summary.status==='failed-stop-and-audit-before-retry'?last.summary.status:'unchanged',
  eventFingerprint:last.fingerprint,checkTime:now})};
 return {repeated:false,output:summary({stage:'planning',status:perception.ready?'preview-ready':'needs-data',
  sourceDay:perception.sourceDay,captureDays:perception.captureDays,nextAction:perception.nextAction,checkTime:now,
  ...(dtlPreview??{})})};
}
module.exports={runAgent,readAgentStatus,readResearchCycleStatus,validateConfig};
