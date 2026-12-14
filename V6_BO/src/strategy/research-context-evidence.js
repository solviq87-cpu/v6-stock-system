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
 // An explicit invalid bound must not disappear into a legacy absent field.
 for(const key of ['effectiveFrom','effectiveTo'])if(declared(e,key))
  reference[key]=researchInstant(e[key])??'invalid';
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

// Membership is a separate point-in-time declaration, not a price observation.
// Legacy score-only / hash-only context remains explicitly unverified; any
// supplied member alias, count, hash or interval must agree before supporting
// a stock. A receipt never certifies the publisher or grants trading rights.
// Use both the original constituent receipt and any separately bound market
// frame. A frame is not permission to move the constituent observation clock.
function sectorMembershipWindow(e,{asOf,observedAt=e?.observedAt}={}){
 const cutoff=researchInstant(asOf),at=researchInstant(observedAt),receiptAt=researchInstant(e?.observedAt);
 const sourceAt=declared(e,'sourceTimestamp')?researchInstant(e.sourceTimestamp):receiptAt;
 if(!e||typeof e!=='object'||Array.isArray(e)||[cutoff,at,receiptAt,sourceAt].some(t=>t===null)||
    receiptAt>cutoff||at>cutoff||sourceAt>receiptAt||declared(e,'sourceTimestamp')&&sourceAt>at)return {valid:false,reason:'membership-observation-unavailable'};
 const from=declared(e,'effectiveFrom')?researchInstant(e.effectiveFrom):null;
 const to=declared(e,'effectiveTo')?researchInstant(e.effectiveTo):null;
 if(declared(e,'effectiveFrom')&&from===null||declared(e,'effectiveTo')&&to===null||
    from!==null&&from>Math.min(sourceAt,at)||to!==null&&to<=cutoff||from!==null&&to!==null&&from>=to)
  return {valid:false,reason:'membership-not-effective-at-observation'};
 return {valid:true,effectiveFrom:from,effectiveTo:to};
}

function sectorMembershipEvidence(e,{symbol,asOf,observedAt=e?.observedAt,minMembers=1}={}){
 const invalid=reason=>({valid:false,status:'invalid',reason,members:null,memberCount:null,memberSetHash:null,effectiveFrom:null,effectiveTo:null,providerVerified:false});
 const window=sectorMembershipWindow(e,{asOf,observedAt});
 if(!window.valid)return invalid(window.reason);
 if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol))return invalid('membership-observation-unavailable');
 const {effectiveFrom:from,effectiveTo:to}=window;
 const aliases=['members','memberCodes','securities'].filter(k=>declared(e,k));
 let members=null,memberSetHash=null;
 if(aliases.length){
  for(const k of aliases){
   const a=e[k];if(!Array.isArray(a)||a.length<minMembers||a.length>10000||
      Array.from(a).some(x=>typeof x!=='string'||!/^\d{6}$/.test(x))||new Set(a).size!==a.length||!a.includes(symbol))
    return invalid('membership-list-invalid-or-stock-absent');
  }
  members=e[aliases[0]];
  const set=new Set(members);
  if(aliases.some(k=>e[k].length!==set.size||e[k].some(x=>!set.has(x))))return invalid('membership-alias-conflict');
  if(declared(e,'memberCount')&&e.memberCount!==members.length)return invalid('membership-count-conflict');
  // The original sector-breadth bridge seals the sorted raw constituent list.
  if(declared(e,'memberSetHash')){
   memberSetHash=require('node:crypto').createHash('sha256').update(JSON.stringify([...members].sort())).digest('hex');
   if(e.memberSetHash!==memberSetHash)return invalid('membership-hash-conflict');
  }
 }else if(declared(e,'memberSetHash')&&(typeof e.memberSetHash!=='string'||!/^[a-f0-9]{64}$/.test(e.memberSetHash)))
  return invalid('membership-hash-invalid');
 if(declared(e,'memberCount')&&(!Number.isSafeInteger(e.memberCount)||e.memberCount<1||e.memberCount>10000))
  return invalid('membership-count-invalid');
 const status=members?(from!==null&&to!==null?'declared-member-effective-unverified':'declared-member-time-unknown'):'membership-unknown';
 return {valid:true,status,reason:null,members,memberCount:members?.length??null,memberSetHash,
  effectiveFrom:from,effectiveTo:to,providerVerified:false};
}

module.exports={researchDeclarationProblem:declaredProblem,contextVisible,contextReference,contextFresh,closedResearchBarClock,sectorMembershipEvidence,sectorMembershipWindow};
