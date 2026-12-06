'use strict';
const {researchInstant}=require('../core/observed-market-timing');
const times=['observedAt','sourceTimestamp','knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'];
const declared=(e,k)=>e?.[k]!==undefined&&e[k]!==null;
// Match the original research archive's rejection vocabulary. A source may
// declare withdrawal in status, a flag, or its quality receipt; none of these
// may disappear when the market/sector context is projected into a candidate.
const flags=['retracted','withdrawn','revoked','superseded','conflict','sourceConflict','quoteSourceConflict','simulated','synthetic','mock','fixture','testSample','stale','expired','invalidated'];
const invalidationClocks=['retractedAt','withdrawnAt','revokedAt','supersededAt','invalidatedAt'];
const truth=x=>[true,1,'true','1','是'].includes(x);
// An unrecognized adverse declaration cannot qualify as evidence.
const adverse=(o,k)=>o!=null&&Object.hasOwn(o,k)&&o[k]!=null&&![false,0,'false','0','否'].includes(o[k]);
const unavailable=x=>typeof x==='string'&&/^(?:unknown|unavailable|not-requested|partial-evidence|retracted|withdrawn|revoked|superseded|conflict|stale|expired|invalidated|simulation|simulated|synthetic|mock|fixture)$/i.test(x.trim());
function declaredProblem(e){
 return (Object.hasOwn(e,'quoteSourceConflict')&&e.quoteSourceConflict!==false)||
  flags.some(k=>adverse(e,k)||adverse(e.quality,k))||unavailable(e.status)||unavailable(e.evidenceStatus)||
  unavailable(e.quality?.status)||unavailable(e.quality?.evidenceStatus)||
  ['simulation','simulated','synthetic','mock','fixture'].includes(e.mode)||
  typeof e.source==='string'&&['simulated','fixture','synthetic','mock'].includes(e.source.trim().toLowerCase())||
  e.closed===false||e.isClosed===false||e.quality?.usable===false||e.quality?.fresh===false||
  truth(e.quality?.simulated)||unavailable(e.quality)||invalidationClocks.some(k=>declared(e,k)||declared(e.quality,k))||
  typeof e.missingReason==='string'&&!!e.missingReason.trim()||Array.isArray(e.missingReasons)&&e.missingReasons.length>0;
}
// The same context feeds the breadth/sector and index-resilience projections.
// Check declared knowledge clocks in both; never repair a late receipt with
// observedAt or the current evaluation time.
function contextVisible(e,asOf){
 const cutoff=researchInstant(asOf);
 if(!e||typeof e!=='object'||Array.isArray(e)||cutoff===null)return false;
 if(declaredProblem(e))return false;
 const parsed={};
 for(const key of times){
  if(!declared(e,key))continue;
  const value=researchInstant(e[key]);
  if(value===null||value>cutoff)return false;
  parsed[key]=value;
 }
 const ordered=(a,b)=>parsed[a]===undefined||parsed[b]===undefined||parsed[a]<=parsed[b];
 for(const key of ['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'])
  if(!ordered('observedAt',key)||!ordered('sourceTimestamp',key))return false;
 for(const key of ['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt'])
  if(!ordered(key,'recordedAt'))return false;
 return ordered('sourceTimestamp','observedAt');
}
function contextReference(e,status){
 if(!e||typeof e!=='object'||Array.isArray(e))return null;
 const reference={source:typeof e.source==='string'?e.source.slice(0,120):null,
  tradeDate:typeof e.tradeDate==='string'?e.tradeDate.slice(0,10):null,
  status:unavailable(e.status)?e.status:status,
  ...Object.fromEntries(times.map(key=>[key,declared(e,key)?researchInstant(e[key]):null]))};
 for(const key of [...flags,...invalidationClocks,'evidenceStatus','mode','closed','isClosed','quality','missingReason','missingReasons'])
  if(declared(e,key)||key==='quoteSourceConflict'&&Object.hasOwn(e,key))reference[key]=structuredClone(e[key]);
 return reference;
}
// Freshness is measured from the original source clock when supplied.
// The observation clock is not allowed to make an old source current.
function contextFresh(e,{asOf,tradeDate,maxAgeMs=1200000}={}){
 if(!contextVisible(e,asOf)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1||maxAgeMs>86400000)return false;
 const cutoff=researchInstant(asOf),observed=researchInstant(e.observedAt);
 const source=declared(e,'sourceTimestamp')?researchInstant(e.sourceTimestamp):observed;
 const onDay=t=>t!==null&&new Date(t+8*3600000).toISOString().slice(0,10)===tradeDate;
 return onDay(cutoff)&&onDay(observed)&&onDay(source)&&cutoff-observed<=maxAgeMs&&cutoff-source<=maxAgeMs;
}

// Optional strict daily-bar research uses ALL declared knowledge clocks. A
// valid earlier alias must not obscure a late receipt or unfinished bar.
function closedResearchBarClock(bar,asOf){
 if(!contextVisible(bar,asOf)||bar.complete===false||
  !(bar.closed===true||bar.isClosed===true||bar.complete===true)||
  typeof bar.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(bar.date))return null;
 const midnight=Date.parse(bar.date+'T00:00:00Z');
 if(!Number.isFinite(midnight)||new Date(midnight).toISOString().slice(0,10)!==bar.date)return null;
 const close=Date.parse(bar.date+'T15:00:00+08:00');
 const receiptKeys=['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'];
 const receipts=receiptKeys.filter(k=>declared(bar,k)).map(k=>researchInstant(bar[k]));
 if(!receipts.length||receipts.some(v=>v===null||v<close))return null;
 const original=['sourceTimestamp','observedAt'].filter(k=>declared(bar,k)).map(k=>researchInstant(bar[k]));
 if(original.some(v=>v===null||v<close))return null;
 return Math.max(...receipts,...original);
}
module.exports={contextVisible,contextReference,contextFresh,closedResearchBarClock};
