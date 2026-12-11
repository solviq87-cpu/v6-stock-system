'use strict';
// One actual private full-service group; original helper text is executed unchanged.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),cp=require('node:child_process');
const {createRequire}=require('node:module');
const ROOT=path.resolve(__dirname,'../../../..'),APP=path.join(ROOT,'V6_BO'),PRIVATE=process.env.DTL_COMPOUND_PRIVATE;
if(!PRIVATE||!path.isAbsolute(PRIVATE)||(fs.statSync(PRIVATE).mode&0o777)!==0o700)throw Error('DTL_PRIVATE_PARENT');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),now=()=>process.hrtime.bigint().toString();
const save=(name,value)=>fs.writeFileSync(path.join(PRIVATE,name),typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
const helperPath=path.join(APP,'tests/helpers/worker-admission-fixture.js'),preloadPath=path.join(APP,'tests/helpers/worker-admission-fixture-preload.cjs');
const helperRaw=fs.readFileSync(helperPath),preloadRaw=fs.readFileSync(preloadPath),patch=require('./compound-worker-preload.cjs').build(preloadRaw.toString());
const result={schemaVersion:1,classification:'single-synthetic-real-worker-disk-EIO-risk-HTTP-combination-not-production',steps:[],startedAt:Date.now(),helperSourceSha256:sha(helperRaw),preloadOriginalSha256:sha(preloadRaw),preloadInjectedSha256:sha(patch.source),patchEdits:patch.edits.map(({label,before,after})=>({label,beforeSha256:sha(before),afterSha256:sha(after)})),serverSpawns:0,preparationDiskJobs:0,concurrentDiskAttempts:0,factorWorkGroups:0,riskHttpRequests:0,newMarketResearch:0,newAcquisitions:0,newModelTraining:0,realMessages:0,realTrades:0,productionOperations:0,newFees:0};
save('preload.original.cjs',preloadRaw);save('preload.injected.cjs',patch.source);save('preload.edits.json',patch.edits);
let service=null,server=null,spawnRecord=null,preloadCopies=0,rssTimer=null,rssExceeded=false;const rssSamples=[],logEnds=[];let currentStage='before-private-service';
const sourceInventory=JSON.parse(fs.readFileSync(path.join(PRIVATE,'source-code-before.json')));
function requireCondition(value,label){if(!value)throw Object.assign(Error('DTL_'+label),{code:'DTL_CONTROL_DIFFERENCE'});}
function stage(id,actual){result.steps.push({id,actual});}
function fileInfo(p){const b=fs.readFileSync(p),s=fs.lstatSync(p);return {sha256:sha(b),bytes:b.length,ino:s.ino,mode:s.mode&0o777};}
function recordServer(child,options){
 server=child;result.serverSpawns++;requireCondition(result.serverSpawns===1,'ONLY_ONE_SERVER_ALLOWED');
 const startText=fs.readFileSync('/proc/'+child.pid+'/stat','utf8');const parts=startText.slice(startText.lastIndexOf(')')+2).split(' ');
 spawnRecord={pid:child.pid,startTicks:parts[19],processGroup:child.pid,atNs:now(),cwd:options.cwd};
 fs.appendFileSync(path.join(PRIVATE,'children.ndjson'),JSON.stringify(spawnRecord)+'\n',{mode:0o600});
 const captured={};
 for(const stream of ['stdout','stderr']){
  const file=path.join(PRIVATE,'server.'+stream+'.raw'),fd=fs.openSync(file,'wx',0o600);let bytes=0;
  child[stream].on('data',chunk=>{fs.writeSync(fd,chunk);bytes+=chunk.length;});
  logEnds.push(new Promise(resolve=>child[stream].once('end',()=>{fs.fsyncSync(fd);fs.closeSync(fd);captured[stream]={bytes,sha256:sha(fs.readFileSync(file))};resolve();})));
 }
 child.once('exit',(code,signal)=>{result.serverExit={code,signal,atNs:now(),meaning:'original fixture cleanup may SIGKILL this isolated service; not a simulated production crash'};});
 rssTimer=setInterval(()=>{
  try{const text=fs.readFileSync('/proc/'+child.pid+'/status','utf8'),match=/^VmRSS:\s*(\d+) kB$/m.exec(text);if(!match)return;const kib=Number(match[1]);rssSamples.push({atNs:now(),rssKiB:kib});
   if(kib>512*1024&&!rssExceeded){rssExceeded=true;result.rssGuardTriggered={atNs:now(),rssKiB:kib};process.kill(-child.pid,'SIGKILL');}
  }catch{}
 },10);
 result.capture={privateFiles:['server.stdout.raw','server.stderr.raw'],scope:'complete raw streams from actual spawn; helper last16KiB is not the evidence source'};
}
const fsProxy=new Proxy(fs,{get(target,key){
 if(key!=='copyFileSync')return Reflect.get(target,key);
 return function(from,to,...rest){
  if(path.resolve(String(from))!==preloadPath)return fs.copyFileSync(from,to,...rest);
  requireCondition(path.basename(String(to))==='worker-admission-fixture.cjs','PRELOAD_TARGET_BASENAME');
  const parent=path.dirname(path.resolve(String(to)));requireCondition(path.dirname(parent)===require('node:os').tmpdir()&&path.basename(parent).startsWith('v6-full-server-smoke-'),'PRELOAD_NEW_PRIVATE_FIXTURE');
  requireCondition((fs.lstatSync(parent).mode&0o777)===0o700&&!fs.existsSync(to),'PRELOAD_FRESH_TARGET');
  requireCondition(++preloadCopies===1,'PRELOAD_COPY_ONCE');fs.writeFileSync(to,patch.source,{flag:'wx',mode:0o600});result.preloadCopiedToFreshFixture=true;
 };
}});
const cpProxy=new Proxy(cp,{get(target,key){
 if(key!=='spawn')return Reflect.get(target,key);
 return function(file,args,options){
  requireCondition(file==='/usr/bin/python3'&&args[0]===path.join(APP,'tests/helpers/deny-network-connect.py')&&options?.detached===true,'ORIGINAL_KERNEL_WRAPPER');
  requireCondition(args.includes('/usr/bin/taskset')&&args.includes('-c'),'SINGLE_CPU_ORIGINAL_HELPER');
  requireCondition(args.at(-1)==='server.js'&&options.cwd&&path.basename(options.cwd).startsWith('v6-full-server-smoke-'),'PRIVATE_SERVER_COMMAND');
  const copied=[];for(const row of sourceInventory){
   if(!row.clonedByOriginalHelper)continue;const dest=path.join(options.cwd,row.path.slice('V6_BO/'.length));const b=fs.readFileSync(dest);requireCondition(sha(b)===row.sha256,'PRIVATE_CODE_IDENTITY');copied.push({path:row.path,sha256:sha(b),bytes:b.length});
  }
  save('private-code-before-start.json',copied);save('private-isolation-guard.cjs',fs.readFileSync(path.join(options.cwd,'smoke-isolation.cjs')));
  requireCondition(sha(fs.readFileSync(path.join(options.cwd,'worker-admission-fixture.cjs')))===result.preloadInjectedSha256,'PRIVATE_PRELOAD_IDENTITY');
  const child=cp.spawn(file,args,options);recordServer(child,options);return child;
 };
}});
const originalRequire=createRequire(helperPath);const moduleBox={exports:{}};
const sandbox={module:moduleBox,exports:moduleBox.exports,require:name=>name==='node:fs'?fsProxy:name==='node:child_process'?cpProxy:originalRequire(name),__dirname:path.dirname(helperPath),__filename:helperPath,process,Buffer,URL,console,setTimeout,clearTimeout,setInterval,clearInterval};
vm.runInNewContext(helperRaw.toString(),sandbox,{filename:helperPath});const fixture=moduleBox.exports;
async function main(){
 currentStage='boot-and-private-source-guard';service=await fixture.createFixtureService({adaptive:false,singleCpu:true});
 requireCondition(preloadCopies===1&&result.serverSpawns===1,'ONE_FRESH_SERVER');
 const token=await service.login();requireCondition(typeof token==='string'&&token.length>0,'ORIGINAL_FIXTURE_EDIT_LOGIN');
 const before=await service.command('stats');save('budget.before.private.json',before);
 requireCondition(before.logicalCpus===1,'ACTUAL_SINGLE_CPU');requireCondition(before.budget.background.maxWorkers===2&&before.budget.risk.maxWorkers===1,'ORIGINAL_WORKER_LANES');
 currentStage='preparation-disk-save';result.preparationDiskJobs++;const prep=await service.command('dtl-disk',{fault:false});save('disk.preparation.private.json',prep);
 requireCondition(prep.result.ok===true&&prep.result.saved?.length===1,'PREP_DISK_NOT_SAVED');requireCondition(prep.cache,'PREP_CACHE_ABSENT');result.retainedCacheBefore=prep.cache;
 const cachePath=path.join(service.root,'data','dtl-compound-cache','600000.json');save('cache.before.raw',fs.readFileSync(cachePath));
 stage('private-preparation',{saved:1,cache:prep.cache,sourcePrivateAccounts:'fresh synthetic fixture only',kernelIsolation:'original server wrapper ran negative control before exec; all server workers inherit denial'});
 currentStage='single-real-cpu-disk-risk-window';const payload=fixture.factorPayload(100);result.factorInputFingerprint=sha(JSON.stringify(payload));result.factorWorkGroups++;
 await service.command('work-start',{payload,jobs:1,repetitions:128});const began=await service.command('dtl-cpu-ready');result.cpuStartObserved=began;
 result.concurrentDiskAttempts++;const diskPromise=service.command('dtl-disk',{fault:true});
 result.riskHttpRequests++;const riskStartNs=now();const riskPromise=service.request('/api/research/risk-center?advanced=1',{token}).then(response=>({startNs:riskStartNs,endNs:now(),response}));
 const settled=await Promise.allSettled([diskPromise,riskPromise]);
 if(settled[0].status==='rejected')throw settled[0].reason;if(settled[1].status==='rejected')throw settled[1].reason;
 const disk=settled[0].value,risk=settled[1].value;save('disk.attempt.private.json',disk);save('risk.http.private.json',risk);
 result.disk={startNs:disk.startNs,endNs:disk.endNs,originalOk:disk.result.ok,savedCount:disk.result.saved?.length??null,skippedCount:disk.result.skipped?.length??null,skipOutcomes:disk.result.skipped?.map(x=>({code:x.code,outcome:x.outcome??null,reason:x.reason}))??[],trace:disk.trace,cacheAfter:disk.cache};
 const advanced=risk.response.value?.result?.advancedAccounts;
 result.risk={startNs:risk.startNs,endNs:risk.endNs,httpStatus:risk.response.status,bodyOk:risk.response.value?.ok??null,cacheControl:risk.response.headers['cache-control']??null,advancedStatus:advanced?.status??null,canTrade:advanced?.canTrade??null,writesAccount:advanced?.writesAccount??null};
 const work=await service.command('work-wait');save('work.full.private.json',work);const final=await service.command('dtl-state');const after=await service.command('stats');save('budget.after.private.json',after);save('state.after.private.json',final);
 result.work={complete:work.complete,completedJobs:work.results.length,errors:work.errors,maxBackground:work.maxBackground,maxRisk:work.maxRisk,results:work.results.map(x=>({id:x.id,digest:x.digest,available:x.available,cpuStartNs:x.cpuStartNs,cpuEndNs:x.cpuEndNs,userCpuTicks:x.userCpuTicks,systemCpuTicks:x.systemCpuTicks})),sourceHashes:work.sourceHashes};
 const cpu=result.work.results[0],faults=final.trace.filter(x=>x.event==='synthetic-target-file-fsync-EIO');result.disk.trace=final.trace;
 const riskCount=b=>b.jobs.find(x=>x.type==='advanced-account-risk').admitted;
 result.budget={before:before.budget,after:after.budget,riskWorkersActuallyAdmitted:riskCount(after.budget)-riskCount(before.budget)};
 result.retainedCacheAfter=final.cache;result.cacheNamesAfter=final.cacheNames;save('cache.after.raw',fs.readFileSync(cachePath));
 const interval=(start,end)=>[BigInt(start),BigInt(end)];const overlap=(a,b)=>a[0]<b[1]&&b[0]<a[1];
 if(cpu&&faults.length===1){
  const ci=interval(cpu.cpuStartNs,cpu.cpuEndNs),di=interval(disk.startNs,disk.endNs),ri=interval(risk.startNs,risk.endNs),f=BigInt(faults[0].atNs);
  result.overlap={cpuAndDisk:overlap(ci,di),cpuAndRisk:overlap(ci,ri),diskAndRisk:overlap(di,ri),threeOperationWindow:[ci[0],di[0],ri[0]].reduce((a,b)=>a>b?a:b)<[ci[1],di[1],ri[1]].reduce((a,b)=>a<b?a:b),faultInsideCpu:f>=ci[0]&&f<=ci[1],faultInsideRiskRequest:f>=ri[0]&&f<=ri[1],strictFaultDuringCpuAndRisk:f>=ci[0]&&f<=ci[1]&&f>=ri[0]&&f<=ri[1]};
 }
 result.criteria={oneCpuRealFactorJob:work.complete===true&&work.errors.length===0&&work.results.length===1&&cpu?.available===128&&cpu.userCpuTicks+cpu.systemCpuTicks>0,oneDiskTargetEio:faults.length===1&&faults[0].scopeVerified===true,originalDiskBatchDistinguished:disk.result.ok===true&&disk.result.saved?.length===0&&disk.result.skipped?.length===1,oldCacheBytesAndInode:JSON.stringify(prep.cache)===JSON.stringify(final.cache),noCacheTempRemains:final.cacheNames.length===1&&final.cacheNames[0]==='600000.json',riskHttpValidWithoutTrading:risk.response.status===200&&risk.response.value?.ok===true&&advanced?.canTrade===false&&advanced?.writesAccount===false&&!['busy','invalid-context'].includes(advanced?.status),oneActualReservedRiskWorker:result.budget.riskWorkersActuallyAdmitted===1,allLeasesReleased:after.budget.background.active===0&&after.budget.risk.active===0,strictSimultaneousFault:result.overlap?.strictFaultDuringCpuAndRisk===true&&!rssExceeded};
 stage('actual-combination',{criteria:result.criteria,overlap:result.overlap??null});result.state=Object.values(result.criteria).every(Boolean)?'passed-limited-same-window-combination':'partial-or-failed-preserved';
}
main().catch(error=>{result.state='unexpected-or-precondition-failure-preserved';result.error={stage:currentStage,name:error.name,code:error.code??null,message:String(error.message).startsWith('DTL_')?error.message:'original error retained privately'};save('error.private.json',{name:error.name,code:error.code??null,message:error.message,stack:error.stack});process.exitCode=1;}).finally(async()=>{
 currentStage='cleanup';if(rssTimer)clearInterval(rssTimer);
 try{if(service){
  const copied=JSON.parse(fs.readFileSync(path.join(PRIVATE,'private-code-before-start.json')));for(const row of copied){const p=path.join(service.root,row.path.slice('V6_BO/'.length));requireCondition(sha(fs.readFileSync(p))===row.sha256,'PRIVATE_CORE_MUTATION');}
  result.privateExecutableBytesUnchanged=true;
  const trace=path.join(service.root,'tmp','dtl-disk-trace.ndjson');if(fs.existsSync(trace))save('disk.trace.raw',fs.readFileSync(trace));
  const violations=path.join(service.root,'isolation-violations.log');save('isolation-violations.raw',fs.existsSync(violations)?fs.readFileSync(violations):Buffer.alloc(0));
  await service.close();result.originalHelperCleanupAndSourceInventoryPassed=true;
 }}catch(error){result.cleanupError={name:error.name,code:error.code??null,message:String(error.message).startsWith('DTL_')?error.message:'original cleanup error retained privately'};save('cleanup-error.private.json',{message:error.message,stack:error.stack});try{if(service)await service.close();}catch(second){save('cleanup-second-error.private.json',{message:second.message,stack:second.stack});}process.exitCode=1;result.state='cleanup-or-source-inventory-failure-preserved';}
 await Promise.allSettled(logEnds);save('rss.samples.private.json',rssSamples);result.rss={sampleCount:rssSamples.length,maximumSampledKiB:rssSamples.length?Math.max(...rssSamples.map(x=>x.rssKiB)):null,stopThresholdKiB:512*1024,triggered:rssExceeded,scope:'sampled full-server process including worker threads; not hard RSS limit or host peak'};
 result.fullPrivateLogs=['stdout','stderr'].map(x=>({stream:x,...(fs.existsSync(path.join(PRIVATE,'server.'+x+'.raw'))?fileInfo(path.join(PRIVATE,'server.'+x+'.raw')):{notCreated:true})}));result.finishedAt=Date.now();
 result.rawLogsPubliclyRepublished=false;result.oldB31BenchmarkCalled=false;
 if(result.state!=='passed-limited-same-window-combination')process.exitCode=1;
 console.log(JSON.stringify(result));
});
