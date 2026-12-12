'use strict';
// DTL03.h/i/j: explicit historical frame clock, not collection/experiment pause.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const ROOT=path.resolve(__dirname,'../../../..');
const CLASSIFICATION='synthetic-historical-session-original-consumer-not-market-performance';
function integer(value,min,max,code){
 if(!Number.isSafeInteger(value)||value<min||value>max)throw Object.assign(Error(code),{code});
 return value;
}
function createHistoryClock({startAt,maxCallbacks=10000,maxTimers=10000,maxFrames=1000}={}){
 integer(startAt,0,8640000000000000,'DTL_EXPLICIT_HISTORY_CLOCK_REQUIRED');
 integer(maxCallbacks,1,50000,'DTL_CLOCK_LIMIT');integer(maxTimers,1,10000,'DTL_CLOCK_LIMIT');integer(maxFrames,1,10000,'DTL_CLOCK_LIMIT');
 let now=startAt,speed=1,paused=false,busy=false,closed=false,hasFault=false,fault=null,nextId=0,frames=0,callbacks=0;
 const timers=new Map(),errors=[];
 const usable=()=>{if(closed)throw Error('DTL_CLOCK_CLOSED');if(hasFault)throw fault;};
 const mutable=()=>{usable();if(busy)throw Error('DTL_CLOCK_BUSY');};
 const fail=error=>{hasFault=true;fault=error;paused=true;throw error;};
 async function flush(){for(let i=0;i<60;i++)await Promise.resolve();if(errors.length)throw errors[0];}
 class ClockDate extends Date{
  constructor(...args){super(...(args.length?args:[now]));}
  static now(){return now;}
 }
 function setTimeoutVirtual(fn,delay=0){
  usable();if(typeof fn!=='function')throw Error('DTL_TIMER_FUNCTION_REQUIRED');
  integer(delay,0,2147483647,'DTL_TIMER_DELAY');
  if(timers.size>=maxTimers)throw Error('DTL_TIMER_CAPACITY');
  const at=integer(now+delay,now,8640000000000000,'DTL_CLOCK_RANGE'),id=++nextId;
  timers.set(id,{at,fn});return id;
 }
 function status(){return {virtualAt:now,paused,speed,busy,closed,failed:hasFault,pendingTimers:timers.size,frames,callbacks};}
 async function advanceBy(driverElapsedMs){
  mutable();integer(driverElapsedMs,0,86400000,'DTL_DRIVER_ELAPSED');
  if(frames>=maxFrames)return fail(Error('DTL_FRAME_LIMIT'));
  frames++;
  if(paused)return {...status(),advancedMs:0,discardedDriverMs:driverElapsedMs};
  const destination=integer(now+driverElapsedMs*speed,now,8640000000000000,'DTL_CLOCK_RANGE');
  const before=now;busy=true;
  try{
   for(;;){
    await flush();
    const next=[...timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
    if(!next||next[1].at>destination){now=destination;await flush();break;}
    if(callbacks>=maxCallbacks)throw Error('DTL_CALLBACK_LIMIT');
    now=next[1].at;timers.delete(next[0]);callbacks++;
    const returned=next[1].fn();
    if(returned&&typeof returned.then==='function')Promise.resolve(returned).catch(error=>errors.push(error));
   }
   return {...status(),busy:false,advancedMs:now-before,discardedDriverMs:0};
  }catch(error){return fail(error);}finally{busy=false;}
 }
 return Object.freeze({Date:ClockDate,setTimeout:setTimeoutVirtual,clearTimeout:id=>timers.delete(id),advanceBy,status,
  pause(){mutable();paused=true;return status();},resume(){mutable();paused=false;return status();},
  setSpeed(value){mutable();speed=integer(value,1,64,'DTL_SPEED_RANGE');return status();},
  close(){mutable();closed=true;timers.clear();return status();}});
}
function extractOriginal(html){
 const ending="})(typeof window!=='undefined'?window:globalThis);",begin=html.indexOf("(function(root){\n'use strict';\nconst SOURCE="),end=html.indexOf(ending,begin);
 const a=html.indexOf('function marketScanAllowed('),b=html.indexOf('function pauseMarketCollection(',a);
 if(begin<0||end<=begin||a<0||b<=a)throw Error('DTL_ORIGINAL_CONSUMER_BOUNDARY');
 return {market:html.slice(begin,end+ending.length),boot:html.slice(a,b)};
}
function createSessionReplay({startAt,...limits}={}){
 const clock=createHistoryClock({startAt,...limits});
 const file=path.join(ROOT,'V6_WEB/workbuddy/index.html'),raw=fs.readFileSync(file),original=extractOriginal(raw.toString('utf8'));
 const storage=new Map(),events=[],callbacks=[],transportAttempts=[];
 const observed=(kind)=>callbacks.push({kind,virtualAt:clock.Date.now()});
 const c={Date:clock.Date,URL,TextEncoder,TextDecoder,AbortController,Response,Headers,
  setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,document:{hidden:false},
  navigator:{locks:{request:async(name,opt,fn)=>{if(typeof opt==='function')fn=opt;return fn();}}},
  localStorage:{getItem:key=>storage.has(key)?storage.get(key):null,setItem:(key,value)=>storage.set(key,String(value))},
  console:{log(){},warn(){},error(){}},fetch(){transportAttempts.push({virtualAt:clock.Date.now()});throw Error('DTL_TRANSPORT_FORBIDDEN');}};
 c.window=c;c.globalThis=c;vm.createContext(c,{codeGeneration:{strings:false,wasm:false}});
 vm.runInContext(original.market,c,{timeout:1000});
 c.V6Market.subscribeSession(event=>events.push({virtualAt:clock.Date.now(),...JSON.parse(JSON.stringify(event))}));
 Object.assign(c,{SHARE:'synthetic-offline-context',marketStarted:false,quoteTimer:null,fullScanTimer:null,battleTimer:null,battleController:null,marketError:'',
  acceptMarket(){},refreshMarket(){observed('refresh');},scanFullMarket(){observed('scan');},refreshClassifications(){observed('classification');},scheduleBattleScan(){observed('battle-schedule');},updateMarketStatus(){}});
 vm.runInContext(original.boot,c,{timeout:1000});
 let boots=0;
 function boot(){if(!c.marketStarted)boots++;vm.runInContext('startMarket()',c,{timeout:1000});return snapshot();}
 function snapshot(){
  const status=c.V6Market.status,session=c.V6Market.sessionAt();
  return {clock:clock.status(),vmDateNow:vm.runInContext('Date.now()',c,{timeout:1000}),vmDefaultDate:vm.runInContext('new Date().getTime()',c,{timeout:1000}),
   session:JSON.parse(JSON.stringify(session)),collectionRequested:status.collectionRequested,collectionEnabled:status.collectionEnabled,boots,
   events:structuredClone(events),callbacks:structuredClone(callbacks),transportAttempts:transportAttempts.length};
 }
 return Object.freeze({clock,boot,snapshot,source:{path:'V6_WEB/workbuddy/index.html',sha256:sha(raw),bytes:raw.length,marketSha256:sha(original.market),bootSha256:sha(original.boot)}});
}
const START_AT=Date.parse('2026-11-13T09:14:59+08:00');
const ACTIONS=Object.freeze([['pause'],['advanceBy',1000],['resume'],['advanceBy',1000],['advanceBy',599000],['pause'],['advanceBy',60000],['setSpeed',4],['resume'],['advanceBy',250],['advanceBy',75000],['setSpeed',64],['advanceBy',112500],['pause'],['advanceBy',900000],['resume'],['advanceBy',84375],['advanceBy',112500]].map(Object.freeze));
async function runDemonstration(){
 const replay=createSessionReplay({startAt:START_AT}),frames=[{action:['boot'],observed:replay.boot()}];
 for(const action of ACTIONS){await replay.clock[action[0]](action[1]);frames.push({action:[...action],observed:replay.snapshot()});}
 const last=replay.snapshot(),transitions=last.events.map(event=>event.collectionEnabled);
 if(JSON.stringify(transitions)!==JSON.stringify([true,false,true,false,true,false]))throw Error('DTL_SESSION_TRANSITION_DIFFERENCE');
 if(last.boots!==1||last.transportAttempts!==0||last.clock.virtualAt!==Date.parse('2026-11-13T15:00:00+08:00'))throw Error('DTL_CONSUMER_SCOPE_DIFFERENCE');
 return {schemaVersion:1,classification:CLASSIFICATION,scope:['03.h','03.i','03.j'],startAt:START_AT,actions:ACTIONS,frames,consumerSource:replay.source,
  state:'completed-limited-synthetic-clock-control',limitations:['only frame/stage boundary clock control; no preemption of synchronous consumers','original market module/session scheduler/boot executed; scan/refresh callbacks are observation counters, not market computations','synthetic historical session, not minute-market coverage or strategy effects'],
  realMarketComputations:0,realProviderRequests:0,canTrade:false,canNotify:false,verifiedLive:false,productionChanged:false,newFees:0};
}
function validateClockSource(sourceCommit){
 require('./daily-archive-study.cjs').validateSourceCommit(sourceCommit);
 const files=[path.relative(ROOT,__filename),'V6_WEB/workbuddy/index.html','V6_BO/tests/dtl-session-clock-control.test.js','V6_BO/tests/workbuddy-market-session.test.js','V6_BO/tests/helpers/deny-network-connect.py'];
 const identities=files.map(file=>{
  const raw=fs.readFileSync(path.join(ROOT,file)),original=execFileSync('git',['show',sourceCommit+':'+file],{cwd:ROOT,maxBuffer:2*1024*1024,stdio:['ignore','pipe','ignore']});
  if(sha(raw)!==sha(original))throw Error('DTL_CLOCK_SOURCE_BYTES_MISMATCH');
  return {path:file,sha256:sha(raw),bytes:raw.length};
 });
 if(execFileSync('git',['status','--porcelain'],{cwd:ROOT,encoding:'utf8'}).trim())throw Error('DTL_CLOCK_SOURCE_DIRTY');
 return {sourceCommit,files:identities,publicCorpusFingerprint:require('../../../src/core/native-strategy-experiment').sourceObservation().fingerprint};
}
if(require.main===module){
 Promise.resolve().then(async()=>{
  const [mode,flag,sourceCommit,...extra]=process.argv.slice(2);
  if(!['--demonstrate','--verify-source'].includes(mode)||flag!=='--source-commit'||extra.length)throw Error('use --demonstrate|--verify-source --source-commit FULL_HEAD');
  const source=validateClockSource(sourceCommit);
  const result=mode==='--demonstrate'?await runDemonstration():{state:'verified-exact-source-only-no-consumer-run'};
  validateClockSource(sourceCommit);process.stdout.write(JSON.stringify({...result,source})+'\n');
 }).catch(error=>{console.error(error.stack||String(error));process.exitCode=1;});
}
module.exports={createHistoryClock,createSessionReplay,runDemonstration,validateClockSource,START_AT,ACTIONS,CLASSIFICATION};
