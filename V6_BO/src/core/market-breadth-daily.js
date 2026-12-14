'use strict';
/**
 * Research-grade daily breadth accumulation (DTL original 09.c-f/k/s, 30.b).
 *
 * The existing explicit-capture snapshot (e.g. eastmoney-market-snapshot) and
 * its consumer analyzeMarketBreadth describe ONE dated cross-section; nothing
 * accumulated those cross-sections day by day, so breadth recovery order
 * (30.b) and multi-day breadth/risk review (09.c-f/k/s) had no honest input.
 * This module is that missing projection + reader only:
 *  - it reuses analyzeMarketBreadth verbatim for every count/score (no second
 *    breadth formula, no lowered coverage gate);
 *  - a missing day is `unknown` with null metrics, never forward-filled;
 *  - limit-up/down counts are null unless EVERY observed row carries an
 *    explicit boolean flag (the eastmoney capture carries none and must not
 *    be read as "zero limit-ups");
 *  - same-date captures with different identity digests conflict to unknown
 *    instead of silently picking a winner; identical repeats are idempotent;
 *  - no scheduler and no fetching: the caller supplies explicit captures /
 *    expected trading dates; with a storeRoot the tracker persists each
 *    projected day (and noted gap) into the original private research
 *    journal (research-workspace-store hash chain) so accumulation survives
 *    restart, and reloads + revalidates it on construction.
 * Research only: canTrade/canNotify are always false and a projected day
 * never upgrades the snapshot's own decisionUsable verdict.
 */
const {createHash}=require('node:crypto');
const {analyzeMarketBreadth}=require('./market-breadth');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const SCHEMA='market-breadth-daily/v1';
const MAX_DAYS=1000;
const CODE=/^\d{6}$/;
// Key-order-independent digest: the private journal canonicalizes (sorts)
// keys on write, so a record digest over insertion-ordered JSON would fail
// its own validation after a restart round-trip.
const stable=value=>Array.isArray(value)?value.map(stable):
 value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort()
  .filter(k=>value[k]!==undefined).map(k=>[k,stable(value[k])])):value;
const digestOf=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const isRecord=x=>x&&typeof x==='object'&&!Array.isArray(x);

