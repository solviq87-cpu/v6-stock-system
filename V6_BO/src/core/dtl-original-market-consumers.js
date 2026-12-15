'use strict';
// Original market projections registered for the existing rerun scheduler.
// Code selects the consumers; JSON only points to a private, byte-bound
// original. Missing originals fail the dispatch instead of advancing state.
const path=require('node:path');
const crypto=require('node:crypto');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');
const {readCloseMarketResearchEvidence}=require('./factor-daily-research-cycle');
const {projectIndexBreadthDivergence}=require('./market-regime');
const INDEX_BREADTH='index-breadth-same-window',RECOVERY='recovery-dimension-series';
const KEYS=Object.freeze(['fund-flow-receipt','extreme-session-coverage',INDEX_BREADTH,RECOVERY]);
const RECOVERY_DIMENSIONS=['breadth','volume','coreStocks','strategySignals'];
const projectionProofs=new WeakMap();
// The scheduled perception and post-dispatch seal must also bind the raw
// originals, not only their metadata envelope. Never expose their private
// paths. The fixed registry bounds this read to four inputs of at most 5 MiB.
function originalMarketInputIdentities(evidence,{readyKeys=null}={},keys=KEYS){
 return keys.filter(key=>!readyKeys||readyKeys.includes(key)).map(key=>{
  const original=evidence?.[key];
  if(!original||(!Object.hasOwn(original,'originalEvidenceFile')&&
   !Object.hasOwn(original,'originalFileSha256')))
   return {key,status:'unbound',actualSha256:null};
  if(typeof original.originalEvidenceFile!=='string'||
   !path.isAbsolute(original.originalEvidenceFile)||
   !/^[a-f0-9]{64}$/.test(original.originalFileSha256||''))
   return {key,status:'invalid-reference',actualSha256:null};
  try{
   const {raw}=readBoundedEvidenceBytes(original.originalEvidenceFile,
    {maxBytes:5*1024*1024,rejectPublic:true,localOnly:true,requireMode600:true});
   const actualSha256=crypto.createHash('sha256').update(raw).digest('hex');
   return {key,status:actualSha256===original.originalFileSha256?'bound':'changed',actualSha256};
  }catch{return {key,status:'unreadable',actualSha256:null};}
 });
}

