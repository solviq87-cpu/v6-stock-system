'use strict';
const {classifyQuoteTime,snapshotCaptureWindow}=require('./market-snapshot-quote-time');
const {QUOTE_NOTIFY_MAX_AGE_MS,declaredDelayedQuote,negativeQuoteDeclaration}=require('./quote-observation-view');
const {researchCandidateAligned,sameResearchDay,sameResearchBatch,invalidResearchDeclaration,validResearchContext}=require('./market-research-context');
const dayOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d;
const codeOf=row=>String(row?.code??row?.symbol??'');
const artificial=/simulat|synthetic|fixture|mock|demo/i;
const badFlags=['suspended','isST','sourceConflict','quoteSourceConflict','synthetic','mock','fixture','simulated','testSample','conflict'];
const identityFields=['code','symbol','pctChange','amount','latestPrice','volumeLots','turnoverPct','mainNetInflow','mainNetInflowPct',
 'vendorQuoteAt','receivedAt','quoteFreshness','source','provider','suspended','tradable','isST','sourceConflict','quoteSourceConflict','evidenceStatus','quoteStatus','synthetic','mock','fixture','simulated','testSample','conflict','limitUp','limitDown'];
function usableRow(row,source){
 return typeof row.pctChange==='number'&&Number.isFinite(row.pctChange)&&row.pctChange>=-100&&row.pctChange<=100&&
  !badFlags.some(k=>row[k]===true)&&row.tradable!==false&&row.evidenceStatus!=='conflict'&&row.quoteStatus!=='conflict'&&
  (row.source==null||row.source===source&&!artificial.test(row.source))&&!(row.limitUp===true&&row.limitDown===true)&&
  (row.code==null||row.symbol==null||String(row.code)===String(row.symbol));
}
/** Research-only candidate/market intersection. Never converts a market quote into
 * a strategy factor, changes scores, or claims that a quote is exchange-verified. */
