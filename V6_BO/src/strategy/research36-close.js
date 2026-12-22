'use strict';
const {sameTencentCloseAmount}=require('../core/public-market');

const {evaluateResearch36}=require('./research36');
const {isAShareCalendarDate}=require('../core/a-share-calendar');

function closeQuery(params){
 const keys=[...params.keys()];
 if(keys.some(k=>!['symbol','date','basis','token','snapshot'].includes(k)||params.getAll(k).length!==1))return null;
 if(keys.every(k=>k==='token'))return {catalog:true};
 const code=params.get('symbol'),date=params.get('date'),basis=params.get('basis');
 if(!/^\d{6}$/.test(code)||!isAShareCalendarDate(date)||
   (basis!==null&&(basis!=='szse-turnover'||!/^[03]/.test(code))))return null;
 if(params.has('snapshot')){
  const snapshot=params.get('snapshot');
  if(basis||!/^[a-f0-9]{24}$/.test(snapshot))return null;
  return {code,date,basis,snapshot};
 }
 return {code,date,basis};
}

// Pairwise checks prevent a middle provider bridging two conflicting values.
// Never treat Tencent's rounded lots as an exact share observation.
function observedVolume(code,b,m,last,meta){
 const fail=()=>{throw Error('原始日线与收盘证据冲突');};
 if(last.volume===m.volumeShares&&(m.historyVolumeShares==null||m.historyVolumeShares===last.volume))return null;
 if(m.historySource!=='ths'||!/^[a-f0-9]{24}$/.test(m.closeSnapshotId)||
    !['sina','eastmoney','tencent'].includes(meta.provider)||meta.source!==meta.provider||
    b.volumeShares!==m.historyVolumeShares||b.volumeStatus!=='reported'||b.amountStatus!=='reported'||
    b.amountYuan!==m.historyAmountYuan||!Number.isFinite(b.amountYuan)||b.amountYuan<=0||
    m.amountUnit!=='CNY'||!sameTencentCloseAmount(code,m.amountYuan,b.amountYuan))return fail();
 const {dailyVolume,LOT}=require('../core/volume-consistency');
 const unit=require('../core/public-market').tencentVolumeUnit(code);
 const original={source:meta.provider,unit:'shares',value:last.volume,trusted:true};
 const daily={source:'ths',unit:'shares',value:b.volumeShares,trusted:true};
 const quote={source:'tencent',unit,value:unit==='lots'?m.volumeShares/LOT:m.volumeShares,trusted:true};
 if(!dailyVolume(code,m.tradeDate,original,daily).accepted)return fail();
 const checked=dailyVolume(code,m.tradeDate,daily,quote);
 const rounded=unit==='lots'&&m.volumeComparison==='rounded-lots'&&Number.isSafeInteger(quote.value)&&
    Math.abs(daily.value-m.volumeShares)<=LOT/2&&(
     last.volume===daily.value||
     // Tencent's unadjusted series can carry the same whole-lot figure as
     // its quote. This is one source, not another independent confirmation.
     (meta.provider==='tencent'&&last.volume===m.volumeShares&&
      Math.round(daily.value/LOT)===quote.value&&checked.accepted));
 if(!rounded&&m.volumeComparison!==(checked.delta===0?'exact':'within-three-lots'))return fail();
 if(!rounded&&(!checked.accepted||!dailyVolume(code,m.tradeDate,original,quote).accepted))return fail();
 if(m.volumeComparison==='within-three-lots'&&(!m.volumeCheck?.decisionStable||!m.volumeCheck.accepted||m.volumeCheck.source!==checked.source||m.volumeCheck.left!==daily.value||
    m.volumeCheck.right!==m.volumeShares||m.volumeCheck.selected!==checked.selected||
    m.volumeCheck.delta!==checked.delta||m.volumeCheck.reason!==checked.reason))return fail();
 return {shares:last.volume,historyDifferenceShares:Math.abs(last.volume-daily.value),
  quoteDifferenceShares:Math.abs(last.volume-m.volumeShares),source:meta.provider,confirmation:'ths',quoteSource:'tencent',
  ...(unit==='lots'?{lots:quote.value}:{quoteShares:quote.value}),historyShares:daily.value};
}

