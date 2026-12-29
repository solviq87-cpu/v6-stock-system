'use strict';
// Only derived observations live here. stats.json, original receipts and the
// model files are never write targets. A changed input invalidates this view.
const path=require('node:path');
const {createHash}=require('node:crypto');
const {readBoundedJson,readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {digest,options}=require('./checkpoint');
const location=root=>path.join(root,'data','personal-learning.json');
function readSamples(file){
 let evidence;
 try{evidence=readBoundedJsonEvidence(file,{...options,maxBytes:64*1024*1024});}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 const {raw,data,stat}=evidence;
 if(stat.nlink!==1n||stat.uid!==BigInt(process.getuid()))throw Error('学习档案身份无效');
 if(!Array.isArray(data?.signals))throw Error('学习档案不完整');
 return {data,sourceHash:createHash('sha256').update(raw).digest('hex')};
}
function priorHistory(root,now){
 let document;
 try{document=readBoundedJson(location(root),options);}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 const {payload,sha256}=document;
 if(!payload||sha256!==digest(payload)||payload.version!==1||payload.weightsChanged!==false||
    payload.canPromote!==false||payload.independentlyVerified!==false||
    !Number.isSafeInteger(payload.asOf)||payload.asOf>now||aShareCalendarDate(payload.asOf)!==payload.day||
    !Array.isArray(payload.rows)||!Array.isArray(payload.history)||payload.history.at(-1)?.day!==payload.day)
   throw Error('学习记录完整性检查未通过');
 return document;
}
// Each condition, version and event has its own denominator. A hit is the
// declared event, never evidence of trading profit, attribution or improvement.
function aggregate(rows){
 const groups=new Map(),strategies=new Map();
 function add(map,key,dimensions,row){
  if(!map.has(key))map.set(key,{...dimensions,samples:0,wins:0,sum:0,days:new Set()});
  const item=map.get(key);
  item.samples++;
  item.wins+=Number(row.hit);
  if(Number.isFinite(row.result.closeGain))item.sum+=row.result.closeGain;
  else item.sum=null;
  item.days.add(aShareCalendarDate(row.ts));
 }
 for(const row of rows){
  const {type,event,strategyVersion}=row;
  const scope={type,event,strategyVersion};
  add(strategies,JSON.stringify(scope),scope,row);
  for(const factor of row.factors){
   const dims={...scope,...factor};
   add(groups,JSON.stringify(dims),dims,row);
  }
 }
 const summary=map=>Array.from(map.values(),({sum,days,...item})=>({...item,days:days.size,
  averagePct:sum==null?null:+(sum/item.samples).toFixed(4)}));
 return {factors:summary(groups),strategies:summary(strategies)};
}
function stageHistory(root,batch){
 const old=priorHistory(root,batch.asOf),prior=old?.payload;
 const {day,rows,pending,excluded,reasons}=batch;
 // A quote-only update can wake the scheduler repeatedly. Do not rewrite
 // an unchanged report or refresh its clock without new review evidence.
 if(day===prior?.day&&batch.sourceHash===prior.sourceHash&&pending===prior.pending&&
   excluded===prior.excluded&&digest([rows,reasons,batch.risks])===digest([prior.rows,prior.reasons,prior.risks]))return null;
 const firstSeen=prior?.firstSeen??{};
 for(const row of rows)firstSeen[row.signalId]??=day;
 const entrants=rows.filter(row=>firstSeen[row.signalId]===day),added=entrants.length;
 const history=prior?.history??[];
 // Same-day refreshes supersede counts, never increment them. Earlier days
 // remain a record of what the system could actually verify at the time.
 if(history.at(-1)?.day===day)history.pop();
 const {factors,strategies}=aggregate(rows);

 history.push({day,added,excluded,pending,matured:rows.length,reasons,weightsChanged:false,...(batch.risks?{risks:batch.risks}:{}),
   ...(entrants.length===rows.length?{factors,strategies}:aggregate(entrants))});
 const payload={version:1,...batch,firstSeen,added,matured:rows.length,history,factors,strategies,
   weightsChanged:false,canPromote:false,independentlyVerified:false};
 const sha256=digest(payload);
 const bytes=JSON.stringify({payload,sha256});
 if(Buffer.byteLength(bytes)>options.maxBytes)throw Error('学习记录超出容量');
 return {bytes,previous:old?.sha256??null,asOf:batch.asOf};
}
function learningReport(root,now,sourceHash){
 const payload=priorHistory(root,now)?.payload;
 if(!payload||payload.sourceHash!==sourceHash)return null;
 const {day,asOf,added,matured,pending,excluded,reasons,weightsChanged,canPromote,independentlyVerified,
   history,strategies,factors,rows}=payload;
 return {day,asOf,added,matured,pending,excluded,reasons,weightsChanged,canPromote,independentlyVerified,
   history,strategies,factors,samples:rows.map(({factors,...row})=>row)};
}
module.exports={readSamples,location,priorHistory,stageHistory,learningReport};
