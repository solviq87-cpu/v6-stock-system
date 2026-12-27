'use strict';
// Optional private, one-time retrieval for the single public short report. Native fixed URL + native request governor.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const f=req('./src/core/public-stock-financials.js');
const code='000837',d=path.join(process.env.FAYO_PRIVATE,'fields');
fs.mkdirSync(d,{recursive:true,mode:0o700});
(async()=>{
 for(const kind of ['period','quarter']){
  const file=path.join(d,code+'-'+kind+'.json');
  if(fs.existsSync(file)||fs.existsSync(file+'.meta'))throw Error('Private files already exist. No additional requests.');
  const url=f.targetFor(code,kind),started=Date.now(),metadata={url,started,kind,code};
  try{
   const r=await f.requestFinancialBytes(url),receivedAt=Date.now(),raw=Buffer.from(r.raw);
   if(r.status!==200||raw.length>524288||!JSON.parse(raw).result?.data?.length)throw Error('Public response unavailable');
   Object.assign(metadata,{receivedAt,http:r.status,bytes:raw.length,sha256:crypto.createHash('sha256').update(raw).digest('hex')});
   fs.writeFileSync(file,raw,{flag:'wx',mode:0o600});
  }catch(e){Object.assign(metadata,{receivedAt:Date.now(),http:e.response?.status??null,error:e.code||'unavailable'});}
  fs.writeFileSync(file+'.meta',JSON.stringify(metadata),{flag:'wx',mode:0o600});
  console.log(kind,metadata.http,metadata.bytes,metadata.error);
  if(metadata.error)break;
  if(kind==='period')await new Promise(done=>setTimeout(done,12500));
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
