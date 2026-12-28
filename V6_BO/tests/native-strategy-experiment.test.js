'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events');
const {runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const E=require('../src/core/native-strategy-experiment'),S=require('../src/core/research-workspace-store');
const {runNativeDaily}=require('../src/core/native-strategy-daily-runner'),{validateDataset}=require('../src/core/historical-validation');
const {parseArgs}=require('../scripts/unified-strategy-project');
const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
// Fixed synthetic fixtures, never provider data or a real return certificate.
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}]});
function fixture(t,id='trial'){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-native-experiment-'));fs.chmodSync(parent,0o700);
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 return {parent,root:path.join(parent,'research'),options:{experiment:{root:path.join(parent,'research'),experimentId:id,seed:19}}};
}
const bytes=root=>fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]);
function context(h,options){
 const resolved=E.experimentOptions(h,options,validateDataset(h));
 return {history:h,options:resolved};
}
function validExecution(ctx){
 const h=ctx.history,resolved=ctx.options;
 const native=runNativeDaily(h,{snapshots:resolved.snapshots||{},pythonEvidence:resolved.pythonEvidence||{},splitDay:resolved.splitDay??h.splitDay,generatedAt:resolved.generatedAt||'1970-01-01T00:00:00Z'});
 return {native,value:runUnifiedStrategyProject(h,{...resolved,experiment:undefined})};
}
test('STR13 51.a-d: preserve dated costs and risk in populated account and holdout archives',t=>{
 const f=fixture(t),{experimentInput,dates,symbol,last,at}=require('./helpers/native-experiment-fixture.cjs');
 const {history:h,options}=experimentInput(f.root),view=require('../src/core/native-strategy-experiment-view');
 const snapshot=options.snapshots[symbol+'/'+last];
 for(const date of dates.slice(25))options.snapshots[symbol+'/'+date]={...snapshot,
  gptSnapshotObservedThrough:date,knownAt:at(date),observedThrough:date,marketObservedThrough:date};
 h.stocks[0].market='main';h.maxPositionPct=5;
 h.riskPolicy={version:'r1',maxPositionPct:6};
 h.feeSchedules=[{version:'fixture-v1',effectiveFrom:'2024-12-01',feeBps:1,minFee:1,sellTaxBps:0}];
 options.strategyHealth={minClosedTrades:2,maxDrawdownAlertPct:6};options.splitDay=32;
 const r=runUnifiedStrategyProject(h,options).report,states=bytes(f.root);
 const [registration,done]=S.readEvents(f.root),reg=registration.data;
 const d=r.strategyDiagnostics.systems.gpt,b=r.independentPortfolios.systems.gpt;
 assert.equal(d.holdoutTrades,36);assert.equal(d.holdoutEvidenceConsistent,true);
 assert.equal(d.paperClosedTrades,38);assert.equal(d.liveEligible,false);
 assert.equal(r.strategyComparison.systems[2].coverage.passed,39);
 assert.equal(r.strategyComparison.protocol.maxPositionPct,5);
 assert.deepEqual(r.strategyComparison.protocol.riskPolicy,h.riskPolicy);
 assert.deepEqual(r.strategyComparison.protocol.feeSchedules,h.feeSchedules);
 assert.ok(b.fills.every(row=>row.feeEvidence.version==='fixture-v1'));
 assert.ok(b.fills.filter(row=>row.side==='buy').every(row=>row.qty*row.price<=50000));
 assert.equal(E.archiveReportReadable(r,reg,done.data.matches),true);
 assert.deepEqual(view.readNativeExperiment(f.root,{experimentId:'registered',includeReport:true}).report,r);
 assert.equal(runUnifiedStrategyProject(h,options).experiment.reused,true);
 for(const mutate of [x=>x.strategyComparison.protocol.feeSchedules[0].feeBps++,
   x=>x.strategyComparison.protocol.riskPolicy.maxPositionPct++,
   x=>x.strategyComparison.dataset.stocks++,x=>x.strategyComparison.source='substitute',
   x=>x.strategyComparison.systems[2].coverage.passed--,x=>x.strategyComparison.totalCandidateSignals++,
   x=>x.strategyDiagnostics.systems.gpt.review.policy.minClosedTrades--,
   x=>x.strategyDiagnostics.systems.gpt.review.canApprove=true,x=>x.strategyDiagnostics.systems.gpt.rollingDiagnosis.verifiedDecay=true,
   x=>x.strategyDiagnostics.systems.gpt.liveEligible=true,x=>x.strategyDiagnostics.summary.productionReady++,
   x=>x.independentPortfolios.systems.gpt.metrics.closedTrades--]){
  const copy=structuredClone(r);mutate(copy);
  assert.equal(E.archiveReportReadable(copy,reg),false,mutate.toString());
 }
 const tampered=structuredClone(r);tampered.independentPortfolios.systems.gpt.fills[0].fees++;
 assert.equal(E.archiveReportReadable(tampered,reg,done.data.matches),false);
 assert.throws(()=>runUnifiedStrategyProject(h,{...options,portfolioConfig:{maxPositionPct:9}}),/同条件/);
 assert.deepEqual(bytes(f.root),states);
});
test('opt-in preserves the original runner and original history/options',t=>{
 const f=fixture(t),h=history(),input=structuredClone(h),options={};
 const result=runUnifiedStrategyProject(h,options);
 assert.equal(result.mode,'unified-offline-strategy-project');assert.equal(Object.hasOwn(result,'experiment'),false);
 assert.equal(fs.existsSync(f.root),false);assert.deepEqual(h,input);assert.deepEqual(options,{});
});
test('registration precedes complete results, freezes one version per system and defaults to equal one-million accounts',t=>{
 const f=fixture(t),h=history(),before=structuredClone({h,options:f.options});
 const result=runUnifiedStrategyProject(h,f.options),events=S.readEvents(f.root);
 assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.RESULT]);
 assert.equal(events[1].data.registrationId,events[0].hash);assert.equal(result.experiment.registrationId,events[0].hash);
 assert.equal(events[0].data.configuration.initialCash,1000000);assert.equal(events[0].data.seed,19);
 assert.match(events[0].data.randomness,/no-random-draws/);assert.match(events[0].data.classification,/not-blind/);
 assert.deepEqual(events[0].data.scope.systems.map(s=>s.id),['fourteen','bazi','gpt','python']);
 assert.ok(events[0].data.scope.systems.every(s=>/^[a-f0-9]{64}$/.test(s.programFingerprint)));
 assert.ok(result.report.nativeEvaluatorVersions.every(s=>s.version));
 for(const account of Object.values(result.report.independentPortfolios.systems))assert.equal(account.metrics.initialCash,1000000);
 assert.match(events[0].data.implementation.status,/not-memory-or-release-certification/);
 assert.ok(events[0].data.implementation.modules.some(m=>m.path==='src/core/strategy-portfolio-lab.js'));
 for(const field of ['canTrade','canNotify','rankingAuthorized','autoPromotion','verifiedLive'])assert.equal(result[field],false);
 assert.deepEqual({h,options:f.options},before);
});
test('identical retry returns the original complete result without replay or journal changes',t=>{
 const f=fixture(t),h=history(),a=runUnifiedStrategyProject(h,f.options),before=bytes(f.root);
 const b=E.runRegisteredExperiment(context(h,f.options),()=>{throw Error('replay must not run twice');});
 assert.equal(b.experiment.reused,true);assert.equal(b.experiment.resultId,a.experiment.resultId);
 assert.deepEqual(b.report,a.report);assert.deepEqual(bytes(f.root),before);
});
test('frozen data, costs, seed, snapshots and strategy version cannot be changed under the same experiment ID',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,f.options);const before=bytes(f.root);
 for(const change of ['price','cost','seed','snapshots','version']){
  const altered=structuredClone(h),options=structuredClone(f.options);
  if(change==='price')altered.stocks[0].bars.at(-1).volume++;
  if(change==='cost')options.portfolioConfig={feeBps:9};
  if(change==='seed')options.experiment.seed++;
  if(change==='snapshots')options.snapshots={['600001/'+dates[31]]:{symbol:'600001',observedThrough:dates[31],extra:'different-frozen-input'}};
  if(change==='version')options.pythonEvidence={['600001/'+dates[31]]:{evaluatorVersion:'changed-version'}};
  const ctx=context(altered,options);
  assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{throw Error('must not execute');}),/已冻结/,change);
  assert.deepEqual(bytes(f.root),before);
 }
});
test('mixed strategy versions fail the registered trial and cannot share an account result',t=>{
 const f=fixture(t),ctx=context(history(),f.options),execution=validExecution(ctx);execution.native.signals[0].evaluatorVersion='mixed';
 assert.throws(()=>E.runRegisteredExperiment(ctx,()=>execution),/单一评估版本/);
 assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.FAILED]);
});
function changeObservedSourceRead(relative='src/core/unified-strategy-project.js'){
 const original=fs.readSync,target=path.resolve(__dirname,'..',relative);let changed=0;
 fs.readSync=function(...args){
  const n=original.apply(this,args);
  if(n>0&&fs.readlinkSync('/proc/self/fd/'+args[0])===target){args[1][args[2]||0]^=1;changed++;}
  return n;
 };
 return {restore:()=>{fs.readSync=original;},changed:()=>changed};
}
test('a changed source observation cannot reuse an earlier experiment or rewrite its result',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,f.options);const before=bytes(f.root),ctx=context(h,f.options);
 const fault=changeObservedSourceRead();
 try{assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{throw Error('must not replay');}),/已冻结/);assert.ok(fault.changed()>0);}
 finally{fault.restore();}
 assert.deepEqual(bytes(f.root),before);
});
test('a source observation change during replay records failure rather than a completed result',t=>{
 const f=fixture(t),h=history(),ctx=context(h,f.options),report=validExecution(ctx);let fault;
 try{assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{fault=changeObservedSourceRead();return report;}),/源码观察发生变化/);}
 finally{fault?.restore();}
 assert.ok(fault.changed()>0);assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.FAILED]);
});
test('failed experiments retain an immutable failure and cannot automatically retry',t=>{
 const f=fixture(t),ctx=context(history(),f.options);let calls=0;
 assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{calls++;throw Error('synthetic-secret-do-not-archive');}),/synthetic-secret/);
 const events=S.readEvents(f.root);assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.FAILED]);
 const before=bytes(f.root);assert.ok(!JSON.stringify(events).includes('synthetic-secret'));
 assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{calls++;}),/禁止自动重试/);
 assert.equal(calls,1);assert.deepEqual(bytes(f.root),before);
});
test('oversized complete results fail without truncation and preserve the registration and failed record',t=>{
 const f=fixture(t),ctx=context(history(),f.options),report=validExecution(ctx);report.value.warnings=['x'.repeat(2*1024*1024)];
 assert.throws(()=>E.runRegisteredExperiment(ctx,()=>report),/2MiB/);
 const events=S.readEvents(f.root);assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.FAILED]);
 assert.ok(events.every(e=>fs.statSync(path.join(f.root,String(e.sequence).padStart(6,'0')+'.json')).size<200000));
});
test('incomplete, differently funded or relabeled replay outputs never become completed experiments',t=>{
 for(const change of ['permission','missing-account','capital','input','comparison','audit','coverage']){
  const f=fixture(t,change),ctx=context(history(),f.options),execution=validExecution(ctx),report=execution.value;
  if(change==='permission')report.canTrade=true;
  if(change==='missing-account')delete report.independentPortfolios.systems.fourteen;
  if(change==='capital')report.independentPortfolios.systems.fourteen.metrics.initialCash++;
  if(change==='input')report.independentPortfolios.inputFingerprints.dataset='a'.repeat(64);
  if(change==='comparison')report.strategyComparison.protocol.initialCash++;
  if(change==='audit')report.audit.runId='a'.repeat(64);
  if(change==='coverage')report.coverage.fourteen.evaluated++;
  assert.throws(()=>E.runRegisteredExperiment(ctx,()=>execution),undefined,change);
  assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.FAILED]);
 }
});
test('registration exists before native generation, so a native exception is retained as a failed trial',t=>{
 const f=fixture(t),nativeModule=require('../src/core/native-strategy-daily-runner');
 const filename=require.resolve('../src/core/unified-strategy-project'),saved=require.cache[filename],original=nativeModule.runNativeDaily;
 try{
  nativeModule.runNativeDaily=()=>{
   assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER]);throw Error('synthetic-native-failure');
  };
  delete require.cache[filename];
  assert.throws(()=>require(filename).runUnifiedStrategyProject(history(),f.options),/synthetic-native-failure/);
 }finally{nativeModule.runNativeDaily=original;require.cache[filename]=saved;}
 assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.FAILED]);
});
test('a process exit after registration leaves a pending trial that cannot silently replay',t=>{
 const f=fixture(t),h=history(),nativePath=require.resolve('../src/core/native-strategy-daily-runner'),runnerPath=require.resolve('../src/core/unified-strategy-project');
 const code=`require(${JSON.stringify(nativePath)}).runNativeDaily=()=>process.exit(17);require(${JSON.stringify(runnerPath)}).runUnifiedStrategyProject(${JSON.stringify(h)},${JSON.stringify(f.options)});`;
 assert.throws(()=>execFileSync(process.execPath,['-e',code],{stdio:'pipe'}),e=>e.status===17);
 assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER]);const before=bytes(f.root);
 assert.throws(()=>runUnifiedStrategyProject(h,f.options),/只有登记.*禁止自动重放/);
 assert.deepEqual(bytes(f.root),before);
});
test('existing research records retain exact bytes and original reader compatibility',t=>{
 const f=fixture(t);S.appendEvent(f.root,'diagnostic',{type:'fixture-existing-research',status:'unverified'},{requestId:'existing_001'});
 const before=bytes(f.root);runUnifiedStrategyProject(history(),f.options);
 assert.deepEqual(bytes(f.root).slice(0,1),before);assert.equal(S.readEvents(f.root).length,3);
 assert.ok(fs.existsSync(f.root+'.native-experiment-trial.guard'));assert.equal(fs.readdirSync(f.root).filter(n=>n.includes('experiment')).length,0);
});
test('original workspace reads preserve preferences and expose bounded experiment summaries without full reports',t=>{
 const f=fixture(t),W=require('../src/core/research-workspace');
 S.appendEvent(f.root,'preferences',S.preferenceInput({}),{requestId:'existing_preferences'});
 const before=W.workspaceView(f.root),original=bytes(f.root);const result=runUnifiedStrategyProject(history(),f.options),after=W.workspaceView(f.root);
 assert.deepEqual(after.preferences,before.preferences);assert.deepEqual(bytes(f.root).slice(0,1),original);
 assert.deepEqual(after.diagnostics.map(d=>d.type),[E.REGISTER,E.RESULT]);
 assert.equal(after.diagnostics[1].reportReference,result.experiment.resultId);
 assert.equal(JSON.stringify(after.diagnostics).includes('independentPortfolios'),false);
 assert.equal(JSON.stringify(after.diagnostics).includes('src/core/'),false);
 assert.ok(Buffer.byteLength(JSON.stringify(after.diagnostics))<4096);
 assert.equal(after.canTrade,false);assert.equal(after.canNotify,false);
});
test('diagnostic summaries do not echo malformed identities or unbounded metadata',()=>{
 const text='synthetic-private-value-'.repeat(10000);
 const result=E.projectDiagnostic({hash:text,recordedAt:-1,data:{type:E.REGISTER,experimentId:text,registrationId:text,configuration:{initialCash:text},implementation:{fingerprint:text}}});
 for(const key of ['id','recordedAt','registrationId','experimentId','initialCash','programFingerprint'])assert.equal(result[key],null);
 assert.ok(Buffer.byteLength(JSON.stringify(result))<2048);assert.equal(JSON.stringify(result).includes('synthetic-private-value'),false);
 assert.equal(E.projectDiagnostic({data:{type:'original-diagnostic'}}),null);
});
test('public paths and symlink aliases are rejected without writing the target',t=>{
 const f=fixture(t),target=path.join(f.parent,'target');fs.mkdirSync(target,{mode:0o700});
 const alias=path.join(f.parent,'alias');fs.symlinkSync(target,alias,'dir');
 for(const root of [alias,path.join(f.parent,'public','journal')]){
  assert.throws(()=>runUnifiedStrategyProject(history(),{experiment:{root,experimentId:'unsafe'}}),/公开|符号链接/);
 }
 assert.deepEqual(fs.readdirSync(target),[]);assert.equal(fs.existsSync(path.join(f.parent,'public')),false);
});
test('same experiment uses the original cross-process guard and refuses concurrent execution',async t=>{
 const f=fixture(t);fs.mkdirSync(f.root,{mode:0o700});
 const modulePath=path.resolve(__dirname,'../src/core/account-process-lock.js');
 const code=`require(${JSON.stringify(modulePath)}).acquireAccountGuard(${JSON.stringify(f.root+'.native-experiment-trial')});process.stdout.write('ready');process.stdin.resume();`;
 const child=spawn(process.execPath,['-e',code],{stdio:['pipe','pipe','pipe']});
 t.after(()=>child.kill());await once(child.stdout,'data');
 assert.throws(()=>runUnifiedStrategyProject(history(),f.options),e=>e.lockCode==='ACCOUNT_BUSY');
 assert.equal(S.readEvents(f.root).length,0);child.kill();await once(child,'exit');
});
test('invalid config and future clocks never create experimental state; custom capital remains explicit',t=>{
 const f=fixture(t);
 for(const experiment of [null,false,{}, {...f.options.experiment,seed:-1},{...f.options.experiment,experimentId:123},{...f.options.experiment,experimentId:true},{...f.options.experiment,experimentId:'../unsafe'}, {...f.options.experiment,unknown:true}]){
  assert.throws(()=>runUnifiedStrategyProject(history(),{experiment}));
 }
 assert.throws(()=>runUnifiedStrategyProject(history(),{...f.options,now:Date.now()+86400000}),/未来/);
 assert.throws(()=>runUnifiedStrategyProject(history(),{...f.options,now:Date.parse(dates.at(-1)+'T11:00:00+08:00')}),/早于输入窗口/);
 assert.throws(()=>runUnifiedStrategyProject(history(),{...f.options,portfolioConfig:null}),/配置无效/);
 assert.throws(()=>runUnifiedStrategyProject(history(),{experiment:{...f.options.experiment,portfolioConfig:null}}),/配置无效/);
 assert.throws(()=>runUnifiedStrategyProject(history(),{experiment:{...f.options.experiment,portfolioConfig:{initialCash:250000}},portfolioConfig:{initialCash:250000}}),/一个来源/);
 for(const root of [path.resolve(__dirname,'../src/experiment-fixture'),path.resolve(__dirname,'../config/experiment-fixture')]){
  assert.throws(()=>runUnifiedStrategyProject(history(),{experiment:{root,experimentId:'protected'}}),/程序、配置/);
  assert.equal(fs.existsSync(root),false);
 }
 assert.equal(fs.existsSync(f.root),false);
 const r=runUnifiedStrategyProject(history(),{...f.options,portfolioConfig:{initialCash:250000}});
 assert.equal(r.report.strategyComparison.protocol.initialCash,250000);
});
test('direct writer calls cannot bypass input, identifier or protected-path validation',t=>{
 const f=fixture(t);let called=0;
 for(const experiment of [{...f.options.experiment,experimentId:'../bad'}, {...f.options.experiment,root:path.resolve(__dirname,'../src/rejected-experiment')}]){
  assert.throws(()=>E.runRegisteredExperiment({history:history(),options:{experiment}},()=>{called++;}));
 }
 assert.equal(called,0);assert.deepEqual(fs.readdirSync(f.parent),[]);
});
test('CLI opt-in is bounded, rejects null rather than falling through, and persists readable results',t=>{
 const f=fixture(t),hfile=path.join(f.parent,'history.json'),efile=path.join(f.parent,'experiment.json');
 fs.writeFileSync(hfile,JSON.stringify(history()),{mode:0o600});fs.writeFileSync(efile,JSON.stringify({...f.options.experiment,portfolioConfig:{initialCash:250000,feeBps:9}}),{mode:0o600});
 assert.equal(parseArgs([hfile,'--experiment-config',efile]).experimentPath,efile);
 assert.throws(()=>parseArgs([hfile,'--experiment-config',efile,'--experiment-config',efile]),/参数无效/);
 assert.throws(()=>parseArgs([hfile,'--experiment-config',efile,'--python-native-script','/synthetic/trusted.py']),/已冻结的Python证据/);
 const script=path.resolve(__dirname,'../scripts/unified-strategy-project.js');
 const result=JSON.parse(execFileSync(process.execPath,[script,hfile,'--experiment-config',efile],{encoding:'utf8',maxBuffer:2*1024*1024}));
 assert.equal(result.experiment.state,'completed-research-not-certified');assert.equal(S.readEvents(f.root).length,2);
 assert.equal(result.report.strategyComparison.protocol.initialCash,250000);assert.equal(result.report.strategyComparison.protocol.feeBps,9);
 fs.writeFileSync(efile,'null');assert.throws(()=>execFileSync(process.execPath,[script,hfile,'--experiment-config',efile],{stdio:'pipe'}));
 assert.equal(S.readEvents(f.root).length,2);
});

