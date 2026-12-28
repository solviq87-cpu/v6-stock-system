'use strict';
const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const stamp=at=>Number.isSafeInteger(at)&&at>0&&at<=MAX_MARKET_INSTANT;
const dayOfSession=(s,at)=>{
 const day=aShareCalendarDate(at),declared=s?.day;
 if(declared==null)return day; // legacy injected adapters did not return day
 const normalized=typeof declared==='string'?declared.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
 return isAShareCalendarDate(normalized)&&normalized===day?day:null;
};
const activePhase=s=>s?.openDay===true&&(s.minute>=570&&s.minute<690||s.minute>=780&&s.minute<897);
const {nextReviewSlot,horizons:nextReviewHorizons}=require('../core/pick-review-horizons');
const {validRadarDemand}=require('../core/radar-review-demand');
const {digest}=require('../core/research-workspace-store');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const minute=60000,successCooldown=6*60*minute;
// WB-87: exact read-only shape of the horizon precheck receipt. An allowlist
// key-for-key keeps out any external-timer declaration and any execution/trade
// flag on a due cohort; anything else stays unknown, never acted upon.
const PRECHECK_KEYS=['schemaVersion','scope','through','calendarSessions','priorityHorizon',
 'horizons','dueHorizons','missingCohorts','nextSweepDay','nextSweepBacklog',
 'automaticTrigger','manualEntry','writes','acceptanceClaimed','canTrade'];
