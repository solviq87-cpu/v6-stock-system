'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{createRequire}=require('node:module');
const budget=require('../src/server/worker-admission-budget');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const context=()=>{const requestAt=Date.now();return {root:'/unused-private-account',requestAt,day:aShareCalendarDate(requestAt),marketOpen:true,continuous:true,replica:false,quotes:{}};};
const busy=result=>result?.ok===false||result?.status==='busy';
function harness({mode='held',timeout=false,deferredStop=false}={}){
 const workers=[],modules=new Map();
 class Worker extends EventEmitter{
  constructor(file,options){
   super();if(mode==='start-failure')throw Error('/private/start-secret');
   this.file=file;this.options=options;workers.push(this);
   if(mode==='error')queueMicrotask(()=>this.emit('error',Error('/private/worker-secret')));
   if(mode==='exit')queueMicrotask(()=>this.emit('exit',1));
  }
  terminate(){
   if(deferredStop)return new Promise(resolve=>{this.confirmStop=()=>{this.emit('exit',0);resolve(0);};});
   this.emit('exit',0);return Promise.resolve(0);
  }
  unref(){}
 }
 function load(name){
  if(modules.has(name))return modules.get(name);
  const file=path.join(__dirname,'../src/server',name+'.js'),real=createRequire(file),module={exports:{}};
  const req=id=>id==='node:worker_threads'?{Worker,isMainThread:true}:real(id);req.resolve=real.resolve;
  new Function('module','exports','__filename','require','setTimeout','clearTimeout',fs.readFileSync(file,'utf8'))(
   module,module.exports,file,req,timeout?fn=>{setImmediate(fn);return {unref(){}};}:setTimeout,timeout?()=>{}:clearTimeout);
  modules.set(name,module.exports);return module.exports;
 }
 return {workers,load};
}
const calls=x=>[
 ()=>x.load('research-job').runResearchJob({priority:'critical'}),
 ()=>x.load('adaptive-research-job').runAdaptiveJob({}),
 ()=>x.load('research-workspace-job').runWorkspaceJob({action:'shortline',root:'/unused-private-archive'}),
 ()=>x.load('stock-observation-job').runStockObservationJob({symbol:'600000'},{action:'read'}),
 ()=>x.load('public-factor-job').runPublicFactorJob({}),
 ()=>x.load('linked-intelligence-job').runLinkedIntelligenceJob({}),
 ()=>x.load('learning-runtime-job').runLearningRuntimeJob({}),
 ()=>x.load('advanced-account-risk-job').runAdvancedAccountRiskJob(context())
];

test('different existing job wrappers share two background slots and keep risk independently available',async t=>{
 const x=harness(),jobs=calls(x),first=jobs[0](),second=jobs[1]();
 t.after(()=>{for(const worker of x.workers)worker.emit('message',{ok:true,status:'observed'});});
 assert.equal(x.workers.length,2);
 for(const run of jobs.slice(2,-1))assert.ok(busy(await run()));
 assert.equal(x.workers.length,2,'busy work never reaches a constructor');
 const risk=jobs.at(-1)();assert.equal(x.workers.length,3);
 assert.equal(x.workers.at(-1).options.resourceLimits.maxOldGenerationSizeMb,128);
 assert.equal(budget.stats().background.active,2);assert.equal(budget.stats().risk.active,1);
 for(const worker of x.workers)worker.emit('message',{ok:true,status:'observed'});
 await Promise.all([first,second,risk]);assert.equal(budget.stats().background.active,0);assert.equal(budget.stats().risk.active,0);
});

test('constructor failure, worker error, exit and original timeout release every existing wrapper',async()=>{
 for(const mode of ['start-failure','error','exit','timeout']){
  const x=harness({mode:mode==='timeout'?'held':mode,timeout:mode==='timeout'});
  for(const run of calls(x)){
   const result=await run();assert.equal(result.ok===true,false);
   assert.equal(budget.stats().background.active,0,mode);assert.equal(budget.stats().risk.active,0,mode);
   assert.doesNotMatch(JSON.stringify(result),/private\/|worker-secret|start-secret/);
  }
  const cache=x.load('decision-financial-cache').createDecisionFinancialCache({retryMs:1000,timeoutMs:10});
  try{
   cache.read(['600000']);
   for(let i=0;i<20&&cache.read(['600000']).validationByCode['600000'].status==='pending';i++)await tick();
   assert.equal(cache.read(['600000']).validationByCode['600000'].status,'error',mode);
  }finally{await cache.close();}
  assert.equal(budget.stats().background.active,0,mode);
 }
});

