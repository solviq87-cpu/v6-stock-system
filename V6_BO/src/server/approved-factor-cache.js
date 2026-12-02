'use strict';

// A private background read projects an already-approved t-day model onto the
// next original trading session. It never trains, approves, or executes orders.
const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const fs=require('node:fs'),path=require('node:path');
// The main research store atomically replaces research.json. A bounded identity
// sample avoids reading/decoding up to 64 MiB on the foreground decision path.
// This is an invalidation token, never a substitute for the worker's archive digest.
function approvedFactorInputRevision({archiveRoot,configFile}={}){
  try{
    const root=require('../core/research-workspace-store').privateRoot(archiveRoot);
    const identity=(file,privateFile,limit)=>{
      const stat=fs.lstatSync(file,{bigint:true});
      if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1n||stat.size<1n||stat.size>BigInt(limit)||privateFile&&(stat.mode&0o077n)!==0n)throw Error();
      return [stat.dev,stat.ino,stat.mode,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
    };
    return identity(path.join(root,'research.json'),true,64*1024*1024)+'/'+identity(configFile,false,1024*1024);
  }catch{return null;}
}
const TTL=15*60000,SCHEMA='fayo-numeric-orthogonal-v1';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const instant=value=>time(value)?value:typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const normalize=value=>String(value||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');

function projectApprovedFactors(report,{signalDay,targetDay,now,loadedAt=now}={}){
  const source=report?.factors?.approvedScoring;
  const result={protocol:'fayo-approved-factor-ranking-v1',status:'missing-approved-observations',signalDay,targetDay,
    loadedAt,modelVersion:null,modelFingerprint:null,approvedAt:null,rows:[],missing:[],
    canTrade:false,changesOriginalGates:false,changesSelectionScore:false,
    note:'原交易日 t 的已批准因子只用于相邻 t+1 候选排序；共振仍优先，缺可比分数时保留原精选排序。'};
  const approvedAt=instant(source?.approvedAt),trainCutoff=instant(source?.trainCutoff);
  if(!time(now)||!time(loadedAt)||loadedAt>now||report?.authority!=='fayo-intelligence-research'||report.day!==signalDay||source?.day!==signalDay||
     source?.status!=='ready'||source?.modelEvidenceReview?.status==='requires-revalidation'||
     source?.factorSchema!==SCHEMA||!time(source.asOf)||source.asOf>now||source.asOf>loadedAt||
     !Number.isSafeInteger(source.modelVersion)||source.modelVersion<1||!hash(source.modelFingerprint)||
     !time(approvedAt)||approvedAt>source.asOf||!time(trainCutoff)||trainCutoff>approvedAt||
     !time(source.trainingLabelKnownAtMax)||source.trainingLabelKnownAtMax>=approvedAt||
     source.canTrade!==false||source.changesOriginalGates!==false||!Array.isArray(source.rows)){
    result.missing=['未取得具有原批准、训练截止和完整指纹的数值模型'];return result;
  }
  Object.assign(result,{modelVersion:source.modelVersion,modelFingerprint:source.modelFingerprint,approvedAt,
    trainCutoff,trainingSignalStart:source.trainingSignalStart,trainingSignalEnd:source.trainingSignalEnd,
    trainingLabelKnownAtMax:source.trainingLabelKnownAtMax});
  const seen=new Set(),duplicates=new Set();
  for(const row of source.rows){
    const code=row?.code;if(seen.has(code))duplicates.add(code);seen.add(code);
  }
  for(const row of source.rows){
    if(!row||duplicates.has(row.code)||!/^\d{6}$/.test(row.code||'')||row.eligibleForNextSession!==true||
       row.day!==signalDay||row.signalDay!==signalDay||row.targetDay!==targetDay||signalDay>=targetDay||
       !time(row.observationAt)||aShareCalendarDate(row.observationAt)!==signalDay||row.observationAt<approvedAt||
       !time(row.calendarKnownAt)||row.calendarKnownAt>row.observationAt||!row.calendarSource||
       !time(row.targetOpenAt)||aShareCalendarDate(row.targetOpenAt)!==targetDay||row.observationAt>=row.targetOpenAt||
       !time(row.scoredAt)||row.scoredAt<row.observationAt||row.scoredAt>source.asOf||
       row.modelVersion!==source.modelVersion||row.modelFingerprint!==source.modelFingerprint||
       !finite(row.score)||!finite(row.threshold)||!Array.isArray(row.missing)||row.missing.length||
       !Number.isSafeInteger(row.factorCount)||row.factorCount<1||!row.sourceCheckId||row.canTrade!==false)continue;
    result.rows.push({...row,scoreUnit:'approved-net-return-model-score',approvedAt});
  }
  if(result.rows.length)result.status='ready';
  else result.missing=['缺少与原已批模型、t 日观察和相邻 t+1 日历同时对应的完整分数'];
  return result;
}

function createApprovedFactorCache({clock=Date.now,isPrimary,enabled,session,calendar,readResearch,inputRevision,getAuthorityVersion=()=>0,onChange=()=>{}}={}){
  if([clock,isPrimary,enabled,session,readResearch,getAuthorityVersion].some(fn=>typeof fn!=='function')||typeof calendar?.isOpen!=='function'||inputRevision!==undefined&&typeof inputRevision!=='function')
    throw Error('获批因子投影缺少原只读接口');
  let cached=null,busy=false,nextAt=0,lastError=null,generation=0,revision=null,authorityRevision=null;
  // An observed permission loss invalidates both cached and in-flight evidence.
  // A later re-enable must obtain a fresh read, never resurrect the old cache.
  function invalidate(){cached=null;nextAt=0;generation++;}
  function permitted(){
    try{
      // Bracket the existing role/config checks with the same input identity.
      // A source revision during a read fences both a cached result and an in-flight result.
      const before=inputRevision?.(),authority=getAuthorityVersion();
      if(isPrimary()!==true||enabled()!==true)throw Error();
      // A restored role must not revive a cached or pending result even if
      // neither the research archive nor its model configuration changed.
      if(authority!==getAuthorityVersion())throw Error();
      if(authorityRevision!==authority){invalidate();authorityRevision=authority;}
      if(inputRevision){
        const after=inputRevision();
        if(typeof before!=='string'||!before||before.length>1024||before!==after)throw Error();
        if(revision!==after){invalidate();revision=after;}
      }
      return true;
    }catch{revision=null;authorityRevision=null;invalidate();return false;}
  }
  function current(now){if(!time(now)||cached&&cached.loadedAt>now){invalidate();return false;}if(cached&&now-cached.loadedAt>TTL)cached=null;return !!cached;}
  function read({day}={}){
    const now=clock();if(day===undefined)day=time(now)?aShareCalendarDate(now):null;
    if(!permitted()||!current(now)||cached.targetDay!==day)
      return {protocol:'fayo-approved-factor-ranking-v1',status:'waiting-background-evidence',targetDay:day,signalDay:null,rows:[],
        missing:[lastError||'后台尚未完成前一交易日获批模型与观察的只读核对'],canTrade:false,changesOriginalGates:false,changesSelectionScore:false};
    return JSON.parse(JSON.stringify(cached));
  }
  async function tick(){
    const now=clock();if(!permitted())return;if(!time(now)){invalidate();return;}current(now);if(busy||now<nextAt)return;
    const day=aShareCalendarDate(now),s=session(now),minute=new Date(now+28800000).getUTCHours()*60+new Date(now+28800000).getUTCMinutes();
    if(normalize(s?.day)!==day||s?.minute!==minute||minute<510||minute>=900||calendar.isOpen(day)!==true)return;
    let signalDay=null;
    for(let i=1;i<45;i++){
      const previous=new Date(Date.parse(day)-i*86400000).toISOString().slice(0,10);
      if(calendar.isOpen(previous)===true){signalDay=previous;break;}
    }
    if(!signalDay){lastError='原交易日历没有可核实的相邻前一交易日';return;}
    busy=true;nextAt=now+TTL;const startedGeneration=generation;
    try{
      const result=await readResearch({day:signalDay,now});
      const loadedAt=clock();
      if(!permitted()||generation!==startedGeneration||!time(loadedAt)||loadedAt<now||aShareCalendarDate(loadedAt)!==day)return;
      if(result?.ok!==true)throw Error(result?.error||'获批因子研究证据读取未完成');
      cached=projectApprovedFactors(result.result,{signalDay,targetDay:day,now:loadedAt,loadedAt});
      // Reuse this authorized result; publishing the projection starts no research.
      require('../core/research-governance-cache').remember(result.result,{now:loadedAt});lastError=null;
      try{const pending=onChange({asOf:loadedAt});if(pending?.then)void Promise.resolve(pending).catch(()=>{});}catch{/* An observer cannot fail the authorized read. */}
    }catch(error){if(generation!==startedGeneration)return;cached=null;lastError=String(error.message||'获批因子暂不可用').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,300);}
    finally{busy=false;}
  }
  function status(){const usable=permitted()&&current(clock());return {loadedAt:usable?cached.loadedAt:null,status:usable?cached.status:'waiting-background-evidence',refreshing:busy,lastError};}
  return {read,tick,status};
}

module.exports={createApprovedFactorCache,projectApprovedFactors,approvedFactorInputRevision,TTL,SCHEMA};