test('registered retries and archived reads agree on duplicate identities and conflicting terminal receipts',t=>{
 const V=require('../src/core/native-strategy-experiment-view'),h=history();
 for(const change of ['duplicate_registration','duplicate_result','success_and_failure']){
  const f=fixture(t,change);runUnifiedStrategyProject(h,f.options);const [reg,result]=S.readEvents(f.root);
  if(change==='duplicate_registration')S.appendEvent(f.root,'diagnostic',reg.data,{requestId:'conflicting_registration'});
  if(change==='duplicate_result')S.appendEvent(f.root,'diagnostic',result.data,{requestId:'conflicting_result'});
  if(change==='success_and_failure')S.appendEvent(f.root,'diagnostic',{...S.FLAGS,type:E.FAILED,registrationId:reg.hash},{requestId:'conflicting_failure'});
  const before=bytes(f.root);let calls=0;
  assert.throws(()=>E.runRegisteredExperiment(context(h,f.options),()=>{calls++;}),/冲突/,change);
  const read=V.readNativeExperiment(f.root,{experimentId:change,includeReport:true});
  assert.equal(read.report,null);assert.ok(read.rows.every(r=>r.status===(change==='duplicate_registration'?'ambiguous-experiment-identity':'conflicting-terminal-evidence')));
  assert.equal(calls,0);assert.deepEqual(bytes(f.root),before);
 }
});
test('stored report permission and frozen input identity are checked by both reuse and original readback',t=>{
 const V=require('../src/core/native-strategy-experiment-view'),f=fixture(t),h=history();
 runUnifiedStrategyProject(h,f.options);const [reg,result]=S.readEvents(f.root),original=bytes(f.root);
 for(const change of ['receipt_permission','receipt_account','report_permission','gate','dataset','run_id','input','config','audit_orders','missing_report']){
  const root=path.join(f.parent,change),options={experiment:{...f.options.experiment,root}};
  const registered=S.appendEvent(root,'diagnostic',reg.data,{requestId:'imported_registration'});
  const terminal={...structuredClone(result.data),registrationId:registered.hash};
  if(change==='receipt_permission')terminal.canTrade=true;
  if(change==='receipt_account')terminal.accountMutated=true;
  if(change==='report_permission')terminal.report.canNotify=true;
  if(change==='gate')terminal.report.gate.eligible=true;
  if(change==='dataset')terminal.report.datasetFingerprint='a'.repeat(64);
  if(change==='run_id')terminal.report.audit.runId='b'.repeat(64);
  if(change==='input')terminal.report.audit.inputFingerprints.snapshots='c'.repeat(64);
  if(change==='config')terminal.report.independentPortfolios.config.initialCash++;
  if(change==='audit_orders')terminal.report.audit.assertions.realOrdersPlaced=true;
  if(change==='missing_report')delete terminal.report;
  S.appendEvent(root,'diagnostic',terminal,{requestId:'imported_terminal'});
  const before=bytes(root);let calls=0;
  assert.throws(()=>E.runRegisteredExperiment(context(h,options),()=>{calls++;}),/权限|身份/,change);
  const read=V.readNativeExperiment(root,{experimentId:'trial',includeReport:true});
  assert.equal(read.report,null,change);assert.equal(read.selected.resultId,null,change);
  assert.equal(read.selected.status,change.startsWith('receipt_')?'contradictory-research-authority':'stored-result-unavailable-or-contradictory',change);
  assert.equal(calls,0);assert.deepEqual(bytes(root),before);
 }
 assert.deepEqual(bytes(f.root),original);
});
test('idempotent registration returned after the initial snapshot cannot start another replay',t=>{
 const f=fixture(t),h=history(),append=S.appendEvent;let calls=0,imported=false;
 try{
  S.appendEvent=(root,kind,data,options)=>{
   if(!imported&&kind==='diagnostic'&&data.type===E.REGISTER){
    imported=true;append(root,kind,data,options);
   }
   return append(root,kind,data,options);
  };
  assert.throws(()=>E.runRegisteredExperiment(context(h,f.options),()=>{calls++;}),/只有登记.*禁止自动重放/);
 }finally{S.appendEvent=append;}
 assert.equal(calls,0);assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER]);
});

