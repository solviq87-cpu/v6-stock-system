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
  if(!input.length||day>finalSignal||(day-start)%stride)return [];
  const date=input[0].bars?.at(-1)?.date,now=input[0].feed.timestamp;
  const evidence=comparison?.marketByDate.get(date);
  const items=scanUniverse({stocks:input,now,maxAgeMs,...(comparison?{strategyResearch:evidence??null}:{})}).items;
  const eligible=items.filter(x=>x.tradable);
  if(!comparison)return eligible.map(x=>x.symbol);
  const lane=comparison.lane,scored=eligible.filter(x=>x.strategy?.strategyResearch?.status==='research-comparison');
  const ranked=scored.filter(x=>x.strategy.strategyResearch[lane].pass)
   .sort((a,b)=>b.strategy.strategyResearch[lane].score-a.strategy.strategyResearch[lane].score||a.symbol.localeCompare(b.symbol));
  comparison.decisions.push({day,date:date??null,asOf:now,universe:items.length,originalEligible:eligible.length,evaluated:scored.length,
   unknown:eligible.length-scored.length,rejectedByResearch:scored.length-ranked.length,candidates:ranked.map(x=>x.symbol)});
  return ranked.map(x=>x.symbol);
 };
 const result=require('./position-ledger-backtest').ledgerBacktest({...options,start,end:finalSignal+stride,selectCandidates});
 return {...result,dataProvenance:{...result.dataProvenance,mode:'strategy-scanner'},trades:result.trades.map(t=>({...t,signalDay:t.buyDay-1,netReturnPct:+(t.netPnl/t.costBasis*100).toFixed(4)})),skipped:result.orders.filter(o=>o.status==='blocked'||o.status==='risk-paused'),metrics:{...result.metrics,trades:result.trades.length},executionModel:'ledger-with-explicit-policy'};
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
 const common={...options,strictHistoricalStatus:true};
 return {researchOnly:true,canTrade:false,canNotify:false,effectVerified:false,productionWeightsChanged:false,
  comparisonPolicy:'original-eligible-only; identical ledger and costs; dated research declarations; no missing-context trades',
  fixed:{...runWalkForward(common,fixed),decisions:fixed.decisions},dynamic:{...runWalkForward(common,dynamic),decisions:dynamic.decisions}};
}
module.exports={walkForwardWithPolicy,compareStrategyResearch};
