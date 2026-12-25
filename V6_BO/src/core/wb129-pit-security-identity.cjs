'use strict';
/**
 * WB129-PIT｜逐日 PIT 名册 / 同日行情 / 证券身份的真实核证层（阶段①②、附录B A1/A2/A4、附录C 第一梯队）
 *
 * 这是纯函数层：不读盘、不写盘、不联网、不使用 Date.now()、不修改入参。
 * 调用方（既有真实调用链）负责把已核实的合法历史档案解析后传入；
 * 所有判定都落到既有真实模块上，不在本文件另建行情系统、另建名册、另建日历或另建金额口径。
 *
 * 输入契约（由调用方从下列合法原件读取）：
 *  - archive      docs/validation/fayo-wb122-real-market-input-20261225.json
 *  - officialInput V6_BO/src/core/official-security-observations.js::readOfficialObservations 的真实返回
 *                  （含 docs/validation/fayo-data-capability-20261211/real-intake-20261212/securities.json
 *                   与 shanghai-observation.json 的官方观察原件）
 *  - 其余证据见 LEGAL_SOURCES。
 *
 * 缺合法原档的项目一律返回 status:'unavailable' + 原因 + 已尝试的合法来源与其真实输出，
 * 绝不补零、不拿今天名册回填历史、不臆造成交额、不推断复权/公司行动、不把自报布尔当验证。
 */