test('C04 archived fair group cannot acquire conflicting inputs, certification or rank authority',t=>{
 const V=require('../src/core/native-strategy-experiment-view'),crypto=require('node:crypto'),f=fixture(t),h=history();
 const created=runUnifiedStrategyProject(h,f.options),[reg,result]=S.readEvents(f.root),original=bytes(f.root);
 assert.equal(created.report.strategyComparison.fairComparisonGroup.status,'input-identity-bound-not-certified');
 assert.equal(E.archiveReportReadable(result.data.report,reg.data),true);
 const recalc=g=>{
  const x=g.inputs;
  g.fingerprint=crypto.createHash('sha256').update(JSON.stringify({datasetFingerprint:x.datasetFingerprint,snapshotsFingerprint:x.snapshotsFingerprint,
   pythonEvidenceFingerprint:x.pythonEvidenceFingerprint,protocolFingerprint:x.protocolFingerprint,executionModelVersion:x.executionModelVersion})).digest('hex');
 };
 for(const [name,mutate] of [
  ['rank',r=>r.strategyComparison.fairComparisonGroup.rankingAuthorized=true],
  ['production',r=>r.strategyComparison.fairComparisonGroup.productionCertified=true],
  ['live',r=>r.strategyComparison.verifiedLive=true],
  ['dataset',r=>r.strategyComparison.datasetFingerprint='a'.repeat(64)],
  ['signal',r=>r.independentPortfolios.inputFingerprints.signals='a'.repeat(64)],
  ['snapshots',r=>{const g=r.strategyComparison.fairComparisonGroup;g.inputs.snapshotsFingerprint='a'.repeat(64);recalc(g);}],
  ['python',r=>{const g=r.strategyComparison.fairComparisonGroup;g.inputs.pythonEvidenceFingerprint='a'.repeat(64);recalc(g);}],
  ['protocol',r=>r.strategyComparison.protocolFingerprint='a'.repeat(64)],
  ['execution',r=>r.independentPortfolios.executionModelVersion='other'],
  ['fingerprint',r=>r.strategyComparison.fairComparisonGroup.fingerprint='a'.repeat(64)],
  ['missing-with-inputs',r=>r.strategyComparison.fairComparisonGroup.status='input-identity-missing'],
  ['version',r=>r.strategyComparison.fairComparisonGroup.schemaVersion=2]
 ]){
  const root=path.join(f.parent,'group-'+name),options={experiment:{...f.options.experiment,root}};
  const imported=S.appendEvent(root,'diagnostic',reg.data,{requestId:'registered'});
  const terminal={...structuredClone(result.data),registrationId:imported.hash};mutate(terminal.report);
  S.appendEvent(root,'diagnostic',terminal,{requestId:'terminal'});
  const before=bytes(root);let calls=0;
  assert.equal(E.archiveReportReadable(terminal.report,reg.data),false,name);
  assert.throws(()=>E.runRegisteredExperiment(context(h,options),()=>{calls++;}),/权限|身份/,name);
  const read=V.readNativeExperiment(root,{experimentId:'trial',includeReport:true});
  assert.equal(read.selected.status,'stored-result-unavailable-or-contradictory',name);
  assert.equal(read.report,null);assert.equal(calls,0);assert.deepEqual(bytes(root),before);
 }
 // Legacy historical report remains readable without acquiring authority.
 const legacy=structuredClone(result.data.report);delete legacy.strategyComparison.fairComparisonGroup;
 assert.equal(E.archiveReportReadable(legacy,reg.data),true);
 const unknown=structuredClone(result.data.report);Object.assign(unknown.strategyComparison.fairComparisonGroup,{status:'input-identity-missing',inputs:null,fingerprint:null});
 assert.equal(E.archiveReportReadable(unknown,reg.data),true);
 assert.deepEqual(bytes(f.root),original);
});

