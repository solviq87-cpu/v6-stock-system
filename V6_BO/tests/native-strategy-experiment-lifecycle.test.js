'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const E=require('../src/core/native-strategy-experiment'),S=require('../src/core/research-workspace-store');
const V=require('../src/core/native-strategy-experiment-view'),{runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
// Synthetic causal fixture; none of these values are market observations.
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}]});
function fixture(t){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-experiment-lifecycle-'));fs.chmodSync(parent,0o700);
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const root=path.join(parent,'research'),options={experiment:{root,experimentId:'trial',seed:19}};
 return {parent,root,options};
}
const action=(options,value)=>({...options,experiment:{...options.experiment,action:value}});
const bytes=root=>fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).sort().map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]);
const context=(h,options)=>({history:h,options});

test('D06 pause freezes the original registration before any replay, and ordinary retries cannot resume it',t=>{
 const f=fixture(t),h=history(),input=structuredClone(h),options=action(f.options,'pause');let calls=0;
 const result=E.runRegisteredExperiment(context(h,options),()=>{calls++;throw Error('paused experiment must not execute');});
 assert.equal(calls,0);assert.equal(result.experiment.state,'paused-before-replay');assert.equal(result.experiment.reused,false);assert.equal(result.report,null);
 const events=S.readEvents(f.root),before=bytes(f.root);
 assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.PAUSED]);
 assert.equal(events[1].data.registrationId,events[0].hash);assert.equal(result.experiment.pauseId,events[1].hash);
 assert.equal(events[0].data.seed,19);assert.equal(events[0].data.configuration.initialCash,1000000);
 for(const request of [f.options,options]){
  const retry=E.runRegisteredExperiment(context(h,request),()=>{calls++;});
  assert.equal(retry.experiment.state,'paused-before-replay');assert.equal(retry.experiment.reused,true);assert.equal(retry.report,null);
 }
 const view=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(view.selected.status,'paused-before-replay');assert.equal(view.report,null);assert.equal(view.unsupportedRecordCount,0);
 assert.equal(view.selected.lifecycleReferences[0].id,events[1].hash);
 for(const x of [result,view])for(const key of ['canTrade','canNotify','productionWeightsChanged','rankingAuthorized','autoPromotion','verifiedLive'])assert.equal(x[key],false);
 assert.equal(calls,0);assert.deepEqual(bytes(f.root),before);assert.deepEqual(h,input);assert.equal(options.experiment.action,'pause');
});

test('D06 explicit resume executes the original frozen trial once and agrees with an uninterrupted independent replay',t=>{
 const f=fixture(t),h=history();
 const accountFile=path.join(f.parent,'personal-account.json'),accountBytes=JSON.stringify({cash:12345,positions:{'600001':100},trades:[]});
 fs.writeFileSync(accountFile,accountBytes,{mode:0o600});
 const paused=runUnifiedStrategyProject(h,action(f.options,'pause')),frozen=bytes(f.root);
 const direct=runUnifiedStrategyProject(h,{experiment:{...f.options.experiment,root:path.join(f.parent,'direct'),experimentId:'direct'}});
 const resumed=runUnifiedStrategyProject(h,action(f.options,'resume')),events=S.readEvents(f.root),completed=bytes(f.root);
 assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.PAUSED,E.RESUMED,E.RESULT]);
 assert.equal(events[2].data.pauseId,paused.experiment.pauseId);assert.equal(events[3].data.resumeId,events[2].hash);
 assert.equal(resumed.experiment.registrationId,paused.experiment.registrationId);assert.equal(resumed.experiment.reused,false);
 assert.deepEqual(resumed.report,direct.report);assert.deepEqual(completed.slice(0,2),frozen);
 let calls=0;
 const retry=E.runRegisteredExperiment(context(h,action(f.options,'resume')),()=>{calls++;});
 assert.equal(retry.experiment.reused,true);assert.deepEqual(retry.report,resumed.report);assert.equal(calls,0);
 assert.throws(()=>runUnifiedStrategyProject(h,action(f.options,'pause')),/不能倒退为暂停/);
 const view=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(view.selected.status,'archived-result-not-recomputed');assert.deepEqual(view.report,resumed.report);
 assert.deepEqual(bytes(f.root),completed);assert.equal(fs.readFileSync(accountFile,'utf8'),accountBytes);
});

