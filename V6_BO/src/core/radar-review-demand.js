'use strict';
// Bounded discovery of missing original T+1 bar demand. Reuse the one existing
// scheduler, collector, authorization, source cooldown and research journal.
const {aShareCalendarDate:dayOf,isAShareCalendarDate:dayOK,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const LOOKBACK=10,PAGE=8,SCOPE='original-public-radar-review-demand-v1';
const time=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_MARKET_INSTANT;
const codeOK=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const providerOK=v=>['tencent','eastmoney'].includes(v);
const cutoff=d=>Date.parse(d+'T15:10:00+08:00');
const cursorOK=c=>c&&dayOK(c.day)&&(c.afterCode===''||codeOK(c.afterCode));
const identity=x=>x.provider+'/'+x.symbol;
function dueDays(calendar,now){
 const dates=calendar?.tradeDates;
 if(!time(now)||calendar?.status!=='available'||!Array.isArray(dates)||dates.length>1000||
  !dates.every((d,i)=>dayOK(d)&&(!i||dates[i-1]<d)))return null;
 return dates.filter((d,i)=>i+1<dates.length&&cutoff(dates[i+1])<=now).slice(-LOOKBACK).reverse();
}
function planRadarReviewPage({calendar,now,cursor,listCodes}={}){
 const dates=dueDays(calendar,now);
 if(!dates||typeof listCodes!=='function')return {status:'unavailable',day:null,codes:[],nextCursor:null};
 if(!dates.length)return {status:'available',day:null,codes:[],nextCursor:null};
 const i=cursorOK(cursor)&&dates.includes(cursor.day)?dates.indexOf(cursor.day):0;
 const d=dates[i],after=cursorOK(cursor)&&cursor.day===d?cursor.afterCode:'';
 const nextDay={day:dates[(i+1)%dates.length],afterCode:''};
 let codes;
 try{codes=listCodes(d);}catch{return {status:'partial',day:d,codes:[],nextCursor:nextDay};}
 if(!Array.isArray(codes)||codes.length>6000||codes.some(c=>!codeOK(c))||new Set(codes).size!==codes.length)
  return {status:'partial',day:d,codes:[],nextCursor:nextDay};
 const remaining=[...codes].sort().filter(c=>c>after),page=remaining.slice(0,PAGE);
 return {status:'available',day:d,codes:page,nextCursor:remaining.length>PAGE?{day:d,afterCode:page.at(-1)}:nextDay};
}
function projectRadarReviewDemand({calendar,now,cursor,listCodes,review}={}){
 const page=planRadarReviewPage({calendar,now,cursor,listCodes});
 const output={scope:SCOPE,status:page.status,asOf:time(now)?now:null,day:page.day,nextCursor:page.nextCursor,
  scanned:page.codes.length,unavailable:0,needed:[],lookbackSessions:LOOKBACK,pageLimit:PAGE,canTrade:false,canNotify:false};
 if(typeof review!=='function'){output.status='unavailable';output.nextCursor=null;output.scanned=0;return output;}
 const needed=new Map();
 for(const code of page.codes){
  let r;try{r=review(page.day,code);}catch{r=null;}
  if(r?.scope!=='editor-original-radar-next-session'||r.day!==page.day||r.code!==code||r.asOf!==now||
   !['available','no-public-records'].includes(r.status)||!Array.isArray(r.rows)||r.rows.length!==r.rootCount||
   r.rows.length>2000||r.canTrade!==false){output.unavailable++;continue;}
  for(const x of r.rows){
   const a=x?.anchor;
   if(x?.status!=='missing-bar'||a?.code!==code||a.day!==page.day||a.priceBasis!=='unadjusted'||
    a.rootSignalId!==x.rootSignalId||!providerOK(a.source)||!dayOK(x.targetDay)||x.targetDay<=page.day||
    cutoff(x.targetDay)>now||x.changePct!==null||x.close!==null||x.binding!==null)continue;
   const demand={symbol:code,provider:a.source};
   needed.set(identity(demand),demand);
  }
 }
 output.needed=[...needed.values()];
 if(output.unavailable)output.status='partial';
 return output;
}
// Reject malformed worker receipts before they can enter the original collector.
function validRadarDemand(r,{day,now}={}){
 return r?.scope===SCOPE&&['available','partial'].includes(r.status)&&time(now)&&time(r.asOf)&&r.asOf<=now&&dayOf(r.asOf)===day&&
  r.pageLimit===PAGE&&r.lookbackSessions===LOOKBACK&&Number.isSafeInteger(r.scanned)&&r.scanned>=0&&r.scanned<=PAGE&&
  Number.isSafeInteger(r.unavailable)&&r.unavailable>=0&&r.unavailable<=r.scanned&&
  (r.nextCursor===null||cursorOK(r.nextCursor)&&r.nextCursor.day<=day)&&
  Array.isArray(r.needed)&&r.needed.length<=2*r.scanned&&r.needed.every(x=>codeOK(x?.symbol)&&providerOK(x.provider))&&
  new Set(r.needed.map(identity)).size===r.needed.length&&r.canTrade===false&&r.canNotify===false;
}
function readRadarReviewDemand({root,workspaceRoot,calendarFile,through,now=Date.now(),cursor}={}){
 const {readResearchCalendar,symbolExchange}=require('./research-calendar-source');
 const {privateRoot,readEvents}=require('./research-workspace-store');
 const {readRadarRevisionRecords,projectRadarNextSession}=require('./radar-next-session-review');
 const {reviewOriginalPriceWindow}=require('./daily-pick-review');
 const fs=require('node:fs'),path=require('node:path');
 if(!time(now)||through!==dayOf(now))return projectRadarReviewDemand({now});
 const calendar=readResearchCalendar({asOf:now,calendarFile});
 const rootDir=privateRoot(root),calendars=new Map();
 // Load the verified original analysis archive at most once per page, only
 // when a complete mature original anchor actually needs a price window.
 let attempted=false,events=null;
 function originalEvents(code){
  if(!attempted){attempted=true;events=readEvents(workspaceRoot,{asOf:now});}
  if(!Array.isArray(events))throw Error('original outcome archive unavailable');
  return events.filter(e=>e.kind==='analysis'&&e.data?.symbol===code);
 }
 return projectRadarReviewDemand({calendar,now,cursor,listCodes:d=>{
  const dir=privateRoot(path.join(rootDir,d));if(!fs.existsSync(dir))return [];
  const entries=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>codeOK(e.name));
  if(entries.length>6000||entries.some(e=>!e.isDirectory()||e.isSymbolicLink()))throw Error('original radar directory unavailable');
  return entries.map(e=>e.name);
 },review:(d,code)=>{
  const exchange=symbolExchange(code);if(!exchange)return null;
  if(!calendars.has(exchange))calendars.set(exchange,readResearchCalendar({asOf:now,symbol:code,calendarFile}));
  return projectRadarNextSession(readRadarRevisionRecords(rootDir,d,code),{day:d,code,until:now,calendar:calendars.get(exchange),
   readEvents:()=>originalEvents(code),reviewWindow:reviewOriginalPriceWindow});
 }});
}
module.exports={planRadarReviewPage,projectRadarReviewDemand,validRadarDemand,readRadarReviewDemand};
