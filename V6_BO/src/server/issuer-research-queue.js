'use strict';

const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {classifyTitle}=require('../strategy/issuer-event-linkage');
const {validIssuerUrl}=require('../research/issuer-public-facts');

const MAX_ACTIVE=2, MAX_OUTSTANDING=16, MAX_CACHE=128;
const EMPTY=Object.freeze([]);
const timestamp=t=>Number.isSafeInteger(t)&&t>0&&t<=MAX_MARKET_INSTANT;
const supported=code=>typeof code==='string'&&/^(?:60|68|00|30)\d{4}$/.test(code);
function view(code,status,fields={}){
 return Object.freeze({code,status,items:EMPTY,...fields,researchOnly:true,canTrade:false,canNotify:false,canTrain:false,completeSourceCoverage:false});
}

// Publish an allowlist projection, never the adapter payload, provider errors or raw HTML.
// A date-only announcement cannot establish availability at a particular intraday instant.
function project(code,result,start,end){
 if(result?.code!==code||!timestamp(result.queriedAt)||result.queriedAt<start||result.queriedAt>end||
    !Array.isArray(result.items)||result.items.length>15||marketEvidenceAdverse(result)||
    result.status!==(result.items.length?'available':'empty'))return null;
 if(!['上海证券交易所','新浪财经公告目录'].includes(result.source)||
    result.source==='上海证券交易所'&&!code.startsWith('6'))return null;
 const seen=new Set(),items=[];
 for(const item of result.items){
  if(item?.code!==code||!timestamp(item.queriedAt)||item.queriedAt!==result.queriedAt||marketEvidenceAdverse(item)||
     !isAShareCalendarDate(item.publicationDate)||item.publicationDate>aShareCalendarDate(item.queriedAt)||
     item.publishedAt!==null||item.publicationPrecision!=='date-only'||
     typeof item.title!=='string'||!item.title.trim()||item.title.length>360||/[<>\u202a-\u202e\u2066-\u2069\u0000-\u001f\u007f]/.test(item.title)||
     item.bodyVerified!==false||item.classification!==classifyTitle(item.title)||
     typeof item.rawHash!=='string'||!/^[a-f0-9]{64}$/.test(item.rawHash)||
     item.source!==result.source||item.rawHash!==result.items[0].rawHash||
     !validIssuerUrl(item.url,code,item.source)||
     item.source==='上海证券交易所'&&!item.url.includes('/'+item.publicationDate+'/'))return null;
  if(seen.has(item.url))return null;
  seen.add(item.url);
  const {title,url,source,publicationDate,publicationPrecision,publishedAt,queriedAt,rawHash,classification}=item;
  items.push(Object.freeze({code,title,url,source,publicationDate,publicationPrecision,publishedAt,queriedAt,rawHash,classification,bodyVerified:false}));
 }
 return view(code,'ready',{items:Object.freeze(items),source:result.source,queriedAt:result.queriedAt,
  expiresAt:result.queriedAt+(items.length?600000:120000)});
}

// The public research transport already governs per-provider rate and network timeout.
// This queue bounds interest *before* starting any I/O and never runs a market scan.
function createIssuerResearchQueue({fetchIssuerFacts,clock=Date.now}={}){
 if(typeof fetchIssuerFacts!=='function'||typeof clock!=='function')throw TypeError('个股公开资料适配器无效');
 const jobs=new Map(),cache=new Map();
 function readClock(){
  try{return clock();}catch{return null;}
 }
 let closed=false,active=0,scheduled=false;
 function schedule(){
  if(closed||scheduled||active>=MAX_ACTIVE||active>=jobs.size)return;
  scheduled=true;
  setImmediate(()=>{
   scheduled=false;
   for(const job of jobs.values()){
    if(active>=MAX_ACTIVE)break;
    if(!job.controller)run(job);
   }
  });
 }
 async function run(job){
  const {code,revision,generation}=job,controller=new AbortController();
  job.controller=controller;
  active++;
  const timer=setTimeout(()=>controller.abort(),30000);
  timer.unref();
  try{
   const start=readClock();
   let receipt=null,reason='公开资料读取失败',resumeAt=0;
   if(timestamp(start)&&start>=job.enqueuedAt){
    try{
     const data=await fetchIssuerFacts(code,{now:clock,signal:controller.signal});
     if(!controller.signal.aborted){
      receipt=project(code,data,start,clock());
      if(data?.status==='unavailable'&&Array.isArray(data.attempts)){
       for(const attempt of data.attempts.slice(0,2))if(timestamp(attempt?.resumeAt))resumeAt=Math.max(resumeAt,attempt.resumeAt);
       if(resumeAt>start)reason='资料来源限流，等待恢复';
      }else if(!receipt)reason='公告身份、来源或时间无法核验';
     }
    }catch{/* Never return transport errors containing headers or query strings. */}
   }
   if(closed||generation!==job.generation)return;
   const end=readClock();
   if(!timestamp(end)||!timestamp(start)||end<start||(receipt&&end<receipt.queriedAt))return;
   if(controller.signal.aborted)reason='公开资料查询超时';
   const failures=receipt?0:Math.min(5,job.failures+1);
   const result=receipt||view(code,'unavailable',{reason,retryAt:Math.max(resumeAt,end+Math.min(300000,30000*2**(failures-1)))});
   cache.set(code,{revision,end,failures,result,resumeAt});
   if(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value);
  }finally{
   clearTimeout(timer);
   active--;
   // A new issuer event supersedes an in-flight result. Coalesce all intermediate
   // revisions into a single subsequent fetch, never two concurrent reads per code.
   if(job.generation===generation)jobs.delete(code);
   else job.controller=null;
   schedule();
  }
 }
 function lookup(code,{revision=''}={},enqueue=false){
  if(!supported(code))return view(null,'unavailable',{reason:'暂不支持该证券代码'});
  if(closed)return view(code,'unavailable',{reason:'公开资料队列已停止'});
  const at=readClock();
  if(!timestamp(at)||!(typeof revision==='string'&&revision.length<=256||Number.isSafeInteger(revision)&&revision>=0))
   return view(code,'unavailable',{reason:'研究时点或事件版本无效'});
  const hit=cache.get(code);
  // Changing local event identity invalidates facts, not a provider cooldown.
  if(hit&&at<hit.resumeAt)return hit.result;
  if(hit&&hit.revision===revision){
   if(at<hit.end)return view(code,'unavailable',{reason:'研究时钟倒退'});
   if(at<(hit.result.expiresAt??hit.result.retryAt))return hit.result;
  }
  const job=jobs.get(code);
  if(job){
   if(job.revision!==revision){
    if(!enqueue)return view(code,'idle');
    job.generation++;
    job.revision=revision;
    job.enqueuedAt=at;
    job.failures=0;
   }
   return view(code,job.controller?'running':'queued');
  }
  if(!enqueue)return view(code,'idle');
  if(hit&&hit.revision!==revision)cache.delete(code);
  if(jobs.size>=MAX_OUTSTANDING)return view(code,'busy',{reason:'公开资料队列已满'});
  cache.delete(code);
  jobs.set(code,{code,revision,generation:0,enqueuedAt:at,failures:hit?.revision===revision?hit.failures:0});
  schedule();
  return view(code,'queued');
 }
 function close(){
  closed=true;
  for(const job of jobs.values())job.controller?.abort();
  jobs.clear();cache.clear();
 }
 return Object.freeze({request:(code,options)=>lookup(code,options,true),read:(code,options)=>lookup(code,options),close});
}
module.exports={createIssuerResearchQueue};
