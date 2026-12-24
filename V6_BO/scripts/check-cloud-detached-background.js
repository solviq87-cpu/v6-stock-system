'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const http=require('node:http'),net=require('node:net'),{spawn}=require('node:child_process');
const source=path.resolve(__dirname,'..'),fixtureProvider=require('../tests/helpers/cloud-center-history-fixture.cjs');
const history=require('../src/core/center-history'),journal=require('../src/core/research-workspace-store');
const wallTime=process.env.FAYO_VERIFY_REAL_INTERVAL==='1';
async function visitAndClose(port){
 const {chromium}=require('playwright');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
 try{
  for(const [width,route] of [[1440,'/'],[390,'/m']]){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390});
   const origin='http://127.0.0.1:'+port;
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   const response=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   assert.equal(response.status(),200);
   await page.locator('body').waitFor({state:'visible'});
  }
  assert.equal(browser.contexts().length,2);
 }finally{await browser.close();}
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const targetDay='2026-11-24',initialAt=Date.parse(targetDay+'T16:00:00+08:00');

function reuseFullServerIsolation(){
 const code=fs.readFileSync(path.join(__dirname,'../tests/full-server-isolated-smoke.js'),'utf8');
 const start=code.indexOf('function sourceDataInventory(){'),end=code.indexOf('async function stop(child){',start);
 assert.ok(start>=0&&end>start,'reuse the existing complete private-copy and outbound-denial harness');
 const ctx={fs,os,path,crypto,source,offlineBoot:false};vm.createContext(ctx);vm.runInContext(code.slice(start,end),ctx);
 return {create:ctx.isolatedFixture,inventory:ctx.sourceDataInventory};
}
async function freePort(){return new Promise((resolve,reject)=>{
 const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{
  const value=server.address().port;server.close(()=>resolve(value));});
});}
function anonymousGet(port,url){return new Promise((resolve,reject)=>{
 const request=http.get({hostname:'127.0.0.1',port,path:url,agent:false,headers:{Connection:'close'},timeout:3000},response=>{
  let body='';response.on('data',chunk=>body+=chunk);response.on('end',()=>resolve({status:response.statusCode,body}));
 });request.once('error',reject);request.once('timeout',()=>request.destroy(Error('local request timeout')));
});}
async function stop(child){
 if(!child||child.exitCode!==null||child.signalCode!==null)return;
 const exited=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGKILL');await exited;
}
async function until(check,description){
 for(let attempt=0;attempt<(wallTime?640:160);attempt++){const result=await check();if(result)return result;await delay(wallTime?250:50);}
 assert.fail(typeof description==='function'?description():description);
}
function instrumentIsolatedCopy(fixture){
 const file=path.join(fixture.root,'server.js'),code=fs.readFileSync(file,'utf8');
 const listen=code.indexOf('onListen: () => {'),start=code.indexOf("    if (process.env.V6_ISOLATED_BOOT_SMOKE !== '1') {",listen);
 const end=code.indexOf('\n  }\n});\nconst inManualPush',start);
 const registration=code.split('\n').filter(line=>line.includes("tracedInterval('decision-background',")&&line.includes('decisionBackground().tick()'));
 assert.equal(registration.length,1);assert.ok(listen>=0&&start>listen&&end>start);
 // Test-only boot isolation: preserve the original timer line and all business
 // functions, while avoiding unrelated collectors/notifications in this copy.
 // The observer wraps the callback. Tag only this synchronous registration
 // rather than matching Function.toString() on the wrapper or every 60s job.
 const selected=[
  "    _scheduleTrace.expect([{id:'decision-background',intervalMs:60000,maxRunMs:900000}]);",
  "    global.__observeResearchTimer=true;",registration[0],"    delete global.__observeResearchTimer;"
 ].join('\n');
 fs.writeFileSync(file,code.slice(0,start)+selected+'\n'+code.slice(end));
 // This is a public, versioned permission/lineage catalogue, never private configuration.
 fs.copyFileSync(path.join(source,'config','data-source-registry-2026.json'),path.join(fixture.root,'config','data-source-registry-2026.json'));
 fs.copyFileSync(path.join(source,'config','intelligence-center.json'),path.join(fixture.root,'config','intelligence-center.json'));
 fs.copyFileSync(path.join(__dirname,'../tests/helpers/cloud-center-history-fixture.cjs'),path.join(fixture.root,'fixture-providers.cjs'));
 const preload=path.join(fixture.root,'lifecycle-preload.cjs');
 fs.writeFileSync(preload,`'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),wt=require('node:worker_threads');
const root=${JSON.stringify(fixture.root)},base=Number(process.env.FAYO_FIXTURE_START_AT),nativeLoad=Module._load;
const shared=wt.isMainThread?new SharedArrayBuffer(8):wt.workerData?.__cloudFixtureClock;
if(!(shared instanceof SharedArrayBuffer))throw Error('missing isolated fixture clock');
if(!wt.isMainThread)delete wt.workerData.__cloudFixtureClock;
const clock=new BigInt64Array(shared);if(wt.isMainThread)Atomics.store(clock,0,BigInt(base));
Date.now=()=>Number(Atomics.load(clock,0));
let timers=0,workerStarts=0,connections=0,requests=0,logins=0,background=null,lastWorkspaceReceipt=null;
if(wt.isMainThread){
 const OriginalWorker=wt.Worker;
 wt.Worker=class extends OriginalWorker{constructor(filename,options){
  super(filename,{...options,workerData:{...options.workerData,__cloudFixtureClock:shared}});workerStarts++;
 }};
 const interval=setInterval;
 global.setInterval=(fn,ms,...args)=>{
  if(global.__observeResearchTimer===true){
   timers++;if(ms!==60000)throw Error('unexpected production timer interval');
   return interval(()=>{Atomics.add(clock,0,60000n);fn(...args);},${wallTime?60000:100});
  }
  return interval(fn,ms,...args);
 };
 process.on('message',message=>{
  if(message?.action==='observe')process.send({id:message.id,pid:process.pid,now:Date.now(),timers,workerStarts,connections,requests,logins,lastWorkspaceReceipt,background:background?.status()||null});
 });
}
Module._load=function(request,parent,...args){
 const result=nativeLoad.call(this,request,parent,...args);
 const filename=Module._resolveFilename(request,parent);
 if(filename===path.join(root,'src/core/center-history.js')){
  const fixture=nativeLoad.call(this,path.join(root,'fixture-providers.cjs'),parent);
  return {...result,collectCenterHistory:(options,deps={})=>result.collectCenterHistory(options,{...deps,
   ...fixture.providers(result,options.code,options.day,Date.now(),(provider,code)=>{
    fs.appendFileSync(path.join(root,'fixture-source-calls.jsonl'),JSON.stringify({provider,code,pid:process.pid,threadId:wt.threadId})+'\\n');
   }),clock:deps.clock||Date.now})};
 }
 if(wt.isMainThread&&filename===path.join(root,'src/server/decision-center-background.js'))return {...result,createDecisionCenterBackground:options=>{
  background=result.createDecisionCenterBackground(options);return background;
 }};
 if(wt.isMainThread&&filename===path.join(root,'src/server/research-workspace-job.js'))return {...result,runWorkspaceJob:(payload,...rest)=>
  result.runWorkspaceJob(payload,...rest).then(value=>{lastWorkspaceReceipt={action:payload.action,ok:value.ok,codes:value.codes,error:value.error,coverage:value.coverage};return value;})};
 if(wt.isMainThread&&filename===path.join(root,'src/server/bootstrap.js'))return {...result,createDashboardServer:options=>{
  const started=result.createDashboardServer(options);
  started.server.on('connection',socket=>{connections++;socket.once('close',()=>connections--);});
  started.server.on('request',request=>{requests++;if(request.url.startsWith('/api/lock/unlock'))logins++;});
  return started;
 }};
 return result;
};
`);
 return preload;
}
function start(fixture,preload,port,at){
 const child=spawn(process.execPath,['--require',fixture.guard,'--require',preload,'server.js'],{
  cwd:fixture.root,env:{PATH:'/usr/bin:/bin',TZ:'UTC',LANG:'C.UTF-8',TMPDIR:path.join(fixture.root,'tmp'),
   PORT:String(port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',
   V6_ORDER_ACCOUNTS_DIR:path.join(fixture.root,'data','order-accounts'),FAYO_FIXTURE_START_AT:String(at)},
  stdio:['ignore','pipe','pipe','ipc']});
 let logs='',sequence=0;child.stdout.on('data',data=>logs+=data);child.stderr.on('data',data=>logs+=data);
 async function observe(){
  if(child.exitCode!==null||child.signalCode!==null)assert.fail('isolated server exited: '+logs.slice(-1800));
  const id=++sequence;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{child.off('message',onMessage);reject(Error('isolated observation timeout: '+logs.slice(-1500)));},5000);
   function onMessage(value){if(value?.id===id){clearTimeout(timer);child.off('message',onMessage);resolve(value);}}
   child.on('message',onMessage);child.send({action:'observe',id});
  });
 }
 return {child,observe,logs:()=>logs.slice(-1800)};
}
function targetEvents(root,codes){return codes.flatMap(code=>journal.readEvents(path.join(root,'data','intelligence-center-history',code)))
 .filter(event=>event.data.day===targetDay&&event.data.status==='admitted');}

