'use strict';
// A50: read-only projection of the existing candidate registry, not a new
// provider, knowledge database, installer, or trading signal.
function projectResourceIndex(report,{query='',asOfDate=null}={}){
 if(typeof query!=='string'||query.length>120||/[\u0000-\u001f\u007f]/u.test(query))throw Error('invalid resource query');
 if(asOfDate!==null&&(typeof asOfDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)||!Number.isFinite(Date.parse(asOfDate))||new Date(asOfDate).toISOString().slice(0,10)!==asOfDate))throw Error('invalid observation cutoff');
 if(report?.scope!=='offline-inventory-not-runtime-or-license-verification'||report.profile!=='zero-cost'||report.maxNewExternalFeeCny!==0||!Array.isArray(report.candidates)||report.candidates.length!==51)throw Error('invalid resource inventory');
 const byId=new Map(report.candidates.map(c=>[c.id,c]));
 if(byId.size!==51)throw Error('duplicate candidate identity');
 const catalog=byId.get('awesome-quant'),origin=catalog?.publicUpstreamObservation;
 if(catalog?.policy!=='reference'||!origin||!Array.isArray(catalog.resourceIndex)||catalog.resourceIndex.length>30)throw Error('missing resource index');
 // Registry observations have day precision only. A same-day historical
 // cutoff cannot prove the information was known before a decision.
 const visible=o=>asOfDate===null||o.date<asOfDate;
 const observation=o=>({date:o.date,commit:o.observedCommit,readme:{...o.readmeEvidence},licenseLabel:o.license,licenseFile:o.licenseEvidence?{...o.licenseEvidence}:null});
 const seen=new Set(),urls=new Set(),entries=[];
 const needle=query.trim().normalize('NFKC').toLowerCase();
 for(const link of catalog.resourceIndex){
  const target=byId.get(link.candidateId),o=target?.publicUpstreamObservation;
  if(!target||target===catalog||!o?.licenseEvidence||link.referenceOnly!==true||link.url.toLowerCase()!==target.upstreamHint.toLowerCase()||seen.has(target.id)||urls.has(link.url.toLowerCase()))throw Error('invalid resource link');
  seen.add(target.id);urls.add(link.url.toLowerCase());
  if(!visible(origin)||!visible(o))continue;
  const match=[target.id,target.name,target.group,link.purpose,link.url].join(' ').normalize('NFKC').toLowerCase().includes(needle);
  if(!match)continue;
  const review=target.localReferenceEvidence;
  // Native receipts in the current registry are not historically timestamped
  // per check. Do not expose them through a historical cutoff.
  const localReview=asOfDate===null&&review&&review.status!=='not-recorded'?{
   status:review.status,sourceCommit:review.sourceCommit,ciHead:review.ciHead,
   workflowRunId:review.workflowRunId,jobId:review.jobId,
   fileCount:review.fileCount,matchingFiles:review.matchingFiles,nativeChecksRecorded:review.nativeChecksRecorded,
   currentTreeTested:false
  }:null;
  entries.push({candidateId:target.id,name:target.name,category:target.group,url:link.url,purpose:link.purpose,
   observation:observation(o),localReview,referenceOnly:true,
   softwareLicenseVerified:false,dataEntitlementVerified:false,externalCostVerified:false,
   externalInstallAllowed:false,externalCallAllowed:false,productionEnableAllowed:false});
 }
 return {schemaVersion:1,mode:'fayo-local-quant-resource-index',profile:'zero-cost',readOnly:true,researchOnly:true,
  query:query.trim(),asOfDate,cutoffPolicy:'observation-date-strictly-before-cutoff',catalog:visible(origin)?{candidateId:catalog.id,url:catalog.upstreamHint,observation:observation(origin)}:null,
  registeredCount:catalog.resourceIndex.length,matchedCount:entries.length,entries,
  maxNewExternalFeeCny:0,externalDispatchAllowed:false,canTrade:false,canNotify:false,productionWeightsChanged:false};
}
function readResourceIndex(options){
 // Use the original manager: actual registry validation and local blob readback,
 // never load third-party code or run a data source.
 const report=require('../../scripts/skills-manager').run(['status']);
 return projectResourceIndex(report,options);
}
module.exports={projectResourceIndex,readResourceIndex};
