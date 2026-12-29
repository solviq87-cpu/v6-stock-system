'use strict';
/**
 * Lineage control ②: per-stock quote identity and coverage audit, research only.
 * Reuses the validated registry snapshot in ./data-source-lineage. This module
 * does not fetch quotes, does not schedule anything and keeps no registry copy,
 * so it is not a second market/scheduling/data base. Absence is explicit
 * (unknown / stale / legal-close / true-zero), never filled with zero.
 */
const {resolveEvidenceUpstream,sourceLineage}=require('./data-source-lineage');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {researchInstant}=require('./observed-market-timing');
const {readResearchCalendar,symbolExchange}=require('./research-calendar-source');
const {isPublicAshareSymbol}=require('./public-stock-history');
// The official 2026-12-02 roster includes 302132 (ChiNext). Limit this
// evidence to coverage accounting. It grants no trading or history access
// and does not establish membership of any neighbouring 302xxx issue.
const coverageSymbol=s=>isPublicAshareSymbol(s)||s==='302132';
const ABSENCE_STATES=new Set(['unknown','stale','legal-close','true-zero']);
// WB07: identity vocabulary is closed. A caller cannot invent a unit or
// adjustment label; mixed legal values still surface as batch MIX conflicts.
const UNIT_VALUES=new Set(['CNY','HKD','CNY/share/ratio']);
const ADJUST_VALUES=new Set(['none','unadjusted','qfq','hfq']);
const IDENTITY_FIELDS=['symbol','sourceId','originClock','receivedAt','firstKnownAt',
 'tradingDay','batchId','unit','adjust'];
