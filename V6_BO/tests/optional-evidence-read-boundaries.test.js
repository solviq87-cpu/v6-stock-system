'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const now=Date.parse('2026-11-06T08:00:00Z');
const catalog=require('../config/six-photo-sources.json');
const cases=[
 {name:'six-photo',module:'six-photo-backups',method:'readSixPhotoBank',limit:8*1024*1024,ok:'research-bank',bad:'invalid',
  value:{schemaVersion:1,mode:'six-photo-source-backups',scope:catalog.scope,code:'600519',start:'2026-11-02',end:'2026-11-06',generatedAt:now,canTrade:false,verifiedLive:false,paidServicesUsed:false,
   sources:catalog.entries.map(e=>({...e,status:e.requires==='client'?'client-required':e.requires==='credentials'?'credentials-required':'unavailable',observedAt:now}))}},
 {name:'public-probe',module:'public-quote-probe',method:'readPublicQuoteProbe',limit:1024*1024,ok:'unavailable',bad:'invalid',
  value:{schemaVersion:1,mode:'public-quote-probe',code:'600519',probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,generatedAt:now,sources:[{id:'tencent',status:'unavailable'}]}},
 {name:'parallel-market',module:'parallel-market',method:'readParallelMarket',limit:4*1024*1024,ok:'observed-unverified',bad:'invalid-or-stale',
  value:{schemaVersion:1,mode:'parallel-public-quotes',generatedAt:now,canTrade:false,verifiedLive:false,sources:['tencent','eastmoney','sina'].map(id=>({id,status:'unavailable'}))}},
 {name:'optional-research',module:'optional-research-view',method:'optionalResearchView',limit:4*1024*1024,ok:'research-only',bad:'invalid-or-stale',
  value:{schemaVersion:1,mode:'optional-research-sources',code:'600519',observedAt:now,canTrade:false,verifiedLive:false,sources:[{provider:'cninfo',status:'unavailable'}]}}
].map(c=>({...c,filename:require.resolve('../src/core/'+c.module),read:require('../src/core/'+c.module)[c.method]}));
function setup(t,c){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-optional-read-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'report.json'),raw=Buffer.from(JSON.stringify(c.value));
 fs.writeFileSync(file,raw);return {dir,file,raw};
}
for(const c of cases){
 test(c.name+' preserves a stable valid report and its read-only flags',t=>{
  const {file,raw}=setup(t,c),result=c.read(file,now);
  assert.equal(result.status,c.ok);assert.equal(result.canTrade,false);assert.equal(result.verifiedLive,false);
  assert.deepEqual(fs.readFileSync(file),raw);assert.equal(c.read(null,now).status,'unconfigured');
 });
 test(c.name+' rejects growth after the initial size check without reading beyond the old budget',t=>{
  const {file,raw}=setup(t,c),lstat=fs.lstatSync,readFile=fs.readFileSync,read=fs.readSync;
  let injected=false,pathReadBytes=0,descriptorReadBytes=0;
  t.mock.method(fs,'lstatSync',function(p,...args){
   const stat=lstat.call(this,p,...args);
   if(p===file&&!injected){injected=true;fs.appendFileSync(file,Buffer.alloc(c.limit+1-raw.length,0x20));}
   return stat;
  });
  t.mock.method(fs,'readFileSync',function(p,...args){const b=readFile.call(this,p,...args);if(p===file)pathReadBytes+=Buffer.byteLength(b);return b;});
  t.mock.method(fs,'readSync',function(...args){const n=read.apply(this,args);descriptorReadBytes+=n;return n;});
  let result;try{result=c.read(file,now);}finally{t.mock.restoreAll();}
  // readFileSync(Buffer) can internally call readSync; these observations
  // overlap and must not be added as if they were separate physical reads.
  const readBytes=Math.max(pathReadBytes,descriptorReadBytes);
  t.diagnostic(JSON.stringify({injected,sourceBytes:fs.statSync(file).size,readBytes}));
  assert.equal(injected,true);assert.equal(result.status,c.bad);assert.ok(readBytes<=c.limit+1);
 });
 test(c.name+' rejects a same-length inode replacement after the initial check',t=>{
  const {dir,file,raw}=setup(t,c),lstat=fs.lstatSync;let injected=false;
  t.mock.method(fs,'lstatSync',function(p,...args){const stat=lstat.call(this,p,...args);
   if(p===file&&!injected){injected=true;fs.renameSync(file,path.join(dir,'original.json'));fs.writeFileSync(file,raw);}
   return stat;
  });
  let result;try{result=c.read(file,now);}finally{t.mock.restoreAll();}
  assert.equal(injected,true);assert.equal(result.status,c.bad);
  assert.deepEqual(fs.readFileSync(file),raw);assert.deepEqual(fs.readFileSync(path.join(dir,'original.json')),raw);
 });
 test(c.name+' rejects invalid UTF-8 rather than silently replacing evidence bytes',t=>{
  const {file}=setup(t,c),raw=JSON.stringify({...c.value,encodingSentinel:'SENTINEL'});
  fs.writeFileSync(file,Buffer.concat([Buffer.from(raw.slice(0,raw.indexOf('SENTINEL'))),Buffer.from([0xff]),Buffer.from(raw.slice(raw.indexOf('SENTINEL')+8))]));
  assert.equal(c.read(file,now).status,c.bad);
 });
 if(process.platform==='linux')test(c.name+' rejects a FIFO swapped after checking a regular report without blocking',t=>{
  const {file}=setup(t,c);
  const code=`const fs=require('node:fs'),{execFileSync}=require('node:child_process');
   const read=require(${JSON.stringify(c.filename)})[${JSON.stringify(c.method)}],file=${JSON.stringify(file)},lstat=fs.lstatSync;
   let injected=false;fs.lstatSync=function(p,...args){const stat=lstat.call(this,p,...args);if(p===file&&!injected){injected=true;fs.unlinkSync(file);execFileSync('mkfifo',[file]);process.stdout.write('fifo-swapped\\n');}return stat;};
   const result=read(file,${now});process.stdout.write(JSON.stringify({status:result.status,injected}));`;
  const run=spawnSync(process.execPath,['-e',code],{encoding:'utf8',timeout:5000});
  assert.match(run.stdout,/fifo-swapped/);assert.equal(run.status,0,'special-file input must not block the consumer: '+run.error?.code);
  assert.match(run.stdout,new RegExp('"status":"'+c.bad+'"'));assert.match(run.stdout,/"injected":true/);
 });
}
test('six-photo projects only supported instrument fields without aliasing raw evidence',()=>{
 const value=structuredClone(cases[0].value),source=value.sources.find(s=>s.id==='akshare.daily');
 source.status='returned';source.instrument={kind:'stock',code:'600519',extra:{sensitive:'SYNTHETIC_PRIVATE_INSTRUMENT_SENTINEL'}};
 const bar={日期:'2026-11-05',股票代码:'600519',开盘:10,收盘:11,最高:12,最低:9,成交量:100,成交额:110000};
 source.data={records:[bar],columns:Object.keys(bar),truncated:false};
 const before=structuredClone(value),bank=require('../src/core/six-photo-backups').buildBank(value,now);
 const projected=bank.sources.find(s=>s.id==='akshare.daily');
 assert.equal(projected.status,'research-backup');
 assert.ok(!JSON.stringify(bank).includes('SYNTHETIC_PRIVATE_INSTRUMENT_SENTINEL'));
 assert.deepEqual(projected.instrument,{kind:'stock',code:'600519'});assert.notEqual(projected.instrument,source.instrument);
 projected.instrument.code='000001';assert.deepEqual(value,before);
});
