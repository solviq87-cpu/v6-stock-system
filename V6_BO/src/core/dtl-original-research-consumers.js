'use strict';

// Fixed adapters for original read-only research functions. Private JSON
// supplies evidence and original method declarations, never executable code.
const path=require('node:path');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const {originalMarketInputIdentities,matchesDeclaredRow}=require('./dtl-original-market-consumers');
const {projectLiquidityRerun}=require('./dtl-original-liquidity-rerun');
const {dailyEligibilityProjection}=require('./dtl-original-pattern-eligibility-rerun');
const {aShareCalendarDate}=require('./a-share-calendar');
const {researchInstant}=require('./observed-market-timing');
const {digest}=require('./research-workspace-store');
const sha=raw=>createHash('sha256').update(raw).digest('hex');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const label=x=>typeof x==='string'&&x.length<=160&&!!x.trim();
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const adverse=x=>!object(x)||['retracted','withdrawn','revoked','conflict','sourceConflict','quoteSourceConflict','synthetic','mock','simulated','fixture'].some(k=>x[k]===true)||
 ['retracted','withdrawn','revoked','conflict','invalid','simulated'].includes(x.status);
const rowsOf=(x,max=5000)=>Array.isArray(x)&&x.length>0&&x.length<=max&&x.every(r=>!adverse(r));
const unique=values=>[...new Set(values)].sort();
const fromTo=(dates,r)=>dates.length>0&&dates[0]===r.coverageStart&&dates.at(-1)===r.coverageEnd;
const inside=(a,b)=>a===b||a.startsWith(b+path.sep);
const flags={canTrade:false,canNotify:false,acceptanceClaimed:false};
const proofs=new WeakMap();
const clockFields=['knownAt','recordedAt','firstKnownAt','receivedAt','availableAt','quoteAt','sourceTimestamp'];
function boundClock(row,asOf){
 return clockFields.every(k=>!Object.hasOwn(row,k)||researchInstant(row[k])!==null&&researchInstant(row[k])<=asOf);
}
function scopeRows(rows,receipt,asOf,{dateKey='date',requiredClock='knownAt',requireSource=true}={}){
 return rowsOf(rows)&&fromTo(unique(rows.map(r=>r[dateKey])),receipt)&&rows.every(r=>
  day(r[dateKey])&&day(receipt.coverageStart)&&day(receipt.coverageEnd)&&r[dateKey]>=receipt.coverageStart&&r[dateKey]<=receipt.coverageEnd&&
  (!requireSource||r.source===receipt.source)&&Number.isSafeInteger(r[requiredClock])&&r[requiredClock]>0&&
  aShareCalendarDate(r[requiredClock])>=r[dateKey]&&r[requiredClock]<=receipt.knownAt&&
  boundClock(r,asOf)&&(!Object.hasOwn(r,'recordedAt')||r.recordedAt>=r[requiredClock]&&r.recordedAt<=receipt.recordedAt));
}
const measured=(projection,count)=>({projection,count});

function sourceScope(data,r,asOf){
 const snapshots=data.snapshots;
 if(r.priceBasis!=='unadjusted'||!scopeRows(snapshots,r,asOf,{dateKey:'tradeDate'})||
  snapshots.some(s=>s.licenseScope!==r.licenseScope||s.priceBasis!==r.priceBasis))return null;
 const {auditRegisteredSourceReadiness}=require('./data-source-readiness-audit');
 const audit=auditRegisteredSourceReadiness({asOf,commercialLedger:data.commercialLedger});
 const scope=audit.routes.find(route=>route.id===r.source)?.commercialReview;
 const license=scope?.currentLicenseDeclarations.find(e=>e.scope===r.licenseScope&&e.currentDeclaredStatus==='declared-permitted'&&e.observedAt<=r.knownAt);
 if(!license||typeof data.licenseDocument!=='string'||!data.licenseDocument.length||sha(data.licenseDocument)!==license.documentSha256)return null;
 const coverage=require('./factor-daily-research-cycle').projectRecentMarketCoverage({calendar:data.calendar,snapshots,windowStart:r.coverageStart,asOf});
 if(coverage.denominator!==snapshots.length||coverage.observedDays!==coverage.denominator||coverage.ignoredSnapshots!==0)return null;
 return measured({status:'observed-source-scope',route:r.source,license,dimensionCoverage:coverage.dimensionCoverage,
  sameWindow:{denominator:coverage.denominator,completeDays:coverage.completeDays},sourceLicenceCertified:false},coverage.observedDays);
}

