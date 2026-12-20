'use strict';
// Adapt the existing immutable observation pipeline. Never relabel local receipt
// as exchange publication, or feed a newly downloaded history into an earlier run.
const {evaluateResearch36,settings,declaredProofProblem}=require('./research36');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const close=d=>Date.parse(d+'T15:00:00+08:00');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const range=(dates,last,n)=>{const i=dates.indexOf(last);return i>=n-1?dates.slice(i-n+1,i+1):[];};
// Check the raw row before reducing it to the fields used by the indicators.
// A parent receipt bounds knowledge. It cannot replace later evidence clocks.
function usableRow(row,code,cutoff){
 if(!row||!clock(cutoff)||row.final===false||row.partial===true||row.closed===false||row.isClosed===false||
    row.code!=null&&row.code!==code||declaredProofProblem(row,code,cutoff))return false;
 let prior=0;
 for(const key of ['observedAt','availableAt','recordedAt']){
  if(row[key]==null)continue;
  if(!clock(row[key])||row[key]<prior||row[key]>cutoff)return false;
  prior=row[key];
 }
 return ['knownAt','priceKnownAt','receivedAt','retrievedAt'].every(k=>row[k]==null||clock(row[k])&&row[k]<=cutoff);
}
function compileObservation(observation,{tradingDates=[],config={},publicHistory=false,closeIndex=null,reviewEnd=null}={}){
 settings(config);const {stock,asOf}=observation||{};
 if(!stock||typeof stock.symbol!=='string'||!/^\d{6}$/.test(stock.symbol)||!clock(asOf))throw Error('股票观察身份或时点无效');
 let reviewWindow;
 const code=stock.symbol,issues=[],features={},bars=[];
 const source=stock.source,version=observation.observation?.observationHash;
 const calendarOK=Array.isArray(tradingDates)&&tradingDates.length>0&&tradingDates.length<=20000&&tradingDates.every((d,i)=>day(d)&&(!i||d>tradingDates[i-1]));
 const supportedSource=['eastmoney','tencent'].includes(source)||publicHistory&&source==='sina';
 const recordOK=usableRow(stock,code,asOf)&&hash(version)&&supportedSource&&stock.provider===source&&stock.priceBasis==='unadjusted'&&
  clock(stock.observedAt)&&stock.observedAt<=asOf&&Array.isArray(stock.bars)&&stock.bars.length<=500;
 if(!recordOK)issues.push('观察档案、来源、价格口径或接收时点不完整');
 if(!calendarOK)issues.push('缺少有序交易日历，不能将缺失日线当连续交易日');
 if(recordOK&&calendarOK){
  let prior='',invalid=false;
  for(const b of stock.bars){
   const known=b?.priceKnownAt??b?.knownAt;
   if(!usableRow(b,code,known)||b.code!=null&&b.code!==code||b.symbol!=null&&b.symbol!==code||!day(b.date)||b.date<=prior||!clock(known)||known>stock.observedAt||known>asOf||
    known<close(b.date)+600000||b.closed===false||b.isClosed===false||
    b.source!==undefined&&b.source!==source||b.provider!==undefined&&b.provider!==source||b.priceBasis!==undefined&&b.priceBasis!=='unadjusted'||
    !['open','high','low','close','volume'].every(k=>finite(b[k]))||Math.min(b.open,b.high,b.low,b.close)<=0||b.volume<0||
    b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)||!tradingDates.includes(b.date)){
    invalid=true;break;
   }
   prior=b.date;
   bars.push({date:b.date,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume,
    source,priceBasis:'unadjusted',final:true,observedAt:close(b.date),availableAt:known,recordedAt:known,
    finalityBasis:'local-1510-cutoff-not-supplier-certified'});
  }
  // Only a dated retrospective review may start a new window after a
  // calendar gap. Every supplied row must still pass the checks above.
  if(!invalid&&bars.length){
   const expected=tradingDates.filter(d=>d>=bars[0].date&&d<=bars.at(-1).date);
   if(expected.length!==bars.length){
    if(reviewEnd!==bars.at(-1).date)invalid=true;
    else{
     let n=1;
     while(n<bars.length&&bars.at(-1-n).date===expected.at(-1-n))n++;
     const excluded=bars.splice(0,bars.length-n);
     reviewWindow={start:bars[0].date,end:reviewEnd,excluded:excluded.length,lastMissing:expected.at(-1-n)};
     issues.push('仅使用最后一次交易日缺口之后的连续日线');
    }
   }
  }
  if(invalid){bars.length=0;issues.push('日线存在日期缺口、未闭合、来源混合、未来或非法数值');}
 }
 const last=bars.at(-1),proof=(value,unit,src=source,refs='observation:'+version,at=last?.observedAt,known=bars.length?Math.max(...bars.map(b=>b.recordedAt)):null)=>({
  code,value,unit,source:src,evidenceId:refs,observedAt:at,availableAt:known,recordedAt:known,
  timeBasis:'session-period-end; conservative-local-availability',verifiedExternal:false});
 if(bars.length>=21){
  const width=rows=>{const mean=rows.reduce((n,b)=>n+b.close,0)/rows.length;return 4*Math.sqrt(rows.reduce((n,b)=>n+(b.close-mean)**2,0)/rows.length)/mean;};
  const previous=width(bars.slice(-21,-1)),current=width(bars.slice(-20));
  if(previous>0&&finite(current/previous))features.bandWidthRatio=proof(current/previous,'ratio');
  const p=bars.at(-2),earlier=bars.at(-3);
  if(p.high>p.low)features.priorWeakClose=proof(p.close<=earlier.close&&(p.close-p.low)/(p.high-p.low)<=.35,'boolean');
 }
 if(bars.length>=36){
  let breakout=-1,level=null;
  for(let i=bars.length-11;i<bars.length-1;i++){
   const high=Math.max(...bars.slice(i-20,i).map(b=>b.high));
   if(bars[i].close>high){breakout=i;level=high;}
  }
  const retest=breakout>=0?bars.slice(breakout+1,-1):[];
  features.priorBreakoutRetestHeld=proof(retest.length>0&&retest.some(b=>b.low<=level)&&retest.every(b=>b.close>=level),'boolean');
 }
 const context=observation.marketContext,flow=context?.funds?.stock;
 if(last&&usableRow(flow,code,flow?.retrievedAt)&&flow?.symbol===code&&flow.source==='eastmoney'&&flow.unit==='CNY'&&flow.fundsMethod==='vendor-order-size-estimate'&&hash(flow.rawHash)&&
   clock(flow.retrievedAt)&&flow.retrievedAt<=asOf&&flow.retrievedAt>=last.observedAt+600000&&Array.isArray(flow.records)&&flow.records.length<=120){
  const dates=range(tradingDates,last.date,5),rows=flow.records.filter(r=>day(r?.tradeDate)&&dates.includes(r.tradeDate));
  if(dates.length===5&&rows.length===5&&new Set(rows.map(r=>r.tradeDate)).size===5&&rows.every(r=>usableRow(r,code,flow.retrievedAt)&&finite(r.mainNetInflow)&&r.dailyResearchEligible!==false&&r.partial!==true&&r.closed!==false&&r.isClosed!==false&&r.simulated!==true&&r.retracted!==true)){
   rows.sort((a,b)=>a.tradeDate.localeCompare(b.tradeDate));let positive=0;
   for(let i=4;i>=0&&rows[i].mainNetInflow>0;i--)positive++;
   const total=rows.reduce((n,r)=>n+r.mainNetInflow,0),p=(value,unit)=>proof(value,unit,'eastmoney-order-size-estimate',flow.rawHash,last.observedAt,flow.retrievedAt);
   if(finite(total)){features.netFlow5=p(total,'CNY');features.positiveFlowDays=p(positive,'trading-days');features.flowCoverageDays=p(5,'trading-days');}
  }else issues.push('资金缺少同标的连续5个交易日的有限数值，真实0保留');
 }else issues.push('未取得可归因的个股资金原响应与完整接收时点');
 // Retained closing review uses the same benchmark windows as the original
 // index feed, never mixing providers or using a current index for a past day.
 const tx=closeIndex?.source==='tencent-index'&&closeIndex.symbol==='sh000001'&&
   Array.isArray(closeIndex.records)&&closeIndex.records.at(-1)?.tradeDate===last?.date&&!context?.indices;
 const index=tx?closeIndex:context?.indices;
 if(last&&usableRow(index,tx?'sh000001':undefined,index?.retrievedAt)&&(tx||index?.source==='eastmoney')&&hash(index.rawHash)&&clock(index.retrievedAt)&&index.retrievedAt<=asOf&&index.retrievedAt>=last.observedAt+600000&&Array.isArray(index.records)&&index.records.length<=120){
  for(const horizon of [20,60]){
   const dates=range(tradingDates,last.date,horizon+1),rows=index.records.filter(r=>dates.includes(r.tradeDate));
   const own=bars.slice(-horizon-1);
   if(dates.length===horizon+1&&own.length===dates.length&&rows.length===dates.length&&new Set(rows.map(r=>r.tradeDate)).size===rows.length&&rows.every(r=>usableRow(r,undefined,index.retrievedAt)&&finite(r.shanghaiClose)&&r.shanghaiClose>0)){
    rows.sort((a,b)=>a.tradeDate.localeCompare(b.tradeDate));
    if(own.every((b,i)=>b.date===dates[i])){
     const relative=100*(own.at(-1).close/own[0].close-rows.at(-1).shanghaiClose/rows[0].shanghaiClose);
     if(finite(relative))features['relativeReturn'+horizon+'Pct']=proof(relative,'percent',tx?'tencent-shanghai-index-relative':'eastmoney-shanghai-index-relative',version+':'+index.rawHash,last.observedAt,Math.max(index.retrievedAt,...own.map(b=>b.recordedAt)));
    }
   }
  }
 }
 if(context?.cash)features.freeCashflow=context.cash;
 Object.assign(features,require('../core/public-stock-financials').financialFeatures(context?.financials,{code,asOf}));
 const input={stock:{code,bars,features},asOf,config};
 const result=evaluateResearch36(input);
 // Original lab 33.3 and 33.6 use unadjusted observation price and arithmetic means.
 // Reject discontinuities and declared corporate actions instead of joining price bases.
 if(bars.length>=20&&stock.bars.slice(-20).every(b=>b.volume>0&&b.suspended!==true&&b.tradable!==false&&
    !b.corporateAction&&!b.simulated&&!b.retracted)){
  const average=n=>bars.slice(-n).reduce((sum,b)=>sum+b.close,0)/n;
  const ma5=average(5),ma10=average(10),ma20=average(20);
  const distancePct=100*(last.close-ma20)/ma20;
  if([ma5,ma10,ma20,distancePct].every(finite)){
   result.labClose={code,day:last.date,source,priceBasis:'unadjusted',asOf,observationHash:version,
    knownAt:Math.max(...bars.slice(-20).map(b=>b.recordedAt)),close:last.close,ma5,ma10,ma20,distancePct,
    near:Math.abs(distancePct)<=1,bull:last.close>=ma5&&ma5>ma10&&ma10>ma20};
  }
 }
 result.pipeline={version:'research36-observation-v1',mode:'existing-observation-pipeline',observationHash:hash(version)?version:null,
  barsUsed:bars.length,derivedFields:result.derivedFields,issues,
  temporalScope:'current-analysis-only; new receipt does not certify historical availability',
  incompleteStrategies:result.evaluations.filter(r=>r.missing.length).map(r=>({id:r.id,fields:r.missing.map(c=>c.field)})),
  limitations:['未复权价格可能受公司行为影响；缺状态不能认证可成交性','收盘时刻表示日线覆盖期终点，不是供应商发布时间；本次已知时点保留实际记录时间','资金按供应商订单大小估算，不表示机构真实身份','相对强弱基准为上证指数；不等于行业或全市场超额收益']};
 return {input,result,...(reviewWindow?{reviewWindow}:{})};
}
// The existing volume-ratio-prior5 formula needs *shares*, not a historical
// cash price series. Keep its six dated inputs separate from the cash quote.
function closeVolumeEvidence(row,receipt,{history,session}={}){
 const {code,tradeDate,checkedAt,historyReceivedAt,quoteRecordId}=receipt;
 if(!Array.isArray(history?.rows)||history.rows.length<6||history.receivedAt!==historyReceivedAt||
    history.src!=='tx'||receipt.historySource!=='tx'||history.adjust!=='qfq'||history.frequency!=='1d'||
    history.complete===false||typeof session!=='function'||!usableRow(history,code,historyReceivedAt))return null;
 const {stockMeasurements,dailyBar,quoteNumbers}=require('../core/stock-measurements');
 const view=stockMeasurements(row,history,{now:checkedAt,session});
 const stats=view.closeReview?.volumeStats??view.volumeStats;
 if(view.quoteRecordId!==quoteRecordId||stats.status!=='close'||stats.tradeDate!==tradeDate||
    stats.historyReceivedAt!==historyReceivedAt||!finite(stats.dayVolumeMultiple))return null;
 const tail=history.rows.slice(-6);
 if(tail.at(-1).date!==tradeDate||tail.at(-2).date!==stats.historyThrough||
    tail.some(b=>!usableRow(b,code,historyReceivedAt)||!session(b.date)||b.suspended||b.halt||b.tradable===false||
      b.corporateAction||b.complete===false||b.volumeUnitConflict||b.src!=null&&b.src!=='tx'||
      b.source!=null&&!['tx','tencent'].includes(b.source)))return null;
 const bars=tail.map(b=>dailyBar(b,history)),last=bars.at(-1);
 if(bars.some(b=>b.volumeStatus!=='reported'||!Number.isSafeInteger(b.volumeShares)||b.volumeShares<=0)||
    last.volumeShares!==receipt.volumeShares||last.volumeShares!==quoteNumbers(row).volumeShares||
    last.close!==row.price||last.open!==row.open||last.low!==row.low||last.high!==row.high||
    bars.at(-2).close!==row.preClose)return null;
 // Only the volume node is consumed. No adjusted price feature is exported.
 const total=bars.slice(0,-1).reduce((n,b)=>n+b.volumeShares,0);
 if(!Number.isSafeInteger(total)||stats.avgVolume5!==total/5)return null;
 const {volumeRatio:value}=require('./historical-indicators').barsToIndicators(bars.map(b=>({...b,volume:b.volumeShares})));
 if(!finite(value))return null;
 const observations=bars.map(({date,volumeShares})=>({date,volumeShares}));
 const evidence={code,tradeDate,source:'tencent',unit:'shares',formula:'fayo.volume-ratio.prior5.v1',
  quoteRecordId,historyReceivedAt,observations,value};
 return {...evidence,evidenceId:'volume-prior5:'+require('node:crypto').createHash('sha256').update(JSON.stringify(evidence)).digest('hex')};
}
// A cash quote checked against the same final daily bar is enough for a
// few individual predicates. It is never a 27-day unadjusted price series.
function compileMarketClose(row,receipt,asOf,context){
 const {quoteRecordId,closePublicationWindow}=require('../core/quote-observation-view');
 const id=quoteRecordId(row),date=receipt?.tradeDate;
 if(!clock(asOf)||!id||!day(date)||receipt.scope!=='market-close'||receipt.retrospective!==true||
    receipt.canTrade!==false||receipt.canNotify!==false||receipt.canTrain!==false||
    row.code!==receipt.code||row.tradeDate!==date||row.priceBasis!=='unadjusted'||row.price!==receipt.price||
    row.quoteSource!=='tencent'||row.quoteSource!==receipt.source||id!==receipt.quoteRecordId||
    row.quoteAt!==receipt.quoteAt||row.receivedAt!==receipt.receivedAt||!hash(receipt.snapshotVersion)||
    ![row.quoteAt,row.receivedAt,receipt.publishedAt,receipt.historyReceivedAt,receipt.availableAt,receipt.checkedAt].every(clock)||
    row.quoteAt<close(date)||row.quoteAt>=close(date)+9*3600000||row.receivedAt<row.quoteAt||
    receipt.publishedAt<row.receivedAt||receipt.historyReceivedAt<close(date)+600000||
    receipt.availableAt!==Math.max(receipt.publishedAt,receipt.historyReceivedAt)||
    receipt.checkedAt<receipt.availableAt||receipt.checkedAt>asOf||receipt.historyReceivedAt>=close(date)+9*3600000||
    !finite(row.preClose)||row.preClose<=0||!finite(row.low)||!finite(row.high)||row.low<=0||
    row.low>row.price||row.high<row.price)return null;
 const publication=closePublicationWindow(row,receipt.publishedAt);
 if(!publication)return null;
 // The ID binds a price, not its volume, prior close or publication clock.
 // An instant timeout can only be reviewed with the original complete batch
 // and the same final daily bar. A caller-supplied receipt cannot grant this.
 if(publication.instantAtPublication==='stale'){
  const {batch,history,session}=context||{};
  if(!Array.isArray(batch?.rows)||batch.at!==receipt.publishedAt||batch.snapshotVersion!==receipt.snapshotVersion||
     !usableRow(batch,undefined,asOf)||!batch.rows.includes(row)||!Array.isArray(history?.rows)||
     typeof session!=='function'||require('../server/market-snapshot-runtime').snapshotVersionOf(batch)!==receipt.snapshotVersion)return null;
  const bar=require('../core/stock-measurements').chartSeries(history,{code:row.code,session,now:receipt.checkedAt}).rows.at(-1);
  const original=require('../core/live-fourteen-evidence').marketCloseMeasures(row.code,history,bar,batch,receipt.checkedAt,session);
  if(!original||Object.keys(original).some(k=>original[k]!==receipt[k]))return null;
 }
 return evaluateCloseInputs(row,{...receipt,publication},asOf,id,date,context);
}

