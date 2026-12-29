'use strict';
/** Derive observed A-share breadth from an explicitly sourced, dated universe.
 * Never substitute neutral/synthetic values when coverage is insufficient. */
const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {classifyQuoteTime,snapshotCaptureWindow}=require('./market-snapshot-quote-time');
const {returnDistribution}=require('./return-distribution');
const CODE=/^\d{6}$/;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;
// Qualified decision coverage also checks source identity. Both views exclude
// explicit adverse observations; contradictory duplicates never win by order.
const fakeSource=s=>typeof s==='string'&&/(?:simulat|synthetic|fixture|mock|demo|(?:^|[-_:])test(?:$|[-_:]))/i.test(s);
const artificial=x=>['synthetic','simulated','mock','fixture','testSample'].some(k=>x?.[k]!==undefined&&x[k]!==false);
// Explicit malformed or withdrawn evidence cannot support coverage, even when
// a first-seen historical display count is retained for audit.
const conflict=x=>['sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>x?.[k]!==undefined&&x[k]!==false)||
 ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>x?.[k]!=null)||
 ['evidenceStatus','quoteStatus'].some(k=>typeof x?.[k]==='string'&&/^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired)$/i.test(x[k].trim()));
const identityFields=['code','symbol','pctChange','amount','limitUp','limitDown','vendorQuoteAt','source','provider','latestPrice','volumeLots'];
const {positiveTradeVolume,quoteMeasureFields,amountReadout,quoteFloatCapCny,negativeQuoteDeclaration,declaredDelayedQuote,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const {researchInstant}=require('./observed-market-timing');
const disqualified=row=>negativeQuoteDeclaration(row)||declaredDelayedQuote(row);
function qualifyDecisionBreadth(snapshot,minCoverage,asOf){
 // Preserve dated breadth research. Once a quote clock is supplied, a
 // missing constituent timestamp cannot silently become a daily observation.
 const timed=snapshot.stocks.some(s=>s&&['quoteAt','vendorQuoteAt','quoteFreshness'].some(k=>Object.hasOwn(s,k)));
 const now=researchInstant(asOf),receipt=researchInstant(snapshot.retrievedAt);
 const {invalidStart}=snapshotCaptureWindow(snapshot);
 const timely=row=>{
  if(disqualified(row))return false;
  if(!timed)return true;
  const at=Object.hasOwn(row,'vendorQuoteAt')?row.vendorQuoteAt:row.quoteAt;
  if(Object.hasOwn(row,'quoteAt')&&row.quoteAt!==at)return false;
  const received=Object.hasOwn(row,'receivedAt')?researchInstant(row.receivedAt):receipt;
  if(now===null||received===null||received>now||at>received||
     (snapshot.retrievedAt!==undefined&&(receipt===null||received>receipt||receipt>now)))return false;
  return classifyQuoteTime({vendorQuoteAt:at},{requestDate:snapshot.date,retrievedAt:now,
   originalRetrievedAt:received,invalidStart,maxAgeMs:QUOTE_NOTIFY_MAX_AGE_MS}).quoteTimeStatus==='recent-source-unverified';
 };
 const accepted=new Map(),rejected=new Set();
 for(const row of snapshot.stocks){
  const id=row?.code??row?.symbol;
  if(typeof id!=='string'||!CODE.test(id)||rejected.has(id))continue;
  const prior=accepted.get(id);
  const valid=timely(row)&&comparableReturn(row)&&!(row.code!=null&&row.symbol!=null&&row.code!==row.symbol)&&
   (row.source==null||row.source===snapshot.source)&&!(row.limitUp===true&&row.limitDown===true);
  if(!valid||prior&&identityFields.some(k=>!Object.is(prior[k]??null,row[k]??null))){
   accepted.delete(id);rejected.add(id);continue;
  }
  if(!prior)accepted.set(id,row);
 }
 const sourceOK=snapshot.historicalOnly!==true&&!disqualified(snapshot)&&!artificial(snapshot)&&!conflict(snapshot)&&!fakeSource(snapshot.source);
 const qualifiedObserved=sourceOK?accepted.size:0,coverage=qualifiedObserved/snapshot.universeSize;
 const decisionUsable=qualifiedObserved>0&&coverage>=minCoverage&&qualifiedObserved<=snapshot.universeSize;
 const up=sourceOK?[...accepted.values()].filter(r=>r.pctChange>0).length:0;
 return {qualifiedObserved,decisionCoverage:+coverage.toFixed(4),rejectedDecisionSymbols:rejected.size,
  decisionUsable,decisionBreadthScore:decisionUsable?+(100*up/qualifiedObserved).toFixed(2):null,
  decisionMissingReason:decisionUsable?null:snapshot.historicalOnly===true?'historical-import-only':sourceOK?'qualified-market-coverage-insufficient':'unqualified-market-source'};
}
// Daily identity, limit coverage and breadth share the same eligible securities.
function observedRows(snapshot,outsideRange=null){
 const stocks=Array.isArray(snapshot?.stocks)?snapshot.stocks:[];
 const seen=new Map(),rows=[];
 let flagConflict=false;
 // Duplicate rows with contradictory returns: the security enters no
 // numerator (first-wins would let row order decide the breadth score).
 const pctByCode=new Map(),contradictory=new Set();
 for(const stock of stocks){
  const code=String(stock?.code??stock?.symbol??'');
  if(!CODE.test(code)||typeof stock?.pctChange!=='number')continue;
  if(pctByCode.has(code)&&pctByCode.get(code)!==stock.pctChange)contradictory.add(code);
  else pctByCode.set(code,stock.pctChange);
 }
 for(const stock of stocks){
  const code=String(stock?.code??stock?.symbol??'');
  const change=stock?.pctChange;
  if(outsideRange&&outsideRange.length<10&&CODE.test(code)&&Number.isFinite(change)&&Math.abs(change)>100)
   outsideRange.push({code,pctChange:change});
  if(!CODE.test(code)||contradictory.has(code)||!comparableReturn(stock))continue;
  const prior=seen.get(code);
  if(prior){
   if(prior.limitUp!==stock.limitUp||prior.limitDown!==stock.limitDown)flagConflict=true;
   continue;
  }
  if(stock.limitUp===true&&stock.limitDown===true)flagConflict=true;
  seen.set(code,stock);
  rows.push({code,stock});
 }
 return {rows,flagConflict};
}
function analyzeMarketBreadth(snapshot, options={}){
 const minCoverage=options.minCoverage??0.8;
 if(!Number.isFinite(minCoverage)||minCoverage<=0||minCoverage>1)throw Error('minCoverage须为(0,1]之间的有限数字');
 const {date,source,universeSize,stocks}=snapshot||{};
 if(!validDate(date)||typeof source!=='string'||!source.trim()||!Array.isArray(stocks)||!Number.isSafeInteger(universeSize)||universeSize<1)
  return {usable:false,reason:'缺少可信日期、来源、股票列表或市场总数'};
 const today=aShareCalendarDate(options.asOf??Date.now());
 if(date>today)return {usable:false,reason:'快照日期位于未来',date,source};
 // Descriptive distributions use bound receipts or explicit historical imports.
 // Reuse the accepted rows. Missing securities affect the bounds, never the observed mean.
 const changes=options.describeReturns===true&&!artificial(snapshot)&&!conflict(snapshot)&&stocks.every(row=>
   (!row?.tradeDate||row.tradeDate===date)&&(!row?.source||row.source===source)&&
   (row?.code==null||row.symbol==null||row.code===row.symbol))?[]:null;
 const outsideRange=[];
 const {rows,flagConflict}=observedRows(snapshot,changes&&snapshot.historicalOnly?outsideRange:null);
 let up=0,down=0,flat=0,limitUp=0,limitDown=0,amount=0,amountObserved=0;
 let limitUpFlagObserved=0,limitDownFlagObserved=0;
 for(const {stock} of rows){
  const change=stock.pctChange;
  if(typeof stock.limitUp==='boolean')limitUpFlagObserved++;
  if(typeof stock.limitDown==='boolean')limitDownFlagObserved++;
  changes?.push(change);
  if(change>0)up++;else if(change<0)down++;else flat++;
  if(stock.limitUp===true)limitUp++;
  if(stock.limitDown===true)limitDown++;
  if(typeof stock.amount==='number'&&Number.isFinite(stock.amount)&&stock.amount>=0){amount+=stock.amount;amountObserved++;}
 }
 const observed=rows.length,invalid=stocks.length-observed,coverage=observed/universeSize,qualified=qualifyDecisionBreadth(snapshot,minCoverage,options.asOf??Date.now());
 // Keep the original universe and report the actual qualified count even
 // when coverage blocks use. A failed gate is not missing coverage evidence.
 if(observed>universeSize)return {usable:false,reason:'有效股票数超过市场总数',date,source,observed,universeSize,...qualified,decisionUsable:false,decisionBreadthScore:null,decisionMissingReason:'observed-exceeds-universe'};
 if(coverage<minCoverage)return {usable:false,reason:'市场覆盖率不足',date,source,observed,universeSize,coverage:+coverage.toFixed(4),invalid,...qualified,decisionUsable:false,decisionBreadthScore:null,decisionMissingReason:'qualified-market-coverage-insufficient'};
 return {usable:true,date,source,observed,universeSize,coverage:+coverage.toFixed(4),invalid,up,down,flat,limitUp,limitDown,observedAmount:amountObserved&&Number.isFinite(amount)?amount:null,amountObserved,amountMissing:observed-amountObserved,
  ...qualified,
  // Preserve legacy explicit-flag tallies for existing callers. Published
  // research requires complete flags before calling a tally a market count.
  ...(options.requireLimitCoverage?{
   limitUp:!flagConflict&&limitUpFlagObserved===observed?limitUp:null,
   limitDown:!flagConflict&&limitDownFlagObserved===observed?limitDown:null,
   limitUpFlagObserved,limitDownFlagObserved,...(flagConflict?{limitFlagConflict:true}:{})
  }:{}),
  ...(outsideRange.length?{outsideRange}:{}),
  ...(changes?{distribution:describeReturns(changes,down,universeSize)}:{}),
  breadthScore:+(100*up/observed).toFixed(2),advanceDeclineRatio:down===0?null:+(up/down).toFixed(4),
  warning:'涨跌停数量只统计来源明确标记的股票；成交额为有效记录汇总，不代表交易所认证全市场成交额'};
}
function describeReturns(changes,down,total){
 const n=changes.length;
 changes.sort((a,b)=>a-b);
 const mean=values=>values.reduce((sum,x)=>sum+x,0)/values.length;
 return {medianPct:(changes[Math.floor((n-1)/2)]+changes[Math.floor(n/2)])/2,
  meanPct:mean(changes),declinerMeanPct:down?mean(changes.slice(0,down)):null,
  downShare:down/n,minimumDownShare:down/total,maximumDownShare:(down+total-n)/total,
  ...returnDistribution(changes)};
}
function comparableReturn(stock) {
 return typeof stock?.pctChange === 'number' && Number.isFinite(stock.pctChange) &&
   stock.pctChange >= -100 && stock.pctChange <= 100 && stock.suspended !== true &&
   stock.tradable !== false && stock.halt !== true &&
   ['volume','volumeLots'].every(key=>!Object.hasOwn(stock,key)||(Number.isFinite(stock[key])&&stock[key]>0)) &&
   !artificial(stock) && !conflict(stock);
}

// Current cross-section for the research terminal. Keep it separate from the
// existing request-date breadth, which can describe an older market snapshot.
function summarizeRecentStructure(snapshot, minCoverage = 0.8, options = {}) {
 const {originalRetrievedAt:asOf,invalidStart} = snapshotCaptureWindow(snapshot);
 // Preserve the capture-time view for historical callers, but live consumers
 // must age original quotes at their independent decision cutoff.
 const evaluatedAt=Object.hasOwn(options,'asOf')?options.asOf:asOf;
 const validEvaluation=Number.isSafeInteger(evaluatedAt)&&evaluatedAt>0&&evaluatedAt<=MAX_MARKET_INSTANT;
 const stocks = Array.isArray(snapshot?.stocks) ? snapshot.stocks : [];
 const {date, source, universeSize} = snapshot || {};
 const counts = new Map();
 for (const stock of stocks) {
   const code = stock?.code ?? stock?.symbol;
   counts.set(code, (counts.get(code) || 0) + 1);
 }
 const rows = [];
 const usableHeader = Number.isSafeInteger(asOf) && asOf > 0 && validEvaluation && evaluatedAt>=asOf && validDate(date) &&
   !invalidStart && !artificial(snapshot) && !conflict(snapshot) &&
   Number.isFinite(minCoverage) && minCoverage > 0 && minCoverage <= 1 &&
   date === aShareCalendarDate(asOf) && date === aShareCalendarDate(evaluatedAt) && typeof source === 'string' && source.trim() &&
   Number.isSafeInteger(universeSize) && universeSize > 0 && counts.size <= universeSize;
 if (usableHeader) {
   for (const stock of stocks) {
     const code = stock?.code ?? stock?.symbol;
     if (typeof code !== 'string' || !CODE.test(code) || counts.get(code) !== 1 || !comparableReturn(stock)) continue;
     if (artificial(stock) || conflict(stock) ||
         stock.code!=null && stock.symbol!=null && stock.code!==stock.symbol ||
         stock.source!=null && stock.source!==source || stock.limitUp===true && stock.limitDown===true) continue;
     const time = classifyQuoteTime(stock, {requestDate: date, retrievedAt: evaluatedAt, originalRetrievedAt: asOf, invalidStart});
     if (time.quoteTimeStatus === 'recent-source-unverified') rows.push(stock);
   }
 }
 const observed = rows.length;
 const amounts = rows.map(stock => stock.amount).filter(value => Number.isFinite(value) && value >= 0);
 const coverage = usableHeader ? observed / universeSize : null;
 const summary = {
   // Read-only arithmetic is available for declared fixture labels, never for an
   // explicitly adverse observation. Only the separate decision breadth gate
   // can qualify market evidence. Preserve the original source classification.
   source, sourceBasis:fakeSource(source)?'synthetic-or-test-label':'declared-unverified-source',
   researchOnly:true, decisionEligible:false, verifiedLive:false,
   date, asOf: Number.isFinite(asOf) ? asOf : null, evaluatedAt:validEvaluation?evaluatedAt:null,
   freshnessBasis:Object.hasOwn(options,'asOf')?'decision-cutoff':'historical-capture-cutoff', universeSize, observed, coverage,
   amountObserved: amounts.length, oldestQuoteAt: null, newestQuoteAt: null,
   minCoverage, quoteWindowMs: 90000, medianReturnPct: null, equalWeightReturnPct: null,
   upShare: null, turnoverHHI: null, observedAmountHHI: null, returnIqrPctPoints: null, returnPopulationSdPctPoints: null, status: 'insufficient-coverage', canTrade: false
 };
 if (!usableHeader || !observed || coverage < minCoverage) return summary;
 const changes = rows.map(stock => stock.pctChange).sort((a, b) => a - b);
 const mean = changes.reduce((sum, value) => sum + value, 0) / observed;
 const times = rows.map(stock => stock.vendorQuoteAt);
 const amount = amounts.reduce((sum, value) => sum + value, 0);
 const observedAmountHHI = Number.isFinite(amount) && amount > 0
   ? amounts.reduce((sum, value) => sum + (value / amount) ** 2, 0) : null;
 return {
   ...summary, status: 'observed-unverified',
   oldestQuoteAt: Math.min(...times), newestQuoteAt: Math.max(...times),
   medianReturnPct: (changes[Math.floor((observed - 1) / 2)] + changes[Math.floor(observed / 2)]) / 2,
   equalWeightReturnPct: mean,
   ...returnDistribution(changes),
   upShare: changes.filter(value => value > 0).length / observed,
   observedAmountHHI, turnoverHHI: amounts.length === universeSize ? observedAmountHHI : null
 };
}
// The live consumers share the original 15-second quote gate. Counts describe
// this acquisition's securities, never an independently certified whole market.
// A decision additionally requires the committed exchange roster and the exact
// original publication. Without that independent denominator, even a small,
// internally valid all-up sample is only a display sample.
function currentMarketUniverse(scope,now){
 const invalid=(reason,minCoverage=.8)=>({valid:false,reason,minCoverage});
 const minCoverage=scope?.minCoverage??.8;
 if(!Number.isFinite(minCoverage)||minCoverage<=0||minCoverage>1)return invalid('invalid-coverage-threshold',null);
 if(!Number.isSafeInteger(now)||now<1)return invalid('invalid-decision-clock',minCoverage);
 const roster=scope?.roster,a=scope?.acquisition,l=a?.listings;
 if(roster?.identity?.verifiedMembership!==true||!(roster.codes instanceof Set)||!(roster.boards instanceof Map)||
   !/^[a-f0-9]{64}$/.test(roster.sha256||'')||roster.day!==aShareCalendarDate(now)||
   roster.changes?.status==='differences-pending')return invalid('verified-current-roster-unavailable',minCoverage);
 if(!a||!l||a.captureSession?.status!=='continuous'||a.canTrade!==false||a.canNotify!==false||
   a.fullMarketCertified!==false||a.snapshotVersion!==scope.snapshotVersion||!/^[a-f0-9]{64}$/.test(a.snapshotVersion||'')||
   a.stockSnapshotAt!==scope.stockSnapshotAt||a.rosterSha256!==roster.sha256)return invalid('publication-identity-mismatch',minCoverage);
 if(![roster.receivedAt,a.startedAt,a.stockSnapshotAt,a.publishedAt].every(Number.isSafeInteger)||
   !(roster.receivedAt<=a.startedAt&&a.startedAt<=a.stockSnapshotAt&&a.stockSnapshotAt<=a.publishedAt&&a.publishedAt<=now)||
   l.day!==roster.day||l.receivedAt!==roster.receivedAt||l.expected!==roster.codes.size)return invalid('publication-clock-mismatch',minCoverage);
 if(![l.expected,l.covered,l.missing].every(value=>Number.isSafeInteger(value)&&value>=0)||
   !Number.isSafeInteger(l.covered+l.missing)||l.covered+l.missing!==l.expected||l.expected<1)return invalid('publication-coverage-metadata-invalid',minCoverage);
 const counts=roster.counts;
 if(!counts||typeof counts!=='object'||Array.isArray(counts))return invalid('roster-board-coverage-invalid',minCoverage);
 let expected=0;
 for(const [board,count] of Object.entries(counts)){
  if(!board||!Number.isSafeInteger(count)||count<1)return invalid('roster-board-coverage-invalid',minCoverage);
  expected+=count;
 }
 const members=new Map();
 for(const [code,board] of roster.boards){
  if(!roster.codes.has(code)||!Object.hasOwn(counts,board))return invalid('roster-board-coverage-invalid',minCoverage);
  members.set(board,(members.get(board)||0)+1);
 }
 const boardMapExact=roster.boards.size===roster.codes.size&&
  Object.entries(counts).every(([board,n])=>members.get(board)===n);
 if(expected!==roster.codes.size||!boardMapExact)return invalid('roster-board-coverage-invalid',minCoverage);
 return {valid:true,reason:null,minCoverage,roster,acquisition:a};
}
function currentMarketRows(input,now=Date.now(),scope=null){
 const {quoteUseEligibility,quoteChangePercent}=require('./quote-observation-view');
 const universe=currentMarketUniverse(scope,now),raw=Array.isArray(input)?input:[];
 const scoped=universe.valid?raw.filter(row=>universe.roster.codes.has(row?.code)):raw;
 const outsideUniverseRows=universe.valid?raw.length-scoped.length:null;
 const groups=new Map(),rows=[],byDirection={up:0,down:0,flat:0};
 const excluded={duplicate:0,identity:0,invalidChange:0,untraded:0,stale:0,conflict:0,unqualified:0};
 let invalidIdentityRows=0;
 for(const row of scoped){
  if(typeof row?.code!=='string'||!CODE.test(row.code)){invalidIdentityRows++;continue;}
  const group=groups.get(row.code)||[];group.push(row);groups.set(row.code,group);
 }
 for(const group of groups.values()){
  const row=group[0];let reason=null;
  if(group.length!==1)reason='duplicate';
  else if(row.symbol!=null&&row.symbol!==row.code||row.securityType!=null&&!['stock','a-share','A股'].includes(row.securityType))reason='identity';
  else if(quoteChangePercent(row)===null||row.pct < -100)reason='invalidChange';
  else if(row.suspended===true||row.halt===true||row.tradable===false||!positiveTradeVolume(row))reason='untraded';
  else{
   const q=quoteUseEligibility(row,now);
   if(q.quoteStatus==='stale')reason='stale';
   else if(q.missingReason==='conflicting-quote-evidence'||row.vendorQuoteAt!=null&&row.vendorQuoteAt!==row.quoteAt||
    row.quoteTimestamp!=null&&row.quoteTimestamp!==row.quoteAt)reason='conflict';
   else if(q.canTrade!==true||q.missingReason!==null||q.quoteStatus!=='recent-unverified'||
    row.priceBasis!=null&&row.priceBasis!=='unadjusted')reason='unqualified';
   else if(universe.valid&&(row.tradeDate!==universe.roster.day||row.priceBasis!=='unadjusted'||
    !Number.isSafeInteger(row.receivedAt)||row.receivedAt<universe.acquisition.startedAt||
    row.receivedAt>universe.acquisition.stockSnapshotAt||row.pctChange!=null&&row.pctChange!==row.pct))reason='unqualified';
  }
  if(reason)excluded[reason]++;
  else {rows.push(row);byDirection[row.pct>0?'up':row.pct<0?'down':'flat']++;}
 }
 const stamps=rows.map(row=>row.quoteAt),excludedSymbols=groups.size-rows.length;
 const universeSize=universe.valid?universe.roster.codes.size:null;
 const missingUniverseSymbols=universe.valid?universeSize-rows.length:null;
 const coverage=universe.valid?+(rows.length/universeSize).toFixed(4):null;
 let boardCoverage=null,boardCoverageEligible=false;
 if(universe.valid){
  boardCoverage={};boardCoverageEligible=true;
  for(const [board,expected] of Object.entries(universe.roster.counts)){
   const observed=rows.filter(row=>universe.roster.boards.get(row.code)===board).length;
   const boardValue=+(observed/expected).toFixed(4),eligible=boardValue>=universe.minCoverage;
   boardCoverage[board]={observed,expected,coverage:boardValue,eligible};
   if(!eligible)boardCoverageEligible=false;
  }
 }
 const capitalObserved=rows.filter(row=>quoteFloatCapCny(row)>0).length;
 const originalQualityGate=rows.length>0&&excludedSymbols===0&&invalidIdentityRows===0&&!outsideUniverseRows;
 const overallCoverageEligible=universe.valid&&coverage>=universe.minCoverage;
 const decisionEligible=originalQualityGate&&overallCoverageEligible&&boardCoverageEligible;
 const decisionMissingReason=!rows.length?'no-qualified-quotes':!universe.valid?universe.reason:
  !originalQualityGate?'quote-quality-exclusions-present':!overallCoverageEligible?'qualified-market-coverage-insufficient':
  !boardCoverageEligible?'board-coverage-insufficient':null;
 return {rows,quality:{status:!rows.length?'unavailable':excludedSymbols||invalidIdentityRows||outsideUniverseRows?'partial':'observed-unverified',
  inputRows:raw.length,uniqueSymbols:groups.size,observed:rows.length,excludedSymbols,invalidIdentityRows,excluded,
  // Direction and publication identity travel with this exact exclusion set.
  // They survive the retained snapshot even when its original rows are absent.
  byDirection,
  ...(Number.isSafeInteger(scope?.stockSnapshotAt)&&scope.stockSnapshotAt>0?{stockSnapshotAt:scope.stockSnapshotAt}:{}),
  ...(/^[a-f0-9]{64}$/.test(scope?.snapshotVersion||'')?{snapshotVersion:scope.snapshotVersion}:{}),
  oldestQuoteAt:stamps.length?Math.min(...stamps):null,newestQuoteAt:stamps.length?Math.max(...stamps):null,
  quoteWindowMs:15000,scope:universe.valid?'roster-bound-A-share-publication':'collected-A-share-quote-sample',
  universeSize,matchedRosterSymbols:universe.valid?groups.size:null,missingUniverseSymbols,outsideUniverseRows,
  coverage,minCoverage:universe.minCoverage,boardCoverage,capitalObserved,capitalMissing:rows.length-capitalObserved,
  marketCapCoverage:null,marketCapBiasStatus:'unknown-independent-denominator-unavailable',
  fullMarketCertified:false,decisionEligible,decisionMissingReason}};
}
// Descriptive 10-minute observations only. Never supply a row, a score or
// an execution permission to currentMarketRows or the trading environment.
const baseDisplayInputs=new WeakMap();
function baseDisplayRows(rows,publishedAt,version){
 const saved=baseDisplayInputs.get(rows);
 // A mutable in-process row can receive a correction without a new array.
 // Retain only the exact publication. Recheck withdrawals and TTL on every read.
 if(saved&&saved.at===publishedAt&&saved.version===version&&saved.current())
  return saved.items;
 const {baseQuoteEligibility,quoteChangePercent,BASE_QUOTE_MAX_AGE_MS}=require('./quote-observation-view');
 const day=aShareCalendarDate(publishedAt),groups=new Map(),items=[];
 for(const row of rows){
  if(typeof row?.code!=='string'||!CODE.test(row.code))continue;
  groups.set(row.code,groups.has(row.code)?null:row);
 }
 for(const [code,row] of groups){
  if(!row||row.tradeDate!==day||row.symbol!=null&&row.symbol!==code||row.priceBasis!=='unadjusted'||
     row.securityType!=null&&!['stock','a-share','A股'].includes(row.securityType)||
     !['eastmoney','tencent'].includes(row.quoteSource)||row.pctChange!=null&&row.pctChange!==row.pct||
     row.vendorQuoteAt!=null&&row.vendorQuoteAt!==row.quoteAt||row.quoteTimestamp!=null&&row.quoteTimestamp!==row.quoteAt||
     row.suspended||row.halt||row.tradable===false||artificial(row)||conflict(row)||
     !positiveTradeVolume(row)||quoteChangePercent(row)===null||row.pct < -100)continue;
  const q=baseQuoteEligibility(row,publishedAt,publishedAt);
  if(!q.screeningEligible)continue;
  items.push({code,at:q.quoteAt,receivedAt:q.receivedAt,pct:row.pct,price:row.price,source:q.quoteSource,
    until:Math.min(q.quoteAt+BASE_QUOTE_MAX_AGE_MS,q.validUntil??Infinity)});
 }
 if(rows.length>=250)baseDisplayInputs.set(rows,{at:publishedAt,version,items,current:require('./quote-batch-watch').watchQuoteBatch(rows)});
 return items;
}
function displayBreadth(state,now,session){
 const {continuousDeadline}=require('./market-snapshot-quote-time');
 const {publicationDenials}=require('./quote-publication-order');
 const {BASE_QUOTE_MAX_AGE_MS}=require('./quote-observation-view');
 const {stocks:rows,stocksAt:publishedAt,stocksVersion:version}=state;
 if(!Array.isArray(rows)||!rows.length||typeof version!=='string'||!/^[a-f0-9]{64}$/.test(version)||
    !Number.isSafeInteger(now)||now<=0||now>MAX_MARKET_INSTANT||!Number.isSafeInteger(publishedAt)||
    publishedAt<=0||publishedAt>now||now-publishedAt>BASE_QUOTE_MAX_AGE_MS||
    state.marketFrozen||state.isSnapshot||state.snapshotRetained||conflict(state))return null;
 const day=aShareCalendarDate(now),end=continuousDeadline(now);
 if(!end||end!==continuousDeadline(publishedAt)||typeof session!=='function'||session(day)!==true)return null;
 const denied=publicationDenials(state,now,true),sources=new Set();
 let adv=0,dec=0,flat=0,oldest=end,newest=0,receivedAt=0,validUntil=end;
 for(const row of baseDisplayRows(rows,publishedAt,version)){
  const stop=denied.get(row.code),same=state.lastPx?.get?.(row.code);
  if(stop&&stop.expired!==false||same?.quoteAt>=row.at&&(same.priceConflict||same.incompleteWire||
     same.quoteAt===row.at&&(same.p!==row.price||Number.isFinite(same.display?.pct)&&same.display.pct!==row.pct)))continue;
  const until=Math.min(row.until,stop?.validUntil??end);
  if(until<now)continue;
  if(row.pct>0)adv++;else if(row.pct<0)dec++;else flat++;
  oldest=Math.min(oldest,row.at);newest=Math.max(newest,row.at);
  receivedAt=Math.max(receivedAt,row.receivedAt);validUntil=Math.min(validUntil,until);
  sources.add(row.source);
 }
 const observed=adv+dec+flat;
 return observed?{kind:'base-quote-sample',day,snapshotVersion:version,inputRows:rows.length,observed,
  adv,dec,flat,sources:[...sources].sort(),quoteAt:oldest,newestQuoteAt:newest,receivedAt,publishedAt,validUntil,
  quoteWindowMs:BASE_QUOTE_MAX_AGE_MS,completeForScope:false,decisionEligible:false,
  canTrade:false,canNotify:false,verifiedLive:false}:null;
}
// FD139 is a descriptive percentage for this one sample. The roster, when
// present, is an independent coverage denominator, never the ratio divisor.
function publishedBreadthCount(mood,observedAt,snapshotVersion){
 const validCount=n=>Number.isSafeInteger(n)&&n>=0;
 if(!observedAt||!mood||conflict(mood))return null;
 const {upN,downN,flatN,snapAt,breadthQuality:q}=mood;
 if(![upN,downN,flatN].every(validCount))return null;
 const n=upN+downN+flatN;
 if(!n||!validCount(n)||snapAt!=null&&(!validCount(snapAt)||!snapAt||snapAt>observedAt||
   aShareCalendarDate(snapAt)!==aShareCalendarDate(observedAt)))return null;
 if(q==null)return n; // legacy arithmetic has no claim of independent coverage
 const b=q.byDirection;
 if(typeof q!=='object'||Array.isArray(q)||conflict(q)||q.status==='unavailable'||
   q.observed!==n||b!=null&&(b.up!==upN||b.down!==downN||b.flat!==flatN)||
   q.stockSnapshotAt!=null&&q.stockSnapshotAt!==observedAt||
   q.snapshotVersion!=null&&q.snapshotVersion!==snapshotVersion||
   q.oldestQuoteAt!=null&&q.oldestQuoteAt!==snapAt||
   q.newestQuoteAt!=null&&(!snapAt||!validCount(q.newestQuoteAt)||q.newestQuoteAt<snapAt||q.newestQuoteAt>observedAt)||
   q.uniqueSymbols!=null&&(!validCount(q.uniqueSymbols)||q.uniqueSymbols<n||
    q.excludedSymbols!=null&&q.excludedSymbols!==q.uniqueSymbols-n||
    q.inputRows!=null&&(!validCount(q.inputRows)||q.inputRows<q.uniqueSymbols)))return null;
 const u=q.universeSize;
 if(q.scope==='roster-bound-A-share-publication'||u!=null||q.coverage!=null){
  if(!validCount(u)||u<n||q.missingUniverseSymbols!=null&&q.missingUniverseSymbols!==u-n||
     q.coverage!=null&&q.coverage!==+(n/u).toFixed(4)&&q.coverage!==n/u)return null;
 }
 return n;
}
// Display only. Use the exact eligible breadth population, never a second scan
// of the unfiltered market. Exclude estimated turnover and undeclared volume units.
function turnoverSample(rows){
 let amountCny=0,amountCount=0,volumeLots=0,volumeCount=0;
 let hasLegacyAmount=false,hasExplicitAmount=false;
 for(const r of rows){
  const m=quoteMeasureFields(r);
  const legacyAmount=r.amountUnit==null&&r.amountMethod==null&&!m.amountStatus&&
   (m.volumeShares==null||(m.volumeShares===0)===(r.amount===0));
  const explicitAmount=amountReadout(r,m.volumeShares,m.amountUnit,m.amountMethod).amountStatus==='reported';
  if(Number.isFinite(r.amount)&&r.amount>=0&&(legacyAmount||explicitAmount)){
   amountCny+=r.amount;amountCount++;
   if(legacyAmount)hasLegacyAmount=true;
   if(explicitAmount)hasExplicitAmount=true;
  }
  if(Number.isSafeInteger(m.volumeShares)&&['lots','shares','share'].includes(m.volumeUnit)){
   volumeLots+=m.volumeShares/100;volumeCount++;
  }
 }
 const amountBasis=!amountCount?null:hasLegacyAmount&&hasExplicitAmount?'mixed':
   hasExplicitAmount?'explicit':'legacy';
 return {amountCount,volumeCount,amountBasis,
   amountCny:amountCount&&Number.isFinite(amountCny)?amountCny:null,
   volumeLots:volumeCount&&Number.isFinite(volumeLots)?volumeLots:null};
}
module.exports={displayBreadth,observedRows,publishedBreadthCount,turnoverSample,analyzeMarketBreadth,summarizeRecentStructure,currentMarketRows};
