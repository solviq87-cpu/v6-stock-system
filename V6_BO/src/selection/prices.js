'use strict';
// A read-only projection of the worker's own batch. No historical imports,
// position prices, synthetic clocks or permission changes enter this book.
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {quoteNumbers,contaminated}=require('../core/quote-comparison');
const {chartPercent,createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {baseQuoteEligibility,closePublicationWindow,BASE_QUOTE_MAX_AGE_MS,quoteConstraints,quoteConstraintsBlock}=require('../core/quote-evidence');
const {auctionSourceRows}=require('../core/auction-source-rows');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {security}=require('../server/personal-daily-store');
const {settledSeries}=require('./daily-models');
const valid=n=>Number.isFinite(n)&&n>0;
const clock=t=>Number.isSafeInteger(t)&&t>0;
function lastSession(day){
 const start=Date.parse(day+'T12:00:00+08:00');
 for(let i=1;i<=30;i++){
  const d=aShareCalendarDate(start-i*86400000);
  if(tradeDay(d))return nextDay(d)>=day?d:null;
 }
 return null;
}
function projection(row,state,now){
 const {code,name,quoteAt,receivedAt,tradeDate,priceBasis}=row;
 const day=state.day,close=Date.parse(day+'T15:00:00+08:00');
 if(!/^\d{6}$/.test(code)||!name||name!==((state.dailyRoster??state.roster)?.names?.get(code)??security(code)?.name)||
   !clock(quoteAt)||!clock(receivedAt)||quoteAt>receivedAt||receivedAt>now||
   tradeDate!==day||aShareCalendarDate(quoteAt)!==day||contaminated(row,code,now)||
   priceBasis!=='unadjusted'||!valid(row.price)||row.halt||row.suspended)return null;
 const base={code,name,day,quoteAt};
 const bad=status=>({...base,status});
 const receipt=baseQuoteEligibility(row,now);
 const end=continuousDeadline(quoteAt);
 // The last matched price is fixed for five minutes. Use the same provider
 // gate as the auction producer. Indicative prices do not enter the book.
 const start=close-330*60000;
 const opening=now>=start-300000&&now<start&&clock(state.stocksAt)&&state.stocksAt<=now&&
  auctionSourceRows([row],3,state.stocksAt).length===1&&!quoteConstraintsBlock(quoteConstraints(row),now);
 const closed=quoteAt>=close&&closePublicationWindow(row,state.stocksAt);
 const lunch=now>=close-210*60000&&now<close-120*60000&&quoteAt>=close-210*60000&&
    quoteAt<close-209*60000&&row.closed!==false;
 if(!opening&&!closed&&!lunch&&!receipt.eligible)return bad(now-quoteAt>BASE_QUOTE_MAX_AGE_MS?'expired':'unknown');
 if(lunch&&!require('../core/quote-evidence').retainableQuote(row))return bad('unknown');
 const {price,preClose,pct,change}=quoteNumbers(row);
 const computed=preClose?chartPercent(price,preClose,preClose):null;
 if(computed!=null&&(row.pct!=null&&(pct==null||Math.abs(pct-computed)>.005001)||
   row.change!=null&&(!Number.isFinite(row.change)||Math.abs(row.change-change)>.000001)))return bad('conflict');
 const expiresAt=closed?null:lunch?close-120*60000:opening?Math.min(start,quoteConstraints(row).validUntil??Infinity):
  Math.min(end+1,quoteAt+BASE_QUOTE_MAX_AGE_MS+1,receipt.validUntil??Infinity);
 return {...base,status:closed?'close':lunch?'lunch':'base',price,preClose,
  change:computed==null?null:change,changePct:computed,expiresAt};
}
function priceBook(state,now,marks=[],prior=null){
 const {day}=state,byCode=new Map();
 if(day!==aShareCalendarDate(now))return [];
 const close=Date.parse(day+'T15:00:00+08:00');
 if(!tradeDay(day)||now<close-335*60000){
  if(prior?.day!==lastSession(day))return [];
  return (prior.prices||[]).filter(r=>r.status==='close'&&r.day===prior.day&&r.quoteAt<=now);
 }
 for(const row of state.stocks||[]){
  const projected=projection(row,state,now);
  if(!projected)continue;
  const old=byCode.get(row.code);
  if(old?.quoteAt>row.quoteAt)continue;
  byCode.set(row.code,old?.quoteAt===row.quoteAt&&JSON.stringify(old)!==JSON.stringify(projected)?
   {code:row.code,name:row.name,day,quoteAt:row.quoteAt,status:'conflict'}:projected);
 }
 if(now>=close){
  const settled=createSettledDailyResearchFilter(now);
  for(const [code,k] of state.klines||[]){
   if(!clock(k.sourceAt)||k.sourceAt<close||k.priceBasis!=='unadjusted'||k.code!==code||
     k.name!==((state.dailyRoster??state.roster)?.names?.get(code)??security(code)?.name)||
     !settledSeries(k,code,day,now,settled))continue;
   const row=k.rows.at(-1),price=row.close,old=byCode.get(code);
   if(old?.status==='conflict')continue;
   const base={code,name:k.name,day,quoteAt:k.sourceAt};
   if(old?.status==='close'){
    if(old.price!==price)byCode.set(code,{...base,status:'conflict'});
    continue;
   }
   // Adjacent unadjusted closes need not equal the exchange reference
   // after a corporate action. Only use the vendor's explicit reference.
   const preClose=valid(row.preClose)?row.preClose:null;
   const changePct=preClose?chartPercent(price,preClose,preClose):null;
   if(changePct!=null&&Math.abs(changePct-row.pct)>.005001)byCode.set(code,{...base,status:'conflict'});
   else byCode.set(code,{...base,status:'close',price,preClose,changePct,
    change:preClose?Number((price-preClose).toFixed(6)):null,expiresAt:null});
  }
 }
 for(const [code,mark] of marks){
  const r=byCode.get(code);
  if(r&&mark.quoteAt<r.quoteAt||!mark.conflict&&r&&mark.quoteAt===r.quoteAt)continue;
  const name=(state.dailyRoster??state.roster)?.names?.get(code)??security(code)?.name;
  if(name&&clock(mark.quoteAt)&&mark.quoteAt<=now)byCode.set(code,{code,name,day,quoteAt:mark.quoteAt,status:mark.conflict?'conflict':'expired'});
 }
 return [...byCode.values()];
}
function entryPrice(r,sourceAt,retained){
 if(!valid(r.price)||r.priceBasis!=null&&r.priceBasis!=='unadjusted'||r.priceConflict||
   r.quoteAt!=null&&r.quoteAt!==sourceAt||retained&&!clock(sourceAt))return null;
 const {price,preClose,pct}=quoteNumbers(r);
 const changePct=preClose?chartPercent(price,preClose,preClose):null;
 if(changePct!=null&&r.pct!=null&&(pct==null||Math.abs(changePct-pct)>.005001))return null;
 return {price,changePct};
}
module.exports={priceBook,entryPrice,lastSession};
