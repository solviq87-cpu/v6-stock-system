'use strict';
// Original market projections registered for the existing rerun scheduler.
// Code selects the consumers; JSON only points to a private, byte-bound
// original. Missing originals fail the dispatch instead of advancing state.
const path=require('node:path');
const crypto=require('node:crypto');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');
const {readCloseMarketResearchEvidence}=require('./factor-daily-research-cycle');
const KEYS=Object.freeze(['fund-flow-receipt','extreme-session-coverage']);
// The scheduled perception and post-dispatch seal must also bind the raw
// originals, not only their metadata envelope. Never expose their private
// paths. The fixed registry bounds this read to two inputs of at most 5 MiB.
function originalMarketInputIdentities(evidence,{readyKeys=null}={}){
 return KEYS.filter(key=>!readyKeys||readyKeys.includes(key)).map(key=>{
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
   let view;
   try{view=readCloseMarketResearchEvidence(original.originalEvidenceFile,{asOf});}
   catch{return {ok:false,status:'original-input-unreadable-or-invalid'};}
   if(view.inputSha256!==original.originalFileSha256||signal?.aborted)
    return {ok:false,status:'original-input-bytes-changed'};
   const known=view.coverage.days.filter(r=>r.status==='observed');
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
module.exports={createOriginalMarketConsumers,originalMarketInputIdentities,
 ORIGINAL_MARKET_CONSUMER_KEYS:KEYS};
