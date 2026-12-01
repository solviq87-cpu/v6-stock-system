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
function assessEvidence(input,records,{asOf,verifyReceipt}={}){
 const demand=demandOf(input);
 if(!stamp(asOf)||!Array.isArray(records)||records.length>LIMIT)throw Error('E1 evidence cutoff or bounded input invalid');
 const admitted=[],rejected=new Map();
 for(const record of records){
  const result=admit(demand,record,asOf,verifyReceipt);
  if(typeof result==='string')rejected.set(result,(rejected.get(result)||0)+1);else admitted.push(result);
 }
 const values=new Set(admitted.map(x=>x.value)),groups=distinctGroups(admitted);
 // A valid contradiction is not removed by a majority vote or a source count.
 const status=values.size>1?'conflict':groups>=demand.minimumGroups?'catalogue-corroborated':
  groups>0?'insufficient-independent-groups':rejected.has('EXPIRED')?'expired':'missing';
 const reasons=[...rejected.keys()].sort();
 if(!admitted.length)reasons.push('NO_ADMISSIBLE_EVIDENCE');
 if(groups<demand.minimumGroups)reasons.push('INDEPENDENT_GROUP_SHORTFALL');
 if(status==='conflict')reasons.push('CONTRADICTORY_VALUES');
 // Absence of an opposing record does not establish that a counter-search ran.
 // The future existing scheduler integration must supply a separate real receipt.
 reasons.push('COUNTER_SEARCH_NOT_ATTESTED');
 const refs=admitted.map(({sourceId,group,receiptId,revision,rawSha256,observedAt,knownAt,receivedAt,validUntil,value})=>
  ({sourceId,group,receiptId,revision,rawSha256,observedAt,knownAt,receivedAt,validUntil,value}));
 return {schemaVersion:1,version:VERSION,asOf,demand,status,
  value:values.size===1?values.values().next().value:null,
  admittedCount:admitted.length,rejectedCount:records.length-admitted.length,
  catalogueGroupCount:groups,minimumGroups:demand.minimumGroups,
  missingGroups:Math.max(0,demand.minimumGroups-groups),counterSearchStatus:'unknown',
  independentlyVerified:false,refs,rejections:Object.fromEntries(rejected),gapReasons:[...new Set(reasons)],...flags};
}
module.exports={VERSION,matchEvidenceSupply,assessEvidence};
