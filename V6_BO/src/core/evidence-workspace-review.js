'use strict';
// Read-only evidence association and measured gap transitions on the original
// verified workspace chain. No new journal, scheduler, raw-source entitlement
// or learned production weight. Counts are not prediction probabilities.
const {digest}=require('./research-workspace-store');
const flags={researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionWeightsChanged:false,independentlyVerified:false};
const systems=['fourteen','bazi','gpt','python','research36'];
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const token=v=>typeof v==='string'&&v.trim().length>0&&v.length<=200&&!/[\x00-\x1f\x7f]|:\/\//.test(v);
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const stamp=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
const list=v=>Array.isArray(v)?v:[];
const same=(a,b)=>{try{return digest(a)===digest(b);}catch{return false;}};
const MAX_CONDITIONS=5000,MAX_EVENTS=100,MAX_HISTORY_CONDITIONS=20000;
function index(rows,key){const by=new Map(),duplicates=new Set();for(const row of rows){const id=row?.[key];if(!token(id))continue;if(by.has(id))duplicates.add(id);by.set(id,row);}return {by,duplicates};}
function binding(node,run){
 const ref=node.evidenceRef;
 if(!token(ref))return null;
 if(hash(run.bundleHash)&&node.bundleHash===run.bundleHash&&ref===run.bundleHash&&list(run.sourceRefs).some(r=>hash(r?.hash)&&stamp(r.receivedAt,run.asOf)))return 'sealed-bundle-reference';
 if(hash(run.observationHash)&&ref===run.observationHash)return 'sealed-observation-reference';
 const raw=ref.split(':')[0];
 if(hash(raw)&&list(run.sourceRefs).some(r=>r?.hash===raw&&r.source===node.source&&stamp(r.receivedAt,Math.max(node.availableAt,node.receivedAt))))return 'sealed-source-reference';
 return null;
}
function reviewRun(event,{asOf,newsReview}={}){
 const run=event?.data;
 if(event?.kind!=='analysis'||!hash(event.hash)||!stamp(event.recordedAt,asOf)||!stamp(run?.asOf,event.recordedAt)||typeof run.symbol!=='string'||!/^\d{6}$/.test(run.symbol)||
   !validDay(run.tradeDate)||!Array.isArray(run.conditions)||!Array.isArray(run.evidence)||run.conditions.length>MAX_CONDITIONS||run.evidence.length>MAX_CONDITIONS)
  return {status:'unavailable',runId:event?.hash??null,rows:[],counts:null,...flags};
 const nodes=index(run.evidence,'id'),conditions=index(run.conditions,'id');
 const correctionIds=new Set(newsReview?.runId===event.hash&&newsReview.asOf===asOf&&newsReview.status==='review-required'?list(newsReview.affectedConditionIds):[]);
 const exactNews=new Map(newsReview?.runId===event.hash&&newsReview.asOf===asOf?list(newsReview.rows).map(r=>[r.evidenceId,r]):[]);
 const rows=[];
 for(const [i,c]of run.conditions.entries()){
  const problems=new Set(),refs=[];
  const id=token(c?.id)?c.id:'invalid-condition-'+i,system=systems.includes(c?.system)?c.system:'other';
  if(!token(c?.id)||conditions.duplicates.has(id))problems.add('CONDITION_ID_INVALID_OR_DUPLICATE');
  if(!token(c?.version))problems.add('RULE_VERSION_MISSING');
  const ids=list(c?.evidenceIds);
  if(!ids.length||ids.length>100||new Set(ids).size!==ids.length)problems.add('EVIDENCE_REFS_MISSING_OR_DUPLICATE');
  if(ids.length<=100)for(const key of new Set(ids)){
   const n=nodes.by.get(key);
   if(!n||nodes.duplicates.has(key)||!hash(key)){problems.add('EVIDENCE_NODE_MISSING_OR_DUPLICATE');continue;}
   const {id:nodeId,...body}=n;
   if(nodeId!==digestSafe(body)){problems.add('EVIDENCE_NODE_DIGEST_MISMATCH');continue;}
   if(n.symbol!==run.symbol||!token(n.source)){problems.add('EVIDENCE_IDENTITY_MISMATCH');continue;}
   if(!stamp(n.availableAt,run.asOf)||!stamp(n.receivedAt,run.asOf)||
     [n.sourceTimestamp,n.periodEnd].some(t=>t!=null&&(!stamp(t,run.asOf)||t>n.availableAt||t>n.receivedAt))){problems.add('EVIDENCE_TIME_INVALID');continue;}
   if(!['observed-unverified','derived-unverified'].includes(n.status)||n.missingReason||n.value==null||typeof n.value==='number'&&!Number.isFinite(n.value)||
     ['simulated','synthetic','mock','fixture','retracted','revoked','withdrawn','invalidated','conflict'].some(k=>n[k]===true)){problems.add('EVIDENCE_VALUE_UNKNOWN_OR_INVALID');continue;}
   const news=exactNews.get(nodeId),newsRef=typeof n.evidenceRef==='string'?n.evidenceRef.replace(/^news:/,''):null;
   const newsMatches=hash(newsRef)&&news?.originalRef===newsRef&&news.source===n.source&&stamp(news.originalKnownAt,run.asOf)&&news.originalKnownAt<=Math.max(n.availableAt,n.receivedAt);
   if(newsMatches&&news.status==='invalid-at-original-cutoff'){problems.add('NEWS_INVALID_AT_DECISION');continue;}
   const kind=binding(n,run)||(newsMatches?'sealed-news-reference':null);
   if(!kind){problems.add('ORIGINAL_REFERENCE_UNRESOLVED');continue;}
   refs.push({id:nodeId,source:n.source,ref:n.evidenceRef,binding:kind,knownAt:Math.max(n.availableAt,n.receivedAt)});
  }
  if(!['pass','fail'].includes(c?.status))problems.add('ARCHIVED_CONDITION_UNKNOWN');
  if(ids.length===1&&refs.length===1&&c?.status!=='unknown'&&!same(c.value,nodes.by.get(ids[0]).value))problems.add('CONDITION_VALUE_MISMATCH');
  const status=problems.size?'missing':c.coverageOnly===true?'coverage-only':c.status==='pass'?'support':'opposition';
  const correctionRequired=correctionIds.has(id);
  rows.push({conditionId:id,system,version:token(c?.version)?c.version:null,archivedStatus:c?.status??null,status,
   currentStatus:correctionRequired?'review-required':'current-validity-unknown',correctionRequired,
   gapReasons:[...problems].sort(),refs});
 }
 const counts=Object.fromEntries(['support','opposition','coverage-only','missing'].map(k=>[k,rows.filter(r=>r.status===k).length]));
 const affectedSystems=[...new Set(rows.filter(r=>r.correctionRequired).map(r=>r.system))].sort();
 return {status:'reviewed-sealed-references',runId:event.hash,decisionAt:run.asOf,recordedAt:event.recordedAt,rows,counts,
  affectedSystems,correctionRequired:affectedSystems.length>0,originalConclusionPreserved:true,rawReceiptsVerifiedByThisProjection:false,...flags};
}
function digestSafe(v){try{return digest(v);}catch{return null;}}
function historyValue(events,selected,asOf){
 const own=events.filter(e=>e?.kind==='analysis'&&e.data?.symbol===selected.data.symbol&&e.data.provider===selected.data.provider&&e.data.priceBasis===selected.data.priceBasis&&stamp(e.recordedAt,asOf))
  .sort((a,b)=>a.recordedAt-b.recordedAt||a.sequence-b.sequence);
 let inspected=0,used=0,skipped=0;
 const chosen=[];
 for(const e of own.slice(-MAX_EVENTS).reverse()){
  const count=list(e.data.conditions).length;
  if(count>MAX_CONDITIONS||used+count>MAX_HISTORY_CONDITIONS){skipped++;continue;}
  const review=reviewRun(e,{asOf});if(!review.counts){skipped++;continue;}
  used+=count;chosen.push({e,review});
 }
 const latest=new Map(),metrics=new Map();
 for(const {e,review}of chosen.reverse()){
  inspected++;
  for(const row of review.rows){
   if(!row.version||row.gapReasons.includes('CONDITION_ID_INVALID_OR_DUPLICATE'))continue;
   const d=e.data,identity=JSON.stringify([row.system,row.conditionId,row.version,d.tradeDate]),summaryKey=JSON.stringify([row.system,row.conditionId,row.version]);
   const prior=latest.get(identity),m=metrics.get(summaryKey)||{system:row.system,conditionId:row.conditionId,version:row.version,observations:0,missingObservations:0,resolutions:0,regressions:0,days:new Set(),missingDays:new Set(),lastStatus:null,lastRecordedAt:null};
   m.observations++;m.days.add(d.tradeDate);
   if(row.status==='missing'){m.missingObservations++;m.missingDays.add(d.tradeDate);}
   if(prior&&prior.status!==row.status){if(prior.status==='missing'&&row.status!=='missing')m.resolutions++;if(prior.status!=='missing'&&row.status==='missing')m.regressions++;}
   latest.set(identity,{status:row.status});m.lastStatus=row.status;m.lastRecordedAt=e.recordedAt;metrics.set(summaryKey,m);
  }
 }
 const priorities=[...metrics.values()].map(({days,missingDays,...m})=>({...m,distinctDays:days.size,distinctMissingDays:missingDays.size}))
  .sort((a,b)=>b.distinctMissingDays-a.distinctMissingDays||b.missingObservations-a.missingObservations||a.system.localeCompare(b.system)||a.conditionId.localeCompare(b.conditionId));
 return {scope:'same-symbol-provider-adjustment-archived-condition-revisions',availableRuns:own.length,inspectedRuns:inspected,omittedRuns:own.length-inspected,skippedRuns:skipped,
  inspectedConditions:used,priorityCount:priorities.length,priorities:priorities.slice(0,100),predictionValueCertified:false,learningExecuted:false,
  note:'同一交易日、体系、条件与规则版本的缺口状态变化；跨日仅计覆盖，不把变化当作补证因果收益。',...flags};
}
function projectWorkspaceEvidence(events,selected,{asOf,newsReview}={}){
 if(!stamp(asOf,Number.MAX_SAFE_INTEGER)||!Array.isArray(events)||events.length>2000)throw Error('证据工作台范围无效');
 const selectedReview=reviewRun(selected,{asOf,newsReview});
 if(!selectedReview.counts)return {schemaVersion:1,asOf,status:'unavailable',selected: selectedReview,history:null,...flags};
 return {schemaVersion:1,asOf,status:'research-evidence-review',selected:selectedReview,history:historyValue(events,selected,asOf),
  coverageCertified:false,actualReanalysisPerformed:false,accountMutated:false,...flags};
}
module.exports={projectWorkspaceEvidence,reviewRun};