test('D06 resume cannot change frozen inputs, costs, random seed or research time',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,action(f.options,'pause'));const before=bytes(f.root);let calls=0;
 for(const change of ['history','cost','capital','seed','clock','snapshot','split']){
  const input=structuredClone(h),options=action(structuredClone(f.options),'resume');
  if(change==='history')input.stocks[0].bars.at(-1).volume++;
  if(change==='cost')options.experiment.portfolioConfig={feeBps:9};
  if(change==='capital')options.experiment.portfolioConfig={initialCash:250000};
  if(change==='seed')options.experiment.seed++;
  if(change==='clock')options.now=Date.parse(h.asOf+'T15:11:00+08:00');
  if(change==='snapshot')options.snapshots={['600001/'+dates[31]]:{symbol:'600001'}};
  if(change==='split')options.splitDay=35;
  assert.throws(()=>E.runRegisteredExperiment(context(input,options),()=>{calls++;}),/已冻结/,change);
 }
 assert.equal(calls,0);assert.deepEqual(bytes(f.root),before);
});

test('D06 a committed resume without a result stays interrupted and cannot replay, even on an explicit retry',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,action(f.options,'pause'));
 const nativePath=require.resolve('../src/core/native-strategy-daily-runner'),runnerPath=require.resolve('../src/core/unified-strategy-project');let calls=0;
 const code=`require(${JSON.stringify(nativePath)}).runNativeDaily=()=>process.exit(79);require(${JSON.stringify(runnerPath)}).runUnifiedStrategyProject(${JSON.stringify(h)},${JSON.stringify(action(f.options,'resume'))});`;
 assert.throws(()=>execFileSync(process.execPath,['-e',code],{stdio:'pipe'}),error=>error.status===79);
 const before=bytes(f.root);assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.PAUSED,E.RESUMED]);
 for(const value of ['run','resume'])assert.throws(()=>E.runRegisteredExperiment(context(h,action(f.options,value)),()=>{calls++;}),/无完整结果.*禁止自动重试/);
 assert.throws(()=>E.runRegisteredExperiment(context(h,action(f.options,'pause')),()=>{calls++;}),/不能倒退为暂停/);
 const view=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(view.selected.status,'resumed-no-terminal-evidence');assert.equal(view.report,null);assert.equal(calls,0);assert.deepEqual(bytes(f.root),before);
});

test('D06 resumed failures retain the original failure, do not leak exceptions and cannot retry',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,action(f.options,'pause'));let calls=0;
 assert.throws(()=>E.runRegisteredExperiment(context(h,action(f.options,'resume')),()=>{calls++;throw Error('synthetic-private-error');}),/synthetic-private-error/);
 const events=S.readEvents(f.root),before=bytes(f.root);
 assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.PAUSED,E.RESUMED,E.FAILED]);
 assert.equal(events[3].data.resumeId,events[2].hash);assert.equal(JSON.stringify(events).includes('synthetic-private-error'),false);
 assert.throws(()=>E.runRegisteredExperiment(context(h,action(f.options,'resume')),()=>{calls++;}),/禁止自动重试/);
 const view=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(view.selected.status,'failed-stop-and-review');assert.equal(view.report,null);assert.equal(calls,1);assert.deepEqual(bytes(f.root),before);
});

test('D06 contradictory lifecycle receipts cannot revive a trial or expose an otherwise valid report',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,action(f.options,'pause'));runUnifiedStrategyProject(h,action(f.options,'resume'));
 const source=S.readEvents(f.root);
 for(const change of ['authority','duplicate-pause','missing-resume','wrong-pause','wrong-resume','terminal-before-resume']){
  const root=path.join(f.parent,change),options=action({...f.options,experiment:{...f.options.experiment,root}},'resume');
  const reg=S.appendEvent(root,'diagnostic',source[0].data,{requestId:'imported_register'});
  const pauseData={...source[1].data,registrationId:reg.hash};if(change==='authority')pauseData.canTrade=true;
  const pause=S.appendEvent(root,'diagnostic',pauseData,{requestId:'imported_pause'});
  if(change==='duplicate-pause')S.appendEvent(root,'diagnostic',pauseData,{requestId:'duplicate_pause'});
  const result={...structuredClone(source[3].data),registrationId:reg.hash};
  if(change==='terminal-before-resume')S.appendEvent(root,'diagnostic',result,{requestId:'early_terminal'});
  let resumed;
  if(change!=='missing-resume')resumed=S.appendEvent(root,'diagnostic',{...source[2].data,registrationId:reg.hash,pauseId:change==='wrong-pause'?'a'.repeat(64):pause.hash},{requestId:'imported_resume'});
  if(change!=='terminal-before-resume')S.appendEvent(root,'diagnostic',{...result,resumeId:change==='wrong-resume'?'a'.repeat(64):resumed?.hash??result.resumeId},{requestId:'imported_result'});
  const before=bytes(root);let calls=0;
  assert.throws(()=>E.runRegisteredExperiment(context(h,options),()=>{calls++;}),/冲突/,change);
  const view=V.readNativeExperiment(root,{experimentId:'trial',includeReport:true});
  assert.equal(view.selected.status,change==='authority'?'contradictory-research-authority':'conflicting-lifecycle-evidence',change);
  assert.equal(view.report,null);assert.equal(calls,0);assert.deepEqual(bytes(root),before);
 }
});

