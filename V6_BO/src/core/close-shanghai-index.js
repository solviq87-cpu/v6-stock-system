'use strict';
// The exchange-qualified Tencent key is essential: sz000001 is an equity.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readBoundedJson}=require('./bounded-evidence-json');
const {isAShareCalendarDate}=require('./a-share-calendar');
const url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000001,day,,,120,qfq';
const digest=raw=>crypto.createHash('sha256').update(raw).digest('hex');
function indexPath(dir,day){
 if(!isAShareCalendarDate(day))throw Error('无效交易日');
 return path.join(dir,'sh000001-'+day+'.json');
}
function parseIndex(receipt,day,now,{withVolume=false}={}){
 if(!isAShareCalendarDate(day)||!Number.isSafeInteger(now)||!Number.isSafeInteger(receipt?.retrievedAt)||
    receipt.retrievedAt>Date.now()||receipt.retrievedAt>now||receipt.retrievedAt<Date.parse(day+'T15:10:00+08:00')||
    receipt.url!==url||typeof receipt.data!=='string'||receipt.data.length>700000||
    Object.keys(receipt).sort().join()!=='data,retrievedAt,sha256,url')throw Error('指数回执来源或时间异常');
 const raw=Buffer.from(receipt.data,'base64');
 if(raw.toString('base64')!==receipt.data||digest(raw)!==receipt.sha256)throw Error('指数原响应摘要不符');
 const json=JSON.parse(raw),p=json.data?.sh000001,q=p?.qt?.sh000001;
 if(json.code!==0||!Array.isArray(p?.day)||p.day.length<61||p.day.length>120||q?.[1]!=='上证指数'||
    q[2]!=='000001'||typeof q[30]!=='string'||!/^\d{8}(1[5-9]|2[0-3])[0-5]\d[0-5]\d$/.test(q[30])||
    q[30].slice(0,8)!==day.replaceAll('-','')||
    Date.parse(day+'T'+q[30].slice(8).match(/../g).join(':')+'+08:00')>receipt.retrievedAt||p.day.at(-1)[0]!==day||
    Number(p.day.at(-1)[2])!==Number(q[3]))throw Error('指数身份或收盘价不一致');
 let prior='';
 const records=p.day.map(row=>{
  if(!Array.isArray(row)||row.length!==6||!isAShareCalendarDate(row[0])||row[0]<=prior||
     !row.slice(1).every(v=>typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(+v)&&+v>0))
    throw Error('指数日线异常');
  const [open,close,high,low]=row.slice(1,5).map(Number);
  if(low>Math.min(open,close)||high<Math.max(open,close))throw Error('指数区间异常');
  prior=row[0];
  return {tradeDate:prior,shanghaiClose:close};
 });
 return {source:'tencent-index',symbol:'sh000001',retrievedAt:receipt.retrievedAt,rawHash:receipt.sha256,records,
  ...(withVolume?{volumes:Number(q[36])===Number(p.day.at(-1)[5])?p.day.map(r=>Number(r[5])):null}:{})};

}
function readIndex(dirs,day,now,options){
 for(const dir of dirs){
  try{return parseIndex(readBoundedJson(indexPath(dir,day),{maxBytes:720000,localOnly:true,rejectPublic:true,requireMode600:true}),day,now,options);}
  catch(e){if(e.code!=='ENOENT')return null;}
 }
 return null;
}
async function collectIndex(dir,day){
 const file=indexPath(dir,day),now=Date.now();
 if(!path.isAbsolute(dir)||!fs.lstatSync(dir).isDirectory()||(fs.statSync(dir).mode&0o077)||
   fs.realpathSync(dir)!==path.resolve(dir)||dir.split(path.sep).some(s=>/^(public|htdocs|www)$/i.test(s))||
   now<Date.parse(day+'T15:10:00+08:00'))throw Error('需要私有绝对目录和收盘后日期');
 if(fs.existsSync(file)){
  const saved=readIndex([dir],day,now);
  if(!saved)throw Error('原指数回执未通过复核，已保留');
  return saved;
 }
 const {raw,status}=await require('./research-curl-bytes').requestResearchBytes(url,{maxBytes:524288,timeoutMs:8000});
 if(status!==200)throw Error('上证指数响应不可用');
 const receipt={url,retrievedAt:Date.now(),sha256:digest(raw),data:raw.toString('base64')};
 const index=parseIndex(receipt,day,Date.now());
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(receipt),{mode:0o600,flag:'wx'});fs.linkSync(tmp,file);}
 finally{fs.rmSync(tmp,{force:true});}
 return index;
}
// 22.b. Retrospective price path only. A volume series can support a
// same-unit ratio, never the amount input to the original classification.
function closeIndexPath(index,volumes,market,priorDay,asOf){
 if(!index||index.symbol!=='sh000001'||index.source!=='tencent-index'||index.retrievedAt>asOf||
    index.records.at(-1)?.tradeDate!==market.day||index.records.at(-2)?.tradeDate!==priorDay)return null;
 const calendar=require('./research-calendar-source').readResearchCalendar({asOf});
 if(calendar.status!=='available')return null;
 const rows=index.records,baselineDate=rows[0].tradeDate;
 const days=calendar.tradeDates.filter(d=>d>=baselineDate&&d<=market.day);
 if(days.length!==rows.length||rows.some((r,i)=>r.tradeDate!==days[i]||!Number.isFinite(r.shanghaiClose)||r.shanghaiClose<=0))return null;
 const sessions=rows.slice(1).map((r,i)=>({tradeDate:r.tradeDate,firstKnownAt:index.retrievedAt,
   indexChangePct:100*(r.shanghaiClose/rows[i].shanghaiClose-1)}));
 const evaluation=require('./candidate-factor-registry').evaluateReboundDeclineCandidate({
  index,sessions,baselineDate,asOf});
 const candidateResult=evaluation.results[0],result=candidateResult?.projection;
 if(evaluation.evaluated!==1||evaluation.errors!==0||evaluation.rejected.length!==0||!result||
    result.status!=='descriptive-only'||result.classification!=='unknown')return null;
 let quantityRatio=null;
 if(volumes?.length===rows.length&&volumes.every(v=>Number.isFinite(v)&&v>0)){
  const prior=volumes.slice(0,-1).sort((a,b)=>a-b),mid=Math.floor(prior.length/2);
  const median=prior.length%2?prior[mid]:(prior[mid-1]+prior[mid])/2;
  const ratio=volumes.at(-1)/median;
  if(Number.isFinite(ratio))quantityRatio=ratio;
 }
 return {...result,baselineDate,quantityRatio,calendarHash:calendar.metadata.sha256,indexHash:index.rawHash,
  candidateFactor:{id:evaluation.id,version:evaluation.version,
   formulaRef:'observed-market-regime.projectReboundDeclineClassification',
   consumer:'src/core/close-shanghai-index.js#closeIndexPath',status:'descriptive-unvalidated',
   preregistered:false,holdoutInspected:false,trialBudgetConsumed:false,
   shadowWorkerEligible:false,promotionEligible:false,validated:false},
  canTrain:false,canNotify:false,historicalOnly:true};
}
module.exports={readIndex,parseIndex,collectIndex,closeIndexPath};
