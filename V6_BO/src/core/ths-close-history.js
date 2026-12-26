'use strict';
const {sameTencentCloseAmount}=require('./public-market');
// Historical research only. THS supplies both the qfq history and the final
// session totals. The independent close can veto a row, never fill a field.
const {createHash}=require('node:crypto');
const {parseThsRealhead,thsSnapshotThrough}=require('./ths-snapshot-evidence');
const {aShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {readResearchCalendar}=require('./research-calendar-source');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {dailyProviderChanges,dailyKlineResearchEvidenceValid,dailyKlineMetadataValid,
 dailyProviderRowsValid,dailySecurityIdentity}=require('./kline-source-continuity');
const {comparableHistory,matchingVolume}=require('./local-close-review');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const number=v=>typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(+v)?+v:null;
function withThsSessionClose(history,head,quote,day,now=Date.now()){
 const code=quote?.code,at=head?.receivedAt,prior=history?.rows?.at?.(-1);
 if(!prior||!/^\d{6}$/.test(code)||history.src!=='ths'||history.adjust!=='qfq'||history.frequency!=='1d'||
    history.sessionClose||history.amountMethod!=='reported'||history.amountUnit!=='CNY'||
    history.volumeUnit!=='lots'||history.sharesPerLot!==100||history.rows.length<24||history.rows.length>=1000||
    dailySecurityIdentity(history,code)!=='matched'||!dailyKlineMetadataValid(history,{expectedBasis:'qfq'})||
    !dailyProviderRowsValid(history.rows,now)||!dailyKlineResearchEvidenceValid(history,{observedAt:history.receivedAt,now})||
    history.rows.some(b=>b.rebuilt||b.suspended||!(b.amount>0&&Number.isFinite(b.amount))||
      !Number.isSafeInteger(b.reportedVolumeShares)||b.volume<=0||Math.round(b.reportedVolumeShares/100)!==b.volume||
      b.amountMethod!=null&&b.amountMethod!=='reported'||b.amountStatus!=null&&b.amountStatus!=='reported')||
    marketEvidenceAdverse(quote)||marketEvidenceAdverse(head)||quote.amountUnit!=='CNY'||quote.amountMethod!=='reported'||
    quote.quoteSource!=='tencent'||quote.baseAnalysisAllowed!==true||quote.suspended||quote.tradeDate!==day||
    !Number.isFinite(quote.turnover)||quote.turnover<0||quote.amountConflict||quote.amountStatus!=null&&quote.amountStatus!=='reported'||
    ![history.receivedAt,at,quote.receivedAt].every(t=>Number.isSafeInteger(t)&&t<=now&&aShareCalendarDate(t)===day&&
      assessDailyBarFinality(day,{observedAt:t,now}).usable))return null;
 const calendar=readResearchCalendar({asOf:Math.max(history.receivedAt,at,quote.receivedAt),symbol:code});
 if(calendar.status!=='available')return null;
 const offset=calendar.tradeDates.indexOf(day)-history.rows.length;
 if(offset<0||history.rows.some((b,i)=>b.date!==calendar.tradeDates[offset+i]))return null;
 let wire;
 try{
  wire=parseThsRealhead(head.raw,code,at);
  if(!wire)return null;
  const payload=JSON.parse(head.raw.slice(head.raw.indexOf('(')+1,head.raw.lastIndexOf(')')));
  if([payload,wire.items].some(v=>marketEvidenceAdverse(v,{historical:true})||
     v.code!=null&&v.code!==code||v.symbol!=null&&v.symbol!==code))return null;
 }catch{return null;}
 if(wire.providerTradeDate!==day||thsSnapshotThrough(wire)>at||
    !assessDailyBarFinality(day,{observedAt:wire.providerUpdatedAt,now}).usable)return null;
 const x=wire.items;
 if(x[5]!==code||x.stop!==0||x.stockStatus!=='闭市'||x.marketType!==('HS_stock_'+(code.startsWith('6')?'sh':'sz')))return null;
 const [pre,open,high,low,close,shares,amount,pct,turnover]=['6','7','8','9','10','13','19','199112','1968584']
  .map(key=>key==='199112'&&typeof x[key]==='string'&&/^-\d+(?:\.\d+)?$/.test(x[key])?+x[key]:number(x[key]));
 if(!Number.isSafeInteger(shares)||shares<=0||!(amount>0)||amount<low*shares||amount>high*shares||
    ![open,high,low,close,pre].every(v=>v>0)||pre!==prior.close||pre!==quote.preClose||
    open!==quote.open||high!==quote.high||low!==quote.low||close!==quote.price||
    !Number.isFinite(pct)||pct!==quote.pct||turnover==null||turnover>100||Math.round(turnover*100)!==Math.round(quote.turnover*100)||
    !sameTencentCloseAmount(code,quote.amount,amount))return null;
 const tail={date:day,open,high,low,close,reportedVolumeShares:shares,volume:Math.round(shares/100),amount,turnover,
  receivedAt:at,providerUpdatedAt:wire.providerUpdatedAt,providerTimePrecision:wire.providerTimePrecision,
  sourceKind:'ths-realhead-close',amountMethod:'reported'};
 const bar=dailyProviderChanges([prior,tail])[1];
 const result={...history,rows:[...history.rows,bar],receivedAt:Math.max(at,history.receivedAt,quote.receivedAt),
  sessionClose:{kind:bar.sourceKind,historyAt:history.receivedAt,historyHash:hash(history),headHash:hash(head.raw),
   confirmationAt:quote.receivedAt,confirmation:'tencent',providerFinalityCertified:false},
  historicalOnly:true,canTrade:false,canNotify:false};
 if(bar.pct!==pct||!matchingVolume(quote,result,bar)||!comparableHistory(quote,result,day,now,['ths']))return null;
 return result;
}
function resolveCloseInput(file,code,quote,day,now){
 if(file?.kind!=='ths-close-input-v1')return file;
 const k=withThsSessionClose(file.history,file.head,quote,day,now);
 if(!k||file.day!==day||file.code!==code||marketEvidenceAdverse(file))
  throw Error('同花顺盘后原始凭据与收盘批次不符');
 return k;
}
module.exports={withThsSessionClose,resolveCloseInput};
