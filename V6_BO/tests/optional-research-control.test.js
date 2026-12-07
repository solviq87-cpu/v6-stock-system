'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Worker}=require('node:worker_threads'),{once}=require('node:events');
const budget=require('../src/server/worker-admission-budget');
const {openUserConfigStore}=require('../src/server/user-config-store');
const {createOptionalResearchControl}=require('../src/server/optional-research-control');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const helper=require.resolve('../src/server/worker-admission-budget');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-optional-control-'));
 const file=path.join(root,'config.json');fs.writeFileSync(file,JSON.stringify({pushRole:'primary',favoriteWorkspaces:['risk']}),{mode:0o600});
 let store=openUserConfigStore(file,file),config=store.initial;
 const readConfiguration=()=>store.readVerifiedField('optionalResearchWorkers');
 const persistConfiguration=(value,expectedRevision)=>{
  const next={...config,optionalResearchWorkers:value};
  const revision=store.persist(next,expectedRevision);config={...next,userSettingsRevision:revision};
 };
 const create=()=>createOptionalResearchControl({readConfiguration,persistConfiguration});
 let control=create();
 t.after(()=>{budget.setOptionalPausedKinds([]);fs.chmodSync(root,0o700);fs.rmSync(root,{recursive:true,force:true});});
 return {root,file,get control(){return control;},get revision(){return store.verify();},
  restart(){store=openUserConfigStore(file,file);config=store.initial;control=create();return control;},
  change(action,kinds,requestId,reasonCode='operator',extra={}){
   return control.change({action,kinds,requestId,reasonCode},{expectedRevision:store.verify(),authorized:()=>true,...extra});
  }};
}
async function settled(control){
 for(let i=0;i<100&&control.view().inFlight;i++)await delay(5);
 assert.equal(control.view().inFlight,false,'native exit must complete the original drain');
 return control.view();
}
async function held(kind){
 const lease=budget.tryAcquire(kind);assert.ok(lease);
 const source=`const {parentPort,workerData}=require('node:worker_threads');const b=require(workerData.helper);
 parentPort.on('message',message=>{if(message==='probe'){const lease=b.tryAcquire('public-factor');
  parentPort.postMessage({accepted:Boolean(lease)});if(lease)lease.stop();}});parentPort.postMessage({ready:true});`;
 const worker=lease.watch(new Worker(source,{eval:true,...lease.options({helper})}));
 await once(worker,'message');return {lease,worker};
}

test('B15 durable pause drains real admitted workers and recovery only reopens optional admission',async t=>{
 const f=fixture(t),active=await held('public-factor'),risk=await held('advanced-account-risk');
 t.after(async()=>{await active.lease.stop();await risk.lease.stop();});
 const result=f.change('pause',['public-factor'],'pause-real-worker');
 assert.equal(result.status,'draining');assert.equal(result.activeSelected,1);
 assert.equal(budget.tryAcquire('public-factor'),null);assert.equal(budget.stats().risk.active,1);
 const reply=once(risk.worker,'message');risk.worker.postMessage('probe');
 assert.deepEqual((await reply)[0],{accepted:false},'inherited workers observe the same live pause');
 assert.equal(JSON.parse(fs.readFileSync(f.file)).optionalResearchWorkers.pending.requestId,'pause-real-worker');
 const readiness=buildSystemReadiness({now:Date.now(),worker:budget.stats()}).components.find(row=>row.id==='worker-budget');
 assert.deepEqual(readiness.runtimeOptionalAdmission.pausedKinds,['public-factor']);
 await active.lease.stop();assert.equal((await settled(f.control)).status,'paused');
 const saved=JSON.parse(fs.readFileSync(f.file));assert.equal(saved.optionalResearchWorkers.history[0].status,'paused');
 assert.equal(saved.favoriteWorkspaces[0],'risk');assert.equal(budget.stats().risk.active,1);
 const resumed=f.change('resume',['public-factor'],'resume-real-worker');
 assert.equal(resumed.status,'active');assert.equal(resumed.history.length,2);
 assert.equal(resumed.history[1].status,'resumed');assert.equal(resumed.riskReservationChanged,false);
 const next=budget.tryAcquire('public-factor');assert.ok(next);await next.stop();await risk.lease.stop();
});

test('B15 stale revisions, protected workers, unobserved failures and revoked editors cannot change stored admission',t=>{
 const f=fixture(t),before=fs.readFileSync(f.file);
 for(const [selection,options,reason]of [
  [['advanced-account-risk'],{},'operator'],[['stock-observation'],{},'operator'],
  [['research'],{expectedRevision:9},'operator'],[['research'],{authorized:()=>false},'operator'],
  [['learning-runtime'],{},'worker-failed'],[['learning-runtime'],{},'budget-exceeded']
 ])assert.throws(()=>f.change('pause',selection,'rejected-request',reason,options),/无效|变化|不允许/);
 assert.deepEqual(fs.readFileSync(f.file),before);assert.deepEqual(f.control.view().pausedKinds,[]);
 f.change('pause',['research'],'stable-replay-id');const revision=f.revision;
 assert.equal(f.change('pause',['research'],'stable-replay-id').replayed,true);assert.equal(f.revision,revision);
 assert.throws(()=>f.change('resume',['research'],'stable-replay-id'),/变化/);
});

