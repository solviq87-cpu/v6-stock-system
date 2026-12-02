'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module');
const sourceFile=path.resolve(__dirname,'../learnall.js');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'learnall-passive-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const counters={mining:0,writes:0,failRename:false};
 const io=Object.create(fs);
 io.writeFileSync=(...args)=>{counters.writes++;return fs.writeFileSync(...args);};
 io.renameSync=(...args)=>{if(counters.failRename)throw Error('isolated rename failure');return fs.renameSync(...args);};
 const realRequire=createRequire(sourceFile),module={exports:{}};
 const source=fs.readFileSync(sourceFile,'utf8');
 assert.equal(source.split('function mineRules(db, opt) {').length,2);
 vm.runInNewContext(source.replace('function mineRules(db, opt) {','function mineRules(db, opt) { counters.mining++;'),{
  require:name=>name==='fs'?io:realRequire(name),module,exports:module.exports,__dirname:root,counters,
  console:{log(){},warn(){},error(){}},Date,Map,Set,Symbol,Buffer
 },{filename:sourceFile});
 const rows=Array.from({length:240},(_,i)=>{
  const close=10+i*.05;
  return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:close-.02,
   close,high:close+.1,low:close-.1,volume:100000+i*1000,amount:1000000+i*10000,pct:.5};
 });
 return {root,counters,io,api:module.exports,rows,
  input:n=>({'600000':{rows:rows.slice(0,n),limitPct:10,name:'isolated fixture'}})};
}
test('unchanged original samples neither mine nor write and preserve prediction inputs',t=>{
 const f=fixture(t),first=f.api.ingestAll(f.input(60));assert.ok(first.added>0);
 const bytes=fs.readFileSync(f.api.FILE),mining=f.counters.mining,writes=f.counters.writes;
 const before=f.api.load(),features=f.api.extractFeatures(f.rows,58,{code:'600000',limitPct:10});
 const prediction=f.api.predictML(features,before);
 const second=f.api.ingestAll(f.input(60));
 assert.equal(second.added,0);
 assert.equal(f.counters.mining,mining);assert.equal(f.counters.writes,writes);
 assert.equal(second.modelChanged,false);
 assert.deepEqual(fs.readFileSync(f.api.FILE),bytes);
 assert.deepEqual(f.api.predictML(features,f.api.load()),prediction);
 assert.equal(second.total,first.total);
});
test('new matured input still updates the original cube and model exactly once',t=>{
 const f=fixture(t),first=f.api.ingestAll(f.input(60)),mining=f.counters.mining;
 const next=f.api.ingestAll(f.input(61));
 assert.equal(next.added,1);assert.equal(next.total,first.total+1);assert.equal(next.modelChanged,true);
 assert.equal(f.counters.mining,mining+2);
 const stable=fs.readFileSync(f.api.FILE);f.api.ingestAll(f.input(61));assert.deepEqual(fs.readFileSync(f.api.FILE),stable);
});
test('positive-label rules and non-null predictions are reused without changing output',t=>{
 const f=fixture(t);
 for(let i=0;i<f.rows.length;i++){
  const close=10+i*.03+(i%7===0?1:0),row=f.rows[i];
  Object.assign(row,{close,open:close-.02,high:close+.1,low:close-.1});
  row.pct=i?(close/f.rows[i-1].close-1)*100:0;
 }
 f.api.ingestAll(f.input(220));
 const db=f.api.load(),features=f.api.extractFeatures(f.rows,218,{code:'600000',limitPct:10});
 const before=f.api.predictML(features,db);assert.notEqual(before,null);
 const bytes=fs.readFileSync(f.api.FILE),writes=f.counters.writes,mining=f.counters.mining;
 f.api.ingestAll(f.input(220));
 assert.deepEqual(f.api.predictML(features,f.api.load()),before);
 assert.deepEqual(fs.readFileSync(f.api.FILE),bytes);
 assert.equal(f.counters.writes,writes);assert.equal(f.counters.mining,mining);
});
test('legacy missing rules are repaired and persisted once, then become quiet',t=>{
 const f=fixture(t);f.api.ingestAll(f.input(60));
 const legacy=JSON.parse(fs.readFileSync(f.api.FILE));delete legacy.rules;
 fs.writeFileSync(f.api.FILE,JSON.stringify(legacy));
 const repaired=f.api.ingestAll(f.input(60));assert.equal(repaired.added,0);assert.equal(repaired.modelChanged,true);
 assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(f.api.FILE)).rules,'up3'),true);
 const writes=f.counters.writes,mining=f.counters.mining;f.api.ingestAll(f.input(60));
 assert.equal(f.counters.writes,writes);assert.equal(f.counters.mining,mining);
});
test('failed original model persistence cannot announce learning success',t=>{
 const f=fixture(t);f.api.ingestAll(f.input(60));const before=fs.readFileSync(f.api.FILE);
 f.counters.failRename=true;
 assert.throws(()=>f.api.ingestAll(f.input(61)),/保存|persist|write/i);
 assert.deepEqual(fs.readFileSync(f.api.FILE),before);
});
test('actual server ingest preserves inference cache when no model changed',async t=>{
 const f=fixture(t),server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const start=server.indexOf('async function runLearnallIngest() {'),end=server.indexOf('\n}',start);
 assert.ok(start>=0&&end>start);
 let refreshes=0;const cached=new Map([['original','inference']]);
 const sandbox={S:{klines:new Map([['600000',{rows:f.rows.slice(0,60)}]])},A:require('../analysis'),
  fs,path,KLINE_CACHE:path.join(f.root,'no-provider-cache'),SCAN_YIELD_EVERY:10,setImmediate,
  LEARNALL:f.api,LA_DB:null,laRefresh:()=>{refreshes++;sandbox.LA_DB=f.api.load();},_laCache:cached,console:{error(){}}};
 const ingest=vm.runInNewContext(server.slice(start,end+2)+'\nrunLearnallIngest',sandbox);
 await ingest();assert.equal(refreshes,1);
 const active=sandbox._laCache;active.set('same-version','retained');
 await ingest();assert.equal(refreshes,1);assert.equal(sandbox._laCache,active);
 assert.equal(active.get('same-version'),'retained');
 const oldTime=sandbox.LA_DB.updatedAt;f.api.ingestAll(f.input(61));
 const revised=JSON.parse(fs.readFileSync(f.api.FILE));revised.updatedAt=oldTime;
 fs.writeFileSync(f.api.FILE,JSON.stringify(revised));
 await ingest();assert.equal(refreshes,2);assert.notEqual(sandbox._laCache,active);
 assert.equal(sandbox.LA_DB.n,revised.n);
 const current=sandbox._laCache;await ingest();assert.equal(refreshes,2);assert.equal(sandbox._laCache,current);
});