function joinObservedCandidates(snapshot, breadth, candidates=[], {limit=50,asOf,publication}={}) {
  const unavailable={usable:false,reason:'市场快照覆盖率不足，拒绝生成行情候选交集',items:[]};
  // A blocked market cannot expose a usable intersection. Preserve only
  // dated, demonstrably expired observations for the rejection explanation.
  if(publication&&publication.status!=='matched')
    return {...unavailable,reason:'候选扫描发布回执缺失、失效或已变化，暂停交集判断'};
  const blocked=breadth?.decisionUsable===false;
  if(!breadth?.usable||blocked&&breadth.decisionMissingReason!=='qualified-market-coverage-insufficient')return unavailable;
  if (!Array.isArray(candidates)) throw Error('候选池必须为数组');
  if (!Number.isInteger(limit)||limit<1||limit>100) throw Error('候选展示上限无效');
  // A breadth receipt belongs to the same source and date as the snapshot.
  // Retain compatibility with older callers that omit breadth identity.
  if(!snapshot||!Array.isArray(snapshot.stocks)||!dayOk(snapshot.date)||typeof snapshot.source!=='string'||!snapshot.source.trim()||
    !sameResearchDay(breadth,snapshot.date)||!sameResearchDay(snapshot,snapshot.date)||
    !sameResearchBatch(snapshot,breadth,publication)||artificial.test(snapshot.source)||breadth.date!==undefined&&breadth.date!==snapshot.date||
    breadth.source!==undefined&&breadth.source!==snapshot.source)
    return {usable:false,reason:'行情快照与市场覆盖回执来源或日期不一致',items:[]};
  const {originalRetrievedAt,invalidStart}=snapshotCaptureWindow(snapshot),clock=asOf??originalRetrievedAt;
  if(snapshot.retrievedAt!=null&&(originalRetrievedAt===null||
    Number.isSafeInteger(clock)&&originalRetrievedAt>clock))
    return {usable:false,reason:'行情回执时点无效或尚未可得',items:[]};
  // Query time is not the original receipt, and an invalid query clock cannot qualify evidence.
  const clockValid=Number.isSafeInteger(clock)&&clock>0&&clock<=8e15;
  const withdrawn=row=>['retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>row?.[k]!=null&&row[k]!==false);
  if(blocked&&(invalidStart||withdrawn(snapshot)||negativeQuoteDeclaration(snapshot)||declaredDelayedQuote(snapshot)))return unavailable;
  const byCode=new Map(),rejectedCodes=new Set();
  for(const stock of snapshot.stocks){
    const code=codeOf(stock);
    if(!/^\d{6}$/.test(code)||rejectedCodes.has(code))continue;
    const prior=byCode.get(code);
    // Contradictory copies cannot silently replace one another, even if one
    // looks newer. Exact duplicates retain the first original observation.
    if(!usableRow(stock,snapshot.source)||declaredDelayedQuote(stock)||withdrawn(stock)||negativeQuoteDeclaration(stock,{retainStale:blocked})||
       stock.quoteAt!=null&&stock.quoteAt!==stock.vendorQuoteAt||
       stock.receivedAt!=null&&(!Number.isSafeInteger(stock.receivedAt)||stock.receivedAt<stock.vendorQuoteAt||
        stock.receivedAt>originalRetrievedAt)||prior&&identityFields.some(k=>!Object.is(prior[k]??null,stock[k]??null))){
      byCode.delete(code);rejectedCodes.add(code);continue;
    }
    if(!prior)byCode.set(code,stock);
  }
  const seen=new Map(),items=[],dispositions=[];let missing=0,totalMatched=0,invalid=0,duplicate=0;
  const evaluated=candidates.slice(0,1000);
  for (const [index,candidate] of evaluated.entries()) {
    const code=String(candidate?.code??candidate?.symbol??'');
    const disposition={rank:index+1,code:/^\d{6}$/.test(code)?code:null,reason:null};
    dispositions.push(disposition);
    if (!/^\d{6}$/.test(code)||candidate.code!=null&&candidate.symbol!=null&&String(candidate.code)!==String(candidate.symbol)){
      invalid++;disposition.reason='invalid-security';continue;
    }
    if(seen.has(code)){duplicate++;disposition.reason='duplicate-candidate';disposition.originalRank=seen.get(code);continue;}
    seen.set(code,index+1);
    const observed=byCode.get(code);
    if (!observed) {missing++;disposition.reason=rejectedCodes.has(code)?'rejected-observation':'missing-observation';continue;}
    if(!researchCandidateAligned(candidate,observed,snapshot,clock,{publication})){
      missing++;disposition.reason='rejected-observation';continue;
    }
    totalMatched++;
    // Display limits must not stop the coverage accounting or hide rejected
    // and missing rows later in the original candidate order.
    if(items.length>=limit){disposition.reason='display-limit';continue;}
    disposition.reason='displayed';
    const timing=clockValid?classifyQuoteTime(observed,{requestDate:snapshot.date,retrievedAt:clock,originalRetrievedAt,invalidStart}):
      {quoteAt:null,quoteDate:null,quoteTimeStatus:'unknown',quoteAgeMs:null};
    const observedMetric=(field,{min=-Infinity,max=Infinity}={})=>{
      const value=observed[field];
      return typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max?value:null;
    };
    items.push({code,name:String(candidate.name||code).slice(0,64),pctChange:observed.pctChange,
      observedAmount:observedMetric('amount',{min:0}),
      // Raw provider evidence for research only; no inferred source units or trade permission.
      observedLatestPrice:observedMetric('latestPrice',{min:0.000001}),
      observedVolumeLots:observedMetric('volumeLots',{min:0}),
      observedTurnoverPct:observedMetric('turnoverPct',{min:0,max:100}),
      observedMainNetInflow:observedMetric('mainNetInflow'),
      observedMainNetInflowPct:observedMetric('mainNetInflowPct',{min:-100,max:100}),
      candidateScore:Number.isFinite(candidate.finalScore)?candidate.finalScore:null,
      source:snapshot.source,requestDate:snapshot.date,quoteDate:timing.quoteDate,
      quoteAt:timing.quoteAt,quoteAgeMs:timing.quoteAgeMs,
      quoteTimeStatus:timing.quoteTimeStatus,quoteTimeVerified:false,
      providerFieldsVerified:false,canTrade:false});
  }
  if(blocked){
    const expired=items.filter(x=>['recent-source-unverified','stale-source-time'].includes(x.quoteTimeStatus)&&x.quoteAgeMs>QUOTE_NOTIFY_MAX_AGE_MS);
    return expired.length?{...unavailable,source:snapshot.source,date:snapshot.date,expiredObservations:expired}:unavailable;
  }
  return {usable:true,source:snapshot.source,date:snapshot.date,items,matched:items.length,totalMatched,missing,rejectedObservationCodes:rejectedCodes.size,
    coverage:{provided:candidates.length,evaluated:evaluated.length,validUnique:seen.size,invalid,duplicate,matched:totalMatched,
      displayed:items.length,displayOmitted:totalMatched-items.length,missing,inputOmitted:candidates.length-evaluated.length,inputLimit:1000},
    dispositions,unprocessedRange:candidates.length>evaluated.length?{firstRank:evaluated.length+1,lastRank:candidates.length,reason:'input-budget'}:null,
    rankingModified:false,quoteTimeReadyCount:items.filter(x=>x.quoteTimeStatus==='recent-source-unverified').length,
    note:'仅交叉展示原候选与市场涨跌幅；请求日期与供应商自报f124原始报价日分离，无法核实则未知，不更改原评分'};
}
function freezeCandidateInputScope(candidates,{limit=50,capturedAt=Date.now()}={}){
 if(!Array.isArray(candidates)||!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(capturedAt)||capturedAt<=0)throw Error('研究候选输入范围无效');
 // Original callers retain their 50-row resource limit, but its omissions are
 // visible and cannot be confused with a complete scan. Freeze before awaiting
 // market I/O so a concurrent pool update cannot rewrite the supplied signal.
 const selected=structuredClone(candidates.slice(0,limit));
 // Dispositions use the same identity rules as the join: a code/symbol
 // conflict or a repeated code is disclosed, not reported as a clean
 // provided row under whichever identity happened to be read first.
 const seenCodes=new Set();let invalid=0,duplicate=0;
 const reported=candidates.slice(0,5000).map((r,i)=>{
  const code=codeOf(r),valid=/^\d{6}$/.test(code)&&!(r?.code!=null&&r?.symbol!=null&&String(r.code)!==String(r.symbol));
  let reason=i<limit?'provided-to-research':'caller-input-budget';
  if(!valid){invalid++;reason='invalid-security';}
  else if(seenCodes.has(code)){duplicate++;reason='duplicate-candidate';}
  else seenCodes.add(code);
  return {rank:i+1,code:valid?code:null,reason};
 });
 return {candidates:selected,coverage:{provided:candidates.length,selected:selected.length,invalid,duplicate,omitted:Math.max(0,candidates.length-selected.length),
  limit,capturedAt,selection:'original-prefix-no-rerank',dispositions:reported,
  unreportedRange:candidates.length>reported.length?{firstRank:reported.length+1,lastRank:candidates.length,reason:'audit-output-budget'}:null}};
}
// Only server-side state can supply this receipt. Check the same scan,
// published prefix and stock batch again after I/O. Never send stock rows,
// scan details or arbitrary caller-provided metadata to the HTTP client.
function bindCandidatePublication(state,scope){
 const {isDeepStrictEqual}=require('node:util');
 const {candidatePublication}=require('./market-display-snapshot');
 const {aShareCalendarDate}=require('./a-share-calendar');
 const {coverage}=scope,{capturedAt,provided,limit}=coverage;
 const {stocks,stocksAt,stocksVersion,candidatePool:pool,candidateScanReceipt:receipt}=state;
 const original=structuredClone(receipt),prefix=scope.candidates;
 const day=aShareCalendarDate(capturedAt);
 const proof=receipt&&Array.isArray(pool)&&Array.isArray(stocks)&&receipt.observed<=stocks.length&&
   receipt.receivedAt===stocksAt&&receipt.snapshotVersion===stocksVersion&&
   !invalidResearchDeclaration(receipt,capturedAt)&&!invalidResearchDeclaration(receipt.scanEvidence,capturedAt)&&
   validResearchContext(receipt,day,receipt.finishedAt)&&validResearchContext(receipt.scanEvidence,day,receipt.finishedAt)&&
   sameResearchBatch(receipt,receipt.scanEvidence)&&
   candidatePublication(receipt,day.replaceAll('-',''),capturedAt,provided);
 const wanted=new Set(prefix.map(codeOf));
 const selectOrigins=()=>structuredClone(stocks.filter(row=>wanted.has(codeOf(row))));
 const origins=proof?selectOrigins():[];
 const unchanged=()=>state.stocks===stocks&&state.stocksAt===stocksAt&&state.stocksVersion===stocksVersion&&
   state.candidateScanReceipt===receipt&&state.candidatePool===pool&&pool.length===provided&&
   isDeepStrictEqual(structuredClone(receipt),original)&&
   isDeepStrictEqual(structuredClone(pool.slice(0,limit)),prefix)&&isDeepStrictEqual(selectOrigins(),origins);
 // rebuildPool publishes score, not finalScore. Reflect the original finite
 // value only on a private research copy. Never repair an explicit finalScore.
 if(proof)scope.candidates=prefix.map(row=>row&&!Object.hasOwn(row,'finalScore')&&
   Number.isFinite(row.score)&&row.score>=0&&row.score<=100?{...row,finalScore:row.score}:row);
 const refuse=status=>(coverage.publication={status});
 const bind=(snapshot,decisionAt)=>{
  if(!receipt)return refuse('unavailable');
  if(!proof||decisionAt<capturedAt||snapshot.date!==day||aShareCalendarDate(decisionAt)!==day||
     invalidResearchDeclaration(original,decisionAt)||invalidResearchDeclaration(original.scanEvidence,decisionAt)||
     !sameResearchBatch(original,original.scanEvidence,snapshot))return refuse('conflict');
  if(!unchanged())return refuse('changed');
  const invalidCodes=new Set(),source=new Map(),live=new Map();
  for(const row of snapshot.stocks)if(wanted.has(codeOf(row)))live.set(codeOf(row),row);
  for(const row of origins){
   const code=codeOf(row);
   if(source.has(code))invalidCodes.add(code);
   source.set(code,row);
  }
  const equalFields=['quoteSource','quoteAt','receivedAt','price','pct','priceBasis'];
  for(const row of prefix){
   const code=codeOf(row),raw=source.get(code);
   if(!raw||!Number.isSafeInteger(raw.quoteAt)||!Number.isSafeInteger(raw.receivedAt)||
      !Number.isFinite(raw.price)||raw.price<=0||typeof raw.quoteSource!=='string'||!raw.quoteSource.trim()||
      artificial.test(raw.quoteSource)||!sameResearchBatch(row,raw,original,original.scanEvidence,snapshot)||
      !researchCandidateAligned(raw,live.get(code),snapshot,decisionAt,{publication:{status:'matched',finishedAt:stocksAt}})||
      raw.tradable===false||['suspended','halt','isST','riskWarning','blocked','riskBlocked'].some(k=>raw[k]===true)||
      equalFields.some(k=>row?.[k]!=null&&raw[k]!==row[k])||
      row?.score!==undefined&&row.finalScore!==undefined&&!Object.is(row.score,row.finalScore))invalidCodes.add(code);
  }
  const summary=coverage.publication={status:'matched',day,receivedAt:stocksAt,finishedAt:proof.finishedAt,
    snapshotVersion:stocksVersion,published:provided,rejectedOriginals:invalidCodes.size};
  return {...summary,batchId:original.batchId??original.scanEvidence.batchId,
    snapshotId:original.snapshotId??original.scanEvidence.snapshotId,invalidCodes,originals:source};
 };
 // Also close the promise-resolution gap before sending a successful result.
 bind.current=()=>{
  if(coverage.publication?.status!=='matched'||unchanged())return true;
  refuse('changed');return false;
 };
 return bind;
}
module.exports={joinObservedCandidates,freezeCandidateInputScope,bindCandidatePublication};
