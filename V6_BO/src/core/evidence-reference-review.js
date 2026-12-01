'use strict';
// Existing sealed analysis + verified private news journal, no new storage.
// Current re-check never changes the original analysis, authorizes execution,
// authenticates a publisher, or extrapolates non-news references.
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const stamp=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
const list=v=>Array.isArray(v)?v:[];
const key=e=>JSON.stringify([e.source,e.eventId]);
const flags={researchOnly:true,canTrade:false,canTrain:false,canNotify:false,independentlyVerified:false,originalConclusionPreserved:true,reanalysisExecuted:false};
function reviewSealedNewsReferences(selected,events,{symbol,asOf,expectedHead}={}){
 const base={schemaVersion:1,scope:'original-news-archive-exact-references',asOf,runId:selected?.hash??null,
  linkedCount:0,unresolvedCount:null,affectedConditionIds:[],rows:[],correctionRequired:false,reanalysisRequired:false,...flags};
 const d=selected?.data;
 if(!d||!hash(selected.hash)||d.symbol!==symbol||!stamp(asOf,Number.MAX_SAFE_INTEGER)||
   !stamp(selected.recordedAt,asOf)||!stamp(d.asOf,selected.recordedAt)||!Array.isArray(d.evidence)||!Array.isArray(d.conditions)||
   d.evidence.length>5000||d.conditions.length>5000)return {...base,status:'no-bounded-sealed-analysis'};
 if(!Array.isArray(events)||events.length>10000)return {...base,status:'archive-unavailable'};
 const byRef=new Map(),atDecision=new Map(),latest=new Map();let head=null;
 for(const row of events){
  if(!stamp(row?.recordedAt,Number.MAX_SAFE_INTEGER)||!hash(row.eventHash)||!row.evidence||
    !Array.isArray(row.evidence.securities)||typeof row.evidence.source!=='string'||typeof row.evidence.eventId!=='string'||
    !['original','revised','retracted'].includes(row.evidence.kind))return {...base,status:'archive-unavailable'};
  if(row.recordedAt>asOf)continue;
  if(byRef.has(row.eventHash))return {...base,status:'archive-unavailable'};
  byRef.set(row.eventHash,row);head=row.eventHash;
  const k=key(row.evidence);latest.set(k,row);
  if(row.recordedAt<=d.asOf)atDecision.set(k,row);
 }
 if(head!==expectedHead)return {...base,status:'archive-changed-during-review'};
 const refs=new Map(),duplicate=new Set(),conditionIds=new Map();
 for(const e of d.evidence){
  if(typeof e?.id!=='string'||!e.id)continue;
  if(refs.has(e.id))duplicate.add(e.id);
  refs.set(e.id,e);
 }
 for(const c of d.conditions)if(typeof c?.id==='string'&&Array.isArray(c.evidenceIds))for(const id of new Set(c.evidenceIds)){
  if(typeof id!=='string')continue;
  if(!conditionIds.has(id))conditionIds.set(id,new Set());
  conditionIds.get(id).add(c.id);
 }
 const rows=[],affected=new Set();let unresolved=0;
 for(const [id,conditions] of conditionIds){
  const e=refs.get(id),ref=typeof e?.evidenceRef==='string'?e.evidenceRef.replace(/^news:/,''):null;
  // No fuzzy join by title, symbol, source alone, or nearest timestamp.
  const original=hash(ref)?byRef.get(ref):null;
  if(duplicate.has(id)||!original||e.symbol!==symbol||e.source!==original.evidence.source||
    !stamp(e.availableAt,d.asOf)||!stamp(e.receivedAt,d.asOf)||original.recordedAt>d.asOf||
    original.recordedAt>Math.max(e.availableAt,e.receivedAt)){unresolved++;continue;}
  const k=key(original.evidence),then=atDecision.get(k),current=latest.get(k);
  let status='current-source-declared-unverified';
  if(then?.eventHash!==original.eventHash||!original.evidence.securities.includes(symbol)||original.evidence.kind==='retracted')
   status='invalid-at-original-cutoff';
  else if(current.evidence.kind==='retracted')status='retracted';
  else if(!current.evidence.securities.includes(symbol))status='security-removed';
  else if(current.eventHash!==original.eventHash)status='superseded';
  const invalid=status!=='current-source-declared-unverified';
  if(invalid)for(const c of conditions)affected.add(c);
  rows.push({evidenceId:id,source:e.source,originalRef:original.eventHash,currentRef:current.eventHash,
   originalKnownAt:original.recordedAt,currentKnownAt:current.recordedAt,status,affectedConditionIds:invalid?[...conditions].sort():[]});
 }
 const needsReview=rows.some(r=>r.status!=='current-source-declared-unverified');
 return {...base,status:needsReview?'review-required':rows.length?'linked-current-unverified':'no-exact-news-reference',
  linkedCount:rows.length,unresolvedCount:unresolved,rows,affectedConditionIds:[...affected].sort(),
  correctionRequired:needsReview,reanalysisRequired:needsReview};
}
module.exports={reviewSealedNewsReferences};
