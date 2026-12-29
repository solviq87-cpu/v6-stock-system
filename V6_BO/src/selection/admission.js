'use strict';
// Private worker-to-review transfer. Only an original producer can nominate a
// row. The presentation flags are never permissions and no scan is repeated.
// f70ee237 server.js pushYiEr, pushLianbanRelay, pushTrendScan, pushZtPre,
// nextPlanNewsOptions. The derived second-board list has no second delivery.
const {createHash}=require('node:crypto');
const {directory}=require('./directory');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {reviewRecommendationEvidence,readDailyPublication}=require('../core/recommendation-evidence-review');
const {verifyPlanIntegrity}=require('../core/participation-plan');
const {conflictsWithObservation,historicalInput}=require('../server/personal-risk');
const {closeAt,security}=require('../server/personal-daily-store');
const {liveRules,liveBlock,liveEligible,liveProof,riskBlock}=require('./admission-live');
const dated={
 'relay-first':{module:'yier',minute:930,max:5},
 'relay-next':{module:'lianban',minute:930,max:5},
 scan:{module:'trendScan',minute:945,max:8},
 ztpre:{module:'ztPre',minute:955,max:3},
 plan:{module:'nextPlan',minute:945,max:10}
};
const instant=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const adverse=x=>marketEvidenceAdverse(x)||historicalInput(x)||x?.historicalOnly||
 x?.researchOnly||x?.repairResearchOnly||x?.hist||x?.backfill||x?.backtest||x?.replay||
 x?.kind!=null&&x.kind!=='provider'||/archive|histor|backtest|backfill|wb122|import|research|replay|回测|研究|历史|补录/i
  .test([x?.mode,x?.source,x?.src,x?.quoteSource,x?.category].join(' '));