test('C04/C05/D06 two independently executed frozen experiments agree and different capital cannot alter the first archive',t=>{
 const f=fixture(t,'first'),h=history(),initial=structuredClone(h);
 const a=runUnifiedStrategyProject(h,f.options),original=bytes(f.root);
 const secondRoot=path.join(f.parent,'independent-research');
 const second={experiment:{...f.options.experiment,root:secondRoot,experimentId:'second'}};
 const b=runUnifiedStrategyProject(h,second);
 assert.equal(a.experiment.reused,false);assert.equal(b.experiment.reused,false);
 assert.notEqual(a.experiment.registrationId,b.experiment.registrationId);
 assert.notEqual(a.experiment.resultId,b.experiment.resultId);
 assert.equal(a.report.audit.runId,b.report.audit.runId);
 assert.deepEqual(a.report.audit.inputFingerprints,b.report.audit.inputFingerprints);
 assert.deepEqual(a.report.nativeEvaluatorVersions,b.report.nativeEvaluatorVersions);
 assert.deepEqual(a.report.independentPortfolios,b.report.independentPortfolios);
 assert.deepEqual(a.report.strategyComparison,b.report.strategyComparison);
 assert.deepEqual(bytes(f.root),original);
 const secondBytes=bytes(secondRoot);
 const thirdRoot=path.join(f.parent,'different-capital-research');
 const changed={experiment:{...f.options.experiment,root:thirdRoot,experimentId:'third',portfolioConfig:{initialCash:250000}}};
 const c=runUnifiedStrategyProject(h,changed);
 assert.notEqual(c.report.audit.runId,a.report.audit.runId);
 assert.notEqual(c.report.strategyComparison.fairComparisonGroup.fingerprint,a.report.strategyComparison.fairComparisonGroup.fingerprint);
 for(const row of Object.values(c.report.independentPortfolios.systems))assert.equal(row.metrics.initialCash,250000);
 for(const row of Object.values(a.report.independentPortfolios.systems))assert.equal(row.metrics.initialCash,1000000);
 for(const x of [a,b,c]){
  assert.equal(x.report.independentPortfolios.canTrade,false);
  assert.equal(x.rankingAuthorized,false);
  assert.equal(Object.hasOwn(x.report,'paper'),false);
 }
 assert.deepEqual(bytes(f.root),original);
 assert.deepEqual(bytes(secondRoot),secondBytes);
 assert.deepEqual(h,initial);
});