// Per-operation calendar cache: no cross-request stale calendar and no per-row
// repeated file reads. The query cutoff remains the row's actual firstKnownAt.
function createQuoteEvidenceContext(){return {calendars:new Map()};}
function calendarSession(row,context){
 const exchange=symbolExchange(row.symbol);if(!exchange)return null;
 const ctx=context&&context.calendars instanceof Map?context:createQuoteEvidenceContext();
 const key=exchange+'|'+row.firstKnownAt;
 if(!ctx.calendars.has(key)){
  // Bound pathological batches without changing the fail-closed result.
  if(ctx.calendars.size>=32)ctx.calendars.delete(ctx.calendars.keys().next().value);
  ctx.calendars.set(key,readResearchCalendar({asOf:row.firstKnownAt,symbol:row.symbol}));
 }
 const calendar=ctx.calendars.get(key);
 if(calendar.status!=='available'||calendar.calendar?.exchange!==exchange||
  !calendar.tradeDates.includes(row.tradingDay))return null;
 return {exchange,calendarSha256:calendar.metadata.sha256};
}
function quoteIdentity(row,context){
 if(!row||typeof row!=='object')return null;
 for(const k of IDENTITY_FIELDS){
  if(typeof row[k]!=='string'||!row[k].trim()||row[k]!==row[k].trim())return null;
 }
 if(!coverageSymbol(row.symbol)||!isAShareCalendarDate(row.tradingDay))return null;
 if(!UNIT_VALUES.has(row.unit)||!ADJUST_VALUES.has(row.adjust))return null;
 const originAt=researchInstant(row.originClock),receivedAt=researchInstant(row.receivedAt),firstKnownAt=researchInstant(row.firstKnownAt);
 if(![originAt,receivedAt,firstKnownAt].every(Number.isFinite)||originAt>receivedAt||receivedAt>firstKnownAt)
  return null;
 try{if(aShareCalendarDate(originAt)!==row.tradingDay)return null;}catch{return null;}
 const session=calendarSession(row,context);if(!session)return null;
 const state=row.state==='observed'?'observed':ABSENCE_STATES.has(row.state)?row.state:null;
 if(state===null)return null;
 const price=row.price;
 // A zero-CNY quote is not an executed market price. A legal true-zero state
 // remains explicit and must not smuggle a numeric zero into the observed set.
 if(state==='observed'&&(typeof price!=='number'||!Number.isFinite(price)||price<=0))return null;
 if(state!=='observed'&&price!==undefined&&price!==null)return null;
 // resolveEvidenceUpstream starts with requireCatalogue() on this same
 // immutable registry. Do not rebuild the full access/class histogram for
 // each security in the normalization and coverage passes.
 const evidence=resolveEvidenceUpstream(row.sourceId);
 // MD08: an unregistered route and a registered multi-upstream wrapper are
 // different diagnoses. Both stay unresolved; only the registry decides which.
 const sourceKnown=sourceLineage(row.sourceId)?.known===true;
 return Object.freeze({symbol:row.symbol,exchange:session.exchange,calendarSha256:session.calendarSha256,
  batchId:row.batchId,tradingDay:row.tradingDay,
  sourceId:row.sourceId,upstreamGroup:evidence.ok?evidence.group:null,
  upstreamKnown:evidence.ok,sourceKnown,originClock:row.originClock,receivedAt:row.receivedAt,
  firstKnownAt:row.firstKnownAt,unit:row.unit,adjust:row.adjust,state,
  price:state==='observed'?price:null,imputed:false,
  verifiedIndependent:false,canTrade:false});
}
function auditQuoteCoverage(input){
 const empty=Object.freeze({schemaVersion:1,denominatorKnown:false,denominator:null,
  rosterBound:false,covered:0,missing:null,invalid:0,outsideRoster:0,unknownSources:0,
  unresolvedUpstreams:0,duplicates:0,crossSourceAgreements:0,conflicts:Object.freeze([]),states:Object.freeze({}),
  primaryFailure:false,undispatched:false,complete:false,
  reason:'UNKNOWN_DENOMINATOR',imputed:false,canTrade:false});
 if(!input||typeof input!=='object')return empty;
 const d=input.denominator;
 if(!Number.isInteger(d)||d<=0)return empty;
 const supplied=input.roster instanceof Set?[...input.roster]:Array.isArray(input.roster)?input.roster:null;
 const rosterValid=supplied!==null&&supplied.length===d&&new Set(supplied).size===d&&
  supplied.every(coverageSymbol);
 if(supplied!==null&&!rosterValid)return Object.freeze({...empty,denominatorKnown:true,denominator:d,
  missing:null,reason:'INVALID_ROSTER'});
 const roster=rosterValid?new Set(supplied):null,rows=Array.isArray(input.rows)?input.rows:[];
 const context=input.context&&input.context.calendars instanceof Map?input.context:createQuoteEvidenceContext();
 const identities=[],conflicts=[],states={};
 let invalid=0,outsideRoster=0,unknownSources=0,unresolvedUpstreams=0,duplicates=0,crossSourceAgreements=0,outOfScope=0;
 const byKey=new Map(),batches=new Set(),days=new Set();
 for(const raw of rows){
  const id=quoteIdentity(raw,context);
  if(!id){invalid++;continue;}
  if(roster&&!roster.has(id.symbol)){outsideRoster++;continue;}
  if(input.batchId!==undefined&&id.batchId!==input.batchId||
     input.tradingDay!==undefined&&id.tradingDay!==input.tradingDay){outOfScope++;continue;}
  identities.push(id);batches.add(id.batchId);days.add(id.tradingDay);
  if(!id.upstreamKnown){if(id.sourceKnown)unresolvedUpstreams++;else unknownSources++;}
  states[id.state]=(states[id.state]||0)+1;
  const key=id.symbol+'|'+id.batchId+'|'+id.tradingDay,priors=byKey.get(key)||[];
  for(const prior of priors){
   const samePrice=prior.price===id.price;
   const sameObservation=prior.originClock===id.originClock&&prior.unit===id.unit&&
    prior.adjust===id.adjust&&prior.state===id.state;
   if(!samePrice)conflicts.push({key,reason:'PRICE_CONFLICT'});
   else if(!sameObservation)conflicts.push({key,reason:'OBSERVATION_IDENTITY_CONFLICT'});
   else if(prior.sourceId===id.sourceId||
   (prior.upstreamGroup!==null&&prior.upstreamGroup===id.upstreamGroup))duplicates++;
  }
  byKey.set(key,[...priors,id]);
 }
 // Only observed prices can corroborate one another. Give each registered
 // upstream at most one vote per stock, batch and day, regardless of aliases.
 for(const observations of byKey.values()){
  if(observations.length<2)continue;
  const votes=new Map(),counts=new Map();
  for(const row of observations){
   if(!row.upstreamKnown)continue;
   const group=row.upstreamGroup;
   const tick=row.state==='observed'?JSON.stringify([row.originClock,row.unit,row.adjust,row.price]):null;
   votes.set(group,votes.has(group)&&votes.get(group)!==tick?null:tick);
  }
  for(const tick of votes.values())if(tick!==null){
   const prior=counts.get(tick)||0;
   crossSourceAgreements+=prior;counts.set(tick,prior+1);
  }
 }
 const covered=new Set(identities.filter(x=>x.state==='observed'&&x.upstreamKnown).map(x=>x.symbol)).size;
 const dispatch=Array.isArray(input.dispatchLog)?input.dispatchLog:[];
 const primary=typeof input.primarySourceId==='string'?input.primarySourceId:null;
 const primaryRows=primary?dispatch.filter(x=>x&&x.sourceId===primary):[];
 const primaryFailure=primaryRows.some(x=>x.status==='failed');
 const undispatched=primary!==null&&primaryRows.length===0;
 const missing=Math.max(0,d-covered);
 const reason=invalid>0?'INVALID_IDENTITY':outsideRoster>0?'OUTSIDE_ROSTER':outOfScope>0?'BATCH_OR_DAY_MISMATCH':
  unknownSources>0?'UNKNOWN_SOURCE':unresolvedUpstreams>0?'UNRESOLVED_UPSTREAM':covered>d?'COVERAGE_EXCEEDS_DENOMINATOR':
  conflicts.length>0?'SOURCE_CONFLICT':duplicates>0?'DUPLICATE_SOURCE_ROW':
  batches.size>1?'BATCH_MIX':days.size>1?'TRADING_DAY_MIX':
  primaryFailure?'PRIMARY_SOURCE_FAILURE':undispatched?'PRIMARY_NOT_DISPATCHED':
  !rosterValid?'ROSTER_REQUIRED':missing>0?'INCOMPLETE_COVERAGE':null;
 return Object.freeze({schemaVersion:1,denominatorKnown:true,denominator:d,rosterBound:rosterValid,
  covered,missing,invalid,outsideRoster,unknownSources,unresolvedUpstreams,duplicates,crossSourceAgreements,
  batchCount:batches.size,tradingDayCount:days.size,conflicts:Object.freeze(conflicts),states:Object.freeze(states),
  primaryFailure,undispatched,complete:reason===null&&rosterValid&&covered===d&&batches.size===1&&days.size===1,reason,
  imputed:false,canTrade:false});
}
module.exports={quoteIdentity,auditQuoteCoverage,createQuoteEvidenceContext};
