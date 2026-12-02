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