// Only the aligned final candle and its confirmed reference close are
// comparable with the unadjusted quote. Never relabel the qfq history.
function observedInput(code,b,m,now,reader,benchmark,marketContext){
 if(!reader)return null;
 const record=reader.read(code,{asOf:now,minimumDate:m.tradeDate});
 const bars=record?.rows,meta=record?.readMeta?.snapshot,last=bars?.at(-1);
 if(!last||last.date!==m.tradeDate||!meta?.originalArchive||meta.priceBasis!=='unadjusted'||
    meta.volumeUnit!=='shares'||record.observationHash!==meta.observationHash||
    !record.researchOnly||record.canTrade!==false||record.canNotify!==false)return null;
 if(['open','close','high','low'].some(k=>last[k]!==b[k]))
    throw Error('原始日线与收盘证据冲突');
 const volumeProof=observedVolume(code,b,m,last,meta);
 // The previous unadjusted close can legitimately differ on a corporate
 // action day. Isolate the series rather than mixing the reference bases.
 if(bars.at(-2)?.close!==b.adjustedPreviousClose)return {excluded:{
    reason:'未复权昨收与当日参考价不同，未拼接历史技术指标',
    priorClose:bars.at(-2)?.close,referenceClose:b.adjustedPreviousClose,
    hash:record.observationHash,receivedAt:meta.receivedAt}};
 const calendar=require('../core/research-calendar-source').readResearchCalendar({symbol:code,asOf:now});
 if(calendar.status!=='available')return null;
 const {input,reviewWindow}=require('./research36-observation').compileObservation({
   asOf:now,marketContext,observation:{observationHash:record.observationHash},
   stock:{symbol:code,source:meta.source,provider:meta.provider,priceBasis:meta.priceBasis,observedAt:meta.receivedAt,bars}
 },{reviewEnd:m.tradeDate,closeIndex:benchmark,tradingDates:calendar.tradeDates,publicHistory:meta.provider==='sina'});
 if(!input.stock.bars.length)return null;
 return {stock:input.stock,volumeProof,reviewWindow,provider:meta.provider,hash:record.observationHash,receivedAt:meta.receivedAt};
}
function evaluateClose({code,date,basis},{focusBar:b,closeMeasures:m},now,reader,benchmark,marketContext){
 if(!m||m.code!==code||m.tradeDate!==date||m.source!=='tencent'||m.scope!=='market-close'||
    m.retrospective!==true||m.canTrade!==false||m.canTrain!==false||m.canNotify!==false||
    !Number.isSafeInteger(m.availableAt)||m.availableAt>now||m.quoteAt>m.availableAt||
    b?.date!==date||b.close!==m.price||!(b.adjustedPreviousClose>0)||b.periodComplete!==true)return null;
 const capital=basis==='szse-turnover'?m.exchangeTurnover:null;
 if(basis&&(!capital||capital.comparison!=='consistent'||capital.tradeDate!==date||capital.code!==code||
   capital.volumeShares!==m.volumeShares||capital.availableAt!==m.availableAt||
   Math.round(m.turnover*100)!==Math.round(capital.recomputedTurnover*100)))return null;
 // A late retrieval may describe a statement already public by the close.
 // Keep the actual retrieval clock and bind each value to its own revision.
 const filings=marketContext?.financials;
 const dated=filings&&Object.values(filings.datasets||{}).every(d=>Array.isArray(d?.records)&&
   d.records.every(r=>r?.publicationDate<=date&&r.updatedDate<=date));
 const features=dated?require('../core/public-stock-financials').financialFeatures(filings,{code,asOf:now}):{};
 if(marketContext?.cash&&features.operatingCashToProfit)features.freeCashflow=marketContext.cash;
 const add=(field,value,unit,source=m.source,evidenceId=m.quoteRecordId)=>{
  if(!Number.isFinite(value))return;
  features[field]={code,value,unit,source,evidenceId,observedAt:m.quoteAt,
    availableAt:m.availableAt,recordedAt:m.availableAt};
 };
 add('dailyReturnPct',(b.close/b.adjustedPreviousClose-1)*100,'percent');
 if(b.high>b.low)add('closeLocation',(b.close-b.low)/(b.high-b.low),'ratio');
 const turnoverPct=m.turnoverStatus==='consistent'?m.turnover:null;
 if(capital&&turnoverPct==null)return null;
 if(turnoverPct!=null)add('turnoverPct',turnoverPct,'percent',capital?.source,capital?.sourceHash);
 const original=observedInput(code,b,m,now,reader,benchmark,
   marketContext&&{...marketContext,financials:undefined,cash:undefined});
 const stock=original?.stock?{code,bars:original.stock.bars,features:{...original.stock.features,...features}}:{code,features};
 const result=evaluateResearch36({stock,asOf:now});
 if(original?.volumeProof){
  const signature=r=>JSON.stringify(r.evaluations.map(e=>[e.id,e.status,e.score,e.checks.map(c=>c.pass)]));
  const expected=signature(result);
  for(const volume of new Set([m.historyVolumeShares,m.volumeShares])){
   if(volume===stock.bars.at(-1).volume)continue;
   // Counterfactual only. Never save, return or blend the alternate input.
   const bars=[...stock.bars.slice(0,-1),{...stock.bars.at(-1),volume}];
   if(signature(evaluateResearch36({stock:{...stock,bars},asOf:now}))!==expected)
    throw Error('成交量差异影响规则或评分，等待核验');
  }
 }
 if(original?.volumeProof)original.volumeProof.decisionStable=true;
 if(features.freeCashflow&&result.evaluations.find(e=>e.id==='cashflow')?.checks.some(c=>c.field==='freeCashflow'&&c.value!=null)){
  const {operatingCashCny,capexCashCny}=features.freeCashflow;
  result.cashCents=[operatingCashCny,capexCashCny].map(n=>Math.round(n*100));
 }
 const statements={};
 for(const [field,proof] of Object.entries(features)){
  if(proof.source!=='eastmoney-financials')continue;
  const {reportDate,publicationDate,updatedDate,availableAt,evidenceId}=proof;
  statements[field]={reportDate,publicationDate,updatedDate,availableAt,evidenceId};
 }
 if(Object.keys(statements).length)result.statementEvidence=statements;
 if(features.roePct){
  const {reportDate,publicationDate,updatedDate,availableAt}=features.roePct;
  result.disclosure={reportDate,publicationDate,updatedDate,availableAt};
 }
 if(original?.excluded)result.excludedHistory=original.excluded;
 if(original?.stock)result.originalHistory={provider:original.provider,hash:original.hash,receivedAt:original.receivedAt,bars:stock.bars.length,...(original.volumeProof?{volumeProof:original.volumeProof}:{}),...(original.reviewWindow?{reviewWindow:original.reviewWindow}:{}),priceBasis:'unadjusted'};
 const {exchangeTurnover,...evidence}=m;
 return {...result,tradeDate:date,scope:basis||m.scope,quoteRecordId:m.quoteRecordId,
  retrospective:true,canTrain:false,evidence:{...evidence,turnoverPct,...(capital?{capital}:{})}};
}
module.exports={closeQuery,evaluateClose};