function isOriginalJournalEvent(entry,kind,asOf){
 if(adverse(entry))return false;
 const {hash:identity,...body}=entry;
 return hash(identity)&&digest(body)===identity&&entry.inputHash===digest({kind,data:entry.data})&&
  entry.schemaVersion===1&&entry.kind===kind&&entry.researchOnly===true&&entry.canTrade===false&&entry.canNotify===false&&
  entry.productionWeightsChanged===false&&Number.isSafeInteger(entry.recordedAt)&&entry.recordedAt>0&&entry.recordedAt<=asOf&&object(entry.data);
}
function isOriginalFreeze(entry,asOf){
 if(!isOriginalJournalEvent(entry,'diagnostic',asOf))return false;
 const freeze=entry.data;
 return !adverse(freeze)&&freeze.type==='daily-pick-freeze'&&day(freeze.day)&&Number.isSafeInteger(freeze.at)&&
  aShareCalendarDate(freeze.at)===freeze.day&&freeze.at<=entry.recordedAt&&
  Array.isArray(freeze.selected)&&Array.isArray(freeze.controls);
}
function originalArchiveHistory(files,asOf){
 if(!rowsOf(files,2000))return null;
 const history=new Map();
 let prior=null;
 for(const file of files){
  if(typeof file.text!=='string'||!hash(file.sha256)||sha(file.text)!==file.sha256)return null;
  const entry=JSON.parse(file.text);
  if(!isOriginalJournalEvent(entry,'analysis',asOf)||!Number.isSafeInteger(entry.sequence)||entry.sequence<1||
   !Number.isSafeInteger(entry.revision)||entry.revision<1||entry.revision>entry.sequence||
   typeof entry.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(entry.requestId)||
   (entry.sequence===1?entry.previousHash!==null:!hash(entry.previousHash))||
   prior&&(entry.sequence<=prior.sequence||entry.recordedAt<prior.recordedAt||
    entry.sequence===prior.sequence+1&&entry.previousHash!==prior.hash)||!code(entry.data.symbol)||
   !label(entry.data.provider)||!Number.isSafeInteger(entry.data.asOf)||entry.data.asOf>entry.recordedAt)return null;
  const key=entry.data.symbol+'|'+entry.data.provider;
  if(!history.has(key))history.set(key,[]);
  history.get(key).push(entry);
  prior=entry;
 }
 return history;
}
function verifiedReviewObservation(row,formationDay,w,history,knownAt,asOf,expectedDates){
 const {originalWindowObserved}=require('./pick-review-diagnostics');
 if(!history||!originalWindowObserved(row,w,knownAt))return false;
 const calendar=require('./research-calendar-source').readResearchCalendar({asOf:w.receivedAt,symbol:row.code});
 const formed=calendar.tradeDates.indexOf(formationDay),dates=calendar.tradeDates.slice(formed+1,formed+1+w.days);
 if(calendar.status!=='available'||formed<0||dates.length!==w.days||dates.at(-1)!==w.target||
  (expectedDates&&!isDeepStrictEqual(expectedDates,dates))||
  (row.calendarHash!=null&&row.calendarHash!==calendar.metadata.sha256)||
  (w.windowEvidenceDates!==undefined&&!isDeepStrictEqual(w.windowEvidenceDates,dates)))return false;
 const archives=history.get(row.code+'|'+row.source)??[];
 const original=archives.find(e=>e.hash===w.archiveHash);
 if(!original)return false;
 const {reviewOriginalPriceWindow}=require('./daily-pick-review');
 const recorded=reviewOriginalPriceWindow(row,dates,w.days,[original],w.receivedAt);
 if(recorded.status!=='observed'||recorded.archiveHash!==w.archiveHash||recorded.observationHash!==w.observationHash||
  recorded.receivedAt!==w.receivedAt||!isDeepStrictEqual(recorded.ohlc,w.ohlc)||Math.abs(recorded.changePct-w.changePct)>1e-8)return false;
 // Run the currently supplied archive prefix as well so a later conflicting
 // revision or withdrawal cannot inherit the earlier observed result.
 return reviewOriginalPriceWindow(row,dates,w.days,archives,asOf).status==='observed';
}