// Separate, opt-in retrospective path. A missing daily bar cannot qualify
// for compileMarketClose. An original published tick can still evidence
// individual predicates when the reported turnover matches official capital.
function compileSzseTurnover(code,date,batch,roster,asOf){
 return compileExchangeTurnover('szse',code,date,batch,roster,asOf);
}
function compileExchangeTurnover(exchange,code,date,batch,roster,asOf){
 if(typeof code!=='string'||!(exchange==='szse'?/^[03]\d{5}$/.test(code):exchange==='bse'&&/^92\d{4}$/.test(code)))return null;
 if(!day(date)||!clock(asOf)||!clock(batch?.at)||batch.at>asOf||batch.at<close(date)+600000||
    batch.at>=close(date)+9*3600000||!hash(batch.snapshotVersion)||roster?.day!==date||
    !Array.isArray(batch.rows)||!usableRow(batch,undefined,asOf))return null;
 const matches=batch.rows.filter(r=>r?.code===code);
 if(matches.length!==1)return null;
 const row=matches[0],{quoteRecordId,closePublicationWindow}=require('../core/quote-observation-view');
 const id=quoteRecordId(row),publication=closePublicationWindow(row,batch.at);
 if(!id||!publication||row.quoteRecordId!=null&&row.quoteRecordId!==id||
    row.tradeDate!==date||!clock(row.quoteAt)||row.quoteAt<close(date)+600000||
    !clock(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>batch.at||
    ![row.preClose,row.price,row.low,row.high].every(x=>finite(x)&&x>0)||row.low>row.price||row.price>row.high||
    !finite(row.pct)||Math.abs((row.price/row.preClose-1)*100-row.pct)>0.005001)return null;
 const capital=require('../server/exchange-roster').quoteTurnover(roster,row,batch.at);
 if(capital?.source!==exchange||capital.comparison!=='consistent'||!hash(capital.sourceHash))return null;
 // The publication clock is part of the signed-off field lineage. Changing
 // it or any row cannot make an instant timeout a valid historical sample.
 if((exchange==='bse'||publication.instantAtPublication==='stale')&&
    require('../server/market-snapshot-runtime').snapshotVersionOf(batch)!==batch.snapshotVersion)return null;
 return evaluateCloseInputs(row,{publishedAt:batch.at,availableAt:capital.availableAt,checkedAt:asOf,
   publication,snapshotVersion:batch.snapshotVersion,turnoverStatus:capital.comparison,turnoverUnit:'percent',
   turnover:row.turnover},asOf,id,date,null,capital);
}
function evaluateCloseInputs(row,receipt,asOf,id,date,context,capital){
 const proof={code:row.code,source:row.quoteSource,evidenceId:id,observedAt:row.quoteAt,
  receivedAt:row.receivedAt,availableAt:receipt.availableAt,recordedAt:receipt.checkedAt,observedThrough:date};
 const original={observedAt:row.quoteAt,availableAt:row.receivedAt,recordedAt:receipt.publishedAt,...row};
 // For the verified close-only path the instant TTL is retained separately
 // in the output. All other negative declarations still reach usableRow.
 if(receipt.publication.instantAtPublication==='stale'){
  delete original.quoteFreshness;
  if(original.quoteMissingReason==='stale')delete original.quoteMissingReason;
 }
 if(!usableRow(original,row.code,receipt.publishedAt)||declaredProofProblem(proof,row.code,asOf))return null;
 const features={dailyReturnPct:{...proof,unit:'percent',value:(row.price/row.preClose-1)*100}};
 if(row.high>row.low)features.closeLocation={...proof,unit:'ratio',value:(row.price-row.low)/(row.high-row.low)};
 if(receipt.turnoverStatus==='consistent'&&receipt.turnoverUnit==='percent'&&finite(receipt.turnover)&&
    receipt.turnover>=0&&row.turnover===receipt.turnover&&!row.turnoverConflict)
   features.turnoverPct={...proof,unit:'percent',value:receipt.turnover};
 const dailyVolume=capital?null:closeVolumeEvidence(row,receipt,context);
 if(dailyVolume)features.volumeRatio={...proof,unit:'ratio',value:dailyVolume.value,evidenceId:dailyVolume.evidenceId};
 const result=evaluateResearch36({stock:{code:row.code,features},asOf});
 return {...result,retrospective:true,canTrain:false,tradeDate:date,quoteRecordId:id,
  evidence:{...proof,priceBasis:row.priceBasis,snapshotVersion:receipt.snapshotVersion,historyReceivedAt:receipt.historyReceivedAt,
   price:row.price,preClose:row.preClose,high:row.high,low:row.low,turnoverStatus:receipt.turnoverStatus,
   turnoverPct:features.turnoverPct?.value??null,dailyVolume,
   publication:receipt.publication,publishedAt:receipt.publishedAt,
   ...(capital?{capital}:{reportedTurnoverPct:receipt.turnover??null,impliedTurnoverPct:receipt.recomputedTurnover??null})},scope:capital?capital.source+'-turnover':'market-close',
  limitation:capital?'仅按归档报价核对三个研究字段。'+(capital.source==='bse'?'北交所':'深交所')+'股本仅复核换手率，价格来自腾讯单源。未核对日线，不用于即时信号。':'仅核对收盘研究条件。历史成交股数仅用于日量比，不以复权价格替代未复权历史。缺少输入的规则未判定。'};
}
module.exports={compileObservation,compileMarketClose,compileSzseTurnover,compileExchangeTurnover};
