'use strict';
// Project the existing readiness receipts, not a second journal or scheduler.
const kinds=['evidence-needed','verification-needed','recovery-needed','configuration-required','historical-only','conflict','not-owner','external-acceptance'];
const idOK=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_./-]{0,127}$/.test(v);
const reasonOK=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,95}$/.test(v);
const listOK=(v,max,valid)=>Array.isArray(v)&&v.length<=max&&Array.from(v).every(valid);
const missingOK=v=>typeof v==='string'&&v.trim().length>0;
const originalOwners=new Set(['risk-observation','plan-observer','history-financial','feedback']);
const map={
 'missing-data':['evidence-needed','MATCH_EXISTING_EVIDENCE'],
 unverified:['verification-needed','VERIFY_ORIGINAL_RECEIPT'],
 failed:['recovery-needed','INSPECT_EXISTING_RECOVERY'],
 unconfigured:['configuration-required','CHECK_ORIGINAL_CONFIGURATION'],
 'historical-snapshot':['historical-only','WAIT_ORIGINAL_SESSION']
};
function buildEvidenceGapLedger({components,dependencies,asOf,replica=false}={}){
 if(!Number.isSafeInteger(asOf)||asOf<=0||!Array.isArray(components)||!Array.isArray(dependencies)||components.length>128||dependencies.length>128||typeof replica!=='boolean')throw Error('invalid readiness gap scope');
 const rows=[],ids=new Set();let observedNormal=0,externalReady=0;
 const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=asOf?v:null;
 function reserve(scope,row){
  if(!idOK(row?.id))throw Error('invalid readiness gap identity');
  const key=scope+':'+row.id;if(ids.has(key))throw Error('duplicate readiness gap identity');ids.add(key);return key;
 }
 for(const r of components){
  const key=reserve('component',r);
  const reasons=Array.isArray(r.reasonCodes)&&r.reasonCodes.length<=32?[...new Set(r.reasonCodes.filter(reasonOK))].sort():[];
  const malformed=r.reasonCodes!==undefined&&!listOK(r.reasonCodes,32,reasonOK)||
   r.missing!==undefined&&!listOK(r.missing,128,missingOK);
  const contradicted=r.status==='normal'&&(malformed||reasons.some(c=>c.includes('CONFLICT'))||
   Array.isArray(r.missing)&&r.missing.length>0||[r.lastAttemptAt,r.lastSuccessAt].some(v=>v!=null&&stamp(v)===null));
  if(r.status==='normal'&&!contradicted){observedNormal++;continue;}
  const codes=contradicted?[...new Set(['NORMAL_RECEIPT_CONFLICT',...reasons.filter(c=>c.includes('CONFLICT'))])].sort():reasons.length?reasons:['REASON_UNAVAILABLE'];
  for(const reason of codes){
   let [kind,nextActionCode]=Object.hasOwn(map,r.status)?map[r.status]:['verification-needed','VERIFY_ORIGINAL_RECEIPT'];
   if(r.status==='unconfigured'&&replica&&originalOwners.has(r.id)){kind='not-owner';nextActionCode='READ_PRIMARY_RECEIPT_ONLY';}
   else if(reason.includes('CONFLICT')){kind='conflict';nextActionCode='REVIEW_CONFLICT_WITHOUT_OVERRIDE';}
   rows.push({gapId:key+':'+reason,scope:'component',componentId:r.id,reasonCode:reason,kind,nextActionCode,
    lastAttemptAt:stamp(r.lastAttemptAt),lastSuccessAt:stamp(r.lastSuccessAt),dispatchAllowed:false});
  }
 }
 for(const r of dependencies){
  const key=reserve('dependency',r);
  if(r.ready===true&&(r.missing===undefined||listOK(r.missing,128,missingOK)&&r.missing.length===0)){externalReady++;continue;}
  rows.push({gapId:key+':EXTERNAL_ACCEPTANCE_UNVERIFIED',scope:'dependency',componentId:r.id,
   reasonCode:'EXTERNAL_ACCEPTANCE_UNVERIFIED',kind:'external-acceptance',nextActionCode:'OBTAIN_EXTERNAL_ACCEPTANCE',
   lastAttemptAt:null,lastSuccessAt:null,dispatchAllowed:false});
 }
 rows.sort((a,b)=>a.gapId<b.gapId?-1:a.gapId>b.gapId?1:0);
 const counts=Object.fromEntries(kinds.map(kind=>[kind,0]));for(const row of rows)counts[row.kind]++;
 return {schemaVersion:1,scope:'existing-system-readiness-receipts',asOf,instanceRole:replica?'replica':'primary',
  componentCount:components.length,observedNormal,dependencyCount:dependencies.length,externalReady,gapCount:rows.length,counts,rows,
  completeSystemCoverage:false,historyPersisted:false,actualDispatch:false,researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionCertified:false};
}
module.exports={buildEvidenceGapLedger};
