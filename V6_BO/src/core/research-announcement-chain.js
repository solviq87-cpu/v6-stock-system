'use strict';
// H05 公告修订与撤销关系（离线研究）：原公告、补充、更正、撤销建立显式
// 关联；resolveEffectiveChain(subject, asOf) 只返回 asOf 时点实际可知的
// 版本（点位语义），历史当时已知版本永不改写。
// H08 冲突证据隔离：字段级冲突登记后，依赖该字段的确定结论须被叫停；
// 修复后经显式重验生成新版本，其他正常字段不受全局失效牵连。
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const TYPES=new Set(['original','supplement','correction','revocation']);
function createAnnouncementChain(){
 const docs=new Map(); // id -> doc
 return {
  add(doc){
   if(!doc||!id(doc.id)||!id(doc.subject)||!TYPES.has(doc.type)||!time(doc.publishedAt))return {status:'unknown',reason:'invalid-doc'};
   if(docs.has(doc.id))return {status:'unknown',reason:'duplicate-doc-id'};
   if(doc.supersedes!==undefined&&doc.supersedes!==null){
    if(!id(doc.supersedes)||!docs.has(doc.supersedes))return {status:'unknown',reason:'superseded-doc-unknown'};
    if(docs.get(doc.supersedes).subject!==doc.subject)return {status:'unknown',reason:'cross-subject-supersede'};
    if(docs.get(doc.supersedes).publishedAt>doc.publishedAt)return {status:'unknown',reason:'supersede-time-order'};
   }
   if(doc.type!=='original'&&(doc.supersedes===undefined||doc.supersedes===null))return {status:'unknown',reason:'revision-must-name-original'};
   docs.set(doc.id,Object.freeze({...doc}));
   return {status:'ok'};
  },
  // asOf 时点有效版本：沿 supersedes 链取该时点已发布的最后一个版本；
  // 链尾为 revocation → 该事项在该时点已撤销（revoked:true，不留正文）。
  resolveEffective(subject,asOf){
   if(!id(subject)||!time(asOf))return {status:'unknown',reason:'invalid-query'};
   const all=[...docs.values()].filter(d=>d.subject===subject);
   const originals=all.filter(d=>d.type==='original');
   const chains=originals.map(o=>{
    let cur=o,revoked=false;
    for(;;){
     const next=all.filter(d=>d.supersedes===cur.id&&d.publishedAt<=asOf).sort((a,b)=>a.publishedAt-b.publishedAt).pop();
     if(!next)break;
     cur=next;if(cur.type==='revocation'){revoked=true;break;}
    }
    const visible=cur.publishedAt<=asOf;
    return {chainRoot:o.id,effectiveId:visible?cur.id:null,effectiveType:visible?cur.type:null,
     revoked,visible,
     history:all.filter(d=>d.publishedAt<=asOf).map(d=>({id:d.id,type:d.type,publishedAt:d.publishedAt})).sort((a,b)=>a.publishedAt-b.publishedAt)};
   }).filter(c=>c.visible||c.revoked);
   return {status:'ok',subject,asOf,chains,
    note:'仅含 asOf 前已发布版本；更正/撤销不改变历史当时已知结论的证据地位'};
  }
 };
}
function createConflictRegistry(){
 const quarantined=new Map(); // fieldKey -> {conflictId, values, evidenceIds, at}
 let seq=0,resolved=[];
 return {
  register(fieldKey,values,evidenceIds,{at}){
   if(!id(fieldKey)||!Array.isArray(values)||values.length<2||!Array.isArray(evidenceIds)||!evidenceIds.every(id)||!time(at))return {status:'unknown',reason:'invalid-conflict'};
   const conflictId='cf-'+(++seq);
   quarantined.set(fieldKey,{conflictId,values:values.map(v=>JSON.stringify(v)),evidenceIds:[...evidenceIds],at});
   return {status:'ok',conflictId};
  },
  isQuarantined(fieldKey){return id(fieldKey)&&quarantined.has(fieldKey);},
  // 依赖检查：结论引用的任一字段在隔离中 → 结论须降级/叫停
  conclusionGate(fieldKeys){
   if(!Array.isArray(fieldKeys))return {status:'unknown',reason:'invalid-fields'};
   const blocked=fieldKeys.filter(k=>quarantined.has(k));
   return {status:'ok',allowed:blocked.length===0,blockedFields:blocked};
  },
  // 修复后重验：生成新版本记录，保留原冲突，不全局失效其他字段
  resolve(fieldKey,{resolution,validator,at}){
   if(!quarantined.has(fieldKey)||!time(at)||at<quarantined.get(fieldKey).at)return {status:'unknown',reason:'invalid-resolution'};
   if(typeof validator==='function'&&validator(resolution)!==true)return {status:'unknown',reason:'resolution-rejected-by-validator'};
   const entry=quarantined.get(fieldKey);
   quarantined.delete(fieldKey);
   resolved.push({...entry,fieldKey,resolution,resolvedAt:at,version:entry.conflictId+'→v2'});
   return {status:'ok',version:entry.conflictId+'→v2'};
  },
  history(){return Object.freeze([...resolved]);}
 };
}
module.exports={createAnnouncementChain,createConflictRegistry};
