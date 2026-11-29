'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),realRequire=createRequire(require.resolve('../server.js'));
const {createStockObservationMonitor}=require('../src/core/stock-observation-monitor');
const {enqueueStockObservation,readStockObservationQueue}=require('../src/core/stock-observation-queue');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
const server=fs.readFileSync(process.env.FAYO_OBSERVATION_SERVER_SOURCE||require.resolve('../server.js'),'utf8'),monitorSource=fs.readFileSync(require.resolve('../src/core/stock-observation-monitor'),'utf8');
const success=()=>({status:'captured',observation:{revision:1,observationHash:'a'.repeat(64)},history:{provider:'tencent',rawHash:'b'.repeat(64)}});
const flush=()=>new Promise(setImmediate);
function native(t,{hold=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-role-monitor-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const state={replica:false,calls:0,timers:[],created:0};let release;
 const a=server.indexOf('function getStockObservationMonitor(){'),b=server.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a);
 const context=vm.createContext({process:{env:{V6_AUTO_STOCK_OBSERVATIONS:'1',V6_STOCK_OBSERVATION_QUEUE_DIR:root}},isReplica:()=>state.replica,console,
  path,__dirname:'/isolated-observer',stockObservationOptions:()=>({}),_stockObservationMonitor:null,_stockObservationMonitorError:null,
  require:module=>module==='./src/core/stock-observation-monitor'?{createStockObservationMonitor:(options,dependencies)=>{
   state.created++;
   // Keep the real server factory, timer loop and durable queue. Only replace
   // the external producer/timer and omit unrelated archive phases here.
   return createStockObservationMonitor({...options,queueRoot:root,jobOptions:undefined},{...dependencies,
    setTimer:fn=>{const timer={fn};state.timers.push(timer);return timer;},clearTimer:timer=>{timer.cancelled=true;},
    capture:()=>{state.calls++;return hold?new Promise(resolve=>{release=()=>resolve(success());}):Promise.resolve(success());}});
  }}:realRequire(module)});
 const qa=server.indexOf('function queuePushedStockObservations('),qb=server.indexOf('\n}\n',qa)+2;assert.ok(qa>=0&&qb>qa);
 vm.runInContext(server.slice(a,b)+'\n'+server.slice(qa,qb)+'\nglobalThis.get=getStockObservationMonitor;globalThis.queue=queuePushedStockObservations;',context);
 return {root,state,get:()=>context.get(),queue:()=>context.queue('600000 isolated observer',['600000'],{}),enqueue:()=>enqueueStockObservation(root,{symbol:'600000',decisionAt:Date.now(),trigger:'push-attempt'}),release:()=>release()};
}
test('real server factory refuses replica startup and retains normal authorized processing',async t=>{
 const f=native(t);f.state.replica=true;assert.equal(f.get(),null);assert.equal(f.state.created,0);
 f.state.replica=false;const monitor=f.get();f.enqueue();assert.equal((await monitor.runOnce()).processed,1);assert.equal(f.state.calls,1);assert.equal(readStockObservationQueue(f.root).counts.completed,1);
});
test('retained native server monitor cannot dispatch a new capture after demotion',async t=>{
 const f=native(t),monitor=f.get();f.enqueue();f.state.replica=true;
 await monitor.runOnce();assert.equal(f.state.calls,0);assert.equal(readStockObservationQueue(f.root).counts.attempts,0);
});
test('already running native timer pauses captures after demotion and resumes with a fresh primary tick',async t=>{
 const f=native(t),monitor=f.get();t.after(()=>monitor.stop());monitor.start();
 for(let n=0;n<20&&!f.state.timers.length;n++)await flush();assert.equal(f.state.timers.length,1);
 f.enqueue();f.state.replica=true;f.state.timers.shift().fn();for(let n=0;n<20&&!f.state.timers.length;n++)await flush();
 assert.equal(f.state.calls,0);assert.equal(readStockObservationQueue(f.root).counts.attempts,0);
 f.state.replica=false;f.state.timers.shift().fn();for(let n=0;n<20&&!f.state.timers.length;n++)await flush();
 assert.equal(f.state.calls,1);assert.equal(readStockObservationQueue(f.root).counts.completed,1);
});
test('role ABA never acknowledges the old native capture and a fresh round can retry',async t=>{
 const f=native(t,{hold:true}),monitor=f.get();f.enqueue();const old=monitor.runOnce();assert.equal(f.state.calls,1);
 f.state.replica=true;revokeNoticeAuthority();f.state.replica=false;f.release();await old;
 assert.equal(readStockObservationQueue(f.root).counts.attempts,0);
 const fresh=monitor.runOnce();assert.equal(f.state.calls,2);f.release();await fresh;assert.equal(readStockObservationQueue(f.root).counts.completed,1);
});
test('replica startup followed by primary promotion starts the existing observer only when a push enqueues work',async t=>{
 const f=native(t);f.state.replica=true;assert.equal(f.get(),null);f.state.replica=false;
 assert.equal(f.get().status({lifecycleOnly:true}).running,false,'a status/factory read must not start collection');
 f.queue();const monitor=f.get();t.after(()=>monitor.stop());
 for(let n=0;n<20&&!f.state.timers.length;n++)await flush();
 assert.equal(f.state.created,1);assert.equal(f.state.calls,1);assert.equal(readStockObservationQueue(f.root).counts.completed,1);
});
function phases({holdAt,revokeAt}={}){
 const calls=[],state={primary:true};let release;
 const job=stage=>{calls.push(stage);if(revokeAt===stage)state.primary=false;return stage===holdAt?new Promise(r=>{release=()=>r({processed:0});}):Promise.resolve({processed:0});};
 const context={module:{exports:{}},setTimeout,clearTimeout,require:module=>{
  if(module==='./stock-observation-queue')return {processStockObservationQueue:()=>job('queue')};
  if(module==='./stock-observation-research')return {researchPaths:()=>({priceEventRoot:'prices',followupRoot:'followups',watchRoot:'watch'})};
  if(module==='./price-event-research-agent')return {readPriceEventResearch:()=>{calls.push('read');if(revokeAt==='read')state.primary=false;return {pendingTargets:[{}]};}};
  if(module==='./stock-research-followups')return {scheduleStockResearchFollowup:()=>{calls.push('schedule');return {scheduled:true};},processStockResearchFollowups:()=>job('followups')};
  if(module==='./stock-research-watchlist')return {processResearchWatchlist:()=>job('daily')};
  return realRequire('./src/core/'+module.replace(/^\.\//,''));
 }};
 // Resolve the original relative server/role imports against the real module.
 context.require=((fallback)=>module=>module.startsWith('../')?require(require('node:path').resolve(__dirname,'../src/core',module)):fallback(module))(context.require);
 vm.runInNewContext(monitorSource,context);const monitor=context.module.exports.createStockObservationMonitor({queueRoot:'queue',jobOptions:{}},{isPrimary:()=>state.primary});
 return {monitor,calls,state,release:()=>release()};
}
test('normal phase sequence preserves queue, pending-target registration, revisit and daily watch',async()=>{
 const f=phases();await f.monitor.runOnce();assert.deepEqual(f.calls,['queue','read','schedule','followups','daily']);assert.equal(f.monitor.status({lifecycleOnly:true}).last.status,'checked');
});
for(const stage of ['queue','followups'])test('demotion while awaiting '+stage+' prevents the later original phase',async()=>{
 const f=phases({holdAt:stage}),run=f.monitor.runOnce();for(let i=0;i<10&&!f.calls.includes(stage);i++)await flush();assert.ok(f.calls.includes(stage));
 f.state.primary=false;f.release();await run;
 assert.equal(f.calls.includes(stage==='queue'?'read':'daily'),false);assert.notEqual(f.monitor.status({lifecycleOnly:true}).last.status,'checked');
});
test('role change during original pending-target read prevents new revisit registration',async()=>{
 const f=phases({revokeAt:'read'});await f.monitor.runOnce();assert.equal(f.calls.includes('schedule'),false);assert.equal(f.calls.includes('followups'),false);
});
test('invalid, nonboolean or failed role lookup pauses the original monitor without a producer call',async t=>{
 const f=native(t);
 for(const isPrimary of [()=>null,()=>1,()=>{throw Error('isolated role lookup failed');}]){
  let calls=0;const monitor=createStockObservationMonitor({queueRoot:f.root},{isPrimary,capture:async()=>{calls++;return success();}});
  const result=await monitor.runOnce();assert.equal(result.status,'paused-authorization');assert.equal(calls,0);assert.equal(monitor.status({lifecycleOnly:true}).halted,false);
 }
});
