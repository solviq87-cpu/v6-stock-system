'use strict';
// Shadow-only: never replaces official strategy weights, permissions or score.
const {classifyObservedMarket}=require('./observed-market-regime');
const {researchInstant}=require('./observed-market-timing');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {evaluateRule,evaluateStrategy,validMinScore,strategyIdentity}=require('./strategy-engine');
const {contextVisible}=require('../strategy/research-context-evidence');
const {auditStrategyInputProvenance,inspectStrategyScore}=require('../strategy/strategy-input-provenance');
const families=['trend','breakout','momentum','reversal','quality','risk'];
const contexts=new WeakSet(),flags=()=>({researchOnly:true,canTrade:false,canNotify:false,effectVerified:false,productionWeightsChanged:false});
const freeze=x=>{Object.freeze(x);contexts.add(x);return x;};
const unknown=reason=>freeze({status:'unknown',reason,...flags()});
const validSource=x=>typeof x==='string'&&x.trim().length>0&&!/(?:simulat|synthetic|fixture|mock|demo|(?:^|[-_:])test(?:$|[-_:]))/i.test(x);
const fresh=(x,t,d)=>{const n=researchInstant(x);return n!==null&&n<=t&&t-n<=1200000&&aShareCalendarDate(n)===d;};
function prepareStrategyResearch(input,asOf){
 const t=researchInstant(asOf);
 if(t===null||!input||typeof input!=='object'||Array.isArray(input))return unknown('missing-market-context');
 const {snapshot,scores,scoreDate,scoreSource,familyCaps={}}=input,d=aShareCalendarDate(t);
 const validRecord=r=>contextVisible(r,t)&&fresh(r.asOf,t,d)&&(r.sourceTimestamp==null||fresh(r.sourceTimestamp,t,d)&&researchInstant(r.sourceTimestamp)<=researchInstant(r.asOf));
 if(!snapshot||!scores||snapshot.date!==d||scoreDate!==d||!validSource(snapshot.source)||!validSource(scoreSource)||
  !validRecord(snapshot)||!validRecord(scores)||!Array.isArray(snapshot.stocks)||snapshot.stocks.length>10000||
  !Number.isSafeInteger(snapshot.universeSize)||snapshot.universeSize<1||snapshot.universeSize>10000)return unknown('invalid-market-evidence');
 if(!familyCaps||typeof familyCaps!=='object'||Array.isArray(familyCaps)||Object.keys(familyCaps).some(k=>!families.includes(k)||typeof familyCaps[k]!=='number'||!Number.isFinite(familyCaps[k])||familyCaps[k]<0||familyCaps[k]>1))return unknown('invalid-family-caps');
 const count=new Map();
 for(const r of snapshot.stocks){const id=r?.code??r?.symbol;count.set(id,(count.get(id)||0)+1);}
 const rows=snapshot.stocks.filter(r=>{
  const id=r?.code??r?.symbol;
  return typeof id==='string'&&/^\d{6}$/.test(id)&&count.get(id)===1&&!(r.code!=null&&r.symbol!=null&&r.code!==r.symbol)&&
   contextVisible(r,t)&&r.quoteSourceConflict!==true&&r.quoteStatus!=='conflict'&&r.suspended!==true&&r.tradable!==false&&
   (r.source==null||r.source===snapshot.source)&&!(r.limitUp===true&&r.limitDown===true)&&typeof r.pctChange==='number'&&Number.isFinite(r.pctChange)&&Math.abs(r.pctChange)<=100&&
   Number.isSafeInteger(r.vendorQuoteAt)&&fresh(r.vendorQuoteAt,t,d)&&r.vendorQuoteAt<=researchInstant(snapshot.asOf)&&
   (r.sourceTimestamp==null||fresh(r.sourceTimestamp,t,d)&&researchInstant(r.sourceTimestamp)<=r.vendorQuoteAt);
 });
 if(rows.length/snapshot.universeSize<.8||rows.length>snapshot.universeSize)return unknown('fresh-unique-market-coverage-insufficient');
 const o=classifyObservedMarket({...snapshot,stocks:rows},{asOf:t,scores,scoreDate,scoreSource,minCoverage:.8});
 if(!o.usable||o.timingEvidence?.status!=='declared-aligned')return unknown(o.timingEvidence?.reason||o.reason||'market-timing-unconfirmed');
 const v=o.inputs,marketPhase=o.regime==='risk_off'?(v.sentiment<40?'sentiment-retreat':'weak'):
  v.breadth>=65&&v.trend>=60?'broad-advance':v.trend>=60&&v.breadth<52?'structural':
  v.volatility>=65&&v.trend<50?'range-reversion-research':o.regime==='trend'?'trend':'mixed-range';
 // Optional safety caps apply only to the dynamic comparison lane. Prior
 // decisions must be the immediately preceding declared exchange session.
 const policy=input.adaptivePolicy===true,adaptiveCaps=Object.fromEntries(families.map(k=>[k,1]));
 let transition={status:'unknown',from:null,to:marketPhase,reason:'previous-aligned-session-required'};
 const dates=input.tradeDates,previous=input.previousMarketEvidence,priorAt=researchInstant(previous?.decisionAt);
 if(policy&&Array.isArray(dates)&&dates.length>=2&&dates.length<=3000&&dates.at(-1)===d&&
  dates.every((x,i)=>isAShareCalendarDate(x)&&(!i||x>dates[i-1]))&&
  priorAt!==null&&priorAt<t&&aShareCalendarDate(priorAt)===dates.at(-2)){
  const old=prepareStrategyResearch({snapshot:previous.snapshot,scores:previous.scores,scoreDate:previous.scoreDate,scoreSource:previous.scoreSource},priorAt);
  if(old.status==='declared-aligned-unverified'&&old.marketSource===snapshot.source&&old.scoreSource===scoreSource){
   const recovery=['weak','sentiment-retreat'].includes(old.marketPhase)&&['broad-advance','structural','trend'].includes(marketPhase);
   transition={status:'descriptive-unverified',from:old.marketPhase,to:marketPhase,previousDate:old.date,reversalRecovery:recovery,reason:null};
  }
 }
 let policyState='disabled';
 if(policy){
  const offensive=['trend','breakout','momentum'];
  if(o.regime==='risk_off'){
   adaptiveCaps.trend=.5;adaptiveCaps.breakout=0;adaptiveCaps.momentum=0;policyState='defensive-pause';
  }else if(transition.status!=='descriptive-unverified'||transition.reversalRecovery===true||
   !['broad-advance','trend','structural'].includes(transition.from)||!['broad-advance','trend','structural'].includes(marketPhase)){
   for(const k of offensive)adaptiveCaps[k]=.5;policyState='limited-observation';
  }else policyState='two-session-research-recovery';
 }
 return freeze({status:'declared-aligned-unverified',asOf:t,date:d,marketAsOf:o.timingEvidence.marketAsOf,regime:o.regime,marketPhase,marketPhaseVerified:false,coverage:o.breadth.qualifiedObserved/snapshot.universeSize,
  transition:Object.freeze(transition),adaptiveCaps:Object.freeze(adaptiveCaps),policyState,
  marketSource:snapshot.source,scoreSource,weights:Object.freeze({...o.weights}),caps:Object.freeze(Object.fromEntries(families.map(k=>[k,Object.hasOwn(familyCaps,k)?familyCaps[k]:1]))),...flags()});
}
const clamp=v=>Math.max(0,Math.min(100,v)),round=v=>Math.round(v*100)/100;
function compareStrategyEnsemble({raw={},strategies=[],prepared}={}){
 const fail=reason=>({status:'unknown',reason,fixed:null,dynamic:null,...flags()});
 if(!contexts.has(prepared)||prepared.status!=='declared-aligned-unverified')return fail(contexts.has(prepared)?prepared.reason:'missing-prepared-context');
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(strategies)||!strategies.length||strategies.length>64)return fail('invalid-input');
 const audit=auditStrategyInputProvenance(raw),direct=Object.create(null);
 for(const field of Object.keys(audit.fields))if(audit.fields[field].status==='raw_observed')direct[field]=inspectStrategyScore(raw,field).value;
 if(!Object.hasOwn(direct,'riskScore'))return fail('missing-direct-risk');
 const entries=[],identities=new Set();
 for(const s of strategies){
  const family=s?.family||s?.name||'default',weight=s?.strategyWeight==null||s.strategyWeight===''?1:Number(s.strategyWeight);
  if(!s||!Array.isArray(s.rules)||s.rules.length>128||!families.includes(family)||!Number.isFinite(weight)||weight<0||weight>100||
   s.rules.some(r=>!r||typeof r.field!=='string'||!Number.isFinite(Number(r.weight))||Math.abs(Number(r.weight))>10000))return fail('invalid-strategy-configuration');
  const identity=strategyIdentity(s);
  // Keep the disputed pack unchanged; do not choose one version or silently
  // deduplicate it into an apparently valid experimental comparison.
  if(identities.has(identity))return fail('duplicate-strategy-identity');
  identities.add(identity);
  const missing=[...new Set(s.rules.map(r=>r.field).filter(k=>!Object.hasOwn(direct,k)))],evaluated=evaluateStrategy(direct,s);
  if(evaluated.configurationValid===false||!validMinScore(s.minScore))return fail('invalid-strategy-rules');
  const positive=new Map();
  // Preserve overlap discount even when a family is paused.
  if(!missing.length&&weight>0)
   for(const r of s.rules)if(Number(r.weight)>0&&evaluateRule(direct,r))positive.set(r.field,(positive.get(r.field)||0)+Number(r.weight));
  entries.push({name:s.name||family,family,weight,cap:prepared.caps[family],missing,evaluated,positive});
 }
 const counts=new Map();
 for(const e of entries)for(const f of e.positive.keys())counts.set(f,(counts.get(f)||0)+1);
 const rows=entries.map(e=>{
  const sum=[...e.positive.values()].reduce((a,b)=>a+b,0);
  const novelty=sum>0?[...e.positive].reduce((a,[f,v])=>a+v/counts.get(f),0)/sum:0;
  const n=e.missing.length?0:e.evaluated.minScore>0?clamp(e.evaluated.score/e.evaluated.minScore*100):clamp(e.evaluated.score);
  const status=e.weight===0||e.cap===0?'paused':e.missing.length?'missing-direct-fields':e.cap<1?'downweighted':'evaluated';
  return {name:e.name,family:e.family,weight:e.weight,status,missing:e.missing,novelty:round(novelty),
   fixed:round(n*novelty*e.cap),dynamic:round(clamp(n*prepared.weights[e.family])*novelty*e.cap*prepared.adaptiveCaps[e.family]),dynamicState:prepared.adaptiveCaps[e.family]===0?'paused':prepared.adaptiveCaps[e.family]<1?'limited':'normal',
   passed:!e.missing.length&&e.evaluated.pass&&e.weight>0&&e.cap>0&&novelty>0};
 });
 const denominator=rows.reduce((a,b)=>a+b.weight,0);
 if(!denominator)return fail('no-weighted-strategy');
 const riskPenalty=direct.riskScore*.22;
 const lane=k=>{const score=round(clamp(rows.reduce((a,r)=>a+r[k]*r.weight,0)/denominator-riskPenalty));return {score,pass:score>=45&&rows.some(r=>r.passed&&r[k]>0)};};
 return {status:'research-comparison',asOf:prepared.asOf,date:prepared.date,marketAsOf:prepared.marketAsOf,regime:prepared.regime,marketPhase:prepared.marketPhase,marketPhaseVerified:false,coverage:prepared.coverage,transition:prepared.transition,policyState:prepared.policyState,adaptiveCaps:prepared.adaptiveCaps,
  fixed:lane('fixed'),dynamic:lane('dynamic'),riskPenalty:round(riskPenalty),directObserved:audit.rawObserved,
  overlapFields:[...counts].filter(([,v])=>v>1).map(([k])=>k).sort(),strategies:rows,evidenceStatus:'declared-unverified',...flags()};
}
module.exports={prepareStrategyResearch,compareStrategyEnsemble};