function producerExclusion(data,r,asOf){
 const raw=data.freezeEvent;
 if(!object(raw)||typeof raw.text!=='string'||!hash(raw.sha256)||sha(raw.text)!==raw.sha256)return null;
 const event=JSON.parse(raw.text);
 if(!isOriginalFreeze(event,asOf)||event.recordedAt>r.recordedAt||event.data.at>r.knownAt||
  event.data.day!==r.coverageStart||event.data.day!==r.coverageEnd||!label(event.data.rule)||
  (event.data.ruleFingerprint!=null&&!hash(event.data.ruleFingerprint))||
  (r.freezeHash!==undefined&&event.hash!==r.freezeHash))return null;
 const controls=event.data.controls;
 const controlIndex=r.decisionId==null?r.controlIndex:controls.findIndex(c=>c?.decisionId===r.decisionId);
 const row=controls[controlIndex];
 if(adverse(row)||!code(row.code)||row.role!=='blocked'||row.source!==r.source||row.exclusionKind!==r.exclusionKind||
  (r.symbol!==undefined&&row.code!==r.symbol)||!label(row.decisionStage)||typeof row.reason!=='string'||!row.reason.trim()||
  (r.decisionId==null?raw.sha256!==r.freezeEventFileSha256:
   controls.filter(c=>c?.decisionId===r.decisionId).length!==1||row.decisionId!==r.decisionId))return null;
 if(!boundClock(row,event.data.at)||
  (row.quoteAt!=null&&row.receivedAt!=null&&researchInstant(row.quoteAt)>researchInstant(row.receivedAt)))return null;
 const {controlInputs}=require('./daily-pick-review');
 const {dailyDiagnostics}=require('./pick-review-diagnostics');
 const reviewed=data.reviewRow;
 let windows=[];
 if(reviewed!==undefined){
  if(adverse(reviewed)||reviewed.freezeHash!==event.hash||reviewed.at!==event.data.at||
   reviewed.freezeRecordedAt!==event.recordedAt||(reviewed.receivedAt??null)!==(row.receivedAt??null)||
   (reviewed.decisionId??null)!==(row.decisionId??null)||
   !isDeepStrictEqual(controlInputs(reviewed),controlInputs(row))||
   !Array.isArray(reviewed.windows)||reviewed.windows.filter(w=>w?.days===1).length!==1)return null;
  const observation=reviewed.windows.find(w=>w?.days===1);
  if(observation.status==='observed'){
   const history=originalArchiveHistory(data.archiveEvents,asOf);
   if(!verifiedReviewObservation(reviewed,event.data.day,observation,history,r.knownAt,asOf))return null;
   windows=[observation];
  }
 }
 const diagnostics=dailyDiagnostics([event],[{...row,freezeHash:event.hash,at:event.data.at,windows}],null,asOf);
 return measured({identity:{freezeEventFileSha256:raw.sha256,freezeHash:event.hash,controlIndex,code:row.code,
  day:event.data.day,at:event.data.at,receivedAt:row.receivedAt??null,rule:event.data.rule,ruleFingerprint:event.data.ruleFingerprint??null,
  decisionId:row.decisionId??null},control:controlInputs(row),observedOutcome:windows.length>0,
 controls:diagnostics.controls},1);
}

function auctionMethod(data,r,asOf){
 const {method,bars}=data;
 if(adverse(method)||method.id!==r.methodId||method.version!==r.methodVersion||sha(JSON.stringify(method))!==r.methodHash||
  !scopeRows(bars,r,asOf)||bars.some(b=>b.volumeUnit!=='shares'||b.priceBasis!=='unadjusted'))return null;
 const projection=require('./market-mechanism-risk').projectAuctionIntradayWindows(bars,{thresholds:method.thresholds});
 if(projection.status!=='descriptive-unverified'||!projection.symbols.some(s=>s.auctionGapPct!==null&&s.openPrice!==null)||
  projection.symbols.some(s=>s.verdict!=='measured-against-caller-thresholds'))return null;
 return measured(projection,projection.symbols.length);
}

