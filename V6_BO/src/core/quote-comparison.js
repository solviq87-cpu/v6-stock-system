'use strict';
// Compare original provider rows without loading chart, financial or trading services.
const {aShareCalendarDate}=require('./a-share-calendar');
const {quoteTurnoverPercent,quoteChangePercent,quoteFloatCapCny,providerQuoteEvidence,BASE_QUOTE_MAX_AGE_MS,amountReadout,quoteMeasureFields,retainableQuote}=require('./quote-evidence');
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const quantity=x=>finite(x)&&x>=0?x:null;
const rounded=x=>finite(x)?+x.toFixed(6):null;
const rawDay=at=>Number.isSafeInteger(at)&&at>0&&at<8e15?aShareCalendarDate(at):null;
function contaminated(row,code,now){
 return !row||row.code!=null&&row.code!==code||row.symbol!=null&&row.symbol!==code||
  ['mock','fixture','simulated','synthetic','sourceConflict','quoteSourceConflict','retracted','invalidated'].some(k=>row[k]===true)||
  ['receivedAt','knownAt','availableAt'].some(k=>row[k]!=null&&(!rawDay(row[k])||row[k]>now));
}
function hasPrices(row){
 return [row.open,row.close,row.high,row.low].every(positive)&&row.low<=Math.min(row.open,row.close)&&row.high>=Math.max(row.open,row.close);
}
function quoteAmplitude(high,low,preClose){
 // Use the decimals carried by the quote. Subtracting binary floats can
 // move an exact half below the six-place rounding boundary.
 const parts=[high,low,preClose].map(value=>{
  const [mantissa,exponent='0']=String(value).split('e');
  const [whole,fraction='']=mantissa.split('.');
  return {digits:BigInt(whole+fraction),power:Number(exponent)-fraction.length};
 });
 const power=Math.min(...parts.map(part=>part.power));
 const [upper,lower,base]=parts.map(part=>part.digits*10n**BigInt(part.power-power));
 const millionths=((upper-lower)*200000000n+base)/(2n*base);
 const percent=Number(`${millionths}e-6`);
 return finite(percent)?percent:null;
}
// Diagnostic only. A reported turnover may have been rounded at the
// supplier. Never infer more precision or replace it with close * shares.
function amountRangeStatus(row,shares,yuan){
 if(row.priceBasis!=='unadjusted'||!positive(row.low)||!positive(row.high)||!positive(row.price)||
    row.low>row.price||row.price>row.high||!Number.isSafeInteger(shares)||shares<=0||!positive(yuan))return 'unknown';
 const exactCents=value=>{
  const scaled=value*100,rounded=Math.round(scaled);
  return Number.isSafeInteger(rounded)&&Math.abs(scaled-rounded)<=Math.abs(scaled)*Number.EPSILON?rounded:null;
 };
 const low=exactCents(row.low),high=exactCents(row.high),amount=exactCents(yuan);
 if(low===null||high===null||amount===null||!Number.isSafeInteger(high*shares))return 'unknown';
 return amount<low*shares||amount>high*shares?'review':'within';
}
function quoteNumbers(row){
 const m=quoteMeasureFields(row);
 const amount=amountReadout(m.amountStatus?{...row,amountStatus:m.amountStatus}:row,m.volumeShares,m.amountUnit,m.amountMethod);
 const price=positive(row.price)?row.price:null,preClose=positive(row.preClose)?row.preClose:null;
 return {...m,volumeShares:m.volumeShares??null,volumeLots:m.volumeShares==null?null:m.volumeShares/100,
  ...amount,amountRangeStatus:amountRangeStatus(row,m.volumeShares,amount.amountYuan),
  price,pct:quoteChangePercent(row),preClose,change:price&&preClose?rounded(price-preClose):null,
  amplitudePct:price&&preClose&&positive(row.low)&&positive(row.high)&&
   row.low<=price&&row.high>=price&&(!positive(row.open)||row.open>=row.low&&row.open<=row.high)
   ?quoteAmplitude(row.high,row.low,preClose):null,
  open:positive(row.open)?row.open:null,high:positive(row.high)?row.high:null,low:positive(row.low)?row.low:null,
  turnover:quoteTurnoverPercent(row),floatCap:quoteFloatCapCny(row),mktcap:quantity(row.mktcap)};
}
// Source identity and time are atomic. An equal-time contradiction must not
// be decided by arrival order. A newer partial observation never borrows data.
const providerFields=['speed','volumeRatio','fiveMinuteChangePct'];
// Conflict comparison concerns the original observations, not permission
// to act. Preserve direct provider contradictions even in late archives.
// A supplement belongs to a different receipt and must prove both identities.
function providerWitness(row,now=Date.now(),lag=BASE_QUOTE_MAX_AGE_MS){
 const out={};
 for(const key of providerFields){
  out[key]=null;
  if(!finite(row[key]))continue;
  const speed=key==='speed';
  const link=speed?row.speedEvidence:row.fieldEvidence?.[key];
  if(link==null){
   if(row.quoteSource==='eastmoney')out[key]=row[key];
   continue;
  }
  const proof=providerQuoteEvidence(row,key,now,lag);
  if(!proof)continue;
  out[key]=proof.value;
  if(speed)out.speedEvidence=proof;
  else (out.fieldEvidence??={})[key]=proof;
 }
 return out;
}
const comparisonFields=[...providerFields,'price','pct','preClose','high','low','open','amountYuan','volumeShares','turnover','floatCap','mktcap','priceBasis'];
function comparableConflict(a,b){
 return comparisonFields.some(key=>a[key]!=null&&b[key]!=null&&a[key]!==b[key]);
}
// Compare the original same-instant observations, never a merged tick.
// A confirmed live action or an unclassified source keeps its strict gate.
const knownSources=new Set(['sina','ths','tencent','eastmoney']);
const {withinReportedPrecision}=require('./market-field-precision');
function pairedVolume(a,b){
 const day=rawDay(a.quoteAt);
 const input=row=>({code:row.code,day:row.tradeDate??rawDay(row.quoteAt),at:row.quoteAt,
  period:row.frequency??row.period??'tick',scope:row.volumeScope??'session-total',basis:row.priceBasis,
  source:row.quoteSource,upstream:row.upstreamGroup??row.upstream,value:row.volume,unit:row.volumeUnit,
  sharesPerLot:row.sharesPerLot,suspended:row.halt||row.suspended,
  sensitive:row.canTrade!==false||row.canNotify!==false||row.volumeSensitive===true||row.signalSensitive===true||row.riskSensitive===true,
  disputed:row.volumeUnitConflict||row.sourceConflict||row.quoteSourceConflict,
  trusted:true});
 if(!day||[a,b].some(row=>row.tradeDate!=null&&row.tradeDate!==day||
    !rawDay(row.receivedAt)||row.receivedAt<row.quoteAt||!retainableQuote(row)||!positive(row.price)||
    !knownSources.has(row.quoteSource)||!Number.isSafeInteger(quoteMeasureFields(row).volumeShares)))return null;
 const result=require('./volume-consistency').compareVolumes(input(a),input(b));
 return result.accepted?result:null;
}
// Keep each independent witness. Tolerance is not transitive: a middle
// quote cannot bridge two incompatible endpoints. No merged quote.
function comparisonWitnesses(first,now,lag){
 const seen=new Map();
 function compare(row){
  const cutoff=typeof now==='function'?now():now;
  const values={...quoteNumbers(row),...providerWitness(row,cutoff,lag)};
  const source=knownSources.has(row.quoteSource)?row.quoteSource:null;
  const keys=row.valuationBasis&&row.reportDate?[...comparisonFields,'peTtm','pb']:comparisonFields;
  const checks=new Map();
  for(const key of keys){
   const value=key==='priceBasis'?row.priceBasis:
    key==='peTtm'||key==='pb'?(finite(row[key])?row[key]:null):values[key];
   if(value==null)continue;
   let witnesses=seen.get(key);
   if(!witnesses)seen.set(key,witnesses=new Map());
   for(const {row:prior,value:other} of witnesses.values()){
    if(other===value)continue;
    if(key!=='volumeShares'&&!withinReportedPrecision(key,other,value,prior,row))return [prior,row];
    if(!checks.has(prior))checks.set(prior,pairedVolume(prior,row));
    if(!checks.get(prior))return [prior,row];
   }
   if(!witnesses.has(source))witnesses.set(source,{value,row});
  }
  return null;
 }
 compare(first);
 return compare;
}

