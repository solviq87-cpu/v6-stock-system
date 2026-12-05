'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');

// Execute the actual wrapper in a child process so the pre-fix rejected
// finish promise is evidence, rather than an uncaught rejection in the runner.
function observe({writeFails=true,deferredStop=false}={}){
 const filename=path.resolve(__dirname,'../src/server/stock-observation-job.js');
 const script=`
  const fs=require('node:fs'),{EventEmitter}=require('node:events'),{createRequire}=require('node:module');
  const filename=${JSON.stringify(filename)},real=createRequire(filename),mod={exports:{}},errors=[],workers=[];
  let activeLeases=0,diagnosticWrites=0,stopCalls=0,diagnosticFails=${JSON.stringify(writeFails)},deferredStop=${JSON.stringify(deferredStop)};
  process.on('unhandledRejection',e=>errors.push(e.message));
  class Worker extends EventEmitter{constructor(file,options){super();workers.push(this);} }
  const budget={tryAcquire:()=>{activeLeases++;let released=false;return {
   options:workerData=>({workerData}),watch:worker=>worker,
   stop:()=>{stopCalls++;return new Promise(resolve=>{const stop=()=>{if(!released){released=true;activeLeases--;}resolve(true);};
    if(deferredStop)workers.at(-1).confirmStop=stop;else stop();});}
  };}};
  const req=id=>id==='node:worker_threads'?{Worker,isMainThread:true}:id==='./worker-admission-budget'?budget:
   id==='../core/research-workspace'?{saveDiagnostic:()=>{diagnosticWrites++;if(diagnosticFails)throw Error('/private/token-disk-full');return 'diagnostic-safe-id';}}:real(id);
  new Function('require','module','exports','__filename',fs.readFileSync(filename,'utf8'))(req,mod,mod.exports,filename);
  const tick=()=>new Promise(setImmediate),wait=()=>new Promise(r=>setTimeout(r,60)),authority={authorize:()=>true};
  (async()=>{
   let firstResult=null,firstResolved=0;
   const first=mod.exports.runStockObservationJob({symbol:'600000'},{workspaceRoot:'/synthetic/private',jobGroup:'automatic'},authority)
    .then(value=>{firstResult=value;firstResolved++;});
   workers[0].emit('error',Error('/private/source-failure'));
   await tick();
   let beforeStop=null;
   if(deferredStop){
    beforeStop={resolved:firstResolved,activeLeases,second:await mod.exports.runStockObservationJob({symbol:'600000'},{action:'read',jobGroup:'automatic'},authority)};
    workers[0].confirmStop();
   }
   await wait();
   diagnosticFails=false;deferredStop=false;
   let secondResult=null;
   const second=mod.exports.runStockObservationJob({symbol:'600001'},{action:'read',jobGroup:'automatic'},authority).then(value=>{secondResult=value;});
   await tick();
   if(workers.length>1){
    workers[0].emit('message',{ok:true,lateOldWorker:true});
    workers[0].emit('exit',1);
    await tick();
    workers[1].emit('message',{ok:true,actualNewWorker:true});
   }
   await Promise.race([Promise.all([first,second]),wait()]);
   console.log(JSON.stringify({firstResult,firstResolved,secondResult,errors,activeLeases,diagnosticWrites,stopCalls,workerCount:workers.length,beforeStop}));
  })().catch(e=>{console.error(e);process.exitCode=1;});
 `;
 const child=spawnSync(process.execPath,['-e',script],{encoding:'utf8',timeout:5000});
 assert.equal(child.status,0,child.stderr);
 return JSON.parse(child.stdout.trim());
}
test('cloud stock worker unexpected diagnostic writer exception preserves its original failure and permits the next job',()=>{
 const result=observe();
 assert.ok(result.firstResult,'the original failure must settle even when diagnostics cannot be saved');
 assert.equal(result.firstResult.ok,false);assert.equal(result.firstResult.diagnosticStatus,'unavailable');
 assert.equal(result.firstResolved,1);assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.secondResult,{ok:true,actualNewWorker:true});
 assert.equal(result.workerCount,2);assert.equal(result.activeLeases,0);assert.equal(result.stopCalls,2);
 assert.doesNotMatch(JSON.stringify(result),/private\/|token-disk-full|source-failure/);
});
test('cloud stock worker waits for actual worker stop before releasing the active group after diagnostic exception',()=>{
 const result=observe({deferredStop:true});
 assert.equal(result.beforeStop.resolved,0);assert.equal(result.beforeStop.activeLeases,1);
 assert.equal(result.beforeStop.second.ok,false);assert.match(result.beforeStop.second.error,/正在运行/);
 assert.equal(result.firstResolved,1);assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.secondResult,{ok:true,actualNewWorker:true});assert.equal(result.activeLeases,0);
});
test('cloud stock worker retains a successfully persisted diagnostic id on its original failure',()=>{
 const result=observe({writeFails:false});
 assert.equal(result.firstResult.ok,false);assert.equal(result.firstResult.diagnosticId,'diagnostic-safe-id');
 assert.equal(result.firstResolved,1);assert.equal(result.diagnosticWrites,1);assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.secondResult,{ok:true,actualNewWorker:true});assert.equal(result.activeLeases,0);
});

test('cloud real Worker reports unavailable diagnostic storage and continues with a fresh read-only job',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cloud-worker-isolation-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const blocked=path.join(root,'not-a-directory'),original='original valid bytes';
 fs.writeFileSync(blocked,original,{mode:0o600});
 const {runStockObservationJob}=require('../src/server/stock-observation-job');
 const budget=require('../src/server/worker-admission-budget');
 // Invalid input exits before any source request. No worker, store or budget is mocked.
 const denied=await runStockObservationJob({symbol:'invalid'},{workspaceRoot:blocked,jobGroup:'automatic'});
  assert.equal(denied.code,'WORKSPACE_AUTH_REVOKED');assert.equal(budget.stats().background.active,0);
  const failed=await runStockObservationJob({symbol:'invalid'},{workspaceRoot:blocked,jobGroup:'automatic'},{authorize:()=>true});
 assert.equal(failed.ok,false);assert.equal(failed.diagnosticId,null);
 assert.equal(failed.diagnosticStatus,'unavailable');
 assert.equal(budget.stats().background.active,0,'the failed actual Worker has exited');
 const next=await runStockObservationJob({}, {action:'read-public-sectors',publicSectorRoot:path.join(root,'sectors'),jobGroup:'automatic'},{authorize:()=>true});
 assert.equal(next.ok,true);assert.equal(next.result.canTrade,false);
 assert.equal(budget.stats().background.active,0);assert.equal(fs.readFileSync(blocked,'utf8'),original);
 assert.doesNotMatch(JSON.stringify(failed),/cloud-worker-isolation|not-a-directory/);
});