function eventChain(data,r,asOf){
 const docs=data.documents;
 if(!rowsOf(docs,2000)||!label(data.subject)||!['internal-research','historical-research','personal-research'].includes(data.licenseScope)||
  !scopeRows(docs,r,asOf)||docs.some(d=>d.subject!==data.subject||
  typeof d.originalDocument!=='string'||!d.originalDocument.length||sha(d.originalDocument)!==d.originalDocumentSha256||!Number.isSafeInteger(d.revision)||d.revision<1||
  !Number.isSafeInteger(d.publishedAt)||aShareCalendarDate(d.publishedAt)!==d.date))return null;
 const chain=require('./research-announcement-chain').createAnnouncementChain();
 const byId=new Map();
 for(const d of docs){
  const parent=d.supersedes==null?null:byId.get(d.supersedes);
  if(parent?(d.revision!==parent.revision+1||d.knownAt<parent.knownAt):d.revision!==1)return null;
  if(chain.add(d).status!=='ok')return null;
  byId.set(d.id,d);
 }
 const resolved=chain.resolveEffective(data.subject,asOf);
 const current=resolved.chains.find(c=>c.chainRoot===r.eventId);
 if(resolved.status!=='ok'||!current||current.revoked||byId.get(current.effectiveId)?.revision!==r.revision)return null;
 return measured(current,current.history.length);
}

function recoveryContract(data,r,asOf){
 const {contract,anchor,tradeDates,dimensions}=data;
 if(adverse(contract)||contract.id!==r.contractId||contract.version!==r.contractVersion||
  !isDeepStrictEqual(contract.dimensions,r.dimensions)||adverse(anchor)||anchor.kind!=='extreme-end'||
  typeof anchor.originalDeclaration!=='string'||!anchor.originalDeclaration.length||sha(anchor.originalDeclaration)!==anchor.receiptHash||
  !day(anchor.date)||anchor.date!==r.coverageStart||
  !scopeRows([anchor],{...r,coverageEnd:r.coverageStart},asOf)||
  !Array.isArray(tradeDates)||tradeDates.length>5000||!fromTo(tradeDates,r)||!object(dimensions))return null;
 const originalDimensions={};
 for(const dim of contract.dimensions){
  if(!require('./observed-market-regime').RECOVERY_DIMENSIONS.includes(dim))return null;
  const series=dimensions[dim];
  if(!scopeRows(series,r,asOf,{requireSource:false})||series.some(x=>!label(x.source)||!label(x.scope)||!label(x.unit)||!label(x.version)||!hash(x.receiptHash)))return null;
  originalDimensions[dim]=series.map(row=>({...row,knownAt:aShareCalendarDate(row.knownAt)}));
 }
 const projection=require('./observed-market-regime').projectRecoveryOrder({tradeDates,troughDate:anchor.date,
  dimensions:originalDimensions,thresholds:contract.thresholds,asOf:aShareCalendarDate(asOf)});
 if(!contract.dimensions.every(d=>hash(projection.dimensions[d]?.seriesFingerprint)))return null;
 return measured(projection,contract.dimensions.length);
}

function datedTradingRule(data,r,asOf){
 const keys=['isST','suspended','tradable'];
 if(data.ruleVersion!==r.ruleVersion||data.stHandling!==r.stHandling||!scopeRows(data.sessions,r,asOf))return null;
 const {atLockedLimit,limitPct,historicalSecurityState,invalidHistoricalStatus}=require('../strategy/historical-session');
 const {assertUnadjustedExecutionPriceBasis}=require('./historical-execution-price-basis');
 const checked=[];
 for(const session of data.sessions){
  const {stock,bar,prior,date}=session;
  if(adverse(stock)||adverse(bar)||adverse(prior)||!r.boardTypes.includes(stock.market)||
   !code(stock.code??stock.symbol)||bar.date!==date||!day(prior.date)||prior.date>=date||
   ![stock,bar,prior].every(x=>boundClock(x,asOf))||
   !Number.isSafeInteger(prior.knownAt)||aShareCalendarDate(prior.knownAt)<prior.date||
   !Number.isSafeInteger(bar.statusKnownAt)||!Number.isSafeInteger(bar.limitKnownAt)||
   bar.priceBasis!=='unadjusted'||prior.priceBasis!=='unadjusted')return null;
  for(const item of [stock,bar,prior])assertUnadjustedExecutionPriceBasis(item);
  const state=historicalSecurityState(stock,bar);
  if(invalidHistoricalStatus(state)||!keys.every(k=>typeof state[k]==='boolean')||
   (bar.code??bar.symbol)!==(stock.code??stock.symbol)||(prior.code??prior.symbol)!==(stock.code??stock.symbol))return null;
  const buy=atLockedLimit(bar,prior,stock,'buy'),sell=atLockedLimit(bar,prior,stock,'sell');
  if(!finite(buy.boundary)||!finite(sell.boundary))return null;
  checked.push({date,code:stock.code??stock.symbol,board:stock.market,state,
   ratePct:limitPct({...stock,...state},date,bar),buy,sell,actualFillVerified:false});
 }
 if(!r.boardTypes.every(b=>checked.some(row=>row.board===b)))return null;
 return measured(checked,checked.length);
}

