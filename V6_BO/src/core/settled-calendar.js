'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createTradingCalendar}=require('./trading-calendar');
const {isAShareCalendarDate}=require('./a-share-calendar');
const iso=x=>{
 if(typeof x!=='string'&&!Number.isSafeInteger(x))return '';
 const raw=String(x),s=/^\d{8}$/.test(raw)?raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6):raw;
 return isAShareCalendarDate(s)?s:'';
};
// Only cache a validated version of the operator-selected calendar. A failed
// read, removal or replacement must never keep a previous schedule authoritative.
const MAX_CALENDAR_BYTES=4*1024*1024;
let cachedCalendar=null;
function calendarKey(stat){
 if(!stat.isFile()||stat.size<=0n||stat.size>BigInt(MAX_CALENDAR_BYTES))throw Error('交易日历文件无效');
 return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
}
function getCalendar(year=2026){
 let fd;
 try{
  const file=path.resolve(process.env.V6_TRADING_CALENDAR_FILE||path.join(__dirname,'../../config/research-calendar-'+year+'.json'));
  const key=calendarKey(fs.statSync(file,{bigint:true}));
  if(cachedCalendar?.file===file&&cachedCalendar.key===key)
   return cachedCalendar.firstKnown<=Date.now()?cachedCalendar.calendar:null;
  cachedCalendar=null;
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
  const stat=fs.fstatSync(fd,{bigint:true});
  if(calendarKey(stat)!==key)throw Error('读取期间交易日历发生变化');
  const bytes=Buffer.alloc(Number(stat.size));
  let offset=0;
  while(offset<bytes.length){
   const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);
   if(!n)throw Error('交易日历读取不完整');
   offset+=n;
  }
  let firstKnown=0;
  const data=JSON.parse(bytes.toString('utf8'));
  if(!process.env.V6_TRADING_CALENDAR_FILE&&year===2027){
   if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!=='77ca32214799ea31689ce6fc2e24fadec3176b7f8ac702785ea999f1c425da1b')return null;
   const observed=Date.parse(data.firstObservedAt);
   firstKnown=observed;
   if(!Number.isFinite(observed)||observed>Date.now()||data.from!=='2027-01-01'||data.to!=='2027-12-31'||
      data.exchange!=='SSE'||!data.supportedExchanges?.includes('SZSE'))return null;
  }
  const calendar=createTradingCalendar(data);
  if(calendarKey(fs.fstatSync(fd,{bigint:true}))!==key||calendarKey(fs.statSync(file,{bigint:true}))!==key)
   throw Error('读取期间交易日历发生变化');
  cachedCalendar={file,key,calendar,firstKnown};
  return calendar;
 }catch{cachedCalendar=null;return null;}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
function tradeDay(date){try{const d=iso(date);return !!getCalendar(d.startsWith('2027')?2027:2026)?.isOpen(d);}catch{return false;}}
function nextDay(date){
 try{
  const d=iso(date),c=getCalendar(d.startsWith('2027')?2027:2026);
  if(!c||!c.isOpen(d))return null;
  if(!process.env.V6_TRADING_CALENDAR_FILE&&d==='2026-12-31')return getCalendar(2027)?.next('2027-01-01')??null;
  return c.next(d);
 }catch{return null;}
}
module.exports={iso,tradeDay,nextDay};
