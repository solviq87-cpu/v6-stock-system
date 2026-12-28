'use strict';
const {historicalSecurityState}=require('./historical-session');
// Strict dated inputs for optional research only. Preserve the legacy adapter.
function prepareDatedResearchStock(stock,day,source,asOf){
 const {researchInstant}=require('../core/observed-market-timing');
 const {contextVisible,closedResearchBarClock}=require('./research-context-evidence');
 const t=researchInstant(asOf),bars=Array.isArray(stock?.bars)?stock.bars.slice(0,day+1):[],bar=bars.at(-1),prev=bars.at(-2);
 const symbol=stock?.symbol??stock?.code,base={symbol,market:stock?.market,bars:[],feed:{source:'imported',timestamp:null},tradable:false,
  researchInputStatus:'unknown',researchInputReason:'original-closed-bar-and-clock-required'};
 if(source!=='imported'||t===null||!bar||!prev||typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||
  stock.symbol!=null&&stock.code!=null&&stock.symbol!==stock.code||!contextVisible(stock,t))return base;
 const closeAt=Date.parse(bar.date+'T15:00:00+08:00'),known=closedResearchBarClock(bar,t);
 const basis=stock.priceBasis??bar.priceBasis??bars[0]?.priceBasis;
 if(!Number.isFinite(closeAt)||t<closeAt||known===null||known<closeAt||known>t||!(bar.closed===true||bar.isClosed===true)||
  !contextVisible(bar,t)||!['isST','suspended','tradable'].every(k=>typeof bar[k]==='boolean')||
  basis!=='unadjusted'||bars.some(b=>closedResearchBarClock(b,t)===null||b.priceBasis!=null&&b.priceBasis!==basis))return base;
 // Keep the candle prefix under the same availability rule as direct scores.
 const visibleBars=bars.map(row=>{
  if(row.factors===undefined)return row;
  const published=researchInstant(row.factorsPublishedAt);
  if(published!==null&&published<=t&&contextVisible(row.factors,t))return row;
  const {factors,...visible}=row;
  return visible;
 });
 const factors=visibleBars.at(-1).factors??{};
 const {auditStrategyInputProvenance,inspectStrategyScore}=require('./strategy-input-provenance');
 const audit=auditStrategyInputProvenance(factors),direct={};
 for(const f of Object.keys(audit.fields))if(audit.fields[f].status==='raw_observed')direct[f]=inspectStrategyScore(factors,f).value;
 return {...direct,symbol,market:stock.market,name:typeof stock.name==='string'?stock.name:undefined,
  priceBasis:basis,bars:visibleBars,close:bar.close,price:bar.close,volume:bar.volume,
  pctChange:Number.isFinite(prev.close)&&prev.close>0?(bar.close/prev.close-1)*100:undefined,
  ...historicalSecurityState(stock,bar),isST:bar.isST,suspended:bar.suspended,tradable:bar.tradable,
  feed:{source:'imported',timestamp:known},researchInputStatus:'declared-unverified',researchInputReason:null,
  factorInputStatus:Object.keys(direct).length?'dated-direct-only':'missing-factor-knowledge'};
}
module.exports={prepareDatedResearchStock};
