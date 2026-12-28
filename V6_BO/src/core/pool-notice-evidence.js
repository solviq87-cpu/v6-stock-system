'use strict';
// SYS06: withheld notification decisions have a separate private namespace.
// They never enter the production signal list, learning or a delivery queue.
const path=require('node:path');
const {setImmediate:yieldTurn}=require('node:timers/promises');
const {performance}=require('node:perf_hooks');
const {privateRoot}=require('./research-workspace-store');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {immutableSnapshot,createProductionSignalEvidence}=require('./signal-evidence-chain');
const {originalRowDay,producerSignalId,producerSignalIdentity}=require('./pick-producer-identity');
const Journal=require('./production-signal-journal');
const {quoteUseEligibility}=require('./quote-observation-view');
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const clock=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15;
const groups=new Map([['pool',['candidate-pool','精选池未发送']],['trend',['trend-pool','趋势池未发送']]]);
const namespace=root=>path.join(privateRoot(root),'pool-notices');
const flags={countsAsHit:false,canTrain:false,canNotify:false,attemptedDelivery:false};

function producerReference(type,row,strategyVersion,ruleFingerprint){
 if(!groups.has(type)||typeof row?.code!=='string'||!/^\d{6}$/.test(row.code)||
    typeof strategyVersion!=='string'||!strategyVersion.trim()||strategyVersion.length>160||!hash(ruleFingerprint))return null;
 const raw=immutableSnapshot(row),sourceDay=originalRowDay(raw),producer=groups.get(type)[0];
 if(!sourceDay||raw.code!==row.code)return null;
 // This is an input address. A publication hash cannot be inferred from it.
 return {producer,sourceDay,code:raw.code,...producerSignalIdentity(producer,sourceDay,raw,strategyVersion),
  strategyVersion,ruleFingerprint};
}
function moduleDecision(type,state,now){
 const used=state?.used?.[type]??0,limit=state?.cap?.[type];
 const day=typeof state?.day==='string'?state.day.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
 if(day!==aShareCalendarDate(now)||!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(limit)||limit<1)return null;
 return {day,used,limit};
}
function withheld({type,row,now,admitted,quota,ordinal,limit,governance,strategyVersion,manifest,versionContext}){
 if(!groups.has(type)||!clock(now))throw Error('原候选通知判定时点无效');
 const reference=producerReference(type,row,strategyVersion,manifest?.fingerprint);
 const gate=governance?.scope==='central-governance-reservation'&&governance.type===type&&governance.code===row.code&&
  clock(governance.evaluatedAt)&&governance.evaluatedAt<=now&&typeof governance.decision?.allow==='boolean'?governance:null;
 const module=admitted?null:moduleDecision(type,quota,now);
 const trimmed=admitted&&Number.isInteger(ordinal)&&ordinal>limit;
 const score=type==='pool'?row.score:row.trendScore;
 const reason=!admitted?(module&&module.used>=module.limit?'MODULE_DAY_LIMIT':'MODULE_RESERVATION_UNCONFIRMED'):
  trimmed?'NOTIFICATION_ROW_LIMIT':gate?.decision.allow===false?gate.decision.reason:
   (row.prob??row.riseProb??row.score??row.trendScore)==null?'MISSING_SCORE':'REVIEW_UNCONFIRMED';
 const poolNotice={...flags,status:'not-sent',type,reason,module,governance:gate,
  ordinal:trimmed?ordinal:null,limit:trimmed?limit:null};
 // A rejected reservation happened at its own evaluation. Trimming, absence
 // of a score and module refusal happened at the outer decision instead.
 const triggerAt=gate?.decision.allow===false?gate.evaluatedAt:now;
 return createProductionSignalEvidence({code:row.code,type:groups.get(type)[1],triggerAt,capturedAt:now,
  recordKind:'observation',strategyVersion,strategyDependencies:manifest,versionContext,
  strategyConfigHash:row.strategyConfigHash,quote:row,conditions:row.conditionEvidence,conditionCoverage:row.conditionCoverage,
  model:{value:score,kind:Number.isFinite(score)?'score':'unknown',target:gate?.model?.target,
   rankingValue:gate?.model?.fusedValue,rankingKind:gate?.model?.fusedKind},
  inputs:{metrics:{producerReference:reference,poolNotice},qualityEvidence:quoteUseEligibility(row,triggerAt)},
  opposingReasons:[reason],risk:{text:row.risk,stopLoss:row.stopRef||row.stopLoss,invalidWhen:row.invalidWhen}});
}

// The caller already detached the source at its decision clock. Yield before
// starting disk work and between small slices. The single-flight scanner
// still waits for the result, so a second scan cannot start another writer.
async function archive(root,requests,{journal=Journal,authorize,now}){
 await yieldTurn();
 if(!authorize())return 0;
 const dir=namespace(root);
 let saved=0,started=performance.now();
 for(const request of requests){
  if(!authorize())break;
  try{
   const record=withheld(request);
   if(!authorize())break;
   const receipt=journal.appendEvidence(dir,record,{clock:now});
   if(receipt?.status==='archived'&&receipt.signalId===record.signalId)saved++;
  }catch{} // One unavailable original must not suppress independent receipts.
  if(performance.now()-started>=8){
   await yieldTurn();
   started=performance.now();
  }
 }
 return saved;
}
function read(root,query){
 const result=Journal.readEvidence(namespace(root),query);
 for(const {evidence:e} of result.records){
  const notice=e.inputs?.metrics?.poolNotice,ref=e.inputs?.metrics?.producerReference;
  const group=groups.get(notice?.type);
  if(!group||e.type!==group[1]||e.recordKind!=='observation'||notice.status!=='not-sent'||
     !Object.keys(flags).every(k=>notice[k]===false)||
     ref!==null&&(ref?.producer!==group[0]||ref.code!==e.code||!isAShareCalendarDate(ref.sourceDay)||
       !hash(ref.inputHash)||!hash(ref.ruleFingerprint)||
       ref.strategyVersion!==e.strategyVersion||ref.ruleFingerprint!==e.strategyDependencies?.fingerprint||
       ref.signalId!==producerSignalId(group[0],ref.sourceDay,e.code,e.strategyVersion,ref.inputHash)))
   throw Error('候选通知排除记录来源冲突');
 }
 return {...result,...flags,scope:'pool-notices'};
}
module.exports={producerReference,archive,read};