test('B15 failed prepare leaves a visible conservative pause and a fresh durable recovery restores admission',t=>{
 const f=fixture(t),before=fs.readFileSync(f.file);fs.chmodSync(f.root,0o500);
 assert.throws(()=>f.change('pause',['research'],'failed-prepare-id'),/只读/);
 assert.deepEqual(fs.readFileSync(f.file),before);assert.equal(budget.tryAcquire('research'),null);
 assert.equal(f.control.view().problem,'prepare-not-confirmed');
 assert.equal(f.control.view().unconfirmedTransaction.requestId,'failed-prepare-id');
 fs.chmodSync(f.root,0o700);
 const recovery=f.change('resume',['research'],'recover-prepare-id');
 assert.equal(recovery.status,'active');assert.equal(recovery.history[1].beforePausedKinds[0],'research');
 assert.deepEqual(recovery.history.map(row=>row.status),['interrupted','resumed']);
 assert.equal(recovery.history[0].requestId,'failed-prepare-id');
 assert.equal(JSON.parse(fs.readFileSync(f.file)).optionalResearchWorkers.history[1].status,'resumed');
});

test('B15 failed completion survives a restart as paused and retains the interrupted transaction on recovery',async t=>{
 const f=fixture(t),active=await held('public-factor');t.after(()=>active.lease.stop());
 f.change('pause',['public-factor'],'prepare-before-restart');fs.chmodSync(f.root,0o500);
 await active.lease.stop();const failed=await settled(f.control);
 assert.equal(failed.problem,'completion-not-confirmed');assert.equal(budget.tryAcquire('public-factor'),null);
 fs.chmodSync(f.root,0o700);f.restart();assert.equal(f.control.view().status,'recovery-required');
 assert.equal(budget.tryAcquire('public-factor'),null);
 const result=f.change('resume',['public-factor'],'fresh-authorized-recovery');
 assert.equal(result.status,'active');assert.deepEqual(result.history.map(row=>row.status),['interrupted','resumed']);
 assert.equal(result.history[0].requestId,'prepare-before-restart');
});

test('B15 real worker faults and original job deadlines retain bounded evidence for isolated stop and recovery',async t=>{
 const f=fixture(t),lease=budget.tryAcquire('linked-intelligence');assert.ok(lease);
 const broken=lease.watch(new Worker("throw Error('fixture-private-secret')",{eval:true,...lease.options({})}));
 await new Promise(resolve=>broken.once('exit',resolve));
 const failed=f.change('pause',['linked-intelligence'],'pause-observed-failure','worker-failed');
 assert.equal(failed.status,'paused');assert.ok(failed.history.at(-1).observation[0].failures>=1);
 assert.doesNotMatch(JSON.stringify(failed),/fixture-private-secret/);
 f.change('resume',['linked-intelligence'],'resume-observed-failure');
 const result=await require('../src/server/research-job').runResearchJob({},{timeoutMs:1});
 assert.equal(result.ok,false);
 const timeout=f.change('pause',['research'],'pause-observed-timeout','budget-exceeded');
 assert.equal(timeout.status,'paused');assert.ok(timeout.history.at(-1).observation[0].timeouts>=1);
 f.change('resume',['research'],'resume-observed-timeout');
});

test('B15 malformed durable control isolates optional work without stopping core risk',t=>{
 const f=fixture(t),saved=JSON.parse(fs.readFileSync(f.file));
 fs.writeFileSync(f.file,JSON.stringify({...saved,optionalResearchWorkers:{schemaVersion:1,pausedKinds:['advanced-account-risk']}}));
 f.restart();assert.equal(f.control.view().status,'storage-unavailable');
 assert.deepEqual(f.control.view().pausedKinds,budget.optionalKinds);
 assert.equal(budget.tryAcquire('public-factor'),null);
 const risk=budget.tryAcquire('advanced-account-risk');assert.ok(risk);return risk.stop();
});

test('B15 durable recovery rejects disconnected completed and prepared transaction states',async t=>{
 for(const variant of ['completed','prepared']){
  const f=fixture(t);
  f.change('pause',['research'],'chain-start-pause');f.change('resume',['research'],'chain-start-resume');
  let active;
  if(variant==='prepared'){
   active=await held('public-factor');f.change('pause',['public-factor'],'chain-pending-pause');
  }
  const config=JSON.parse(fs.readFileSync(f.file)),state=config.optionalResearchWorkers;
  if(variant==='completed'){
   // Each entry is internally coherent, but the second starts from a state
   // that the first transaction never produced.
   state.history[1].beforePausedKinds=['learning-runtime'];state.history[1].afterPausedKinds=['learning-runtime'];
   state.pausedKinds=['learning-runtime'];
  }else{
   state.pending.beforePausedKinds=['learning-runtime'];state.pending.afterPausedKinds=['public-factor','learning-runtime'];
   state.pausedKinds=['public-factor','learning-runtime'];
  }
  fs.writeFileSync(f.file,JSON.stringify(config),{mode:0o600});
  if(active){await active.lease.stop();await settled(f.control);}
  f.restart();assert.equal(f.control.view().status,'storage-unavailable',variant);
  assert.deepEqual(f.control.view().pausedKinds,budget.optionalKinds,variant);
 }
});

test('B15 a revoked resume remains durably prepared and needs a new authorized recovery',t=>{
 const f=fixture(t);f.change('pause',['research'],'pause-before-revocation');let checks=0;
 const denied=f.change('resume',['research'],'revoked-during-resume','operator',{authorized:()=>++checks<=2});
 assert.equal(denied.problem,'completion-not-confirmed');assert.equal(budget.tryAcquire('research'),null);
 assert.equal(JSON.parse(fs.readFileSync(f.file)).optionalResearchWorkers.pending.action,'resume');
 const recovered=f.change('resume',['research'],'new-authorized-resume');
 assert.equal(recovered.status,'active');assert.deepEqual(recovered.history.map(row=>row.status),['paused','interrupted','resumed']);
});