test('C05 original personal-account shaped directory is never a research journal, and neighboring account bytes stay unchanged',t=>{
 const f=fixture(t),h=history(),personal=path.join(f.parent,'personal-account');
 fs.mkdirSync(personal,{mode:0o700});
 const file=path.join(personal,'paper.json'),sentinel=Buffer.from(JSON.stringify({accounts:{personal:{cash:12345,positions:{'600001':100},trades:[]}}}));
 fs.writeFileSync(file,sentinel,{mode:0o600});
 assert.throws(()=>runUnifiedStrategyProject(h,{experiment:{...f.options.experiment,root:personal}}),/研究历史目录损坏或超限/);
 assert.deepEqual(fs.readdirSync(personal),['paper.json']);assert.deepEqual(fs.readFileSync(file),sentinel);
 const valid=runUnifiedStrategyProject(h,f.options);
 assert.equal(valid.experiment.state,'completed-research-not-certified');assert.equal(valid.report.independentPortfolios.canTrade,false);
 assert.deepEqual(fs.readdirSync(personal),['paper.json']);assert.deepEqual(fs.readFileSync(file),sentinel);
});

// The native daily runner loads this root module directly. It must be part of
// the frozen program, even though it is outside src/ and strategies/.
test('analysis dependency changes cannot reuse the same registered experiment',t=>{
 const f=fixture(t),h=history();runUnifiedStrategyProject(h,f.options);const before=bytes(f.root),ctx=context(h,f.options);
 const fault=changeObservedSourceRead('analysis.js');
 try{assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{throw Error('must not replay');}),/已冻结/);assert.ok(fault.changed()>0);}
 finally{fault.restore();}
 assert.deepEqual(bytes(f.root),before);
});
test('analysis dependency changes during replay retain FAILED and no result',t=>{
 const f=fixture(t),h=history(),ctx=context(h,f.options),report=validExecution(ctx);let fault;
 try{assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{fault=changeObservedSourceRead('analysis.js');return report;}),/源码观察发生变化/);}
 finally{fault?.restore();}
 assert.ok(fault.changed()>0);assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.FAILED]);
});

// These exact public Git catalogues feed the report's optional market-quality
// lineage path. Only the observer's read buffer is changed; no JSON is written.
for(const relative of ['config/data-source-registry-2026.json','config/data-source-catalog.json']){
 test('public configuration frozen identity rejects changes: '+relative,t=>{
  const f=fixture(t),h=history();runUnifiedStrategyProject(h,f.options);const before=bytes(f.root),ctx=context(h,f.options);
  const fault=changeObservedSourceRead(relative);
  try{assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{throw Error('must not replay');}),/已冻结/);assert.ok(fault.changed()>0);}
  finally{fault.restore();}
  assert.deepEqual(bytes(f.root),before);
 });
 test('public configuration during replay retains FAILED without result: '+relative,t=>{
  const f=fixture(t),h=history(),ctx=context(h,f.options),report=validExecution(ctx);let fault;
  try{assert.throws(()=>E.runRegisteredExperiment(ctx,()=>{fault=changeObservedSourceRead(relative);return report;}),/源码观察发生变化/);}
  finally{fault?.restore();}
  assert.ok(fault.changed()>0);assert.deepEqual(S.readEvents(f.root).map(e=>e.data.type),[E.REGISTER,E.FAILED]);
 });
}
