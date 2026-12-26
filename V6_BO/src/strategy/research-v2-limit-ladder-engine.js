'use strict';
const {barsToIndicators}=require('./historical-indicators');
const {historicalSecurityState,atLockedLimit,researchMarket,limitPct}=require('./historical-session');
const {corporateAction}=require('../core/corporate-actions');
const round=x=>+x.toFixed(2);
// Only the single-shot JSON replay CLI opts in. Live scans and mutable or
// enriched inputs continue through the full point-in-time checks.
const replayBars=new WeakMap();
function prepareLadderReplay(stocks){
 for(const stock of stocks){
  const bars=stock?.bars;
  if(!Array.isArray(bars)||!bars.every(b=>b&&typeof b==='object'&&!Array.isArray(b)&&
    Object.values(b).every(v=>v===null||typeof v!=='object')&&validDay(b.date)))continue;
  for(const bar of bars)Object.freeze(bar);
  for(let i=1;i<bars.length;i++)replayBars.set(bars[i],{prior:bars[i-1],closeAt:Date.parse(bars[i].date+'T15:10:00+08:00')});
 }
}
function classifyLimitLadder(stock={}, {asOf,indicatorContext}={}){
 const {bars=[]}=stock;
 // A dated, identified security gets its board from the shared rate table.
 // Keep the original chart-only default for anonymous or undated inputs.
 const datedCode=bars?.[0]?.date!==undefined && (stock.symbol!==undefined || stock.code!==undefined);
 const context=stock.market===undefined?{...stock,market:datedCode?researchMarket(stock):'main'}:stock;
 const ind=barsToIndicators(bars,indicatorContext);
 if(!ind.valid)return {eligible:false,reason:ind.reason,indicators:ind};
 // Validate each dated boundary in the shared model. Current defaults must
 // neither discard no-limit flags nor veto explicitly supplied historical rules.
 if(bars.length<27)return {eligible:false,reason:'历史K线不足27根',indicators:ind};
 const flags=[],observations=[];
 // Any change to the instrument, basis, trading status or inherited limit
 // regime invalidates reuse. Only price and feed time move between closes.
 const replay=replayBars.has(bars[1])&&Object.keys(context).every(k=>
  ['bars','symbol','market','close','pctChange','feed'].includes(k)||context[k]===undefined)&&
  Object.keys(context.feed||{}).every(k=>k==='source'||k==='timestamp');

 for(let i=1;i<bars.length;i++){
  const bar=bars[i],close=Number(bar.close),high=Number(bar.high);
  const memo=replay&&replayBars.get(bar);
  const paired=memo&&memo.prior===bars[i-1];
  const inWindow=i>=bars.length-121;
  const mature=paired&&(asOf===undefined||(Number.isSafeInteger(asOf)&&asOf>=memo.closeAt));
  if(paired&&memo.result&&memo.symbol===context.symbol&&memo.market===context.market&&memo.source===context.feed?.source){
   flags.push(memo.result.sealed);
   if(inWindow)observations.push(mature?memo.result.observation:{date:bar.date,known:false});
   continue;
  }
  // Share the execution model's daily limit and ex-rights reference instead of
  // interpreting a corporate-action price gap as an ordinary price move.
  try{corporateAction(bar);}catch(e){return {eligible:false,reason:e.message,indicators:ind};}
  const boundary=atLockedLimit(bar,bars[i-1],context,'buy');
  if(!Number.isFinite(boundary.boundary)||boundary.boundary<=0)return {eligible:false,reason:boundary.reason,indicators:ind};
  const upper=boundary.boundary;
  // Compare at tick precision, allowing sub-cent rounding in imported bars.
  const sealed=Number.isFinite(upper)&&Math.round(close*100)===Math.round(upper*100)&&Math.round(high*100)===Math.round(close*100);
  flags.push(sealed);
  if(inWindow){
   const observation=ladderObservation(bar,bars[i-1],context,upper,sealed,asOf);
   observations.push(observation);
   if(mature)Object.assign(memo,{symbol:context.symbol,market:context.market,source:context.feed?.source,result:{sealed,observation}});
  }
 }
 let streak=0;for(let i=flags.length-1;i>=0&&flags[i];i--)streak++;
 const prior=flags[flags.length-2],today=flags[flags.length-1];
 const stage=today?(streak===1?'首板':streak===2?'二板':streak===3?'三板':'高位连板'):(prior?'断板观察':'未涨停');
 const next=streak===1?'一进二候选':streak===2?'二进三候选':streak===0?'首板候选':'高位接力观察';
 const score=Math.max(0,Math.min(100,40+(ind.breakout20?15:0)+(ind.volumeRatio===null?0:Math.min(20,ind.volumeRatio*6))+
  (ind.ma5!==null&&ind.ma10!==null&&ind.ma5>ind.ma10?12:0)+(today?10:0)-(streak>=4?25:0)));
 const {isST=false}=historicalSecurityState(context,bars.at(-1));
 const warnings=[];
 if(isST)warnings.push('ST标的风险高');
 if(streak>=4)warnings.push('高位连板风险');
 if(ind.rsi14!==null&&ind.rsi14>85)warnings.push('RSI超买');
 return {eligible:!isST,stage,next,streak,score:round(score),warnings,indicators:ind,
  continuationResearch:reviewContinuations(observations,stock.tradingDates),
  source:'历史K线推算，非交易所涨停认证',autoTrade:false};
}
// Additional research evidence only. The existing ladder classification,
// scores, gates and original historical rules are deliberately unchanged.
// A daily bar cannot establish intraday reseal order or queue execution.
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const ticks=x=>Math.round(Number(x)*100);
function ladderObservation(bar,prior,context,upper,sealed,asOf){
 const date=bar.date;
 const daily={...context,...historicalSecurityState(context,bar)};
 const pct=limitPct(daily,date,bar);
 // No corporate-action comparison, unknown/zero volume, halted or ST samples.
 // Do not claim a partial current daily bar is a mature closing observation.
 if(!validDay(date)||!validDay(prior.date)||date<=prior.date||
    (asOf!==undefined&&(!Number.isSafeInteger(asOf)||Date.parse(date+'T15:10:00+08:00')>asOf))||
    daily.isST===true||daily.suspended===true||daily.tradable===false||
    bar.corporateAction||!(Number(bar.volume??bar.vol)>0)||!Number.isFinite(pct)||pct<=0)return {date,known:false};
 const lower=atLockedLimit(bar,prior,context,'sell').boundary;
 const u=ticks(upper),l=ticks(lower),o=ticks(bar.open),h=ticks(bar.high),low=ticks(bar.low),c=ticks(bar.close);
 if(!Number.isFinite(l)||l<=0||l>=u||h>u||low<l||o<l||o>u||c<l||c>u)return {date,known:false};
 const shape=sealed?(low===u?'one-price-sealed':o===u?'opened-at-limit-traded-below-sealed':'opened-below-limit-sealed'):
  h===u?'touched-not-sealed':'no-touch';
 return {date,known:true,pct,sealed,shape,openBelowUpper:o<u,openAtLower:o===l,openGapPct:round((Number(bar.open)/Number(prior.close)-1)*100),
  positiveClose:Number(bar.close)>Number(prior.close)};
}
function reviewContinuations(rows,tradingDates){
 // If supplied, require an explicit, ordered calendar for the next-session
 // claim. Otherwise statistics refer ONLY to adjacent observed bars.
 const supplied=tradingDates!==undefined;
 const validCalendar=Array.isArray(tradingDates)&&tradingDates.length>0&&tradingDates.length<=4096&&
  tradingDates.every((d,i)=>validDay(d)&&(!i||d>tradingDates[i-1]));
 const days=validCalendar?new Map(tradingDates.map((d,i)=>[d,i])):null;
 const adjacent=(a,b)=>a&&b&&validDay(a.date)&&validDay(b.date)&&a.date<b.date&&
  (!supplied||(days?.has(a.date)&&days?.get(b.date)===days.get(a.date)+1));
 const base={mode:'historical-ladder-transition-research',autoTrade:false,canNotify:false,probability:null,
  scope:supplied?(validCalendar?'provided-calendar-sessions':'invalid-calendar'):'adjacent-observed-bars-only',
  exchangeCalendarVerified:false,executionVerified:false,windowBars:rows.length};
 let streak=null,prev=null,excluded=0;
 const cohort=[];
 for(const row of rows){
  const continuous=adjacent(prev,row)&&prev.known&&row.known&&prev.pct===row.pct;
  if(prev?.known&&Number.isInteger(streak)&&streak>0){
   if(continuous)cohort.push({height:Math.min(streak,4),pct:prev.pct,shape:prev.shape,outcome:row});
   else excluded++;
  }
  // A sealed first observation or a gap is left-censored; only an observed
  // non-seal establishes a fresh streak origin.
  streak=!row.known?null:!row.sealed?0:continuous&&Number.isInteger(streak)?streak+1:null;
  prev=row;
 }
 const current=prev?.known?{date:prev.date,height:streak,shape:prev.shape,openGapPct:prev.openGapPct,
  openBelowUpper:prev.openBelowUpper,limitPct:prev.pct}:null;
 const stages=[1,2,3,4].map(height=>{
  const matched=cohort.filter(x=>x.height===height&&x.pct===prev?.pct);
  const opens=matched.filter(x=>x.outcome.openBelowUpper&&!x.outcome.openAtLower);
  return {height:height===4?'4+':String(height),observedTransitions:matched.length,
   nextCloseSealed:matched.filter(x=>x.outcome.sealed).length,nextOpenBelowUpperNotAtLower:opens.length,
   nextOpenAtLower:matched.filter(x=>x.outcome.openAtLower).length,
   nextOpenBelowUpperAndSealed:opens.filter(x=>x.outcome.sealed).length,
   nextCloseAbovePrior:matched.filter(x=>x.outcome.positiveClose).length};
 });
 const currentCohort=current&&Number.isInteger(streak)&&streak>0?stages[Math.min(streak,4)-1]:null;
 return {...base,status:!current||!Number.isInteger(streak)||supplied&&!validCalendar?'insufficient-evidence':'observed-only',
  current,stages,currentCohort,excludedTransitions:excluded,
  note:'同股近121根观察、同限幅分板位；4+合组。当前未发生的后续不入分母；开盘未锁涨跌停不证明成交，历史频数不是预测概率或收益。'};
}
function rankLadderCandidates(stocks=[]){
 return stocks.map(s=>({symbol:s.symbol||s.code||'',name:s.name||'',...classifyLimitLadder(s)}))
  .sort((a,b)=>(Number(b.eligible)-Number(a.eligible))||(b.score||0)-(a.score||0));
}
module.exports={classifyLimitLadder,rankLadderCandidates,prepareLadderReplay};
