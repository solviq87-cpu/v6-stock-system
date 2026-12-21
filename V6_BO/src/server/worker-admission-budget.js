'use strict';
// Admission only: existing jobs keep their own queues, deadlines and authority
// checks. These are declared V8 old-generation limits, not process RSS, native
// buffers, subprocess memory or an operating-system CPU reservation.
const {isMainThread,workerData}=require('node:worker_threads');
const os=require('node:os'),{performance}=require('node:perf_hooks');
const KEY='__v6WorkerAdmissionBudgetV1',MAGIC=0x56364231n,MAX_ID=0x7fffffffn;
const definitions=Object.freeze({
 research:256,'adaptive-research':256,'research-workspace':384,
 'stock-observation':192,'public-factor':192,'linked-intelligence':192,
 'learning-runtime':192,'decision-financial-cache':192,'release-provenance':96,'advanced-account-risk':128,'close-review':384
});
const names=Object.keys(definitions),HEADER=8,MODE_INDEX=HEADER+names.length*2,PAUSE_INDEX=MODE_INDEX+1;
const LIVE_PAUSE_INDEX=PAUSE_INDEX+1,CHANGE_INDEX=LIVE_PAUSE_INDEX+1,FAULT_INDEX=CHANGE_INDEX+1,LENGTH=FAULT_INDEX+names.length*3;
// Process-start opt-in for optional research only. Never pause market recovery,
// financial cache, release inspection or the reserved account-risk worker.
const optionalKinds=Object.freeze(['research','adaptive-research','research-workspace','public-factor','linked-intelligence','learning-runtime']);
const bitFor=kind=>1n<<BigInt(names.indexOf(kind));
const optionalMask=optionalKinds.reduce((mask,kind)=>mask|bitFor(kind),0n),invalidPauseBit=1n<<32n;
function parseOptionalPause(value){
 if(value===undefined||value==='')return 0n;
 const parts=typeof value==='string'&&value.length<=256?value.split(',').map(x=>x.trim()):[];
 if(!parts.length||new Set(parts).size!==parts.length||parts.some(kind=>!optionalKinds.includes(kind)))return optionalMask|invalidPauseBit;
 return parts.reduce((mask,kind)=>mask|bitFor(kind),0n);
}
// Slots 2/3 belong exclusively to background work; slot 4 is reserved for risk.
// Every background declaration is <=384 MiB, so two atomic slots also enforce
// the fixed 768 MiB aggregate even during an interrupted metadata publication.
const lanes=Object.freeze({background:Object.freeze({slots:[2,3],maxWorkers:2,maxOldGenerationSizeMb:768}),
 risk:Object.freeze({slots:[4],maxWorkers:1,maxOldGenerationSizeMb:128})});
