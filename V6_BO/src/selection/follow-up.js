'use strict';
// Review is downstream of scoring. Only an adjacent, settled, comparable
// pair of unadjusted closes can yield a change. Never call it trade return.
const {createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {previousDay}=require('./auction-common');
const {settledSeries}=require('./daily-models');
const {relative}=require('../server/personal-review');
const {restrictions}=require('./directory');
function index(view){
 const items=new Map();
 for(const p of view?.pools||[]){
  if(!['partial','complete'].includes(p.status))continue;
  for(const row of p.items){
   if(row.day!==view.day||row.canNotify!==false||row.learningEligible!==false)continue;
   const key=row.strategyVersion+'|'+row.code;
   if(!items.has(key))items.set(key,{row,labels:[]});
   items.get(key).labels.push(p.label);
  }
 }
 return items;
}
function followUp(current,prior,state,now){
 const preceding=previousDay(current.day);
 if(!prior||prior.day!==preceding||prior.completedAt>=now)return [];
 const active=index(current),old=index(prior),rows=[];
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
  const complete=prior.pools.filter(p=>labels.includes(p.label)).every(p=>
   current.pools.some(x=>x.id===p.id&&x.status==='complete'));
  rows.push({code,name,labels,signalId,day,selectedAt,score,strategyVersion,next:current.day,
   category:'observation',nextSignalId:successor?.signalId??null,
   state:successor?'observed':complete?'absent':'unknown',
   comparison:snapshot?.name===name?checked.get(code):null,
   newRisks:successor?successor.risks.filter(r=>!row.risks.includes(r)):[],...restrictions});
 }
 return rows;
}
module.exports={followUp};