test('a successful result cannot return its slot before the worker has stopped',async()=>{
 const x=harness({deferredStop:true}),job=x.load('research-job').runResearchJob({}),other=budget.tryAcquire('research-workspace');
 assert.ok(other);let resolved=false;job.then(()=>{resolved=true;});
 x.workers[0].emit('message',{ok:true});await tick();
 assert.equal(resolved,false);assert.equal(budget.tryAcquire('public-factor'),null);
 x.workers[0].confirmStop();await job;
 const replacement=budget.tryAcquire('public-factor');assert.ok(replacement);
 x.workers[0].emit('exit',0);assert.equal(budget.stats().background.active,2);
 await replacement.stop();await other.stop();
});

test('workspace keeps its bounded local queue and authorization without reserving waiting workers',async t=>{
 const x=harness(),workspace=x.load('research-workspace-job'),held=budget.tryAcquire('research-workspace');assert.ok(held);
 const pending=[];t.after(async()=>{for(const worker of x.workers)worker.emit('message',{ok:true});await held.stop();});
 const request={action:'shortline',root:'/unused-a'},first=workspace.runWorkspaceJob(request);pending.push(first);
 assert.equal(workspace.runWorkspaceJob(request),first,'identical original reads coalesce');
 const second=workspace.runWorkspaceJob({action:'shortline',root:'/unused-b'});pending.push(second);
 const edit=workspace.runWorkspaceJob({action:'shortline',root:'/unused-a',input:{revision:1}},{authorize:()=>true});pending.push(edit);
 const denied=await workspace.runWorkspaceJob({action:'shortline',root:'/unused-c'});assert.ok(busy(denied));
 await tick();assert.equal(x.workers.length,1);assert.equal(budget.stats().background.active,2);
 for(let i=0;i<3;i++){
  for(let turn=0;turn<20&&!x.workers[i];turn++)await tick();
  assert.ok(x.workers[i]);x.workers[i].emit('message',{ok:true});await tick();
 }
 await Promise.all(pending);assert.equal(budget.stats().background.active,1);
 const count=x.workers.length;
 const unauthorized=await workspace.runWorkspaceJob({action:'intelligence-feedback'},{authorize:()=>false});
 assert.equal(unauthorized.httpStatus,403);assert.equal(x.workers.length,count);
 await held.stop();assert.equal(budget.stats().background.active,0);
});

test('busy admission preserves original private account bytes and creates no research artifacts',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-budget-private-')),file=path.join(root,'pool.json');
 const app=require('../src/core/paper-application-service').createPaperApplicationService({file});
 app.adoptLegacy({enabled:true,initial:1000,cash:1000,realized:0,positions:{},trades:[]});
 const original=fs.readFileSync(file),names=fs.readdirSync(root).sort();
 const held=[budget.tryAcquire('research-workspace'),budget.tryAcquire('research-workspace'),budget.tryAcquire('advanced-account-risk')];
 t.after(async()=>{for(const lease of held)await lease.stop();fs.rmSync(root,{recursive:true,force:true});});
 const x=harness();
 assert.ok(busy(await x.load('stock-observation-job').runStockObservationJob({symbol:'600000'},
  {workspaceRoot:path.join(root,'research'),observationRoot:path.join(root,'observations')})));
 assert.ok(busy(await x.load('research-workspace-job').runWorkspaceJob({action:'settings',root:path.join(root,'research'),input:{}})));
 assert.equal((await x.load('advanced-account-risk-job').runAdvancedAccountRiskJob({...context(),root})).status,'busy');
 const cache=x.load('decision-financial-cache').createDecisionFinancialCache({evidenceRoot:path.join(root,'evidence'),observationRoot:path.join(root,'observations')});
 try{
  cache.read(['600000']);for(let i=0;i<20&&cache.read(['600000']).validationByCode['600000'].status==='pending';i++)await tick();
  assert.equal(cache.read(['600000']).validationByCode['600000'].status,'error');
 }finally{await cache.close();}
 assert.equal(x.workers.length,0);assert.deepEqual(fs.readFileSync(file),original);
 assert.deepEqual(fs.readdirSync(root).sort(),names);assert.equal(app.read().account.cash,1000);
});

