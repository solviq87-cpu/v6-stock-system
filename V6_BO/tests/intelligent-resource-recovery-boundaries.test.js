'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');
const {readBoundedJsonEvidence}=require('../src/core/bounded-evidence-json');
const {createAdaptiveAdmission}=require('../src/server/worker-admission-budget');
const {buildEvidenceGapLedger}=require('../src/core/evidence-gap-ledger');
const Q=require('../src/core/stock-observation-queue');
const {createStockObservationMonitor}=require('../src/core/stock-observation-monitor');
test('a consumer cannot alter another consumer or retained source receipt',async()=>{
 let calls=0;const read=createMarketSourceCadence(()=>100),go=()=>read('source','s',1000,()=>++calls);
 const [a,b]=await Promise.all([go(),go()]);a.status='bad';a.finishedAt=999;assert.equal(b.status,'fulfilled');b.value=100;
 const c=await go();assert.equal(c.status,'fulfilled');assert.equal(c.finishedAt,100);assert.equal(c.value,1);assert.equal(calls,1);
});
test('bounded cadence does not evict an existing provider or accept oversized identities',async()=>{
 let calls=0;const read=createMarketSourceCadence(()=>100);
 for(let i=0;i<1024;i++)assert.equal((await read('p'+i,'s',1000,()=>++calls)).status,'fulfilled');
 assert.equal((await read('overflow','s',1000,()=>++calls)).status,'rejected');
 assert.equal((await read('p0','s',1000,()=>++calls)).value,1);
 for(const [key,session] of [['x'.repeat(161),'s'],['x','s'.repeat(161)]])assert.equal((await read(key,session,1000,()=>++calls)).status,'rejected');
 assert.equal(calls,1024);
});
test('exceptional resource sample fields fail closed and are observed once',()=>{
 let reads=0;const a=createAdaptiveAdmission({monotonic:()=>1,sample:()=>({get logicalCpus(){return ++reads===1?4:0;},availableBytes:1024**3})});
 assert.equal(a.update().sample.logicalCpus,4);assert.equal(reads,1);
 const b=createAdaptiveAdmission({monotonic:()=>1,sample:()=>({get logicalCpus(){throw Error('fixture');}})});
 assert.equal(b.update().mode,'limited');assert.equal(b.view().status,'not-observed');
});
test('initial adaptive admission reaches actual nested workers before a background reservation',()=>{
 const helper=require.resolve('../src/server/worker-admission-budget');
 const child="const {parentPort,workerData}=require('node:worker_threads');const b=require(workerData.helper);const first=b.tryAcquire('research');const second=b.tryAcquire('research');parentPort.postMessage({first:!!first,second:!!second,risk:b.stats().risk.active,mode:b.stats().adaptiveAdmission.mode});if(first)first.stop();";
 const script="const assert=require('node:assert/strict'),os=require('node:os'),{Worker}=require('node:worker_threads'),{once}=require('node:events');"+
 "os.availableParallelism=()=>4;os.freemem=()=>256*1024**2;process.availableMemory=()=>256*1024**2;const b=require("+JSON.stringify(helper)+");assert.equal(b.stats().adaptiveAdmission.mode,'limited');"+
 "(async()=>{const a=b.tryAcquire('advanced-account-risk');assert.ok(a);const w=a.watch(new Worker("+JSON.stringify(child)+",{eval:true,...a.options({helper:"+JSON.stringify(helper)+"})}));const [x]=await once(w,'message');assert.deepEqual(x,{first:true,second:false,risk:1,mode:'limited'});await a.stop();assert.equal(b.stats().risk.active,0);assert.equal(b.stats().background.active,0);})().catch(e=>{console.error(e);process.exitCode=1;});";
 const r=spawnSync(process.execPath,['-e',script],{env:{...process.env,V6_ADAPTIVE_WORKER_BUDGET:'1'},encoding:'utf8',timeout:10000});assert.equal(r.status,0,r.stderr);
});
function temp(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-governance-b16-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('strict private mode is opt-in and public web roots and null bytes are refused',t=>{
 const dir=temp(t),file=path.join(dir,'a.json');fs.writeFileSync(file,'{"n":0}',{mode:0o644});fs.chmodSync(file,0o644);
 const opts={maxBytes:64,requireMode600:true};assert.throws(()=>readBoundedJsonEvidence(file,opts),/0600/);
 assert.equal(readBoundedJsonEvidence(file,{maxBytes:64}).data.n,0);fs.chmodSync(file,0o600);assert.equal(readBoundedJsonEvidence(file,opts).data.n,0);
 for(const name of ['public','WWW','htdocs']){const d=path.join(dir,name);fs.mkdirSync(d);const p=path.join(d,'x.json');fs.writeFileSync(p,'{}',{mode:0o600});assert.throws(()=>readBoundedJsonEvidence(p,{maxBytes:64,rejectPublic:true}),/公开目录/);}
 assert.throws(()=>readBoundedJsonEvidence(dir+'\0x',{maxBytes:64}),/本地私有/);
});
test('strict file descriptor still rejects invalid UTF-8 and symbolic links',t=>{
 const d=temp(t),p=path.join(d,'x.json'),q=path.join(d,'y.json');fs.writeFileSync(p,Buffer.from([0xff]),{mode:0o600});
 assert.throws(()=>readBoundedJsonEvidence(p,{maxBytes:64,requireMode600:true}),/UTF-8/);fs.symlinkSync(p,q);
 assert.throws(()=>readBoundedJsonEvidence(q,{maxBytes:64,requireMode600:true}),/符号链接/);
});
test('contradictory normal and external-ready receipts remain evidence gaps',()=>{
 const r=buildEvidenceGapLedger({components:[{id:'quotes',status:'normal',reasonCodes:['QUOTE_SOURCE_CONFLICT']},{id:'task',status:'normal',missing:['unknown']},{id:'ok',status:'normal',reasonCodes:['OBSERVED']}],dependencies:[{id:'external',ready:true,missing:['unverified']}],asOf:100});
 assert.equal(r.observedNormal,1);assert.equal(r.externalReady,0);assert.equal(r.gapCount,4);assert.equal(r.counts.conflict,3);assert.equal(r.productionCertified,false);
});
const good={status:'captured',observation:{revision:1,observationHash:'d'.repeat(64)},history:{provider:'tencent',rawHash:'e'.repeat(64)}};
function queue(t){const root=temp(t),at=Date.now()-1000;const r=Q.enqueueStockObservation(root,{symbol:'600001',decisionAt:at,trigger:'push-attempt'});assert.equal(r.queued,true);return {root,at:Date.now()+1000};}
test('initial queue clock regression does not dispatch and leaves the intent pending',async t=>{
 const {root,at}=queue(t);let reads=0,calls=0;const r=await Q.processStockObservationQueue(root,{now:()=>reads++===0?at:at-1,capture:async()=>{calls++;return good;}});
 assert.equal(r.status,'paused-clock');assert.equal(calls,0);assert.equal(Q.readStockObservationQueue(root,{now:at}).counts.attempts,0);
});
test('capture completion with regressed clock does not append a successful or failed attempt and can resume',async t=>{
 const {root,at}=queue(t);let now=at;
 for(const reject of [false,true]){
  const r=await Q.processStockObservationQueue(root,{now:()=>now,capture:async()=>{now--;if(reject)throw Error('fixture');return good;}});
  assert.equal(r.status,'paused-clock');assert.equal(Q.readStockObservationQueue(root,{now:at}).counts.attempts,0);now=at;
 }
 const r=await Q.processStockObservationQueue(root,{now:()=>at,capture:async()=>good});assert.equal(r.processed,1);
 assert.equal(Q.readStockObservationQueue(root,{now:at}).counts.completed,1);
});
test('a clock regression during result projection is not a successful receipt',async t=>{
 const {root,at}=queue(t);let now=at;const result={...good};Object.defineProperty(result,'status',{get(){now--;return 'captured';}});
 const r=await Q.processStockObservationQueue(root,{now:()=>now,capture:async()=>result});assert.equal(r.status,'paused-clock');
 assert.equal(Q.readStockObservationQueue(root,{now:at}).counts.attempts,0);
});
test('queue private reader rejects weakened permissions and malformed UTF8',t=>{
 const {root,at}=queue(t),p=path.join(root,'intents','000001.json');const bytes=fs.readFileSync(p);
 fs.chmodSync(p,0o644);assert.throws(()=>Q.readStockObservationQueue(root,{now:at}));fs.chmodSync(p,0o600);
 fs.writeFileSync(p,Buffer.from([0xff]));assert.throws(()=>Q.readStockObservationQueue(root,{now:at}));fs.writeFileSync(p,bytes);
 assert.equal(Q.readStockObservationQueue(root,{now:at}).counts.pending,1);
});
test('monitor does not enter downstream followup or daily queue on paused clock',async t=>{
 const {root,at}=queue(t);let reads=0,calls=0;
 const monitor=createStockObservationMonitor({queueRoot:root,jobOptions:{},intervalMs:60000},{now:()=>reads++===0?at:at-1,isPrimary:()=>true,capture:async()=>{calls++;return good;}});
 const r=await monitor.runOnce();assert.equal(r.status,'paused-clock');assert.equal(calls,0);
 assert.equal(monitor.status({lifecycleOnly:true}).last.status,'paused-clock');assert.equal(Q.readStockObservationQueue(root,{now:at}).counts.attempts,0);
});


test('B44 malformed component evidence cannot become a normal readiness receipt',()=>{
 for(const patch of [{missing:'unknown'},{missing:null},{reasonCodes:'OBSERVED'},{reasonCodes:['OBSERVED',null]},{reasonCodes:Array(1)}]){
  const r=buildEvidenceGapLedger({components:[{id:'quotes',status:'normal',...patch}],dependencies:[],asOf:100});
  assert.equal(r.observedNormal,0);assert.equal(r.gapCount,1);
  assert.equal(r.rows[0].reasonCode,'NORMAL_RECEIPT_CONFLICT');assert.equal(r.rows[0].dispatchAllowed,false);
 }
 const good=buildEvidenceGapLedger({components:[{id:'quotes',status:'normal',missing:[],reasonCodes:['OBSERVED']}],dependencies:[],asOf:100});
 assert.equal(good.observedNormal,1);
});

test('B44 an external-ready flag cannot hide malformed or nonempty missing evidence',()=>{
 for(const missing of ['unverified',null,[null],Array(1),['unverified']]){
  const r=buildEvidenceGapLedger({components:[],dependencies:[{id:'external',ready:true,missing}],asOf:100});
  assert.equal(r.externalReady,0);assert.equal(r.rows[0].kind,'external-acceptance');
  assert.equal(r.productionCertified,false);
 }
 const good=buildEvidenceGapLedger({components:[],dependencies:[{id:'external',ready:true,missing:[]}],asOf:100});
 assert.equal(good.externalReady,1);assert.equal(good.productionCertified,false);
});
