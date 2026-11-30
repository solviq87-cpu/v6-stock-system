'use strict';
// A protocol is stored with the original analysis event. Read-time defaults and
// stress scenarios cannot retrospectively become its preregistered objective.
const {digest,FLAGS}=require('./research-workspace-store');
const VERSION='frozen-paper-evaluation-v1';
const HORIZONS=Object.freeze([1,5,20,60]);
const DEFAULT_COSTS=Object.freeze({feeBps:8,slippageBps:10,sellTaxBps:5});
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function validCalendar(dates){
 return Array.isArray(dates)&&dates.length>0&&dates.length<=1000&&Array.from(dates).every((d,i)=>validDate(d)&&(!i||d>dates[i-1]));
}
function validCosts(costs){
 return !!costs&&typeof costs==='object'&&!Array.isArray(costs)&&Object.keys(costs).length===3&&
  Object.keys(DEFAULT_COSTS).every(k=>Object.hasOwn(costs,k)&&finite(costs[k])&&costs[k]>=0&&costs[k]<=1000);
}
function benchmarkIdentity(value,decision){
 if(!value||value.provider!==decision.provider||value.priceBasis!==decision.priceBasis||value.frequency!=='1d'||
  !/^\d{6}$/.test(value.symbol||'')||typeof value.source!=='string'||!value.source.trim())return null;
 return Object.fromEntries(['provider','symbol','source','priceBasis','frequency'].map(k=>[k,value[k]]));
}
function specification(costs=DEFAULT_COSTS){
 if(!validCosts(costs))return null;
 return {version:VERSION,objective:'costed-next-open-holding-window',horizons:[...HORIZONS],
  entry:'next-session-open',exit:'entry-plus-horizon-session-open',outcomeAvailability:'closed-session-evidence-at-or-after-15:10-Asia-Shanghai',
  successCriteria:{absolute:'netReturnPct>0',relative:'matchedCostExcessReturnPct>0'},
  relativeEligibility:'original-protocol-benchmark-identity-required',
  costs:{...costs},costBasis:'proportional-fees-slippage-sell-tax; no-minimum-commission-or-capacity-certification',
  missingPolicy:'retain-all-attempts; unknown-is-not-zero',executionPolicy:'original-T+1-limits-suspension-liquidity-and-action-gates',
  probabilityOutput:'none',trainingEligible:false,autoPromotion:false};
}
function buildEvaluationProtocol(decision,{recordedAt,costs=DEFAULT_COSTS}={}){
 const d=decision,spec=specification(costs);
 if(!d||!spec||!stamp(recordedAt)||!stamp(d.asOf)||d.asOf>recordedAt||!validDate(d.tradeDate)||
  d.asOf<Date.parse(d.tradeDate+'T15:10:00+08:00')||
  !/^\d{6}$/.test(d.symbol||'')||!['tencent','eastmoney','sina'].includes(d.provider)||d.priceBasis!=='unadjusted'||
  Object.hasOwn(d,'currency')&&d.currency!=='CNY'||!validCalendar(d.tradeDates)||!Array.isArray(d.systems)||d.systems.length!==4||
  Object.entries(FLAGS).some(([k,v])=>d[k]!==v))return null;
 const index=d.tradeDates.indexOf(d.tradeDate),next=d.tradeDates[index+1];
 if(index<0||!next)return null;
 const benchmark=benchmarkIdentity(d.benchmarkSeries,d);
 if(d.benchmarkSeries!=null&&!benchmark)return null;
 const systems=d.systems.map(s=>({id:s?.id,version:s?.version})).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 if(new Set(systems.map(s=>s.id)).size!==4||!['fourteen','bazi','gpt','python'].every(id=>systems.some(s=>s.id===id))||
  systems.some(s=>typeof s.version!=='string'||!s.version.trim()||s.version.length>500))return null;
 const deadline=Date.parse(next+'T09:30:00+08:00');
 const body={schemaVersion:1,mode:'frozen-research-evaluation-protocol',registeredAt:recordedAt,signalAt:d.asOf,signalDate:d.tradeDate,
  scope:{symbol:d.symbol,provider:d.provider,priceBasis:d.priceBasis,currency:'CNY',systems,benchmark,universe:'original-frozen-single-security-analysis'},
  calendarHash:digest(d.tradeDates),specification:spec,specificationHash:digest(spec),
  freezeDeadline:deadline,preregistered:recordedAt<deadline,registrationStatus:recordedAt<deadline?'before-entry':'after-entry',
  executionVerified:false,independentEffectVerified:false,...FLAGS};
 return {...body,fingerprint:digest(body)};
}
function validateEvaluationProtocol(protocol,decision,{recordedAt}={}){
 try{
  if(!protocol||protocol.registeredAt!==recordedAt)return false;
  const rebuilt=buildEvaluationProtocol(decision,{recordedAt,costs:protocol.specification?.costs});
  return !!rebuilt&&digest(protocol)===digest(rebuilt);
 }catch{return false;}
}
module.exports={VERSION,HORIZONS,DEFAULT_COSTS,specification,validCalendar,validCosts,benchmarkIdentity,buildEvaluationProtocol,validateEvaluationProtocol};