test('fund archive is one guarded write behind a read and never coalesces with another archive request',async t=>{
 const x=harness(),workspace=x.load('research-workspace-job');let authorized=true;
 t.after(()=>{for(const worker of x.workers)worker.emit('message',{ok:true});});
 const read=workspace.runWorkspaceJob({action:'shortline',root:'/unused-original-read'});
 await tick();assert.equal(x.workers.length,1);
 const payload={action:'fund-batch-archive',root:'/unused-original-funds',replica:false};
 const write=workspace.runWorkspaceJob(payload,{authorize:()=>authorized});
 const duplicate=workspace.runWorkspaceJob(payload,{authorize:()=>authorized});
 assert.notEqual(duplicate,write);assert.equal((await duplicate).code,'WORKSPACE_BUSY');
 authorized=false;x.workers[0].emit('message',{ok:true});await read;
 assert.equal((await write).httpStatus,403);assert.equal(x.workers.length,1,'revoked queued write cannot start a worker');
});

test('C24 archive and C26 observation read fan-outs run sequentially within each original worker lane',async t=>{
 const x=harness(),archive=x.load('research-workspace-job'),stock=x.load('stock-observation-job');
 t.after(()=>{for(const worker of x.workers)worker.emit('message',{ok:true});});
 for(const actions of [['view','shortline','evidence-workbench'],['status','read','read-public-sectors']]){
   const base=x.workers.length,workspace=actions[0]==='view';
   const read=(action,symbol='600000')=>workspace?
     archive.runWorkspaceJob({action,root:'/unused',query:{symbol}}):
     stock.runStockObservationJob({symbol},{action,workspaceRoot:'/unused'});
   const jobs=actions.map(a=>read(a));
   if(workspace)assert.equal(jobs[0],read(actions[0]));
   assert.equal((await read(actions[1],'600001')).code,'WORKSPACE_BUSY');
   for(const [i,action] of actions.entries()){
     await tick();
     assert.equal(x.workers.length,base+i+1);
     assert.equal(budget.stats().background.active,1);
     const worker=x.workers.at(-1);
     worker.emit('message',{ok:true,result:{action}});
     assert.equal((await jobs[i]).result.action,action);
   }
   assert.equal(budget.stats().background.active,0);
 }
});
test('C26 does not enqueue a capture behind a read and releases the lane after a failed read',async t=>{
 const x=harness(),stock=x.load('stock-observation-job');
 t.after(()=>{for(const worker of x.workers)worker.emit('message',{ok:true});});
 const first=stock.runStockObservationJob({},{action:'status'});
 const queued=stock.runStockObservationJob({symbol:'600000'},{action:'read'});
 const blocked=await stock.runStockObservationJob({},{action:'capture-public-sectors'},{authorize:()=>true});
 assert.equal(blocked.code,'WORKSPACE_BUSY');
 assert.equal(x.workers.length,1);
 x.workers[0].emit('error',Error('test'));
 assert.equal((await first).ok,false);
 await tick();
 assert.equal(x.workers.length,2);
 x.workers[1].emit('message',{ok:true});
 assert.equal((await queued).ok,true);
 assert.equal(budget.stats().background.active,0);
});
test('C26 drops pending and completed private reads if the authority changes before reply',async t=>{
 const x=harness(),stock=x.load('stock-observation-job');
 t.after(()=>{for(const worker of x.workers)worker.emit('message',{ok:true});});
 const current=stock.runStockObservationJob({},{action:'status'});
 const next=stock.runStockObservationJob({symbol:'600000'},{action:'read'});
 require('../src/research/shortline-notice-scheduler').revokeNoticeAuthority();
 x.workers[0].emit('message',{ok:true,result:{privateRecord:1}});
 for(const result of await Promise.all([current,next])){
   assert.equal(result.httpStatus,403);assert.equal(result.result,undefined);
 }
 assert.equal(x.workers.length,1);assert.equal(budget.stats().background.active,0);
});

