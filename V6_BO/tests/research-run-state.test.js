'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createRunState}=require('../src/server/research-run-state');

test('C30 does not report cancellation before actual worker exit and cannot cancel a replacement',async()=>{
 const runs=createRunState();
 let release;
 const drain=new Promise(resolve=>release=resolve);
 const receipt=runs.begin('owner',async()=>{receipt.stopping();await drain;receipt.finish(false,'cancelled');});
 const old=runs.read('owner');
 assert.equal(runs.read('other'),null);
 assert.equal(await runs.cancel('other',old.id),false);
 const pending=runs.cancel('owner',old.id);
 assert.equal(runs.read('owner').state,'stopping');
 assert.equal(await runs.cancel('owner',old.id),false);
 release();assert.equal(await pending,true);
 assert.equal(runs.read('owner').state,'cancelled');
 const next=runs.begin('owner',()=>assert.fail());
 assert.equal(await runs.cancel('owner',old.id),false);
 next.finish(false,'timeout');assert.equal(runs.read('owner').state,'timeout');
});

test('C30 actual isolated worker failures are observable only by their initiating editor',async t=>{
 const f=await createFixture({count:0});
 t.after(()=>f.close());
 for(const name of ['adaptive-market','complete-run']){
  const path='/api/research/'+name;
  const status=()=>f.request(path+'?job=status');
  assert.equal((await status()).body.result.run,null);
  assert.equal((await f.request(path,'POST',{})).body.ok,false);
  const result=await status(),run=result.body.result.run;
  assert.equal(run.state,'failed');assert.ok(run.finishedAt>=run.startedAt);
  assert.ok(!result.raw.includes(f.token));
  assert.equal((await f.request(path+'?job=status','GET',null,f.viewerToken)).status,403);
  assert.equal((await f.request(path+'?job=cancel','POST',{id:run.id})).body.ok,false);
  assert.equal((await status()).body.result.run.id,run.id);
 }
});

test('C30 cancels an actual in-flight worker and releases the original slot',async()=>{
 const job=require('../src/server/research-job');
 const pending=job.runResearchJob({},{owner:'isolated'});
 const {id}=job.readStatus('isolated');
 assert.equal(await job.cancel('isolated',id),true);
 assert.equal((await pending).ok,false);
 assert.equal(job.readStatus('isolated').state,'cancelled');
 await job.runResearchJob({},{owner:'isolated'});
 assert.equal(job.readStatus('isolated').state,'failed');
});

test('C23 missing implementation files do not become a transient archive failure or expose private paths',async t=>{
 const f=await createFixture({count:0});
 t.after(()=>f.close());
 const filename=require('node:path').join(f.tmp,'package-lock.json');
 require('node:fs').unlinkSync(filename);
 const r=await f.request('/api/research/evolution?symbol=000586');
 assert.equal(r.status,422);assert.equal(r.body.ok,false);
 assert.match(r.body.error,/诊断实现版本不可核验/);
 assert.ok(!r.raw.includes(f.tmp));
});
