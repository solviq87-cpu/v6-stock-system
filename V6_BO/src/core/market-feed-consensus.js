'use strict';
/** Fail-closed comparison of two OPERATOR-SUPPLIED, independently labeled feeds.
 * Comparison does not certify market truth or grant a live-trading capability. */
const crypto=require('node:crypto');
const {validateDataset,assertAdmissibleHistoricalEvidence}=require('./historical-validation');
const {resolveUpstream}=require('./data-source-lineage');
const {evaluateMarketEvidence}=require('./market-evidence-quality');
const {assessDailyTurnoverBar,TOLERANCE_BPS}=require('./daily-turnover-sanity');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const {aShareCalendarDate}=require('./a-share-calendar');
const validClock=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
// Explicit nested metadata must agree with the containing dataset. Missing
// legacy row metadata remains unknown; it cannot certify root declarations.
function checkNestedMetadata(row,feed,upstream,symbol,location){
 const own=k=>Object.prototype.hasOwnProperty.call(row,k);
 const check=(field,expected)=>{if(own(field)&&row[field]!==undefined&&row[field]!==expected)
  throw Error('多源逐层元数据冲突: '+location+' '+field);};
 check('volumeUnit','shares');
 check('amountUnit','CNY');
 check('amountBasis','actual-unadjusted-turnover');
 check('priceBasis',feed.priceAdjustment.mode);
 check('adjustment',feed.priceAdjustment.mode);
 if(row!==feed){
  check('provider',feed.provider);
  if(own('upstreamGroup')&&row.upstreamGroup!==undefined&&row.upstreamGroup!==(upstream.catalogGroup??upstream.group))
   throw Error('多源逐层上游身份冲突: '+location);
  if(own('priceAdjustment')&&row.priceAdjustment!==undefined&&
    (!row.priceAdjustment||Array.isArray(row.priceAdjustment)||row.priceAdjustment.mode!==feed.priceAdjustment.mode))
   throw Error('多源逐层复权元数据冲突: '+location);
  for(const field of ['code','symbol']){
   if(symbol!==null&&own(field)&&row[field]!==undefined&&
    (!(typeof row[field]==='string'||Number.isSafeInteger(row[field]))||String(row[field])!==symbol))
    throw Error('多源逐层证券身份冲突: '+location+' '+field);
  }
 }
}
function checkObservedAt(clock,day,parent,location){
 if(clock===undefined||clock===null)return;
 if(!validClock(clock)||aShareCalendarDate(clock)<day||parent!=null&&clock>parent)
  throw Error('多源观察时点与数据日期或上层采集时点冲突: '+location);
}
function checkDatasetMetadata(feed,upstream,lastDate){
 checkNestedMetadata(feed,feed,upstream,null,'dataset');
 checkObservedAt(feed.observedAt,feed.asOf,null,'dataset');
 for(const stock of feed.stocks){
  const symbol=String(stock.code||stock.symbol);
  checkNestedMetadata(stock,feed,upstream,symbol,symbol);
  checkObservedAt(stock.observedAt,lastDate,feed.observedAt,symbol);
  for(const bar of stock.bars){
   const loc=symbol+'/'+bar.date;
   checkNestedMetadata(bar,feed,upstream,symbol,loc);
   checkObservedAt(bar.observedAt,bar.date,stock.observedAt??feed.observedAt,loc);
  }
 }
}
function compareMarketFeeds(primary,secondary,{priceToleranceBps=5,volumeTolerancePct=5,amountTolerancePct=5,maxDiscrepancies=100}={}){
 for(const [name,v,min,max] of [['priceToleranceBps',priceToleranceBps,0,1000],['volumeTolerancePct',volumeTolerancePct,0,100],['amountTolerancePct',amountTolerancePct,0,100],['maxDiscrepancies',maxDiscrepancies,1,1000]]){
  if((name==='maxDiscrepancies'&&!Number.isSafeInteger(v))||typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('多源核对参数无效: '+name);
 }
 const a=validateDataset(primary),b=validateDataset(secondary);
 if(primary.source!=='imported'||secondary.source!=='imported'||!primary.provider||!secondary.provider||primary.provider===secondary.provider||!primary.datasetId||!secondary.datasetId)throw Error('多源核对必须为不同供应商提供的独立 imported 数据');
 // Two differently named adapters sourcing one tape are only ONE publisher.
 // Unknown legacy vendor labels remain comparable for offline testing, but
 // never gain a verified-independence or live-trading claim.
 const upstreamA=resolveUpstream(primary.provider,primary.upstreamGroup);
 const upstreamB=resolveUpstream(secondary.provider,secondary.upstreamGroup);
 if((upstreamA.known&&upstreamA.ambiguous)||(upstreamB.known&&upstreamB.ambiguous))
  throw Error('已登记多源包装器缺少逐接口原始上游，不能认定数据独立');
 // A declaration may add a conflict, never erase a registered publisher.
 const identitiesA=new Set([upstreamA.group,upstreamA.catalogGroup].filter(Boolean));
 if([upstreamB.group,upstreamB.catalogGroup].some(g=>g&&identitiesA.has(g)))
  throw Error('同一原始上游重复包装，不是独立供应商数据');
 // A registered wrapper is not a registered resolved publisher. Keep
 // numeric comparison available, but not the history-write completeness gate.
 const canonical=u=>u.known&&u.catalogGroup!==null&&u.group===u.catalogGroup;
 const upstreamIdentityCatalogued=canonical(upstreamA)&&canonical(upstreamB);

 if(!a.firstDate||!b.firstDate||a.lastDate!==b.lastDate||a.firstDate!==b.firstDate||a.barsPerStock!==b.barsPerStock||a.stocks!==b.stocks||primary.asOf!==secondary.asOf)throw Error('多源行情交易日范围或股票池不一致');
 if(!primary.priceAdjustment||!secondary.priceAdjustment||!['qfq','hfq','unadjusted'].includes(primary.priceAdjustment.mode)||primary.priceAdjustment.mode!==secondary.priceAdjustment.mode)throw Error('多源核对要求一致且明确的复权方式');
 // Unit parity is mandatory once either source declares an explicit volume unit.
 // Older fixtures stay comparable for price-only legacy research, but are NOT
 // claimed to have certified share-count units.
 const volumeUnitVerified=primary.volumeUnit==='shares'&&secondary.volumeUnit==='shares';
 if((primary.volumeUnit!==undefined||secondary.volumeUnit!==undefined)&&!volumeUnitVerified)
  throw Error('多源成交量单位不一致或未归一为 shares，禁止核对通过');
 const declaresAmount=row=>row.amountUnit!==undefined||row.amountBasis!==undefined;
 const hasAmounts=feed=>feed.stocks.some(stock=>declaresAmount(stock)||stock.bars.some(bar=>bar.amount!==undefined||declaresAmount(bar)));
 const amountRequested=[primary,secondary].some(feed=>hasAmounts(feed)||declaresAmount(feed));
 if(amountRequested&&(!volumeUnitVerified||
    primary.amountUnit!=='CNY'||secondary.amountUnit!=='CNY'||
    primary.amountBasis!=='actual-unadjusted-turnover'||
    secondary.amountBasis!=='actual-unadjusted-turnover'))
  throw Error('多源成交额必须都标明 shares/CNY 与 actual-unadjusted-turnover 原始成交口径');
 // Optional source clock evidence must be supplied by BOTH feeds. Never
 // infer quote freshness from asOf (a trading date) or local receipt time.
 const aClock=primary.observedAt,bClock=secondary.observedAt;
 if((aClock===undefined)!==(bClock===undefined))throw Error('多源时间戳缺失：两份数据必须同时提供 observedAt');
 let observationSkewMs=null;
 if(aClock!==undefined){
  if(!validClock(aClock)||!validClock(bClock))
   throw Error('多源 observedAt 时间戳无效');
  observationSkewMs=Math.abs(aClock-bClock);
  if(observationSkewMs>300000)throw Error('多源行情观察时间相差超过五分钟，禁止一致性放行');
 }
 // Verify each source on its own before comparing numeric rows. Matching
 // values cannot launder a future daily observation or contradictory units.
 try{assertAdmissibleHistoricalEvidence(primary);assertAdmissibleHistoricalEvidence(secondary);}
 catch(error){throw Error('多源逐层行情证据冲突或失效: '+error.message);}
 checkDatasetMetadata(primary,upstreamA,a.lastDate);
 checkDatasetMetadata(secondary,upstreamB,b.lastDate);
 const bs=new Map(secondary.stocks.map(s=>[String(s.code||s.symbol),s]));
 const differences=[];let total=0,comparedBars=0,amountComparedBars=0,amountCoverageGapBars=0;
 const symbolEvidence=new Map(primary.stocks.map(s=>[String(s.code||s.symbol),{symbol:String(s.code||s.symbol),comparedBars:0,discrepancies:0,fields:[]}]));
 const suspensionEvidence=new Map(primary.stocks.map(s=>[String(s.code||s.symbol),
  {symbol:String(s.code||s.symbol),matchedBars:0,missingBars:0}]));
 let suspensionComparedBars=0,suspensionCoverageGapBars=0;
 let maximumPriceDifferenceBps=0,maximumVolumeDifferencePct=0,maximumAmountDifferencePct=0;
 const vwapCheckApplicable=amountRequested&&primary.priceAdjustment.mode==='unadjusted';
 let vwapCheckedObservations=0,vwapOutlierObservations=0;
 function note(symbol,date,field,lhs,rhs,relative){
  total++;
  const evidence=symbolEvidence.get(symbol);
  if(evidence){evidence.discrepancies++;if(!evidence.fields.includes(field))evidence.fields.push(field);}
  if(differences.length<maxDiscrepancies)differences.push({symbol,date,field,primary:lhs,secondary:rhs,relativeDifference:Math.round(relative*1e4)/1e4});
 }
 for(const s of primary.stocks){
  const symbol=String(s.code||s.symbol),other=bs.get(symbol);
  if(!other)throw Error('多源股票代码集合不一致: '+symbol);
  for(let i=0;i<s.bars.length;i++){
   const x=s.bars[i],y=other.bars[i];if(x.date!==y.date)throw Error('多源交易日错位: '+symbol);
   comparedBars++;symbolEvidence.get(symbol).comparedBars++;
   // Missing suspension status from BOTH vendors must remain unknown, even if
   // prices and CNY turnover happen to agree. Never infer false from omission.
   if(typeof x.suspended==='boolean'&&typeof y.suspended==='boolean'){
    suspensionComparedBars++;suspensionEvidence.get(symbol).matchedBars++;
   }else{
    suspensionCoverageGapBars++;suspensionEvidence.get(symbol).missingBars++;
   }
   // A price/turnover match cannot override contradictory halt flags.
   if(x.suspended!==undefined||y.suspended!==undefined){
    if(typeof x.suspended!=='boolean'||typeof y.suspended!=='boolean')
     note(symbol,x.date,'suspension-coverage',x.suspended??null,y.suspended??null,100);
    else if(x.suspended!==y.suspended)
     note(symbol,x.date,'suspension-status',x.suspended,y.suspended,100);
    if((x.suspended===true&&x.volume!==0)||(y.suspended===true&&y.volume!==0))
     note(symbol,x.date,'suspension-volume-integrity',x.volume,y.volume,100);
   }
   for(const field of ['open','high','low','close']){
    const value=Math.abs(x[field]-y[field])/Math.max(Math.abs(x[field]),Math.abs(y[field]),1e-9)*10000;
    maximumPriceDifferenceBps=Math.max(maximumPriceDifferenceBps,value);
    if(value>priceToleranceBps)note(symbol,x.date,field,x[field],y[field],value);
   }
   const volume=Math.abs(x.volume-y.volume)/Math.max(x.volume,y.volume,1)*100;
   maximumVolumeDifferencePct=Math.max(maximumVolumeDifferencePct,volume);
   const check=volumeUnitVerified&&/^\d{6}$/.test(symbol)?
    require('./volume-consistency').dailyVolume(symbol,x.date,
     {source:primary.provider,value:x.volume,unit:'shares',suspended:x.suspended,
      period:x.frequency??x.period??primary.frequency??primary.period??'1d',scope:x.volumeScope??primary.volumeScope??'session-total',
      sensitive:x.volumeSensitive===true||primary.volumeSensitive===true},
     {source:secondary.provider,value:y.volume,unit:'shares',suspended:y.suspended,
      period:y.frequency??y.period??secondary.frequency??secondary.period??'1d',scope:y.volumeScope??secondary.volumeScope??'session-total',
      sensitive:y.volumeSensitive===true||secondary.volumeSensitive===true}):null;
   // A percentage cannot admit an unknown unit or an over-limit discrepancy.
   if(check?!check.accepted:x.volume!==y.volume&&(!volumeUnitVerified||volume>volumeTolerancePct))
    note(symbol,x.date,'volume',x.volume,y.volume,volume);
   if(amountRequested){
    // Never silently ignore missing monetary fields or compare yuan to thousands.
    if(x.amount===undefined||y.amount===undefined){
     amountCoverageGapBars++;
     note(symbol,x.date,'amount-coverage',x.amount??null,y.amount??null,100);
    }else{
     amountComparedBars++;
     const amount=Math.abs(x.amount-y.amount)/Math.max(x.amount,y.amount,1)*100;
     maximumAmountDifferencePct=Math.max(maximumAmountDifferencePct,amount);
     if(amount>amountTolerancePct||(x.amount===0)!==(y.amount===0))note(symbol,x.date,'amount',x.amount,y.amount,amount);
     // Matching nonsense still is not trustworthy: a traded share cannot
     // have zero actual cash turnover, and zero traded shares imply zero cash.
     if((x.volume===0)!==(x.amount===0)||
        (y.volume===0)!==(y.amount===0))
      note(symbol,x.date,'amount-volume-integrity',x.amount,y.amount,100);
     // Two sources agreeing with the SAME wrong amount multiplier is not
     // independent proof of correct CNY turnover. Only raw, unadjusted prices.
     if(vwapCheckApplicable){
      for(const [side,bar] of [['primary',x],['secondary',y]]){
       const check=assessDailyTurnoverBar(bar);
       if(check.status==='no-trades')continue;
       vwapCheckedObservations++;
       if(check.status!=='in-range'){
        vwapOutlierObservations++;
        note(symbol,x.date,side+'-vwap-outside-range',check.vwap,
         {low:bar.low,high:bar.high,volume:bar.volume,amount:bar.amount},check.deviationBps??100);
       }
      }
     }
    }
   }
  }
 }
 const suspensionCoverageComplete=suspensionComparedBars===comparedBars&&comparedBars>0;
 const evidenceQuality=evaluateMarketEvidence({catalogued:upstreamIdentityCatalogued,
  timestampComparable:observationSkewMs!==null,volumeUnitVerified,
  amountUnitVerified:amountRequested,amountCoverageGapBars,amountComparedBars,comparedBars,
  suspensionCoverageComplete,discrepancies:total});
 return {schemaVersion:1,mode:'independent-feed-shape-and-value-consensus',canTrade:false,verifiedExternal:false,
  primary:{provider:primary.provider,upstreamGroup:upstreamA.group,datasetId:primary.datasetId,fingerprint:sha(primary)},
  secondary:{provider:secondary.provider,upstreamGroup:upstreamB.group,datasetId:secondary.datasetId,fingerprint:sha(secondary)},
  upstreamIdentityCatalogued,
  upstreamIndependenceVerified:false,
  // Data as-of DATE is a comparison key, not a distinct capture-session certificate.
  asOf:primary.asOf,priceAdjustmentMode:primary.priceAdjustment.mode,observationSkewMs,
  timestampComparable:observationSkewMs!==null,volumeUnitVerified,amountUnitVerified:amountRequested,
  comparedBars,amountComparedBars,amountCoverageGapBars,discrepancies:total,displayedDiscrepancies:differences,
  bySymbol:[...symbolEvidence.values()],evidenceQuality,
  suspensionCoverage:{comparedBars:suspensionComparedBars,
   missingBars:suspensionCoverageGapBars,complete:suspensionCoverageComplete,
   bySymbol:[...suspensionEvidence.values()],verifiedByExchange:false},
  vwapSanity:{applicable:vwapCheckApplicable,toleranceBps:TOLERANCE_BPS,
   checkedObservations:vwapCheckedObservations,outlierObservations:vwapOutlierObservations,
   skippedAdjustedPrices:amountRequested&&!vwapCheckApplicable,provesMarketAccuracy:false},
  maximumPriceDifferenceBps:Math.round(maximumPriceDifferenceBps*1e4)/1e4,
  maximumVolumeDifferencePct:Math.round(maximumVolumeDifferencePct*1e4)/1e4,
  maximumAmountDifferencePct:amountRequested?Math.round(maximumAmountDifferencePct*1e4)/1e4:null,
  consensus:total===0,releaseReady:false,
  warning:'仅研究比较。双源均未提供的停牌状态必须标为未知，数值共识不能代替逐日停牌证据；未复权日K隐含均价只是异常筛查。数据一致不验证授权、日历、公司行为或实盘独立性。'};
}
module.exports={compareMarketFeeds};
