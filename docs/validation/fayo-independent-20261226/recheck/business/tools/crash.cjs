'use strict';
// Only child processes created by this script receive SIGKILL. All state is disposable.
// The URL is a governor family selector only. The callback has no transport.
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process'),crypto=require('crypto'),assert=require('assert/strict');
const req=require('module').createRequire(path.resolve('server.js'));
const q=req('./src/core/stock-observation-queue'),obs=req('./src/core/stock-observation-store');
const {createPaperAccountLedger}=req('./src/core/paper-account-ledger');
const {createPaperTransactionCoordinator}=req('./src/core/paper-transaction-coordinator');
const {createMarketRequestGovernor}=req('./src/core/market-request-governor');
const src='../docs/validation/fayo-wb122-real-market-input-20261225.json',raw=fs.readFileSync(src);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const stocks=JSON.parse(raw).stocks.slice(0,2).map(s=>({...s,bars:s.bars.slice(-120).map(({date,open,high,low,close,volume,priceBasis})=>({date,open,high,low,close,volume,priceBasis}))}));
const clock=Date.parse('2026-12-25T16:03:00+08:00');
const selector='https://qt.gtimg.cn/q=sh600000',spacing=250;
const task=(symbol,i)=>({symbol,decisionAt:clock+i,trigger:'push-attempt'}); // original observation intent enum. No notification machinery.
const payload=[{orderId:'audit-buy',symbol:'600000',side:'buy',quantity:100},
 {orderId:'audit-buy',eventId:'audit-fill',quantity:100,price:10,fee:1},'2026-11-05'];
const report={sha:process.env.AUDIT_SHA,node:process.version,scope:'Single process interruption spanning a durable observation queue and paper transaction journal inside one governor callback. Two 120-bar historical slices. OHLC, volume and price basis projected into the observation input schema. Decision clocks, jobs and one paper transaction are synthetic. No provider, notification or broker transport. No physical power test.',src,sha256:hash(raw),stages:[]};
function paths(root){return Object.fromEntries(['account','journal','archive','queue','state','token'].map(k=>[k,path.join(root,k)]));}
function prepare(root){
 const {account,token}=paths(root),seed={schemaVersion:1,cash:10000,positions:{},events:[],eventHashes:{}};
 seed.fingerprint=hash(JSON.stringify({cash:seed.cash,positions:seed.positions,events:[]}));
 fs.writeFileSync(account,JSON.stringify(seed));fs.writeFileSync(token,'audit-isolated-input');
}
async function stage(next,root,stage){
 const {account,journal,archive,queue,state,token}=paths(root);
 assert.equal(path.dirname(root),os.tmpdir());assert.ok(path.basename(root).startsWith('fayo-observe-audit-'));
 assert.equal(fs.readFileSync(token,'utf8'),'audit-isolated-input');
 const ids=stocks.map(({symbol},i)=>{
  const job=q.enqueueStockObservation(queue,task(symbol,i));
  assert.equal(job.reused,next!=='interrupt');return job.id;
 });assert.equal(new Set(ids).size,2);
 const g=createMarketRequestGovernor({stateFile:state,sharedStarts:true,minIntervalMs:spacing,maxWaitMs:5000});
 const ledger=createPaperAccountLedger(account,{faultInjector(point){if(next==='interrupt'&&point===stage)process.kill(process.pid,'SIGKILL');}});
 const tx=createPaperTransactionCoordinator({ledger,journalDir:journal});
 const before=q.readStockObservationQueue(queue);
 const started=Date.now();
 const stats={next,ids,prior:before.counts,blocked:fs.existsSync(state+'.tencent.start.lock'),calls:0};
 if(next!=='interrupt'){
  assert.equal(before.counts.completed,next==='resume'?1:2);
  assert.equal(before.counts.pending,next==='resume'?1:0);
  stats.recovered=tx.recover().recoveredCount;assert.equal(stats.recovered,next==='resume'?1:0);
  const a=ledger.read();stats.fills=a.events.length;stats.cash=a.cash;
  assert.equal(a.events.length,1);assert.equal(a.cash,8999);
  assert.equal(tx.recover().recoveredCount,0);
  assert.equal(ledger.read().events.length,1);
 }
 const handle=()=>{
  stats.waitMs=Date.now()-started;stats.rearmed=g.measure(selector).rearmedStarts;
  return q.processStockObservationQueue(queue,{maxJobs:2,capture:async job=>{
   const i=ids.indexOf(job.id);assert.ok(i>=0);
   const stock=stocks[i],context={localHistoricalInputDigest:hash(raw)};
   stats.calls++;
   const observedAt=clock+i;
   let observation;try{observation=obs.retainStockObservation(archive,{stock,observedAt,context});}catch(e){console.error(e.message);throw e;}
   if(next==='interrupt'&&stats.calls===2)await g.run(selector,()=>tx.apply('txn-crash',...payload));
   assert.equal(observation.changed,next==='interrupt');
   return {status:'captured',observation,history:{provider:stock.provider,observedAt,rawHash:hash(raw)}};
  }});
 };
 if(next==='interrupt')await handle();else await g.run(selector,handle);
 const after=q.readStockObservationQueue(queue);
 if(next==='resume')assert.ok(stats.blocked&&stats.rearmed===1&&stats.waitMs>=spacing);
 if(next==='restart')assert.ok(!stats.blocked&&stats.rearmed===0);
 assert.ok(!fs.existsSync(state+'.tencent.start.lock'));
 stats.after=after.counts;stats.digests=[];
 assert.equal(after.counts.attempts,2);assert.equal(after.counts.completed,2);assert.equal(after.counts.pending,0);
 assert.equal(stats.calls,next==='resume'?1:0);
 for(const row of after.completed){
  const stock=stocks[ids.indexOf(row.id)],record=obs.readObservedStock(archive,stock.symbol,{provider:stock.provider,priceBasis:stock.priceBasis});
  assert.equal(record.revision,1);assert.equal(record.stock.bars.length,120);
  assert.equal(row.result.history.rawHash,hash(raw));assert.equal(row.result.observation.observationHash,record.observations[0].observationHash);
  stats.digests.push({symbol:stock.symbol,bars:record.stock.bars.length,revision:record.revision,digest:record.observations[0].observationHash});
 }
 process.stdout.write(JSON.stringify(stats));
}
if(process.argv.length>2)stage(...process.argv.slice(2)).catch(e=>{console.error(e.stack);process.exitCode=1});
else{
 for(const mode of ['before-write','during-write','after-commit']){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-observe-audit-'));
  try{
   prepare(dir);
   const run=phase=>cp.spawnSync(process.execPath,[__filename,phase,dir,mode],{encoding:'utf8',timeout:15000});
   const child=run('interrupt');assert.equal(child.signal,'SIGKILL',child.stderr);
   const killedAt=Date.now();
   const until=stage=>{const result=run(stage);assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
   const resumed=until('resume'),again=until('restart');
   assert.deepEqual(resumed.ids,again.ids);assert.deepEqual(resumed.digests,again.digests);
   report.stages.push({mode,signal:child.signal,killedAt,resumed,again});
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
 }
 console.log(JSON.stringify(report,null,2));
}
