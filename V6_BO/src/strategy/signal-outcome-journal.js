'use strict';
// Immutable, point-in-time signal snapshots and retrospective research outcomes.
// NO auto-weight changes, brokerage orders or live alerts.
const crypto=require('node:crypto');
const {validateHistoricalBars}=require('./feed-quality');
const {assessDailyBarFinality,aShareCalendarDate}=require('../core/a-share-calendar');
const {createTradingCalendar}=require('../core/trading-calendar');
const {readResearchCalendar,symbolExchange}=require('../core/research-calendar-source');
const DATE=/^\d{4}-\d{2}-\d{2}$/;
function dateOk(d){return typeof d==='string'&&DATE.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(Date.parse(d+'T00:00:00Z')).toISOString().slice(0,10)===d;}
const fingerprint=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const horizons=[1,3,5,10];
function freezeSignals({items=[],stocks=[],journal=[],now=Date.now(),strategyVersion='v6-research-only'}={}){
 if(!Array.isArray(items)||items.length>10000||!Array.isArray(stocks)||stocks.length>10000||
  !Array.isArray(journal)||journal.length>300000||!Number.isFinite(now)||now<=0)throw TypeError('研究日志输入无效');
 const today=new Date(now+8*3600000).toISOString().slice(0,10),byCode=new Map();
 for(const s of stocks){const code=String(s?.symbol||s?.code||'');if(/^\d{6}$/.test(code)&&!byCode.has(code))byCode.set(code,s);}
 const known=new Set(journal.map(x=>x.id).filter(x=>typeof x==='string'));
 const added=[];
 for(const item of items){
  const code=String(item?.symbol||''),stock=byCode.get(code),bars=stock?.bars;
  if(!/^\d{6}$/.test(code)||!Array.isArray(bars)||bars.length<2||!item?.patterns?.usable)continue;
  const checked=validateHistoricalBars(bars,{requireDates:true});
  if(!checked.usable)continue;
  const end=bars.at(-1),date=end.date;
  if(!dateOk(date)||date>today||!Number.isFinite(end.close)||end.close<=0||!item.quality?.usable)continue;
  if(!assessDailyBarFinality(date,{observedAt:item.quality.timestamp,now}).usable)continue;
  const names=(item.patterns?.matched||[]).filter(x=>x?.status==='matched'&&x.side==='bullish')
    .map(x=>String(x.id||'')).filter(Boolean).sort();
  if(!names.length)continue;
  const observedAt=item.quality.timestamp;
  if(typeof observedAt!=='number'||!Number.isFinite(observedAt)||observedAt<=0||observedAt>now)continue;
  // Event key is stable across replays. Never include user portfolio or broker details.
  const id=fingerprint({code,date,strategyVersion,names}).slice(0,32);
  if(known.has(id))continue;
  known.add(id);
  added.push({id,schemaVersion:1,code,date,strategyVersion,
   names,signalCount:names.length,price:end.close,
   source:String(item.quality.source||'unknown').slice(0,80),observedAt,frozenAt:now,
   researchOnly:true,blockedBySafety:!!item.blockedBySafety,
   riskCount:item.patterns?.riskCount||0,issuerRiskClues:item.issuerEvidence?.riskClues?.length||0,
   issuerVerified:false,scoreBonus:0});
 }
 return {schemaVersion:1,mode:'research-only',asOf:now,added,journal:[...journal,...added],
  canTrade:false,note:'按信号发生时点冻结，不用未来价格判定是否入池；研究日志不含持仓隐私'};
}
// Evaluation horizons are exchange sessions, never the count of available bars.
function evaluateForwardOutcomes({journal=[],stocks=[],now=Date.now(),maxSignals=100000,calendarByExchange}={}){
 if(!Array.isArray(journal)||journal.length>maxSignals||!Array.isArray(stocks)||stocks.length>20000||!Number.isFinite(now)||now<=0)
  throw TypeError('研究结果输入无效');
 const today=aShareCalendarDate(now),indexed=new Map(),duplicates=new Set(),calendars=new Map();
 const idCounts=new Map();
 for(const e of journal)if(typeof e?.id==='string'&&e.id)idCounts.set(e.id,(idCounts.get(e.id)||0)+1);
 for(const stock of stocks){
  const code=String(stock?.symbol||stock?.code||''),rows=stock?.bars;
  if(!/^\d{6}$/.test(code))continue;
  if(indexed.has(code)||duplicates.has(code)){duplicates.add(code);indexed.delete(code);continue;}
  // Ignore future OHLC values at a past cutoff, but never accept malformed dates.
  if(!Array.isArray(rows)||rows.some(x=>!dateOk(x?.date))){duplicates.add(code);continue;}
  const visible=rows.filter(x=>x.date<=today);
  if(!validateHistoricalBars(visible,{requireDates:true}).usable){duplicates.add(code);continue;}
  indexed.set(code,new Map(visible.map(b=>[b.date,b])));
 }
 function calendarFor(code){
  let exchange;
  try{exchange=symbolExchange(code);}catch{return null;}
  if(!exchange)return null;
  if(!calendars.has(exchange)){
   let entry=null;
   try{
    const explicit=calendarByExchange!==undefined;
    const data=explicit?calendarByExchange?.[exchange]:
     readResearchCalendar({asOf:now,symbol:code,calendarFile:process.env.V6_TRADING_CALENDAR_FILE||undefined}).calendar;
    if(data?.exchange===exchange)entry={calendar:createTradingCalendar(data),basis:explicit?
     'caller-declared-calendar-unverified':'observed-research-calendar-unverified'};
   }catch{}
   calendars.set(exchange,entry);
  }
  return calendars.get(exchange);
 }
 const counts=Object.fromEntries(horizons.map(h=>[h,{total:journal.length,evaluated:0,pending:0,calendarUnknown:0,missingOrSuspended:0,invalid:0,lateObservation:0}]));
 const outcomes=[];
 const usable=b=>!!b&&b.volume>0&&b.suspended!==true&&b.status!=='suspended';
 for(const e of journal){
  const rows=indexed.get(e?.code),base=rows?.get(e?.date);
  if(typeof e?.id!=='string'||idCounts.get(e.id)!==1||!dateOk(e.date)||e.date>today||
     !Number.isFinite(e.price)||e.price<=0||!Number.isFinite(e.observedAt)||e.observedAt<=0||e.observedAt>now||
     (e.frozenAt!==undefined&&(!Number.isFinite(e.frozenAt)||e.frozenAt<e.observedAt||e.frozenAt>now))||
     !assessDailyBarFinality(e.date,{observedAt:e.observedAt,now}).usable){
   for(const h of horizons)counts[h].invalid++;continue;
  }
  const entry=calendarFor(e.code);
  let sessions=[];
  try{
   if(entry?.calendar.isOpen(e.date)){
    let d=e.date;
    for(let i=0;i<horizons.at(-1);i++){d=entry.calendar.next(d);if(!d)break;sessions.push(d);}
   }
  }catch{sessions=[];}
  for(const days of horizons){
   const c=counts[days],target=sessions[days-1];
   if(!target){c.calendarUnknown++;continue;}
   if(target>today||!assessDailyBarFinality(target,{observedAt:now,now}).usable){c.pending++;continue;}
   if(Math.max(e.observedAt,e.frozenAt??e.observedAt)>=Date.parse(target+'T09:30:00+08:00')){c.lateObservation++;continue;}
   if(!usable(base)||base.close!==e.price){c.invalid++;continue;}
   const window=sessions.slice(0,days).map(d=>rows.get(d));
   if(window.some(b=>!usable(b))){c.missingOrSuspended++;continue;}
   const future=window.at(-1),low=Math.min(...window.map(x=>x.low)),high=Math.max(...window.map(x=>x.high));
   c.evaluated++;
   outcomes.push({signalId:e.id,code:e.code,date:e.date,exitDate:target,horizon:days,
    returnPct:+((future.close/e.price-1)*100).toFixed(4),
    maxAdversePct:+((low/e.price-1)*100).toFixed(4),
    maxFavorablePct:+((high/e.price-1)*100).toFixed(4),
    horizonBasis:'exchange-trading-sessions',calendarBasis:entry.basis,prospectiveCertified:false,
    evidence:'historical-close, pre-cost',canTrade:false});
  }
 }
 const metrics={};
 for(const days of horizons){
  const group=outcomes.filter(o=>o.horizon===days);
  metrics[days]={...counts[days],averageReturnPct:group.length?
    +(group.reduce((s,x)=>s+x.returnPct,0)/group.length).toFixed(4):null,
    winRate:group.length?+(100*group.filter(x=>x.returnPct>0).length/group.length).toFixed(2):null,
    meanAdversePct:group.length?+(group.reduce((s,x)=>s+x.maxAdversePct,0)/group.length).toFixed(4):null};
 }
 return {mode:'research-only',asOf:now,outcomes,metrics,horizons,horizonBasis:'exchange-trading-sessions',prospectiveCertified:false,
  calendarEvidence:[...calendars].map(([exchange,e])=>({exchange,basis:e?.basis??'unknown',metadata:e?.calendar.metadata??null})),
  limitations:['未经交易费用、流动性、公司行为和涨跌停可成交性模拟','未通过独立样本外对照，不得据此自动修改正式评分','按明确交易日历计算；缺失、停牌、晚到信号和未覆盖日期不替换、不填零；日历与信号未独立认证']};
}
module.exports={freezeSignals,evaluateForwardOutcomes,horizons};
