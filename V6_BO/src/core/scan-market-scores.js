'use strict';
const {readBoundedJson}=require('./bounded-evidence-json');
const {classifyObservedMarket}=require('./observed-market-regime');
const {validateScanEvidence}=require('./candidate-scan-coverage');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {aShareCalendarDate}=require('./a-share-calendar');
const {QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const keys=['indexTrendScore','marketVolumeScore','sentimentScore','volatilityScore','riskScore'];

// Independent market inputs must describe the same acquisition as the
// candidate pool. A rescan, even of the same day, invalidates the old input.
function scanMarketScores(state,file,roster,now=Date.now()){
  const {stocks,stocksVersion,stocksAt,candidateScanReceipt:r,candidatePool:pool}=state;
  const day=aShareCalendarDate(now);
  if(!file||!r||!Array.isArray(stocks)||!Array.isArray(pool)||r.day!==day||
     !Number.isSafeInteger(stocksAt)||stocksAt>now||now-stocksAt>QUOTE_NOTIFY_MAX_AGE_MS||
     !Number.isSafeInteger(r.finishedAt)||r.finishedAt<stocksAt||r.finishedAt>now||
     r.receivedAt!==stocksAt||r.snapshotVersion!==stocksVersion||!/^[a-f0-9]{64}$/.test(stocksVersion)||
     marketEvidenceAdverse(r)||r.published!==pool.length||r.scanEvidence?.published!==pool.length||
     !validateScanEvidence(r.scanEvidence,{day}).valid||!(roster?.codes instanceof Set)||
     roster.codes.size!==r.scanEvidence.expectedListed||stocks.length!==r.scanEvidence.uniqueReceived||
     new Set(stocks.map(s=>s.code)).size!==stocks.length||stocks.some(s=>!roster.codes.has(s.code)))return null;
  try{
    const input=readBoundedJson(file,{maxBytes:8192,localOnly:true,rejectPublic:true,requireMode600:true});
    const {scores,scoreSource,scoreDate,snapshotVersion}=input;
    if(input.ok!==true||marketEvidenceAdverse(input)||marketEvidenceAdverse(scores)||scoreDate!==day||
       snapshotVersion!==stocksVersion||!scores||scores.asOf!==stocksAt||!Number.isSafeInteger(scores.receivedAt)||
       scores.receivedAt<stocksAt||scores.receivedAt>now||input.canTrade!==false||input.canNotify!==false||
       typeof scoreSource!=='string'||!/^[a-zA-Z0-9._-]{1,64}$/.test(scoreSource)||
       /mock|simulat|synthetic|fixture|demo|test/i.test(scoreSource))return null;
    const sources=new Set(stocks.map(s=>s.quoteSource));
    const [source]=sources;
    if(sources.size!==1||!source||source===scoreSource)return null;
    const byCode=new Map(stocks.map(s=>[s.code,s]));
    if(new Set(pool.map(c=>c.code)).size!==pool.length||pool.some(c=>marketEvidenceAdverse(c)||
       !byCode.has(c.code)||!Number.isFinite(c.price)||c.price!==byCode.get(c.code).price))return null;
    const snapshot={date:day,source,asOf:stocksAt,retrievedAt:stocksAt,universeSize:roster.codes.size,
      stocks:stocks.map(s=>({...s,pctChange:s.pct,vendorQuoteAt:s.quoteAt}))};
    if(stocks.some(s=>!Number.isSafeInteger(s.quoteAt)||s.quoteAt>stocksAt||
       s.tradeDate!==day||marketEvidenceAdverse(s)||s.vendorQuoteAt!=null&&s.vendorQuoteAt!==s.quoteAt||
       s.pctChange!=null&&s.pctChange!==s.pct))return null;
    const evidence=classifyObservedMarket(snapshot,{scores,scoreSource,scoreDate,asOf:now});
    if(!evidence.usable)return null;
    return {market:{breadthScore:evidence.breadth.decisionBreadthScore,...Object.fromEntries(keys.map(k=>[k,scores[k]]))},
      sourceAt:stocksAt,scoreReceivedAt:scores.receivedAt,source:'candidate-scan-and-observed-regime',
      snapshotVersion,scoreSource,qualifiedObserved:evidence.breadth.qualifiedObserved,expectedListed:roster.codes.size,
      canTrade:false,canNotify:false};
  }catch{return null;}
}
module.exports={scanMarketScores};
