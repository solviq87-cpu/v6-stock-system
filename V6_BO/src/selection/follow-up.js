'use strict';
// Review is downstream of scoring. Only an adjacent, settled, comparable
// pair of unadjusted closes can yield a change. Never call it trade return.
const {createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {previousDay}=require('./auction-common');
const {settledSeries}=require('./daily-models');
const {relative}=require('../server/personal-review');
const {restrictions}=require('./directory');
const {firstObservations,publishedGroups}=require('./learning-observations');
function index(view,first=false){
 const items=new Map();
 function add(row,label){
  if(row.day!==view.day||row.canNotify!==false||row.learningEligible!==false)return;
  const key=row.strategyVersion+'|'+row.code;
  if(!items.has(key))items.set(key,{row,labels:[]});
  const labels=items.get(key).labels;
  if(!labels.includes(label))labels.push(label);
 }
 if(first&&Array.isArray(view.firstObservations)){
  for(const row of firstObservations(view))add(row,row.label);
 }else{
  for(const p of publishedGroups(view))for(const row of p.items)add(row,p.label);
 }
 return items;
}
function followUp(current,prior,state,now){
 const preceding=previousDay(current.day);
 if(!prior||prior.day!==preceding||prior.completedAt>=now)return [];
 const active=index(current),old=index(prior,true),rows=[];
 const settled=createSettledDailyResearchFilter(now),checked=new Map();
 for(const [key,{row,labels}] of old){
  const {code,name,signalId,day,selectedAt,score,strategyVersion}=row;
  if(!selectedAt||selectedAt>prior.completedAt||!signalId)continue;
  const snapshot=state.klines.get(code);
  if(!checked.has(code)){
   let comparison=null;
   if(snapshot?.priceBasis==='unadjusted'&&snapshot.rows?.at(-2)?.date===preceding&&
      snapshot.receivedAt>prior.completedAt&&settledSeries(snapshot,code,current.day,now,settled)){
    const [before,after]=snapshot.rows.slice(-2);
    if(before.close>0&&after.close>0)comparison={before:before.close,close:after.close,
     changePct:relative(after.close,before.close),receivedAt:snapshot.receivedAt};
   }
   checked.set(code,comparison);
  }
  const next=active.get(key)?.row;
  const successor=next?.name===name?next:null;
  const complete=labels.every(label=>current.pools.some(p=>p.label===label&&p.status==='complete'));
  const comparison=snapshot?.name===name?checked.get(code):null;
  const entry=row.entry??null;
  const sinceEntryPct=comparison&&Number.isFinite(entry?.price)?relative(comparison.close,entry.price):null;
  rows.push({code,name,labels,signalId,day,selectedAt,score,strategyVersion,next:current.day,
   category:'observation',nextSignalId:successor?.signalId??null,
   state:successor?'observed':complete?'absent':'unknown',
   comparison,entry,sinceEntryPct,reasons:row.reasons,scoreBasis:row.scoreBasis,
   risks:row.risks,invalidation:row.invalidation,sourceAt:row.sourceAt,receivedAt:row.receivedAt,
   newRisks:successor?successor.risks.filter(r=>!row.risks.includes(r)):[],...restrictions});
 }
 return rows;
}
module.exports={followUp};
