'use strict';
const path=require('node:path'),fs=require('node:fs');
const {readBoundedJson}=require('./bounded-evidence-json');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {normalizeSseMarginSummary}=require('../../external_data');
const {requestResearchBytes}=require('./research-curl-bytes');
const url='https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_WEB_RZRQ_LSSH&columns=ALL&pageSize=10&sortColumns=DIM_DATE&sortTypes=-1&filter=%28SCDM%3D001%29&source=WEB&client=WEB';
const clean=row=>row&&!marketEvidenceAdverse(row)&&!row.error&&!row.stale;
const dayOK=(day,cutoff)=>isAShareCalendarDate(day)&&day<=cutoff&&Date.parse(cutoff)-Date.parse(day)<=7*86400000;
function shenzhenRows(raw,cutoff){
 if(!clean(raw)||raw.success!==true||raw.code!==0||!clean(raw.result)||!Array.isArray(raw.result.data)||
    !raw.result.data.length||raw.result.data.length>10)return [];
 const seen=new Set(),rows=[];
 for(const row of raw.result.data){
  const date=row?.DIM_DATE?.slice?.(0,10);
  if(!clean(row)||row.SCDM!=='001'||row.XOB_MARKET_0001!=='融资融券_深证'||!isAShareCalendarDate(date)||
     row.DIM_DATE!==date+' 00:00:00'||seen.has(date))return [];
  seen.add(date);
  if(!dayOK(date,cutoff))continue;
  if(![row.RZYE,row.RQYE,row.RZRQYE].every(v=>Number.isSafeInteger(v)&&v>=0)||
     row.RZYE<1e11||row.RZYE>1e14||row.RZYE+row.RQYE!==row.RZRQYE)continue;
  rows.push({date,exchange:'szse',source:'eastmoney',report:'RPTA_WEB_RZRQ_LSSH',unit:'CNY',
    rzBalance:row.RZYE,rqBalance:row.RQYE,totalBalance:row.RZRQYE});
 }
 return rows.sort((a,b)=>b.date.localeCompare(a.date));
}
function projectPair(record,day,now=Date.now()){
 if(!clean(record)||record.day!==day||!isAShareCalendarDate(day)||day>aShareCalendarDate(now)||
    ![record.sseAt,record.szAt].every(t=>Number.isSafeInteger(t)&&t<=now&&t>=Date.parse(day+'T15:00:00+08:00'))||
    !clean(record.sse)||record.sse.pageHelp?.data?.length!==1||!clean(record.sse.pageHelp.data[0]))return null;
 const sh=normalizeSseMarginSummary(record.sse,record.sseAt)[0];
 const sz=shenzhenRows(record.sz,day)[0];
 if(!sh||!sz||sz.date!==sh.date||sh.date!==record.date||
    ![sh.rzBalance,sh.rqBalance,sh.totalBalance].every(Number.isSafeInteger)||sh.rzBalance+sh.rqBalance!==sh.totalBalance)return null;
 const rzBalance=sh.rzBalance+sz.rzBalance,rqBalance=sh.rqBalance+sz.rqBalance;
 const fmt=v=>(v/1e8).toFixed(2);
 return {date:sh.date,unit:'CNY',source:'sse+eastmoney-szse',scope:'sse+szse-summary-ex-bse',
  receivedAt:Math.max(record.szAt,record.sseAt),sourceQuoteAt:null,partial:false,
  rzBalance,rqBalance,totalBalance:rzBalance+rqBalance,
  exchanges:{sse:{...sh,source:'sse',receivedAt:record.sseAt},szse:{...sz,receivedAt:record.szAt}},
  canTrade:false,canNotify:false,canTrain:false,verifiedLive:false,decisionEligible:false,
  note:sh.date+' · '+(day===sh.date?'':'滞后披露 · ')+'沪深两融余额 '+fmt(rzBalance+rqBalance)+' 亿元（不含北交所） · 沪市 '+fmt(sh.totalBalance)+' 亿元（上交所） · 深市 '+fmt(sz.totalBalance)+' 亿元（东财转报）'};
}
async function read(url){
 const response=await requestResearchBytes(url,{maxBytes:512*1024,timeoutMs:12000,processTimeoutMs:13000,compressed:true});
 if(response.status!==200)throw Error('两融数据源 HTTP '+response.status);
 return JSON.parse(response.raw.toString('utf8'));
}
async function collectPair(day,fetchJson=read,{exact=false}={}){
 if(!dayOK(day,aShareCalendarDate(Date.now())))throw Error('查询日期不在近七日内');
 const sz=await fetchJson(url),szAt=Date.now(),date=shenzhenRows(sz,day)[0]?.date;
 if(!date||exact&&date!==day)throw Error('没有同口径深市披露');
 const d=date.replaceAll('-','');
 const sse=await fetchJson('https://query.sse.com.cn/marketdata/tradedata/queryMargin.do?isPagination=true&pageHelp.pageSize=10&pageHelp.pageNo=1&pageHelp.beginPage=1&pageHelp.cacheSize=1&pageHelp.endPage=5&stockCode=&beginDate='+d+'&endDate='+d+'&tabType=');
 const record={day,date,sz,szAt,sse,sseAt:Date.now()};
 if(!projectPair(record,day))throw Error('两融跨所日期或分项不一致');
 return record;
}
// An earlier pair is immutable. A later exact-day disclosure can complete
// that archive once, but must never conceal a damaged or conflicting record.
function pairTarget(directory,day){
 if(!isAShareCalendarDate(day))throw Error('两融归档日期无效');
 const base=path.join(directory,'pair-'+day+'.json'),exact=path.join(directory,'pair-'+day+'.exact.json');
 const load=file=>projectPair(readBoundedJson(file,
    {maxBytes:1024*1024,localOnly:true,rejectPublic:true,requireMode600:true}),day);
 const previous=fs.lstatSync(base,{throwIfNoEntry:false})?load(base):undefined;
 if(previous===null)throw Error('两融原始档案无效');
 if(!fs.lstatSync(exact,{throwIfNoEntry:false}))return {pair:previous,target:previous?exact:base};
 const pair=load(exact);
 if(!previous||previous.date>=day||pair?.date!==day||pair.receivedAt<previous.receivedAt)
   throw Error('两融补录与原档不一致');
 return {pair,target:null};
}
function readPair(directory,day){
 if(!directory||!isAShareCalendarDate(day))return null;
 try{return pairTarget(directory,day).pair??null;}catch{return null;}
}
module.exports={shenzhenRows,projectPair,collectPair,readPair,pairTarget};