function frozenCohort(data,r,asOf){
 const {calendar,reviews,freezeEvents,archiveEvents}=data;
 if(!isDeepStrictEqual(calendar,r.calendar)||!rowsOf(reviews)||!rowsOf(freezeEvents)||
  !hash(calendar.hash)||sha(JSON.stringify(calendar.tradeDates))!==calendar.hash)return null;
 const freezes=new Map();
 for(const entry of freezeEvents){
  if(!isOriginalFreeze(entry,asOf)||freezes.has(entry.hash))return null;
  freezes.set(entry.hash,entry);
 }
 const expected=r.frozen;
 if(expected.length!==freezes.size||expected.some(f=>freezes.get(f.freezeHash)?.data.day!==f.signalDate))return null;
 const history=originalArchiveHistory(archiveEvents,asOf);
 if(!history)return null;
 const {frozenReviewInputProblem,projectFrozenReviewDiagnostics}=require('./pick-review-diagnostics');
 const horizons=unique(expected.flatMap(f=>f.horizons)).map(Number);
 if(!horizons.every(h=>[1,3,5,10,20].includes(h)))return null;
 const byFreeze=new Map(expected.map(f=>[f.freezeHash,f])),seen=new Set(),outcomes=new Set();
 const verifiedReviews=[];
 for(const review of reviews){
  if(!day(review.day)||!Array.isArray(review.rows)||review.rows.length>2000)return null;
  const verifiedRows=[];
  for(const row of review.rows){
   if(adverse(row))return null;
   const entry=freezes.get(row.freezeHash),binding=byFreeze.get(row.freezeHash);
   const id=row.freezeHash+'|'+row.code;
   if(!entry||!binding||seen.has(id)||review.day!==entry.data.day||row.at!==entry.data.at||
    row.freezeRecordedAt!==entry.recordedAt||!Array.isArray(row.windows))return null;
   const original=[...entry.data.selected,...entry.data.controls].find(s=>s?.code===row.code&&s.role===row.role);
   if(adverse(original)||['decisionId','price','quoteAt','receivedAt','source','priceBasis','score'].some(k=>(row[k]??null)!==(original[k]??null))||
    (row.strategyAt!=null&&row.strategyAt!==original.strategyAt)||
    (row.calendarHash!=null&&original.calendarHash!=null&&row.calendarHash!==original.calendarHash))return null;
   const frozen={...original,freezeHash:entry.hash,at:entry.data.at,freezeRecordedAt:entry.recordedAt};
   if(frozenReviewInputProblem(frozen,review.day,asOf))return null;
   // Review rows can carry windows, but only the actual frozen row supplies
   // the decision facts and eligibility clocks used in the diagnostics.
   const windows=[];
   const formed=calendar.tradeDates.indexOf(review.day);
   for(const h of binding.horizons){
    const options=row.windows.filter(w=>w?.days===h),w=options[0];
    const windowDates=calendar.tradeDates.slice(formed+1,formed+1+h);
    if(options.length!==1||w.target!==calendar.tradeDates[formed+h])return null;
    if(w.status==='observed'){
     const archiveRow={...frozen,calendarHash:row.calendarHash??frozen.calendarHash};
     if(!verifiedReviewObservation(archiveRow,review.day,w,history,asOf,asOf,windowDates))return null;
     outcomes.add(id+'|'+h);
    }
    windows.push(w);
   }
   verifiedRows.push({...frozen,windows});
   seen.add(id);
  }
  verifiedReviews.push({day:review.day,rows:verifiedRows});
 }
 if(!outcomes.size||freezeEvents.some(e=>[...e.data.selected,...e.data.controls].some(row=>!seen.has(e.hash+'|'+row.code))))return null;
 const projection=horizons.map(horizonDays=>projectFrozenReviewDiagnostics(verifiedReviews,{asOf,horizonDays,
  edges:data.method?.edges,minSample:data.method?.minSample}));
 if(projection.some(p=>p.denominator.omittedRows!==0))return null;
 return measured(projection,outcomes.size);
}

