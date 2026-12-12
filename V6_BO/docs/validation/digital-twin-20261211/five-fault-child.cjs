'use strict';
// One actual private full-service group; original helper text is executed unchanged.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),cp=require('node:child_process');
const {createRequire}=require('node:module');
const ROOT=path.resolve(__dirname,'../../../..'),APP=path.join(ROOT,'V6_BO'),PRIVATE=process.env.DTL_COMPOUND_PRIVATE;
if(!PRIVATE||!path.isAbsolute(PRIVATE)||(fs.statSync(PRIVATE).mode&0o777)!==0o700)throw Error('DTL_PRIVATE_PARENT');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),now=()=>process.hrtime.bigint().toString();
const save=(name,value)=>fs.writeFileSync(path.join(PRIVATE,name),typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
const helperPath=path.join(APP,'tests/helpers/worker-admission-fixture.js'),preloadPath=path.join(APP,'tests/helpers/worker-admission-fixture-preload.cjs');
const helperRaw=fs.readFileSync(helperPath),preloadRaw=fs.readFileSync(preloadPath),patch=require('./five-fault-preload.cjs').build(preloadRaw.toString());
const result={schemaVersion:1,classification:'one-five-fault-synthetic-component-combination-not-production',steps:[],startedAt:Date.now(),helperSourceSha256:sha(helperRaw),preloadOriginalSha256:sha(preloadRaw),preloadInjectedSha256:sha(patch.source),patchEdits:patch.edits.map(({label,before,after})=>({label,beforeSha256:sha(before),afterSha256:sha(after)})),serverSpawns:0,preparationDiskJobs:0,concurrentDiskAttempts:0,factorWorkGroups:0,riskHttpRequests:0,newMarketResearch:0,newAcquisitions:0,newModelTraining:0,realMessages:0,realTrades:0,productionOperations:0,newFees:0};
save('preload.original.cjs',preloadRaw);save('preload.injected.cjs',patch.source);save('preload.edits.json',patch.edits);
let localTransportServer=null;let service=null,server=null,spawnRecord=null,preloadCopies=0,rssTimer=null,rssExceeded=false;const rssSamples=[],logEnds=[];let currentStage='before-private-service';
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
 currentStage='boot-original-private-service';service=await fixture.createFixtureService({adaptive:false,singleCpu:true});
 const token=await service.login(),before=await service.command('stats');save('budget.before.private.json',before);
 requireCondition(before.logicalCpus===1&&before.budget.background.maxWorkers===2&&before.budget.risk.maxWorkers===1,'ORIGINAL_BUDGET');
 currentStage='prepare-original-cache';const prep=await service.command('dtl-disk',{fault:false});save('disk.preparation.private.json',prep);
 requireCondition(prep.result.saved?.length===1,'PREP_SAVE');const cachePath=path.join(service.root,'data','dtl-compound-cache','600000.json');save('cache.before.raw',fs.readFileSync(cachePath));
 const http=require('node:http'),{createMarketRequestGovernor}=require(path.join(APP,'src/core/market-request-governor')),{createQueue}=require(path.join(APP,'feishuq'));
 const trace=[],note=(event,extra={})=>{const row={event,atNs:now(),...extra};trace.push(row);return row;};
 let receiverCount=0;const local=localTransportServer=http.createServer((req,res)=>{let b='';req.on('data',x=>b+=x);req.on('end',()=>{
  const isMarket=req.url==='/synthetic-market',status=isMarket?429:++receiverCount===1?400:200;
  note('loopback-request',{route:isMarket?'synthetic-market':'synthetic-notice',status,bodySha256:sha(b)});
  setTimeout(()=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify({synthetic:true,status}));note('loopback-response',{status,route:isMarket?'synthetic-market':'synthetic-notice'});},isMarket?20:40);
 });});
 await new Promise((resolve,reject)=>{local.once('error',reject);local.listen(0,'127.0.0.1',resolve);});
 const url='http://127.0.0.1:'+local.address().port;
 const request=(route,body='')=>new Promise((resolve,reject)=>{const started=note('transport-start',{route});const q=http.request(url+route,{method:body?'POST':'GET',agent:false,timeout:3000},res=>{let raw='';res.on('data',x=>raw+=x);res.on('end',()=>resolve({startNs:started.atNs,endNs:now(),status:res.statusCode,bodySha256:sha(raw)}));});q.once('error',reject);q.once('timeout',()=>q.destroy(Error('synthetic loopback timeout')));q.end(body);});
 const govdir=path.join(PRIVATE,'governor');fs.mkdirSync(govdir,{mode:0o700});const governor=createMarketRequestGovernor({stateFile:path.join(govdir,'cooldown.json')});
 const {stocksFor}=require('./scan-pressure.cjs');const up=stocksFor({n:300,direction:'up'}).stocks,down=stocksFor({n:300,direction:'down'}).stocks;
 for(let i=0;i<down.length;i++){const symbol=String(600300+i);down[i].symbol=symbol;down[i].name='明确合成下跌'+symbol;for(const b of down[i].bars)b.symbol=symbol;}
 const stocks=[...up,...down];result.marketInput={stocks:600,barsPerStock:61,up:300,down:300,constructedLastBarChange:'about+/-9%',source:'simulated',now:Date.parse('2026-11-04T15:00:00+08:00'),inputSha256:sha(JSON.stringify(stocks)),historicalData:false};save('synthetic-market-input.raw.json',{stocks,now:result.marketInput.now});
 currentStage='one-five-fault-window';await service.command('five-market-start',{stocks,now:result.marketInput.now});const ready=await service.command('five-market-ready');requireCondition(ready?.kind==='scan-start','SCAN_STARTED');
 const marketFailure=governor.run(url+'/synthetic-market',async receipt=>{const response=await request('/synthetic-market');result.networkTransport=response;governor.checkResponse(url+'/synthetic-market',response.status,{});return response;}).then(()=>({unexpectedSuccess:true}),e=>{const failed=note('market-restriction-observed',{code:e.code,status:e.status,resumeAt:e.resumeAt});return {...failed,errorCode:e.code,status:e.status};});
 const callbacks=[],notifyAttempts=[];let firstFailureResolve;const firstFailure=new Promise(r=>{firstFailureResolve=r;});const completeQueue=new Promise(resolve=>{
  const queue=createQueue((text,done)=>{const started=note('notification-send-start',{bodySha256:sha(text)});request('/synthetic-notice',text).then(response=>{notifyAttempts.push({...response,startedNs:started.atNs});done(response.status===200,'local synthetic recipient HTTP '+response.status);},()=>done(false,'local synthetic recipient request failed'));});
  result.notification={before:queue.stats()};let remaining=3;for(let i=0;i<3;i++)queue.send('DTL SYNTHETIC market risk '+(i===0?'negative-first':'follow-'+i)+' input='+result.marketInput.inputSha256,(ok,info)=>{const row=note('notification-callback',{id:i,ok,info});callbacks.push(row);if(i===0)firstFailureResolve(row);if(--remaining===0){result.notification.after=queue.stats();resolve({callbacks,notifyAttempts});}},{priority:i===1?'P0':'P2'});
  result.notification.afterEnqueue=queue.stats();
 });
 const [network,noticeFailure]=await Promise.all([marketFailure,firstFailure]);result.network=network;result.noticeFailure=noticeFailure;
 requireCondition(network.errorCode==='MARKET_RESTRICTED'&&network.status===429&&noticeFailure.ok===false,'ACTUAL_NEGATIVE_RECEIPTS');
 currentStage='disk-backlog-risk-with-existing-faults';const diskPromise=service.command('dtl-disk',{fault:true}),backlogPromise=service.command('five-backlog');const riskStartNs=now();const riskPromise=service.request('/api/research/risk-center?advanced=1',{token}).then(response=>({startNs:riskStartNs,endNs:now(),response}));
 const [disk,backlog,risk,scan,notices]=await Promise.all([diskPromise,backlogPromise,riskPromise,service.command('five-market-wait'),completeQueue]);
 save('disk.attempt.private.json',disk);save('backlog.private.json',backlog);save('risk.http.private.json',risk);save('scan.summary.private.json',scan);save('local-fault-trace.private.json',trace);
 result.scan=scan;result.backlog=backlog;result.notification={...result.notification,...notices,externalDeliveryConfirmed:false};
 const final=await service.command('dtl-state'),after=await service.command('stats');save('budget.after.private.json',after);save('state.after.private.json',final);
 result.disk={startNs:disk.startNs,endNs:disk.endNs,ok:disk.result.ok,saved:disk.result.saved?.length??null,skipped:disk.result.skipped?.length??null,skipOutcomes:disk.result.skipped?.map(x=>({code:x.code,outcome:x.outcome??null,reason:x.reason}))??[],trace:final.trace};
 result.cachePreserved=JSON.stringify(prep.cache)===JSON.stringify(final.cache);result.cacheNames=final.cacheNames;save('cache.after.raw',fs.readFileSync(cachePath));
 result.budget={before:before.budget,after:after.budget};const advanced=risk.response.value?.result?.advancedAccounts;result.risk={startNs:risk.startNs,endNs:risk.endNs,httpStatus:risk.response.status,bodyOk:risk.response.value?.ok??null,advancedStatus:advanced?.status??null,canTrade:advanced?.canTrade??null,writesAccount:advanced?.writesAccount??null};
 const blockedStart=now();let afterCooldownCalls=0;result.cooldownProbe=await governor.run(url+'/synthetic-market',()=>{afterCooldownCalls++;throw Error('not expected under original cooldown');}).then(()=>({unexpectedSuccess:true}),e=>({code:e.code,status:e.status,atNs:now(),transportCalls:afterCooldownCalls}));
 result.governorStats={state:governor.state(url+'/synthetic-market'),measure:governor.measure(url+'/synthetic-market'),customLoopbackHttpNotARegisteredNodeHttpsConsumer:true};result.trace=trace;result.networkFaultWindow={startNs:network.atNs,endNs:now(),meaning:'actual429 caused original persisted60000ms cooldown; no virtual clock advance/recovery attempted'};
 const failure=final.trace.filter(x=>x.event==='synthetic-target-file-fsync-EIO'),f=failure[0]&&BigInt(failure[0].atNs),firstBacklog=backlog.events.length?backlog.events.map(x=>BigInt(x.settledNs)).reduce((a,b)=>a<b?a:b):null,recoveredNotice=callbacks.find(x=>x.ok===true),pointWithin=(a,b)=>f!==undefined&&a&&b&&f>=BigInt(a)&&f<=BigInt(b);
 result.overlap={storageFaultInsideActualExtremeScan:pointWithin(scan.startNs,scan.endNs),storageFaultAfterActual429BeforeCooldownProbe:pointWithin(network.atNs,blockedStart),storageFaultWhileActualWorkspaceTasksPending:pointWithin(backlog.enqueuedNs,firstBacklog?.toString()),storageFaultAfterNotificationFailureBeforeFirstRecovery:pointWithin(noticeFailure.atNs,recoveredNotice?.atNs),storageFaultInsideRiskHttp:pointWithin(risk.startNs,risk.endNs)};
 result.criteria={actualOriginalScan:scan.kind==='scan-result'&&scan.total===600&&scan.simulated===600&&scan.inputSha256===result.marketInput.inputSha256&&scan.cpuTicks>0,actualNetworkRestriction:network.errorCode==='MARKET_RESTRICTED'&&result.networkTransport?.status===429&&result.cooldownProbe.transportCalls===0,actualTaskBacklog:backlog.events.length===2&&backlog.overflow.code==='WORKSPACE_BUSY',actualStorageFailure:failure.length===1&&failure[0].scopeVerified&&disk.result.saved?.length===0&&disk.result.skipped?.length===1&&result.cachePreserved,actualNotificationFailure:callbacks[0]?.id===0&&callbacks[0]?.ok===false&&notifyAttempts[0]?.status===400&&result.notification.after.queued===0,coreRiskAvailable:risk.response.status===200&&risk.response.value?.ok===true&&advanced?.canTrade===false&&advanced?.writesAccount===false,allLeasesReleased:after.budget.background.active===0&&after.budget.risk.active===0,fiveConditionsOverlap:Object.values(result.overlap).every(Boolean),rssGuardNotTriggered:!rssExceeded};
 const scanFile=path.join(service.root,'tmp','five-fault-scan.raw.json');if(fs.existsSync(scanFile))save('scan.full.synthetic.raw.json',fs.readFileSync(scanFile));
 result.state=Object.values(result.criteria).every(Boolean)?'passed-limited-five-fault-overlap':'partial-or-failed-preserved';result.completeFiveFaultGroup=true;
 await new Promise(resolve=>local.close(resolve));
}
main().catch(error=>{result.state='unexpected-or-precondition-failure-preserved';result.error={stage:currentStage,name:error.name,code:error.code??null,message:String(error.message).startsWith('DTL_')?error.message:'original error retained privately'};save('error.private.json',{name:error.name,code:error.code??null,message:error.message,stack:error.stack});process.exitCode=1;}).finally(async()=>{
 currentStage='cleanup';if(localTransportServer)await new Promise(resolve=>localTransportServer.close(resolve));if(rssTimer)clearInterval(rssTimer);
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
 if(result.state!=='passed-limited-five-fault-overlap')process.exitCode=1;
 console.log(JSON.stringify(result));
});
