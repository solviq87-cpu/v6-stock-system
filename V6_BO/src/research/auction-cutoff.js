'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const MAX_BYTES=4*1024*1024,MAX_ROWS=4096;
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const dayAt=x=>new Date(x+28800000).toISOString().slice(0,10);
const codeOK=x=>typeof x==='string'&&/^(?:00|30|60|68)\d{4}$/.test(x);
const bad=row=>['sourceConflict','conflict','retracted','withdrawn','revoked','invalidated','simulated','synthetic','mock','fixture','imported'].some(k=>Object.hasOwn(row,k)&&row[k]!==false);
function cutoffAt(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const at=Date.parse(day+'T09:25:00+08:00');
 return clock(at)&&dayAt(at)===day?at:null;
}
// Tencent opening detail is displayed in lots. STAR minute ledgers preserve shares.
// Keep the source lot field intact. Validate exact shares using the matched opening price and whole-yuan receipt.
function openingUnits({code,volumeShares,lots,price,amountYuan}){
 if(require('../core/tencent-volume-unit').tencentVolumeUnit(code)!=='shares')return volumeShares===undefined;
 return Number.isSafeInteger(volumeShares)&&volumeShares>0&&Math.round(volumeShares/100)===lots&&
   Math.abs(volumeShares*price-amountYuan)<=1;
}
function validate(data,day){
 const at=cutoffAt(day);
 if(at===null||!data||data.schema!==1||data.day!==day||data.cutoffAt!==at||!clock(data.recordedAt)||data.recordedAt<at||dayAt(data.recordedAt)!==day||
   !clock(data.firstObservedAt)||data.firstObservedAt<at-600000||data.firstObservedAt>=at||
   data.scope!=='observed-securities-only'||data.qualifiedCandidates!==null||
   !Array.isArray(data.indicative)||!Array.isArray(data.finalEvidence)||data.indicative.length+data.finalEvidence.length>MAX_ROWS)return false;
 const roster=data.listing;
 if(roster!=null&&(roster.day!==day||!Number.isSafeInteger(roster.listed)||roster.listed<0||!clock(roster.receivedAt)||dayAt(roster.receivedAt)!==day||roster.receivedAt>at||! /^[a-f0-9]{64}$/.test(roster.sha256)))return false;
 const common=row=>row&&codeOK(row.code)&&(row.symbol==null||row.symbol===row.code)&&row.day===day&&typeof row.name==='string'&&row.name.trim().length>0&&row.name.trim().length<=32&&
  clock(row.quoteAt)&&clock(row.knownAt)&&row.quoteAt<=row.knownAt&&row.knownAt<=at&&!bad(row);
 if(!data.indicative.every(row=>common(row)&&['东方财富竞价分时','腾讯竞价分时'].includes(row.source)&&row.quoteAt>=at-600000&&row.quoteAt<at&&
   (row.source!=='腾讯竞价分时'||clock(row.preCloseQuoteAt)&&dayAt(row.preCloseQuoteAt)===day&&row.preCloseQuoteAt<=row.receivedAt)&&
   clock(row.receivedAt)&&row.quoteAt<=row.receivedAt&&row.receivedAt<=row.knownAt&&positive(row.price)&&positive(row.preClose)&&
   Number.isFinite(row.openPct)&&row.openPct===Math.round((row.price/row.preClose-1)*10000)/100))return false;
 const seen=new Set();
 for(const row of data.finalEvidence){
  if(!common(row)||row.quoteAt!==at||seen.has(row.code))return false;
  seen.add(row.code);
  const seal=['同花顺涨停聚焦','打板客连板梯队'].includes(row.sealSource);
  const print=row.source==='腾讯逐笔成交与当日分时'&&positive(row.price)&&Number.isFinite(row.openPct)&&Number.isSafeInteger(row.amountYuan)&&row.amountYuan>0&&Number.isSafeInteger(row.lots)&&row.lots>0&&openingUnits(row);
  if(!(seal||print)||row.sealSource&&!seal||row.source&&!print||
    ['printKnownAt','sealKnownAt'].some(k=>row[k]!=null&&(!clock(row[k])||row[k]<at||row[k]>row.knownAt)))return false;
 }
 return true;
}

// Read only the bounded original archive, never a linked or non-regular file.
function load(directory,day){
 if(!directory||cutoffAt(day)===null)return null;
 let fd;
 try{
  const file=path.join(directory,day+'.cutoff.json'),named=fs.lstatSync(file);
  if(!named.isFile()||named.size<2||named.size>MAX_BYTES)return null;
  fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
  const opened=fs.fstatSync(fd);
  if(!opened.isFile()||opened.dev!==named.dev||opened.ino!==named.ino||opened.size!==named.size)return null;
  const bytes=Buffer.alloc(opened.size+1);let n=0;
  while(n<bytes.length){const count=fs.readSync(fd,bytes,n,bytes.length-n,null);if(!count)break;n+=count;}
  const after=fs.fstatSync(fd),current=fs.lstatSync(file);
  if(n!==opened.size||after.size!==opened.size||after.mtimeMs!==opened.mtimeMs||after.ctimeMs!==opened.ctimeMs||!current.isFile()||current.dev!==opened.dev||current.ino!==opened.ino)return null;
  const data=JSON.parse(bytes.subarray(0,n).toString('utf8'));
  return validate(data,day)?data:null;
 }catch{return null;}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{}}
}

function freeze(directory,snapshot){
 // Validate before the irreversible no-replace link. A failed candidate must
 // not permanently occupy this trade day's one original archive slot.
 if(!directory||!validate(snapshot,snapshot?.day))return null;
 const bytes=JSON.stringify(snapshot);
 if(Buffer.byteLength(bytes)>MAX_BYTES)return null;
 const {day}=snapshot,file=path.join(directory,day+'.cutoff.json'),temp=file+'.'+randomUUID()+'.tmp';
 fs.mkdirSync(directory,{recursive:true,mode:0o700});
 try{
  fs.writeFileSync(temp,bytes,{flag:'wx',mode:0o600});
  try{fs.linkSync(temp,file);}catch(error){if(error.code!=='EEXIST')throw error;}
  return load(directory,day);
 }finally{try{fs.unlinkSync(temp);}catch{}}
}

function cutoffSummary(record){
 if(!validate(record,record?.day))return null;
 return {day:record.day,cutoffAt:record.cutoffAt,recordedAt:record.recordedAt,expectedListed:record.listing?.listed??null,
  indicativeRecords:record.indicative.length,finalEvidenceCount:record.finalEvidence.length,firstObservedAt:record.firstObservedAt,
  scope:'observed-securities-only',qualifiedCandidates:null};
}
module.exports={load,freeze,cutoffSummary,openingUnits};