function longWindow(data,r,asOf){
 const snapshots=data.snapshots;
 if(!scopeRows(snapshots,r,asOf,{dateKey:'tradeDate'})||snapshots.length!==r.rows.length||
  typeof r.scope!=='string'||snapshots.some(s=>s.universeBasis!==r.scope||s.turnoverScope!==r.scope||
   s.turnoverUnit!=='CNY'||s.indexId!==r.indexId))return null;
 const coverage=require('./factor-daily-research-cycle').projectRecentMarketCoverage({
  calendar:data.calendar,snapshots,windowStart:r.coverageStart,asOf});
 const originals=new Map(snapshots.map(s=>[s.tradeDate,s]));
 if(coverage.denominator!==snapshots.length||coverage.observedDays!==coverage.denominator||coverage.ignoredSnapshots!==0||
  !coverage.days.every((d,i)=>{
   const declared=r.rows[i],original=originals.get(d.tradeDate);
   const identity={date:d.tradeDate,source:d.source,scope:d.universeBasis,unit:d.turnoverUnit,receiptHash:d.receiptHash,
    version:original.version??original.dataVersion??original.sourceVersion??d.receiptHash,
    knownTimestamp:d.knownAt,recordedTimestamp:d.recordedAt,knownAtDay:aShareCalendarDate(d.knownAt),originalClocks:original};
   const additional={datasetId:original.datasetId,licenseScope:d.licenseScope,snapshotScope:original.snapshotScope,
    indexId:d.indexId,indexChangePct:d.indexChangePct,indexReturnPct:d.indexChangePct,flat:d.flat,
    indexReturnUnit:original.indexReturnUnit,indexReturn:original.indexReturn,
    universeCount:d.universeCount,turnoverAmount:d.turnoverAmount,turnoverScope:d.turnoverScope,turnoverUnit:d.turnoverUnit};
   return d.tradeDate===declared.date&&d.advancers===declared.advancers&&d.decliners===declared.decliners&&
    finite(d.turnoverAmount)&&d.turnoverAmount===declared.turnover&&finite(d.indexChangePct)&&
    matchesDeclaredRow(declared,identity,additional)&&matchesDeclaredRow(original,identity,additional);
  }))return null;
 const direction=require('./market-regime').projectIndexBreadthDivergence(coverage.days.map(d=>({date:d.tradeDate,
  indexReturnPct:d.indexChangePct,advancers:d.advancers,decliners:d.decliners,flat:d.flat??undefined,
  turnover:d.turnoverAmount})),{weakRebound:data.weakRebound});
 if(!direction.longWindow||!direction.earningEffect||direction.knownSessions!==snapshots.length)return null;
 const states=data.regimeRows;
 let regimes=null;
 if(states!==undefined){
  if(!scopeRows(states,r,asOf)||!states.every(s=>hash(s.definitionFingerprint)&&s.definitionFingerprint===states[0].definitionFingerprint))return null;
  regimes=require('./observed-market-regime').projectRegimeTransitions(states.map(s=>({date:s.date,knownAt:aShareCalendarDate(s.knownAt),regime:s.regime})),
   {tradeDates:coverage.days.map(d=>d.tradeDate),asOf:aShareCalendarDate(asOf)});
  if(regimes.status!=='observed-descriptive')return null;
 }
 return measured({direction,regimes},direction.knownSessions);
}

function intradayClock(data,r,asOf){
 const minuteRows=data.minuteRows,events=data.events;
 if(!rowsOf(minuteRows,20000)||!isDeepStrictEqual(minuteRows,r.rows)||!rowsOf(events,2000))return null;
 const minutes=new Map();
 for(const row of minuteRows){
  const minute=Date.parse(row.date+'T00:00:00+08:00')+row.minute*60000;
  if(row.source!==r.source||!hash(row.receiptHash)||row.knownAt>=minute+60000||
   row.recordedAt>r.recordedAt||row.knownAt>r.knownAt||!boundClock(row,asOf))return null;
  minutes.set(Math.floor(minute/60000),row);
 }
 if(!events.every(e=>{
  const eventAt=researchInstant(e.eventAt),minute=minutes.get(Math.floor(eventAt/60000));
  return eventAt!==null&&minute&&e.minuteReceiptHash===minute.receiptHash&&hash(e.eventReceiptHash);
 }))return null;
 const projection=require('./observed-market-timing').projectIntradayResponseChain(events,{asOf});
 if(projection.status!=='descriptive-unverified'||projection.events.some(e=>e.status==='invalid-clock-order-or-future')||
  !Object.values(projection.segmentSummary).some(x=>x.count>0))return null;
 return measured(projection,events.length);
}

