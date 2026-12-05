'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Readable}=require('node:stream');
const {createMarketDataCenter,validateSourceUrl}=require('../src/core/market-data-center');
function dataset(n=40){return {source:'imported',provider:'research-test',datasetId:'sample-001',asOf:'2026-04-30',stocks:[{code:'000001',name:'样本',market:'main',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000};})}]};}
function response(x){const b=Buffer.from(typeof x==='string'?x:JSON.stringify(x));return {ok:true,status:200,headers:{get:k=>k==='content-type'?'application/json':String(b.length)},body:Readable.from([b])};}
function setup(t,impl){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-market-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const outputFile=path.join(dir,'history.json');const center=createMarketDataCenter({url:'https://data.example.org/a-share/history',outputFile,provider:'research-test',datasetId:'sample-001',fetchImpl:impl});return {center,outputFile};}
test('imported verified-shape history is saved atomically and unchanged import is idempotent',async t=>{let calls=0;const {center,outputFile}=setup(t,async()=>{calls++;return response(dataset());});const a=await center.sync();assert.equal(a.updated,true);assert.equal(fs.existsSync(outputFile),true);assert.equal((await center.sync()).updated,false);assert.equal(calls,2);assert.equal(center.status().updates,1);assert.equal(center.status().verifiedLive,false);});
test('append-only import accepts new bars and rejects historical rewrites without corrupting saved file',async t=>{let data=dataset();const {center,outputFile}=setup(t,async()=>response(data));await center.sync();data=dataset(42);assert.equal((await center.sync()).updated,true);const previous=fs.readFileSync(outputFile,'utf8');data=dataset(43);data.stocks[0].bars[2].close=12;const result=await center.sync();assert.match(result.error,/历史|OHLCV/);assert.equal(fs.readFileSync(outputFile,'utf8'),previous);assert.equal(center.status().updates,2);});
test('network errors, invalid provenance and malformed response never overwrite previous dataset',async t=>{let value=dataset();const {center,outputFile}=setup(t,async()=>{if(value instanceof Error)throw value;return response(value);});await center.sync();const saved=fs.readFileSync(outputFile,'utf8');value={...dataset(42),provider:'untrusted'};assert.match((await center.sync()).error,/来源/);value='{broken';assert.ok((await center.sync()).error);value=new Error('network down');assert.match((await center.sync()).error,/network down/);assert.equal(fs.readFileSync(outputFile,'utf8'),saved);});
test('large streaming response is rejected even without content-length',async t=>{const {center,outputFile}=setup(t,async()=>({ok:true,status:200,headers:{get:()=>null},body:Readable.from([Buffer.alloc(1024*1024),Buffer.alloc(1024*1024)])}));const result=await center.sync();assert.ok(result.error);assert.equal(fs.existsSync(outputFile),false);});
test('source address rejects insecure, credentialed, localhost and IP targets',()=>{for(const u of ['http://data.example.org/a','https://127.0.0.1/a','https://localhost/a','https://u:p@data.example.org/a','https://data.example.org:8443/a'])assert.throws(()=>validateSourceUrl(u));assert.match(validateSourceUrl('https://data.example.org/a'),/^https:/);});
test('feed can be consumed by the existing persistent paper account and research monitor',async t=>{const {center,outputFile}=setup(t,async()=>response(dataset(65)));assert.equal((await center.sync()).updated,true);const {buildSession}=require('../src/core/paper-session');const {dailyResearch}=require('../src/core/daily-research');const history=JSON.parse(fs.readFileSync(outputFile));const session=buildSession(history);assert.equal(session.session.revision,1);assert.ok(dailyResearch(session.session.history).rankings.length>0);});

test('future-dated imported snapshot is rejected without replacing prior good history',async t=>{
 let value=dataset();const {center,outputFile}=setup(t,async()=>response(value));
 assert.equal((await center.sync()).updated,true);const previous=fs.readFileSync(outputFile,'utf8');
 value={...dataset(),asOf:'2099-12-31'};
 assert.match((await center.sync()).error,/未来日期/);
 assert.equal(fs.readFileSync(outputFile,'utf8'),previous);
});

test('market import rejects unfinished same-day bars and accepts them only after the China-market close gate',async t=>{
 const current=dataset();current.asOf='2026-11-05';
 const bars=current.stocks[0].bars;bars[bars.length-1].date='2026-11-05';
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-close-import-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputFile=path.join(dir,'history.json');let now=Date.parse('2026-11-05T06:00:00Z');
 const center=createMarketDataCenter({url:'https://data.example.org/history',outputFile,provider:'research-test',datasetId:'sample-001',fetchImpl:async()=>response(current),clock:()=>now});
 assert.match((await center.sync()).error,/15:10/);
 assert.equal(fs.existsSync(outputFile),false);
 now=Date.parse('2026-11-05T07:11:00Z');
 assert.equal((await center.sync()).updated,true);
 assert.equal(center.status().verifiedLive,false);
});

test('market import rejects an invalid clock instead of accepting an unverified same-day bar',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-clock-import-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const center=createMarketDataCenter({url:'https://data.example.org/history',outputFile:path.join(dir,'history.json'),provider:'research-test',datasetId:'sample-001',fetchImpl:async()=>response(dataset()),clock:()=>NaN});
 assert.ok((await center.sync()).error);
});