test('full isolated server original research timer persists with zero HTTP clients and resumes after process death',async t=>{
 const isolation=reuseFullServerIsolation(),before=isolation.inventory(),fixture=isolation.create();
 const preload=instrumentIsolatedCopy(fixture),codes=Array.from({length:16},(_,i)=>String(600000+i));
 let first,second;
 t.after(async()=>{
  await stop(first?.child);await stop(second?.child);
  const violations=fs.existsSync(fixture.violations)?fs.readFileSync(fixture.violations,'utf8'):'';
  fs.rmSync(fixture.root,{recursive:true,force:true});
  assert.equal(violations,'','no source-checkout reads, writes outside the private copy or outbound attempts');
  assert.deepEqual(isolation.inventory(),before,'original data and configuration metadata remain unchanged');
 });
 // Seed prior-day synthetic history via the original normalizers, quality gate,
 // immutable journal and source permissions. No browser or account action is used.
 const priorDay='2026-11-23',priorAt=Date.parse(priorDay+'T16:01:00+08:00');
 for(const code of codes){
  const receipt=await history.collectCenterHistory({root:path.join(fixture.root,'data','intelligence-center-history'),code,day:priorDay,
   archive:fixtureProvider.archive(code,priorDay)},fixtureProvider.providers(history,code,priorDay,priorAt));
  assert.equal(receipt.status,'admitted');assert.equal(receipt.canTrade,false);
 }
 const probe=await require('../src/server/research-workspace-job').runWorkspaceJob({action:'intelligence-history-pending',
  root:path.join(fixture.root,'data','shortline-research'),historyRoot:path.join(fixture.root,'data','intelligence-center-history'),
  replica:false,day:targetDay,now:initialAt,cursor:0});
 assert.equal(probe.ok,true,JSON.stringify(probe));assert.equal(probe.codes.length,codes.length);
 const port=await freePort();first=start(fixture,preload,port,initialAt);
 let lastObserved;
 const beforeBrowser=await until(async()=>{const state=lastObserved=await first.observe();return state.background?.lastSuccessAt&&state;},
  ()=>'background did not save before any HTTP request: '+JSON.stringify(lastObserved)+'\n'+first.logs());
 assert.equal(beforeBrowser.requests,0);assert.equal(beforeBrowser.logins,0);assert.equal(beforeBrowser.connections,0);
 assert.equal(beforeBrowser.timers,1);assert.ok(beforeBrowser.workerStarts>=2,'actual pending-read and capture Workers ran');
 assert.equal((await anonymousGet(port,'/api/lock/status')).status,200);
 assert.equal((await anonymousGet(port,'/')).status,200);
 if(wallTime)await visitAndClose(port);
 const disconnected=await until(async()=>{const state=await first.observe();return state.connections===0&&state;},'HTTP connections did not close');
 const detachedAt=Date.now();
 const countAtDisconnect=targetEvents(fixture.root,codes).length;
 const continued=await until(async()=>{const state=await first.observe();return targetEvents(fixture.root,codes).length>=countAtDisconnect+2&&state;},'original timer stopped after HTTP clients disconnected');
 const detachedMs=Date.now()-detachedAt;
 if(wallTime)assert.ok(detachedMs>=60000);
 assert.equal(continued.connections,0);assert.equal(continued.requests,disconnected.requests);assert.equal(continued.logins,0);
 await until(async()=>{const state=await first.observe();return state.background?.running===false;},'background did not settle before abrupt restart');
 await stop(first.child);
 const saved=targetEvents(fixture.root,codes),fingerprints=new Map(saved.map(event=>[event.data.code,event.hash]));
 assert.ok(saved.length>=3);
 const attempts=codes.flatMap(code=>journal.readEvents(path.join(fixture.root,'data','intelligence-center-history','attempts',code)));
 const restartAt=Math.max(...saved.map(event=>event.recordedAt),...attempts.map(event=>event.recordedAt))+60000;
 second=start(fixture,preload,await freePort(),restartAt);
 const recovered=await until(async()=>{const state=await second.observe();return targetEvents(fixture.root,codes).length>saved.length&&state;},'restarted original timer did not resume saved pending history');
 assert.notEqual(recovered.pid,continued.pid);assert.equal(recovered.requests,0);assert.equal(recovered.connections,0);assert.equal(recovered.logins,0);
 const current=targetEvents(fixture.root,codes);
 for(const [code,hash]of fingerprints)assert.equal(current.find(event=>event.data.code===code)?.hash,hash);
 assert.equal(new Set(current.map(event=>event.data.code)).size,current.length,'completed target history is not appended twice');
 const calls=fs.readFileSync(path.join(fixture.root,'fixture-source-calls.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.ok(calls.every(row=>row.threadId>0),'only actual Workers ran the synthetic source adapters');
 for(const code of fingerprints.keys())assert.equal(calls.filter(row=>row.pid===recovered.pid&&row.code===code).length,0,'restart does not recollect completed symbols');
 t.diagnostic(JSON.stringify({scope:'isolated-full-server-selected-original-timer',timerIntervalMs:60000,acceleratedIntervalMs:wallTime?null:100,detachedMs,browserWidths:wallTime?[1440,390]:[],fixtureMarketClock:true,
  originalWorkers:true,originalAuthorization:true,originalPersistence:true,fixtureSources:true,requestsBeforeFirstSave:0,
  loginRequests:0,continuedWithoutClients:true,restartedProcess:true,preservedRecords:saved.length,resumedRecords:current.length-saved.length,
  productionCertified:false,physicalComputerShutdownVerified:false}));
});