function styleMembership(data,r,asOf){
 const cohorts=data.cohorts;
 if(r.styleBasis!=='total-market-cap'||!rowsOf(cohorts,50)||!fromTo(unique(cohorts.map(c=>c.day)),r)||
  unique(cohorts.map(c=>c.day)).length!==cohorts.length)return null;
 const {buildSizePartition}=require('./factor-size-style-evidence');
 const projection=[];
 for(const cohort of cohorts){
  if(!day(cohort.day)||!rowsOf(cohort.rows,500)||!hash(cohort.freezeHash)||
    !cohort.rows.every(row=>row.freezeHash===cohort.freezeHash&&Number.isSafeInteger(row.signalAt)&&
     row.signalAt<=r.knownAt&&aShareCalendarDate(row.signalAt)===cohort.day&&boundClock(row.sizeEvidence??{},row.signalAt)))return null;
  const result=buildSizePartition(cohort.rows,{provider:r.source,datasetId:r.datasetId,signalDay:cohort.day});
  if(result.status!=='declared-point-in-time-partition')return null;
  projection.push(result);
 }
 return measured(projection,projection.reduce((n,r)=>n+r.observed,0));
}

function ablationSample(data,r,asOf){
 const periods=data.periods,study=data.method;
 if(!Array.isArray(periods)||periods.length!==2||adverse(study))return null;
 const {definitionHash,...methodDefinition}=study;
 if(sha(JSON.stringify(methodDefinition))!==definitionHash)return null;
 const {pairedClusterInterval,assessAblationEvidence}=require('./research-stats-validity');
 const results=[];
 for(let i=0;i<periods.length;i++){
  const {scope,pairs}=periods[i]??{},expected=i===0?r.reference:r.independent;
  if(!isDeepStrictEqual(scope,expected)||!rowsOf(pairs)||!fromTo(unique(pairs.map(p=>p.day)),{
   coverageStart:expected.periodStart,coverageEnd:expected.periodEnd})||
   !isDeepStrictEqual(unique(pairs.map(p=>p.symbol)),unique(expected.symbols)))return null;
  const seen=new Set();
  for(const p of pairs){
   const k=p.day+'|'+p.symbol;
   if(seen.has(k)||!day(p.day)||!code(p.symbol)||!finite(p.baseline)||!finite(p.ablated)||
    !Number.isSafeInteger(p.knownAt)||p.knownAt<Date.parse(p.day+'T15:00:00+08:00')||
    !boundClock(p,asOf)||!hash(p.baselineReceiptHash)||!hash(p.ablatedReceiptHash))return null;
   seen.add(k);
  }
  // Recompute paired deltas from archived observations. No p-value, fee or
  // independent-sample claim is taken from the scheduler receipt.
  const interval=pairedClusterInterval(pairs.map(p=>({day:p.day,delta:p.baseline-p.ablated})));
  if(interval.status!=='ok')return null;
  const shared={cohortHash:scope.receiptHash,windowStart:scope.periodStart,windowEnd:scope.periodEnd,
   sampleCount:pairs.length,benchmarkId:study.benchmarkId,executionBasis:study.executionBasis,costBasis:study.costBasis};
  const mean=key=>pairs.reduce((n,p)=>n+p[key]/pairs.length,0);
  const assessment=assessAblationEvidence({kind:study.kind,subjectId:study.subjectId,minSample:study.minSample,
   baseline:{...shared,metric:mean('baseline')},ablated:{...shared,metric:mean('ablated')},
   independentPeriods:periods.length,independentSecurities:expected.symbols.length});
  if(assessment.status!=='descriptive-only')return null;
  results.push({assessment,interval});
 }
 return measured(results,results.reduce((n,r)=>n+r.interval.rows,0));
}