test('archive reads skip abandoned waiters but preserve shared demand, exports and guarded writes',async()=>{
 const x=harness(),{runWorkspaceJob:run,waitingReads}=x.load('research-workspace-job');
 const view={action:'view',root:'/unused-cancel'},gone={connected:()=>false};
 const first=run({action:'shortline',root:'/unused-running'});
 let open=true;
 const abandoned=run(view,{connected:()=>open});
 assert.equal(waitingReads(),1);
 assert.equal(run(view,{connected:()=>open}),abandoned);assert.equal(waitingReads(),1);
 await tick();assert.equal(x.workers.length,1);open=false;
 x.workers[0].emit('message',{ok:true});await first;await tick();
 if(x.workers[1])x.workers[1].emit('message',{ok:true});
 assert.equal((await abandoned).code,'WORKSPACE_READ_ABANDONED');
 assert.equal(waitingReads(),0);
 assert.equal(x.workers.length,1);
 const shared=run(view,gone);
 assert.equal(run(view,{connected:()=>true}),shared);
 const finish=async task=>{
  const n=x.workers.length;await tick();assert.equal(x.workers.length,n+1);
  x.workers[n].emit('message',{ok:true});assert.equal((await task).ok,true);
 };
 await finish(shared);
 const internal=run(view,gone);assert.equal(run(view),internal);await finish(internal);
 await finish(run({...view,export:true},gone));
 await finish(run({...view,guardWorkspaceWrite:true},{...gone,authorize:()=>true}));
 for(const action of ['shortline','evidence-workbench','home-account-read','evolution']){
  assert.equal((await run({action},gone)).code,'WORKSPACE_READ_ABANDONED');
 }
});

test('home time budget expires only its own waiter, not a shared tab or a later write',async()=>{
 const x=harness(),jobs=x.load('research-workspace-job');
 const first=jobs.runWorkspaceJob({action:'view',root:'/unused-running'});
 await tick();
 const payload={action:'home-account-read',root:'/unused-home'};
 let expired;
 const result=jobs.readWorkspaceReceipt(payload,{active:()=>true,read:(p,options)=>{
  expired=options.connected;
  return jobs.runWorkspaceJob(p,options);
 }});
 const second=jobs.runWorkspaceJob(payload,{connected:()=>true});
 const timeout=await result;
 assert.equal(timeout.code,'WORKSPACE_HOME_TIMEOUT');
 assert.equal(expired(),false);
 assert.equal(x.workers.length,1);
 x.workers[0].emit('message',{ok:true});await first;await tick();
 assert.equal(x.workers.length,2);
 x.workers[1].emit('message',{ok:true,result:{revision:3}});
 assert.equal((await second).result.revision,3);
 const write=jobs.runWorkspaceJob({action:'evolution-preferences',input:{revision:3}},{authorize:()=>true});
 await tick();assert.equal(x.workers.length,3);
 x.workers[2].emit('message',{ok:true});assert.equal((await write).ok,true);
});

test('SYS31 waiting views take turns only after a worker exits and revoked readers never start',async t=>{
 const x=harness(),jobs=x.load('research-workspace-job');
 t.after(()=>{for(const worker of x.workers)worker.emit('message',{ok:true});});
 const gone=new Set(),fixed=Date.now();
 const get=limit=>{
  const active=()=>!gone.has(limit);
  return jobs.readWorkspaceReceipt({action:'view',root:'/unused-views',query:{limit},now:fixed,export:false},
   {active,read:value=>jobs.runWorkspaceJob(value,{connected:active})});
 };
 const requests=[1,2,3,4,5,6,7,8,9,10].map(get);
 await tick();
 assert.equal(x.workers.length,1);assert.equal(jobs.waitingReads(),1);
 assert.equal((await get(11)).code,'WORKSPACE_BUSY','waiting beyond eight remains bounded');
 const edit=jobs.runWorkspaceJob({action:'fund-batch-archive',root:'/unused'},{authorize:()=>true});
 assert.equal((await jobs.runWorkspaceJob({action:'fund-batch-archive',root:'/unused'},{authorize:()=>true})).code,'WORKSPACE_BUSY');
 gone.add(3);gone.add(6);
 const order=[1,2,'edit',4,5,7,8,9,10];
 for(const [i,key] of order.entries()){
  await tick();assert.equal(x.workers.length,i+1);
  assert.equal(budget.stats().background.active,1);
  const worker=x.workers.at(-1),data=worker.options.workerData;
  assert.ok(jobs.waitingReads()<=1);
  if(key==='edit')assert.equal(data.action,'fund-batch-archive');
  else{assert.equal(data.query.limit,key);assert.equal(data.now,fixed);}
  worker.emit('message',{ok:true,key});
 }
 assert.equal((await edit).key,'edit');
 const values=await Promise.all(requests);
 assert.deepEqual(values.map(r=>r.key??r.httpStatus),[1,2,403,4,5,403,7,8,9,10]);
 assert.equal(jobs.waitingReads(),0);assert.equal(budget.stats().background.active,0);
});