const inherited=!isMainThread&&workerData&&typeof workerData==='object'?workerData[KEY]:null;
// Private transport metadata never enters a research hash, report or archive.
if(!isMainThread&&workerData&&typeof workerData==='object')delete workerData[KEY];
// Opt-in, conservative admission only: no changes to existing jobs or risk slot.
// Thresholds are local guardrails, not certified hardware capacity or latency SLAs.
const MIB=1024*1024,MODE_NORMAL=1n,MODE_LIMITED=2n;
const SAMPLE_MS=1000,RECOVERY_MS=60000;
function sampleHostResources(){
 try{
  const logicalCpus=os.availableParallelism(),hostFree=os.freemem();
  const localFree=typeof process.availableMemory==='function'?process.availableMemory():null;
  if(!Number.isSafeInteger(logicalCpus)||logicalCpus<1||!Number.isSafeInteger(hostFree)||hostFree<0||
    !Number.isSafeInteger(localFree)||localFree<0)return null;
  return {logicalCpus,availableBytes:Math.min(hostFree,localFree)};
 }catch{return null;}
}
function createAdaptiveAdmission({sample=sampleHostResources,monotonic=()=>performance.now()}={}){
 let mode='normal',sampledAt=null,recoverySince=null,last=null,status='not-observed';
 const view=()=>({mode,status,sample:last?{...last}:null,cooldownMs:RECOVERY_MS});
 function update(){
  let now;try{now=monotonic();}catch{now=NaN;}
  if(!Number.isFinite(now)||now<0||(sampledAt!==null&&now<sampledAt)){
   // Unknown capacity must not reopen the second background slot.
   // The existing reserved account-risk lane remains unchanged.
   status='clock-unverified';last=null;mode='limited';recoverySince=null;return view();
  }
  if(sampledAt!==null&&now-sampledAt<SAMPLE_MS)return view();
  sampledAt=now;let logicalCpus,availableBytes;
  try{const value=sample();logicalCpus=value?.logicalCpus;availableBytes=value?.availableBytes;}catch{logicalCpus=null;availableBytes=null;}
  if(!Number.isSafeInteger(logicalCpus)||logicalCpus<1||
    !Number.isSafeInteger(availableBytes)||availableBytes<0){status='not-observed';last=null;mode='limited';recoverySince=null;return view();}
  last={logicalCpus,availableBytes};status='observed';
  const pressure=last.logicalCpus<2||last.availableBytes<512*MIB;
  const recovery=last.logicalCpus>=2&&last.availableBytes>=1024*MIB;
  if(pressure){mode='limited';recoverySince=null;}
  else if(mode==='limited'){
   // Start recovery only on a qualifying observation. A neutral or unknown
   // sample resets the window; elapsed time in limited mode is not recovery.
   if(!recovery)recoverySince=null;
   else if(recoverySince===null)recoverySince=now;
   else if(now-recoverySince>=RECOVERY_MS){mode='normal';recoverySince=null;}
  }
  return view();
 }
 return {update,view};
}
const adaptive=isMainThread&&process.env.V6_ADAPTIVE_WORKER_BUDGET==='1'?createAdaptiveAdmission():null;
let state=null,owner=0n;
if(isMainThread){state=new BigInt64Array(new SharedArrayBuffer(LENGTH*8));Atomics.store(state,0,MAGIC);
 Atomics.store(state,PAUSE_INDEX,parseOptionalPause(process.env.V6_PAUSED_OPTIONAL_RESEARCH_WORKERS));
 if(adaptive)Atomics.store(state,MODE_INDEX,adaptive.update().mode==='limited'?MODE_LIMITED:MODE_NORMAL);}
