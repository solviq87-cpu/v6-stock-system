#!/usr/bin/env node
'use strict';
// Offline only. Read an operator-selected private directory, never fetch or
// combine providers, adjustments, observations or partially overlapping rows.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {poolDailySnapshot,dailyKlineResearchEvidenceValid}=require('../src/core/kline-source-continuity');
const {aShareCalendarDate,assessDailyBarFinality}=require('../src/core/a-share-calendar');
const {cacheDirectory}=require('../src/core/kline-directory');
const hash=b=>createHash('sha256').update(b).digest('hex');
function read(file){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>2*1024*1024)throw Error('invalid cache file');
  return fs.readFileSync(file);
}
function publish(dest,data){
  const temp=path.join(path.dirname(dest),'.inherit-'+randomUUID());
  fs.writeFileSync(temp,data,{flag:'wx',mode:0o600,flush:true});
  try {
    if(!read(temp).equals(data)) throw Error('copy mismatch');
    fs.linkSync(temp,dest); // Same private volume. Atomic and refuses existing destinations.
  } finally { fs.unlinkSync(temp); }
}
function inherit(source,target,apply=false){
  const now=Date.now(),today=aShareCalendarDate(now);
  const dest=cacheDirectory(path.join(__dirname,'..'),target);
  if(!path.isAbsolute(source)||!fs.lstatSync(source).isDirectory()||fs.realpathSync(source)===dest)
    throw Error('Provide a separate absolute source directory');
  const result={apply,files:0,bytes:0,bars:0,first:null,last:null,missing:0,copied:0,identical:0,
    conflicts:[],rejected:[],failed:[]};
  const manifest=createHash('sha256');
  for(const name of fs.readdirSync(source).filter(f=>/^\d{6}\.json$/.test(f)).sort()){
    const code=name.slice(0,6),file=path.join(dest,name);
    let bytes,k;
    try{
      bytes=read(path.join(source,name));
      k=JSON.parse(bytes);
      if(!['em','tx','ths'].includes(k?.src)||!poolDailySnapshot(k,code,today,now)||
         !dailyKlineResearchEvidenceValid(k,{observedAt:k.receivedAt,now})||
         !assessDailyBarFinality(k.rows.at(-1).date,{observedAt:k.receivedAt,now}).usable)
        throw Error('ineligible snapshot');
    }catch{ result.rejected.push(code);continue; }
    result.files++;result.bytes+=bytes.length;result.bars+=k.rows.length;
    if(!result.first||k.rows[0].date<result.first)result.first=k.rows[0].date;
    if(!result.last||k.rows.at(-1).date>result.last)result.last=k.rows.at(-1).date;
    manifest.update(name+' '+hash(bytes)+'\n');
    try{
      if(read(file).equals(bytes))result.identical++;
      else result.conflicts.push(code);
      continue;
    }catch(e){if(e.code!=='ENOENT'){result.conflicts.push(code);continue;}}
    if(!apply){result.missing++;continue;}
    try{
      publish(file,bytes);
      if(!read(file).equals(bytes))throw Error('readback mismatch');
      result.copied++;
    }catch{result.failed.push(code);}
  }
  return {...result,manifestSha256:manifest.digest('hex')};
}
if(require.main===module){
  const [from,to,flag,...extra]=process.argv.slice(2);
  if(!from||!to||extra.length||(flag!==undefined&&flag!=='--apply'))
    throw Error('Usage: node scripts/inherit-daily-cache.js SOURCE_DIR TARGET_DIR [--apply]');
  const r=inherit(from,to,flag==='--apply');
  console.log(JSON.stringify(r));
  if(!r.files||r.rejected.length||r.conflicts.length||r.failed.length)process.exitCode=1;
}
module.exports={inherit};