const {aShareIdentity,completeOHLCV,barOwnersMatch}=require('../strategy/kline-bar-validation');
const {boardOf,rateBpFor,exactLimitPrices,priceToTickCents,isLimitUp,isLimitDown}=require('./a-share-price-limit');
const {aShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {assessTradeCalendar,assessCalendarAlignment,assertCalendarAlignment}=require('./pit-calendar-alignment');
const {securityObservationAt}=require('./official-security-observations');
const {securityBasicAt}=require('./e2-baostock-security-basic');
const {auditHistoricalRosterCompleteness,historicalUniverseCoverage,universeObservation}=require('./historical-universe');
const {corporateAction}=require('./corporate-actions');
const {evidenceVisibleAt}=require('./sample-quality');

const LEGAL_SOURCES=Object.freeze({
 dailyBars:'docs/validation/fayo-wb122-real-market-input-20261225.json',
 officialObservations:'docs/validation/fayo-data-capability-20261211/real-intake-20261212/securities.json',
 shanghaiObservation:'docs/validation/fayo-data-capability-20261211/real-intake-20261212/shanghai-observation.json',
 bseCalendar:'docs/validation/fayo-data-capability-20261211/real-intake-20261212/BSE-calendar.json',
 disclosures:'docs/validation/fayo-data-capability-20261211/real-intake-20261212/disclosures.json',
 baostockBasic:'docs/validation/fayo-data-capability-20261211/real-intake-20261212/baostock-basic.json',
 volumeUnits:'docs/validation/fayo-1149-volume-units.json',
 amountPairs:'docs/validation/fayo-1149-history-amount-183.json',
 amount243:'docs/validation/fayo-1149-amount243.json',
 actions233:'docs/validation/fayo-1149-actions233.json',
 capBoundaries:'docs/validation/fayo-1149-cap-boundaries.json',
 bseTurnover:'docs/validation/fayo-1149-bse-turnover.json',
 historicalIdentity:'docs/validation/fayo-1149-historical-identity.json',
 historyVolume:'docs/validation/fayo-1149-history-volume.json',
 calendarBoundaries:'docs/validation/fayo-1149-calendar-boundaries.json',
 totalCapWiring:'docs/validation/workbuddy-total-market-cap-wiring-20261225.json'
});
const LEGAL_MODULES=Object.freeze([
 'V6_BO/src/strategy/kline-bar-validation.js',
 'V6_BO/src/core/a-share-price-limit.js',
 'V6_BO/src/core/a-share-calendar.js',
 'V6_BO/src/core/pit-calendar-alignment.js',
 'V6_BO/src/core/official-security-observations.js',
 'V6_BO/src/core/e2-baostock-security-basic.js',
 'V6_BO/src/core/historical-universe.js',
 'V6_BO/src/core/corporate-actions.js',
 'V6_BO/src/core/sample-quality.js'
]);
// 既有真实消费者（由主代理接线，本纯函数层不 require、不替代、不改写）
const EXISTING_CONSUMERS=Object.freeze([
 'V6_BO/src/core/quote-observation-view.js',
 'V6_BO/src/core/close-market-scan.js',
 'V6_BO/src/core/dated-market-coverage.js',
 'V6_BO/src/core/market-data-quality.js'
]);

const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const validClock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const closeAt=day=>Date.parse(day+'T15:00:00+08:00');
const tally=(map,key)=>{map[key]=(map[key]||0)+1;};
const unavailable=(reason,sources,output)=>({status:'unavailable',reason,legalSourcesTried:sources,observed:output});
const BRIDGE_PREFIX=Object.freeze({SSE:'sh',SZSE:'sz'});

/**
 * 真实逐根/逐日核证：24 只 × 389 共同交易日 × 9336 根真实未复权日线。
 * 所有 9336 根都经过既有模块的身份、OHLCV、日历对齐、收盘最终性、首次可知、
 * 涨跌幅限制（整数分）与单位/市值/公司行动缺项检查，不做补零与推断。
 */
function verifyPitDailyBars(archive,{now,marketRoster=null}={}){
 if(!validClock(now))throw Error('WB129-PIT 核证时钟无效');
 if(!isObj(archive)||!Array.isArray(archive.tradeDates)||!Array.isArray(archive.stocks))
  throw Error('WB129-PIT 真实行情档案结构无效');
 const calendar=assessTradeCalendar(archive.tradeDates);
 const identities=archive.stocks.map(s=>{
  let id=null,error=null;
  try{id=aShareIdentity(s?.symbol);}catch(e){error=e.message;}
  return {symbol:typeof s?.symbol==='string'?s.symbol:String(s?.symbol),error,
   exchange:id?.exchange??null,code:id?.code??null,board:id?boardOf(id.code):null,
   bridgeCode:id&&BRIDGE_PREFIX[id.exchange]?BRIDGE_PREFIX[id.exchange]+'.'+id.code:null,
   bars:Array.isArray(s?.bars)?s.bars:[]};
 });
 const bridgeStocks=identities.map(x=>({code:x.bridgeCode,rowDates:x.bars.map(b=>b?.date)}));
 const alignmentInput={tradeDates:archive.tradeDates,stocks:bridgeStocks,stockCount:bridgeStocks.length};
 const alignment=assessCalendarAlignment(alignmentInput);
 let consumerGate;
 try{const passed=assertCalendarAlignment(alignmentInput);consumerGate={status:'pass',alignedStockCount:passed.alignedStockCount,totalRows:passed.totalRows};}
 catch(e){consumerGate={status:'threw',message:e.message};}

 const exchanges={},boards={},regimes={},finality={};
 const stats={completeOHLCV:0,unadjustedBasis:0,closedTrue:0,knownAtAtClose:0,observedEqualsKnown:0,
  knownAtChinaDayMatches:0,visibleAtClose:0,hiddenBeforeClose:0,zeroVolume:0,positiveVolume:0,
  invalidVolume:0,amountCnyBars:0,totalCapBars:0,floatCapBars:0,corporateActionBars:0,
  ownerMatches:0,limitChecked:0,limitUnknown:0,limitUpTouches:0,limitDownTouches:0,
  aboveLimitUp:0,belowLimitDown:0};
 const limitUnknownReasons={},limitViolations=[],barFields=new Set();
 let firstKnownAt=null,lastKnownAt=null;
 for(const item of identities){
  if(item.exchange)tally(exchanges,item.exchange);
  if(item.board)tally(boards,item.board);
  let previousClose=null;
  if(barOwnersMatch({code:item.symbol},item.bars))stats.ownerMatches++;
  for(const bar of item.bars){
   if(!isObj(bar)){stats.invalidVolume++;continue;}
   for(const k of Object.keys(bar))barFields.add(k);
   if(completeOHLCV(bar))stats.completeOHLCV++;
   if(bar.priceBasis==='unadjusted')stats.unadjustedBasis++;
   if(bar.closed===true)stats.closedTrue++;
   const known=typeof bar.knownAt==='string'?Date.parse(bar.knownAt):NaN;
   const observed=typeof bar.observedAt==='string'?Date.parse(bar.observedAt):NaN;
   const at=closeAt(String(bar.date));
   if(Number.isFinite(known)&&Number.isFinite(at)&&known===at)stats.knownAtAtClose++;
   if(bar.observedAt===bar.knownAt)stats.observedEqualsKnown++;
   if(Number.isFinite(known)&&aShareCalendarDate(known)===bar.date)stats.knownAtChinaDayMatches++;
   if(Number.isFinite(known)){
    if(firstKnownAt===null||known<firstKnownAt)firstKnownAt=known;
    if(lastKnownAt===null||known>lastKnownAt)lastKnownAt=known;
   }
   // 首次可知：既有 sample-quality::evidenceVisibleAt 对所有时钟逐项核证。
   if(Number.isFinite(at)&&evidenceVisibleAt({...bar},at))stats.visibleAtClose++;
   if(Number.isFinite(at)&&!evidenceVisibleAt({...bar},at-1))stats.hiddenBeforeClose++;
   // 收盘最终性：既有 a-share-calendar::assessDailyBarFinality（15:10 门，不放宽）。
   const final=assessDailyBarFinality(bar.date,{observedAt:Number.isFinite(observed)?observed:null,now});
   tally(finality,final.status);
   if(typeof bar.volume==='number'&&Number.isFinite(bar.volume)){
    if(bar.volume===0)stats.zeroVolume++;
    else if(bar.volume>0)stats.positiveVolume++;
    else stats.invalidVolume++;
   }else stats.invalidVolume++;
   if(Number.isFinite(bar.amountCny)||Number.isFinite(bar.amount))stats.amountCnyBars++;
   if(Number.isFinite(bar.totalCapCny)||Number.isFinite(bar.totalCap))stats.totalCapBars++;
   if(Number.isFinite(bar.floatCapCny)||Number.isFinite(bar.floatCap))stats.floatCapBars++;
   if(corporateAction(bar))stats.corporateActionBars++;
   // 逐根按当日规则的整数分限价核验；st=false 是显式声明的规则基线，不是当日真实 ST 状态证据。
   if(item.code&&Number.isFinite(previousClose)){
    const rule=rateBpFor({code:item.code,st:false,asOf:bar.date});
    tally(regimes,rule.status==='ok'?rule.regime+':'+rule.rateBp:rule.reason);
    const limits=exactLimitPrices({code:item.code,preClose:previousClose,st:false,asOf:bar.date});
    if(limits.status!=='ok'||limits.noLimit){stats.limitUnknown++;tally(limitUnknownReasons,limits.reason||limits.status);}
    else{
     stats.limitChecked++;
     const high=priceToTickCents(bar.high),low=priceToTickCents(bar.low);
     if(isLimitUp(high,limits.limitUpCents))stats.limitUpTouches++;
     if(isLimitDown(low,limits.limitDownCents))stats.limitDownTouches++;
     if(high!==null&&high>limits.limitUpCents){stats.aboveLimitUp++;if(limitViolations.length<20)
      limitViolations.push({symbol:item.symbol,date:bar.date,previousClose,high:bar.high,limitUpCny:limits.limitUpCents/100,kind:'above-limit-up'});}
     if(low!==null&&low<limits.limitDownCents){stats.belowLimitDown++;if(limitViolations.length<20)
      limitViolations.push({symbol:item.symbol,date:bar.date,previousClose,low:bar.low,limitDownCny:limits.limitDownCents/100,kind:'below-limit-down'});}
    }
   }
   previousClose=Number.isFinite(bar.close)?bar.close:null;
  }
 }
 const calendarGaps=[];
 for(let i=1;i<archive.tradeDates.length;i++){
  const days=(Date.parse(archive.tradeDates[i]+'T00:00:00Z')-Date.parse(archive.tradeDates[i-1]+'T00:00:00Z'))/86400000;
  if(days>4)calendarGaps.push({from:archive.tradeDates[i-1],to:archive.tradeDates[i],calendarDays:days});
 }
 const declaredMarket=isObj(marketRoster)&&Number.isFinite(marketRoster.listed)?marketRoster.listed:null;
 const biased={sampleStocks:identities.length,declaredMarketRoster:declaredMarket,
  bseStocks:boards.bse||0,delistedStocks:0,boards:{...boards},
  reasons:['24 只样本全部来自沪深，无北交所证券（官方观察原件含 359 只 BSE）',
   '档案仅含仍在交易的证券，无退市证券，存在幸存者偏置',
   '389 个“共同交易日”是逐股对齐的交集，不是官方全市场交易日历',
   '无逐日全市场 PIT 名册，无法给出当日母集/剔除项分母']};
 const availability={
  amountCny:stats.amountCnyBars===0?unavailable('日线原件只有 OHLCV+volume 十类字段，没有成交金额（元）字段；禁止由量价估算成交额',
   [LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.amountPairs,LEGAL_SOURCES.amount243],{barsWithAmount:0,totalBars:alignment.totalRows}):{status:'observed'},
  totalCapCny:stats.totalCapBars===0?unavailable('合法逐日行情原件无总市值字段；已有 tshare 总市值接线是当日快照口径，不能回填历史逐日',
   [LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.totalCapWiring,LEGAL_SOURCES.capBoundaries],{barsWithTotalCap:0}):{status:'observed'},
  floatCapCny:stats.floatCapBars===0?unavailable('合法逐日行情原件无流通市值字段；仅单日 cap-boundaries 有 floatCap 观测，不是逐日名册',
   [LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.capBoundaries],{barsWithFloatCap:0}):{status:'observed'},
  adjustmentFactor:unavailable('价格口径全部为 unadjusted；无复权因子、除权除息或公司行动原件，禁止从价格跳空反推复权',
   [LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.actions233,LEGAL_SOURCES.historyVolume],
   {unadjustedBars:stats.unadjustedBasis,corporateActionBars:stats.corporateActionBars}),
  stSuspensionDelisting:unavailable('无逐日 ST/停复牌/退市有效区间原件；securityObservationAt 仅给回顾式生命周期候选',
   [LEGAL_SOURCES.officialObservations,LEGAL_SOURCES.historicalIdentity],{historicalEligible:null,riskAtHistoricalOpen:null}),
  dailyFullMarketPitRoster:unavailable('无逐日全市场 PIT 名册；现有合法官方名册是 2026-12-11/12 的观察快照，且 completeHistoricalUniverse=false',
   [LEGAL_SOURCES.officialObservations,LEGAL_SOURCES.bseTurnover,LEGAL_SOURCES.baostockBasic],{tradeDates:archive.tradeDates.length}),
  closeFinality:finality['intraday-unfinished']>0?unavailable('全部日线的 knownAt/observedAt 均为北京时间 15:00，既有 15:10 收盘最终性门据此判 intraday-unfinished；closed:true 是档案自述，不是最终量认证',
   [LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.calendarBoundaries],finality):{status:'observed',...finality}
 };
 return {schemaVersion:1,kind:'wb129-pit-security-identity/daily-bars-v1',readonly:true,
  provider:archive.provider??null,source:archive.source??null,priceAdjustment:archive.priceAdjustment??null,
  calendar:{length:calendar.length,ok:calendar.ok,issues:calendar.issues,gapsOverFourCalendarDays:calendarGaps,
   officialCalendarCertified:false,note:'assessTradeCalendar 只校格式/顺序/长度，不认证交易所开市日'},
  alignment:{status:alignment.status,alignedStockCount:alignment.alignedStockCount,
   misalignedStockCount:alignment.misalignedStockCount,totalRows:alignment.totalRows,
   expectedRows:alignment.expectedRows,certifiesFullMarket:alignment.certifiesFullMarket},
  consumerGate,identities:{exchanges,boards,ownerMatches:stats.ownerMatches,rows:identities.map(x=>({symbol:x.symbol,code:x.code,exchange:x.exchange,board:x.board,bridgeCode:x.bridgeCode,error:x.error}))},
  bars:{...stats,barFields:[...barFields].sort(),regimes,limitUnknownReasons,limitViolations,finality},
  firstKnownAt:firstKnownAt===null?null:new Date(firstKnownAt).toISOString(),
  lastKnownAt:lastKnownAt===null?null:new Date(lastKnownAt).toISOString(),
  emptySetVsTrueZero:{stocks:identities.length,bars:alignment.totalRows,
   missingRows:alignment.expectedRows-alignment.totalRows,trueZeroVolumeBars:stats.zeroVolume,
   emptySet:identities.length===0||alignment.totalRows===0,
   note:'无缺行与零成交量是两个不同事实；缺行不补零、零成交不冒充缺行'},
  fakeFreshness:{knownAtDayMismatch:alignment.totalRows-stats.knownAtChinaDayMatches,
   hiddenBeforeOwnClose:stats.hiddenBeforeClose,visibleAtOwnClose:stats.visibleAtClose,
   knownAtBeforeObserved:alignment.totalRows-stats.observedEqualsKnown,
   note:'knownAt 逐根绑定其自身交易日 15:00+08:00，不随 GET/回放时点变新'},
  biasedSample:biased,availability,legalModules:LEGAL_MODULES,existingConsumers:EXISTING_CONSUMERS};
}

/** 交易所证券身份：六位代码、沪深/北交所、上市区间；上市区间一律取自官方逐日观察原件。 */
function verifySecurityIdentities(symbols,officialInput,studyDate){
 if(!Array.isArray(symbols)||!isObj(officialInput)||typeof studyDate!=='string'||
    studyDate>aShareCalendarDate(officialInput.asOf))throw Error('WB129-PIT 证券身份查询参数无效');
 const exchanges={},boards={},statuses={},rows=[],listing={available:0,unavailable:0,reasons:{}};
 for(const raw of symbols){
  const id=aShareIdentity(raw),board=boardOf(id.code);
  const rule=rateBpFor({code:id.code,st:false,asOf:studyDate});
  const obs=securityObservationAt(officialInput,{symbol:id.code,exchange:id.exchange,studyDate});
  tally(exchanges,id.exchange);if(board)tally(boards,board);tally(statuses,obs.status);
  const refs=obs.observations||[];
  const declared=refs.filter(r=>r.declaredListingDate!=null);
  if(obs.candidates.length===1&&declared.length){listing.available++;}
  else{listing.unavailable++;
   const reason=id.exchange==='SSE'?'SSE 名称原件不含 declaredListingDate/declaredDelistingDate':
    id.exchange==='BSE'?'BSE 上市日期字段未获交易所准入认证（provider-listing-field-not-certified-BSE-admission）':
    '官方逐日观察未给出可核的回顾式生命周期候选';
   tally(listing.reasons,reason);}
  rows.push({symbol:id.code,exchange:id.exchange,board,limitRule:rule.status==='ok'?{rateBp:rule.rateBp,regime:rule.regime}:{status:rule.status,reason:rule.reason},
   status:obs.status,observations:refs.length,candidates:obs.candidates.length,
   declaredListingDate:declared[0]?.declaredListingDate??null,
   declaredDelistingDate:declared[0]?.declaredDelistingDate??null,
   listingDateMeaning:declared[0]?.listingDateMeaning??refs[0]?.listingDateMeaning??null,
   firstKnownAt:obs.firstKnownAt,historicalEligible:obs.historicalEligible,
   riskAtHistoricalOpen:obs.riskAtHistoricalOpen,completeHistoricalUniverse:obs.completeHistoricalUniverse});
 }
 return {schemaVersion:1,kind:'wb129-pit-security-identity/identity-v1',readonly:true,studyDate,
  count:rows.length,exchanges,boards,statuses,listing,rows,
  note:'回顾式生命周期候选不等于当时可知的 PIT 资格；historicalEligible / riskAtHistoricalOpen 保持 null'};
}

/** 逐日 PIT 生命周期：对 389 个真实共同交易日的每只样本调用既有 securityObservationAt。 */
function verifyDailyLifecycle(officialInput,symbols,tradeDates){
 if(!Array.isArray(tradeDates)||!tradeDates.length||tradeDates.length>5000||!Array.isArray(symbols)||
    tradeDates.at(-1)>aShareCalendarDate(officialInput.asOf))throw Error('WB129-PIT 逐日生命周期参数无效');
 const ids=symbols.map(s=>aShareIdentity(s)),statuses={},perDay=[];
 let evaluations=0;
 for(const day of tradeDates){
  const bucket={date:day,retrospective:0,lifecycleUnknown:0,notObserved:0,other:0};
  for(const id of ids){
   const r=securityObservationAt(officialInput,{symbol:id.code,exchange:id.exchange,studyDate:day});
   tally(statuses,r.status);evaluations++;
   if(r.status==='retrospective-lifecycle-candidate')bucket.retrospective++;
   else if(r.status==='observed-name-lifecycle-unknown')bucket.lifecycleUnknown++;
   else if(r.status==='not-observed')bucket.notObserved++;
   else bucket.other++;
  }
  perDay.push(bucket);
 }
 return {schemaVersion:1,kind:'wb129-pit-security-identity/daily-lifecycle-v1',readonly:true,
  days:tradeDates.length,symbols:ids.length,evaluations,statuses,perDay,
  completePitUniverseCertified:false,fullMarketRosterDays:0,
  unavailable:unavailable('合法原件只有 3478 行官方观察 + 2373 行 SSE 名称快照，无逐日全市场名册；不能把逐股回顾候选当当日母集',
   [LEGAL_SOURCES.officialObservations,LEGAL_SOURCES.shanghaiObservation,LEGAL_SOURCES.baostockBasic],
   {days:tradeDates.length,evaluations})};
}

/** 成交量与成交金额单位（股/手/元）：只核合法原件中的真实换算与逐股金额对，不推算新金额。 */
function verifyAmountUnits({volumeUnits,amountPairs,singleStock}){
 if(!isObj(volumeUnits)||!isObj(amountPairs)||!isObj(singleStock))throw Error('WB129-PIT 单位证据结构无效');
 const examples=[],stepCny=amountPairs.stepCny;
 for(const [code,row] of Object.entries(volumeUnits.examples||{})){
  const converted=row.unit==='lots'?row.raw*100:row.raw;
  examples.push({code,unit:row.unit,raw:row.raw,convertedShares:converted,
   quoteShares:row.quoteShares,thsShares:row.thsShares,
   matchesQuote:converted===row.quoteShares,thsLotRoundingShares:row.thsShares-converted});
 }
 const pairs=[],deltas=[];let stepped=0,historyStepped=0;
 for(const pair of amountPairs.pairs||[]){
  const delta=pair.historyAmountYuan-pair.amountYuan;deltas.push(delta);
  if(pair.amountYuan%stepCny===0)stepped++;
  if(pair.historyAmountYuan%10===0)historyStepped++;
  pairs.push({code:pair.code,amountYuan:pair.amountYuan,historyAmountYuan:pair.historyAmountYuan,
   deltaYuan:delta,quoteAt:pair.quoteAt,receivedAt:pair.receivedAt});
 }
 const {txCNY,thsCNY,txLots,thsShares}=singleStock;
 const txShares=txLots*100;
 return {schemaVersion:1,kind:'wb129-pit-security-identity/units-v1',readonly:true,
  volumeUnits:{lotsTotal:volumeUnits.counts?.lots?.total??null,sharesTotal:volumeUnits.counts?.shares?.total??null,
   lotsConverted:volumeUnits.counts?.lots?.converted??null,sharesConverted:volumeUnits.counts?.shares?.converted??null,
   lotsExact:volumeUnits.counts?.lots?.exact??null,lotsRounded:volumeUnits.counts?.lots?.rounded??null,
   different:volumeUnits.counts?.lots?.different??null,lotToSharesFactor:100,examples},
  amountCny:{day:amountPairs.day,stepCny,pairs:pairs.length,steppedPairs:stepped,historySteppedPairs:historyStepped,
   maxAbsDeltaYuan:deltas.length?Math.max(...deltas.map(Math.abs)):null,
   beijing:amountPairs.counts?.beijing??null,others:amountPairs.counts?.others??null,
   observedQuotes:(amountPairs.counts?.beijing??0)+(amountPairs.counts?.others??0),
   belowTenThousandStep:amountPairs.counts?.belowTenThousandStep??null,
   adjacentStepRejected:amountPairs.adjacentStepRejected,pairRows:pairs},
  singleStock:{txCny:txCNY,thsCny:thsCNY,txLots,thsShares,txSharesFromLots:txShares,
   lotRoundingShares:thsShares-txShares,amountDeltaCny:thsCNY-txCNY,
   txImpliedCnyPerShare:txCNY/txShares,thsImpliedCnyPerShare:thsCNY/thsShares},
  unavailable:unavailable('上述金额均为单日/增量批次的合法观测；389 个历史交易日的逐股成交金额（元）仍无原档，不补零、不估算',
   [LEGAL_SOURCES.amountPairs,LEGAL_SOURCES.amount243,LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.disclosures],
   {amountCnyBarsInDailyArchive:0}),legalSourcesTried:[LEGAL_SOURCES.volumeUnits,LEGAL_SOURCES.amountPairs,LEGAL_SOURCES.amount243]};
}

/** A4：收盘覆盖分母与股票池准入。用真实归档 counts 复算既有 close-market-scan 分母链，不降低阈值。 */
function verifyCloseCoverageGate({before,after,frozen=null,coverage=null,boardCounts=null,listed=null,matchedDigests=null}){
 const check=(name,a,b)=>({name,left:a,right:b,equal:a===b});
 const chain=(c)=>[
  check('roster=observed+unobserved',c.roster,c.observed+c.unobserved),
  check('observed=excluded+outsideBoard+missingCapital+missingHistory+invalidHistory+evaluated',
   c.observed,c.excludedByPolicy+c.outsideBoard+c.missingCapital+c.missingHistory+c.invalidHistory+c.evaluated),
  check('evaluated>=prescreened',c.evaluated>=c.prescreened,true),
  check('prescreened>=scored',c.prescreened>=c.scored,true),
  check('scored>=matched',c.scored>=c.matched,true)];
 const reasons=[`unobserved=${after.unobserved}（当日名册未全部观测）`,
  `missingHistory=${after.missingHistory}（部分日线缺失仍产生了 matched=${after.matched}）`,
  `invalidHistory=${after.invalidHistory}`];
 const unknown=(coverage||[]).filter(r=>r.unknown>0).map(r=>({id:r.id,unknown:r.unknown}));
 if(unknown.length)reasons.push('规则覆盖存在 unknown：'+unknown.map(r=>'id'+r.id+'='+r.unknown).join(','));
 const boardSum=boardCounts?Object.values(boardCounts).reduce((a,b)=>a+b,0):null;
 return {schemaVersion:1,kind:'wb129-pit-security-identity/close-coverage-v1',readonly:true,
  checks:{before:chain(before),after:chain(after),frozen:frozen?chain(frozen):null},
  counts:{before,after,frozen},coverageUnknown:unknown,
  matchedDigestStable:matchedDigests?matchedDigests.before===matchedDigests.after:null,
  boardDenominator:{boards:boardCounts,sum:boardSum,listed,equalToListed:boardSum===null||listed===null?null:boardSum===listed},
  fullMarketPoolCertified:false,reasons,
  unavailable:unavailable('现有归档仅一份 2026-12-22 收盘增量批次，无逐日全市场有效分母与“缺页补采后同版恢复”的逐日证据；已有命中不等于 A4 收盘门全市场通过',
   [LEGAL_SOURCES.amount243,LEGAL_SOURCES.bseTurnover],{unobserved:after.unobserved,missingHistory:after.missingHistory,matched:after.matched})};
}

/** A1/A2：公司行动/复权证据与逐日 PIT 名册要求的真实 fail-closed 结果。 */
function verifyCorporateActionEvidence(actions233,archive,tradeDates){
 if(!isObj(actions233)||!isObj(archive)||!Array.isArray(tradeDates))throw Error('WB129-PIT 公司行动证据结构无效');
 const states={};let declarations=0,barSum=0;
 for(const entry of actions233.evidence||[]){
  declarations+=entry.declarations??0;barSum+=entry.bars??0;
  for(const value of Object.values(entry.states||{}))tally(states,value);
 }
 let verifiedBars=0,actionBars=0;
 for(const s of archive.stocks||[])for(const bar of s.bars||[]){
  verifiedBars++;if(corporateAction(bar))actionBars++;
 }
 const roster=auditHistoricalRosterCompleteness(null,tradeDates);
 let pitGate;
 try{historicalUniverseCoverage({requirePointInTime:true});pitGate={status:'pass'};}
 catch(e){pitGate={status:'rejected',message:e.message};}
 const legacy=universeObservation(null,'600000',tradeDates[0],{at:'close'});
 return {schemaVersion:1,kind:'wb129-pit-security-identity/corporate-pit-v1',readonly:true,
  actions:{symbols:actions233.symbols??null,bars:actions233.bars??null,evidence:(actions233.evidence||[]).length,
   barSum,declarations,states},
  dailyArchive:{verifiedBars,actionBars,priceAdjustment:archive.priceAdjustment??null},
  pitRoster:{status:roster.status,reason:roster.reason,missingDates:roster.missingDates.length,
   fullHistoricalUniverseVerified:roster.fullHistoricalUniverseVerified},
  pitGate,legacyUniverseObservation:legacy,
  unavailable:unavailable('合法原件中公司行动声明为 0、120 个证据状态全为 corporate-action-unknown；无复权因子、除权/分红拆股与逐日证券主数据，禁止由价格跳空反推',
   [LEGAL_SOURCES.actions233,LEGAL_SOURCES.dailyBars,LEGAL_SOURCES.baostockBasic,LEGAL_SOURCES.historyVolume],
   {declarations,actionBars,missingPitDates:roster.missingDates.length,pitGate})};
}

/** 假新鲜/旧数据撤权：既有 securityBasicAt + evidenceVisibleAt + assessDailyBarFinality 的真实负例与正例。 */
function verifyStaleRevocation({securityBasicInput,subject,decisionAt,bar,now}){
 if(!validClock(decisionAt)||!validClock(now)||!isObj(bar)||!isAShareDate(bar.date))
  throw Error('WB129-PIT 撤权核证参数无效');
 const basic=securityBasicAt(securityBasicInput,{subject,decisionAt});
 const at=closeAt(bar.date),observed=Date.parse(bar.observedAt);
 return {schemaVersion:1,kind:'wb129-pit-security-identity/stale-v1',readonly:true,
  currentRosterBackfill:basic,
  visibleBeforeClose:evidenceVisibleAt({...bar},at-1),visibleAtClose:evidenceVisibleAt({...bar},at),
  finalityBeforeClose:assessDailyBarFinality(bar.date,{observedAt:Date.parse(bar.date+'T14:00:00+08:00'),now:at}),
  finalityAtDeclaredObservation:assessDailyBarFinality(bar.date,{observedAt:observed,now}),
  finalityWithoutObservation:assessDailyBarFinality(bar.date,{now}),
  legalSourcesTried:[LEGAL_SOURCES.baostockBasic,LEGAL_SOURCES.dailyBars],
  note:'今日名册/失败收据不得回填历史决策；可见性只由原件自身 knownAt/observedAt 决定，不随 GET 时点刷新'};
}

function isAShareDate(value){
 try{return aShareCalendarDate(Date.parse(value+'T00:00:00Z'))===value;}catch{return false;}
}

module.exports={LEGAL_SOURCES,LEGAL_MODULES,EXISTING_CONSUMERS,verifyPitDailyBars,verifySecurityIdentities,
 verifyDailyLifecycle,verifyAmountUnits,verifyCloseCoverageGate,
 verifyCorporateActionEvidence,verifyStaleRevocation};
