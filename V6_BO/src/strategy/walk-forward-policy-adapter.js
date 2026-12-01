'use strict';
// Explicit opt-in to the ledger execution model. The legacy scanner is retained;
// selecting dated fees never substitutes a different strategy's candidate rules.
function runWalkForward(options,comparison){
 const {stocks,start=27,end=null,holdDays=1,initialCash=100000,maxAgeMs=86400000}=options;
 if(!Array.isArray(stocks)||!stocks.length||stocks.some(s=>!Array.isArray(s?.bars))||!Number.isInteger(start)||start<27||!Number.isInteger(holdDays)||holdDays<1||
  (end!==null&&!Number.isInteger(end))||!Number.isInteger(options.topN??3)||(options.topN??3)<1||
  !Number.isFinite(initialCash)||initialCash<=0||![options.feeBps??8,options.slippageBps??10].every(v=>Number.isFinite(v)&&v>=0&&v<10000))throw Error('非法回测参数');
 const n=Math.min(...stocks.map(s=>s.bars.length)),last=Math.min(end??n-2-holdDays,n-2-holdDays),stride=holdDays+1;
 if(last<start)return {trades:[],equity:[{day:start-1,value:initialCash}],metrics:{trades:0,returnPct:0},warnings:['历史长度不足']};
 const finalSignal=start+Math.floor((last-start)/stride)*stride;
 const {scanUniverse}=require('./universe-scanner');
 const selectCandidates=(input,day)=>{
  if(day>finalSignal||(day-start)%stride)return [];
  if(!input.length){if(comparison)comparison.decisions.push({day,date:options.stocks[0].bars[day]?.date??null,asOf:null,universe:0,originalEligible:0,evaluated:0,unknown:0,rejectedByResearch:0,candidates:[],reason:'no-point-in-time-eligible-securities'});return [];}
  const date=input[0].bars?.at(-1)?.date,legacyNow=input[0].feed.timestamp;
  const evidence=comparison?.marketByDate.get(date);
  let now=legacyNow,researchInput=input;
  if(comparison){
   const {researchInstant}=require('../core/observed-market-timing');
   const declared=researchInstant(evidence?.decisionAt);
   const close=Date.parse(date+'T15:00:00+08:00'),endOfDay=Date.parse(date+'T23:59:59+08:00');
   const clockOK=declared!==null&&declared>=close&&declared<=endOfDay;
   if(!clockOK||!evidence){
    comparison.decisions.push({day,date:date??null,asOf:legacyNow,universe:input.length,originalEligible:0,evaluated:0,unknown:input.length,rejectedByResearch:0,candidates:[],reason:'missing-explicit-dated-market-decision'});
    return [];
   }
   now=declared;
   // The ledger supplies prefixes only; original archive metadata is required.
   const originals=new Map(stocks.map(s=>[s.symbol??s.code,s]));
   researchInput=input.map(s=>require('./dated-research-stock').prepareDatedResearchStock(originals.get(s.symbol),day,options.source,now));
  }
  const items=scanUniverse({stocks:researchInput,now,maxAgeMs:comparison?1200000:maxAgeMs,...(comparison?{strategyResearch:evidence??null}:{})}).items;
  const eligible=items.filter(x=>x.tradable);
  if(!comparison)return eligible.map(x=>x.symbol);
  const lane=comparison.lane,scored=eligible.filter(x=>x.strategy?.strategyResearch?.status==='research-comparison');
  const ranked=scored.filter(x=>x.strategy.strategyResearch[lane].pass)
   .sort((a,b)=>b.strategy.strategyResearch[lane].score-a.strategy.strategyResearch[lane].score||a.symbol.localeCompare(b.symbol));
  comparison.decisions.push({day,date:date??null,asOf:now,universe:items.length,originalEligible:eligible.length,evaluated:scored.length,
   unknown:researchInput.filter(s=>s.researchInputStatus==='unknown').length+eligible.length-scored.length,rejectedByResearch:scored.length-ranked.length,candidates:ranked.map(x=>x.symbol)});
  return ranked.map(x=>x.symbol);
 };
 const ledger=comparison?require('./research-v2-position-ledger-backtest'):require('./position-ledger-backtest');
 const result=ledger.ledgerBacktest({...options,start,end:finalSignal+stride,selectCandidates});
 return {...result,dataProvenance:{...result.dataProvenance,mode:comparison?'dated-shadow-strategy-comparison':'strategy-scanner'},trades:result.trades.map(t=>({...t,signalDay:t.buyDay-1,netReturnPct:+(t.netPnl/t.costBasis*100).toFixed(4)})),skipped:result.orders.filter(o=>o.status==='blocked'||o.status==='risk-paused'),metrics:{...result.metrics,trades:result.trades.length},executionModel:'ledger-with-explicit-policy'};
}
function walkForwardWithPolicy(options){return runWalkForward(options);}
function compareStrategyResearch({marketEvidenceByDate=[],familyCaps={},...options}={}){
 if(!Array.isArray(marketEvidenceByDate)||marketEvidenceByDate.length>2000)throw Error('非法逐日市场研究证据');
 const marketByDate=new Map();
 for(const evidence of marketEvidenceByDate){
  const date=evidence?.date;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date!==evidence.snapshot?.date||date!==evidence.scoreDate||marketByDate.has(date))throw Error('市场研究证据日期冲突');
  marketByDate.set(date,{...evidence,familyCaps});
 }
 const fixed={lane:'fixed',marketByDate,decisions:[]},dynamic={lane:'dynamic',marketByDate,decisions:[]};
 if(options.source!=='imported'||!Array.isArray(options.stocks)||!options.stocks.length||
  options.stocks.some(s=>!Array.isArray(s?.bars)||s.bars.some(b=>!b||typeof b.date!=='string'||b.priceBasis!=='unadjusted'||!['isST','suspended','tradable'].every(k=>typeof b[k]==='boolean'))))
  throw Error('动态比较必须使用带逐日状态和未复权价格声明的导入历史');
 if(!Array.isArray(options.tradingDates)||options.tradingDates.length!==options.stocks[0].bars.length||!Array.isArray(options.universeHistory)||!options.universeHistory.length)
  throw Error('动态比较必须提供交易日历和时点股票池');
 const common={...options,strictMarks:true};
 return {researchOnly:true,canTrade:false,canNotify:false,effectVerified:false,productionWeightsChanged:false,
  comparisonPolicy:'original-eligible-only; original v2 ledger, identical costs, position and risk limits; dated research declarations; no missing-context trades',
  fixed:{...runWalkForward(common,fixed),decisions:fixed.decisions},dynamic:{...runWalkForward(common,dynamic),decisions:dynamic.decisions}};
}
module.exports={walkForwardWithPolicy,compareStrategyResearch};