test('D06 historical read exposes pause, resume and result only after their original receipt times',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,action(f.options,'pause'));runUnifiedStrategyProject(h,action(f.options,'resume'));
 const source=S.readEvents(f.root),root=path.join(f.parent,'cutoff'),at=Date.now()-5000;
 const reg=S.appendEvent(root,'diagnostic',source[0].data,{requestId:'cutoff_register',now:at});
 const pause=S.appendEvent(root,'diagnostic',{...source[1].data,registrationId:reg.hash},{requestId:'cutoff_pause',now:at+1000});
 const resume=S.appendEvent(root,'diagnostic',{...source[2].data,registrationId:reg.hash,pauseId:pause.hash},{requestId:'cutoff_resume',now:at+2000});
 S.appendEvent(root,'diagnostic',{...source[3].data,registrationId:reg.hash,resumeId:resume.hash},{requestId:'cutoff_result',now:at+3000});
 const before=bytes(root);
 for(const [offset,status,count] of [[500,'registered-no-terminal-evidence',0],[1500,'paused-before-replay',1],[2500,'resumed-no-terminal-evidence',2],[3500,'archived-result-not-recomputed',2]]){
  const view=V.readNativeExperiment(root,{experimentId:'trial',includeReport:true,asOf:at+offset});
  assert.equal(view.selected.status,status);assert.equal(view.selected.lifecycleReferences.length,count);
  assert.equal(Boolean(view.report),offset===3500);assert.equal(view.unsupportedRecordCount,0);
 }
 assert.deepEqual(bytes(root),before);
});

test('D06 existing CLI pauses, reads and resumes one frozen experiment without a new runner or account',t=>{
 const f=fixture(t),script=path.resolve(__dirname,'../scripts/unified-strategy-project.js'),historyFile=path.join(f.parent,'history.json'),configFile=path.join(f.parent,'experiment.json');
 fs.writeFileSync(historyFile,JSON.stringify(history()),{mode:0o600});
 const setAction=value=>fs.writeFileSync(configFile,JSON.stringify(action(f.options,value).experiment),{mode:0o600});
 const invoke=args=>JSON.parse(execFileSync(process.execPath,[script,...args],{encoding:'utf8',maxBuffer:4*1024*1024}));
 setAction('pause');assert.equal(invoke([historyFile,'--experiment-config',configFile]).experiment.state,'paused-before-replay');
 const frozen=bytes(f.root);setAction('resume');
 const read=invoke(['--read-experiment','--experiment-config',configFile]);
 assert.equal(read.selected.status,'paused-before-replay');assert.equal(read.report,null);assert.deepEqual(bytes(f.root),frozen);
 const result=invoke([historyFile,'--experiment-config',configFile]);
 assert.equal(result.experiment.state,'completed-research-not-certified');assert.deepEqual(bytes(f.root).slice(0,2),frozen);
 assert.equal(invoke(['--read-experiment','--experiment-config',configFile]).selected.status,'archived-result-not-recomputed');
});

test('D06 unsupported control values and resume without a registered pause never execute',t=>{
 const f=fixture(t),h=history();let calls=0;
 for(const value of [null,false,1,'restart','Resume'])assert.throws(()=>E.runRegisteredExperiment(context(h,action(f.options,value)),()=>{calls++;}),/有效操作/);
 assert.equal(fs.existsSync(f.root),false);
 assert.throws(()=>E.runRegisteredExperiment(context(h,action(f.options,'resume')),()=>{calls++;}),/没有原暂停登记/);
 assert.deepEqual(S.readEvents(f.root),[]);assert.equal(calls,0);
});
