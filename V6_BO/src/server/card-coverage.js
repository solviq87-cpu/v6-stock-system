'use strict';
// Summarise the native read-only reports. No private rows, error strings,
// prices or model parameters are part of the coverage contract.
const validTime=(t,now)=>Number.isSafeInteger(t)&&t>0&&t<=now;
function check(ok){if(!ok)throw Error('原报告与只读核验范围不一致');}
function header(kind,asOf,now){
 check(validTime(asOf,now));
 return {schemaVersion:1,kind,asOf,readOnly:true,canTrade:false,canNotify:false,writesAccount:false};
}
function runtimeCoverage(r,now=Date.now()){
 check(r?.protocol==='fayo-system-readiness-v1'&&r.schemaVersion===1&&r.readOnly===true&&
  r.canTrade===false&&r.canNotify===false&&r.writesAccount===false&&Array.isArray(r.components)&&r.components.length>0);
 const ids=new Set();
 const components=r.components.map(x=>{
  check(typeof x.id==='string'&&/^[a-zA-Z0-9/_-]{1,96}$/.test(x.id)&&!ids.has(x.id)&&
   ['normal','unverified','unconfigured','failed','missing-data','historical-snapshot'].includes(x.status)&&
   Array.isArray(x.reasonCodes)&&x.reasonCodes.length&&x.reasonCodes.every(c=>typeof c==='string'&&/^[A-Z0-9_-]{1,100}$/.test(c))&&
   [x.lastAttemptAt,x.lastSuccessAt].every(t=>t===null||validTime(t,r.asOf)));
  ids.add(x.id);
  return {id:x.id,condition:x.status,reasons:x.reasonCodes,lastAttemptAt:x.lastAttemptAt,lastSuccessAt:x.lastSuccessAt};
 });
 check(ids.has('quotes')&&ids.has('scheduler')&&ids.has('worker-budget'));
 return {...header('runtime-coverage',r.asOf,now),components};
}
function researchCoverage(r,now=Date.now()){
 const a=r?.research;
 const safe=x=>x?.researchOnly===true&&['canTrade','canNotify','accountWrites','productionWeightsChanged','autoPromotion','verifiedLive'].every(k=>x[k]===false);
 check(r?.mode==='fayo-deep-research'&&r.schemaVersion===1&&r.researchOnly===true&&r.canTrade===false&&
  r.canNotify===false&&r.writesAccount===false&&Number.isSafeInteger(r.revision)&&r.revision>=0&&
  a?.schemaVersion===1&&a.asOf===r.generatedAt&&safe(a)&&Object.keys(a.modules).length===6);
 const modules=[67,68,69,70,71,72].map(task=>{
  const m=a.modules[task];
  check(safe(m)&&m.task===task&&Array.isArray(m.rows)&&Array.isArray(m.missing)&&
   m.missing.every(x=>typeof x==='string'&&x.trim())&&m.status===(m.rows.length?'observed-research':'unknown'));
  return {task,observations:m.rows.length,gaps:m.missing.length,condition:m.status};
 });
 return {...header('research-coverage',r.generatedAt,now),revision:r.revision,modules};
}
module.exports={runtimeCoverage,researchCoverage};