// Mirror of analyzeMarketBreadth's observed-row predicate (valid code,
// first-seen dedup, comparable return). Kept in lockstep so flag coverage and
// the identity digest describe exactly the rows the counts describe.
function observedRows(snapshot){
 const seen=new Set(),rows=[];
 for(const stock of Array.isArray(snapshot?.stocks)?snapshot.stocks:[]){
  const code=String(stock?.code??stock?.symbol??'');
  const change=stock?.pctChange;
  if(!CODE.test(code)||seen.has(code))continue;
  if(typeof change!=='number'||!Number.isFinite(change)||change<-100||change>100||stock.suspended===true||stock.tradable===false)continue;
  if(['synthetic','simulated','mock','fixture','testSample','sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>stock[k]!==undefined&&stock[k]!==false))continue;
  seen.add(code);rows.push({code,stock});
 }
 return rows;
}
function instantOf(value){
 if(Number.isSafeInteger(value)&&value>0)return value;
 if(typeof value==='string'&&value.trim()){const t=Date.parse(value);if(Number.isSafeInteger(t)&&t>0)return t;}
 return null;
}
const NULL_METRICS={observed:null,universeSize:null,coverage:null,invalid:null,up:null,down:null,flat:null,
 breadthScore:null,advanceDeclineRatio:null,limitUp:null,limitDown:null,limitUpFlagObserved:null,
 limitDownFlagObserved:null,observedAmount:null,amountObserved:null,amountMissing:null,
 qualifiedObserved:null,decisionCoverage:null,decisionBreadthScore:null,decisionUsable:false};
function seal(record){
 const {recordDigest,...core}=record;
 return {...core,recordDigest:digestOf(core)};
}
function unknownDay({date=null,source=null,reason,knownAt=null,digest=null,extra={}}){
 return seal({schemaVersion:SCHEMA,date,source,status:'unknown',reason,...NULL_METRICS,
  knownAt:knownAt?new Date(knownAt).toISOString():null,
  firstKnownStatus:knownAt?'known':'unknown',digest,forwardFilled:false,
  researchOnly:true,canTrade:false,canNotify:false,...extra});
}

/** Project one explicit capture snapshot into one dated breadth record. */
function projectBreadthDay(snapshot,options={}){
 if(!isRecord(snapshot))return unknownDay({reason:'snapshot-not-an-object'});
 const date=isAShareCalendarDate(snapshot.date)?snapshot.date:null;
 const source=typeof snapshot.source==='string'&&snapshot.source.trim()?snapshot.source:null;
 const knownAt=instantOf(snapshot.retrievedAt);
 const startedAt=instantOf(snapshot.startedAt);
 const rows=observedRows(snapshot);
 const digest=digestOf({date,source,universeSize:snapshot.universeSize??null,
  rows:rows.map(({code,stock})=>[code,stock.pctChange,
   typeof stock.limitUp==='boolean'?stock.limitUp:null,
   typeof stock.limitDown==='boolean'?stock.limitDown:null,
   typeof stock.amount==='number'&&Number.isFinite(stock.amount)?stock.amount:null,
   Number.isSafeInteger(stock.vendorQuoteAt)?stock.vendorQuoteAt:null,
   stock.suspended===true,stock.tradable===false,
   ['synthetic','simulated','sourceConflict','quoteSourceConflict','conflict','retracted'].some(k=>stock[k]!==undefined&&stock[k]!==false)])
   .sort((a,b)=>a[0]<b[0]?-1:1)});
 // Time errors are unknown, never repaired: capture finished before it
 // started, finished before the snapshot's own market date, or (point-in-time
 // read) only became known after the caller's cutoff.
 if(knownAt&&startedAt&&knownAt<startedAt)
  return unknownDay({date,source,reason:'capture-clock-reversed',knownAt,digest});
 if(knownAt&&date&&aShareCalendarDate(knownAt)<date)
  return unknownDay({date,source,reason:'capture-known-before-market-date',knownAt,digest});
 const cutoff=options.asOf===undefined?null:instantOf(options.asOf);
 if(options.asOf!==undefined&&cutoff===null)throw Error('asOf须为有效时点');
 if(knownAt&&cutoff&&knownAt>cutoff)
  return unknownDay({date,source,reason:'capture-not-known-at-cutoff',knownAt,digest});
 const breadth=analyzeMarketBreadth(snapshot,
  {asOf:cutoff??knownAt??Date.now(),minCoverage:options.minCoverage});
 if(!breadth.usable)
  return unknownDay({date,source,reason:breadth.reason||'breadth-unusable',knownAt,digest});
 // Limit structure only from explicit flags on every observed row; a partial
 // flag set would understate the count, so it stays null with its coverage.
 const flagCount=key=>rows.filter(({stock})=>typeof stock[key]==='boolean').length;
 const limitUpFlagObserved=flagCount('limitUp'),limitDownFlagObserved=flagCount('limitDown');
 const flagConflict=rows.some(({stock})=>stock.limitUp===true&&stock.limitDown===true);
 const limitCount=(key,observedFlags)=>!flagConflict&&observedFlags===rows.length&&rows.length>0
  ?rows.filter(({stock})=>stock[key]===true).length:null;
 return seal({schemaVersion:SCHEMA,date:breadth.date,source:breadth.source,status:'observed',reason:null,
  observed:breadth.observed,universeSize:breadth.universeSize,coverage:breadth.coverage,invalid:breadth.invalid,
  up:breadth.up,down:breadth.down,flat:breadth.flat,breadthScore:breadth.breadthScore,
  advanceDeclineRatio:breadth.advanceDeclineRatio,
  limitUp:limitCount('limitUp',limitUpFlagObserved),limitDown:limitCount('limitDown',limitDownFlagObserved),
  limitUpFlagObserved,limitDownFlagObserved,
  ...(flagConflict?{limitFlagConflict:true}:{}),
  observedAmount:breadth.observedAmount,amountObserved:breadth.amountObserved,amountMissing:breadth.amountMissing,
  qualifiedObserved:breadth.qualifiedObserved,decisionCoverage:breadth.decisionCoverage,
  decisionBreadthScore:breadth.decisionBreadthScore,decisionUsable:breadth.decisionUsable===true,
  knownAt:knownAt?new Date(knownAt).toISOString():null,
  firstKnownStatus:knownAt?'known':'unknown',digest,forwardFilled:false,
  researchOnly:true,canTrade:false,canNotify:false});
}

/** Validate a stored/projected record before it is consumed again. */
function validateBreadthDayRecord(record){
 const bad=reason=>({valid:false,reason});
 if(!isRecord(record)||record.schemaVersion!==SCHEMA)return bad('schema-mismatch');
 if(!isAShareCalendarDate(record.date))return bad('invalid-date');
 if(record.forwardFilled!==false||record.canTrade!==false||record.canNotify!==false)
  return bad('safety-flags-mismatch');
 const {recordDigest,...core}=record;
 if(typeof recordDigest!=='string'||digestOf(core)!==recordDigest)return bad('record-digest-mismatch');
 const knownAt=record.knownAt===null?null:instantOf(record.knownAt);
 if(record.knownAt!==null&&(!knownAt||aShareCalendarDate(knownAt)<record.date))return bad('known-at-before-date');
 if(record.status==='unknown'||record.status==='conflict'){
  if(typeof record.reason!=='string'||!record.reason)return bad('unknown-without-reason');
  if(Object.keys(NULL_METRICS).some(k=>k!=='decisionUsable'&&record[k]!==null))return bad('unknown-with-metrics');
  return {valid:true,reason:null};
 }
 if(record.status!=='observed')return bad('invalid-status');
 const ints=['observed','universeSize','invalid','up','down','flat','amountObserved','amountMissing',
  'limitUpFlagObserved','limitDownFlagObserved','qualifiedObserved'];
 if(ints.some(k=>!Number.isSafeInteger(record[k])||record[k]<0))return bad('invalid-counts');
 if(record.observed<1||record.observed>record.universeSize)return bad('observed-out-of-range');
 if(record.up+record.down+record.flat!==record.observed)return bad('up-down-flat-mismatch');
 if(Math.abs(record.coverage-record.observed/record.universeSize)>0.0001)return bad('coverage-mismatch');
 if(Math.abs(record.breadthScore-100*record.up/record.observed)>0.01)return bad('breadth-score-mismatch');
 for(const [count,flags] of [['limitUp','limitUpFlagObserved'],['limitDown','limitDownFlagObserved']]){
  if(record[count]!==null&&(!Number.isSafeInteger(record[count])||record[count]<0||
     record[count]>record.observed||record[flags]!==record.observed))return bad('limit-count-mismatch');
 }
 if(typeof record.digest!=='string'||!/^[0-9a-f]{64}$/.test(record.digest))return bad('invalid-digest');
 return {valid:true,reason:null};
}

/**
 * Accumulate explicit captures (raw snapshots) and/or previously projected
 * records into a dated series. Idempotent for identical repeats; a same-date
 * identity conflict becomes unknown rather than picking a winner, so the
 * caller must supply one chosen explicit capture per day.
 */
function accumulateBreadthDays(inputs,options={}){
 if(!Array.isArray(inputs)||inputs.length>MAX_DAYS)throw Error(`inputs须为不超过${MAX_DAYS}项的数组`);
 const byDate=new Map(),rejected=[];let duplicates=0;
 inputs.forEach((input,index)=>{
  const record=isRecord(input)&&input.schemaVersion===SCHEMA?input:projectBreadthDay(input,options);
  if(!record.date){rejected.push({index,reason:record.reason||'invalid-date'});return;}
  if(record.schemaVersion===SCHEMA&&isRecord(input)&&input.schemaVersion===SCHEMA){
   const check=validateBreadthDayRecord(record);
   if(!check.valid){rejected.push({index,reason:check.reason});return;}
  }
  const prior=byDate.get(record.date);
  if(!prior){byDate.set(record.date,record);return;}
  if(prior.status!=='conflict'&&prior.digest&&prior.digest===record.digest&&prior.source===record.source){
   duplicates++;return;
  }
  const digests=[...(prior.conflictDigests||[prior.digest]),record.digest].filter(Boolean);
  const sources=[...(prior.conflictSources||[prior.source]),record.source].filter(Boolean);
  byDate.set(record.date,unknownDay({date:record.date,source:null,reason:'same-date-capture-conflict',
   extra:{status:'conflict',conflictDigests:[...new Set(digests)].sort(),
    conflictSources:[...new Set(sources)].sort()}}));
 });
 const days=[...byDate.values()].sort((a,b)=>a.date<b.date?-1:1);
 return {schemaVersion:SCHEMA,days,duplicates,rejected,
  conflicts:days.filter(d=>d.status==='conflict').map(d=>d.date),
  observedDays:days.filter(d=>d.status==='observed').length,
  unknownDays:days.filter(d=>d.status!=='observed').length,
  researchOnly:true,canTrade:false,canNotify:false};
}

/**
 * Read a dated range. With expectedDates (the caller's trading calendar)
 * every missing day is an explicit unknown; values are never carried across
 * a gap. Without it only stored days are returned and gaps stay unclaimed.
 */
function readBreadthDaily(accumulation,options={}){
 const stored=Array.isArray(accumulation)?accumulation:accumulation?.days;
 if(!Array.isArray(stored)||stored.length>MAX_DAYS)throw Error('积累结果无效或超限');
 const byDate=new Map();
 for(const record of stored){
  if(!isRecord(record)||!isAShareCalendarDate(record.date))continue;
  const check=validateBreadthDayRecord(record);
  const entry=check.valid?record:unknownDay({date:record.date,reason:'invalid-stored-record:'+check.reason});
  const prior=byDate.get(record.date);
  byDate.set(record.date,prior&&prior.recordDigest!==entry.recordDigest
   ?unknownDay({date:record.date,reason:'same-date-capture-conflict',extra:{status:'conflict'}}):entry);
 }
 let dates;
 if(options.expectedDates!==undefined){
  if(!Array.isArray(options.expectedDates)||options.expectedDates.length>MAX_DAYS||
     options.expectedDates.some(d=>!isAShareCalendarDate(d)))
   throw Error('expectedDates须为有效日期数组');
  dates=[...new Set(options.expectedDates)].sort();
 }else{
  dates=[...byDate.keys()].sort().filter(d=>
   (!options.from||d>=options.from)&&(!options.to||d<=options.to));
 }
 const days=dates.map(date=>byDate.get(date)||unknownDay({date,reason:'missing-day'}));
 const observed=days.filter(d=>d.status==='observed');
 return {schemaVersion:SCHEMA,days,expectedDatesProvided:options.expectedDates!==undefined,
  observedDays:observed.length,unknownDays:days.length-observed.length,
  limitStructureDays:observed.filter(d=>d.limitUp!==null&&d.limitDown!==null).length,
  firstObservedDate:observed[0]?.date??null,lastObservedDate:observed.at(-1)?.date??null,
  firstKnownUnknownDays:observed.filter(d=>d.firstKnownStatus!=='known').length,
  forwardFilled:false,researchOnly:true,canTrade:false,canNotify:false};
}

/**
 * Descriptive breadth-recovery sequence for 30.b: consecutive observed runs
 * in expected-date order. Unknown/conflict days break a run; nothing is
 * interpolated and no recovery claim is made from a single run.
 */
function breadthRecoverySequence(read){
 if(!isRecord(read)||!Array.isArray(read.days))throw Error('须传入readBreadthDaily结果');
 const runs=[];let run=null;
 for(const day of read.days){
  // A sealed display day whose decision gate failed must not enter the
  // recovery sequence as an observed market state.
  if(day.status==='observed'&&day.decisionUsable===true){
   if(!run){run={from:day.date,to:day.date,length:0,breadthScores:[],dates:[]};runs.push(run);}
   run.to=day.date;run.length++;run.breadthScores.push(day.breadthScore);run.dates.push(day.date);
  }else run=null;
 }
 for(const r of runs)r.breadthDelta=r.length>1?+(r.breadthScores.at(-1)-r.breadthScores[0]).toFixed(2):null;
 const observedDays=runs.reduce((n,r)=>n+r.length,0);
 return {schemaVersion:SCHEMA,status:observedDays>=2?'descriptive-sequence':'insufficient-observed-days',
  runs,observedDays,unknownDays:read.days.length-observedDays,
  gapBreaksRun:true,interpolated:false,
  firstKnownUnknownDays:read.firstKnownUnknownDays??null,
  note:'仅描述已观察广度的先后顺序；缺日断开序列，不推断恢复因果或可交易结论',
  researchOnly:true,canTrade:false,canNotify:false};
}

/**
 * Stateful accumulator for the original research entry (researchLiveMarket),
 * following its existing injected-tracker pattern (expansion/crowding/
 * activity). Each explicit capture the entry already fetched is projected and
 * accumulated once; no extra fetch, scheduler or ranking effect. Blocked
 * captures are noted as gaps, never stored as a day, so a later valid capture
 * for that date can still land. Beyond MAX_DAYS distinct dates new days are
 * refused explicitly instead of silently evicting history.
 */
function createBreadthDailyTracker({storeRoot=null,authorize=null,now=Date.now}={}){
 const records=[];const gaps=[];
 // Persistence reuses the original private research journal: append-only
 // hash-chained events, deterministic request IDs (identical repeat is a
 // reused event, never a second day), identity conflicts stay separate
 // events that accumulateBreadthDays resolves to conflict/unknown.
 // A corrupt/foreign store or a failed write fails closed: the day is NOT
 // kept in memory as if accumulated, and the summary says so explicitly.
 let loadError=null,writeError=null;
 const store=storeRoot?require('./research-workspace-store'):null;
 const persistence=()=>({mode:store?'persistent':'memory-only',
  status:!store?'not-configured':loadError||writeError?'blocked':'stored',
  storedRecords:records.length,storedGaps:gaps.length,
  reason:loadError||writeError||null,restartSafe:Boolean(store&&!loadError&&!writeError)});
 if(store){
  try{
   for(const event of store.readEvents(storeRoot)){
    const data=event?.data;
    if(event.kind!=='diagnostic'||!data||typeof data!=='object')throw Error('breadth-store-foreign-event');
    if(data.type==='market-breadth-daily-record'){
     const check=validateBreadthDayRecord(data.record);
     if(!check.valid)throw Error('breadth-store-invalid-record:'+check.reason);
     if(records.some(r=>r.recordDigest===data.record.recordDigest))continue;
     records.push(data.record);
    }else if(data.type==='market-breadth-daily-gap'){
     if(!isAShareCalendarDate(data.date)||typeof data.reason!=='string'||!data.reason)
      throw Error('breadth-store-invalid-gap');
     if(!gaps.some(g=>g.date===data.date&&g.reason===data.reason))gaps.push({date:data.date,reason:data.reason});
    }else throw Error('breadth-store-foreign-event');
   }
   if(records.length>MAX_DAYS||gaps.length>MAX_DAYS)throw Error('breadth-store-over-bound');
  }catch(error){loadError=String(error?.message||error).slice(0,160);records.length=0;gaps.length=0;}
 }
 const persist=(data,requestId)=>{
  if(!store)return true;
  if(loadError)return false;
  try{
   store.appendEvent(storeRoot,'diagnostic',data,{requestId,now:now(),
    beforeCommit:typeof authorize==='function'?()=>authorize()===true:undefined});
   writeError=null;return true;
  }catch(error){writeError=String(error?.message||error).slice(0,160);return false;}
 };
 const summary=(day,expectedDates,accumulated)=>{
  const read=readBreadthDaily(accumulateBreadthDays(records),{expectedDates});
  return {schemaVersion:SCHEMA,mode:'breadth-daily-accumulation-v1',day,
   accumulated:accumulated??null,persistence:persistence(),
   observedDays:read.observedDays,unknownDays:read.unknownDays,
   limitStructureDays:read.limitStructureDays,firstObservedDate:read.firstObservedDate,
   lastObservedDate:read.lastObservedDate,firstKnownUnknownDays:read.firstKnownUnknownDays,
   notedGaps:gaps.map(g=>({...g})),recoverySequence:breadthRecoverySequence(read),
   forwardFilled:false,researchOnly:true,canTrade:false,canNotify:false,
   promotionEligible:false,
   note:'研究积累供自主发现/假设/验证/纠错消费；未验证不自动晋级，不改正式策略/权重/阈值'};
 };
 return {
  observe(snapshot,options={}){
   // Validate expectedDates BEFORE storing, so a bad calendar cannot leave
   // a half-committed day behind a thrown summary.
   if(options.expectedDates!==undefined&&(!Array.isArray(options.expectedDates)||
      options.expectedDates.length>MAX_DAYS||
      options.expectedDates.some(d=>!isAShareCalendarDate(d))))
    throw Error('expectedDates须为有效日期数组');
   const day=projectBreadthDay(snapshot,options);
   let accumulated=false;
   if(day.date&&records.some(r=>r.date===day.date&&r.digest===day.digest&&r.source===day.source)){
    accumulated=true; // identical identity already accumulated (incl. after restart)
   }else if(day.date){
    // Bound total records, not just distinct dates: endless same-date
    // conflict digests would otherwise grow past MAX_DAYS and make every
    // later accumulateBreadthDays(records) throw permanently.
    if(records.length>=MAX_DAYS)
     return summary(unknownDay({date:day.date,source:day.source,reason:'accumulation-bound-reached'}),options.expectedDates,false);
    // Persist first, then admit to memory: a failed write must not leave a
    // day that looks accumulated now but vanishes on restart.
    if(persist({type:'market-breadth-daily-record',record:day},'breadth_'+day.recordDigest)){
     records.push(day);accumulated=true;
    }
   }
   const stored=day.date?accumulateBreadthDays(records).days.find(d=>d.date===day.date):day;
   return summary(stored||day,options.expectedDates,accumulated);
  },
  noteGap(date,reason){
   if(isAShareCalendarDate(date)&&typeof reason==='string'&&reason&&gaps.length<MAX_DAYS&&
      !gaps.some(g=>g.date===date&&g.reason===reason)){
    if(persist({type:'market-breadth-daily-gap',date,reason},
      'breadthgap_'+digestOf({date,reason})))gaps.push({date,reason});
   }
  },
  read(expectedDates){return summary(null,expectedDates,null);},
  exportRecords(){return records.map(r=>({...r}));}
 };
}
module.exports={SCHEMA,projectBreadthDay,validateBreadthDayRecord,accumulateBreadthDays,
 readBreadthDaily,breadthRecoverySequence,createBreadthDailyTracker};
