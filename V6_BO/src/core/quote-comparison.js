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
module.exports={finite,positive,quantity,rounded,rawDay,
 comparisonWitnesses,contaminated,pairedVolume,quoteNumbers,providerWitness,comparisonFields,hasPrices,comparableConflict};
