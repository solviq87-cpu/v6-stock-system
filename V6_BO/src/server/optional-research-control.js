'use strict';
// A consumer of the original private config store and shared worker admission.
// Closing admission does not kill an admitted writer. Its original deadline,
// commit authorization and exit remain responsible for completing that work.
const {isDeepStrictEqual}=require('node:util');
const defaultBudget=require('./worker-admission-budget');
const MAX_HISTORY=64;
const reasons=['operator','worker-failed','budget-exceeded'];
const actions=['pause','resume'];
const clone=value=>structuredClone(value);
const fail=(code,statusCode,message)=>{throw Object.assign(Error(message),{code,statusCode});};
const invalid=()=>fail('CONFIG_INVALID',400,'可选研究停用请求或回执无效');
const unavailable=()=>fail('CONFIG_UNAVAILABLE',503,'可选研究控制证据无法核验，保持暂停，请检查原配置后重试');
const conflict=()=>fail('CONFIG_CONFLICT',409,'可选研究状态已变化或仍在排空，请重新读取设置');
const denied=()=>fail('CONFIG_READ_ONLY',403,'当前编辑授权或主实例角色不允许修改研究准入');
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const timeOK=value=>Number.isSafeInteger(value)&&value>0&&value<=Date.now();
const equal=(a,b)=>isDeepStrictEqual(a,b);