// One calculation for original pool scoring and standalone quote views. No
// chart renderer, downloaded data, or forward quote enters this measurement.
const {computeLevels,calcProfitRatio}=require('../../analysis');
const {dailyMeasureFields,quoteRecordId,quoteObservationView}=require('./quote-evidence');
const {isAShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {dailySecurityIdentity,dailyEvidenceAvailable,dailyKlineMetadataValid,dailyKlineResearchEvidenceValid,sameQuotedPrice}=require('./kline-source-continuity');
const divide=(a,b)=>quantity(a)!=null&&positive(b)?rounded(a/b):null;
const mean=(rows,n,key)=>{
 if(rows.length<n)return null;
 const values=rows.slice(-n).map(r=>r[key]);
 return values.every(x=>quantity(x)!=null)?values.reduce((a,b)=>a+b,0)/n:null;
};
const sessionTime=at=>new Date(at+28800000);
function tradingMinutes(at){
 if(!rawDay(at))return null;
 const china=sessionTime(at);
 const minute=china.getUTCHours()*60+china.getUTCMinutes()+china.getUTCSeconds()/60;
 return Math.min(120,Math.max(0,minute-570))+Math.min(120,Math.max(0,minute-780));
}
function dailyBar(bar,history){
 return {...bar,...dailyMeasureFields(bar,history),turnover:quantity(bar.turnover)};
}
function historyWindow(row,history,day,now,session,cutoff){
 if(!day||!session||!session(day))return [];
 if(!history?.rows?.length||dailySecurityIdentity(history,row.code)!=='matched'||!rawDay(history.receivedAt)||contaminated(history,row.code,now)||
    !dailyKlineMetadataValid(history,{expectedBasis:'qfq'}))return [];
 const bars=history.rows,prior=[];
 // A newly fetched adjusted series cannot be used as if it was known on an
 // older session. Only a same-day reference can align raw and adjusted prices.
 if(!dailyEvidenceAvailable(history,history.receivedAt)||history.receivedAt>cutoff||rawDay(history.receivedAt)>day||bars.at(-1).date>day)return [];
 for(let i=bars.length-1;i>=0&&prior.length<60;i--){
  const bar=bars[i];
  if(!isAShareCalendarDate(bar.date)||i&&bar.date<=bars[i-1].date||contaminated(bar,row.code,now))return [];
  if(bar.date===day)continue;
  if(bar.knownAt>cutoff||bar.availableAt>cutoff)return [];
  // An incomplete live tail is not a veto over settled earlier sessions.
  // Stop at the first unconfirmed bar; do not splice across a gap.
  if(!assessDailyBarFinality(bar.date,{observedAt:history.receivedAt,now:history.receivedAt}).usable||
     !dailyKlineResearchEvidenceValid(i===bars.length-1?history:{},{rows:[bar],observedAt:history.receivedAt,now}))break;
  prior.push(bar);
 }
 let date=day,valid=[];
 for(const bar of prior){
  const expected=shiftSession(date,-1,session);
  if(bar.date!==expected||bar.suspended||bar.halt)break;
  valid.push(dailyBar(bar,history));date=bar.date;
 }
 return valid.reverse();
}
function shiftSession(day,step,session){
 let time=Date.parse(day+'T04:00:00Z');
 for(let i=0;i<31;i++){
  time+=step*86400000;
  const date=aShareCalendarDate(time);
  if(session(date))return date;
 }
 return null;
}
function levelsAt(prior,price,reference,aligned){
 if(!aligned)return {levels:null,levelReason:'原始报价与历史价格口径未对齐'};
 if(prior.length<25||!prior.every(hasPrices))return {levels:null,levelReason:'不足 25 根连续有效的已完成周期或价格缺失'};
 const levels=computeLevels(prior,price,null,null,{technical:true,reference});
 return {levels,levelReason:levels?.reason??null};
}
function stockMeasurements(row,history,{now=Date.now(),session,withLevels=true}={}){
 const original=measureAt(row,history,now,session,withLevels,row.quoteAt);
 // A later download may explain a settled close. It cannot change the
 // original tick's indicators or become a retrospective signal.
 if(withLevels&&original.quoteRecordId&&tradingMinutes(row.quoteAt)===240&&
    history?.receivedAt>row.quoteAt&&history.receivedAt<=now&&
    rawDay(history.receivedAt)===rawDay(row.quoteAt)&&
    assessDailyBarFinality(rawDay(row.quoteAt),{observedAt:row.quoteAt,now}).usable){
   const review=measureAt(row,history,now,session,true,history.receivedAt);
   if(review.volumeStats.historyThrough&&review.volumeStats.status==='close'){
     original.closeReview={code:row.code,tradeDate:rawDay(row.quoteAt),quoteRecordId:original.quoteRecordId,
      quoteAt:row.quoteAt,computedAt:now,volumeStats:review.volumeStats,levels:review.levels,levelReason:review.levelReason,
      retrospective:true,canTrade:false,canNotify:false};
   }
 }
 return original;
}
function measureAt(row,history,now,session,withLevels,cutoff){
 const q=quoteObservationView(row,now),day=rawDay(row.quoteAt);
 const data=quoteNumbers(row),minutes=tradingMinutes(row.quoteAt);
 const halted=!!(row.suspended||row.halt||row.tradable===false);
 const valid=!!(day&&retainableQuote(row)&&data.price&&q.quoteSource&&rawDay(row.receivedAt)&&row.receivedAt>=row.quoteAt&&
   row.receivedAt<=now&&day===q.tradeDate&&!contaminated(row,row.code,now)&&!data.volumeUnitConflict&&
   (!row.priceBasis||row.priceBasis==='unadjusted')&&q.missingReason!=='conflicting-quote-evidence'&&session?.(day));
 const prior=valid?historyWindow(row,history,day,now,session,cutoff):[];
 const mean5=mean(prior,5,'volumeShares'),mean10=mean(prior,10,'volumeShares'),mean20=mean(prior,20,'volumeShares');
 const avgTurnover5=mean(prior,5,'turnover');
 const cumulative=halted?null:data.volumeShares;
 const ratio=minutes>0?divide(cumulative,mean5*minutes/240):null;
 const close=minutes===240;
 const current=valid&&!halted&&q.quoteStatus==='recent-unverified'&&q.missingReason===null;
 const reason=!valid?'行情身份、时点或交易日不可核验':halted?'停牌或不可交易':
   minutes===0?'连续交易尚未开始':cumulative==null?'缺少成交量或明确单位':
   mean5==null?'前 5 个完整交易日成交量不足':mean5===0?'历史均量为零':
   !current&&!close?'盘中报价已过期，仅保留原时点测量':null;
 const volRatio=current||close?ratio:null;
 const volumeStats={
  quoteAt:q.quoteAt,tradeDate:day,historyThrough:prior.at(-1)?.date??null,
  historyReceivedAt:prior.length?history.receivedAt:null,historySource:prior.length?(history.src||history.source||null):null,
  volumeChange:volRatio==null||!cumulative?null:volRatio>1?'放量':volRatio<1?'缩量':'持平',
  priceChange:!valid||!cumulative||data.pct==null?null:data.pct>0?'上涨':data.pct<0?'下跌':'平盘',
  unit:'shares',avgVolume5:rounded(mean5),avgVolume10:rounded(mean10),avgVolume20:rounded(mean20),
  tradingMinutes:rounded(minutes),observedRatio:ratio,liveVolumeRatio:current&&!close?ratio:null,
  dayVolumeMultiple:close?divide(cumulative,mean5):null,averageVolume5To20:divide(mean5,mean20),
  amountMultiple:!halted&&data.amountRangeStatus!=='review'?divide(data.amountYuan,mean(prior,5,'amountYuan')):null,
  avgTurnover5:rounded(avgTurnover5),turnoverMultiple:!halted?divide(data.turnover,avgTurnover5):null,
  status:ratio==null?'unavailable':close?'close':current?'intraday':'stale',reason
 };
 const priceRecordId=quoteRecordId(row);
 const sourceFields={};
 // Preserve separately named observations for detail inspection. Do not
 // overwrite the original elapsed-volume formula or grant a current use.
 if(valid&&priceRecordId)for(const key of ['speed','volumeRatio','fiveMinuteChangePct']){
  const proof=providerQuoteEvidence(row,key,now);
  if(proof)sourceFields[key]={...proof,canNotify:false,canTrade:false};
 }
 const result={...data,quoteRecordId:priceRecordId,measuredAt:now,sourceFields,volRatio,volumeRatio:volRatio,volumeStats};
 if(valid&&row.quoteSource==='tencent'){
  const check=require('./quote-evidence').tencentQuoteCheck(row,now,volRatio);
  if(check)result.tencentFieldCheck=check;
 }
 if(withLevels){
  const basis=history?.adjust??history?.adjustment??history?.priceBasis;
  const aligned=valid&&!halted&&row.priceBasis==='unadjusted'&&basis==='qfq'&&positive(data.preClose)&&
    sameQuotedPrice(prior.at(-1)?.close,data.preClose);
  Object.assign(result,levelsAt(prior,data.price,data.preClose,aligned));
  if(result.levels)Object.assign(result.levels,{period:'day',priceBasis:basis,referenceDay:prior.at(-1).date});
 }
 return result;
}

// Legacy quote inputs use a fraction through 1 and percentage points above 1.
// Explicit units take precedence. Do not round the fraction across rule thresholds.
function profitEvidence(stock,rows){
 const supplied=stock?.profitRatio!=null;
 const raw=supplied?stock.profitRatio:calcProfitRatio(rows);
 const unit=supplied?(stock.profitRatioUnit??(finite(raw)&&raw>1?'percent':'ratio')):'ratio';
 const value=finite(raw)&&raw>=0?(unit==='percent'||unit==='%'?raw/100:unit==='ratio'?raw:null):null;
 if(value==null||value>1)return {profitRatio:null,profitRatioBasis:null};
 return {profitRatio:value,profitRatioBasis:!supplied?'turnover-model':unit==='ratio'?'snapshot-ratio':'snapshot-percent'};
}
module.exports={shiftSession,dailyBar,mean,levelsAt,profitEvidence,stockMeasurements,tradingMinutes,
 finite,positive,quantity,rounded,rawDay,
 comparisonWitnesses,contaminated,pairedVolume,quoteNumbers,providerWitness,comparisonFields,hasPrices,comparableConflict};
