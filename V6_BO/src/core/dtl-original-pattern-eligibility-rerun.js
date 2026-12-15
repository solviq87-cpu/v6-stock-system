'use strict';

// Original 32.j / 80.p. One caller-frozen plan per private receipt. A pattern
// match alone never creates a plan, a strategy signal, or an execution.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const {canonical}=require('./research-workspace-store');
const {researchInstant}=require('./observed-market-timing');
const {aShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {readResearchCalendar}=require('./research-calendar-source');
const {createTradingCalendar}=require('./trading-calendar');
const {verifyPlanIntegrity,validateSignal,validateParticipationSettings,inspectParticipationConfirmation,RULE_VERSION}=require('./participation-plan');
const {quoteUseEligibility}=require('./quote-observation-view');
const {replayParticipationPlan}=require('./participation-plan-replay');
const sha=text=>createHash('sha256').update(text).digest('hex');
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const label=x=>typeof x==='string'&&x.trim()===x&&x.length>0;
const instant=t=>Number.isSafeInteger(t)&&researchInstant(t)!==null;
const ordered=(...ts)=>ts.every((t,i)=>instant(t)&&(!i||ts[i-1]<=t));
const exact=(row,fields)=>object(row)&&Object.keys(row).every(k=>fields.includes(k));
const on=(day,time)=>Date.parse(day+'T'+time+':00+08:00');
const raw=basis=>['raw','none','unadjusted'].includes(basis);
const files=['signal','plan','rules','fees','market'];
const badFlags=['conflict','sourceConflict','quoteSourceConflict','retracted','revoked','withdrawn','invalidated',
 'superseded','synthetic','mock','simulated','fixture','stale','expired','partial','corporateAction'];
function veto(value){
 if(value===null||typeof value!=='object')return false;
 if(badFlags.some(k=>Object.hasOwn(value,k)&&value[k]!==false)||
  ['retractedAt','revokedAt','withdrawnAt','invalidatedAt','supersededAt'].some(k=>value[k]!=null)||
  ['invalid','conflict','retracted','revoked','withdrawn','unknown','partial','unavailable','superseded'].includes(value.status))return true;
 return Object.values(value).some(veto);
}
// Retained plan metadata is not entirely covered by the plan terms hash.
function availableBy(row,cutoff){
 if(!row||typeof row!=='object')return true;
 const clocks=['knownAt','recordedAt','receivedAt','firstKnownAt','availableAt','dataAt','sourceTimestamp','quoteAt','observedAt'];
 return clocks.every(k=>row[k]==null||ordered(researchInstant(row[k]),cutoff))&&
  Object.values(row).every(x=>availableBy(x,cutoff));
}
function unpack(inputs){
 if(!exact(inputs,files))return null;
 const data={},hashes={};
 for(const key of files){
  const part=inputs[key];
  if(!exact(part,['text','sha256'])||!label(part.sha256)||typeof part.text!=='string'||
   Buffer.from(part.text).toString('utf8')!==part.text||sha(part.text)!==part.sha256)return null;
  const body=canonical(JSON.parse(part.text));
  if(!object(body)||veto(body))return null;
  hashes[key]=part.sha256;data[key]=body;
 }
 return {...data,hashes};
}

// Use only the original subbranch identity in the plan's sealed evidence.
// A same-day external label, an aggregate strategy verdict or a caller's
// annotation next to the sealed plan cannot supply this binding.
function boundPatterns(signal,formation){
 const {PATTERNS}=require('./radar-pattern-execution');
 const rows=signal.evidence.filter(e=>Object.hasOwn(e,'pattern'));
 if(!rows.length||new Set(rows.map(e=>e.pattern.id)).size!==rows.length)return null;
 for(const e of rows){
  const p=e.pattern;
  if(!exact(e,['code','source','tradeDate','dataAt','availableAt','recordedAt','pattern'])||
   e.code!==signal.code||e.tradeDate!==formation||aShareCalendarDate(e.dataAt)!==formation||
   !ordered(e.dataAt,e.availableAt,e.recordedAt,signal.dataAt)||
   !assessDailyBarFinality(formation,{observedAt:e.availableAt,now:signal.dataAt}).usable||
   !PATTERNS.some(x=>equal(p,{id:x.id,version:x.version,kind:x.kind,status:'pass',reason:null})))return null;
 }
 return rows.map(e=>e.pattern);
}

function planMatches({plan,signal,fees,rules},receipt){
 const calc=plan.calculationEvidence,context=calc?.market;
 if(!verifyPlanIntegrity(plan)||plan.ruleVersion!==RULE_VERSION||calc?.ruleVersion!==RULE_VERSION||
  !availableBy(plan,plan.createdAt)||!availableBy(signal,signal.dataAt)||
  plan.symbol!==undefined&&plan.symbol!==plan.code||!label(plan.planId)||!Number.isSafeInteger(plan.planVersion)||plan.planVersion<1||
  !ordered(signal.dataAt,plan.createdAt,receipt.knownAt)||plan.createdAt>=signal.expiresAt||
  plan.evaluatedAt!==plan.createdAt||!Array.isArray(plan.missing)||plan.missing.length||
  !equal(signal,plan.signal)||!validateSignal(signal,{now:plan.createdAt}).valid||
  !['code','signalId','signalVersion','strategyId','strategyVersion','expiresAt','dataAt','horizon'].every(k=>equal(plan[k],signal[k]))||
  !equal(plan.supportEvidence,signal.evidence)||!raw(calc.priceBasis)||calc.cutoff!==signal.dataAt||
  !label(context?.source)||!ordered(context.dataAt,context.availableAt,signal.dataAt)||
  (context.environmentBasis??context.regime)!==receipt.environmentBasis)return false;
 if(!equal(fees,plan.costAssumptions)||!equal(fees,plan.parameterSnapshot?.costAssumptions)||
  !ordered(researchInstant(fees.feePolicy?.knownAt),researchInstant(fees.knownAt),signal.dataAt))return false;
 validateParticipationSettings(plan.parameterSnapshot);
 // The replay model, position size and conventions are supplied by the
 // original decision owner. Never infer them from a pattern or fee reference.
 return exact(rules,['source','code','signalId','signalVersion','planId','planVersion','termsHash','knownAt','recordedAt','assumptions'])&&
  label(rules.source)&&ordered(rules.knownAt,rules.recordedAt,plan.createdAt)&&
  ['code','signalId','signalVersion','planId','planVersion','termsHash'].every(k=>rules[k]===plan[k])&&
  exact(rules.assumptions,['executionModel','sameBarPolicy','settlementDays','quantity','maxParticipationRate'])&&
  rules.assumptions.settlementDays===1;
}

function matchesObservation(o,plan,market,calendar){
 if(!exact(o,['quote','confirmation','observedAt']))return false;
 const {quote:q,confirmation:c,observedAt:t}=o;
 if(!exact(q,['code','symbol','quoteAt','receivedAt','price','open','canTrade','canNotify','quoteSource'])||
  !exact(c,['code','symbol','signalId','signalVersion','source','dataAt','availableAt','values'])||
  q.code!==plan.code||q.quoteSource!==market.source||!Number.isFinite(q.price)||q.price<=0||
  [q.symbol,c.code,c.symbol].some(x=>x!==undefined&&x!==plan.code)||!label(c.source)||
  c.signalId!==plan.signalId||c.signalVersion!==plan.signalVersion||!object(c.values)||
  !ordered(plan.createdAt,t,market.knownAt)||!ordered(plan.dataAt,c.dataAt,c.availableAt,t)||
  !ordered(c.dataAt,q.quoteAt,q.receivedAt,t)||!calendar.isOpen(aShareCalendarDate(t)))return false;
 // False is an observed rejection. An absent condition or stale quote
 // cannot supply a non-fill. Keep the original confirmation and quote gates.
 const required=plan.entry.mode==='pullback'?['supportHeld','reboundConfirmed']:['breakoutHeld','volumeConfirmed'];
 return t<market.bars.at(-1).openAt&&quoteUseEligibility(q,t).missingReason===null&&
  inspectParticipationConfirmation(plan,c,q,t).observedAt===c.dataAt&&
  required.every(k=>typeof c.values[k]==='boolean')&&
  plan.signal.confirmation.conditions.every(k=>typeof c.values[k.field]===typeof k.value);
}

function marketMatches({market:m,plan,fees},r,calendar){
 if(!exact(m,['source','datasetId','code','knownAt','recordedAt','environmentBasis','bars','confirmations'])||
  !['source','datasetId','environmentBasis','knownAt','recordedAt'].every(k=>m[k]===r[k])||m.code!==plan.code||
  !Array.isArray(m.bars)||!m.bars.length||!Array.isArray(m.confirmations)||!m.confirmations.length||
  !m.confirmations.every(o=>matchesObservation(o,plan,m,calendar)))return false;
 const days=m.bars.map(b=>b.date);
 calendar.assertDates(days);
 // Daily input starts at the first session opening after the plan.
 const created=aShareCalendarDate(plan.createdAt);
 const first=calendar.isOpen(created)&&plan.createdAt<on(created,'09:30')?created:calendar.next(created);
 if(days[0]!==first||days.at(-1)!==r.coverageEnd||
  fees.feePolicy.effectiveFrom!==undefined&&fees.feePolicy.effectiveFrom>first)return false;
 return m.bars.every((b,i)=>
  exact(b,['code','source','datasetId','date','openAt','closeAt','availableAt','recordedAt','priceBasis',
   'open','high','low','close','volume','volumeUnit','complete','suspended','tradable','limitUp','limitDown','isST'])&&
  b.code===m.code&&b.source===m.source&&b.datasetId===m.datasetId&&raw(b.priceBasis)&&
  b.openAt===on(b.date,'09:30')&&b.closeAt===on(b.date,'15:00')&&
  ordered(b.closeAt,b.availableAt,b.recordedAt,m.knownAt)&&
  (!m.bars[i+1]||b.recordedAt<m.bars[i+1].openAt)&&
  assessDailyBarFinality(b.date,{observedAt:b.availableAt,now:m.knownAt}).usable&&
  b.complete===true&&b.volumeUnit==='shares'&&Number.isFinite(b.volume)&&b.volume>=0&&
  ['suspended','tradable','limitUp','limitDown','isST'].every(k=>typeof b[k]==='boolean')&&
  !(b.limitUp&&b.limitDown)&&!(b.suspended&&b.tradable));
}

function dailyEligibilityProjection(payload,receipt,asOf){
 try{
  if(!exact(payload,['inputs'])||!exact(receipt,['source','datasetId','environmentBasis','coverageStart','coverageEnd',
   'knownAt','recordedAt','denominator','observedCount','receiptHash'])||
   ![receipt.source,receipt.datasetId,receipt.environmentBasis].every(label)||
   !ordered(receipt.knownAt,receipt.recordedAt,asOf)||receipt.denominator!==1||receipt.observedCount!==1)return null;
  const data=unpack(payload.inputs);
  if(!data||data.hashes.plan!==receipt.receiptHash||!planMatches(data,receipt))return null;
  const {signal,plan,rules,market,hashes}=data;
  const patterns=boundPatterns(signal,receipt.coverageStart);
  if(!patterns)return null;
  const schedule=readResearchCalendar({asOf:plan.createdAt,symbol:plan.code});
  if(schedule.status!=='available')return null;
  const calendar=createTradingCalendar(schedule.calendar);
  if(!calendar.isOpen(receipt.coverageStart)||!marketMatches(data,receipt,calendar))return null;
  const replay=replayParticipationPlan({plan,bars:market.bars,confirmations:market.confirmations,
   assumptions:{...rules.assumptions,calendar},asOf});
  if(replay.actualExecutionClaim!==false||replay.canTrade!==false||
   (replay.status==='hypothetical-closed'?![replay.netPnl,replay.grossPnl,replay.totalCosts].every(Number.isFinite):replay.netPnl!==null))return null;
  return {count:1,projection:{status:replay.status,patterns,hashes,calendarSha256:schedule.metadata.sha256,
   environmentBasis:receipt.environmentBasis,formationDay:receipt.coverageStart,termsHash:plan.termsHash,
   replay,researchOnly:true,canTrade:false,canNotify:false,actualExecutionClaim:false,acceptanceClaimed:false}};
 }catch{return null;}
}
module.exports={dailyEligibilityProjection};