test('actual inference reuse follows changed OHLCV, security, target and model rather than row count alone',t=>{
 const f=fixture(t);for(let i=0;i<f.rows.length;i++){
  const close=10+i*.03+(i%7===0?1:0);Object.assign(f.rows[i],{close,open:close-.02,high:close+.1,low:close-.1});
  f.rows[i].pct=i?(close/f.rows[i-1].close-1)*100:0;
 }
 f.api.ingestAll(f.input(220));
 const server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const take=name=>{const start=server.indexOf('function '+name+'('),end=server.indexOf('\n}',start);assert.ok(start>=0&&end>start);return server.slice(start,end+2);};
 let predictions=0,features=0,db=f.api.load();
 const learn=Object.create(f.api);learn.predictML=(...args)=>{predictions++;return f.api.predictML(...args);};
 learn.extractFeatures=(...args)=>{features++;return f.api.extractFeatures(...args);};
 const sandbox={LEARNALL:learn,A:require('../analysis'),laDb:()=>db,_laCache:new Map(),LA_CACHE_TTL:600000,Date,Map,require};
 const cached=vm.runInNewContext(take('laProb')+'\n'+take('laProbCached')+'\nlaProbCached',sandbox);
 const rows=f.rows.slice(0,220),first=cached('600000','原公司',rows,'up3');assert.notEqual(first,null);
 assert.deepEqual(cached('600000','原公司',rows,'up3'),first);assert.equal(predictions,1);assert.equal(features,1,'equivalent original input does not re-extract features');
 rows.at(-1).volume*=20;rows.at(-1).pct=8.5;
 const updated=cached('600000','原公司',rows,'up3');assert.equal(predictions,2);assert.equal(features,2,'changed original input extracts features only once');
 const direct=f.api.predictML(f.api.extractFeatures(rows,rows.length-1,{code:'600000',name:'原公司',limitPct:10}),db,'up3');
 assert.deepEqual(JSON.parse(JSON.stringify(updated)),JSON.parse(JSON.stringify(direct)));
 assert.notDeepEqual(JSON.parse(JSON.stringify(direct)),JSON.parse(JSON.stringify(first)),'same-date revisions actually change this model result');
 assert.deepEqual(cached('600000','更名公司',rows,'up3'),updated);
 assert.equal(predictions,3,'the original name parameter remains part of the complete input contract');
 cached('600001','更名公司',rows,'up3');assert.equal(predictions,4);
 cached('600000','ST公司',rows,'zt');assert.equal(predictions,5);
 const changed=JSON.parse(fs.readFileSync(f.api.FILE));changed.updatedAt++;
 fs.writeFileSync(f.api.FILE,JSON.stringify(changed));db=f.api.load();
 cached('600000','ST公司',rows,'zt');assert.equal(predictions,6);
 const key=[...sandbox._laCache.keys()].at(-1);
 sandbox._laCache.get(key).t=Date.now()+100000;
 cached('600000','ST公司',rows,'zt');assert.equal(predictions,7,'a future cache timestamp cannot revive an old result');
 sandbox._laCache.get(key).t=Date.now()-600000;
 cached('600000','ST公司',rows,'zt');assert.equal(predictions,8,'expired inference is recomputed');
});

