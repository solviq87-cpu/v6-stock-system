'use strict';
// Temporary work for one original market refresh. This object cannot publish
// a universe, send alerts, archive results, change a clock or grant permission.
const {baseQuoteEligibility,baseProviderQuoteEvidence,BASE_QUOTE_MAX_AGE_MS,quoteRecordId,nativeSpeedEvidence,providerQuoteEvidence,tencentQuoteCheck,mainFlowAtTick,baseMainFlowAtTick,quoteUseEligibility,quoteObservationView,retainableQuote,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const {createOpportunityEvaluator}=require('../strategy/opportunity-observations');
const {createRuleChecks}=require('./radar-rule-execution');
const {PATTERNS}=require('./radar-pattern-execution');
const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const {aShareCalendarDate}=require('./a-share-calendar');
const {REFRESH_LAYERS}=require('./refresh-cadence');
const {resolveEvidenceUpstream}=require('./data-source-lineage');

const identity=['code','quoteAt','receivedAt','quoteSource','priceBasis','price','pct','volume','volumeUnit',
 'sharesPerLot','volumeShares','volumeUnitConflict','volumeStatus','volumeConflict','amount','amountUnit','amountMethod','amountStatus',
 'amountConflict','amountYuan','turnover','turnoverConflict','turnoverUnit','turnoverStatus','floatCapUnit','floatCapConflict','floatCapStatus','name','preClose','open','high','low','speed','floatCap','mktcap','tradable','suspended','halt'];
const {isDeepStrictEqual}=require('node:util');
const linked=['fieldIssues','speedEvidence','fieldEvidence'];
const providerKeys=['speed','volumeRatio','fiveMinuteChangePct'];
function captureQuote(row){
 const snapshot={...row};
 // These receipts are the only nested inputs to provider-field admission.
 // Capture them before the first yield, including the original price ID.
 for(const key of linked)if(row?.[key]!=null)snapshot[key]=structuredClone(row[key]);
 return snapshot;
}
function matchingFields(a,b){
 return a.volumeRatio===b.volumeRatio&&a.fiveMinuteChangePct===b.fiveMinuteChangePct&&
  a.speedStatus===b.speedStatus&&linked.every(key=>a[key]===b[key]||isDeepStrictEqual(a[key],b[key]));
}
function sameTick(a,b){return a&&b&&identity.every(k=>a[k]===b[k])&&matchingFields(a,b);}
// Repeated transport cannot renew the original receipt.
function repeatedDelivery(a,b){return a&&b&&identity.every(k=>k==='receivedAt'||a[k]===b[k])&&matchingFields(a,b);}
function contradicts(previous,row,at){
 if(!previous||!row||!Number.isSafeInteger(previous.quoteAt)||previous.quoteAt<=0||
    !Number.isSafeInteger(previous.receivedAt)||previous.quoteAt>previous.receivedAt||
    previous.receivedAt>at||!Number.isFinite(previous.price)||previous.price<=0)return false;
 if(row.quoteAt!==previous.quoteAt)return row.quoteAt<previous.quoteAt;
 return !!require('./stock-measurements').comparisonWitnesses(previous,at,BASE_QUOTE_MAX_AGE_MS)(row);
}
// A provider switch is only a possible repair of a missing percentage.
// Never mix the two packets or reuse a decision from the incomplete one.
function percentageRepair(a,b,now){
 if(!a||a.quoteSource!=='eastmoney'||b.quoteSource!=='tencent'||a.pct!=null||!Number.isFinite(b.pct)||
    a.code!==b.code||a.priceBasis!=='unadjusted'||b.priceBasis!==a.priceBasis||a.price!==b.price||
    a.quoteAt!==b.quoteAt||b.receivedAt<a.receivedAt||a.tradeDate!=null&&b.tradeDate!=null&&a.tradeDate!==b.tradeDate||
    ['tradable','suspended','halt'].some(key=>a[key]!==b[key]))return false;
 return !require('./stock-measurements').comparisonWitnesses(a,now)(b);
}
function provenFieldRepair(previous,row,now){
 if(!previous||!identity.every(k=>k==='speed'||previous[k]===row[k])||
    !isDeepStrictEqual(previous.fieldIssues,row.fieldIssues))return false;
 let added=false;
 for(const key of providerKeys){
  const speed=key==='speed';
  const receipt=r=>speed?r.speedEvidence:r.fieldEvidence?.[key];
  if(previous[key]===row[key]&&isDeepStrictEqual(receipt(previous),receipt(row))&&
     (!speed||previous.speedStatus===row.speedStatus))continue;
  if(previous[key]!=null||receipt(previous)!=null||!Number.isFinite(row[key]))return false;
  const proof=baseProviderQuoteEvidence(row,key,now);
  if(!proof?.supplemented||proof.priceRecordId!==quoteRecordId(previous))return false;
  added=true;
 }
 return added;
}
function summarizeChecks(checks){
 const rows=checks?.patternChecks;
 if(!Array.isArray(rows)||rows.length!==PATTERNS.length||
  !PATTERNS.every((p,i)=>rows[i]?.id===p.id&&rows[i].version===p.version&&rows[i].kind===p.kind))return null;
 const excluded=rows.every(r=>r.status==='unknown'&&r.reason==='evaluator-not-eligible');
 const checked=rows.filter(r=>r.status==='pass'||r.status==='fail');
 return {excluded,complete:checked.length===PATTERNS.length,checked:checked.map(r=>r.id),
  hits:checked.filter(r=>r.status==='pass').map(r=>r.id)};
}
// A clock delta may look recent during lunch. Preserve that diagnostic, but
// keep it separate from the original same-window observation denominator.
// These observations are never a certification, trading or notification grant.
function captureWindow(start,end,sessionAt){
 const out={status:'unknown',startWindow:null,endWindow:null,sameSessionFresh:null,backupInSession:null};
 try{
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<=0||end<start)return out;
  const from=chinaMarketWindowHint(start),to=chinaMarketWindowHint(end);
  out.startWindow=from.window;out.endWindow=to.window;
  const day=aShareCalendarDate(end);
  if(aShareCalendarDate(start)!==day||from.window!==to.window)return {...out,status:'crossed'};
  const session=sessionAt?.(end);
  if(session?.day!==day.replaceAll('-','')||typeof session.openDay!=='boolean')return out;
  out.status=!session.openDay?'closed':from.continuousTradingWindowHint?'continuous':'outside';
 }catch{/* An unverified calendar cannot turn elapsed time into intraday evidence. */}
 return out;
}
// The final scheduled pull can land in the break. Preserve one earlier
// aggregate in memory for comparison only, never any quotes or decisions.
// A new roster, day or intraday publication replaces the comparison.
function priorSessionSummary(previous,current){
 const l=current.listings;
 if(!l||!current.rosterSha256||!['outside','crossed'].includes(current.captureSession.status)||
    previous?.rosterSha256!==current.rosterSha256||previous.listings?.day!==l.day||
    previous.listings?.receivedAt!==l.receivedAt||previous.listings?.expected!==l.expected)return;
 const earlier=previous.captureSession?.status==='continuous'?previous:previous.previousContinuous;
 if(!earlier)return;
 const q=earlier.rosterQuality||earlier,session=earlier.captureSession||earlier;
 const {publishedAt,snapshotVersion,rosterSha256}=earlier;
 if(rosterSha256!==current.rosterSha256||!Number.isSafeInteger(publishedAt)||publishedAt>=current.startedAt||
    publishedAt<=0||aShareCalendarDate(publishedAt)!==l.day||!chinaMarketWindowHint(publishedAt).continuousTradingWindowHint||
    !/^[a-f0-9]{64}$/.test(snapshotVersion)||snapshotVersion===current.snapshotVersion||
    !Number.isSafeInteger(session.sameSessionFresh)||session.sameSessionFresh<0||session.sameSessionFresh>l.expected)return;
 return {day:l.day,rosterSha256,snapshotVersion,publishedAt,expected:l.expected,
  sameSessionFresh:session.sameSessionFresh,backupInSession:session.backupInSession,
  beforeReceipt:q.beforeReceipt,afterReceipt:q.afterReceipt,unclassified:q.unclassified,
  absent:q.absent,outside:q.outside,conflict:q.conflict,
  primaryAbsent:earlier.sourceComparison?.absent??earlier.primaryAbsent??null};
}
function addTencentCheck(result,row,at,day){
 const tx=tencentQuoteCheck(row,at);
 if(!tx||aShareCalendarDate(tx.quoteAt)!==day)return;
 const trial=result.tencentFieldCheck??={observed:0,ratioNumbers:0,ratioZero:0,limitsWithin:0,limitsOutside:0};
 trial.observed++;
 if(tx.reported)trial.ratioNumbers++;
 if(tx.zero)trial.ratioZero++;
 if(tx.limits==='within')trial.limitsWithin++;
 if(tx.limits==='outside')trial.limitsOutside++;
}
// One same-roster denominator. Missing raw fields, rejected values and an
// expired price are different failures. No active requests or raw quote logs.
function speedCoverage(groups,roster,at,disputed=new Set(),baseStart=null){
 const base=Number.isSafeInteger(baseStart);
 const {quoteNumbers}=require('./stock-measurements');
 const providers=new Map(),missingFields={price:0,open:0,high:0,low:0,mktcap:0,change:0,amplitudePct:0,
   superNet:0,bigNet:0,midNet:0,smallNet:0,speed:0,pct:0,amount:0,turnover:0,floatCap:0,volume:0,
   preClose:0,mainInflow:0,mainPct:0,volumeRatio:0,fiveMinuteChangePct:0};
 const result={expected:roster.codes.size,received:0,sourceReported:0,sourceUsable:0,expired:0,
  computed:0,backup:0,usable:0,missing:null,providers:[],missingFields};
 // Count an intersection on the same code and original receipt. Separate
 // zero volume from actual activity. Per-field totals may concern disjoint
 // stocks, and independent capital verification remains a separate check.
 const paired=()=>({priceVolume:0,zeroVolume:0,withAmount:0,withTurnover:0});
 if(base){
  result.baseMaxAgeMs=BASE_QUOTE_MAX_AGE_MS;
  result.sameStock=paired();
 }
 const fieldNames=Object.keys(missingFields);
 result.amountRange={within:0,review:0,unknown:0};
 result.byField=Object.fromEntries(fieldNames.map(k=>[k,{valid:0,zero:0,invalid:0,missing:0,usable:0,supplemented:0}]));
 const funds=new Set(['mainInflow','mainPct','superNet','bigNet','midNet','smallNet']);
 for(const code of roster.codes){
  const row=groups.get(code);
  if(!row||row.code!==code)continue;
  const source=['eastmoney','tencent','sina'].includes(row.quoteSource)?row.quoteSource:'other';
  if(!providers.has(source))providers.set(source,{source,received:0,reported:0,usable:0,noField:0,invalid:0,expired:0,blocked:0,supplemented:0});
  const p=providers.get(source);
  p.received++;result.received++;
  const m=quoteNumbers(row),fresh=!disputed.has(code)&&(base?row.receivedAt>=baseStart&&baseQuoteEligibility(row,at).eligible:quoteUseEligibility(row,at).canNotify)&&
    aShareCalendarDate(row.quoteAt)===roster.day;
  if(source==='tencent'&&!disputed.has(code)&&(!base||row.receivedAt>=baseStart))
    addTencentCheck(result,row,at,roster.day);
  const check=disputed.has(code)||!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>8e15||
    row.tradeDate!=null&&row.tradeDate!==roster.day||aShareCalendarDate(row.quoteAt)!==roster.day?'unknown':m.amountRangeStatus;
  result.amountRange[check]++;
  if(base){
   p.sameStock??=paired();
   if(fresh&&Number.isSafeInteger(m.volumeShares)){
    for(const target of [result.sameStock,p.sameStock]){
     target.priceVolume++;
     if(m.volumeShares===0)target.zeroVolume++;
     else if(m.amountYuan>0&&check!=='review'){
      target.withAmount++;
      if(m.turnover!==null)target.withTurnover++;
     }
    }
   }
  }
  const validFunds=fresh&&row.fundsMethod==='vendor-order-size-estimate'&&
    (base?baseMainFlowAtTick:mainFlowAtTick)(row,at);
  for(const key of fieldNames){
   const f=result.byField[key];
   const v=key==='volume'?m.volumeShares:key==='amount'?m.amountYuan:
    key==='volumeRatio'&&row[key]<0?null:Object.hasOwn(m,key)?m[key]:row[key];
   if(!Number.isFinite(v)){
    missingFields[key]++;
    if(row[key]!=null||key==='speed'&&row.fieldIssues?.f22||key==='volumeRatio'&&row.fieldIssues?.f10||
       key==='fiveMinuteChangePct'&&row.fieldIssues?.f11)f.invalid++;else f.missing++;
    continue;
   }
   f.valid++;if(v===0)f.zero++;
   if(key==='speed'||key==='amount'&&check==='review')continue;
   // fresh has already run baseQuoteEligibility against this exact row
   // at this cutoff. Still verify the independent field, unit and clocks.
   if((key==='volumeRatio'||key==='fiveMinuteChangePct')&&(!fresh||
      !(base?providerQuoteEvidence(row,key,at,BASE_QUOTE_MAX_AGE_MS):providerQuoteEvidence(row,key,at))))continue;
   if(funds.has(key)?validFunds:fresh){
    f.usable++;
    if(row.fieldEvidence?.[key])f.supplemented++;
   }
  }
  if(!Number.isFinite(row.speed)){
   if(row.fieldIssues?.f22||row.speedStatus==='invalid'||row.speed!=null)p.invalid++;
   else p.noField++;
   continue;
  }
  result.sourceReported++;p.reported++;
  if(disputed.has(code)){p.blocked++;continue;}
  if(Number.isSafeInteger(row.quoteAt)&&row.quoteAt>0&&at-row.quoteAt>(base?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS)){
   p.expired++;result.expired++;continue;
  }
  const proof=base?(fresh&&providerQuoteEvidence(row,'speed',at,BASE_QUOTE_MAX_AGE_MS)):nativeSpeedEvidence(row,at);
  if(!proof||aShareCalendarDate(proof.quoteAt)!==roster.day){p.blocked++;continue;}
  p.usable++;result.sourceUsable++;
  result.byField.speed.usable++;
  if(proof.supplemented){p.supplemented++;result.byField.speed.supplemented++;}
  if(proof.source!=='eastmoney')result.backup++;
 }
 result.providers=[...providers.values()];result.usable=result.sourceUsable+result.computed;
 result.missing=result.expected-result.usable;
 return result;
}
// The route registry distinguishes named feeds. Its current declarations do
// not prove independence of the underlying publishers or permit live use.
function backupRoute(row,route){
 return route?.ok===true&&row?.quoteSource===route.group&&row.listingSupplement!==true&&
  (row.upstreamGroup===undefined||row.upstreamGroup===route.group)&&
  (row.upstream===undefined||row.upstream===route.group);
}
function backupLedger(){
 let primary,backup;
 try{primary=resolveEvidenceUpstream('eastmoney');backup=resolveEvidenceUpstream('tencent');}
 catch{/* Route evidence is optional and must not interrupt the sweep. */}
 return {primaryRoute:primary,backupRoute:backup,requested:new Set(),received:new Map()};
}
function recordBackup(attempt,rows,meta,now){
 const {startedAt,attemptEndedAt,requestedCodes:codes}=meta;
 if(!attempt||attempt.summary.outcome.endsWith('-held')||meta.provider!=='tencent'||
    meta.notDispatched!==undefined&&meta.notDispatched!==false||!['returned','empty','restricted','failed'].includes(meta.outcome)||
    !Number.isSafeInteger(startedAt)||startedAt<attempt.end||!Number.isSafeInteger(attemptEndedAt)||
    attemptEndedAt<startedAt||attemptEndedAt>now||!Array.isArray(codes)||codes.length!==meta.requested||
    !codes.length||codes.length>attempt.codes.size)return;
 const requested=new Set(codes);
 if(requested.size!==codes.length||codes.some(c=>!attempt.codes.has(c)))return;
 const ledger=attempt.ledger;
 for(const code of requested)ledger.requested.add(code);
 if(meta.outcome!=='returned')return;
 for(const q of rows){
  if(!requested.has(q.code))continue;
  const valid=!ledger.received.has(q.code)&&backupRoute(q,ledger.backupRoute)&&
   Number.isSafeInteger(q.receivedAt)&&q.receivedAt>=startedAt&&q.receivedAt<=attemptEndedAt&&
   baseQuoteEligibility(q,attemptEndedAt).eligible&&Number.isFinite(q.pct);
  ledger.received.set(q.code,valid?q:null);
 }
}
function usablePrimary(q,primary){
 return q?.quoteSource==='eastmoney'&&baseQuoteEligibility(q,primary.end).eligible&&Number.isFinite(q.pct);
}
function backupAudit(primary){
 const requested=primary.ledger.requested;
 let alreadyCovered=0;
 for(const code of requested)if(usablePrimary(primary.seen.get(code),primary))alreadyCovered++;
 return {requested:requested.size,alreadyCovered,recoveredAbsent:0,recoveredIncomplete:0,
  verifiedIndependent:false,netIndependent:null};
}
function createMarketBatchEvidence({clock=Date.now,active,readHistory,readFunds,candidates,prior,movement,sessionAt,scanPressure}){
 const staged=new Map(),startedAt=clock(),movementChecks=new WeakMap();
 let batches=0,errors=0,firstReceivedAt=null,lastReceivedAt=null;
 let attempt=null;
 const batchTimings=[],repairs=new Map(),primaryCodes=new Set();
 function onPrimary(rows,roster,start,end,outcome){
  if(!Array.isArray(rows)||!(roster?.codes instanceof Set)||!Number.isSafeInteger(start)||start<startedAt||
    !Number.isSafeInteger(end)||end<start||!['failed','returned','circuit-held','admission-held'].includes(outcome)||
    (outcome.endsWith('-held')&&rows.length))return;
  const seen=new Map(),outside=new Set(),duplicates=new Map();
  for(const row of rows){
   if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code))continue;
   if(!roster.codes.has(row.code)){outside.add(row.code);continue;}
   const packet=captureQuote(row);
   if(!seen.has(row.code)){seen.set(row.code,packet);continue;}
   // Keep null for rescue accounting, but preserve every independent
   // witness until publication, including fields missing in the backup.
   if(!duplicates.has(row.code))duplicates.set(row.code,[seen.get(row.code)]);
   duplicates.get(row.code).push(packet);
   seen.set(row.code,null);
  }
  attempt={seen,duplicates,roster,start,ledger:backupLedger(),sha256:roster.sha256,codes:new Set(roster.codes),receivedAt:roster.receivedAt,day:roster.day,end,summary:{outcome,durationMs:end-start,returned:seen.size,
   absent:roster.codes.size-seen.size,outside:outside.size}};
 }
 async function inspect(batch,timing){
  timing.workStartedAt=clock();
  batches++;
  for(const q of batch)if(Number.isSafeInteger(q.receivedAt)&&q.receivedAt>0&&q.receivedAt<=clock()){
   firstReceivedAt=Math.min(firstReceivedAt??q.receivedAt,q.receivedAt);
   lastReceivedAt=Math.max(lastReceivedAt??q.receivedAt,q.receivedAt);
  }
  if(!active()){timing.screening='inactive';return;}
  // Do not promote disk histories to the hot chart cache. Pre-filter with
  // the evaluator's own admission decision, never a second set of thresholds.
  const before=clock(),fresh=batch.filter(q=>baseQuoteEligibility(q,before).screeningEligible);
  timing.admittedAtRead=fresh.length;
  timing.screening=fresh.length?'pending':'quote-blocked';
  const admission=createOpportunityEvaluator({quotes:fresh,now:before});
  const wanted=fresh.filter(q=>movement?.candidate(q)||admission.requiresHistory(q));
  const unread=new Set(wanted);
  // Preserve batch-wide admission (including duplicate detection). Only the
  // K-line I/O is streamed. Never rank each small disk group as a new market.
  let evaluate,currentHistory;
  function assess(ready){
   if(!ready.length||!active())return;
   evaluate??=createOpportunityEvaluator({quotes:fresh,now:clock(),getHistory:c=>currentHistory?.s.code===c?currentHistory.k:undefined,
    getFundDays:readFunds,candidateRows:candidates()});
   for(const row of ready){
    const q=row.s;
    if(!active())return;
    if(staged.has(q.code)){
      const previous=staged.get(q.code);
      if(q.quoteAt<previous.quoteAt)continue;
      if(q.quoteAt===previous.quoteAt&&!percentageRepair(previous.q,q,clock())&&!provenFieldRepair(previous.q,q,clock())){
       // Retain the disputed source clock. Only a strictly newer tick
       // can start a fresh evaluation within this acquisition.
       if(!repeatedDelivery(q,previous.q))staged.set(q.code,{quoteAt:q.quoteAt,disputed:true});
       continue;
      }
    }
    if(!baseQuoteEligibility(q,clock()).screeningEligible)continue;
    const cached=prior(q.code);
    if(cached&&cached.quoteAt>q.quoteAt)continue;
    // Bind history to this exact input row, never a previous packet of the same code.
    currentHistory=row;
    timing.strategyReadAt??=clock();
    timing.screening='read';
    const prepared=evaluate.prepare(q),key=prepared.key;
    const reused=key!==null&&cached?.key===key;
    const ruleChecks=reused?cached.ruleChecks:createRuleChecks();
    const matches=reused?cached.matches:prepared.run(ruleChecks);
    let move=movement?.candidate(q)&&quoteUseEligibility(q,clock()).canNotify?movement.evaluate(q,currentHistory?.k,clock()):null;
    // Keep the live source guard local. Staged values may travel to workers
    // or be retained as an observation of the original evaluation.
    if(typeof move?.inputsCurrent==='function'){
     const {inputsCurrent,...observation}=move;
     move=observation;
     movementChecks.set(move,inputsCurrent);
    }
    const at=clock();
    if(!active())return;
    if(!baseQuoteEligibility(q,at).screeningEligible)continue;
    if(currentHistory?.k)timing.firstHistoryDecisionAt??=at;
    timing.firstDecisionAt??=at;
    staged.set(q.code,{q,quoteRecordId:quoteRecordId(q),move,eligible:prepared.eligible,key,matches,quoteAt:q.quoteAt,ruleChecks,at,reused});
   }
  }
  assess(fresh.filter(q=>!unread.has(q)).map(s=>({s})));
  if(!wanted.length||!active())return;
  timing.historyStartedAt=clock();
  const input=await readHistory(wanted,before);
  if(input instanceof Map){
   timing.historyGroups=1;
   timing.historyCompletedAt=clock();
   assess(wanted.map(s=>({s,k:input.get(s.code)})));
   return;
  }
  for await(const group of input){
   if(!active())return;
   const ready=[];
   for(const row of group){
    const {s}=row;
    if(!unread.delete(s))throw Error('Unexpected history row');
    ready.push(row);
   }
   timing.historyGroups++;
   if(!unread.size)timing.historyCompletedAt=clock();
   assess(ready);
   currentHistory=undefined;
  }
  if(unread.size)throw Error('Incomplete history stream');
 }
 // Permit only one batch of computation to overlap the following transport.
 // A failed optional evaluation is reported, never interpreted as no matches.
 let pending=Promise.resolve();
 async function onBatch(rows,meta={}){
  // Capture scalar observations before yielding. A reused caller buffer
  // must not silently rewrite the evidence of an earlier computation.
  const snapshot=rows.map(captureQuote);
  const enqueuedAt=clock();
  recordBackup(attempt,snapshot,meta,enqueuedAt);
  const receipts=snapshot.map(q=>q.receivedAt).filter(t=>Number.isSafeInteger(t)&&t>0&&t<=enqueuedAt);
  const sources=snapshot.map(q=>q.quoteAt).filter(t=>Number.isSafeInteger(t)&&t>0&&t<=enqueuedAt);
  const timing={firstQuoteAt:sources.length?Math.min(...sources):null,lastQuoteAt:sources.length?Math.max(...sources):null,
   outcome:meta.provider==='tencent'&&!snapshot.length&&meta.notDispatched===true?'admission-held':meta.outcome??null,
   attemptEndedAt:meta.attemptEndedAt??null,sourceRows:meta.sourceRows??null,
   provider:meta.provider??null,page:meta.page??null,requested:meta.requested??null,returned:rows.length,
   startedAt:meta.startedAt??null,receivedAt:receipts.length?Math.max(...receipts):meta.receivedAt??null,enqueuedAt,
   workStartedAt:null,historyStartedAt:null,historyCompletedAt:null,historyGroups:0,
   strategyReadAt:null,firstDecisionAt:null,firstHistoryDecisionAt:null,completedAt:null};
  if(meta.provider==='eastmoney'){
   const repair=[1,2].includes(meta.repairRound)&&Array.isArray(meta.newCodes);
   if(repair){
    timing.repairRound=meta.repairRound;
    timing.newSymbols=0;
   }
   if((meta.outcome==null||meta.outcome==='returned')&&meta.notDispatched!==true){
    // Pages can shift while retries run. A replayed code is not a new
    // security, even if a callback labels it as repaired.
    const page=new Map();
    for(const q of snapshot)if(q.quoteSource==='eastmoney'&&typeof q.code==='string'&&/^\d{6}$/.test(q.code))
     page.set(q.code,page.has(q.code)?null:q);
    const added=repair&&new Set(meta.newCodes);
    for(const [code,q] of page){
     if(q&&added&&added.has(code)&&!primaryCodes.has(code)&&Number.isSafeInteger(meta.page)&&meta.page>0){
      repairs.set(code,{q,index:batchTimings.length});
      timing.newSymbols++;
     }
     primaryCodes.add(code);
    }
   }
  }
  // An unavailable observation must never interrupt the market pipeline.
  if(snapshot.length&&scanPressure){
   try{timing.pressure=scanPressure();}catch{timing.pressure=null;}
  }
  batchTimings.push(timing);
  if(!snapshot.length){timing.enqueuedAt=null;return;}
  const previous=pending;
  pending=previous.then(()=>inspect(snapshot,timing)).catch(()=>{errors++;timing.failed=true;timing.screening='failed';})
   .finally(()=>{timing.completedAt=clock();});
  await previous;
 }
 function commit(rows,version,at,roster,previous){
  const patterns=PATTERNS.map(({id,version})=>({id,version,checked:0,hits:0}));
  const result={snapshotVersion:version,batchTimings:batchTimings.map(t=>({...t})),startedAt,publishedAt:at,firstReceivedAt,lastReceivedAt,batches,errors,
   received:rows.length,distinct:0,duplicateCodes:0,withinWindowAtPublication:0,staleAtPublication:0,
   unknownAtPublication:0,expiry:{beforeReceipt:0,afterReceipt:0,unclassified:0},assessedInBatches:0,reusedInBatches:0,excluded:0,insufficient:0,completed:0,
   matchedStocks:0,matchedChecks:0,patterns,fullMarketCertified:false,canTrade:false,canNotify:false};
  // A dated receipt of per-batch decisions only. It does not replace the
  // live move pool, authorize a message or imply simultaneous coverage.
  if(movement)result.movement={candidates:0,evaluated:0,hits:null,missingByReason:{}};
  const groups=new Map(),prepared=new Map(),basePrepared=new Map();
  for(const row of rows){
   if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code))continue;
   groups.set(row.code,groups.has(row.code)?null:row);
  }
  result.distinct=groups.size;
  const day=new Date(at+28800000).toISOString().slice(0,10);
  if(roster?.day===day&&(roster.sha256===undefined||typeof roster.sha256==='string'&&/^[a-f0-9]{64}$/.test(roster.sha256))&&
    roster.changes?.status!=='differences-pending'&&roster.codes instanceof Set&&
    roster.codes.size&&roster.codes.size<=6000&&Number.isSafeInteger(roster.receivedAt)&&roster.receivedAt>0&&
    roster.receivedAt<=at&&new Date(roster.receivedAt+28800000).toISOString().slice(0,10)===day&&
    [...roster.codes].every(code=>typeof code==='string'&&/^\d{6}$/.test(code))){
   let covered=0;
   for(const code of roster.codes)if(groups.get(code))covered++;
   // Bind the original source bytes to this publication. A later exchange
   // refresh of the same size must not silently become its denominator.
   result.rosterSha256=roster.sha256??null;
   result.listings={day,receivedAt:roster.receivedAt,expected:roster.codes.size,covered,
     missing:roster.codes.size-covered};
  }else result.listings=null;
  // Only the frozen roster can define the publication-time comparison.
  // Keep the historical per-batch totals and live gates independent.
  if(movement)result.movement.publication=result.listings?{candidates:0,beforeReceipt:0,afterReceipt:0,
   conflict:0,unresolved:0,withinWindow:0,evaluated:0,hits:null,expiredAfterEvaluation:0}:null;
  if(result.listings){
   result.listingWithinWindow=0;
   result.rosterQuality={outside:0,duplicate:0,absent:0,conflict:0,beforeReceipt:0,afterReceipt:0,unclassified:0,unknown:0,incomplete:0,usableTime:0};
   for(const code of roster.codes){
    if(!groups.has(code))result.rosterQuality.absent++;
    else if(groups.get(code)===null)result.rosterQuality.duplicate++;
   }
  }
  const validAt=(row,time)=>{
   if(!row||!retainableQuote(row)||!Number.isFinite(row.pct))return false;
   const q=quoteObservationView(row,time);
   return q.quoteStatus==='recent-unverified'&&!q.missingReason&&q.tradeDate===day;
  };
  // Compare with the very same roster object, never a replacement list
  // of equal length. No ranking, strategy decisions or grants here.
  const matched=attempt&&result.listings&&attempt.roster===roster&&attempt.end<=at&&
   attempt.receivedAt<=attempt.start&&attempt.sha256===roster.sha256&&
   attempt.receivedAt===roster.receivedAt&&attempt.day===roster.day&&attempt.codes.size===roster.codes.size&&
   [...attempt.codes].every(code=>roster.codes.has(code))?attempt:null;
  if(matched?.summary.outcome==='circuit-held')result.primarySkipped='transport-circuit';
  if(matched?.summary.outcome==='admission-held')result.primarySkipped='not-dispatched';
  const primary=result.primarySkipped?null:matched;
  if(primary){
   const stats=result.sourceComparison={...primary.summary,primaryFresh:0,primaryUnusable:0,backupRescued:0,
    duplicatePrimary:0,conflicts:0,outsidePublished:0,backupPublished:0,primaryPublished:0};
   for(const [code,row] of primary.seen){
    if(!row)stats.duplicatePrimary++;
    if(row?.quoteSource==='eastmoney'&&validAt(row,primary.end))stats.primaryFresh++;
    else stats.primaryUnusable++;
   }
  }
  const session=result.captureSession=captureWindow(startedAt,at,sessionAt);
  const priorSummary=priorSessionSummary(previous,result);
  if(priorSummary)result.previousContinuous=priorSummary;
  if(session.status==='continuous'&&result.rosterSha256&&result.listings.receivedAt<=startedAt){
   session.sameSessionFresh=0;
   if(primary)session.backupInSession=0;
  }
  const base=result.base10m=session.sameSessionFresh===null?null:{
   expected:roster.codes.size,checkedAt:at,maxAgeMs:BASE_QUOTE_MAX_AGE_MS,
   eligible:0,expired:0,unverified:0,missingPct:0,priorReceipt:0,
   primaryEligible:primary?0:null,backupRecovered:primary?0:null};
  if(base&&primary){
   base.backupAudit=backupAudit(primary);
   for(const t of result.batchTimings)if(t.repairRound)t.recoveredAtPublication=0;
  }
  const disputedCodes=new Set();
  const inputs=result.baseInputs=result.listings?{sameRound:0,complete:0,missingSpeed:0}:null;
  const {discoveryMeasures,completeDiscoveryFields}=require('./monitor-capacity');
  const conflict=q=>q&&(q.sourceConflict===true||q.quoteSourceConflict===true||q.conflict===true||
    q.quoteStatus==='conflict'||q.evidenceStatus==='conflict'||q.quoteMissingReason==='conflicting-quote-evidence');
  function duplicateConflict(packets,row,newerThan){
   if(!packets||!row)return false;
   const compare=require('./stock-measurements').comparisonWitnesses(row,at,BASE_QUOTE_MAX_AGE_MS);
   return packets.some(packet=>{
    if(conflict(packet)&&!newerThan(packet))return true;
    if(packet.quoteAt!==row.quoteAt)return contradicts(packet,row,at);
    return Number.isSafeInteger(packet.receivedAt)&&packet.receivedAt>=packet.quoteAt&&
     packet.receivedAt<=at&&!!compare(packet);
   });
  }
  for(const [code,row] of groups){
   const scoped=result.listings&&roster.codes.has(code)?result.rosterQuality:null;
   if(scoped&&Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&row.quoteAt<=at){
    result.firstQuoteAt=Math.min(result.firstQuoteAt??row.quoteAt,row.quoteAt);
    result.lastQuoteAt=Math.max(result.lastQuoteAt??row.quoteAt,row.quoteAt);
   }
   if(result.listings&&!scoped)result.rosterQuality.outside++;
   const first=primary?.seen.get(code),priorStage=staged.get(code);
   const newerThan=q=>Number.isSafeInteger(q?.quoteAt)&&q.quoteAt>0&&Number.isSafeInteger(row?.quoteAt)&&
    row.quoteAt>q.quoteAt&&row.receivedAt>=row.quoteAt&&row.receivedAt<=at&&baseQuoteEligibility(row,at).eligible;
   const bound=sameTick(priorStage?.q,row);
   const disputed=conflict(row)||(first===null&&duplicateConflict(primary.duplicates.get(code),row,newerThan))||
    (first&&!sameTick(first,row)&&contradicts(first,row,at))||
    (!bound&&contradicts(priorStage?.q,row,at))||(conflict(first)&&!newerThan(first))||
    (priorStage?.disputed&&!newerThan(priorStage));
   if(scoped&&disputed)disputedCodes.add(code);
   const check=base&&scoped&&row&&!disputed?baseQuoteEligibility(row,at):null;
   if(check){
    if(check.missingReason==='base-window-expired')base.expired++;
    else if(check.eligible){
     if(row.receivedAt<startedAt)base.priorReceipt++;
     else{
      base.eligible++;
      if(!Number.isFinite(row.pct))base.missingPct++;
      if(primary&&row.quoteSource==='eastmoney'){
       base.primaryEligible++;
       const repair=repairs.get(code);
       if(repair&&sameTick(repair.q,row)&&sameTick(first,row)&&Number.isFinite(row.pct)){
        const t=result.batchTimings[repair.index];
        if(Number.isSafeInteger(t.startedAt)&&Number.isSafeInteger(t.attemptEndedAt)&&
          t.startedAt>=primary.start&&t.startedAt<=row.receivedAt&&row.receivedAt<=t.attemptEndedAt&&
          t.attemptEndedAt<=t.enqueuedAt&&t.enqueuedAt<=primary.end)
         t.recoveredAtPublication++;
       }
      }
      if(primary&&row.quoteSource==='tencent'&&first!==null&&Number.isFinite(row.pct)&&
        !usablePrimary(first,primary)&&backupRoute(row,primary.ledger.backupRoute)&&
        primary.ledger.primaryRoute?.ok&&primary.ledger.primaryRoute.group!==primary.ledger.backupRoute.group&&
        (!first||backupRoute(first,primary.ledger.primaryRoute))&&sameTick(primary.ledger.received.get(code),row)){
       base.backupRecovered++;
       base.backupAudit[first?'recoveredIncomplete':'recoveredAbsent']++;
      }
     }
    }
   }
   if(scoped&&!disputed&&Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&
      Number.isSafeInteger(row.receivedAt)&&row.receivedAt>=startedAt&&row.receivedAt<=at&&
      row.quoteAt<=row.receivedAt&&aShareCalendarDate(row.quoteAt)===day&&
      (!row.tradeDate||row.tradeDate===day)&&Number.isFinite(row.price)&&row.price>0&&row.quoteSource){
    inputs.sameRound++;
    if(!Number.isFinite(row.speed))inputs.missingSpeed++;
    if(completeDiscoveryFields(row,at))inputs.complete++;
   }
   let rescued=false;
   // Local to this synchronous publication. Do not reuse a prior input
   // (even for the same code) or carry a validity decision into another tick.
   const view=row&&quoteObservationView(row,at);
   const retained=row&&retainableQuote(row);
   const usableTime=retained&&Number.isFinite(row.pct)&&view.quoteStatus==='recent-unverified'&&
     !view.missingReason&&view.tradeDate===day;
   if(primary){
    const stats=result.sourceComparison;
    if(!roster.codes.has(code))stats.outsidePublished++;
    else if(row){
     const original=primary.seen.get(code);
     if(disputed)stats.conflicts++;
     else if(usableTime){
      if(row.quoteSource==='eastmoney')stats.primaryPublished++;
      if(row.quoteSource==='tencent'){
       stats.backupPublished++;
       if(row.receivedAt>=primary.end&&original!==null&&
        !(original?.quoteSource==='eastmoney'&&validAt(original,primary.end))){
        stats.backupRescued++;rescued=true;
       }
      }
     }
    }
   }
   if(!row){result.duplicateCodes++;continue;}
   let quality='unknown';
   if(view.quoteStatus==='recent-unverified'&&!view.missingReason){
    result.withinWindowAtPublication++;
    if(scoped&&!disputed){
     result.listingWithinWindow++;
     quality=usableTime?'usableTime':'incomplete';
     // An auction or lunch print received seconds after opening is not
     // an observation from the new continuous session. A retransmitted
     // packet from an older batch is not new coverage for this round.
     if(quality==='usableTime'&&session.sameSessionFresh!==null&&
        view.receivedAt>=startedAt&&view.receivedAt<=at&&view.receivedAt>=view.quoteAt&&
        chinaMarketWindowHint(view.quoteAt).window===session.endWindow){
      session.sameSessionFresh++;
      if(rescued)session.backupInSession++;
     }
    }
   }
   else if(view.quoteStatus==='stale'||row.quoteFreshness==='stale'&&retained&&
      view.quoteAgeMs>QUOTE_NOTIFY_MAX_AGE_MS&&view.receivedAt>=view.quoteAt&&view.receivedAt<=at&&
      view.quoteSource&&Number.isFinite(row.price)&&row.price>0&&(!row.tradeDate||row.tradeDate===view.tradeDate)){
    result.staleAtPublication++;
    // Receipt lag includes transport. Do not attribute network time to
    // the provider, or midnight rollover to a slow scan.
    const {quoteAt,receivedAt,tradeDate}=view;
    if(!quoteAt||!receivedAt||receivedAt<quoteAt||receivedAt>at||tradeDate!==day||
       !retained||view.quoteAgeMs<=QUOTE_NOTIFY_MAX_AGE_MS)quality='unclassified';
    else if(receivedAt-quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)quality='beforeReceipt';
    else quality='afterReceipt';
    result.expiry[quality]++;
   }
   else result.unknownAtPublication++;
   // Exclusive roster buckets keep out-of-universe data out of the
   // denominator. Raw all-row counters above are retained for diagnosis.
   if(scoped)scoped[disputed?'conflict':quality]++;
   const saved=staged.get(code);
   const usable=!disputed&&saved&&saved.at<=at&&bound&&retained;
   if(movement?.candidate(row)){
    const m=result.movement;
    m.candidates++;
    const move=usable?saved.move:null;
    const pub=m.publication;
    if(scoped&&pub){
     pub.candidates++;
     const evaluated=typeof move?.hit==='boolean';
     if(disputed)pub.conflict++;
     else if(quality==='beforeReceipt'||quality==='afterReceipt'){
      pub[quality]++;
      if(evaluated&&quality==='afterReceipt')pub.expiredAfterEvaluation++;
     }else if(quality==='usableTime'&&quoteUseEligibility(row,at).canNotify){
      pub.withinWindow++;
      // The quote can still be current after the K baseline was withdrawn.
      // Keep the original evaluation below, never count it as current here.
      const unchanged=movementChecks.get(move);
      if(evaluated&&(move.expiresAt==null||Number.isSafeInteger(move.expiresAt)&&at<=move.expiresAt)&&
         (!unchanged||unchanged())){
       pub.evaluated++;
       if(move.hit)pub.hits=(pub.hits??0)+1;
      }
     }else pub.unresolved++;
    }
    if(typeof move?.hit==='boolean'){
     m.evaluated++;
     if(move.hit)m.hits=(m.hits??0)+1;
    }else{
     const reason=move?.reason||'notAssessed';
     m.missingByReason[reason]=(m.missingByReason[reason]||0)+1;
    }
   }
   if(!usable)continue;
   const summary=summarizeChecks(saved.ruleChecks);
   if(!summary){result.errors++;continue;}
   result.assessedInBatches++;
   if(saved.reused)result.reusedInBatches++;
   const missingInput=!Number.isFinite(row.pct)||!discoveryMeasures(row);
   result[summary.excluded&&!missingInput?'excluded':summary.complete?'completed':'insufficient']++;
   if(summary.hits.length)result.matchedStocks++;
   result.matchedChecks+=summary.hits.length;
   for(const p of patterns){
    if(summary.checked.includes(p.id))p.checked++;
    if(summary.hits.includes(p.id))p.hits++;
   }
   // A stale assessment is historical evidence only. The radar rechecks
   // the tick, history, trading session and evaluation key again at dequeue.
   if(saved.key!==null&&quoteUseEligibility(row,at).canNotify)prepared.set(code,saved);
   else if(saved.key!==null&&check?.screeningEligible&&row.receivedAt>=startedAt)
    basePrepared.set(code,saved);
  }
  for(const p of patterns){
   p.excluded=result.excluded;
   p.insufficient=result.assessedInBatches-p.excluded-p.checked;
  }
  const m=result.movement;
  if(m&&m.candidates>0&&m.evaluated===m.candidates&&!result.duplicateCodes&&!errors)m.hits??=0;
  result.notAssessed=groups.size-result.assessedInBatches;
  const pub=m?.publication;
  if(pub?.candidates>0&&pub.evaluated===pub.candidates&&!result.duplicateCodes&&!errors)pub.hits??=0;
  // Base completion is about a bound roster and the time of its own round.
  // Neither completion nor publication speed certifies any instantaneous use.
  const elapsed=Number.isSafeInteger(at)&&Number.isSafeInteger(startedAt)&&at>=startedAt?at-startedAt:null;
  const bound=session.status==='continuous'&&!!result.rosterSha256&&result.listings.receivedAt<=startedAt;
  const comparable=bound&&previous?.captureSession?.status==='continuous'&&
   previous.captureSession.endWindow===session.endWindow&&previous.listings?.day===day&&
   previous.rosterSha256===result.rosterSha256&&previous.listings.receivedAt===result.listings.receivedAt&&
   previous.listings.expected===result.listings.expected&&previous.snapshotVersion!==version&&
   Number.isSafeInteger(previous.publishedAt)&&previous.publishedAt>0&&previous.publishedAt<=startedAt&&
   aShareCalendarDate(previous.publishedAt)===day;
  if(base)base.unverified=base.expected-base.eligible-base.expired;
  result.speedCoverage=bound?speedCoverage(groups,roster,at,disputedCodes,startedAt):null;
  // Post-market format observations have a separate scope. They cannot
  // populate the continuous-session coverage or certify a minute interval.
  if(!bound&&session.startWindow==='post-market'&&session.endWindow==='post-market'&&
     result.rosterSha256&&result.listings.receivedAt<=startedAt){
    for(const code of roster.codes){
      const row=groups.get(code);
      if(row?.code===code&&row.receivedAt>=startedAt&&!disputedCodes.has(code))
        addTencentCheck(result,row,at,day);
    }
  }
  const baseMs=REFRESH_LAYERS.allMarket.producerMs;
  result.cadence={baseMs,focusMs:REFRESH_LAYERS.focus.producerMs,focusMaxGapMs:REFRESH_LAYERS.focus.maxGapMs,
   instantMaxAgeMs:QUOTE_NOTIFY_MAX_AGE_MS,elapsedMs:elapsed,publicationGapMs:comparable?at-previous.publishedAt:null,
   withinBudget:bound&&elapsed!==null?elapsed<=baseMs:null,
   rosterComplete:bound?base.eligible===base.expected&&base.missingPct===0:null,
   missing:result.listings?.missing??null};
  // Extend the original committed receipt in place. This projection cannot
  // affect admission, prepared decisions, notifications or quote storage.
  try{result.quoteGovernance=require('./market-governance-projection').marketQuoteGovernance({rows,roster,acquisition:result,disputedCodes});}
  catch{result.quoteGovernance={schemaVersion:1,status:'unavailable',reason:'PROJECTION_UNAVAILABLE',
   complete:false,imputed:false,verifiedIndependent:false,canTrade:false,canNotify:false};}
  return {result,prepared,basePrepared};
 }
 return {onPrimary,onBatch,finish:()=>pending,commit};
}
module.exports={createMarketBatchEvidence,speedCoverage};
