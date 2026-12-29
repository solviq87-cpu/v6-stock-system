'use strict';
// Private, read-only market inputs. Never promote an imported bar into a live
// quote, the official close ledger, a training observation, or a notification.
const fs=require('node:fs');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const {readBoundedEvidenceBytes,readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const {tradeDay,nextDay,barValid}=require('../core/learning-outcome-integrity');
const {isWatchCode}=require('../core/fast-stock-watch');

const sha=b=>createHash('sha256').update(b).digest('hex');
const ARCHIVE='0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6';
const NAMES='694bf655ef4b43e34020f3edcfc40d8db2d9fff5c5dab472166f7592bd1064d0';
const CSV='code,date,open,high,low,close,volumeShares';
const FIRST='2026-01-01';
const MAX_BYTES=128*1024*1024;
const closeAt=day=>Date.parse(day+'T15:00:00+08:00');
// A-share close occurs at 07:00 UTC. A wall-clock rollback must not expose
// outcomes from a cached archive loaded on a later session.
const closeWindow=now=>Math.floor((now-7*3600000)/86400000);
class DailyInputError extends Error {}
function check(ok,reason){if(!ok)throw new DailyInputError(reason);}
function pinned(key,hash){
 const {raw}=readBoundedEvidenceBytes(path.resolve(__dirname,'../../config/personal-'+key+'.json.gz'),
  {localOnly:true,rejectPublic:true,maxBytes:1024*1024});
 const bytes=gunzipSync(raw,{maxOutputLength:4*1024*1024});
 if(sha(bytes)!==hash)throw Error('日线档案指纹异常');
 return JSON.parse(bytes);
}
let names;
function security(code){
 if(!isWatchCode(code))return null;
 names??=pinned('names-20261229',NAMES);
 const label=names.securities[code];
 return label?{name:label[0],listed:label[1],nameDay:names.day}:null;
}
function book(kind,version,stocks,latestImport=null){
 const dates=new Set();
 for(const rows of stocks.values())for(const bar of rows)dates.add(bar.date);
 return {kind,version,stocks,dates:[...dates].sort(),latestImport};
}
function archiveBook(now){
 const data=pinned('archive-20261225',ARCHIVE);
 const stocks=new Map(),allowed=new Set(data.tradeDates.filter(d=>d>=FIRST&&closeAt(d)<=now&&tradeDay(d)));
 for(const s of data.stocks){
  const bars=s.bars.filter(b=>allowed.has(b.date));
  if(bars.length)stocks.set(s.symbol,bars);
 }
 return book('archive',ARCHIVE,stocks);
}
function readLocal(file){
 try{fs.lstatSync(file);}catch(e){if(e.code==='ENOENT')return {version:'empty',records:{},receipts:[]};throw e;}
 const {raw,data}=readBoundedJsonEvidence(file,{localOnly:true,rejectPublic:true,requireMode600:true,
  maxBytes:MAX_BYTES,allocationBudgetBytes:MAX_BYTES});
 const {schemaVersion,records,receipts}=data;
 if(schemaVersion!==1||!Array.isArray(receipts)||!receipts.length||!records||Array.isArray(records)||
    typeof records!=='object'||!Object.keys(records).length||receipts.some(r=>!Number.isSafeInteger(r.at)||
    !['tdx','csv'].includes(r.format)||!/^[a-f0-9]{64}$/.test(r.sha256)))throw Error('日线索引异常');
 const version=sha(raw);
 verifyOriginals(file,version,records,receipts);
 return {version,records,receipts};
}
// Older receipts have no archived bytes and stay observation-only. For
// receipts with an original, reparse that file and match its indexed rows.
// A path change or metadata change invalidates the single-book cache.
let verified;
function verifyOriginals(file,version,records,receipts){
 const dir=path.join(path.dirname(file),'personal-originals');
 const inputs=receipts.map(r=>{
  if(!Object.hasOwn(r,'filename'))return null;
  const input=path.join(dir,r.sha256);
  const stat=fs.lstatSync(input,{bigint:true});
  check(stat.isFile()&&stat.nlink===1n&&stat.uid===BigInt(process.getuid()),'日线原件不可核实');
  return {input,id:[stat.dev,stat.ino,stat.ctimeNs,stat.size].join(':')};
 });
 const key=JSON.stringify([file,version,inputs.map(x=>x?.id)]);
 if(key===verified)return;
 const byReceipt=inputs.map(x=>x&&new Map());
 for(const [code,rows] of Object.entries(records))for(const row of rows){
  const index=row[7];
  check(Number.isSafeInteger(index)&&receipts[index],'日线索引缺少导入凭证');
  byReceipt[index]?.set(code+'/'+row[0],row);
 }
 for(const [i,item] of inputs.entries()){
  if(!item)continue;
  const r=receipts[i],pending=byReceipt[i];
  const {raw}=readBoundedEvidenceBytes(item.input,{maxBytes:5*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});
  check(sha(raw)===r.sha256&&pending.size===r.count&&r.count>0,'日线原始凭证不匹配');
  function accept(code,row){
   const id=code+'/'+row[0],expected=pending.get(id);
   if(!expected)return; // A file can repeat unchanged bars from older batches.
   check(row.every((x,j)=>x===expected[j]),'原件与保存的日线不一致');
   pending.delete(id);
  }
  if(r.format==='tdx')parseTdx(r.filename,raw,accept);
  else parseCsv(raw,accept);
  check(!pending.size,'日线记录无法追溯至原件');
 }
 verified=key;
}
function validateRow(code,bar,evidenceAt,now,dates){
 const listed=security(code)?.listed;
 check(listed&&bar.date>=listed,code+' 不在名册或早于上市日');
 if(!dates.has(bar.date)){
  check(/^\d{4}-\d\d-\d\d$/.test(bar.date)&&bar.date>=FIRST&&tradeDay(bar.date),code+' 含未核实的交易日 '+String(bar.date).slice(0,10));
  dates.add(bar.date);
 }
 check(Number.isSafeInteger(evidenceAt)&&evidenceAt>=closeAt(bar.date)&&evidenceAt<=now,code+' 含未收盘或未来记录');
 check([bar.open,bar.high,bar.low,bar.close].every(x=>Number.isFinite(x)&&x>0)&&
  bar.high>=Math.max(bar.open,bar.low,bar.close)&&bar.low<=Math.min(bar.open,bar.close)&&
  Number.isSafeInteger(bar.volume)&&bar.volume>0&&
  (bar.amount==null||Number.isFinite(bar.amount)&&bar.amount>0)&&barValid(bar),code+' '+bar.date+' 的价格、成交量或成交额无效');
 // A 100x lot/share or 万元/元 mismatch is not a rounding issue. TDX
 // stores RMB in float32. Permit only price-tick and float representation.
 if(bar.amount!=null){
  const vwap=bar.amount/bar.volume,epsilon=0.01+bar.high*2**-22;
  check(vwap>=bar.low-epsilon&&vwap<=bar.high+epsilon,code+' '+bar.date+' 的成交额与量价不符，请核对元和股');
 }
}
function barFrom([date,open,high,low,close,volume,amount],observedAt){
 return {date,open,high,low,close,volume,...(amount!=null?{amount}:{}),priceBasis:'unadjusted',closed:true,observedAt,knownAt:observedAt};
}
function localBook(local,now){
 const stocks=new Map(),dates=new Set();
 for(const [code,rows] of Object.entries(local.records)){
  check(Array.isArray(rows)&&rows.length,'本机日线档案损坏');
  let last='';
  const bars=rows.map(row=>{
   check(Array.isArray(row)&&row.length===8&&row[0]>last&&Number.isSafeInteger(row[7]),'本机日线顺序或凭证异常');
   const bar=barFrom(row,local.receipts[row[7]]?.at);
   validateRow(code,bar,bar.observedAt,now,dates);
   last=bar.date;
   return bar;
  });
  stocks.set(code,bars);
 }
 return book('local',local.version,stocks,local.receipts.at(-1)?.at??null);
}
// Strict long CSV. A code column is mandatory even for single-stock files,
// so a renamed file cannot bind the quote of another stock.
function parseCsv(bytes,accept){
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const lines=text.trimEnd().split(/\r?\n/);
 const amount=lines[0]===CSV+',amountCNY';
 check(lines[0]===CSV||amount,'CSV 表头不符，请下载模板，使用 UTF-8、未复权、股和元');
 for(let i=1;i<lines.length;i++){
  const [code,date,...values]=lines[i].split(',');
  check(values.length===(amount?6:5)&&values.every(x=>/^\d{1,17}(?:\.\d{1,10})?$/.test(x)),
   'CSV 第 '+(i+1)+' 行字段缺失或无效');
  accept(code,[date,...values.map(Number),...(amount?[]:[null])]);
 }
}
// Native 通达信 vipdoc/{sh,sz,bj}/lday/*.day, 32 bytes per session.
// Never infer the exchange from the first row or take a caller-supplied path.
function parseTdx(name,bytes,accept){
 const match=/^(sh|sz|bj)(\d{6})\.day$/i.exec(name);
 const code=match?.[2];
 check(match&&match[1].toLowerCase()===(/^6/.test(code)?'sh':/^[03]/.test(code)?'sz':'bj')&&bytes.length%32===0,
  '通达信日线文件名、市场或记录长度不符');
 for(let i=0;i<bytes.length;i+=32){
  const ymd=String(bytes.readUInt32LE(i));
  check(/^\d{8}$/.test(ymd),'通达信日期格式错误');
  const date=ymd.slice(0,4)+'-'+ymd.slice(4,6)+'-'+ymd.slice(6);
  if(date<FIRST)continue;
  accept(code,[date,...[4,8,12,16].map(k=>bytes.readUInt32LE(i+k)/100),
   bytes.readUInt32LE(i+24),bytes.readFloatLE(i+20)]);
 }
}
function mergeBatch(file,input,now,authorized=()=>true){
 check(authorized(),'需要本机所有者会话');
 const {version,files,confirmed}=input||{};
 check(confirmed===true&&Array.isArray(files)&&files.length>0&&files.length<=256,'请确认本人有权使用的未复权日线');
 const local=readLocal(file);
 check(version===local.version,'另一页面已更新日线，请先刷新');
 localBook(local,now);
 const dates=new Set(),changed=new Map(),batch=new Set(),rawFiles=new Map();
 let added=0,unchanged=0,bytesTotal=0;
 for(const f of files){
  check(typeof f?.name==='string'&&f.name.length<=128&&typeof f.data==='string'&&f.data.length>0,'日线文件无效');
  const bytes=Buffer.from(f.data,'base64'),format=/\.csv$/i.test(f.name)?'csv':'tdx';
  bytesTotal+=bytes.length;
  check(bytesTotal<=5*1024*1024&&bytes.toString('base64')===f.data,'单批原文件不得超过 5 MiB 且编码必须正确');
  const index=local.receipts.length;
  let count=0;
  function accept(code,row){
   check(isWatchCode(code)&&security(code),String(code).slice(0,6)+' 非已核实的 A 股代码');
   const bar=barFrom(row,now);
   validateRow(code,bar,now,now,dates);
   const id=code+':'+bar.date;
   check(!batch.has(id),id+' 在本批重复');
   batch.add(id);
   if(!changed.has(code))changed.set(code,new Map((local.records[code]||[]).map(old=>[old[0],old])));
   const byDay=changed.get(code),last=byDay.get(bar.date);
   if(last){
    check(row.every((value,i)=>value===last[i]),id+' 与已保存的日线冲突，本批未写入');
    unchanged++;
    return;
   }
   byDay.set(bar.date,[...row,index]);
   count++;added++;
  }
  if(format==='csv')parseCsv(bytes,accept);
  else parseTdx(f.name,bytes,accept);
  if(count){
   const sha256=sha(bytes);
   rawFiles.set(sha256,bytes);
   local.receipts.push({format,filename:f.name,sha256,at:now,count});
  }
 }
 check(added+unchanged>0,'未找到有交易日历的日线');
 if(!added)return {added,unchanged,version};
 for(const [code,rows] of changed)local.records[code]=[...rows.values()].sort((a,b)=>a[0].localeCompare(b[0]));
 const text=JSON.stringify({schemaVersion:1,records:local.records,receipts:local.receipts});
 check(Buffer.byteLength(text)<=MAX_BYTES,'本机日线档案已达容量，原数据保持不变');
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 // Original bytes precede the index commit. Never replace earlier evidence.
 const dir=path.join(path.dirname(file),'personal-originals');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 check(fs.lstatSync(dir).isDirectory()&&authorized(),'私有凭证目录或授权无效');
 for(const [id,bytes] of rawFiles){
  const dest=path.join(dir,id);
  try{
   const {raw}=readBoundedEvidenceBytes(dest,{maxBytes:5*1024*1024,requireMode600:true,localOnly:true,rejectPublic:true});
   check(raw.equals(bytes),'原始凭证冲突');
  }catch(e){
   if(e.code!=='ENOENT')throw e;
   writePrivateSettings(dest,bytes,{beforeRename:()=>check(authorized(),'授权已变化')});
  }
 }
 writePrivateSettings(file,text,{beforeRename(){
  check(readLocal(file).version===version,'日线版本已经变化，本批未写入');
  check(authorized(),'会话已变化，日线未写入');
 }});
 return {added,unchanged,version:sha(text)};
}
module.exports={archiveBook,readLocal,localBook,mergeBatch,security,DailyInputError,check,closeAt,closeWindow,nextDay,CSV,ARCHIVE};