function coversWindow(rows,receipt,dateKey,knownKey,recordedKey){
 return rows.length>0&&rows[0][dateKey]===receipt.coverageStart&&rows.at(-1)[dateKey]===receipt.coverageEnd&&
  rows.every(r=>r[knownKey]<=receipt.knownAt&&r[recordedKey]<=receipt.recordedAt);
}
function matchesDeclaredRow(row,actual,additional={}){
 const expected={tradeDate:actual.date,source:actual.source,sourceId:actual.source,
  scope:actual.scope,universeBasis:actual.scope,unit:actual.unit,
  version:actual.version,sourceVersion:actual.version,dataVersion:actual.version,receiptHash:actual.receiptHash,
  knownAt:actual.knownTimestamp,knownTimestamp:actual.knownTimestamp,originalKnownAtMs:actual.knownTimestamp,
  recordedAt:actual.recordedTimestamp,recordedTimestamp:actual.recordedTimestamp,originalRecordedAtMs:actual.recordedTimestamp,
  ...Object.fromEntries(['firstKnownAt','receivedAt','availableAt','retrievedAt','quoteAt','sourceTimestamp'].map(k=>[k,actual.originalClocks?.[k]])),
  ...additional};
 return !['conflict','retracted','withdrawn','revoked','sourceConflict','quoteSourceConflict','synthetic','simulated','mock','fixture'].some(k=>row[k]===true)&&
  !['conflict','retracted','withdrawn','revoked','invalid'].includes(row.status)&&
  Object.entries(expected).every(([k,value])=>!Object.hasOwn(row,k)||
   (value!==undefined&&row[k]===value)||(k==='knownAt'&&row[k]===actual.knownAtDay));
}
function indexBreadthProjection(view,original,known){
 if(known.length!==view.coverage.days.length||!coversWindow(known,original,'tradeDate','knownAt','recordedAt')||
   !['ratio','percent'].includes(original.indexReturnUnit)||typeof original.indexId!=='string'||
   typeof original.scope!=='string'||!Array.isArray(original.rows)||original.rows.length!==known.length)return null;
 const series=known.map(r=>({date:r.tradeDate,indexReturnPct:r.indexChangePct,
  advancers:r.advancers,decliners:r.decliners,flat:r.flat??undefined,limitDown:r.limitDown,
  turnover:view.units.turnoverComparable?r.turnoverAmount:null}));
 if(!known.every((r,i)=>{
  const row=original.rows[i],point=series[i];
  const indexReturn=original.indexReturnUnit==='ratio'?point.indexReturnPct/100:point.indexReturnPct;
  const identity={...view.originalMeasurements.snapshots[r.tradeDate],date:r.tradeDate,source:r.source,
   scope:r.universeBasis,unit:original.indexReturnUnit,receiptHash:r.receiptHash};
  const optional={flat:point.flat,limitDown:point.limitDown,turnover:point.turnover,indexId:r.indexId,
   indexReturnUnit:original.indexReturnUnit,indexReturnPct:point.indexReturnPct,indexChangePct:point.indexReturnPct};
  return r.source===original.source&&r.universeBasis===original.scope&&r.indexId===original.indexId&&
   Number.isFinite(point.indexReturnPct)&&Number.isSafeInteger(point.advancers)&&Number.isSafeInteger(point.decliners)&&
   row?.date===point.date&&row.indexReturn===indexReturn&&row.advancers===point.advancers&&row.decliners===point.decliners&&
   matchesDeclaredRow(row,identity)&&Object.entries(optional).every(([k,value])=>!Object.hasOwn(row,k)||row[k]===value);
 }))return null;
 const result=projectIndexBreadthDivergence(series);
 return result.status==='descriptive-unverified'?result:null;
}
function recoveryProjection(view,original){
 const {recovery,originalMeasurements}=view;
 for(const dim of RECOVERY_DIMENSIONS){
  const rows=originalMeasurements.dimensions[dim],declared=original[dim],result=recovery.dimensions[dim];
  if(!declared||!Array.isArray(rows)||!Array.isArray(declared.rows)||rows.length!==declared.rows.length||
   !coversWindow(rows,declared,'date','knownTimestamp','recordedTimestamp')||
   !rows.every((r,i)=>r.source===declared.source&&r.scope===declared.scope&&r.unit===declared.unit&&
    r.date===declared.rows[i]?.date&&r.value===declared.rows[i].value&&matchesDeclaredRow(declared.rows[i],r))||
   !/^[a-f0-9]{64}$/.test(result?.seriesFingerprint??''))return null;
 }
 const dimensions=Object.fromEntries(RECOVERY_DIMENSIONS.map(d=>[d,recovery.dimensions[d]]));
 const order=recovery.order.map(group=>({...group,dimensions:group.dimensions.filter(d=>RECOVERY_DIMENSIONS.includes(d))}))
  .filter(group=>group.dimensions.length);
 return {method:recovery.method,troughDate:recovery.troughDate,dimensions,order};
}
function researchProjection(key,view,original,known){
 if(view.originalMeasurements?.eligible!==true)return null;
 const isIndex=key===INDEX_BREADTH;
 const projection=isIndex?indexBreadthProjection(view,original,known):recoveryProjection(view,original);
 if(!projection)return null;
 return {projection,originalProjectionProof:{originalFileSha256:view.inputSha256,
  projectionSha256:crypto.createHash('sha256').update(JSON.stringify(projection)).digest('hex'),
  observedDays:isIndex?projection.knownSessions:known.length,
  resultCount:isIndex?projection.divergenceDays:projection.order.reduce((n,g)=>n+g.dimensions.length,0)}};
}
function readOriginalMarketProjectionProof(key,result){
 const issued=projectionProofs.get(result);
 return issued&&issued.key===key?issued.proof:null;
}