else if(inherited?.shared instanceof SharedArrayBuffer&&inherited.shared.byteLength===LENGTH*8&&
 typeof inherited.owner==='bigint'&&inherited.owner>0n&&inherited.owner<=MAX_ID&&typeof inherited.token==='bigint'){
 const candidate=new BigInt64Array(inherited.shared);
 if(Atomics.load(candidate,0)===MAGIC&&inherited.token>>32n===inherited.owner&&
   [2,3,4].some(slot=>Atomics.load(candidate,slot)===inherited.token)){
  state=candidate;owner=inherited.owner;
 }
}
function count(index){if(state)Atomics.add(state,index,1n);}
function changed(){if(state){Atomics.add(state,CHANGE_INDEX,1n);Atomics.notify(state,CHANGE_INDEX);}}
const paused=kind=>state&&((Atomics.load(state,PAUSE_INDEX)|Atomics.load(state,LIVE_PAUSE_INDEX))&bitFor(kind))!==0n;
function optionalSelection(kinds){
 if(!Array.isArray(kinds)||kinds.length>optionalKinds.length||new Set(kinds).size!==kinds.length||
   kinds.some(kind=>!optionalKinds.includes(kind)))throw Error('optional worker selection is invalid');
 return kinds.reduce((mask,kind)=>mask|bitFor(kind),0n);
}
// Only the existing main-process configuration consumer may change live
// admission. The immutable startup restriction is a separate, stronger gate.
function setOptionalPausedKinds(kinds){
 if(!isMainThread||!state)throw Error('optional worker control requires the owning process');
 Atomics.store(state,LIVE_PAUSE_INDEX,optionalSelection(kinds));changed();
}
function optionalActive(kinds){
 const mask=optionalSelection(kinds);if(!state)return null;
 let active=0;
 for(const slot of [2,3,4]){
  const token=Atomics.load(state,slot);if(token===0n)continue;
  const metadata=Atomics.load(state,slot+3),index=Number(metadata&255n)-1;
  // A just-admitted worker may not have published its type yet. Waiting is
  // conservative; publishing metadata also wakes the original drain request.
  if(metadata>>8n!==(token&0xffffffffn)||!names[index]||(mask&bitFor(names[index]))!==0n)active++;
 }
 return active;
}
async function waitOptionalIdle(kinds){
 if(!isMainThread||!state)throw Error('optional worker control requires the owning process');
 optionalSelection(kinds);
 for(;;){
  const version=Atomics.load(state,CHANGE_INDEX);
  if(optionalActive(kinds)===0)return;
  const waiting=Atomics.waitAsync(state,CHANGE_INDEX,version);
  if(waiting.async)await waiting.value;
 }
}
function fault(kind,reason){
 if(!optionalKinds.includes(kind)||!state)return;
 const index=FAULT_INDEX+names.indexOf(kind)*3;
 count(index+(reason==='timeout'?1:0));Atomics.store(state,index+2,BigInt(Date.now()));
}
function tryAcquire(kind){
 const index=names.indexOf(kind);if(index<0||!state)return null;
 // A reclaimed inherited lease cannot open a new child slot.
 const ownerActive=()=>isMainThread||[2,3,4].some(slot=>Atomics.load(state,slot)===inherited.token);
 if(!ownerActive())return null;
 if(paused(kind)){count(HEADER+index*2+1);return null;}
 const risk=kind==='advanced-account-risk',lane=risk?lanes.risk:lanes.background;
 if(!risk&&adaptive)Atomics.store(state,MODE_INDEX,adaptive.update().mode==='limited'?MODE_LIMITED:MODE_NORMAL);
 const limited=()=>!risk&&Atomics.load(state,MODE_INDEX)===MODE_LIMITED;
 let id=null,token=null,slot=null;
 // No Atomics.wait, retry timer or admission queue on the quote/event thread.
 for(let turn=0;turn<8&&slot===null;turn++)for(const candidate of lane.slots){
  if(limited()&&(candidate!==2||Atomics.load(state,3)!==0n)||Atomics.load(state,candidate)!==0n)continue;
  if(id===null){id=Atomics.add(state,1,1n)+1n;if(id>MAX_ID)break;token=((owner||id)<<32n)|id;}
  if(id>MAX_ID)break;
  if(Atomics.compareExchange(state,candidate,0n,token)===0n){slot=candidate;break;}
 }
 // Recheck the shared mode after acquiring a slot. Existing leases are never
 // cancelled. If pressure is observed during admission, discard only our token.
 if(slot!==null&&(!ownerActive()||paused(kind)||limited()&&(slot!==2||Atomics.load(state,3)!==0n))){
  Atomics.compareExchange(state,slot,token,0n);slot=null;changed();
 }
 if(slot===null){count(HEADER+index*2+1);return null;}
 Atomics.store(state,slot+3,(id<<8n)|BigInt(index+1));count(HEADER+index*2);changed();
 const root=owner||id;let released=false,worker=null,resolveStopped,stopping=false,failed=false;
 const stopped=new Promise(resolve=>{resolveStopped=resolve;});
 function release(){
  if(released)return;released=true;
  // Terminating a parent stops its nested workers, but does not execute the
  // parent's child-exit/finally callbacks. Reclaim only this stopped root's
  // leases. Unique tokens prevent a late release from clearing a reused slot.
  if(root===id){
   for(const candidate of [2,3,4]){const current=Atomics.load(state,candidate);
    if(current!==0n&&current>>32n===root)Atomics.compareExchange(state,candidate,current,0n);
   }
  }else Atomics.compareExchange(state,slot,token,0n);
  changed();resolveStopped(true);
 }
 return Object.freeze({
  options(payload){if(released)throw Error('worker lease already released');return {workerData:{...payload,[KEY]:{shared:state.buffer,owner:root,token}},
   resourceLimits:{maxOldGenerationSizeMb:definitions[kind]}};},
  watch(value){
   if(released||worker!==null||!value||typeof value.once!=='function'||typeof value.terminate!=='function')throw Error('invalid or reused worker lease');
   worker=value;
   worker.once('error',()=>{if(!stopping&&!failed){failed=true;fault(kind,'worker-failed');}});
   worker.once('exit',code=>{if(code!==0&&!stopping&&!failed){failed=true;fault(kind,'worker-failed');}release();});return worker;
  },
  async stop(reason){
   if(released)return true;
   if(!stopping&&['timeout','start-failed'].includes(reason))fault(kind,reason);
   stopping=true;
   if(!worker){release();return true;}
   try{await worker.terminate();release();return true;}
   catch{return stopped;} // Wait for the actual exit; an uncertain stop keeps its lease.
  }
 });
}
function stats(){
 const jobs=names.map((type,index)=>({type,active:0,declaredOldGenerationSizeMb:definitions[type],
  admitted:state?Number(Atomics.load(state,HEADER+index*2)):null,
  rejected:state?Number(Atomics.load(state,HEADER+index*2+1)):null}));
 const result={scope:'declared-worker-v8-old-generation-only',available:state!==null,
  background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:0,declaredOldGenerationSizeMb:0},
  risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:0},jobs};
 if(state)for(const slot of [2,3,4]){
  const token=Atomics.load(state,slot);if(token===0n)continue;
  const lane=slot===4?result.risk:result.background,metadata=Atomics.load(state,slot+3);
  const index=Number(metadata&255n)-1,known=metadata>>8n===(token&0xffffffffn)&&jobs[index];
  // Metadata can lag its lease by a few instructions. Count conservatively.
  lane.active++;lane.declaredOldGenerationSizeMb+=known?jobs[index].declaredOldGenerationSizeMb:slot===4?128:384;
  if(known)jobs[index].active++;
 }
 const pause=state?Atomics.load(state,PAUSE_INDEX):0n;
 result.optionalAdmission={status:!state?'unavailable':pause&invalidPauseBit?'invalid-configuration':pause?'paused':'default',
  pausedKinds:optionalKinds.filter(kind=>(pause&bitFor(kind))!==0n),scope:'process-start-optional-research-admission-only',
  existingLeasesCancelled:false,riskReservationChanged:false,restartRequiredToChange:true};
 const livePause=state?Atomics.load(state,LIVE_PAUSE_INDEX):0n;
 result.runtimeOptionalAdmission={scope:'live-process-optional-research-admission-only',
  status:!state?'unavailable':livePause?'paused':'default',
  pausedKinds:optionalKinds.filter(kind=>(livePause&bitFor(kind))!==0n),
  existingLeasesCancelled:false,riskReservationChanged:false,
  faults:optionalKinds.map(kind=>{const index=FAULT_INDEX+names.indexOf(kind)*3;return {kind,
   failures:state?Number(Atomics.load(state,index)):null,timeouts:state?Number(Atomics.load(state,index+1)):null,
   lastFaultAt:state&&Atomics.load(state,index+2)!==0n?Number(Atomics.load(state,index+2)):null};})};
 const mode=state?Atomics.load(state,MODE_INDEX):0n;
 result.adaptiveAdmission={enabled:mode===MODE_NORMAL||mode===MODE_LIMITED,
  mode:mode===MODE_LIMITED?'limited':mode===MODE_NORMAL?'normal':'disabled-or-unavailable',
  maxNewBackgroundWorkers:mode===MODE_LIMITED?1:mode===MODE_NORMAL||state?2:null,
  localObservation:adaptive?adaptive.view():null,riskReservationChanged:false,hostCapacityCertified:false};
 return result;
}
// Do not load the archive or its dependencies just to observe an idle lane.
function scanPressure(){
 if(!isMainThread||!state)return null;
 const workspace=require.cache[require.resolve('./research-workspace-job')];
 const current=stats();
 return {waitingReads:workspace?workspace.exports.waitingReads():0,
  activeResearch:current.jobs.reduce((n,job)=>n+(optionalKinds.includes(job.type)?job.active:0),0),
  backgroundActive:current.background.active,backgroundLimit:current.adaptiveAdmission.maxNewBackgroundWorkers,
  riskActive:current.risk.active,riskLimit:current.risk.maxWorkers};
}
module.exports={scanPressure,tryAcquire,stats,createAdaptiveAdmission,sampleHostResources,parseOptionalPause,
 optionalKinds,setOptionalPausedKinds,optionalActive,waitOptionalIdle};
