'use strict';
// Pure views over one published tick and its own daily history. No provider,
// wall-clock refresh, signal eligibility, or write is owned by this module.
const {quoteTurnoverPercent,quoteChangePercent,quoteFloatCapCny,providerQuoteEvidence,BASE_QUOTE_MAX_AGE_MS,amountReadout,dailyMeasureFields,quoteRecordId,quoteMeasureFields,quoteObservationView,retainableQuote}=require('./quote-observation-view');
const {aShareCalendarDate,isAShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {dailySecurityIdentity,dailyEvidenceAvailable,dailyKlineMetadataValid,dailyKlineResearchEvidenceValid,chartPercent,sameQuotedPrice}=require('./kline-source-continuity');
const {computeLevels,calcProfitRatio}=require('../../analysis');
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const quantity=x=>finite(x)&&x>=0?x:null;
const rounded=x=>finite(x)?+x.toFixed(6):null;
const divide=(a,b)=>quantity(a)!=null&&positive(b)?rounded(a/b):null;
const mean=(rows,n,key)=>{
 if(rows.length<n)return null;
 const values=rows.slice(-n).map(r=>r[key]);
 return values.every(x=>quantity(x)!=null)?values.reduce((a,b)=>a+b,0)/n:null;
};
const rawDay=at=>Number.isSafeInteger(at)&&at>0&&at<8e15?aShareCalendarDate(at):null;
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
function latestQuote(rows,code,now,review){
 let chosen=null,conflict=false,compare=null,pairEvidence=null;
 for(const row of rows||[]){
  if(row?.code!==code||!rawDay(row.quoteAt)||row.quoteAt>now)continue;
  if(!chosen||row.quoteAt>chosen.quoteAt){chosen=row;conflict=false;compare=null;pairEvidence=null;continue;}
  if(row.quoteAt!==chosen.quoteAt)continue;
  compare??=comparisonWitnesses(chosen,now);
  pairEvidence??=compare(row);
  if(contaminated(row,code,now)||contaminated(chosen,code,now)||pairEvidence)conflict=true;
  const volume=!conflict&&pairedVolume(chosen,row);
  if(volume&&volume.left!==volume.right&&chosen.volumeUnit!==row.volumeUnit){
   if(volume.source===row.quoteSource)chosen=row;
  }else if(row.receivedAt>chosen.receivedAt)chosen=row;
 }
 if(review&&chosen&&(conflict||chosen.sourceConflict===true||chosen.quoteSourceConflict===true)){
  review.status='conflict';review.code=code;review.quoteAt=chosen.quoteAt;
  const pair=pairEvidence||(Array.isArray(chosen.quoteConflictEvidence)?chosen.quoteConflictEvidence:rows);
  review.observations=pair.filter(r=>r?.code===code&&r.quoteAt===chosen.quoteAt&&positive(r.price)&&
   rawDay(r.receivedAt)&&r.quoteAt<=r.receivedAt&&r.receivedAt<=now&&typeof r.quoteSource==='string')
   .slice(0,2).map(r=>({...quoteNumbers(r),...providerWitness(r,now),price:r.price,quoteAt:r.quoteAt,receivedAt:r.receivedAt,quoteSource:r.quoteSource,
    priceBasis:typeof r.priceBasis==='string'?r.priceBasis:null,quoteRecordId:quoteRecordId(r)}));
  const [a,b]=review.observations;
  review.conflictFields=a&&b?comparisonFields.filter(k=>a[k]!=null&&b[k]!=null&&a[k]!==b[k]):[];
 }
 if(conflict||!chosen||!retainableQuote(chosen)||contaminated(chosen,code,now)||!positive(chosen.price)||!chosen.quoteSource||
    !rawDay(chosen.receivedAt)||chosen.receivedAt<chosen.quoteAt||chosen.tradeDate!=null&&chosen.tradeDate!==rawDay(chosen.quoteAt)||
    chosen.priceBasis!=null&&chosen.priceBasis!=='unadjusted')return null;
 return chosen;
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
// The analysis price may be the dated bar being analysed. It never acquires
// a tick time, an execution permission, or an intraday measurement by inference.
function analysisBarPrice(code,history,now,session){
 const row=history?.rows?.at(-1);
 const quality=require('./quote-observation-view').klineObservation(history,history?.rows,{now,expectedCode:code,session});
 const usable=quality.securityIdentity==='matched'&&quality.tradeDate&&rawDay(quality.receivedAt)&&rawDay(quality.receivedAt)>=quality.tradeDate&&
  dailyEvidenceAvailable(history,quality.receivedAt)&&dailyEvidenceAvailable(row,quality.receivedAt)&&
  !contaminated(history,code,now)&&!contaminated(row,code,now)&&hasPrices(row)&&
  dailyKlineMetadataValid(history,{expectedBasis:'qfq'});
 // Reuse the chart's previous-session test. A provider's cached percentage
 // alone cannot establish the date or adjustment of its denominator.
 const dated=usable&&quality.dailyFinality!=='non-trading-session';
 const last=dated&&quality.dailyBarFinalityUsable&&typeof session==='function'?
  chartSeries({...history,rows:history.rows.slice(-2)},{code,session,now}).rows.at(-1):null;
 const pct=last?.changeBasis==='qfq-adjacent-session'?last.pct:null;
 return {price:dated?row.close:null,pct,pctBasis:pct==null?null:last.changeBasis,
  adjustedPreviousClose:pct==null?null:last.adjustedPreviousClose,
  priceAsOf:dated?quality.tradeDate:null,priceSource:dated?'daily-bar':null,priceBasis:quality.priceBasis,
  mode:quality.mode,dailyFinality:quality.dailyFinality,quoteAt:null,quoteStatus:'unavailable',
  canNotify:false,canTrade:false,verifiedLive:false,volRatio:null,volumeRatio:null,levels:null,
  missingReason:'缺少同股、同一原始时点的有效行情'};
}
// This diagnostic compares two settled supplier records as of the later
// receipt. Never feed a later adjusted close into the tick or infer a payout.
function closingBasisReview(row,history,now,session){
 const day=rawDay(row?.quoteAt),recordId=quoteRecordId(row);
 if(!recordId||!day||!session?.(day)||row.tradeDate!==day||!retainableQuote(row)||
    contaminated(row,row.code,now)||!dailyEvidenceAvailable(row,now)||row.receivedAt>now||
    row.quoteAt<Date.parse(day+'T15:00:00+08:00')||!positive(row.preClose)||
    row.suspended||row.halt||row.tradable===false||quoteChangePercent(row)===null)return null;
 const src=row.quoteSource==='tencent'?'tx':row.quoteSource==='eastmoney'?'em':null;
 if(!src||history?.src!==src||history.adjust!=='qfq'||history.rows?.length<2||
    dailySecurityIdentity(history,row.code)!=='matched'||!dailyKlineMetadataValid(history,{expectedBasis:'qfq'}))return null;
 const pair=history.rows.slice(-2),[previous,last]=pair;
 if(!previous||last.date!==day||previous.date!==shiftSession(day,-1,session)||
    pair.some(bar=>!hasPrices(bar)||bar.halt||bar.suspended||quantity(bar.volume)===null)||
    !dailyKlineResearchEvidenceValid(history,{rows:pair,observedAt:history.receivedAt,now}))return null;
 const changePct=chartPercent(row.price,row.preClose,row.preClose);
 if(changePct==null)return null;
 const aligned=sameQuotedPrice(row.preClose,previous.close)&&sameQuotedPrice(row.price,last.close)&&
  changePct===row.pct&&!history.dayRowAdjMismatch;
 return {status:aligned?'aligned':'conflict',code:row.code,tradeDate:day,previousDay:previous.date,
  source:row.quoteSource,quoteRecordId:recordId,quoteAt:row.quoteAt,receivedAt:row.receivedAt,
  historyReceivedAt:history.receivedAt,preClose:row.preClose,adjustedPrevious:previous.close,
  price:row.price,adjustedClose:last.close,reportedPct:row.pct,changePct,
  label:/^(XD|XR|DR)/.exec(row.name||'')?.[1]??null,retrospective:true,canTrade:false,canNotify:false,canTrain:false};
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
  const check=require('./quote-observation-view').tencentQuoteCheck(row,now,volRatio);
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

// Aggregate before pagination. A clipped first period or an internal gap is
// not a zero-volume session. Keep incomplete current periods explicitly dated.
function chartSeries(history,{period='day',code,session,now=Date.now(),end=''}={}){
 if(!['day','month','year'].includes(period))throw Error('K线周期无效');
 const today=rawDay(now),bars=[],groups=[],length={day:10,month:7,year:4}[period];
 if(!history?.rows?.length||contaminated(history,code,now)||!dailyKlineMetadataValid(history,{expectedBasis:'qfq'}))
  throw Error('K线身份、日期或复权口径不符');
 const key=date=>date?.slice(0,length);
 let last='';
 for(const row of history.rows){
  if(!isAShareCalendarDate(row.date)||row.date>today||row.date<=last||contaminated(row,code,now))throw Error('日线身份或日期无效');
  if(end&&row.date.replaceAll('-','')>=end)break;
  last=row.date;
  const bar=dailyBar(row,history);
  if(!groups.length||key(last)!==key(groups.at(-1)[0].date))groups.push([]);
  groups.at(-1).push(bar);
 }
 const available=dailySecurityIdentity(history,code)==='matched'&&dailyEvidenceAvailable(history,history.receivedAt);
 const complete=[];
 for(const slice of groups){
  const first=slice[0],final=slice.at(-1),date=final.date;
  const next=shiftSession(date,1,session),prev=shiftSession(first.date,-1,session);
  const gap=period!=='day'&&(!prev||key(prev)===key(date)||slice.some((r,i)=>!session(r.date)||
   i>0&&shiftSession(slice[i-1].date,1,session)!==r.date));
  const missingTail=period!=='day'&&(!next||key(next)===key(date)&&next<today);
  const whole=!gap&&!missingTail&&session(date);
  const settled=rawDay(history.receivedAt)&&assessDailyBarFinality(date,{observedAt:history.receivedAt,now:history.receivedAt}).usable;
  const closed=available&&whole&&!!settled&&(period==='day'||key(next)!==key(date))&&
    dailyKlineResearchEvidenceValid(date===history.rows.at(-1).date?history:{},{rows:slice,observedAt:history.receivedAt,now});
  const sum=k=>{
   if(!whole||slice.some(r=>quantity(r[k])==null))return null;
   const value=slice.reduce((s,r)=>s+r[k],0);
   return finite(value)&&(k!=='volumeShares'||Number.isSafeInteger(value))?value:null;
  };
  const volumeShares=sum('volumeShares'),amountYuan=sum('amountYuan');
  const validPrices=slice.every(hasPrices);
  const candle=period==='day'?{...final,volumeShares,amountYuan}:{
   date,from:first.date,open:validPrices?first.open:null,close:validPrices?final.close:null,
   high:validPrices?Math.max(...slice.map(r=>r.high)):null,low:validPrices?Math.min(...slice.map(r=>r.low)):null,
   volume:volumeShares,volumeUnit:'shares',volumeShares,amount:amountYuan,amountYuan,amountUnit:'CNY',
   amountMethod:amountYuan!=null?'reported':null,
   volumeStatus:volumeShares!=null?'reported':slice.some(r=>r.volumeStatus==='conflict')?'conflict':'missing',
   amountStatus:amountYuan!=null?'reported':slice.some(r=>r.amountStatus==='conflict')?'conflict':'missing'
  };
  const previous=bars.at(-1);
  if(previous&&(!prev||key(prev)!==key(previous.date)))complete.length=0;
  // Derive chart measurements from the adjacent settled qfq session.
  // Keep Eastmoney's provider fields alongside the chart's calculation.
  if(period==='day'&&['em','tx','ths'].includes(history.src)){
   const prior=validPrices&&closed&&previous?.periodComplete&&previous.date===prev&&
    hasPrices(previous)?previous.close:null;
   if(history.src==='em'){
    const {chg,pct,amp}=final;
    candle.reportedDailyChange={chg:finite(chg)?chg:null,pct:finite(pct)?pct:null,amp:finite(amp)?amp:null};
   }
   Object.assign(candle,{
    adjustedPreviousClose:prior,changeBasis:'qfq-adjacent-session',
    chg:prior?rounded(candle.close-prior):null,
    pct:prior?chartPercent(candle.close,prior,prior):null,
    amp:prior?chartPercent(candle.high,candle.low,prior):null
   });
  }
  // Live partial bars retain the existing provisional chart. A withdrawn
  // observation or a later revision cannot supply even a provisional mean.
  const line=available&&slice.every(r=>dailyEvidenceAvailable(r,history.receivedAt))?
    [...complete.slice(-19),candle]:[];
  Object.assign(candle,{period,sessionCount:slice.length,periodComplete:closed,
   volumeReason:!whole?'周期截断或交易日有缺口':volumeShares==null?'成交量或单位缺失':null,
   volumeMA5:rounded(mean(line,5,'volumeShares')),volumeMA10:rounded(mean(line,10,'volumeShares')),
   volumeMA20:rounded(mean(line,20,'volumeShares'))});
  bars.push(candle);
  if(closed&&validPrices)complete.push(candle);
  else if(slice!==groups.at(-1))complete.length=0;
 }
 // Reference levels for the latest visible candle never include that candle.
 // A later download can render a retrospective chart but cannot prove that
 // adjusted levels were knowable on the selected historical day.
 const focus=bars.at(-1);
 if(complete.at(-1)===focus)complete.pop();
 const observed=rawDay(history.receivedAt),basis=history.adjust??history.priceBasis??history.adjustment;
 const evidence=available&&focus&&dailyEvidenceAvailable(focus,history.receivedAt)&&observed===focus.date&&basis==='qfq'&&positive(focus.close)?
  levelsAt(complete.slice(-60),focus.close,complete.at(-1)?.close,true):
  {levels:null,levelReason:'没有对应日期可核验的同口径历史价格快照'};
 if(evidence.levels)Object.assign(evidence.levels,{period,priceBasis:basis,referenceDay:complete.at(-1).date});
 return {period,rows:bars,...evidence,volumeMAUnit:'shares',priceBasis:basis??null};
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
module.exports={closingBasisReview,profitEvidence,dailyBar,analysisBarPrice,stockMeasurements,latestQuote,comparableConflict,providerWitness,comparisonWitnesses,quoteNumbers,tradingMinutes,chartSeries};

// Research only. An N-session return needs N+1 closes. The candle under
// review must never help set its own breakout level or its volume baseline.
function closedPosition(history,code,now,session){
 const rows=history?.rows;
 if(!Array.isArray(rows)||!rows.length||typeof session!=='function')return null;
 const q=require('./quote-observation-view').klineObservation(history,rows,{expectedCode:code,now,session});
 if(!q.learningEligible||q.receivedAt>now||q.priceBasis!=='qfq')return null;
 const tail=rows.slice(-121),last=tail.at(-1);
 if(!tail.every(hasPrices))return null;
 let start=tail.length-1;
 while(start>0&&shiftSession(tail[start].date,-1,session)===tail[start-1].date)start--;
 const bars=tail.slice(start);
 const periods=[5,20,60,120].map(n=>{
  const from=bars.at(-n-1);
  if(!from)return {n,changePct:null};
  return {n,from:from.date,base:from.close,changePct:rounded((last.close/from.close-1)*100)};
 });
 const volumes=bars.slice(-6).map(r=>({date:r.date,shares:dailyBar(r,history).volumeShares??null}));
 const prior=bars.slice(-21,-1);
 const upper=prior.length===20?Math.max(...prior.map(r=>r.high)):null;
 const lower=prior.length===20?Math.min(...prior.map(r=>r.low)):null;
 const box=upper===null?null:{upper,lower,from:prior[0].date,to:prior.at(-1).date,
  stage:last.close>upper?'收盘越过前高，承接待确认':last.close<lower?'收盘跌破前低':
   last.high>upper?'盘中越过前高，收盘未站上':last.low<lower?'跌破前低后收回区间':'收盘仍在区间内'};
 return {source:q.source,receivedAt:q.receivedAt,day:last.date,close:last.close,high:last.high,low:last.low,
  consecutive:bars.length,periods,box,volumes};
}
module.exports.closedPosition=closedPosition;

// Read only outputs from the original sealed batch. Do not infer a selection
// from a chart lookup, or compare independently scored rows with raw scores.
function stockResearch(out,history,scan,now,session){
 const {code,closeSnapshotId:snapshotId,historyThrough:day,currentQuote:q}=out;
 const position=closedPosition(history,code,now,session);
 if(!position||position.day!==day)return null;
 const {periods,box,close,volumes}=position;
 const lines=[];
 const add=(kind,text)=>lines.push({kind,text});
 const stamp=t=>new Date(t+28800000).toISOString().slice(0,19).replace('T',' ');
 const paired=!!snapshotId&&scan?.snapshotId===snapshotId&&scan.day===day&&scan.knownAt<=now&&
  q?.code===code&&q.tradeDate===day&&q.price===close&&q.quoteRecordId&&
  quoteRecordId(scan.reportedBars?.get(code)?.quote)===q.quoteRecordId;
 const match=paired&&scan.items.find(x=>x.code===code&&x.quoteRecordId===q.quoteRecordId);
 const candidate=paired&&scan.candidates.find(x=>x.code===code&&x.quoteRecordId===q.quoteRecordId);
 const reasons=paired&&scan.explanations?.get(code);
 const ruleRows=reasons?.code===code&&reasons.quoteRecordId===q.quoteRecordId?reasons.reasons:[];
 add('事实',code+' · '+day+' 前复权收盘 '+close+' 元，'+position.source+' 日线接收于 '+stamp(position.receivedAt)+' 北京时间。仅供回看。');
 if(paired)add('批次',snapshotId+' · '+q.quoteSource+' 报价 '+stamp(q.quoteAt)+'，整批可知 '+stamp(scan.knownAt));
 if(match&&ruleRows.length){
  for(const [state,label] of [['hit','命中'],['miss','未满足'],['unknown','未判定']]){
   const filtered=ruleRows.filter(r=>r.state===state);
   if(filtered.length)add('六条件'+label,filtered.map(r=>'第'+r.id+'条 '+r.reason).join('；'));
  }
 }else add('入选依据',candidate?'进入同批独立评分，未据此认定六条件命中。':'没有可核对的同批入选依据，单独查看不代表推荐。');
 if(candidate&&finite(candidate.score)){
  const basis=JSON.stringify(candidate.basis);
  const peers=scan.candidates.filter(x=>finite(x.score)&&basis&&JSON.stringify(x.basis)===basis);
  const greater=peers.filter(x=>x.score>candidate.score).length,less=peers.filter(x=>x.score<candidate.score).length;
  if(peers.length>1)add('同批比较','独立评分 '+candidate.score+' 分。同口径 '+peers.length+' 只中，'+greater+' 只更高，'+less+' 只更低。分数不代表成功率。');
  else add('同批比较','独立评分 '+candidate.score+' 分。没有证据覆盖相同的其他候选，排名未判定。');
 }
 const f=out.fourteenReview;
 if(f?.status==='available'&&f.code===code&&f.tradeDate===day&&f.historyReceivedAt===position.receivedAt&&
   f.quoteRecordId===q?.quoteRecordId&&f.evaluatedAt<=now){
  add('十四条件复算',stamp(f.evaluatedAt)+' · '+({pass:'通过',fail:'未通过',unknown:'未判定'})[f.verdict]+
   '，命中 '+f.hits+'，门槛 '+f.minHits+'，未判定 '+f.unknown+'。与六条件不重复计票。');
 }
 add('位置计算',periods.map(x=>x.n+'日 '+(x.changePct===null?'未判定':x.changePct.toFixed(2)+'%（起点 '+x.from+' 收 '+x.base+'）')).join(' · ')+
  '。按收盘价相对起点变动计算，连续日线 '+position.consecutive+' 根。');
 if(box){
  add('技术阶段',box.stage+'。此前20个交易日（'+box.from+' 至 '+box.to+'）最低 '+box.lower+'，最高 '+box.upper+' 元。仅作支撑压力参考。');
  add('观察条件','观察后续完整交易日能否站稳 '+box.upper+' 元上方，或回踩守住后再抬升。若收回该位下方，突破假设失效。收盘跌破 '+box.lower+' 元则原区间下沿失守。');
 }else add('技术阶段','连续收盘样本不足，区间、突破与承接未判定。');
 add('成交量',volumes.map(v=>v.date+' '+(v.shares==null?'未判定':v.shares+' 股')).join(' · '));
 if(volumes.length===6&&volumes.every(v=>positive(v.shares))){
  const avg=volumes.slice(0,5).reduce((s,v)=>s+v.shares,0)/5;
  add('量价计算','全日成交量为此前五个完整交易日均量 '+avg+' 股的 '+(volumes.at(-1).shares/avg).toFixed(3)+' 倍。不能据此判断盘中同期放量。');
 }
 const fields=paired?require('./public-stock-financials').financialFeatures(scan.contexts?.get(code)?.financials,{code,asOf:scan.knownAt}):{};
 const financials=[];
 for(const [k,label,unit] of [['revenueGrowthPct','单季营收同比','%'],['earningsGrowthPct','单季归母净利润同比','%'],['debtAssetsPct','资产负债率','%'],['operatingCashPerShare','每股经营现金流','元']]){
  const v=fields[k];
  if(!v||v.publicationDate>day||v.updatedDate>day)continue;
  financials.push(v);
  add('财报',label+' '+Number(v.value.toFixed(3))+unit+' · 报告期 '+v.reportDate+'，披露 '+v.publicationDate+'，东方财富接收 '+stamp(v.availableAt));
 }
 if(!financials.length)add('基本面','未取得同批可追溯财报，盈利与现金流支持度未判定。');
 const trend=periods.filter(v=>v.changePct!==null);
 if(trend.length>1){
  const short=trend[0],long=trend.at(-1);
  const alignment=short.changePct>0&&long.changePct<0?'短期回升，但尚未收复较长周期跌幅':
   short.changePct<0&&long.changePct>0?'短期回落，较长周期仍有涨幅':
   short.changePct>0&&long.changePct>0?'两个观察窗口均上涨':
   short.changePct<0&&long.changePct<0?'两个观察窗口均下跌':'至少一个窗口收平';
  add('走势对照',short.n+'日与'+long.n+'日比较，'+alignment+'。');
 }
 add('判断边界','盘中确认、催化影响和综合风险等级未判定。历史观察不授予交易资格。');
 return {code,day,snapshotId:paired?snapshotId:null,generatedAt:now,position,financials,lines,researchOnly:true,canTrain:false,canTrade:false,canNotify:false};
}
module.exports.stockResearch=stockResearch;