const minute=t=>Math.floor(t/60000+480)%1440;
const valid=(t,now)=>t==null||instant(t)&&t>now;
const labels=a=>Array.isArray(a)&&a.length>0&&a.every(s=>typeof s==='string'&&s.trim());
// A scored row can omit its input's permission metadata. Check the original
// series and seals here, before any worker-private proof leaves their scope.
function cleanSources(id,rows,state,now){
 const daily=id==='steady'||Object.hasOwn(dated,id);
 for(const r of rows){
  const k=state.klines?.get(r.code);
  if(k&&(adverse(k)||k.rows?.some(adverse)))return false;
  if(daily&&(!k||k.code!==r.code||k.name!==r.name||!instant(k.sourceAt)||k.sourceAt<closeAt(state.day)||
    !instant(k.receivedAt)||k.sourceAt>k.receivedAt||k.receivedAt>now||
    k.rows?.at(-1)?.date!==state.day||k.rows.at(-1).close!==r.price))return false;
  if((id==='scan'||id==='ztpre'||id==='steady')&&(k.sourceAt!==r.sourceAt||k.receivedAt!==r.researchEvidence?.receivedAt))return false;
  if(id.startsWith('relay-')||id==='plan'&&r.highRisk){
   const seals=state.ztPool?.filter(s=>s.code===r.code);
   if(seals?.length!==1||adverse(seals[0])||seals[0].name!==r.name||seals[0].price!==r.price)return false;
  }
  if(id==='plan'&&state.fundDays?.get(r.code)?.some(adverse))return false;
 }
 return true;
}
// An integrity check across worker transfer, never an authorization token.
// News status and review time are added later by the worker.
function fingerprint(packet,list){
 return createHash('sha256').update(JSON.stringify([packet.id,packet.day,packet.at,packet.rows,packet.proofs,
  list.map(({signalId,strategyVersion,entry,reasons,risks,invalidation,score,selectedAt})=>
   [signalId,strategyVersion,entry,reasons,risks,invalidation,score,selectedAt])])).digest('hex');
}
function planRows(plan){
 return [...plan.main,...plan.relay];
}
function sourceRows(id,view,results,plans,state,now){
 const day=view.day;
 if(id==='plan'){
  if(!plans||plans.day!==day||!plans.evaluated||plans.missing?.length!==0||adverse(plans)||
    plans.main.length>6||plans.relay.length>4||plans.applyDate!==view.plans?.applyDate||
    plans.main.length!==view.plans.main.length||plans.applyDate!==nextDay(day))return null;
  return planRows(plans);
 }
 const r=results[id];
 if(!r||r.status!=='complete'||adverse(r)||r.missing?.length||!r.items?.length||
    r.validUntil!==Infinity&&!valid(r.validUntil,now)||r.baseResearchUntil!==Infinity&&!valid(r.baseResearchUntil,now))return null;
 if(id==='relay-first'&&r.items.length>8||id==='relay-next'&&r.items.length>6)return null;
 if(id==='scan'||id==='ztpre'){
  if(state.dailyCoverageComplete!==true||r.unjudged!==0||!Number.isSafeInteger(r.total)||
    r.items.length!==Math.min(r.total,id==='scan'?30:20))return null;
 }else if(id==='auction'&&r.auctionEvidence?.eligibleForAuctionEvidence!==true)return null;
 return r.items;
}
function displayed(id,view,now){
 if(id==='plan'){
  const p=view.plans;
  return p?.day===view.day&&p.applyDate===nextDay(view.day)&&p.missing?.length===0&&
   p.main.length<=6&&p.relay.length<=4?planRows(p):null;
 }
 const pool=view.pools.find(p=>p.id===id);
 return pool?.day===view.day&&pool.status==='complete'&&!pool.missing?.length&&
  pool.items.length===pool.count&&valid(pool.validUntil,now)?pool.items:null;
}
function sameSignal(raw,item,day,now){
 const e=raw.researchEvidence,source=raw.sourceAt??raw.quoteAt??e?.sourceAt??null;
 return item?.day===day&&item.code===raw.code&&item.name===raw.name&&(raw.signalId==null||item.signalId===raw.signalId)&&security(item.code)?.name===item.name&&
  typeof item.signalId==='string'&&/^[a-f0-9]{64}$/.test(item.signalId)&&item.strategyVersion&&
  item.canNotify===false&&item.canRecommend===false&&item.canTrade===false&&
  item.sourceAt===source&&(source==null||instant(source)&&source<=item.receivedAt&&aShareCalendarDate(source)===day)&&
  instant(item.receivedAt)&&item.receivedAt===(raw.receivedAt??e?.receivedAt)&&
  instant(item.selectedAt)&&item.receivedAt<=item.selectedAt&&item.selectedAt<=now&&
  aShareCalendarDate(item.receivedAt)===day&&valid(item.validUntil,now)&&valid(raw.validUntil,now)&&
  !riskBlock(item)&&!riskBlock(raw)&&!adverse(item)&&!adverse(raw)&&!candidateRiskVeto(raw)&&!candidateRiskVeto(item)&&
  Number.isFinite(raw.price)&&raw.price>0&&item.entry?.price===raw.price;
}
function datedValid(id,row,item,day,now,plan){
 const e=row.researchEvidence;
 if(e?.tradeDate!==day||e.code!=null&&e.code!==row.code||e.receivedAt!==item.receivedAt||
   adverse(e)||row.canNotify===true||row.canRecommend===true||row.canTrade===true||
   conflictsWithObservation(row)||item.receivedAt<closeAt(day)||item.sourceAt!=null&&item.sourceAt<closeAt(day)||
   !reviewRecommendationEvidence(row,{purpose:'dated-observation',now}).canObserve)return false;
 if(id==='plan'){
  const relay=plan.relay.some(r=>r.signalId===item.signalId);
  return row.applyDate===plan.applyDate&&row.day===day&&row.category==='dated-stock-observation'&&
    row.historyThrough===day&&item.sourceAt===closeAt(day)&&row.score===item.score&&Number.isFinite(row.score)&&
    (relay?row.from==='涨停'&&row.highRisk===true&&row.score>=45:
      row.from!=='涨停'&&!row.highRisk&&row.score>=55)&&
    verifyPlanIntegrity(row.participationPlan)&&row.participationPlan.code===row.code&&
    row.participationPlan.dataAt===item.sourceAt&&row.participationPlan.createdAt<=item.selectedAt&&
    row.participationPlan.state!=='invalid'&&instant(row.participationPlan.expiresAt)&&row.participationPlan.expiresAt>now;
 }
 if(id==='scan'||id==='ztpre')return item.sourceAt!=null&&e.code===row.code;
 return !row.sourceDateUnknown&&row.fundsScoreEligible===true&&Number.isFinite(row.sectorStrength?.inflowSum)&&
  row.mainline===true&&row.targetLevel===row.level+1&&
  (id==='relay-first'?row.level===1:row.level===2||row.level===3);
}
function eligible(id,row){
 if(id==='relay-next'&&row.level===3)return Number.isFinite(row.maxLb)&&row.maxLb>=7;
 if(id==='scan'||id==='ztpre')return Number.isFinite(row.ztP)&&Number.isFinite(row.lift);
 return true;
}
function checked(view,packet,now,requiresNews){
 const {id,day,rows,ids,at}=packet;
 const date=Object.hasOwn(dated,id),rule=date?dated[id]:liveRules[id];
 if(!date&&!Object.hasOwn(liveRules,id)||!rule||!instant(at)||!instant(now)||day!==view.day||day!==aShareCalendarDate(at)||!tradeDay(day)||
   now<at||aShareCalendarDate(now)!==day||adverse(view)||adverse(packet)||riskBlock(view)||riskBlock(packet)||
   date&&minute(at)<rule.minute||requiresNews&&(!instant(view.completedAt)||at>view.completedAt||view.completedAt>now))return null;
 const list=displayed(id,view,now);
 if(!list?.length||packet.checksum!==fingerprint(packet,list)||list.length!==rows.length||rows.length!==ids.length||
   new Set(ids).size!==ids.length||new Set(rows.map(r=>r.code)).size!==rows.length)return null;
 if((id==='scan'||id==='ztpre')&&!readDailyPublication({daily:rows,
    dailyBasis:{publication:{tradeDate:day,scannedAt:at}}},'daily',now).ok)return null;
 let candidates=[];
 for(const [i,row] of rows.entries()){
  const item=list[i];
  if(ids[i]!==item.signalId||!sameSignal(row,item,day,now))return null;
  if(date){
   if(!datedValid(id,row,item,day,now,view.plans))return null;
   if(!eligible(id,row))continue;
  }else if(!packet.proofs?.[i]||!liveEligible(id,row,day,now))continue;
  candidates.push({row:date?row:{...row,liveProof:packet.proofs[i]},item});
 }
 if(!candidates.length)return null;
 if(rule.compare)candidates.sort((a,b)=>rule.compare(a.row,b.row));
 const selected=candidates.slice(0,rule.max);
 if(selected.some(({item})=>![item.reasons,item.risks,item.invalidation].every(labels)||
   requiresNews&&(item.newsStatus!=='available'||!instant(item.riskReviewedAt)||
    item.riskReviewedAt<item.receivedAt||item.riskReviewedAt>view.completedAt)))return null;
 const lines=selected.map(({row,item})=>({...row,day,sourceAt:item.sourceAt,receivedAt:item.receivedAt,
  selectedAt:item.selectedAt,signalId:item.signalId,strategyVersion:item.strategyVersion,
  reasons:item.reasons,risks:item.risks,invalidation:item.invalidation}));
 // f70ee237 prepareRecommendationDelivery downgrades unconfirmed
 // participation to observation. Keep live quote requirements independent.
 return {id,rows:lines,module:rule.module,live:!date,kind:'dated-stock-observation',
  title:id==='plan'?'次日计划 · 适用 '+view.plans.applyDate:directory.find(d=>d.id===id).label};
}
function admission(view,results,plans,state,now,trace){
 const out=[];
 let quotes;
 if(!state||adverse(state)||riskBlock(state)||riskBlock(view)||state.day!==view.day||!tradeDay(view.day))return out;
 for(const id of [...Object.keys(dated),...Object.keys(liveRules)]){
  // Diagnostics exist in this worker only. A projected row cannot carry
  // permissions back into the producer or into the transport review.
  const mark=(reason,item)=>trace?.set(item?id+'/'+item.signalId:id,reason);
  try{
   const rows=sourceRows(id,view,results,plans,state,now);
   if(!rows?.length){mark('producer-incomplete');continue;}
   if(!cleanSources(id,rows,state,now)){mark('original-input-invalid');continue;}
   const list=displayed(id,view,now);
   if(!list){mark('publication-incomplete');continue;}
   const packet={id,day:view.day,at:now,rows,ids:list.map(r=>r.signalId)};
   if(Object.hasOwn(liveRules,id)){
    if(!rows.some(r=>r.canNotify===true)){mark('producer-use-denied');continue;}
    if(!quotes){
     quotes=new Map();
     for(const q of state.stocks??[])quotes.set(q.code,quotes.has(q.code)?null:q);
    }
    packet.proofs=rows.map((r,i)=>{
     const reason=liveBlock(id,r,state.day,now);
     if(reason){mark(reason,list[i]);return null;}
     return liveProof(r,quotes.get(r.code),state.sectors,now,reason=>mark(reason,list[i]));
    });
   }
   packet.checksum=fingerprint(packet,list);
   if(checked(view,packet,now,false))out.push(packet);
   else mark('original-review-denied');
  }catch{mark('original-invalid');}
 }
 return out;
}
function reviewPacket(view,packet,now){
 try{return checked(view,packet,now,true);}
 catch{return null;}
}
// Before completion only a set of nominated IDs can leave this bridge.
// Re-run the same validation when reading the packet, including the cap,
// sort order, expiry and fingerprint. This is never a sendable batch.
function nominatedIds(view,packet,now){
 try{return checked(view,packet,now,false)?.rows.map(r=>r.signalId)??[];}
 catch{return [];}
}
function steadySource(scan,state,now){
 try{
  if(!scan?.items?.length)return scan;
  return !adverse(state)&&!adverse(scan)&&cleanSources('steady',scan.items,state,now)?scan:null;
 }catch{return null;}
}
module.exports={admission,reviewPacket,steadySource,adverse,nominatedIds};
