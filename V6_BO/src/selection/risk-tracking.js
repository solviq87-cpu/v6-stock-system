'use strict';
// Revisit real producer receipts, first observations and private watches.
// No price, association or target is recovered by parsing a notification.
const path=require('node:path');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {projectPushLogDelivery}=require('../core/notification-delivery-view');
const {createFastStockWatch}=require('../core/fast-stock-watch');
const {QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-evidence');
const {digest,options}=require('./checkpoint');
const {createRiskReader}=require('./monitor-risk');
const {firstObservations,publishedGroups}=require('./learning-observations');
const {security}=require('../server/personal-daily-store');
const logs=['pushlog.json','durable/pushlog.json'];
const watchFile='data/fast-stock-watch.json';
const files=[watchFile,...logs];
function priorNotices(root,now,warnings){
 const refs=new Set();
 for(const file of logs){
  try{
   const rows=readBoundedJson(path.join(root,file),options);
   for(const log of rows){
    if(!Number.isSafeInteger(log.ts)||log.ts>now||log.offline||log.simulated||
      !log.status?.includes('(私密)')||projectPushLogDelivery(log)?.gatewayAccepted!==true)continue;
    for(const r of log.extra?.signalRefs??[]){
     if(Number.isSafeInteger(r.ts)&&r.ts<=log.ts&&/^[a-f0-9]{64}$/.test(r.signalId))
      refs.add(digest([r.signalId,r.code,r.type,r.ts]));
    }
   }
  }catch(e){if(e.code!=='ENOENT')warnings.push('原私密通知凭证待核实');}
 }
 return refs;
}
// Reuse the original registration and qualification read. Old push text,
// model projections and offline acknowledgements cannot enroll a security.
function registrations(root,state,now,last){
 const refs=priorNotices(root,now,state.inputWarnings);
 const rows=[];
 function verified(s,e){
  const {code,name,signalId,type,ts:selectedAt,price}=s;
  const day=aShareCalendarDate(selectedAt);
  const original=e.inputs.metrics?.originalRecord,participationPlan=original?.participationPlan;
  if(day!==state.day&&day!==last&&!(participationPlan?.expiresAt>now))return;
  const notice=refs.has(digest([signalId,code,type,selectedAt]));
  rows.push({code,name,signalId,day,selectedAt,sourceAt:e.quote.quoteAt,entry:{price},
   poolId:'registered',label:notice?'私密网关已受理 · '+type:'原信号 · '+type,
   reasons:[...new Set([...(e.supportingReasons??[]),...e.conditions.filter(c=>Number.isFinite(c.value)&&
    Number.isFinite(c.threshold)&&c.operator).map(c=>(c.label||c.id)+' '+c.value+' '+c.operator+' '+c.threshold)])],
   participationPlan,overnightRisk:original?.overnightRisk,validUntil:original?.validUntil,notice});
 }
 return {verified,rows};
}
function evaluate({root,state,results,plans,view,now,lastView,previous,check,registered}){
 const {day}=view;
 const assessRisk=createRiskReader(state,now);
 const prior=previous?.day===day?previous:null;
 const priorEvents=new Set((prior?.riskMonitors??[]).flatMap(r=>r.events.map(e=>digest([r.poolId,r.code,r.name,e.id]))));
 const quotes=new Map(state.stocks.map(q=>[q.code,q]));
 const book=new Map(view.prices.map(q=>[q.code,q]));
 const earlier=new Map();
 for(const r of [...(prior?.riskMonitors??[]),...(prior?.pools??[]).flatMap(p=>p.items.map(i=>i.riskReview))]){
  if(r?.signalId)earlier.set(r.signalId,r);
 }
 const changes=[...(prior?.riskChanges??[])],known=new Set(changes.map(e=>e.id));
 const monitors=[],alerts=[],seen=new Set(),basis={};
 function log(event){
  if(known.has(event.id))return;
  known.add(event.id);
  changes.push({...event,day,recordedAt:now,learningEligible:false});
 }
 const m=view.marketRisk;
 if(m&&m.level!=='unknown'&&m.sourceAt<=now&&Number.isSafeInteger(m.sourceAt)&&
    m.level!==prior?.marketRisk?.level&&(m.level!=='normal'||['elevated','high'].includes(prior?.marketRisk?.level))){
  const id=digest([day,'market',m.level,m.sourceAt]);
  log({id,scope:'market',at:m.sourceAt,level:m.level,reason:m.reasons.join('，'),label:'大盘风险',originalReasons:[]});
  if(m.triggered&&m.expiresAt>now&&require('./market-risk').reviewMarketRisk(m,state,results,now))alerts.push({id,scope:'market',market:m});
 }
 function assess(row,watch){
  const {code,name,signalId,poolId,label,selectedAt}=row;
  const stock=quotes.get(code),price=book.get(code);
  const r=assessRisk({row,stock,kline:state.klines.get(code),news:check(row),
   previous:earlier.get(signalId),watch});
  const identity=(state.dailyRoster??state.roster)?.names?.get(code)??security(code)?.name;
  const match=identity===name&&price?.name===name&&price.day===day&&price.quoteAt===r.quoteAt&&
   price.price===r.price&&Number.isFinite(r.price)&&Number.isFinite(price.changePct);
  const expiresAt=match?price.expiresAt??null:null;
  const originalReasons=row.reasons?.filter(x=>typeof x==='string'&&x.trim()).slice(0,8)??[];
  const monitor={...r,expiresAt,originDay:row.day,entry:row.entry,score:row.score,scoreBasis:row.scoreBasis,poolId,label,selectedAt,originalReasons,changePct:match?price.changePct:null};
  const scope=watch?'watch':poolId==='registered'?'registered':'observation';
  if(row.participationPlan||row.overnightRisk)basis[signalId]={participationPlan:row.participationPlan,
   overnightRisk:row.overnightRisk};
  if(!seen.has(signalId))monitors.push(monitor);
  seen.add(signalId);
  if(identity===name)for(const event of r.events){
   if(!Number.isSafeInteger(event.at)||event.at>now)continue;
   // An observation cannot consume a future eligible warning. Their IDs
   // differ, while repeated qualifying ticks share the same reservation.
   const deadline=Math.min(r.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS+1,expiresAt,
    row.validUntil??Infinity,watch?.condition?.expiresAt??Infinity);
   const verified=match&&scope!=='observation'&&event.triggered&&originalReasons.length>0&&
    Number.isSafeInteger(expiresAt)&&now<deadline&&event.at>=selectedAt&&
    now-event.at<=QUOTE_NOTIFY_MAX_AGE_MS&&aShareCalendarDate(event.at)===day;
   const id=digest([day,code,name,signalId,event.id,...(verified?[]:['observation'])]);
   const record={id,scope:'stock',code,name,signalId,label,at:event.at,level:event.level,
    reason:event.reason,originalReasons,price:match?r.price:null,changePct:monitor.changePct};
   if(known.has(id)&&prior?.deliveryReview!=='pending')continue;
   if(scope==='observation'&&priorEvents.has(digest([poolId,code,name,event.id])))continue;
   log(record);
   if(!verified)continue;
   alerts.push({...record,day,trigger:event.id,quoteAt:r.quoteAt,receivedAt:stock.receivedAt,
    selectedAt,poolId,expiresAt:deadline});
  }
  return {...r,expiresAt};
 }
 if(tradeDay(day)){
  let watches=[];
  try{watches=createFastStockWatch(path.join(root,watchFile)).read();}
  catch{state.inputWarnings.push('本人跟踪名单无法核实');}
  for(const row of registered)assess(row);
  for(const w of watches){
   const code=w.code,name=w.name||((state.dailyRoster??state.roster)?.names?.get(code)??security(code)?.name);
   assess({code,name,day,signalId:digest(['watch',day,code,name,w.condition??null]),poolId:'watch',
    label:'本人重点跟踪',reasons:['本人重点跟踪，非策略入选'],selectedAt:null},w);
  }
  // Evaluate the frozen original even if the strategy no longer selects it.
  for(const snapshot of [lastView,prior])if(snapshot){
   try{
    for(const row of firstObservations(snapshot)){
     if(seen.has(row.signalId))continue;
     assess({...row,...snapshot.riskBasis?.[row.signalId]});
    }
   }catch{state.inputWarnings.push('原选股监控记录待核实');}
  }
 }
 for(const p of publishedGroups(view)){
  const source=p.id==='plan'?plans.main:p.id==='plan-relay'?plans.relay:results[p.id]?.items;
  const originals=new Map((source??[]).map(r=>[r.code,r]));
  for(const row of p.items){
   const raw=originals.get(row.code);
   const review=assess({...raw,...row,poolId:p.id,label:p.label});
   row.riskReview=review;
   row.invalidation=[...new Set([...review.invalidation,...row.invalidation])];
   row.risks=[...new Set([...review.reasons,...row.risks])];
  }
 }
 view.riskBasis=basis;
 view.riskMonitors=monitors;
 view.riskChanges=changes;
 return alerts;
}
module.exports={files,evaluate,registrations};
