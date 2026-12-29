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

module.exports={observedRows,analyzeMarketBreadth,comparableReturn,artificial,conflict,validDate,CODE,fakeSource};
