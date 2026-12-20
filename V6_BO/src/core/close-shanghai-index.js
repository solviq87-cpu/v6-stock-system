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
function parseIndex(receipt,day,now){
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
 return {source:'tencent-index',symbol:'sh000001',retrievedAt:receipt.retrievedAt,rawHash:receipt.sha256,records};
}
function readIndex(dirs,day,now){
 for(const dir of dirs){
  try{return parseIndex(readBoundedJson(indexPath(dir,day),{maxBytes:720000,localOnly:true,rejectPublic:true,requireMode600:true}),day,now);}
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
module.exports={readIndex,parseIndex,collectIndex};
