'use strict';
// A single market generation flows through the original producers. Derived
// views inherit the original order, cut-off and scope of their parent pool.
const {evaluateRelay,observedPool}=require('./relay');
const {groupLimits}=require('./relay-theme');
const {evaluateRanked}=require('./ranked');
const {evaluateAuction}=require('./auction');
const {prepareAuction}=require('./auction-session');
const {evaluateBoards}=require('./boards');
const {conditions,nextPlanUniverse}=require('./conditions');
const {plans}=require('./plans');
const {dailyModels}=require('./daily-models');
const {evaluateWash}=require('./wash');
const {preseal}=require('./preseal');
const {shortlineResult}=require('./shortline');
const {scanSteadyUp}=require('../server/personal-steady');
const {tradeDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');

function shortline(S,now){
 const missing=['同范围前一交易日涨停、同花顺封板回执、指数窗口及同批精选'];
 if(!S.shortlinePacket)return {status:'unavailable',items:[],missing};
 const r=shortlineResult(S,S.day,S.shortlinePrior,S.shortlinePacket,now);
 const done=r.completeForScope&&!r.sourceErrors.length;
 return {status:done?'complete':r.candidates.length?'partial':'insufficient',timing:r.timing,cycle:r.cycle,
  items:r.candidates,missing:done?[]:missing};
}
function steady(S,now){
 const snapshots=Array.from(S.klines.values());
 const r=scanSteadyUp({kind:'provider',day:S.day,snapshots,model:S.model,dailyRoster:S.dailyRoster??S.roster,now});
 const gap=r.status==='complete'&&S.dailyCoverageComplete!==true;
 return {...r,status:gap?'partial':r.status,missing:gap?['全市场已结算日线覆盖未核齐']:r.reason?[r.reason]:[]};
}
function runProducers(input,now,onFailure=()=>{}){
 if(input.day!==aShareCalendarDate(now)||!tradeDay(input.day)||input.imported||input.readOnlyBackup)
  return {results:{},plans:null};
 const results={};
 const run=(keys,fn)=>{
  try{Object.assign(results,fn());}
  catch(error){
   onFailure(keys,error);
   for(const id of keys)results[id]={status:'error',items:[],missing:['本池输入异常，等待重新核验']};
  }
 };
 const base={stocks:[],sectors:[],boardMembers:new Map(),klines:new Map(),...input};
 let S={...base,ztPool:[],ztDay:null,ztDayProbed:false,ztBySector:{},mainline:null};
 run(['limits','relay-first','relay-second','relay-next'],()=>{
  const source=observedPool(base,now);
  if(source)S=groupLimits(base,now);
  return evaluateRelay(S,now,source);
 });
 try{S=prepareAuction(S,now);}catch(error){onFailure(['auction'],error);}
 run(['ranked','quant','matches','trend','smallyang'],()=>evaluateRanked(S,now));
 const ranked=results.ranked;
 results.focused={...ranked,items:ranked.items.filter(x=>x.focused===true)};
 run(['pre','buzhang'],()=>evaluateBoards(S,now));
 const shared={...S,candidatePool:ranked.items,trendPool:results.trend.items,buzhang:results.buzhang};
 run(['auction','intraday','movement'],()=>evaluateAuction(shared,now));
 run(['ztpre','scan'],()=>dailyModels(S,now));
 run(['steady'],()=>({steady:steady(S,now)}));
 run(['preseal'],()=>({preseal:preseal(S,now)}));
 run(['shortline'],()=>({shortline:shortline(shared,now)}));
 run(['wash'],()=>({wash:evaluateWash(S,now)}));
 let candidates,plan=null;
 run(['conditions'],()=>{
  candidates=nextPlanUniverse(shared,now);
  return {conditions:conditions(shared,now,candidates)};
 });
 try{if(candidates?.length)plan=plans(shared,now,candidates);}
 catch(error){onFailure(['plans'],error);}
 return {results,plans:plan,riskState:S,context:require('./context').context(S,results,now)};
}
module.exports={runProducers};
