'use strict';
const {snapshot}=require('./research-json-value');
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const TYPES=new Set(['original','supplement','correction','revocation']);
const flags={researchOnly:true,canTrade:false,canNotify:false};
function createAnnouncementChain(){
 const docs=new Map(),roots=new Map();
 return {
  add(doc){
   if(!doc||!id(doc.id)||!id(doc.subject)||!TYPES.has(doc.type)||!time(doc.publishedAt)||!time(doc.knownAt)||doc.knownAt<doc.publishedAt)return {status:'unknown',reason:'invalid-doc'};
   if(docs.has(doc.id))return {status:'unknown',reason:'duplicate-doc-id'};
   if(docs.size>=10000)return {status:'unknown',reason:'document-budget'};
   const parent=doc.supersedes==null?null:docs.get(doc.supersedes);
   if(doc.supersedes!=null){
    if(!id(doc.supersedes)||!parent)return {status:'unknown',reason:'superseded-doc-unknown'};
    if(parent.subject!==doc.subject)return {status:'unknown',reason:'cross-subject-supersede'};
    if(parent.publishedAt>doc.publishedAt)return {status:'unknown',reason:'supersede-time-order'};
    if(parent.type==='revocation')return {status:'unknown',reason:'revoked-document-needs-new-original'};
   }
   if(doc.type==='original'&&parent)return {status:'unknown',reason:'original-cannot-supersede'};
   if(doc.type!=='original'&&!parent)return {status:'unknown',reason:'revision-must-name-original'};
   let copy;try{copy=snapshot(doc);}catch{return {status:'unknown',reason:'invalid-doc-content'};}
   docs.set(doc.id,copy);roots.set(doc.id,parent?roots.get(parent.id):doc.id);return {status:'ok'};
  },
  resolveEffective(subject,asOf){
   if(!id(subject)||!time(asOf))return {status:'unknown',reason:'invalid-query',...flags};
   const visible=[...docs.values()].filter(d=>d.subject===subject&&d.publishedAt<=asOf&&d.knownAt<=asOf),children=new Map();
   for(const d of visible){if(!children.has(d.supersedes))children.set(d.supersedes,[]);children.get(d.supersedes).push(d);}
   function resolve(start){
    let cur=start,conflict=false;
    for(let depth=0;depth<=visible.length;depth++){
     const next=(children.get(cur.id)||[]).filter(d=>d.type!=='supplement');
     if(next.length>1){conflict=true;break;}
     if(!next.length||cur.type==='revocation')break;
     cur=next[0];
    }
    return {cur,conflict};
   }
   const chains=visible.filter(d=>d.type==='original').map(original=>{
    const own=visible.filter(d=>roots.get(d.id)===original.id).sort((a,b)=>a.publishedAt-b.publishedAt||a.id.localeCompare(b.id));
    const main=resolve(original),supplementResults=own.filter(d=>d.type==='supplement').map(resolve);
    const {cur}=main,conflict=main.conflict||supplementResults.some(s=>s.conflict);
    return {chainRoot:original.id,effectiveId:conflict?null:cur.id,effectiveType:conflict?null:cur.type,
     revoked:!conflict&&cur.type==='revocation',visible:true,conflict,
     supplements:supplementResults.filter(s=>!s.conflict&&s.cur.type!=='revocation').map(s=>s.cur.id),
     history:own.map(d=>({id:d.id,type:d.type,publishedAt:d.publishedAt,knownAt:d.knownAt}))};
   });
   return {status:chains.some(c=>c.conflict)?'conflict':'ok',subject,asOf,chains,...flags,
    note:'发布时间和实际取得时点均可见；并列修订保留冲突，补充资料不自动替换原文'};
  }
 };
}
function createConflictRegistry(){
 const quarantined=new Map();let seq=0;const resolved=[];
 return {
  register(fieldKey,values,evidenceIds,{at}={}){
   if(!id(fieldKey)||!Array.isArray(values)||values.length<2||values.length>100||!Array.isArray(evidenceIds)||!evidenceIds.length||evidenceIds.length>100||!evidenceIds.every(id)||!time(at))return {status:'unknown',reason:'invalid-conflict'};
   if(quarantined.has(fieldKey))return {status:'unknown',reason:'already-quarantined',conflictId:quarantined.get(fieldKey).conflictId};
   if(seq>=10000)return {status:'unknown',reason:'conflict-budget'};
   let copy;try{copy=snapshot(values);}catch{return {status:'unknown',reason:'invalid-conflict'};}
   const serialized=copy.map(v=>JSON.stringify(v));if(new Set(serialized).size<2)return {status:'unknown',reason:'invalid-conflict'};
   const conflictId='cf-'+(++seq);quarantined.set(fieldKey,snapshot({conflictId,values:serialized,evidenceIds:[...evidenceIds],at}));return {status:'ok',conflictId};
  },
  isQuarantined(fieldKey){return id(fieldKey)&&quarantined.has(fieldKey);},
  conclusionGate(fieldKeys){
   if(!Array.isArray(fieldKeys)||fieldKeys.length>10000||!fieldKeys.every(id))return {status:'unknown',allowed:false,reason:'invalid-fields'};
   const blocked=fieldKeys.filter(k=>quarantined.has(k));return {status:'ok',allowed:blocked.length===0,blockedFields:blocked};
  },
  resolve(fieldKey,{resolution,validator,at}={}){
   if(!quarantined.has(fieldKey)||!time(at)||at<quarantined.get(fieldKey).at)return {status:'unknown',reason:'invalid-resolution'};
   if(typeof validator!=='function')return {status:'unknown',reason:'revalidator-required'};
   let copy,accepted;try{copy=snapshot(resolution);accepted=validator(copy);}catch{return {status:'unknown',reason:'resolution-rejected-by-validator'};}
   if(accepted!==true){if(accepted instanceof Promise)accepted.catch(()=>{});return {status:'unknown',reason:'resolution-rejected-by-validator'};}
   const entry=quarantined.get(fieldKey),record=snapshot({...entry,fieldKey,resolution:copy,resolvedAt:at,version:entry.conflictId+'→v2'});
   resolved.push(record);quarantined.delete(fieldKey);return {status:'ok',version:record.version};
  },
  history(){return Object.freeze([...resolved]);}
 };
}
module.exports={createAnnouncementChain,createConflictRegistry};
