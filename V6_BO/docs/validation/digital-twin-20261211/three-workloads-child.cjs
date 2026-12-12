'use strict';
// One actual private full-service group; original helper text is executed unchanged.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),cp=require('node:child_process');
const {createRequire}=require('node:module');
const ROOT=path.resolve(__dirname,'../../../..'),APP=path.join(ROOT,'V6_BO'),PRIVATE=process.env.DTL_THREE_PRIVATE;
if(!PRIVATE||!path.isAbsolute(PRIVATE)||(fs.statSync(PRIVATE).mode&0o777)!==0o700)throw Error('DTL_PRIVATE_PARENT');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),now=()=>process.hrtime.bigint().toString();
const save=(name,value)=>fs.writeFileSync(path.join(PRIVATE,name),typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
const helperPath=path.join(APP,'tests/helpers/worker-admission-fixture.js'),preloadPath=path.join(APP,'tests/helpers/worker-admission-fixture-preload.cjs');
const helperRaw=fs.readFileSync(helperPath),preloadRaw=fs.readFileSync(preloadPath),patch=require('./three-workloads-preload.cjs').build(preloadRaw.toString());
const result={schemaVersion:1,classification:'one-synthetic-quote-backtest-knowledge-resource-group-not-production',startedAt:Date.now(),helperSourceSha256:sha(helperRaw),preloadOriginalSha256:sha(preloadRaw),preloadInjectedSha256:sha(patch.source),patchEdits:patch.edits.map(({label,before,after})=>({label,beforeSha256:sha(before),afterSha256:sha(after)})),serverSpawns:0,realAcquisitions:0,trainingRuns:0,realMessages:0,realTrades:0,productionOperations:0,newFees:0};
save('preload.original.cjs',preloadRaw);save('preload.injected.cjs',patch.source);save('preload.edits.json',patch.edits);
let localTransportServer=null;let service=null,server=null,spawnRecord=null,preloadCopies=0,rssTimer=null,rssExceeded=false;const rssSamples=[],logEnds=[];let currentStage='before-private-service';
const sourceInventory=JSON.parse(fs.readFileSync(path.join(PRIVATE,'source-code-before.json')));
function requireCondition(value,label){if(!value)throw Object.assign(Error('DTL_'+label),{code:'DTL_CONTROL_DIFFERENCE'});}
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
  try{const text=fs.readFileSync('/proc/'+child.pid+'/status','utf8'),match=/^VmRSS:\s*(\d+) kB$/m.exec(text);if(!match)return;const kib=Number(match[1]);rssSamples.push({atNs:now(),serviceRssKiB:kib,orchestratorRssKiB:Math.round(process.memoryUsage().rss/1024)});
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
 const before=await service.command('stats');save('budget.before.private.json',before);requireCondition(before.logicalCpus===1&&before.budget.background.maxWorkers===2,'ORIGINAL_SINGLE_CPU_POOL');
 const dates=Array.from({length:96},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
 const history={source:'fixture',priceBasis:'unadjusted',asOf:dates.at(-1),stocks:Array.from({length:6},(_,j)=>({code:String(600000+j),name:'明确人工回放'+j,market:'main',priceBasis:'unadjusted',bars:dates.map((date,i)=>{const close=Math.round((10+j+i*.02)*100)/100;return {date,open:Math.round((close-.01)*100)/100,high:Math.round((close+.2)*100)/100,low:Math.round((close-.2)*100)/100,close,volume:1000000,priceBasis:'unadjusted'};})})),universeHistory:Array.from({length:6},(_,j)=>({symbol:String(600000+j),from:dates[0],through:dates.at(-1),eligible:true,source:'explicit-synthetic-resource-fixture',knownAt:dates[0]+'T09:00:00+08:00'}))};
 const factory=require(path.join(APP,'tests/helpers/research-workspace-fixtures'));const knowledgeInputs=Array.from({length:12},(_,i)=>factory.fixture({index:70,symbol:String(600100+i),provider:'tencent'}));
 result.input={historySha256:sha(JSON.stringify(history)),knowledgeInputsSha256:sha(JSON.stringify(knowledgeInputs)),backtestStocks:6,barsEach:96,knowledgeOriginalFixtureCount:12,source:'explicit-artificial-only',factoryUnmodified:true,noKnownNegativeFlagsRemoved:true};save('backtest-input.synthetic.json',history);save('knowledge-inputs.synthetic.json',knowledgeInputs);
 const http=require('node:http'),{parse}=require(path.join(APP,'src/core/public-market')),{validateSnapshot,analyze}=require(path.join(APP,'src/core/parallel-market'));
 const quoteServer=localTransportServer=http.createServer((req,res)=>{const t=new Date(Date.now()+28800000).toISOString().replace(/[-:T]/g,'').slice(0,14),fields=Array(46).fill('0');fields[1]='EXPLICIT SYNTHETIC';fields[2]='600000';fields[3]='10.02';fields[4]='10';fields[6]='1000';fields[30]=t;setTimeout(()=>{res.writeHead(200,{'content-type':'text/plain'});res.end('v_sh600000="'+fields.join('~')+'";');},25);});
 await new Promise((resolve,reject)=>{quoteServer.once('error',reject);quoteServer.listen(0,'127.0.0.1',resolve);});const endpoint='http://127.0.0.1:'+quoteServer.address().port+'/explicit-synthetic-wire';
 const get=()=>new Promise((resolve,reject)=>{const startNs=now(),req=http.get(endpoint,{agent:false,timeout:3000},res=>{const chunks=[];let size=0;res.on('data',x=>{size+=x.length;if(size>4096){req.destroy(Error('synthetic quote body bound'));return;}chunks.push(x);});res.on('end',()=>resolve({startNs,receivedNs:now(),status:res.statusCode,body:Buffer.concat(chunks)}));});req.once('error',reject);req.once('timeout',()=>req.destroy(Error('synthetic quote timeout')));});
 currentStage='two-original-algorithms-admission';result.created=await service.command('three-start',{history,knowledgeInputs});result.ready=await service.command('three-ready');save('ready.private.json',result.ready);requireCondition(result.ready.length===2&&result.ready.every(x=>x.kind==='ready'),'ORIGINAL_WORKERS_READY');
 result.release=await service.command('three-release');save('budget.release.private.json',result.release);requireCondition(result.release.thirdAdmitted===false,'ORIGINAL_POOL_REJECTS_THIRD');
 currentStage='32-real-parser-cycles-with-two-worker-loads';const quoteCpu=process.cpuUsage(),quoteStartNs=now(),quotes=[],states=[];let quoteFailure=null;
 for(let i=0;i<32;i++){
  try{const received=await get(),parseStartNs=now(),q=parse('tencent',received.body.toString('ascii'),'600000'),observedAt=Date.now(),snapshot=validateSnapshot({schemaVersion:1,provider:'tencent',observedAt,quotes:[q]},'tencent',observedAt),analysis=analyze([{id:'tencent',status:'ok',snapshot}],observedAt);
   const endNs=now();quotes.push({index:i,startNs:received.startNs,receivedNs:received.receivedNs,parseStartNs,endNs,status:received.status,wireSha256:sha(received.body),quoteFingerprint:sha(JSON.stringify(q)),code:q.code,volumeUnit:q.volumeUnit,parsedVolume:q.volume,analysisStatus:analysis[0]?.status??null,canTrade:analysis[0]?.canTrade??null,synthetic:true});save('quote-wire-'+String(i).padStart(2,'0')+'.raw',received.body);states.push(await service.command('three-state'));
  }catch(e){quoteFailure={index:i,name:e.name,code:e.code??null,message:'original parser/validation or loopback failed; original retained privately'};save('quote-error.private.json',{name:e.name,code:e.code??null,message:e.message,stack:e.stack});break;}
 }
 result.quote={startNs:quoteStartNs,endNs:now(),attempted:quotes.length+(quoteFailure?1:0),processed:quotes.length,records:quotes,failure:quoteFailure,orchestratorCpuUsage:process.cpuUsage(quoteCpu),cpuScope:'whole orchestrator during32 quote operations including IPC/sampling/transport; not parser-exclusive CPU'};result.poolObservations=states;save('quote-observations.private.json',result.quote);save('pool-observations.private.json',states);
 const workers=await service.command('three-wait');result.workers=workers;save('workers.actual.private.json',workers);const after=await service.command('stats');result.budget={before:before.budget,after:after.budget};save('budget.after.private.json',after);
 const backtest=workers.find(x=>x.role==='backtest'),learning=workers.find(x=>x.role==='learning');const overlap=(a,b)=>a&&b&&BigInt(a.startNs)<BigInt(b.endNs)&&BigInt(b.startNs)<BigInt(a.endNs);
 result.overlap={backtestAndLearning:overlap(backtest,learning),quoteAndBacktest:overlap(result.quote,backtest),quoteAndLearning:overlap(result.quote,learning),actualQuotesWithinBothWorkerAlgorithms:quotes.filter(q=>backtest?.startNs&&learning?.startNs&&BigInt(q.startNs)>=BigInt(backtest.startNs)&&BigInt(q.endNs)<=BigInt(backtest.endNs)&&BigInt(q.startNs)>=BigInt(learning.startNs)&&BigInt(q.endNs)<=BigInt(learning.endNs)).length,observedBothWorkersActiveDuringQuote:states.some(s=>s.budget?.background.active===2&&s.starts?.length===2&&s.results?.length===0)};
 const cpuPositive=x=>x?.threadCpuTicks&&x.threadCpuTicks.user+x.threadCpuTicks.system>0;
 result.criteria={quoteActualProcessing:quotes.length===32&&quoteFailure===null&&quotes.every(q=>q.status===200&&q.volumeUnit==='share'&&q.parsedVolume===100000&&q.canTrade===false),backtestActualAlgorithm:backtest?.success===true&&backtest.mode==='offline-paper-replay'&&backtest.signals===65&&backtest.equityRows===65&&backtest.provenanceAudit?.ok===true&&cpuPositive(backtest),learningActualAccumulationAndConsumption:learning?.success===true&&learning.analysisSaved===12&&learning.knowledgeSaved===12&&learning.availableContexts===12&&learning.events===24&&learning.processed.every(x=>x.canTrain===false&&x.canTrade===false)&&cpuPositive(learning),originalBudgetEnforced:result.release.thirdAdmitted===false&&result.release.budget.background.active===2,actualThreeWorkloadsOverlap:result.overlap.actualQuotesWithinBothWorkerAlgorithms>0&&result.overlap.observedBothWorkersActiveDuringQuote,leasesReleased:after.budget.background.active===0&&after.budget.risk.active===0,serviceRssGuardNotTriggered:!rssExceeded};
 result.state=Object.values(result.criteria).every(x=>x===true)?'passed-limited-three-actual-workloads':'partial-or-failed-preserved';
 for(const name of ['three-backtest.raw.json','three-backtest-error.private.json','three-learning-error.private.json']){const file=path.join(service.root,'tmp',name);if(fs.existsSync(file))save(name,fs.readFileSync(file));}
 const learningRoot=path.join(service.root,'data','three-learning');if(fs.existsSync(learningRoot)){const files=[];function copy(dir,rel=''){for(const name of fs.readdirSync(dir).sort()){const file=path.join(dir,name),next=path.join(rel,name);if(fs.lstatSync(file).isDirectory())copy(file,next);else{const body=fs.readFileSync(file),dest=path.join(PRIVATE,'learning-journal',next);fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});fs.writeFileSync(dest,body,{flag:'wx',mode:0o600});files.push({name:next,sha256:sha(body),bytes:body.length});}}}copy(learningRoot);result.learningPrivateJournalMembers=files;}
 await new Promise(resolve=>quoteServer.close(resolve));
}
main().catch(error=>{result.state='unexpected-or-precondition-failure-preserved';result.error={stage:currentStage,name:error.name,code:error.code??null,message:String(error.message).startsWith('DTL_')?error.message:'original error retained privately'};save('error.private.json',{name:error.name,code:error.code??null,message:error.message,stack:error.stack});process.exitCode=1;}).finally(async()=>{
 currentStage='cleanup';if(localTransportServer)await new Promise(resolve=>localTransportServer.close(resolve));if(rssTimer)clearInterval(rssTimer);
 try{if(service){
  const copied=JSON.parse(fs.readFileSync(path.join(PRIVATE,'private-code-before-start.json')));for(const row of copied){const p=path.join(service.root,row.path.slice('V6_BO/'.length));requireCondition(sha(fs.readFileSync(p))===row.sha256,'PRIVATE_CORE_MUTATION');}
  result.privateExecutableBytesUnchanged=true;
  const violations=path.join(service.root,'isolation-violations.log');save('isolation-violations.raw',fs.existsSync(violations)?fs.readFileSync(violations):Buffer.alloc(0));
  await service.close();result.originalHelperCleanupAndSourceInventoryPassed=true;
 }}catch(error){result.cleanupError={name:error.name,code:error.code??null,message:String(error.message).startsWith('DTL_')?error.message:'original cleanup error retained privately'};save('cleanup-error.private.json',{message:error.message,stack:error.stack});try{if(service)await service.close();}catch(second){save('cleanup-second-error.private.json',{message:second.message,stack:second.stack});}process.exitCode=1;result.state='cleanup-or-source-inventory-failure-preserved';}
 await Promise.allSettled(logEnds);save('rss.samples.private.json',rssSamples);result.rss={sampleCount:rssSamples.length,maximumSampledServiceKiB:rssSamples.length?Math.max(...rssSamples.map(x=>x.serviceRssKiB)):null,maximumSampledOrchestratorKiB:rssSamples.length?Math.max(...rssSamples.map(x=>x.orchestratorRssKiB)):null,stopThresholdKiB:512*1024,triggered:rssExceeded,scope:'sampled full-server process including worker threads; not hard RSS limit or host peak'};
 result.fullPrivateLogs=['stdout','stderr'].map(x=>({stream:x,...(fs.existsSync(path.join(PRIVATE,'server.'+x+'.raw'))?fileInfo(path.join(PRIVATE,'server.'+x+'.raw')):{notCreated:true})}));result.finishedAt=Date.now();
 result.rawLogsPubliclyRepublished=false;result.oldB31BenchmarkCalled=false;
 if(result.state!=='passed-limited-three-actual-workloads')process.exitCode=1;
 console.log(JSON.stringify(result));
});
