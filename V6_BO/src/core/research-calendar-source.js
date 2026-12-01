'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {createTradingCalendar}=require('./trading-calendar');
const {aShareCalendarDate}=require('./a-share-calendar');
const BUNDLED_CALENDAR=path.resolve(__dirname,'../../config/research-calendar-2026.json');
const MAX_BYTES=1024*1024;
const FLAGS={sourceAuthenticated:false,verifiedExternal:false,tradeEligible:false,runtimeEligible:false,realTime:false};
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function observedTime(x){
 if(typeof x==='number')return Number.isSafeInteger(x)&&x>0&&Number.isFinite(new Date(x+28800000).getTime())?x:NaN;
 if(typeof x!=='string')return NaN;
 const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(x);
 if(!m||!validDate(m[1])||Number(m[2])>23||Number(m[3])>59||Number(m[4])>59||
    m[5]&&(Number(m[6])>23||Number(m[7])>59))return NaN;
 return observedTime(Date.parse(x));
}
function symbolExchange(symbol){
 if(symbol===undefined||symbol===null||symbol==='')return null;
 if(typeof symbol!=='string')throw Error('股票代码无效');
 const s=symbol.trim().toUpperCase();
 const infer=code=>/^(4|8|92)/.test(code)?'BSE':/^[569]/.test(code)?'SSE':/^[023]/.test(code)?'SZSE':null;
 const aliases={BJ:'BSE',BSE:'BSE',SH:'SSE',SSE:'SSE',SZ:'SZSE',SZSE:'SZSE'};
 const prefix=/^(BJ|BSE|SH|SSE|SZ|SZSE)[.:-]?(\d{6})$/.exec(s),
  suffix=/^(\d{6})[.:-](BJ|BSE|SH|SSE|SZ|SZSE)$/.exec(s);
 if(prefix||suffix){
  const code=prefix?prefix[2]:suffix[1],declared=aliases[prefix?prefix[1]:suffix[2]],actual=infer(code);
  if(actual&&actual!==declared)throw Error('股票代码与声明交易所冲突');
  return declared;
 }
 if(/^\d{6}$/.test(s)&&infer(s))return infer(s);
 throw Error('股票所属交易所未知');
}
// This is an operator-only file option. HTTP callers must never forward a client
// path here. No URL fetching, source discovery, or bar-derived calendar fallback.
function readFile(file,isPrivate){
 if(typeof file!=='string'||!file.trim()||/^[a-z][a-z0-9+.-]*:/i.test(file))throw Error('日历必须是本地文件');
 const absolute=path.resolve(file);
 if(isPrivate&&absolute.split(path.sep).some(part=>part.toLowerCase()==='public'))throw Error('日历文件不能位于public目录');
 let current=path.parse(absolute).root;
 for(const part of absolute.slice(current.length).split(path.sep)){
  current=path.join(current,part);
  const stat=fs.lstatSync(current);
  if(stat.isSymbolicLink())throw Error('日历文件不允许符号链接');
  if(current===absolute&&(!stat.isFile()||stat.size>MAX_BYTES))throw Error('日历必须是1MiB以内的普通文件');
 }
 const fd=fs.openSync(absolute,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{
  const stat=fs.fstatSync(fd);
  if(!stat.isFile()||stat.size>MAX_BYTES)throw Error('日历必须是1MiB以内的普通文件');
  const raw=fs.readFileSync(fd);
  if(raw.length>MAX_BYTES)throw Error('日历文件超过1MiB');
  return {raw,data:JSON.parse(raw.toString('utf8')),mtime:stat.mtime.toISOString()};
 }finally{fs.closeSync(fd);}
}
function readResearchCalendar({asOf=Date.now(),symbol,calendarFile}={}){
 let metadata={...FLAGS};
 const unavailable=reason=>({status:'unavailable',tradeDates:[],calendar:null,metadata,nextTradeDate:null,reason});
 try{
  const now=observedTime(asOf instanceof Date?asOf.getTime():asOf);
  if(!Number.isFinite(now))throw Error('日历查询时间无效');
  const today=aShareCalendarDate(now);
  const privateFile=calendarFile!==undefined;
  const {raw,data,mtime}=readFile(privateFile?calendarFile:BUNDLED_CALENDAR,privateFile);
  const requested=symbolExchange(symbol);
  // A custom operator calendar establishes coverage only for its own exchange.
  const supported=privateFile?[data.exchange]:data.supportedExchanges;
  if(!Array.isArray(supported)||!supported.length||supported.some(e=>!['SSE','SZSE','BSE'].includes(e)))throw Error('日历交易所列表无效');
  const exchange=requested||data.exchange;
  if(!supported.includes(exchange))throw Error(exchange==='BSE'?'BSE日历未取得完整原站证据，交易所不受支持':'股票交易所不受此日历支持');
  const calendar={schemaVersion:data.schemaVersion,exchange,source:data.source,from:data.from,to:data.to,sessions:data.sessions};
  const checked=createTradingCalendar(calendar);
  if((Date.parse(data.to)-Date.parse(data.from))/86400000+1>1000)throw Error('研究日历覆盖不能超过1000天');
  const observed=data.firstObservedAt??data.observedAt??data.metadata?.observedAt;
  const observedMs=observedTime(observed);
  if(!Number.isFinite(observedMs))throw Error('日历缺少有效观察时间');
  if(data.sourceEvidence!==undefined&&(!Array.isArray(data.sourceEvidence)||data.sourceEvidence.some(e=>!e||typeof e!=='object'||Array.isArray(e))))throw Error('日历来源证据结构无效');
 const evidence=data.sourceEvidence||[],keys=new Set();
 for(const item of evidence)if(item.key!==undefined){if(typeof item.key!=='string'||!item.key||keys.has(item.key))throw Error('日历来源证据身份重复或无效');keys.add(item.key);}
 if(data.metadata?.observedAt!==undefined){const t=observedTime(data.metadata.observedAt);if(!Number.isFinite(t)||t>now||t<observedMs)throw Error('日历元数据观察时间矛盾');}
  metadata={...FLAGS,source:data.source,from:data.from,to:data.to,observedAt:new Date(observedMs).toISOString(),
   sha256:crypto.createHash('sha256').update(raw).digest('hex'),supportedExchanges:[...supported],exchange,
   sourceEvidence:evidence,ruleBasis:data.ruleBasis||[],holidayRanges:data.holidayRanges||[],
   observationBasis:data.firstObservedAt!==undefined?'recorded-first-observation':'operator-declared-observation',
   calendarKind:'explicit-research-sessions',knowledgeAvailableAt:new Date(observedMs).toISOString()};
  if(observedMs>now)throw Error('查询时尚未观察到此日历，不能倒填历史知识');
  let latestEvidenceObserved=0;
  for(const item of [data,...evidence]){
   const times=[];
   for(const k of ['firstObservedAt','observedAt']){
    if(item[k]===undefined)continue;
    const t=observedTime(item[k]);
    if(!Number.isFinite(t)||t>now)throw Error('日历证据观察时间位于未来或无效');
    times.push(t);
   }
   if(times.length===2&&times[0]>times[1])
    throw Error('日历首次观察时间不能晚于后续观察时间');
   const firstKnown=times.length?Math.min(...times):observedMs;
   if(item!==data&&times.length)latestEvidenceObserved=Math.max(latestEvidenceObserved,...times);
   for(const field of ['sourcePublicationDate','originalPublishedDate']){
    if(item[field]===undefined||item[field]===null)continue;
    if(!validDate(item[field])||item[field]>today)
     throw Error('日历来源发表日期位于未来或无效');
    // Date-only CN exchange publication precision: cannot have observed
    // the document a China-market calendar day BEFORE its publication.
    if(item[field]>aShareCalendarDate(firstKnown))
     throw Error('日历来源发表日期晚于首次观察，禁止回填历史知识');
   }
   for(const field of ['sourcePublishedAt','publishedAt','originalPublishedAt']){
    if(item[field]===undefined)continue;
    const published=typeof item[field]==='string'?observedTime(item[field]):NaN;
    if(!Number.isFinite(published)||published>now)
     throw Error('日历来源发表时间位于未来或无效');
    if(published>firstKnown)
     throw Error('日历来源发表时间晚于首次观察，禁止提前使用');
   }
  }
  if(latestEvidenceObserved>observedMs)
   throw Error('研究日历首次观察早于所引用来源证据的首次观察，禁止倒填');
  if(today<data.from||today>data.to)throw Error('日期不在交易日历覆盖范围，交易日未知');
  const tradeDates=data.sessions.filter(row=>row.open).map(row=>row.date).sort();
  return {status:'available',tradeDates,calendar,metadata,nextTradeDate:checked.next(today)};
 }catch(error){return unavailable(error.code||error instanceof SyntaxError?'日历文件不可用或格式无效':error.message);}
}
module.exports={readResearchCalendar,symbolExchange};