function createOriginalMarketConsumers({evidence=null,asOf,journalDir=null}={}){
 const expected=evidence?require('./dtl-data-receipt-readiness').assessDtlDataReceiptReadiness({evidence,asOf}).rows:[];
 const registry={};
 for(const key of KEYS)registry[key]=Object.freeze({
  consume({row,signal,researchOnly,canTrade}={}){
   if(signal?.aborted||researchOnly!==true||canTrade!==false||row?.key!==key||row.status!=='ready-to-consume')
    return {ok:false,status:'original-consumer-admission-rejected'};
   const original=evidence?.[key];
   if(original&&row.contentFingerprint!==expected.find(r=>r.key===key)?.contentFingerprint)
    return {ok:false,status:'original-readiness-binding-mismatch'};
   if(!original||typeof original.originalEvidenceFile!=='string'||!path.isAbsolute(original.originalEvidenceFile)||
    !/^[a-f0-9]{64}$/.test(original.originalFileSha256||''))
    return {ok:false,status:'original-input-reference-missing'};
   if(journalDir&&(path.resolve(original.originalEvidenceFile)===path.resolve(journalDir)||
    path.resolve(original.originalEvidenceFile).startsWith(path.resolve(journalDir)+path.sep)))
    return {ok:false,status:'original-input-inside-rerun-output-rejected'};
   const includeOriginalMeasurements=key===INDEX_BREADTH||key===RECOVERY;
   let view;
   try{view=readCloseMarketResearchEvidence(original.originalEvidenceFile,{asOf,includeOriginalMeasurements});}
   catch{return {ok:false,status:'original-input-unreadable-or-invalid'};}
   if(view.inputSha256!==original.originalFileSha256||signal?.aborted)
    return {ok:false,status:'original-input-bytes-changed'};
   const known=view.coverage.days.filter(r=>r.status==='observed');
   if(includeOriginalMeasurements){
    const verified=researchProjection(key,view,original,known);
    if(!verified)return {ok:false,status:'original-input-does-not-support-ready-receipt'};
    const result={projection:verified.projection,ok:true,status:'original-'+key+'-projection-consumed',
     acceptanceClaimed:false,canTrade:false,canNotify:false};
    projectionProofs.set(result,{key,proof:Object.freeze(verified.originalProjectionProof)});
    return result;
   }
   const completeWindow=view.coverage.days.length>0&&known.length===view.coverage.days.length&&
    known[0].tradeDate===original.coverageStart&&known.at(-1).tradeDate===original.coverageEnd&&
    known.every(r=>r.knownAt<=original.knownAt&&r.recordedAt<=original.recordedAt);
   const byDate=new Map(known.map(r=>[r.tradeDate,r]));
   const extremeSeriesMatches=Array.isArray(original.rows)&&original.rows.length===known.length&&
    original.rows.every(r=>{
     const actual=byDate.get(r.date);
     return actual&&['limitUp','limitDown','advancers','decliners'].every(k=>r[k]===actual[k])&&
      Number.isFinite(actual.turnoverAmount)&&r.turnover===actual.turnoverAmount;
    });
   const verified=key==='fund-flow-receipt'
    ?completeWindow&&original.unit==='CNY'&&view.units.fundsComparable&&
     known.every(r=>r.fundScope===original.scope&&typeof r.fundNetFlow==='number'&&Number.isFinite(r.fundNetFlow))
    :completeWindow&&view.units.turnoverComparable&&extremeSeriesMatches&&
     view.extreme.sessions.every(r=>r.fullyEvaluated);
   return verified?{ok:true,status:'original-'+key+'-projection-consumed',
    originalFileSha256:view.inputSha256,observedDays:known.length,
    acceptanceClaimed:false,canTrade:false,canNotify:false}
    :{ok:false,status:'original-input-does-not-support-ready-receipt'};
  },
  withdraw({researchOnly,canTrade}={}){
   // These read-only consumers hold no production cache or mutable model.
   // The original rerun journal seals this invalidation; older journals stay.
   return researchOnly===true&&canTrade===false
    ?{ok:true,status:'original-readonly-projection-withdrawn',projection:null,acceptanceClaimed:false,canTrade:false}
    :{ok:false,status:'original-consumer-admission-rejected'};
  }
 });
 return Object.freeze(registry);
}
module.exports={createOriginalMarketConsumers,originalMarketInputIdentities,readOriginalMarketProjectionProof,matchesDeclaredRow,
 ORIGINAL_MARKET_CONSUMER_KEYS:KEYS};
