'use strict';
// Supplemental Eastmoney pools use the same original day, but their own
// receipt times. No acquisition occurs through the read-only review page.
const fs=require('node:fs'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {readBoundedJson}=require('./bounded-evidence-json');
const {isAShareCalendarDate}=require('./a-share-calendar');
const {nextDay}=require('./learning-outcome-integrity');
const {sealTime}=require('./shortline-structure');
const {invalidPoolEvidence,summarizePromotion}=require('./close-review-evidence');
const {emUrl}=require('../research/shortline-market-backfill');
const {requestResearchBytes}=require('./research-curl-bytes');

const hash=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex');
function key(day,kind){
 if(!isAShareCalendarDate(day)||!['down','yesterday'].includes(kind))throw Error('复盘范围无效');
 return day+'.'+kind+'.json';
}
function validate(packet,day,kind,now){
 key(day,kind);
 const {url,j,knownAt}=packet||{},d=j?.data;
 if(url!==emUrl(day,kind)||!Number.isSafeInteger(knownAt)||knownAt<Date.parse(day+'T15:00:00+08:00')||
    knownAt>now||j?.rc!==0||invalidPoolEvidence(j)||invalidPoolEvidence(d)||String(d?.qdate)!==day.replaceAll('-','')||
    !Array.isArray(d.pool)||d.tc!==d.pool.length||d.tc>1000||new Set(d.pool.map(r=>r?.c)).size!==d.tc||
    d.pool.some(r=>invalidPoolEvidence(r)||typeof r.c!=='string'||!/^\d{6}$/.test(r.c)||!r.n?.trim?.()||
      !Number.isSafeInteger(r.p)||r.p<=0||!Number.isFinite(r.zdp)||
      (kind==='down'?r.zdp>=0||!Number.isSafeInteger(r.days)||r.days<1||!Number.isSafeInteger(r.oc)||r.oc<0||!sealTime(r.lbt):
       !Number.isSafeInteger(r.ylbc)||r.ylbc<1||!Number.isSafeInteger(r.ztp)||r.ztp<r.p)))
   throw Error('专题池的日期、来源、条数或原始字段无效');
 return d;
}
function createClosingPoolArchive(directory,{clock=Date.now,canPersist=()=>false,request=requestResearchBytes}={}){
 const pending=new Map();
 function load(day,kind){
  const file=path.join(directory,key(day,kind));
  if(!fs.existsSync(file))return null;
  const {packet,digest}=readBoundedJson(file,{maxBytes:2*1024*1024});
  if(!packet||digest!==hash(packet))throw Error('专题池档案校验失败');
  validate(packet,day,kind,clock());return packet;
 }
 function store(day,kind,packet){
  validate(packet,day,kind,clock());
  if(!canPersist())return packet;
  const file=path.join(directory,key(day,kind)),tmp=file+'.'+randomUUID()+'.tmp';
  const bytes=JSON.stringify({packet,digest:hash(packet)});
  if(Buffer.byteLength(bytes)>2*1024*1024)throw Error('专题池档案超限');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  try{
   fs.writeFileSync(tmp,bytes,{mode:0o600,flag:'wx'});
   // A completed day is immutable. Preserve the first receipt across processes.
   try{fs.linkSync(tmp,file);}catch(e){if(e.code!=='EEXIST')throw e;}
  }finally{fs.rmSync(tmp,{force:true});}
  return load(day,kind);
 }
 async function collect(day,kind){
  const id=key(day,kind);
  if(pending.has(id))return pending.get(id);
  const cached=load(day,kind);
  if(cached)return cached;
  const job=(async()=>{
   const url=emUrl(day,kind),{raw}=await request(url,{timeoutMs:4500});
   return store(day,kind,{url,knownAt:clock(),j:JSON.parse(raw.toString('utf8'))});
  })();
  pending.set(id,job);
  try{return await job;}finally{pending.delete(id);}
 }
 return {load,store,collect};
}

function closingPoolDetails(archive,report,context,priorDay,paired){
 const day=paired.day,quotes=new Map(Array.from(context.observations(),q=>[q.code,q]));
 const sealed=new Map(paired.items.filter(r=>r.limitUp).map(r=>[r.code,r.limitUpDays]));
 const output={};
 for(const kind of ['down','yesterday']){
  try{
   const packet=archive.load(day,kind);
   if(!packet){output[kind]={status:'missing'};continue;}
   const d=packet.j.data;
   const items=d.pool.map(r=>{
    const q=quotes.get(r.c);
    if(!q||q.name!==r.n||q.price!==r.p/1000||!Number.isFinite(q.pct)||Math.abs(q.pct-r.zdp)>.011||
       q.quoteSource!=='tencent'||q.tradeDate!==day||q.canTrade!==false||q.canNotify!==false||
       !Number.isSafeInteger(q.quoteAt)||!Number.isSafeInteger(q.receivedAt)||q.quoteAt>q.receivedAt||
       q.quoteAt<Date.parse(day+'T15:00:00+08:00')||q.receivedAt>paired.knownAt)
     throw Error('腾讯同日收盘核对不符');
    const row={day,code:r.c,name:r.n,price:q.price,pct:q.pct,reportedPct:r.zdp,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
     industry:typeof r.hybk==='string'?r.hybk.trim()||null:null};
    if(kind==='down'){
     if(sealed.has(r.c))throw Error('涨跌停池冲突');
     return {...row,limitDown:true,days:r.days,opened:r.oc,lastSealTime:sealTime(r.lbt)};
    }
    if((r.p===r.ztp)!==sealed.has(r.c)||sealed.has(r.c)&&sealed.get(r.c)!==r.ylbc+1)
     throw Error('昨日表现池和今日连板档位不一致');
    return {...row,previousLevel:r.ylbc,currentLevel:sealed.get(r.c)??null,limitUpPrice:r.ztp/1000};
   });
   const base={source:'eastmoney',day,status:'matched',complete:true,total:d.tc,count:items.length,items,
    packetHash:hash(packet),receivedAt:packet.knownAt,knownAt:Math.max(packet.knownAt,paired.knownAt),historicalOnly:true,canTrade:false,canNotify:false};
   if(kind==='down'){
    if(report.down!=null&&report.down!==d.tc)throw Error('跌停总数与原报告冲突');
    output.down=base;
   }else{
    const prior=new Set(items.map(r=>r.code));
    if(nextDay(priorDay)!==day||paired.unknownLevel||[...sealed].some(([c,n])=>n>1&&!prior.has(c)))
      throw Error('上一交易日或阶梯覆盖不完整');
    const previous={tradeDate:priorDay,source:'eastmoney',complete:true,totalCount:d.tc,
     records:items.map(r=>({symbol:r.code,name:r.name,consecutiveLimits:r.previousLevel}))};
    const promotion=summarizePromotion(report.sealed,previous);
    if(!promotion)throw Error('晋级口径不一致');
    output.yesterday={...base,promotion};
   }
  }catch(error){output[kind]={status:'unverified',reason:/^(腾讯同日|昨日表现池|涨跌停池|跌停总数|上一交易日|晋级口径|专题池)/.test(error.message)?error.message:'专题池原件暂不可核对'};}
 }
 return output;
}
module.exports={createClosingPoolArchive,closingPoolDetails};