const ADAPTERS=Object.freeze({
 'source-scope-receipt':sourceScope,
 'producer-exclusion-receipt':producerExclusion,
 'auction-minute-method-receipt':auctionMethod,
 'event-original-receipt':eventChain,
 'recovery-contract-receipt':recoveryContract,
 'daily-eligibility-receipt':dailyEligibilityProjection,
 'trading-rule-contract-receipt':datedTradingRule,
 'liquidity-original-receipt':projectLiquidityRerun,
 'frozen-cohort-maturity':frozenCohort,
 'long-window-regime-accumulation':longWindow,
 'intraday-minute-clock':intradayClock,
 'style-membership-pit':styleMembership,
 'ablation-independent-sample':ablationSample,
});
const KEYS=Object.freeze(Object.keys(ADAPTERS));

function createOriginalResearchConsumers({evidence=null,asOf,journalDir=null}={}){
 const expected=evidence?require('./dtl-data-receipt-readiness').assessDtlDataReceiptReadiness({evidence,asOf}).rows:[];
 return Object.freeze(Object.fromEntries(KEYS.map(key=>[key,Object.freeze({
  consume({row,signal,researchOnly,canTrade}={}){
   const fail=status=>({ok:false,status});
   if(signal?.aborted||researchOnly!==true||canTrade!==false||row?.key!==key||row.status!=='ready-to-consume')
    return fail('original-consumer-admission-rejected');
   if(row.contentFingerprint!==expected.find(x=>x.key===key)?.contentFingerprint)
    return fail('original-readiness-binding-mismatch');
   const {originalEvidenceFile,originalFileSha256,...receipt}=evidence?.[key]??{};
   if(typeof originalEvidenceFile!=='string'||!path.isAbsolute(originalEvidenceFile)||!hash(originalFileSha256))
    return fail('original-input-reference-missing');
   if(journalDir&&inside(path.resolve(originalEvidenceFile),path.resolve(journalDir)))
    return fail('original-input-inside-rerun-output-rejected');
   let file;
   try{file=readBoundedJsonEvidence(originalEvidenceFile,{maxBytes:5*1024*1024,rejectPublic:true,localOnly:true,requireMode600:true});}
   catch{return fail('original-input-unreadable-or-invalid');}
   if(sha(file.raw)!==originalFileSha256)return fail('original-input-bytes-changed');
   const {schemaVersion,mode,originalKey,researchOnly:rawResearchOnly,canTrade:rawCanTrade,originalReceipt,payload}=file.data??{};
   if(schemaVersion!==1||mode!=='v6-dtl-original-research-rerun-input'||originalKey!==key||rawResearchOnly!==true||
    rawCanTrade!==false||adverse(file.data)||adverse(payload)||!isDeepStrictEqual(receipt,originalReceipt))
    return fail('original-input-does-not-support-ready-receipt');
   let measured;
   try{measured=ADAPTERS[key](payload,originalReceipt,asOf);}
   catch{return fail('original-projection-input-rejected');}
   if(signal?.aborted||!measured||!Number.isSafeInteger(measured.count)||measured.count<=0)
    return fail('original-input-does-not-support-ready-receipt');
   const result={ok:true,status:'original-'+key+'-projection-consumed',projection:measured.projection,...flags};
   proofs.set(result,{key,proof:Object.freeze({originalFileSha256,projectionSha256:sha(JSON.stringify(measured.projection)),observations:measured.count})});
   return result;
  },
  withdraw({row,signal,researchOnly,canTrade}={}){
   return researchOnly===true&&canTrade===false&&!signal?.aborted&&row?.key===key&&row.status!=='ready-to-consume'
    ?{ok:true,status:'original-readonly-projection-withdrawn',projection:null,...flags}
    :{ok:false,status:'original-consumer-admission-rejected'};
  },
 })])));
}
function readOriginalResearchProjectionProof(key,result){
 const issued=proofs.get(result);
 return issued&&issued.key===key?issued.proof:null;
}
function originalResearchInputIdentities(evidence,{readyKeys=null}={}){
 return originalMarketInputIdentities(evidence,{readyKeys},KEYS);
}
module.exports={ORIGINAL_RESEARCH_CONSUMER_KEYS:KEYS,createOriginalResearchConsumers,
 originalResearchInputIdentities,readOriginalResearchProjectionProof};
