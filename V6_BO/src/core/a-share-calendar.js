'use strict';
/**
 * A-share daily bars and snapshots are labelled by the China-market calendar day,
 * not by the server's UTC day or the machine's local timezone. China has used
 * UTC+08:00 without daylight saving for the modern market period.
 *
 * This only converts calendar dates. It DOES NOT certify exchange open days,
 * session completion, feed freshness or the validity of same-day OHLC values.
 */
const CHINA_OFFSET_MS=8*60*60*1000;
const MAX_MARKET_INSTANT=Date.parse('9999-12-31T15:59:59.999Z');
// Replays revisit the same bar labels across symbols and scenarios. Only
// cache validated ten-character strings, never session state or permission.
const validLabels=new Set();
function isAShareCalendarDate(value){
 if(validLabels.has(value))return true;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const t=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==value)return false;
 if(validLabels.size>=1024)validLabels.clear();
 validLabels.add(value);
 return true;
}
// Quote publications normally share one Shanghai calendar day. Cache only its
// immutable label, never an observation, session classification or permission.
let cachedDayNumber=null,cachedDayLabel=null;
function aShareCalendarDate(instant=Date.now()){
 if(Number.isSafeInteger(instant)&&instant>0&&instant<=MAX_MARKET_INSTANT){
  const dayNumber=Math.floor((instant+CHINA_OFFSET_MS)/86400000);
  if(dayNumber!==cachedDayNumber){
   cachedDayLabel=new Date(instant+CHINA_OFFSET_MS).toISOString().slice(0,10);
   cachedDayNumber=dayNumber;
  }
  return cachedDayLabel;
 }
 // A missing or boolean value is not an instant. Keep explicit numbers,
 // Date objects and existing string inputs, but reject impossible date labels.
 if((typeof instant!=='number'&&typeof instant!=='string'&&!(instant instanceof Date))||
    (typeof instant==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(instant)&&!isAShareCalendarDate(instant)))
  throw RangeError('A股市场时间无效');
 const time=new Date(instant).getTime();
 if(!Number.isFinite(time)||!Number.isFinite(time+CHINA_OFFSET_MS))throw RangeError('A股市场时间无效');
 const shifted=new Date(time+CHINA_OFFSET_MS);
 if(!Number.isFinite(shifted.getTime()))throw RangeError('A股市场时间超出有效范围');
 if(shifted.getUTCFullYear()<0||shifted.getUTCFullYear()>9999)throw RangeError('A股市场时间超出有效日期范围');
 return shifted.toISOString().slice(0,10);
}
// A calculation timestamp may be ignored for repeat publications only if
// it was already known and belongs to the publication's Shanghai date.
function knownOnMarketDay(instant,day,asOf){
 return Number.isSafeInteger(instant)&&instant>0&&instant<=MAX_MARKET_INSTANT&&
  Number.isSafeInteger(asOf)&&instant<=asOf&&isAShareCalendarDate(day)&&aShareCalendarDate(instant)===day;
}
/** Calendar age is a day count in Asia/Shanghai, not a difference of
 * UTC timestamps. At 00:00 China time the UTC clock still shows yesterday. */
function aShareCalendarAgeDays(barDate,now=Date.now()){
 const today=aShareCalendarDate(now);
 if(!isAShareCalendarDate(barDate))
  throw RangeError('K线日历日期无效');
 return (Date.parse(today+'T00:00:00Z')-Date.parse(barDate+'T00:00:00Z'))/86400000;
}
/**
 * A same-day daily K-line has not necessarily settled merely because it has a
 * valid date. Only admit it for daily-bar research if it was observed after
 * 15:10 China time, ten minutes after the regular A-share cash-market close.
 * This is an observation-time safety gate, NOT an exchange trading calendar,
 * finality confirmation or guarantee that an upstream provider is complete.
 * Historical days do not need a contemporary 15:10 observation.
 */
const SAME_DAY_DAILY_BAR_CUTOFF_MINUTES = 15*60 + 10;
function assessDailyBarFinality(barDate,{observedAt,now=Date.now()}={}){
 if(typeof now!=='number'||!Number.isFinite(now)||!Number.isFinite(new Date(now).getTime()))
  return {usable:false,status:'invalid-clock',reason:'市场当前时间无效',providerConfirmed:false};
 // Fail closed on invalid calendar labels. JavaScript comparisons with null,
 // undefined or malformed dates otherwise fall through to the 'prior day' path.
 if(!isAShareCalendarDate(barDate))
  return {usable:false,status:'invalid-date',reason:'K线日历日期无效',providerConfirmed:false};
 let today;
 try{today=aShareCalendarDate(now);}catch{return {usable:false,status:'invalid-clock',reason:'市场当前时间无效',providerConfirmed:false};}
 if(barDate>today)return {usable:false,status:'future-date',reason:'K线日期位于未来',providerConfirmed:false};
 if(barDate<today&&observedAt==null)return {usable:true,status:'prior-market-date',reason:null,providerConfirmed:false};
 if(typeof observedAt!=='number'||!Number.isFinite(observedAt)||observedAt>new Date(now).getTime()||observedAt<=0)
  return {usable:false,status:'untrusted-observation',reason:'当日K线缺少可信采集时间',providerConfirmed:false};
 let observedDay;
 try{observedDay=aShareCalendarDate(observedAt);}catch{return {usable:false,status:'untrusted-observation',reason:'当日K线缺少可信采集时间',providerConfirmed:false};}
 if(observedDay<barDate)
  return {usable:false,status:'prior-day-observation',reason:'当日K线的缓存采集时间不在对应北京时间日期',providerConfirmed:false};
 if(observedDay>barDate)return {usable:true,status:'prior-market-date',reason:null,providerConfirmed:false};
 const local=new Date(observedAt+CHINA_OFFSET_MS);
 const minute=local.getUTCHours()*60+local.getUTCMinutes();
 if(minute<SAME_DAY_DAILY_BAR_CUTOFF_MINUTES)
  return {usable:false,status:'intraday-unfinished',reason:'当日K线采集于北京时间15:10之前，不能视为已完成日线',providerConfirmed:false};
 return {usable:true,status:barDate<today?'prior-market-date':'after-close-time-gate-not-certified',reason:null,providerConfirmed:false};
}
module.exports={knownOnMarketDay,aShareCalendarDate,aShareCalendarAgeDays,assessDailyBarFinality,SAME_DAY_DAILY_BAR_CUTOFF_MINUTES,isAShareCalendarDate,CHINA_OFFSET_MS,MAX_MARKET_INSTANT};
