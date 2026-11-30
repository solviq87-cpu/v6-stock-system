'use strict';
// Bounded independent combinations of original functions; no production files or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{Module,createRequire}=require('node:module');
const app=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const requireApp=createRequire(path.join(app,'server.js'));
const testFile=path.join(app,'tests/assistant-web-notices.test.js'),testSource=fs.readFileSync(testFile,'utf8');
const cut=testSource.indexOf('\nfor(const [label,preferences] of');
const frontStart=testSource.indexOf('function browserHarness(f){'),frontEnd=testSource.indexOf('\nfor(const risk of',frontStart);
assert.ok(cut>0&&frontStart>cut&&frontEnd>frontStart);
const support=new Module(testFile,module);support.filename=testFile;support.paths=Module._nodeModulePaths(path.dirname(testFile));
support._compile(testSource.slice(0,cut)+'\n'+testSource.slice(frontStart,frontEnd)+
 '\nmodule.exports={fixture,prefs,addRisk,writeResearch,readView,browserHarness};',testFile);
const {fixture,prefs,addRisk,writeResearch,readView,browserHarness}=support.exports;
const {runWorkspaceJob}=requireApp('./src/server/research-workspace-job');
const scheduler=requireApp('./src/research/shortline-notice-scheduler');
const manifest=JSON.parse(fs.readFileSync(path.resolve(app,'../../validation/assistant-web-notices/p28-verification.json'),'utf8'));
const repo=path.dirname(app),hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sourceBefore=manifest.files.map(row=>({file:row.file,expected:row.sha256,actual:hash(path.join(repo,row.file))}));
assert.ok(sourceBefore.every(row=>row.expected===row.actual),'frozen author source hashes must match');
const trace=path.join(path.dirname(out),'web-notices-independent-transport.jsonl');fs.writeFileSync(trace,'');
process.env.FAYO_INDEPENDENT_TRACE=trace;
const cleanups=[],t={after:callback=>cleanups.push(callback)};
const cases=[];
const traces=name=>fs.readFileSync(trace,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).filter(row=>row.case===name);
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const bindWorker=(f,barrier)=>{
 f.run=async payload=>{f.jobs.push(payload);const result=await runWorkspaceJob({...payload,...(barrier?{__independentReviewBarrier:barrier}:{})});
  assert.equal(result.ok,true,JSON.stringify(result));return result;};
};
(async()=>{
 try{
  {
   const name='actual-worker-two-devices-config-off-on';process.env.FAYO_INDEPENDENT_CASE=name;process.env.FAYO_INDEPENDENT_STATUS='201';
   const f=fixture(t,prefs({}));f.add(1);f.add(2);writeResearch(f.root,f.state);
   const gate=new Int32Array(new SharedArrayBuffer(4));bindWorker(f,gate.buffer);
   const epoch=scheduler.noticeAuthorityVersion(),running=f.tick();
   const deadline=Date.now()+10000;while(Atomics.load(gate,0)!==1&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
   assert.equal(Atomics.load(gate,0),1,'first actual worker transport must reach the barrier');
   const p=f.jobs[0],primary=new Int32Array(p.primaryFlag),review=new Int32Array(p.reviewFlag);
   assert.equal(Atomics.load(primary,0),1);assert.equal(Atomics.load(review,0),1);
   f.save({investmentAssistant:prefs({enabled:false})});f.save({investmentAssistant:prefs({})});
   const revocation={revision:f.store.verify(),primary:Atomics.load(primary,0),review:Atomics.load(review,0),authorityEpochUnchanged:scheduler.noticeAuthorityVersion()===epoch};
   assert.deepEqual(revocation,{revision:2,primary:1,review:0,authorityEpochUnchanged:true});
   Atomics.store(gate,0,2);Atomics.notify(gate,0);await running;
   const events=traces(name),ledger=f.ledger(),view=await readView(f);
   assert.equal(events.length,1);assert.equal(events[0].worker,true);assert.equal(events[0].bodyBytes,0);
   assert.equal(ledger.devices[1].pending,undefined);assert.equal(ledger.notices.length,1);
   assert.equal(view.status,200);assert.equal(view.body.result.notices[0].muted,true);
   cases.push({name,passed:true,actualWorkers:f.jobs.length,isolatedTransportRequests:events.length,revocation,
    secondDevicePendingCleared:true,inboxCount:ledger.notices.length,finalReviewMuted:true});
  }
  {
   const name='actual-worker-cross-tick-aba-risk-and-foreground';process.env.FAYO_INDEPENDENT_CASE=name;process.env.FAYO_INDEPENDENT_STATUS='502';
   const f=fixture(t,prefs({}));addRisk(f);f.add();writeResearch(f.root,f.state);bindWorker(f);
   // Keep the original frontend page open before generation. No poll is made
   // until after the off/on sequence, so both stored notices are fresh to it.
   const browser=browserHarness(f);await browser.enable();const stop=browser.start();cleanups.push(stop);await turn();
   await f.tick();const before=f.ledger().devices[0].pending;
   assert.deepEqual(before.types,['review','risk']);assert.equal(before.attempts,1);assert.equal(before.reviewAuthority.revision,0);
   f.save({investmentAssistant:prefs({enabled:false})});f.save({investmentAssistant:prefs({})});
   f.now+=60000;process.env.FAYO_INDEPENDENT_STATUS='201';await f.tick();
   const events=traces(name);assert.equal(events.length,2);assert.deepEqual(events[1].pendingTypes,[['risk']]);
   assert.equal(events[1].primary,1);assert.equal(events[1].review,1);
   const ledger=f.ledger(),view=await readView(f);assert.equal(ledger.devices[0].pending,undefined);
   assert.equal(ledger.notices.length,2);assert.equal(view.body.result.notices.find(n=>n.type==='review').muted,true);
   assert.equal(view.body.result.notices.find(n=>n.type==='risk').muted,false);
   await browser.poll();assert.equal(browser.notifications.length,1);assert.equal(browser.banners.length,1);assert.match(browser.notifications[0],/1 条/);
   await browser.poll();assert.equal(browser.notifications.length,1);assert.equal(browser.banners.length,1);
   cases.push({name,passed:true,actualWorkers:f.jobs.length,isolatedTransportRequests:events.length,
    initialPendingTypes:before.types,retryPendingTypes:events[1].pendingTypes[0],revision:f.store.verify(),inboxCount:ledger.notices.length,
    ordinaryReviewMuted:true,riskMuted:false,foregroundNotifications:browser.notifications.length,systemBanners:browser.banners.length,
    duplicatePollAddedNotifications:false});
  }
  const sourceAfter=manifest.files.map(row=>({file:row.file,sha256:hash(path.join(repo,row.file))}));
  assert.ok(sourceAfter.every((row,i)=>row.sha256===sourceBefore[i].actual),'probe must not change frozen source');
  fs.writeFileSync(out,JSON.stringify({status:'passed',cases,trace,sourceBefore,sourceAfter,
   actualExecution:'Original scheduler + original runWorkspaceJob worker + store + notice ledger; original config writer/CAS; actual shortlineHttp function with isolated read job and unchanged frontend polling in isolated DOM.',
   isolation:'No production data. Synthetic temporary private files and endpoints. Every network API replaced by a test transport; no new full server or background services started.',
   fixtureReuse:'Only support definitions before first registered test and original browserHarness are loaded from author test file. None of its tests are registered or rerun.'},null,2)+'\n');
  process.stdout.write(JSON.stringify({status:'passed',cases:cases.length,actualWorkers:cases.reduce((n,row)=>n+row.actualWorkers,0),out})+'\n');
 }catch(error){
  fs.writeFileSync(out,JSON.stringify({status:'failed',cases,error:error.stack,trace,sourceBefore},null,2)+'\n');
  process.stderr.write(error.stack+'\n');process.exitCode=1;
 }finally{for(const cleanup of cleanups.reverse())try{cleanup();}catch{}}
})();