const PRECHECK_ROW_KEYS=['days','cohortDay','due','cohortFrozen','status'];
const PRECHECK_TRIGGER_KEYS=['kind','intervalMs','entry','sweepGate','externalTimerDeployed','note'];
const exactShape=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
function validHorizonPrecheck(report){
 if(!exactShape(report,PRECHECK_KEYS))return false;
 if(report.schemaVersion!==1||report.scope!=='pick-review-horizon-precheck-read-only')return false;
 if(report.through!==null&&!isAShareCalendarDate(report.through))return false;
 if(!Number.isSafeInteger(report.calendarSessions)||report.calendarSessions<0)return false;
 if(report.priorityHorizon!==null&&!nextReviewHorizons.includes(report.priorityHorizon))return false;
 if(!Array.isArray(report.horizons)||report.horizons.length!==nextReviewHorizons.length)return false;
 if(!report.horizons.every((row,i)=>exactShape(row,PRECHECK_ROW_KEYS)&&row.days===nextReviewHorizons[i]&&
   (row.cohortDay===null||isAShareCalendarDate(row.cohortDay))&&typeof row.due==='boolean'&&
   row.due===(row.cohortDay!==null)&&typeof row.cohortFrozen==='boolean'&&
   ['not-yet-due','due-cohort-present','due-cohort-missing'].includes(row.status)&&
   (row.due?row.status!=='not-yet-due':row.status==='not-yet-due'&&!row.cohortFrozen)&&
   (row.cohortFrozen?row.status==='due-cohort-present':row.status!=='due-cohort-present')))return false;
 if(!Array.isArray(report.dueHorizons)||!Array.isArray(report.missingCohorts)||
   JSON.stringify(report.dueHorizons)!==JSON.stringify(report.horizons.filter(row=>row.due).map(row=>row.days))||
   JSON.stringify(report.missingCohorts)!==JSON.stringify(report.horizons.filter(row=>row.status==='due-cohort-missing').map(row=>row.days)))return false;
 if(report.nextSweepDay!==null&&!isAShareCalendarDate(report.nextSweepDay))return false;
 if(typeof report.nextSweepBacklog!=='boolean')return false;
 const trigger=report.automaticTrigger;
 if(!exactShape(trigger,PRECHECK_TRIGGER_KEYS)||trigger.kind!=='in-process-interval'||
   trigger.intervalMs!==15000||trigger.externalTimerDeployed!==false||
   typeof trigger.entry!=='string'||!/daily-pick-review/.test(trigger.entry)||
   !/daily-pick-update/.test(trigger.entry)||typeof trigger.sweepGate!=='string'||
   !/slot rotation/.test(trigger.sweepGate)||typeof trigger.note!=='string'||
   !/no timer is enabled here/.test(trigger.note)||/external|cron|systemd/i.test(trigger.note))return false;
 if(typeof report.manualEntry!=='string'||!/daily-pick-update/.test(report.manualEntry))return false;
 return report.writes===false&&report.acceptanceClaimed===false&&report.canTrade===false;
}
function historyReceipt(reply,due){
 if(reply?.ok===false&&reply.code==='WORKSPACE_BUSY')return 'busy';
 if(reply?.ok===false&&([401,403].includes(reply.httpStatus)||['WORKSPACE_AUTH_REVOKED','WORKSPACE_AUTHORIZATION'].includes(reply.code)))return 'denied';
 const result=reply?.result,stock=result?.stock,workspace=result?.workspace;
 if(reply?.ok===true&&stock?.symbol===due.symbol&&(stock.code==null||stock.code===due.symbol)&&stock.provider===due.provider&&
    (stock.source==null||stock.source===due.provider)&&stock.priceBasis==='unadjusted'&&
    workspace?.status==='saved'&&typeof workspace.runId==='string'&&/^[a-f0-9]{64}$/.test(workspace.runId))return 'saved';
 return 'failed';
}
// Follow the original candidate array without decorating a public row or
// holding up the scanner on the asynchronous research worker. The key is
// the queued semantic publication. It is never a claim of a committed event.
const candidatePublications=new WeakMap();
function candidatePublicationOf(rows){
 const ref=candidatePublications.get(rows);
 return ref?Object.freeze({...ref.publication,...ref.confirmation}):null;
}
function queued(input,publication,entry){
 if(publication.producer==='candidate-pool'){
  const {rows,sourceDay,key,capturedAt,strategyVersion,ruleFingerprint}=publication;
  candidatePublications.set(input.rows,{publication:{rows,sourceDay,key,capturedAt,strategyVersion,ruleFingerprint},
   confirmation:entry.confirmation});
 }
 return entry.promise;
}
function createDailyPickRuntime({enabled,session,decision,job,collect,indices=()=>[],options,now=Date.now}){
 const attempts=new Map();
 const producerQueue=[],producerFailures=[];let producerBytes=0,producerFailureBytes=0,producerLastClock=0,producerIssue=null,producerDeferred=false;
 let flight=null,lastKey=null,cursor='',lastSweep=0,prioritySlot=0,lastClock=0,radarCursor=null,preferRadar=false,horizonPrecheck=null;
 async function sweep(){
   const epoch=noticeAuthorityVersion(),at=now();
   if(!stamp(at)||at<lastClock||!enabled())return;
   const s=session(at),day=dayOfSession(s,at),active=activePhase(s);
   if(!s||typeof s.openDay!=='boolean'||s.calendarKnown===false||!day)return;
   lastClock=at;
   const current=()=>{try{
    const time=now(),live=session(time);
    if(!stamp(time)||time<lastClock||!live||typeof live.openDay!=='boolean'||live.calendarKnown===false||
     dayOfSession(live,time)!==day||activePhase(live)!==active||live.openDay!==s.openDay)return false;
    lastClock=time;
    return epoch===noticeAuthorityVersion()&&enabled()&&epoch===noticeAuthorityVersion();
   }catch{return false;}};
   if(!current())return;
   if(active){
    const board=await decision();
    if(!current()||board?.sessionOpen!==true||board.day!==day)return;
    const {decisionEvidence,controlInputs,selectedInputs}=require('../core/daily-pick-review');
    const key=digest([board.day,board.weather.status,board.ruleVersion,board.ruleFingerprint||null,board.scan,board.reviewStudy||null,decisionEvidence(board),board.cards.map(selectedInputs),(board.reviewControls||[]).map(controlInputs)]);
    if(key===lastKey)return;
    const result=await job({...options(),action:'daily-pick-freeze',board,guardWorkspaceWrite:true},{authorize:current});
    if(!result.ok)throw Error('当次选股尚未冻结');
    if(current())lastKey=key;
   }else if(at-lastSweep>=60000){
    const config=options();
    const result=await job({...config,action:'daily-pick-update',after:cursor,prioritySlot,through:aShareCalendarDate(at),indexSeries:indices(),guardWorkspaceWrite:true,...(config.radarRoot?{radarReviewCursor:radarCursor}:{})},{authorize:current});
    if(!result.ok){
      // A busy worker never started this slot. Leave it retryable when the
      // original worker budget is released; only an attempted failure moves
      // the rotation/cooldown so one bad horizon cannot block the others.
      if(result.code!=='WORKSPACE_BUSY'){prioritySlot=nextReviewSlot(prioritySlot);lastSweep=at;}
      throw Error('到期观察尚未补齐');}
    if(!current())return;
    if(!result.result||typeof result.result!=='object')throw Error('到期观察回执无效');
    if(result.result.day!=null&&(!isAShareCalendarDate(result.result.day)||result.result.day>day))throw Error('到期观察日期超出请求范围');
    // Descriptive only: a malformed/forged precheck stays unknown and never
    // changes the original sweep, freeze or review decision below.
    horizonPrecheck=validHorizonPrecheck(result.result.horizonPrecheck)?result.result.horizonPrecheck:null;
    if(result.result.backlog)cursor=result.result.day||'';
    prioritySlot=nextReviewSlot(prioritySlot);lastSweep=at;
    for(const [key,attempt] of attempts)if(attempt.expires<=at)attempts.delete(key);
    const radar=config.radarRoot&&validRadarDemand(result.result.radarReview,{day,now:lastClock})?result.result.radarReview:null;
    const keyOf=row=>row.provider+'/'+row.symbol;
    const eligible=row=>typeof row?.symbol==='string'&&/^[0-9]{6}$/.test(row.symbol)&&['eastmoney','tencent'].includes(row.provider)&&
     (attempts.get(keyOf(row))?.retryAt??0)<=at;
    const original=Array.isArray(result.result.needed)?result.result.needed.find(eligible):null;
    const radarDue=radar?.needed.find(eligible);
    // Stay on a page while any demand is still eligible. Move on only when
    // its available candidates were handled, cooled down or no longer needed.
    if(radar&&!radarDue)radarCursor=radar.nextCursor;
    // Fair sharing of the original single collection slot; the same source/code
    // uses the same retry state, including when both streams request it.
    const distinct=original&&radarDue&&keyOf(original)!==keyOf(radarDue);
    const due=distinct&&preferRadar?radarDue:original||radarDue;
    if(distinct&&due&&collect)preferRadar=!preferRadar;
    if(due&&collect&&current()){
     const key=due.provider+'/'+due.symbol;
     let status='failed';
     try{
      const reply=await collect(due,{authorize:current});
      status=current()?historyReceipt(reply,due):'denied';
     }finally{
      const finished=now();
      // A busy worker admitted no request. A missing/mismatched receipt is a
      // failed collection even when the worker's transport envelope says OK.
      const failureDelay=status==='failed'?Math.min(60*minute,Math.max(5*minute,(attempts.get(key)?.failureDelay||0)*2)):0;
      const delay=status==='saved'?successCooldown:status==='busy'?minute:status==='denied'?30*minute:failureDelay;
      if(stamp(finished)&&finished>=at&&current())attempts.set(key,{retryAt:finished+delay,expires:finished+successCooldown,failureDelay});
     }
     return {collection:status};
    }
   }
 }
 function producerAuthorized(entry){
  try{return enabled()&&entry.epoch===noticeAuthorityVersion()&&stamp(now())&&now()>=entry.publication.capturedAt;}catch{return false;}
 }
 function discardProducer(entry,error){
  producerQueue.shift();producerBytes-=entry.bytes;
  producerFailures.push({producer:entry.publication.producer,day:entry.publication.archiveDay,key:entry.publication.key,capturedAt:entry.publication.capturedAt,sourceRowCount:entry.publication.rows.length,reason:producerIssue,bytes:entry.bytes,snapshot:entry.publication});
  producerFailureBytes+=entry.bytes;
  for(const failure of producerFailures)if(producerFailureBytes>4*1024*1024&&failure.snapshot){producerFailureBytes-=failure.bytes;delete failure.snapshot;}
  if(producerFailures.length>32){const first=producerFailures.shift();if(first.snapshot)producerFailureBytes-=first.bytes;}entry.reject(error);
 }
 async function drainProducers(){
  while(producerQueue.length){
   const entry=producerQueue[0];
   if(!producerAuthorized(entry)){producerIssue='AUTHORIZATION_OR_CLOCK_CHANGED';discardProducer(entry,Error('原策略发布冻结授权或时钟已变化'));continue;}
   const allowed=()=>producerAuthorized(entry);
   let reply;try{reply=await job({...options(),action:'daily-pick-producer-freeze',publication:entry.publication,guardWorkspaceWrite:true},{authorize:allowed});}
   catch{producerIssue='FREEZE_WORKER_FAILED';discardProducer(entry,Error('原策略发布冻结失败，原批次未确认'));continue;}
   if(!allowed()){producerIssue='AUTHORIZATION_OR_CLOCK_CHANGED';discardProducer(entry,Error('原策略发布冻结授权或时钟已变化'));continue;}
   if(reply?.code==='WORKSPACE_BUSY'){producerIssue='WORKSPACE_BUSY';producerDeferred=true;return false;}
   const receipt=reply?.result,expectedTasks=entry.publication.rows.filter(row=>typeof row?.code==='string'&&/^\d{6}$/.test(row.code)).length*nextReviewHorizons.length;
   if(reply?.ok!==true||!receipt||!Array.isArray(receipt.taskIds)||receipt.taskIds.length!==expectedTasks||new Set(receipt.taskIds).size!==expectedTasks||receipt.taskIds.some(id=>typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))||
      !/^[a-f0-9]{64}$/.test(receipt.hash||'')||receipt.key!==entry.publication.key||receipt.day!==entry.publication.archiveDay||
      receipt.producer!==entry.publication.producer||receipt.sourceRowCount!==entry.publication.rows.length||!stamp(receipt.recordedAt)||!stamp(receipt.capturedAt)||
      receipt.capturedAt>receipt.recordedAt||receipt.recordedAt>now()||!stamp(receipt.verifiedAt)||receipt.verifiedAt<entry.publication.capturedAt||receipt.verifiedAt>now()||
      (receipt.reused===true?receipt.capturedAt>entry.publication.capturedAt:receipt.reused!==false||receipt.capturedAt!==entry.publication.capturedAt)){
    producerIssue='FREEZE_RECEIPT_UNCONFIRMED';discardProducer(entry,Error('原策略发布尚未取得冻结及任务回执'));continue;
   }
   producerQueue.shift();producerBytes-=entry.bytes;producerIssue=null;
   // Only the validated reply for this generation can supply a journal hash.
   entry.confirmation.freezeHash=receipt.hash;entry.confirmation.verifiedAt=receipt.verifiedAt;
   entry.resolve(reply);
  }
  return true;
 }
 function run(withSweep){
  if(!flight){producerDeferred=false;flight=Promise.resolve().then(async()=>{
   const drained=await drainProducers();
   const result=withSweep?await sweep():undefined;
   if(drained)await drainProducers();
   return result;
  }).finally(()=>{flight=null;if(producerQueue.length&&!producerDeferred)void run(false).catch(()=>{producerIssue='FREEZE_RECEIPT_UNCONFIRMED';});});}
  return flight;
 }
 function publish(input){
  if(input?.producer==='candidate-pool'&&Array.isArray(input.rows))candidatePublications.delete(input.rows);
  let publication;
  try{
   const capturedAt=now();if(!enabled()||!stamp(capturedAt)||capturedAt<producerLastClock)throw Error('原策略发布冻结授权或时钟不可用');
   publication=require('../core/pick-producer-freeze').captureProducerPublication(input,{capturedAt});producerLastClock=capturedAt;
  }catch(error){producerIssue='PUBLICATION_REJECTED';return Promise.reject(error);}
  const group=publication.producer+'/'+publication.archiveDay;
  const pending=producerQueue.findLast(entry=>entry.group===group);
  if(pending?.publication.key===publication.key)return queued(input,publication,pending);
  const bytes=Buffer.byteLength(JSON.stringify(publication));
  if(producerQueue.length>=32||bytes>4*1024*1024-producerBytes){producerIssue='PUBLICATION_QUEUE_CAPACITY';return Promise.reject(Error('原策略发布冻结队列达到上限，尚未冻结'));}
  let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const entry={group,publication,bytes,promise,resolve,reject,epoch:noticeAuthorityVersion(),confirmation:{freezeHash:null,verifiedAt:null}};
  producerQueue.push(entry);producerBytes+=bytes;
  if(!flight)void run(false).catch(()=>{producerIssue='FREEZE_RECEIPT_UNCONFIRMED';});
  return queued(input,publication,entry);
 }
 function tick(){
  if(!enabled()&&!producerQueue.length)return Promise.resolve();
  return run(true);
 }

 return {tick,publish,status:()=>({pendingProducerPublications:producerQueue.length,pendingProducerBytes:producerBytes,producerIssue,producerFailures:producerFailures.map(({snapshot,...failure})=>({...failure,snapshotRetained:!!snapshot})),horizonPrecheck})};
}
module.exports={createDailyPickRuntime,candidatePublicationOf};
