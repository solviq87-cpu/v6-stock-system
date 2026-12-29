'use strict';
// First appearances share the pool checkpoint and its atomic owner write.
// They remain observations after departure or revocation, never inputs to
// learning, ranking or notification. No archive is used to reconstruct them.
const {isDeepStrictEqual}=require('node:util');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {directory,restrictions}=require('./directory');
const labels=new Map(directory.map(p=>[p.id,p.label]));
labels.set('plan','次日计划');
labels.set('plan-relay','次日计划 · 接力');
const key=r=>r.poolId+'|'+r.code;
const flags=Object.keys(restrictions);
function valid(row,day,now){
 const at=row?.selectedAt;
 return row?.day===day&&flags.every(k=>row[k]===false)&&row.category==='observation'&&
  labels.has(row.poolId)&&row.label===labels.get(row.poolId)&&
  typeof row.code==='string'&&/^\d{6}$/.test(row.code)&&typeof row.name==='string'&&row.name.trim()&&
  /^[a-f0-9]{64}$/.test(row.signalId)&&typeof row.strategyVersion==='string'&&row.strategyVersion&&
  Number.isSafeInteger(at)&&at>0&&at<=now&&aShareCalendarDate(at)===day&&
  [row.sourceAt,row.receivedAt].every(t=>t==null||Number.isSafeInteger(t)&&t>0&&t<=at&&aShareCalendarDate(t)===day)&&
  !(row.sourceAt>(row.receivedAt??at))&&[row.reasons,row.scoreBasis,row.risks,row.invalidation].every(Array.isArray);
}
function publishedGroups(view){
 const groups=(view?.pools??[]).filter(p=>['partial','complete'].includes(p.status));
 const plans=view?.plans;
 if(plans&&plans.day===view.day&&plans.applyDate===nextDay(view.day)){
  groups.push({id:'plan',label:labels.get('plan'),items:plans.main},
   {id:'plan-relay',label:labels.get('plan-relay'),items:plans.relay});
 }
 return groups;
}
function active(view,now){
 const seen=new Map();
 for(const p of publishedGroups(view)){
  if(p.day!=null&&p.day!==view.day||p.validUntil!=null&&p.validUntil<=now)continue;
  for(const item of p.items){
   if(item.validUntil!=null&&item.validUntil<=now)continue;
   const row={...item,poolId:p.id,label:p.label,category:'observation'};
   if(!valid(row,view.day,now))continue;
   const id=key(row);
   seen.set(id,seen.has(id)?null:row);
  }
 }
 for(const [id,row] of seen)if(!row)seen.delete(id);
 return seen;
}
function firstObservations(view){
 if(!view||!Array.isArray(view.firstObservations)||!Number.isSafeInteger(view.completedAt)||
    !tradeDay(view.day)||aShareCalendarDate(view.completedAt)!==view.day)return [];
 const rows=active(view,view.completedAt),seen=new Set();
 for(const row of view.firstObservations){
  if(!valid(row,view.day,view.completedAt)||seen.has(key(row)))throw Error('首次观察凭证无效');
  seen.add(key(row));
  rows.set(key(row),row);
 }
 return [...rows.values()].sort((a,b)=>a.selectedAt-b.selectedAt);
}
function rememberFirst(view,previous,now){
 view.firstObservations=[];
 if(!previous||previous.day!==view.day||!tradeDay(view.day))return;
 if(aShareCalendarDate(now)!==view.day||previous.completedAt>now)throw Error('观察日期冲突');
 const current=active(view,now);
 // If a first appearance is still exactly the current row, the current row
 // is its witness. Save a separate copy only once a field changes or it exits.
 for(const row of firstObservations(previous)){
  if(!isDeepStrictEqual(row,current.get(key(row))))view.firstObservations.push(row);
 }
}
module.exports={firstObservations,rememberFirst,publishedGroups};