// A later one-exchange receipt belongs beside the last matched pair.
// Never use that receipt to refresh the pair's amount or publication date.
function withMatchedMargin(state,directory,external){
 const day=state.closeSession?.day,base=external||state.external;
 if(!directory||state.closeSession?.archiveOnlyRead!==true||state.marketClock?.trading!==false)return external;
 const current=base?.items?.margin;
 const unavailable=current?.error==='两融余额或原披露日期待核'&&current.canTrade===false&&
   current.canNotify===false&&current.verifiedLive===false&&current.quoteAt===null&&current.sourceQuoteAt===null&&
   !['date','exchanges','rzBalance','rqBalance','totalBalance','source','partial'].some(k=>Object.hasOwn(current,k));
 if(current&&current.partial!==true&&!unavailable)return external;
 const margin=readPair(directory,day);
 if(!margin)return external;
 if(current?.date===margin.date){
  for(const key of ['sse','szse']){
   const quote=current.exchanges?.[key];
   if(quote&&['rzBalance','rqBalance','totalBalance'].some(k=>quote[k]!=null&&quote[k]!==margin.exchanges[key][k]))return external;
  }
 }
 return {...base,items:{...base?.items,margin},...(current?{separateMargin:current}:{})};
}
module.exports.withMatchedMargin=withMatchedMargin;