test('protected original learning HTTP waits for completion and preserves the unchanged private model', {timeout:30000}, async()=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),service=await createFixture({count:2});
 try{
  const file=path.join(service.tmp,'learnall.json');
  const before=(await service.request('/api/push-log')).body.count;
  async function ingest(completed){
   const request=await service.request('/api/learnall-ingest','POST',{});
   assert.equal(request.body.pending,true,'HTTP acknowledgement is not completion');
   let log;
   for(let i=0;i<150;i++){
    log=(await service.request('/api/push-log')).body;
    if(log.count>=completed)break;
    await new Promise(resolve=>setTimeout(resolve,20));
   }
   assert.ok(log.count>=completed,'original asynchronous learning publishes its completion record');
   const status=(await service.request('/api/learnall-status')).body;
   assert.ok(status.n>0);return status;
  }
  const first=await ingest(before+1),bytes=fs.readFileSync(file);
  await new Promise(resolve=>setTimeout(resolve,10));
  const second=await ingest(before+2);
  assert.deepEqual(fs.readFileSync(file),bytes);assert.equal(second.n,first.n);assert.equal(second.updatedAt,first.updatedAt);
  const denied=await service.request('/api/learnall-ingest','POST',{},service.viewerToken);
  assert.equal(denied.body.ok,false);assert.equal(denied.body.locked,true);assert.equal(denied.body.readOnly,true);
  assert.deepEqual(fs.readFileSync(file),bytes);
  let snapshot;
  for(let i=0;i<250;i++){snapshot=(await service.request('/api/state')).body;if(snapshot.pushLogRevision?.revision>0)break;await new Promise(resolve=>setTimeout(resolve,20));}
  const revision=snapshot.learningRevision;assert.match(revision,/^[a-f0-9]{64}$/);
  assert.ok(snapshot.pushLogRevision.boot);assert.ok(Number.isInteger(snapshot.pushLogRevision.revision));
  assert.ok(snapshot.pushLogRevision.revision>0,'the original three-second coalesced journal save advances the passive read revision');
  assert.equal((await service.request('/api/state','GET',null,service.viewerToken)).body.pushLogRevision,undefined,'private journal revision is not in viewer projection');
  assert.equal((await service.request('/api/state','GET',null,service.viewerToken)).body.learningRevision,undefined,'private learning identity is not in viewer projection');
  assert.equal((await service.request('/api/push-log')).body.sentToday,0,'internal learning records are not external delivery');
 }finally{await service.close();}
});