function createOptionalResearchControl({readConfiguration,persistConfiguration,budget=defaultBudget,clock=Date.now}={}){
 const kinds=budget.optionalKinds;
 const selected=(value,empty=false)=>{
  if(!Array.isArray(value)||value.length>kinds.length||!empty&&!value.length||
    new Set(value).size!==value.length||value.some(kind=>!kinds.includes(kind)))invalid();
  return kinds.filter(kind=>value.includes(kind));
 };
 const initial=()=>({schemaVersion:1,sequence:0,pausedKinds:[],pending:null,history:[],discardedTransactions:0});
 const safePaused=value=>selected(value,true);
 function checkReceipt(row,pending){
  if(!exact(row,['sequence','requestId','action','kinds','reasonCode','beforePausedKinds','afterPausedKinds',
    'requestedAt','completedAt','status','observation'])||!Number.isSafeInteger(row.sequence)||row.sequence<1||
    typeof row.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(row.requestId)||!actions.includes(row.action)||!reasons.includes(row.reasonCode)||
    !timeOK(row.requestedAt)||(pending?(row.completedAt!==null||row.status!=='prepared'):
    (!timeOK(row.completedAt)||row.completedAt<row.requestedAt||!['paused','resumed','interrupted'].includes(row.status))))invalid();
  if(!equal(selected(row.kinds),row.kinds)||!equal(safePaused(row.beforePausedKinds),row.beforePausedKinds)||
    !equal(safePaused(row.afterPausedKinds),row.afterPausedKinds))invalid();
  const target=row.action==='pause'?kinds.filter(kind=>row.beforePausedKinds.includes(kind)||row.kinds.includes(kind)):
   row.beforePausedKinds.filter(kind=>!row.kinds.includes(kind));
  if(row.status!=='interrupted'&&(!equal(target,row.afterPausedKinds)||
    !pending&&row.status!==(row.action==='pause'?'paused':'resumed')))invalid();
  if(!Array.isArray(row.observation)||row.observation.length!==row.kinds.length)invalid();
  for(const [i,item]of row.observation.entries()){
   if(!exact(item,['kind','active','admitted','rejected','failures','timeouts','lastFaultAt'])||item.kind!==row.kinds[i]||
     !['active','admitted','rejected','failures','timeouts'].every(key=>Number.isSafeInteger(item[key])&&item[key]>=0)||
     item.active>3||item.lastFaultAt!==null&&(!timeOK(item.lastFaultAt)||item.lastFaultAt>row.requestedAt))invalid();
  }
 }
 function checked(value){
  if(value===undefined)return initial();
  if(!exact(value,['schemaVersion','sequence','pausedKinds','pending','history','discardedTransactions'])||
    value.schemaVersion!==1||!Number.isSafeInteger(value.sequence)||value.sequence<0||value.sequence>=Number.MAX_SAFE_INTEGER-1||
    !Number.isSafeInteger(value.discardedTransactions)||value.discardedTransactions<0||
    !Array.isArray(value.history)||value.history.length>MAX_HISTORY)invalid();
  if(!equal(safePaused(value.pausedKinds),value.pausedKinds))invalid();
  const seen=new Set();
  for(const [i,row]of value.history.entries()){
   checkReceipt(row,false);
   if(row.sequence!==value.discardedTransactions+i+1||seen.has(row.requestId)||
     i>0&&(row.requestedAt<value.history[i-1].completedAt||!equal(row.beforePausedKinds,value.history[i-1].afterPausedKinds))||
     i===0&&value.discardedTransactions===0&&row.beforePausedKinds.length!==0)invalid();seen.add(row.requestId);
  }
  if(value.pending!==null){
   checkReceipt(value.pending,true);
   if(seen.has(value.pending.requestId)||value.pending.sequence!==value.sequence||
     !equal(value.pending.beforePausedKinds,value.history.at(-1)?.afterPausedKinds||[])||
     value.pending.requestedAt<(value.history.at(-1)?.completedAt||0))invalid();
  }
  if(value.history.length+value.discardedTransactions+(value.pending?1:0)!==value.sequence)invalid();
  const completed=value.sequence-(value.pending?1:0);
  if(value.history.length!==Math.min(completed,MAX_HISTORY)||value.discardedTransactions!==Math.max(0,completed-MAX_HISTORY))invalid();
  const expectedPause=value.pending?kinds.filter(kind=>value.pending.beforePausedKinds.includes(kind)||value.pending.afterPausedKinds.includes(kind)):
   value.history.at(-1)?.afterPausedKinds||[];
  if(!equal(value.pausedKinds,expectedPause))invalid();
  return clone(value);
 }
 const read=()=>{
  if(typeof readConfiguration!=='function'||typeof persistConfiguration!=='function')unavailable();
  const value=readConfiguration();
  if(!Number.isSafeInteger(value?.revision)||value.revision<0)unavailable();
  return {revision:value.revision,state:checked(value.value),configured:value.value!==undefined};
 };
 let state=initial(),configured=false,problem=null,inFlight=false,recovered=false,unconfirmed=null;
 const livePaused=()=>budget.stats().runtimeOptionalAdmission.pausedKinds;
 const union=(...rows)=>kinds.filter(kind=>rows.some(list=>list.includes(kind)));
 try{
  const stored=read();state=stored.state;configured=stored.configured;recovered=Boolean(state.pending);
  budget.setOptionalPausedKinds(union(state.pausedKinds,state.pending?.kinds||[]));
 }catch{problem='configuration-unverified';budget.setOptionalPausedKinds([...kinds]);}
 function snapshot(selection,at){
  const current=budget.stats();
  return selection.map(kind=>{
   const job=current.jobs.find(row=>row.type===kind),fault=current.runtimeOptionalAdmission.faults.find(row=>row.kind===kind);
   if(!job||!fault||!['active','admitted','rejected'].every(key=>Number.isSafeInteger(job[key])&&job[key]>=0)||
     !['failures','timeouts'].every(key=>Number.isSafeInteger(fault[key])&&fault[key]>=0)||
     fault.lastFaultAt!==null&&(!timeOK(fault.lastFaultAt)||fault.lastFaultAt>at))unavailable();
   return {kind,active:job.active,admitted:job.admitted,rejected:job.rejected,
    failures:fault.failures,timeouts:fault.timeouts,lastFaultAt:fault.lastFaultAt};
  });
 }
 function appendHistory(value,receipt){
  const history=[...value.history,receipt],dropped=Math.max(0,history.length-MAX_HISTORY);
  return {...value,history:history.slice(dropped),discardedTransactions:value.discardedTransactions+dropped,pending:null};
 }
 function persist(next,revision){
  checked(next);
  persistConfiguration(clone(next),revision);
  const observed=read();if(!equal(observed.state,next))unavailable();
  state=next;configured=true;problem=null;recovered=false;unconfirmed=null;
 }
 function view(){
  const current=budget.stats(),pausedKinds=livePaused();
  return {scope:'original-optional-research-admission-control',configured,sequence:state.sequence,
   status:problem?'storage-unavailable':recovered?'recovery-required':state.pending?'draining':pausedKinds.length?'paused':'active',
   pausedKinds:[...pausedKinds],startupPausedKinds:[...current.optionalAdmission.pausedKinds],
   effectivePausedKinds:union(pausedKinds,current.optionalAdmission.pausedKinds),
   activeSelected:budget.optionalActive(pausedKinds),pending:clone(state.pending),
   unconfirmedTransaction:clone(unconfirmed),
   history:clone(state.history),discardedTransactions:state.discardedTransactions,problem,
   inFlight,existingLeasesCancelled:false,riskReservationChanged:false,
   automaticRecovery:false,canTrade:false,canNotify:false};
 }
 function change(input,{expectedRevision,authorized}={}){
  const allowed=()=>{try{return typeof authorized==='function'&&authorized()===true;}catch{return false;}};
  if(!allowed())denied();
  if(!exact(input,['action','kinds','reasonCode','requestId'])||!actions.includes(input.action)||
    !reasons.includes(input.reasonCode)||typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId)||
    !Number.isSafeInteger(expectedRevision)||expectedRevision<0)invalid();
  const selection=selected(input.kinds),at=clock();if(!timeOK(at))unavailable();
  let stored;
  try{stored=read();}catch{problem='configuration-unverified';budget.setOptionalPausedKinds(union(livePaused(),selection));unavailable();}
  const prior=[...stored.state.history,...(stored.state.pending?[stored.state.pending]:[])].find(row=>row.requestId===input.requestId);
  if(prior){
   if(prior.action!==input.action||prior.reasonCode!==input.reasonCode||!equal(prior.kinds,selection))conflict();
   return {...view(),replayed:true};
  }
  if(stored.revision!==expectedRevision||inFlight)conflict();
  if(at<Math.max(stored.state.pending?.requestedAt??stored.state.history.at(-1)?.completedAt??0,unconfirmed?.requestedAt??0))unavailable();
  const observed=snapshot(selection,at);
  if(input.reasonCode==='worker-failed'&&!observed.some(row=>row.failures>0)||
    input.reasonCode==='budget-exceeded'&&!observed.some(row=>row.timeouts>0))invalid();
  let base=stored.state;
  if(unconfirmed&&!base.pending){
   if(unconfirmed.sequence!==base.sequence+1)conflict();
   base=appendHistory({...base,sequence:unconfirmed.sequence},{...unconfirmed,status:'interrupted',completedAt:at,
    afterPausedKinds:union(base.pausedKinds,livePaused())});
  }
  // An interrupted prepare never silently resumes on restart. A fresh editor
  // action and current config revision can settle it, retaining its receipt.
  if(base.pending){
   if(budget.optionalActive(base.pending.kinds)!==0)conflict();
   base=appendHistory(base,{...base.pending,status:'interrupted',completedAt:at,
    afterPausedKinds:union(base.pausedKinds,livePaused())});
  }
  const before=union(base.pausedKinds,livePaused()),after=input.action==='pause'?union(before,selection):before.filter(kind=>!selection.includes(kind));
  if(input.action==='resume'&&selection.some(kind=>!before.includes(kind)))invalid();
  const pending={sequence:base.sequence+1,requestId:input.requestId,action:input.action,kinds:selection,
   reasonCode:input.reasonCode,beforePausedKinds:before,afterPausedKinds:after,
   requestedAt:at,completedAt:null,status:'prepared',observation:observed};
  const next={...base,sequence:pending.sequence,pausedKinds:union(before,after),pending};
  // Admission closes before any durable write. A failed prepare stays closed;
  // the failure and effective pause remain visible for an explicit recovery.
  budget.setOptionalPausedKinds(next.pausedKinds);
  try{if(!allowed())denied();persist(next,stored.revision);}
  catch(error){unconfirmed=clone(pending);problem='prepare-not-confirmed';throw error;}
  const finish=()=>{
   try{
    if(input.action==='resume'&&!allowed())denied();
    const current=read();
    if(!equal(current.state,state)||state.pending?.requestId!==pending.requestId||budget.optionalActive(selection)!==0)conflict();
    const completedAt=clock();if(!timeOK(completedAt)||completedAt<pending.requestedAt)unavailable();
    const complete=appendHistory({...state,pausedKinds:after},{...pending,status:input.action==='pause'?'paused':'resumed',completedAt});
    persist(complete,current.revision);
    // Only a verified durable completion may reopen this live mask. The
    // process-start mask, resource pressure and business gates still apply.
    budget.setOptionalPausedKinds(after);
   }catch{problem='completion-not-confirmed';}
   finally{inFlight=false;}
  };
  if(budget.optionalActive(selection)===0)finish();
  else{
   inFlight=true;
   // One wait belonging to this request, woken by actual shared lease exits.
   // No polling interval, retry queue or additional running service is added.
   void budget.waitOptionalIdle(selection).then(finish,()=>{inFlight=false;problem='drain-unverified';});
  }
  return view();
 }
 return {view,change};
}
module.exports={createOptionalResearchControl};
