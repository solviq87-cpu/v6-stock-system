'use strict';
// E1 shared, read-only contract. Existing archives and schedulers remain owners.
// A catalogue identity plus a receipt is NOT exchange certification, and this
// projection never grants trade, notification, training or provider permission.
const {resolveEvidenceUpstream,registeredSourceRows}=require('./data-source-lineage');
const VERSION='fayo-evidence-contract-v1';
const LIMIT=5000;
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,verifiedIndependent:false,accountMutated:false,productionWeightsChanged:false});
const token=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(v);
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=253402300799999;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const scalar=v=>typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length>0&&v.length<=512;
const negative=['simulated','synthetic','mock','fixture','testSample','retracted','revoked','withdrawn','invalidated','superseded','readOnlyBackup','imported','stale','conflict','sourceConflict'];
const negativeStatus=/^(?:stale|expired|future|unknown|conflict|conflicting|retracted|revoked|withdrawn|invalidated|superseded|mock|simulated|synthetic|fixture|test)$/i;
const unsafeMode=/mock|simulat|synthetic|fixture|demo|test[-_]?sample|read[-_]?only[-_]?backup/i;
function demandOf(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||input.schemaVersion!==1||
  !['CN','HK','US','KR','JP','GLOBAL'].includes(input.market)||
  !['dataClass','subject','factKey','scope','unit'].every(k=>token(input[k]))||
  !Number.isSafeInteger(input.maxAgeMs)||input.maxAgeMs<=0||
  !Number.isSafeInteger(input.minimumGroups)||input.minimumGroups<2||input.minimumGroups>32)
  throw Error('E1 evidence demand invalid');
 const {schemaVersion,market,dataClass,subject,factKey,scope,unit,maxAgeMs,minimumGroups}=input;
 return Object.freeze({schemaVersion,market,dataClass,subject,factKey,scope,unit,maxAgeMs,minimumGroups});
}
// Source selection only. Registration does not authorize collection; the
// existing scheduler and access policy must explicitly approve every dispatch.
function matchEvidenceSupply(input){
 const demand=demandOf(input);
 const candidates=registeredSourceRows().filter(x=>x.market===demand.market&&x.dataClass===demand.dataClass)
  .map(x=>({sourceId:x.id,group:x.upstreamGroup.startsWith('multi:')?null:x.upstreamGroup,
   access:x.access,adapter:x.adapter,identityResolved:!x.upstreamGroup.startsWith('multi:'),
   dispatchAllowed:false,permissionVerified:false}));
 return {schemaVersion:1,version:VERSION,demand,candidates,...flags};
}
function admit(d,r,asOf,verifyReceipt){
 if(!r||typeof r!=='object'||Array.isArray(r))return 'INVALID_RECORD';
 if(r.schemaVersion!==1||r.recordType!=='observed'||negative.some(k=>r[k]===true)||
  ['status','evidenceStatus','freshness','quoteStatus','quoteFreshness'].some(k=>typeof r[k]==='string'&&negativeStatus.test(r[k]))||
  ['mode','quoteMode','sourceMode'].some(k=>typeof r[k]==='string'&&unsafeMode.test(r[k])))return 'NON_OBSERVED_OR_INVALIDATED';
 if(!['market','dataClass','subject','factKey','scope','unit'].every(k=>r[k]===d[k]))return 'FACT_SCOPE_MISMATCH';
 if(!token(r.sourceId)||!hash(r.rawSha256)||!token(r.receiptId)||!token(r.revision)||!scalar(r.value))return 'MISSING_OR_INVALID_RECEIPT_FIELDS';
 if(![r.observedAt,r.knownAt,r.receivedAt,r.validUntil].every(stamp)||
  r.observedAt>r.knownAt||r.knownAt>r.receivedAt||r.receivedAt>asOf||r.validUntil<=r.receivedAt)
  return 'INVALID_OR_FUTURE_TIME';
 for(const key of ['retractedAt','revokedAt','withdrawnAt','invalidatedAt','supersededAt']){
  if(r[key]!=null&&(!stamp(r[key])||r[key]<=asOf))return 'NON_OBSERVED_OR_INVALIDATED';
 }
 if(asOf>=r.validUntil||asOf-r.observedAt>d.maxAgeMs)return 'EXPIRED';
 let source;
 try{source=resolveEvidenceUpstream(r.sourceId,r.sourceGroup);}catch{return 'SOURCE_CATALOGUE_UNAVAILABLE';}
 if(!source.ok)return source.reason;
 if(source.market!==d.market||source.dataClass!==d.dataClass)return 'SOURCE_CLASS_MISMATCH';
 if(source.adapter==='candidate'||source.adapter==='unregistered')return 'SOURCE_ADAPTER_UNAVAILABLE';
 // The trusted archive reader must bind the exact raw bytes AND the normalized
 // fact, identity, times and revision. A self-declared "verified" bit is ignored.
 const item=Object.freeze({schemaVersion:1,recordType:'observed',sourceId:r.sourceId,
  group:source.group,market:r.market,dataClass:r.dataClass,subject:r.subject,factKey:r.factKey,
  scope:r.scope,unit:r.unit,value:r.value,rawSha256:r.rawSha256,receiptId:r.receiptId,
  revision:r.revision,observedAt:r.observedAt,knownAt:r.knownAt,receivedAt:r.receivedAt,validUntil:r.validUntil});
 try{if(typeof verifyReceipt!=='function'||verifyReceipt(item)!==true)return 'RECEIPT_NOT_VERIFIED';}
 catch{return 'RECEIPT_NOT_VERIFIED';}
 return item;
}
// Merge groups and exact-byte aliases transitively; the count is independent
// of input order. Identical raw bytes never create a second supporting group.
function distinctGroups(items){
 const parents=new Map(),raw=new Map(),receipt=new Map();
 const find=x=>{let root=x;while(parents.get(root)!==root)root=parents.get(root);
  while(parents.get(x)!==x){const next=parents.get(x);parents.set(x,root);x=next;}return root;};
 const join=(a,b)=>{const x=find(a),y=find(b);if(x!==y)parents.set(x,y);};
 for(const i of items){
  if(!parents.has(i.group))parents.set(i.group,i.group);
  if(raw.has(i.rawSha256))join(i.group,raw.get(i.rawSha256));else raw.set(i.rawSha256,i.group);
  if(receipt.has(i.receiptId))join(i.group,receipt.get(i.receiptId));else receipt.set(i.receiptId,i.group);
 }
 return new Set([...parents.keys()].map(find)).size;
}
const identityKeys=['market','dataClass','subject','factKey','scope','unit'];
const refKey=r=>JSON.stringify([r.sourceId,r.receiptId,r.revision,r.rawSha256]);
const sameDemand=(d,r)=>identityKeys.every(k=>d[k]===r[k]);
function verifyTrusted(fn,item){try{return typeof fn==='function'&&fn(Object.freeze(item))===true;}catch{return false;}}
function validChange(d,c,asOf,verifyChange){
 if(!c||c.schemaVersion!==1||c.recordType!=='change'||!['retracted','revoked','superseded'].includes(c.kind)||
   !sameDemand(d,c)||!token(c.sourceId)||!token(c.changeId)||!hash(c.rawSha256)||
   !stamp(c.knownAt)||!stamp(c.receivedAt)||c.knownAt>c.receivedAt||c.receivedAt>asOf||
   !token(c.targetReceiptId)||!token(c.targetRevision)||!hash(c.targetRawSha256)||
   negative.some(k=>c[k]===true)||unsafeMode.test(String(c.mode||'')))return null;
 const source=resolveEvidenceUpstream(c.sourceId,c.sourceGroup);
 if(!source.ok||source.market!==d.market||source.dataClass!==d.dataClass)return null;
 const item={schemaVersion:1,recordType:'change',kind:c.kind,sourceId:c.sourceId,
  changeId:c.changeId,rawSha256:c.rawSha256,knownAt:c.knownAt,receivedAt:c.receivedAt,
  targetReceiptId:c.targetReceiptId,targetRevision:c.targetRevision,targetRawSha256:c.targetRawSha256,
  ...Object.fromEntries(identityKeys.map(k=>[k,d[k]]))};
 return verifyTrusted(verifyChange,item)?item:null;
}
function applyChanges(d,items,changes,asOf,verifyChange){
 const removed=new Map(),invalidated=[],changeRejections=new Map(),seenChanges=new Map(),targets=new Map(items.map(r=>[refKey(r),r]));
 for(const c of changes){
  // Later lifecycle events must not contaminate a historical replay.
  if(stamp(c?.receivedAt)&&c.receivedAt>asOf)continue;
  let item;try{item=validChange(d,c,asOf,verifyChange);}catch{}
  if(!item){changeRejections.set('CHANGE_RECEIPT_NOT_VERIFIED',(changeRejections.get('CHANGE_RECEIPT_NOT_VERIFIED')||0)+1);continue;}
  const key=JSON.stringify([item.sourceId,item.targetReceiptId,item.targetRevision,item.targetRawSha256]);
  const target=targets.get(key);
  if(!target||item.knownAt<target.knownAt||item.receivedAt<target.receivedAt){
   changeRejections.set('CHANGE_TARGET_NOT_MATCHED',(changeRejections.get('CHANGE_TARGET_NOT_MATCHED')||0)+1);continue;
  }
  const id=JSON.stringify([item.sourceId,item.changeId]),body=JSON.stringify(item);
  if(seenChanges.has(id)&&seenChanges.get(id)!==body)changeRejections.set('CHANGE_ID_CONFLICT',(changeRejections.get('CHANGE_ID_CONFLICT')||0)+1);
  seenChanges.set(id,body);
  // Even when source corrections contradict, never restore old support.
  if(!removed.has(key))removed.set(key,[]);
  const entries=removed.get(key);
  if(!entries.some(x=>JSON.stringify(x)===body))entries.push(item);
 }
 for(const [key,events] of removed)invalidated.push({ref:targets.get(key),changes:events.sort((a,b)=>a.receivedAt-b.receivedAt||a.changeId.localeCompare(b.changeId))});
 return {active:items.filter(r=>!removed.has(refKey(r))),invalidated,changeRejections};
}
function checkCounterSearch(d,receipts,asOf,value,verifyCounterSearch){
 const accepted=[],ids=new Map();let rejected=0,conflict=false;
 for(const c of receipts){
  if(stamp(c?.receivedAt)&&c.receivedAt>asOf)continue;
  if(!c||c.schemaVersion!==1||c.recordType!=='counter-search'||!sameDemand(d,c)||
    value===null||!scalar(c.testedValue)||c.testedValue!==value||!token(c.sourceId)||!token(c.receiptId)||
    !hash(c.rawSha256)||!stamp(c.startedAt)||!stamp(c.receivedAt)||c.startedAt>c.receivedAt||
    c.receivedAt>asOf||asOf-c.receivedAt>d.maxAgeMs||!['opposition-found','none-in-scope','incomplete'].includes(c.outcome)||
    !token(c.searchScope)||negative.some(k=>c[k]===true)||unsafeMode.test(String(c.mode||''))){rejected++;continue;}
  let source;try{source=resolveEvidenceUpstream(c.sourceId,c.sourceGroup);}catch{}
  if(!source?.ok||source.market!==d.market||source.dataClass!==d.dataClass){rejected++;continue;}
  const item={schemaVersion:1,recordType:'counter-search',sourceId:c.sourceId,group:source.group,receiptId:c.receiptId,
   rawSha256:c.rawSha256,startedAt:c.startedAt,receivedAt:c.receivedAt,outcome:c.outcome,searchScope:c.searchScope,testedValue:c.testedValue,
   ...Object.fromEntries(identityKeys.map(k=>[k,d[k]]))};
  if(!verifyTrusted(verifyCounterSearch,item)){rejected++;continue;}
  const id=JSON.stringify([item.sourceId,item.receiptId]),body=JSON.stringify(item);
  if(ids.has(id)){if(ids.get(id)!==body)conflict=true;continue;}
  ids.set(id,body);accepted.push(item);
 }
 const opposed=conflict||accepted.some(r=>r.outcome==='opposition-found');
 return {status:opposed?'opposition-requires-review':accepted.some(r=>r.outcome==='none-in-scope')?'searched-limited-scope':
  accepted.length?'incomplete':'unknown',opposed,receipts:accepted,rejected,coverageCertified:false};
}
function assessEvidence(input,records,{asOf,verifyReceipt,changes=[],verifyChange,counterSearch=[],verifyCounterSearch}={}){
 const demand=demandOf(input);
 if(!stamp(asOf)||!Array.isArray(records)||!Array.isArray(changes)||!Array.isArray(counterSearch)||records.length+changes.length+counterSearch.length>LIMIT)throw Error('E1 evidence cutoff or bounded input invalid');
 const admitted=[],rejected=new Map();
 for(const record of records){
  const result=admit(demand,record,asOf,verifyReceipt);
  if(typeof result==='string')rejected.set(result,(rejected.get(result)||0)+1);else admitted.push(result);
 }
 const lifecycle=applyChanges(demand,admitted,changes,asOf,verifyChange),active=lifecycle.active;
 const values=new Set(active.map(x=>x.value)),groups=distinctGroups(active);
 const soleValue=values.size===1?values.values().next().value:null;
 const counter=checkCounterSearch(demand,counterSearch,asOf,soleValue,verifyCounterSearch);
 // A valid contradiction is not removed by a majority vote or a source count.
 const status=values.size>1||counter.opposed||lifecycle.changeRejections.has('CHANGE_ID_CONFLICT')?'conflict':groups>=demand.minimumGroups?'catalogue-corroborated':
  groups>0?'insufficient-independent-groups':lifecycle.invalidated.length?'invalidated':rejected.has('EXPIRED')?'expired':'missing';
 const reasons=[...rejected.keys()].sort();
 if(!active.length)reasons.push('NO_ADMISSIBLE_EVIDENCE');
 if(lifecycle.invalidated.length)reasons.push('ORIGINAL_EVIDENCE_INVALIDATED');
 for(const reason of lifecycle.changeRejections.keys())reasons.push(reason);
 if(counter.rejected)reasons.push('COUNTER_SEARCH_RECEIPT_NOT_VERIFIED');
 if(groups<demand.minimumGroups)reasons.push('INDEPENDENT_GROUP_SHORTFALL');
 if(status==='conflict')reasons.push('CONTRADICTORY_VALUES');
 // Absence of an opposing record does not establish that a counter-search ran.
 // The future existing scheduler integration must supply a separate real receipt.
 if(counter.status==='unknown')reasons.push('COUNTER_SEARCH_NOT_ATTESTED');
 if(counter.status==='incomplete')reasons.push('COUNTER_SEARCH_INCOMPLETE');
 if(counter.opposed)reasons.push('COUNTER_SEARCH_OPPOSITION');
 const refs=active.map(({sourceId,group,receiptId,revision,rawSha256,observedAt,knownAt,receivedAt,validUntil,value})=>
  ({sourceId,group,receiptId,revision,rawSha256,observedAt,knownAt,receivedAt,validUntil,value}));
 return {schemaVersion:1,version:VERSION,asOf,demand,status,
  value:status==='conflict'?null:soleValue,
  grade:status==='conflict'?'quarantined':groups>=demand.minimumGroups?'G2-catalogue-corroborated':groups?'G1-receipt-bound':'G0-unavailable',
  admittedCount:admitted.length,rejectedCount:records.length-admitted.length,
  catalogueGroupCount:groups,minimumGroups:demand.minimumGroups,
  missingGroups:Math.max(0,demand.minimumGroups-groups),counterSearchStatus:counter.status,
  activeCount:active.length,invalidatedRefs:lifecycle.invalidated,changeRejections:Object.fromEntries(lifecycle.changeRejections),
  counterSearchReceipts:counter.receipts,counterSearchRejected:counter.rejected,counterCoverageCertified:false,
  independentlyVerified:false,refs,rejections:Object.fromEntries(rejected),gapReasons:[...new Set(reasons)],...flags};
}
// Build a bounded proposal to hand to the existing scheduler. No request is
// made by this function; register-only or unapproved routes never auto-enable.
function planEvidenceFollowup(input,records,options={}){
 const assessment=assessEvidence(input,records,options),supply=matchEvidenceSupply(input);
 const {asOf,maxTasks=3,healthFor=()=>null,sourceEligible=()=>true}=options;
 if(!Number.isSafeInteger(maxTasks)||maxTasks<1||maxTasks>10||typeof healthFor!=='function'||typeof sourceEligible!=='function')throw Error('E1 followup budget invalid');
 const existing=new Set(assessment.refs.map(r=>r.group)),used=new Set(),proposals=[];
 const purpose=assessment.status==='conflict'?'resolve-conflict':assessment.missingGroups?'supplement':
   assessment.counterSearchStatus!=='searched-limited-scope'?'counter-search':null;
 if(purpose)for(const candidate of supply.candidates){
  if(!candidate.group||candidate.adapter==='candidate'||used.has(candidate.group)||existing.has(candidate.group))continue;
  if(!verifyTrusted(sourceEligible,Object.freeze({...candidate})))continue;
  // A health receipt is advice, never entitlement. Unknown health is explicit.
  let health;try{health=healthFor(candidate.sourceId);}catch{}
  const retryAt=stamp(health?.nextRetryAt)?health.nextRetryAt:null;
  if(retryAt!==null&&retryAt>asOf||health?.status==='collecting'||health?.status==='queued')continue;
  used.add(candidate.group);
  proposals.push({sourceId:candidate.sourceId,group:candidate.group,purpose,access:candidate.access,
   health:health?.status==='callback-fulfilled'?'callback-fulfilled':health?.status==='callback-rejected'?'callback-rejected':'unknown',
   dispatchAllowed:false,permissionVerified:false});
  if(proposals.length>=maxTasks)break;
 }
 return {schemaVersion:1,version:VERSION,asOf,assessment,proposals,purpose,
  existingEvidenceReused:assessment.activeCount,dispatchPerformed:false,...flags};
}
// The existing owner can compare two point-in-time reviews and queue its normal
// re-analysis. This does not rewrite a frozen conclusion or change model weights.
function reviewEvidenceTransition(input,records,{previousAsOf,asOf,...options}={}){
 if(!stamp(previousAsOf)||!stamp(asOf)||previousAsOf>asOf)throw Error('invalid transition cutoff');
 const before=assessEvidence(input,records,{...options,asOf:previousAsOf}),after=assessEvidence(input,records,{...options,asOf});
 return compareEvidenceAssessments(before,after);
}
function compareEvidenceAssessments(before,after){
 // Compare complete normalized references and lifecycle receipts, not just IDs.
 const sorted=items=>items.map(item=>JSON.stringify(item)).sort();
 const signature=r=>JSON.stringify([r.status,r.value,r.counterSearchStatus,sorted(r.refs),
  sorted(r.counterSearchReceipts),sorted(r.invalidatedRefs),r.catalogueGroupCount]);
 const changed=signature(before)!==signature(after);
 return {schemaVersion:1,version:VERSION,before,after,changed,
  reanalysisRequired:changed,originalConclusionPreserved:true,
  correctionRequired:changed&&(before.status==='catalogue-corroborated'&&after.status!=='catalogue-corroborated'||before.value!==null&&before.value!==after.value),
  reanalysisExecuted:false,...flags};
}
module.exports={VERSION,matchEvidenceSupply,assessEvidence,planEvidenceFollowup,reviewEvidenceTransition,compareEvidenceAssessments};
