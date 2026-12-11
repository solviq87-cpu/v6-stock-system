'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {mergePushLogs}=require('../_pushlog_durable');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const fn=name=>{const m=source.match(new RegExp('function '+name+'\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\}'));assert.ok(m,name);return m[0];};
const now=Date.parse('2026-12-11T01:21:33Z');
const row=(ts=now,extra={})=>({ts,time:new Date(ts).toISOString(),title:'synthetic original notification',status:'❌ 发送失败',channel:'飞书',error:'synthetic HTTP 403',...extra});
const quiet={log(){},error(){}};
function runtime(t,records,cap=1500,archiveOverride){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pushlog-original-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const durable=path.join(dir,'durable');fs.mkdirSync(durable);
 fs.writeFileSync(path.join(dir,'pushlog.json'),JSON.stringify(records));fs.writeFileSync(path.join(durable,'pushlog.json'),JSON.stringify(records));
 const memory=structuredClone(records),archived=[];
 const archivePushLog=archiveOverride||((rows=memory)=>{archived.push(...structuredClone(rows));return true;});
 const pushIsOutStatus=new Function(fn('pushIsOutStatus')+';return pushIsOutStatus')();
 const dayKeyOf=ts=>new Date(ts).toISOString().slice(0,10);
 const compact=new Function('PUSH_LOG','archivePushLog','pushIsOutStatus','dayKeyOf','dataCapOf','console',fn('compactPushLog')+';return compactPushLog')
  (memory,archivePushLog,pushIsOutStatus,dayKeyOf,()=>cap,quiet);
 const purge=new Function('PUSH_LOG','archivePushLog','Date','console',fn('purgePushLogOlderThan')+';return purgePushLogOlderThan')
  (memory,archivePushLog,{now:()=>now},quiet);
 const atomicWrite=(file,text)=>{fs.writeFileSync(file,text);return true;};
 const mirror=new Function('fs','path','DURABLE_DIR','atomicWrite','PUSH_LOG','S','archivePushLog','console',fn('mirrorDurable')+';return mirrorDurable')
  (fs,path,durable,atomicWrite,memory,{marketBeta:{}},archivePushLog,quiet);
 const flush=new Function('atomicWrite','PUSH_LOG_FILE','PUSH_LOG','dataCapOf','mirrorDurable','pushIsOutStatus','archivePushLog','console',fn('pushLogFlush')+';return pushLogFlush')
  (atomicWrite,path.join(dir,'pushlog.json'),memory,()=>cap,mirror,pushIsOutStatus,archivePushLog,quiet);
 return {dir,memory,archived,compact,purge,flush,read:name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'))};
}
test('same millisecond, title and result from separate original channels survive startup merge',()=>{
 const a=row(),b=row(now,{channel:'邮箱'});
 assert.deepEqual(mergePushLogs([a],[b],10),[a,b]);
});
test('compaction retains distinct channel and failure evidence, with originals saved before projection',t=>{
 const records=[row(now,{error:'synthetic HTTP 429'}),row(now-1000),row(now-2000,{channel:'邮箱'})];
 const r=runtime(t,records);r.compact();r.flush();
 assert.equal(r.memory.length,3,'separate failure attempts are not same-day noise');
 for(const original of records)assert.ok(r.archived.some(x=>JSON.stringify(x)===JSON.stringify(original)),'full original retained before mutation');
});
test('startup 14-day cleanup and cap can reduce projection only after original retention',t=>{
 const records=[row(now,{status:'✅ 网关已受理'}),row(now-15*86400000),row(now-16*86400000,{status:'⚠️ 送达结果未知'})];
 const r=runtime(t,records,1);r.compact();r.purge(14);r.flush();
 assert.ok(r.memory.length<=1);
 for(const original of records)assert.ok(r.archived.some(x=>JSON.stringify(x)===JSON.stringify(original)),'removed records are not mirrored away without originals');
});
test('failed original retention blocks compaction, purge and overwriting either snapshot',t=>{
 const records=[row(),row(now-16*86400000)];const r=runtime(t,records,1,()=>false);
 r.compact();r.purge(14);r.flush();
 assert.deepEqual(r.memory,records);assert.deepEqual(r.read('pushlog.json'),records);assert.deepEqual(r.read('durable/pushlog.json'),records);
});
const {createPushLogArchive,recordHash}=require('../src/server/pushlog-original-archive');
function archiveFixture(t,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pushlog-segmented-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'pushlog-original-audit.json');return {file,archive:createPushLogArchive(file,options)};
}
const originals=archive=>archive.read({limit:500}).events.flatMap(e=>e.records.map(x=>x.record));
test('real segmented archive retains full payload variants, survives restart and deduplicates exact replay',t=>{
 const {file,archive}=archiveFixture(t),a=row(),b=row(now,{channel:'邮箱'}),conflict={...a,error:'synthetic HTTP 429',deliveryAudit:{gatewayAccepted:false,receiverConfirmed:false}};
 archive.capture([a,b,conflict]);const originalBytes=fs.readFileSync(file);
 archive.capture([a,b,conflict]);assert.deepEqual(fs.readFileSync(file),originalBytes);
 const restarted=createPushLogArchive(file);restarted.capture([b,a,conflict]);
 assert.deepEqual(new Set(originals(restarted).map(recordHash)),new Set([a,b,conflict].map(recordHash)));
 assert.deepEqual(originals(restarted).find(x=>x.error===conflict.error),conflict);
 assert.equal(fs.statSync(file).mode&0o077,0);
});
test('real archive rotation preserves old segments and original hashes',t=>{
 const {file,archive}=archiveFixture(t,{maxBytes:4096});const records=[];
 for(let i=0;i<20;i++){const original=row(now+i,{body:'synthetic '+i+'x'.repeat(400)});records.push(original);archive.capture([original]);}
 const files=archive.storageFiles().files;assert.ok(files.length>1);
 const bytes=new Map(files.filter(x=>x!==file).map(x=>[x,fs.readFileSync(x)]));
 const restarted=createPushLogArchive(file,{maxBytes:4096});restarted.capture(records);
 assert.deepEqual(originals(restarted),records);
 for(const [name,old] of bytes)assert.deepEqual(fs.readFileSync(name),old);
});
test('archive write failure retries the exact pre-compaction originals without replacing existing history',t=>{
 let fault=false;const {file,archive}=archiveFixture(t,{maxBytes:1024,faultInjector:stage=>{if(fault&&stage==='before-index-switch')throw Error('synthetic disk failure');}});
 const first=row(now,{body:'a'.repeat(250)});archive.capture([first]);const before=fs.readFileSync(file);
 const retry=row(now+1,{body:'b'.repeat(250)});fault=true;assert.throws(()=>archive.capture([retry]),/synthetic disk failure/);
 assert.deepEqual(fs.readFileSync(file),before);retry.error='later mutation';fault=false;archive.capture([]);
 assert.equal(originals(archive).length,2);assert.equal(originals(archive)[1].error,'synthetic HTTP 403');
});
test('tampered originals make retention fail instead of resetting the archive',t=>{
 const {file,archive}=archiveFixture(t);archive.capture([row()]);
 const damaged=fs.readFileSync(file,'utf8').replace('synthetic HTTP 403','synthetic HTTP 429');fs.writeFileSync(file,damaged);
 assert.throws(()=>archive.capture([]));assert.equal(fs.readFileSync(file,'utf8'),damaged);
});
test('real source compact/purge/flush chain keeps every original in independent segments',t=>{
 const fixture=archiveFixture(t),records=[row(now,{status:'✅ 网关已受理'}),row(now-15*86400000),row(now-16*86400000,{channel:'邮箱'})];
 const r=runtime(t,records,1,rows=>fixture.archive.capture(rows||r.memory));r.compact();r.purge(14);r.flush();
 assert.deepEqual(new Set(originals(fixture.archive).map(recordHash)),new Set(records.map(recordHash)));
 assert.equal(r.read('pushlog.json').length,1);assert.equal(r.read('durable/pushlog.json').length,1);
});
test('actual startup source archives both conflicting input payloads before live deduplication',t=>{
 const {archive,file}=archiveFixture(t),dir=path.dirname(file),durable=path.join(dir,'durable');fs.mkdirSync(durable);
 const a=row(),b={...a,error:'different durable original'};fs.writeFileSync(path.join(durable,'pushlog.json'),JSON.stringify([b]));
 archive.capture([a]);const memory=[a];
 const start=source.indexOf('// ④ 本地耐久化：把 durable/ 镜像副本合并回内存'),end=source.indexOf('// ⛔ hw 轮：启动链补跑一次流水压实',start);
 assert.ok(start>=0&&end>start);
 new Function('path','DURABLE_DIR','readJsonSafe','PUSH_LOG','mergePushLogs','archivePushLog','console',source.slice(start,end))
  (path,durable,f=>JSON.parse(fs.readFileSync(f,'utf8')),memory,mergePushLogs,rows=>archive.capture(rows),quiet);
 assert.deepEqual(memory,[a],'live projection retains existing payload priority');
 assert.deepEqual(originals(archive),[a,b],'both originals remain independently recoverable');
});
test('actual enqueue archives a burst before cap and keeps all memory when original retention fails',t=>{
 for(const fail of [false,true]){
  const fixture=archiveFixture(t),memory=[row(now-1000),row(now-2000)];
  const archive=records=>fail?false:fixture.archive.capture(records||memory);
  const push=new Function('PUSH_LOG','pushTitle','dataCapOf','archivePushLog','setTimeout','clearTimeout','pushLogFlush',
   'let _pushLogTimer=null;'+fn('pushLog')+';return pushLog')
   (memory,text=>text,()=>1,archive,()=>1,()=>{},()=>{});
  push('本地诊断·不外发','synthetic new record');
  assert.equal(memory.length,fail?3:1);
  if(!fail){const rows=originals(fixture.archive);assert.equal(rows.length,3);assert.ok(rows.some(r=>r.ts===now-2000));}
 }
});
test('identical original rows retain source multiplicity while mirror replay adds no attempts',t=>{
 const {file,archive}=archiveFixture(t),a=row();
 archive.capture([a,structuredClone(a)]);assert.deepEqual(originals(archive),[a,a]);
 archive.capture([a,a]);archive.capture([a]);assert.deepEqual(originals(archive),[a,a]);
 const restarted=createPushLogArchive(file);restarted.capture([a,a]);assert.deepEqual(originals(restarted),[a,a]);
 restarted.capture([a,a,a]);assert.deepEqual(originals(restarted),[a,a,a]);
 const items=restarted.read({limit:500}).events.flatMap(e=>e.records);
 assert.deepEqual(items.map(x=>x.occurrence),[1,2,3]);
 assert.ok(items.every(x=>x.recordHash===recordHash(a)));
});
