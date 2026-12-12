'use strict';
// Original24 a/c/d/f/h/j. No work at import. Explicitly artificial isolated
// component orchestration, not production wiring and never a replacement engine.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),http=require('node:http'),cp=require('node:child_process'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'../../../../..'),APP=path.join(ROOT,'V6_BO'),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),ns=()=>process.hrtime.bigint().toString();
const T0=Date.parse('2026-11-04T10:30:00+08:00'),NOW=T0+86400001,N=64;
const URLS=['https://push2his.eastmoney.com/api/qt/stock/kline/get','https://web.ifzq.gtimg.cn/appstock/app/fqkline/get'];
function exactSlice(raw,start,end){assert.equal(raw.split(start).length,2);const a=raw.indexOf(start),b=raw.indexOf(end,a);assert.ok(b>a);return raw.slice(a,b);}
function fragments(raw){
 const queue=exactSlice(raw,'let _radarEvaluatedQuotes=new Map()','\nfunction observeOpportunityRadar(');
 const alert=exactSlice(raw,'  const _healthAlerted = {};','  // —— 补推：每日复盘');
 const tick=exactSlice(raw,'  const _pushHealthTick = async () => {','\n  const _pushHealthGuarded');
 const unknown=exactSlice(raw,'function sendResultUnknown(','\n}\n')+'\n}';
 return {queue,alert,tick,unknown};
}
function clock(at){return class extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}};}
function write(P,n,v){const b=Buffer.isBuffer(v)||typeof v==='string'?v:JSON.stringify(v,null,2)+'\n';fs.writeFileSync(path.join(P,n),b,{flag:'wx',mode:0o600});}
function localRequest(port,route,body='',signal){
 assert.ok(Number.isInteger(port)&&port>0&&route.startsWith('/'));
 return new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path:route,method:body?'POST':'GET',signal},res=>{const chunks=[];let bytes=0;res.on('data',b=>{bytes+=b.length;if(bytes>1024*1024){req.destroy(Error('local bounded body exceeded'));return;}chunks.push(b);});res.on('end',()=>resolve({status:res.statusCode,raw:Buffer.concat(chunks),headers:res.headers}));});req.once('error',reject);if(body)req.write(body);req.end();});
}
async function background(P,port){
 const {createMarketDataCenter}=require(path.join(APP,'src/core/market-data-center'));
 const client=createMarketDataCenter({url:URLS[0],outputFile:path.join(P,'background-cache.json'),provider:'dtl24-artificial-hanging-source',datasetId:'dtl24-background-v1',clock:()=>NOW,
  fetchImpl:async(url,opts)=>{assert.equal(url,URLS[0]);process.send?.({event:'background-original-fetch-entered',atNs:ns()});
   const r=await localRequest(port,'/hold','',opts.signal);return {ok:r.status===200,status:r.status,headers:{get:k=>r.headers[k]??null},body:(async function*(){yield r.raw;})()};}});
 // Unexpected survival/completion is retained, never reclassified as a crash.
 const result=await client.sync();write(P,'background-completed-unexpected.json',result);process.send?.({event:'background-completed',atNs:ns()});process.exitCode=2;
}
async function main(P){
 assert.equal(process.env.DTL24_REVIEWED,'verified');assert.equal(fs.statSync(P).mode&0o777,0o700);
 const trace=[],note=(event,fields={})=>{const x={event,atNs:ns(),...fields};trace.push(x);return x;};
 const actualEvaluator={prepareCalls:0,runCalls:0};
 const result={actualEvaluator,schemaVersion:1,classification:'artificial-isolated-original-components-not-production-wiring',nodeVersion:process.version,sourceHead:process.env.DTL24_SOURCE_HEAD,trace,groups:1,automaticRetries:0,production:false,canTrade:false,canNotify:false,trainingCalls:0,newFees:0};
 let backgroundChild=null,sink=null,stage='initial',pending=0,evaluated=0,queueFinished=false,alarmAttempts=0;const logs=[],held=[];
 try{
 const sourceFile=path.join(APP,'server.js'),rawServer=fs.readFileSync(sourceFile,'utf8'),F=fragments(rawServer);
 result.sourceFragments={serverSha256:sha(rawServer),fragments:Object.fromEntries(Object.entries(F).map(([k,v])=>[k,{bytes:Buffer.byteLength(v),sha256:sha(v)}]))};
 const frozen=JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'fixture.json.gz')),{maxOutputLength:4*1024*1024}));assert.equal(frozen.T0,T0);assert.equal(frozen.NOW,NOW);
 const {createMarketFailover}=require(path.join(APP,'src/core/market-failover'));
 const {createQueue}=require(path.join(APP,'feishuq'));
 const runtimeTrace=require(path.join(APP,'src/core/runtime-trace')).createRuntimeTrace({clock:()=>NOW});
 let sourceBehavior='seed';let sourceNow=T0;
 sink=http.createServer((req,res)=>{const chunks=[];req.on('data',b=>chunks.push(b));req.on('end',()=>{
  const body=Buffer.concat(chunks);if(req.url==='/hold'){held.push({req,res});note('background-local-http-accepted');return;}
  if(req.url==='/fail'){note('source-local-503');res.writeHead(503,{'content-type':'application/json'});res.end('{"synthetic":true,"unavailable":true}');return;}
  if(req.url==='/funds'){note('funds-local-empty');res.writeHead(200,{'content-type':'application/json'});res.end('{"data":{"diff":[]},"fixtureDeclaration":"artificial-empty-funds"}');return;}
  if(req.url==='/alarm'){alarmAttempts++;note('alarm-sink-received',{bytes:body.length,bodySha256:sha(body),pendingAtReceive:pending,evaluatedAtReceive:evaluated});write(P,'alarm-'+alarmAttempts+'.raw',body);res.writeHead(200,{'content-type':'application/json'});res.end('{"syntheticLocalSinkAccepted":true}');return;}
  res.writeHead(404);res.end();
 });});await new Promise(resolve=>sink.listen(0,'127.0.0.1',resolve));const port=sink.address().port;
 const providers=URLS.map((url,i)=>({id:'source'+i,url,provider:'dtl24-artificial-provider'+i,datasetId:'dtl24-seed-v1-'+i,evidenceRoot:path.join(P,'evidence'+i)}));
 const sources=providers.map(s=>({...s}));
 const seed=s=>frozen.seedPayloads[s.id];
 const dataDir=path.join(P,'data');fs.mkdirSync(dataDir,{mode:0o700});
 const consumer=createMarketFailover({sources,directory:dataDir,retries:0,clock:()=>sourceNow,fetchImpl:async(url,opts)=>{
  const s=providers.find(s=>s.url===url);assert.ok(s,'undeclared source route');note('original-source-fetch',{sourceId:s.id,mode:sourceBehavior});
  if(sourceBehavior==='seed'){const bytes=Buffer.from(JSON.stringify(seed(s)));return {ok:true,status:200,headers:{get:k=>k==='content-type'?'application/json':k==='content-length'?String(bytes.length):null},body:(async function*(){yield bytes;})()};}
  const r=await localRequest(port,'/fail','',opts.signal);return {ok:false,status:r.status,headers:{get:k=>r.headers[k]??null},body:(async function*(){yield r.raw;})()};
 }});
 stage='seed';const seeded=await consumer.sync();write(P,'seed-result.json',seeded);assert.equal(seeded.mode,'primary','artificial seed rejected: stop, never repair gates');
 const cache=path.join(dataDir,'source0.json');fs.utimesSync(cache,T0/1000,T0/1000);const cacheBefore=fs.readFileSync(cache);result.seed={mode:seeded.mode,cacheSha256:sha(cacheBefore),mtimeAlignedOnceTo:T0,artificial:true};
 sourceNow=NOW;sourceBehavior='failure';stage='source-and-expired-cache';let failure;
 await runtimeTrace.async('market.history',async span=>{failure=await consumer.sync();if(failure.mode==='unavailable')span.mark('unknown','SOURCE_UNAVAILABLE');});
 write(P,'source-failure-result.json',failure);result.sourceFailure={mode:failure.mode,stale:failure.stale,attempts:failure.attempts,atNs:note('source-unavailable-and-TTL-evaluated').atNs,originalTtlMs:86400000,virtualElapsedMs:NOW-T0,cacheUnchanged:sha(fs.readFileSync(cache))===sha(cacheBefore)};
 assert.equal(failure.mode,'unavailable');assert.equal(result.sourceFailure.cacheUnchanged,true);
 // Extract only the existing funds adapter and its original dependencies.
 stage='funds';const em=fs.readFileSync(path.join(APP,'em.js'),'utf8');const fundsFetch=async url=>{assert.ok(url.startsWith('https://eastmoney.invalid/api/qt/ulist.np/get?'),'undeclared funds route');return JSON.parse((await localRequest(port,'/funds')).raw);};const adapterContext=vm.createContext({Date:clock(NOW),EM:'https://eastmoney.invalid',delay:ms=>new Promise(r=>setTimeout(r,ms)),_srcWarn(){},get:fundsFetch,curlGet:fundsFetch});
 const inflight=exactSlice(em,'const _inflight = new Map();','const EM = ');vm.runInContext(inflight,adapterContext);
 const adapterSources={inflight:{sha256:sha(inflight)}};
 for(const name of ['pool','observedFlowNumber','uniqueFlowRows','flowProvenance','fetchBatchFlowEM']){let a=em.indexOf('function '+name+'(');assert.ok(a>=0);if(em.slice(a-6,a)==='async ')a-=6;const b=em.indexOf('\n}\n',a);assert.ok(b>a);const part=em.slice(a,b+2);adapterSources[name]={sha256:sha(part)};vm.runInContext(part,adapterContext);}
 let fundsError=null;try{await adapterContext.fetchBatchFlowEM(['600000','600001']);}catch(e){fundsError=e;}
 assert.equal(fundsError?.code,'FUNDS_SOURCE_UNAVAILABLE');const coverage=JSON.parse(JSON.stringify(fundsError.fundsCoverage));write(P,'funds-coverage.json',coverage);result.funds={code:fundsError.code,coverage,sourceFragments:adapterSources,observedAtNs:note('actual-funds-unavailable').atNs};
 const {auditFundDependencies}=require(path.join(APP,'src/core/fund-batch-coverage'));
 result.funds.audit=auditFundDependencies({roster:['600000','600001'],eligible:['600000','600001'],rows:[],coverage,asOf:NOW},[{id:'dtl24-required-funds-method',codes:['600000','600001'],required:true}]);
 // A genuine separate process enters the original source consumer and an actual
 // pending localhost request before the experiment-caused SIGKILL.
 stage='background-start';let readyResolve;const ready=new Promise(resolve=>{readyResolve=resolve;});
 backgroundChild=cp.fork(__filename,['--background',P,String(port)],{execPath:process.execPath,execArgv:['--max-old-space-size=128'],env:{PATH:process.env.PATH,LANG:'C.UTF-8',TZ:'UTC'},silent:true});
 for(const key of ['stdout','stderr']){const stream=fs.createWriteStream(path.join(P,'background.'+key+'.raw'),{flags:'wx',mode:0o600});backgroundChild[key].pipe(stream);logs.push(new Promise(resolve=>stream.on('close',resolve)));}
 let childExit=null;backgroundChild.once('error',e=>{note('background-spawn-error',{name:e.name});});backgroundChild.once('exit',(code,signal)=>{childExit=note('background-actual-exit',{code,signal,pendingAtExit:pending,evaluatedAtExit:evaluated});});
 backgroundChild.on('message',m=>{note('background-message',{message:m});if(m.event==='background-original-fetch-entered')readyResolve();});
 await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('background did not enter original fetch')),3000))]);
 // Unmodified health logic; only the notification transport ends at localhost.
 const notificationQueue=createQueue((text,done)=>{localRequest(port,'/alarm',text).then(r=>done(r.status===200,'local synthetic sink HTTP '+r.status),()=>done(false,'local synthetic sink failed'));});
 const S={klines:new Map(),fundDays:new Map(),candidatePool:[],bigMoney:{fundsSupplement:coverage},news:{riskSnapshot:null}};
 const quotes=frozen.quotes;assert.equal(quotes.length,N);
 for(const [code,history] of frozen.histories)S.klines.set(code,history);
 write(P,'synthetic-frame.json',frozen);
 const healthContext=vm.createContext({Date:clock(NOW),_bootAt:T0,todayStr:()=> '20261105',pushedToday:()=>false,isReplica:()=>false,
  _taskState:{},TASK_RULE:{},_pushLast:null,PUSH_HEALTH_RULE:[],S,
  require:id=>id==='./src/core/runtime-trace'?{read:()=>runtimeTrace.read({recent:128})}:require(path.join(APP,id)),
  pushAll:(text,_force,opts)=>{assert.equal(opts.private,true);note('original-health-enqueue',{bodySha256:sha(text),pending,evaluated});notificationQueue.send(text,(ok,msg)=>opts.onReceipt?.({ok,msg,status:ok?'accepted':'rejected'}));return true;},console:{warn(){},error(){},log(){}}});
 vm.runInContext(F.unknown+'\n'+F.alert+'\n'+F.tick+'\nglobalThis.healthTick=_pushHealthTick;',healthContext);
 const {createOpportunityRadar}=require(path.join(APP,'src/server/opportunity-radar'));
 const radar=createOpportunityRadar({root:path.join(P,'radar'),canWrite:()=>true});
 const actualObserve=radar.observe.bind(radar),actualSetWork=radar.setWork.bind(radar);let resolveDone;const done=new Promise(resolve=>{resolveDone=resolve;});let killRequested=false;
 const radarProxy={...radar,setWork:w=>{pending=w.pending;note('original-queue-work',{pending,failed:w.failed??null});actualSetWork(w);if(killRequested&&pending===0){queueFinished=true;resolveDone();}},observe:args=>{const r=actualObserve(args);write(P,'original-batch-'+evaluated+'.json',{quotes:args.quotes,observations:args.observations,ruleExecution:args.ruleExecution,originalObserveReturn:r});evaluated+=args.quotes.length;note('original-evaluator-batch-finished',{rows:args.quotes.length,evaluated,pendingBeforeYield:pending});return r;}};
 const actualLoad=id=>{
  const api=require(path.join(APP,id));
  if(id!=='./src/strategy/opportunity-observations')return api;
  return {...api,createOpportunityEvaluator:options=>{
   const evaluator=api.createOpportunityEvaluator(options);
   return {prepare:q=>{
    actualEvaluator.prepareCalls++;const prepared=evaluator.prepare(q);
    return {...prepared,run:checks=>{
     actualEvaluator.runCalls++;const begin=note('actual-evaluator-run-start',{code:q.code});
     const matches=prepared.run(checks);
     note('actual-evaluator-run-end',{code:q.code,startNs:begin.atNs,matched:matches.length});return matches;
    }};
   }};
  }};
 };
 const queuedImmediate=fn=>setImmediate(async()=>{note('original-queue-macrotask-entered',{pending});return fn();});
 const queueContext=vm.createContext({require:actualLoad,Date:clock(NOW),setImmediate:queuedImmediate,isReplica:()=>false,isContinuousTrading:()=>true,SCAN_YIELD_EVERY:10,
  opportunityRadar:()=>radarProxy,exchangeRoster:{forDay:()=>null},sseSend(){},S,console:{warn:m=>note('original-queue-warning',{message:m})},reviewRecommendationNews:()=>({status:'unknown'}),productionSignalVersion:()=> 'dtl24-artificial-original-version-not-production'});
 vm.runInContext(F.queue+'\nglobalThis.publish=observePublicRadarQuotes;',queueContext);
 stage='extreme-strategy-queue';note('extreme-frame-publication-start',{stocks:N,inputSha256:sha(fs.readFileSync(path.join(P,'synthetic-frame.json')))});queueContext.publish(quotes,'original-monitor');
 // No artificial blocking of drain: this callback runs after the first real
 // batch's natural setImmediate yield, or the recorded overlap simply fails.
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(evaluated>0&&pending>0&&actualEvaluator.runCalls>0,'no natural real-evaluator backlog; preserve partial, never hold/drain again');
 killRequested=true;note('experiment-kill-request',{pid:backgroundChild.pid,pending,evaluated});backgroundChild.kill('SIGKILL');
 await new Promise(resolve=>{if(childExit)resolve();else backgroundChild.once('exit',resolve);});assert.equal(childExit.signal,'SIGKILL');
 await healthContext.healthTick();
 await Promise.race([Promise.all([done,new Promise(resolve=>{const t=setInterval(()=>{if(notificationQueue.stats().queued===0&&!notificationQueue.stats().running){clearInterval(t);resolve();}},10);})]),new Promise((_,reject)=>setTimeout(()=>reject(Error('bounded drain or alarm did not settle')),5000))]);
 result.queue={evaluated,finalPending:pending,finished:queueFinished,stats:notificationQueue.stats()};result.background=childExit;
 const alarms=trace.filter(v=>v.event==='alarm-sink-received'),point=alarms.find(v=>v.pendingAtReceive>0&&v.evaluatedAtReceive>0&&BigInt(v.atNs)>BigInt(childExit.atNs));
 result.overlap={atNs:point?.atNs??null,sourceUnavailable:failure.mode==='unavailable',fundsUnavailable:coverage.status==='unavailable'&&coverage.completeTodayRows===0,
  originalTtlExpiredAndRejected:NOW-T0>86400000&&failure.mode==='unavailable',actualStrategyBacklogAtAlarm:!!point,actualBackgroundCrashBeforeAlarm:!!point,
  actualHealthSinkReceived:alarms.length>0,backgroundOriginalRequestActuallyAccepted:trace.some(v=>v.event==='background-local-http-accepted'&&BigInt(v.atNs)<BigInt(childExit.atNs)),fullSameWindow:!!point};
 result.state=Object.values(result.overlap).includes(false)?'partial-no-claimed-full-overlap':'passed-limited-original24-component-overlap';
 if(!point||!result.overlap.backgroundOriginalRequestActuallyAccepted)process.exitCode=1;
 }catch(e){result.state='partial-or-failure-preserved';result.error={stage,name:e.name,message:e.message};write(P,'unexpected-error.json',{stage,name:e.name,message:e.message,stack:e.stack});process.exitCode=1;}
 finally{
  result.lastStage=stage;
  if(backgroundChild&&backgroundChild.exitCode===null&&backgroundChild.signalCode===null){note('cleanup-only-kill-not-experiment-proof');backgroundChild.kill('SIGKILL');await new Promise(resolve=>backgroundChild.once('exit',resolve));}
  for(const {req,res} of held){req.destroy();res.destroy();}
  if(sink)await new Promise(resolve=>sink.close(resolve));
  await Promise.allSettled(logs);
  result.finishedAt=new Date().toISOString();result.endNs=ns();
  result.loadedPublicSourceHashes=Object.keys(require.cache).filter(f=>f.startsWith(ROOT+path.sep)).sort().map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))}));
  write(P,'result.json',result);console.log(JSON.stringify(result));
 }
 } // main
async function entry(){
 const P=process.argv[3];assert.ok(path.isAbsolute(P));
 if(process.argv[2]==='--background')return background(P,Number(process.argv[4]));
 assert.equal(process.argv[2],'--group');
 // The outer launcher owns bounded cleanup. Every error is an original failure,
 // never a success-shaped result or retry. Full raw logs are kept by launcher.
 try{await main(P);}catch(e){write(P,'unexpected-error.json',{name:e.name,message:e.message,stack:e.stack});process.exitCode=1;}
}
if(require.main===module)entry();
module.exports={fragments};