// Intelligent Linkage 1.4: direct history imports share the original request
// authority; the pre-existing failover keeps its outer reservation.
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');
const governedFixture=()=>createMarketRequestGovernor({stateFile:null,minIntervalMs:0});
function governedCenter(t,governor,fetchImpl,extra={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-market-governed-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const outputFile=path.join(dir,'history.json');
 return {outputFile,center:createMarketDataCenter({url:'https://push2his.eastmoney.com/history',outputFile,provider:'research-test',datasetId:'sample-001',fetchImpl,requestGovernor:governor,...extra})};
}
function deferredGate(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
for(const status of [403,429])test('history HTTP '+status+' enters shared cooldown before retry or file write',async t=>{
 const governor=governedFixture();let calls=0,signal;
 const {center,outputFile}=governedCenter(t,governor,async(url,options)=>{
  calls++;signal=options.signal;return {ok:false,status,headers:{get:()=>null}};
 });
 const first=await center.sync(),second=await center.sync();
 assert.equal(first.code,'MARKET_RESTRICTED');assert.equal(first.restriction.httpStatus,status);
 assert.equal(second.code,'MARKET_RESTRICTED');assert.equal(second.restriction.resumeAt,first.restriction.resumeAt);
 assert.equal(calls,1);assert.equal(signal.aborted,true);assert.equal(fs.existsSync(outputFile),false);
 assert.equal(governor.state('https://push2.eastmoney.com/quote').restrictionStatus,status);
 assert.equal(await governor.run('https://qt.gtimg.cn/q=sh600000',()=>42),42);
});
test('shared history request holds reservation through streaming body completion',async t=>{
 const governor=governedFixture(),entered=deferredGate(),release=deferredGate();let firstCalls=0,secondCalls=0;
 const a=governedCenter(t,governor,async()=>{firstCalls++;return {
  ok:true,status:200,headers:{get:k=>k==='content-type'?'application/json':k==='content-length'?'99':null},
  body:(async function*(){entered.resolve();await release.promise;yield Buffer.from('{}');})()
 };});
 const b=governedCenter(t,governor,async()=>{secondCalls++;return {ok:false,status:500,headers:{get:()=>null}};});
 const p=a.center.sync();await entered.promise;
 const q=b.center.sync();
 try{assert.equal(firstCalls,1);assert.equal(secondCalls,0);assert.equal(governor.state('https://push2.eastmoney.com/quote').active,1);}
 finally{release.resolve();}
 assert.match((await p).error,/长度/);assert.match((await q).error,/HTTP 500/);
 assert.equal(secondCalls,1);assert.equal(governor.state('https://push2.eastmoney.com/quote').active,0);
 assert.equal(fs.existsSync(a.outputFile),false);assert.equal(fs.existsSync(b.outputFile),false);
});
test('history write authorization is rechecked when queued work actually dispatches',async t=>{
 const governor=governedFixture(),release=deferredGate();let authorized=true,calls=0;
 const occupied=governor.run('https://push2.eastmoney.com/quote',()=>release.promise);
 const {center,outputFile}=governedCenter(t,governor,async()=>{calls++;return response(dataset());},{canWrite:()=>authorized});
 const work=center.sync();authorized=false;release.resolve();await occupied;
 assert.match((await work).error,/只读/);assert.equal(calls,0);assert.equal(fs.existsSync(outputFile),false);
});
test('history source clock is rechecked before queued physical request starts',async t=>{
 const governor=governedFixture(),release=deferredGate();let now=Date.parse('2026-11-05T07:11:00Z'),calls=0;
 const occupied=governor.run('https://push2.eastmoney.com/quote',()=>release.promise);
 const {center,outputFile}=governedCenter(t,governor,async()=>{calls++;return response(dataset());},{clock:()=>now});
 const work=center.sync();now--;release.resolve();await occupied;
 assert.match((await work).error,/时钟/);assert.equal(calls,0);assert.equal(fs.existsSync(outputFile),false);
});
test('governed successful import retains original receipt and historical-only authority',async t=>{
 const governor=governedFixture(),{center,outputFile}=governedCenter(t,governor,async()=>response(dataset()));
 const result=await center.sync();
 assert.equal(result.updated,true);assert.equal(fs.existsSync(outputFile),true);
 assert.equal(result.evidence.status,'admitted');assert.equal(center.status().verifiedLive,false);assert.equal(center.status().canTrade,false);
});
test('invalid history CLI intervals cannot instantiate client or send first request',()=>{
 const vm=require('node:vm'),source=fs.readFileSync(path.join(__dirname,'../scripts/market-data-sync.js'),'utf8');
 for(const value of ['1','-1','NaN','Infinity','60000.5','2147483648']){
  let instances=0,requests=0,timers=0,exitCode=null;
  const exit=Error('fixture exit');
  const p={argv:['node','script','https://data.example.org/history','history.json','research-test','sample-001'],env:{V6_MARKET_SYNC_INTERVAL_MS:value},
   exit(code){exitCode=code;throw exit;}};
  assert.throws(()=>vm.runInNewContext('(function(){\n'+source.replace(/^#![^\n]*\n/,'')+'\n})()',{process:p,console:{error(){},log(){}},require(){return {createMarketDataCenter(){instances++;return {sync(){requests++;},status(){return {};}};}};},setInterval(){timers++;}}),e=>e===exit);
  assert.equal(exitCode,2);assert.equal(instances,0);assert.equal(requests,0);assert.equal(timers,0);
 }
});
