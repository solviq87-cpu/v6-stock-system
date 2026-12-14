'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createStockObservationMonitor}=require('../src/core/stock-observation-monitor');
const {enqueueStockObservation}=require('../src/core/stock-observation-queue');
const success=()=>({status:'captured',observation:{revision:1,observationHash:'a'.repeat(64)},history:{provider:'tencent',rawHash:'b'.repeat(64)}});
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-monitor-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
test('private monitor config validates every new research directory independently',t=>{
 const root=setup(t),file=path.join(root,'config.json'),load=require('../scripts/stock-observation-monitor').loadConfig;
 const config={schemaVersion:1,mode:'stock-observation-monitor',canTrade:false,queueRoot:path.join(root,'queue'),
  jobOptions:{observationRoot:path.join(root,'observations'),memoryRoot:path.join(root,'memory')}};
 const write=()=>fs.writeFileSync(file,JSON.stringify(config),{mode:0o600});write();
 assert.equal(load(file).jobOptions.followupRoot,path.join(root,'stock-research-followups'));
 config.jobOptions.followupRoot=path.join(root,'observations','nested');write();assert.throws(()=>load(file),/独立/);
 config.jobOptions.followupRoot=path.join(root,'public','followups');write();assert.throws(()=>load(file),/目录/);
 config.jobOptions.followupRoot='relative-followups';write();assert.throws(()=>load(file),/目录/);
});
test('durable intent survives monitor recreation and a completed capture is never fetched again',async t=>{
 const root=setup(t),decisionAt=Date.now();enqueueStockObservation(root,{symbol:'600000',decisionAt,trigger:'push-attempt'});
 let calls=0;const first=createStockObservationMonitor({queueRoot:root},{capture:async()=>{calls++;return success();}});
 assert.equal((await first.runOnce()).processed,1);assert.equal(first.status().queue.counts.completed,1);assert.equal(calls,1);
 const restarted=createStockObservationMonitor({queueRoot:root},{capture:async()=>{calls++;return success();}});
 assert.equal((await restarted.runOnce()).processed,0);assert.equal(calls,1);assert.equal(restarted.status().canTrade,false);
});
test('monitor coalesces concurrent wakes, and stop waits for its active capture',async t=>{
 const root=setup(t);enqueueStockObservation(root,{symbol:'600000',decisionAt:Date.now(),trigger:'push-attempt'});
 let release,calls=0,stopped=false;
 const monitor=createStockObservationMonitor({queueRoot:root},{capture:()=>{calls++;return new Promise(resolve=>{release=()=>resolve(success());});}});
 const one=monitor.runOnce(),two=monitor.runOnce();assert.equal(one,two);assert.equal(calls,1);
 const stop=monitor.stop().then(()=>{stopped=true;});await Promise.resolve();assert.equal(stopped,false);release();await stop;
 assert.equal(stopped,true);assert.equal(monitor.status().inFlight,false);assert.equal(monitor.status().queue.counts.completed,1);
});
test('production push observer is admitted after gates and observer failure cannot change delivery',async()=>{
 const src=fs.readFileSync(require.resolve('../server'),'utf8'),start=src.indexOf('function pushAll('),end=src.indexOf('\n}\n',start)+2;
 const deliveryStart=src.indexOf('function prepareRecommendationDelivery('),deliveryEnd=src.indexOf('\n}\n',deliveryStart)+2;
 const releaseSrc=['govReleaseAll','modDayRelease'].map(name=>{const a=src.indexOf('function '+name+'(');assert.ok(a>=0,name);return src.slice(a,src.indexOf('\n}\n',a)+2);}).join('\n');
 assert.ok(deliveryStart>=0&&deliveryEnd>deliveryStart);
 for(const mode of ['allowed','throw','replica','quota','quiet','disabled']){
  const logs=[],observed=[];
  const ctx={process:{env:{V6_AUTO_STOCK_OBSERVATIONS:mode==='disabled'?'0':'1'}},feishuProbeAuthority:()=>({revision:0,epoch:0}),S:{config:{qqMail:{}}},redactSecrets:v=>v,extractStockCodes:()=>['600000'],
   inManualPush:()=>false,isReplica:()=>mode==='replica',msgGate:()=>({ok:mode!=='quota',kind:'fixture',why:'fixture'}),MSG_STAT:{blocked:0},
   inQuietHours:()=>mode==='quiet',quietWindow:()=>({start:0,end:360}),_hhmm:v=>v,sseSend(){},sseSendEdit(){},
   queuePushedStockObservations:(text,codes)=>{observed.push({text,codes});if(mode==='throw')throw Error('fixture disk full');},
   mailReady:()=>true,feishuReady:()=>true,feishuSend:(_text,cb)=>cb(true,'fixture receipt'),sendResultUnknown:()=>false,
   sendQQMail:()=>Promise.resolve(),pushLog:(status,text,extra)=>logs.push({status,text,extra}),_pushLast:null,console:{log(){},error(){}}};
  require('./helpers/notice-archive-fixture').createContext(ctx);vm.runInContext(releaseSrc+'\n'+src.slice(deliveryStart,deliveryEnd)+'\n'+src.slice(start,end),ctx);ctx.pushAll('600000 fixture stock',false,{public:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(observed.length,['allowed','throw'].includes(mode)?1:0,mode);
  if(['allowed','throw','disabled'].includes(mode)){assert.equal(ctx._pushLast.sent,true,mode);assert.ok(logs.some(l=>l.status.startsWith('✅')),mode);}
 }
});
test('increment A03: monitor passes its exact authority guard into original follow-up publication',async()=>{
 for(const revoke of [false,true]){
  let epoch=0,published=0,subsequent=0;
  const mocks={
   './stock-observation-queue':{processStockObservationQueue:async()=>({processed:0,results:[]})},
   '../server/stock-observation-job':{},
   './stock-observation-research':{researchPaths:()=>({followupRoot:'fixture-followup',watchRoot:'fixture-watch',priceEventRoot:'fixture-price'})},
   './price-event-research-agent':{readPriceEventResearch:()=>({pendingTargets:[{symbol:'600001'}]})},
   './stock-research-followups':{scheduleStockResearchFollowup:(_root,_job,guard)=>{if(revoke)epoch++;guard?.();published++;return {scheduled:true};},processStockResearchFollowups:async()=>{subsequent++;return {processed:0};}},
   '../research/shortline-notice-scheduler':{noticeAuthorityVersion:()=>epoch},
   './stock-research-watchlist':{processResearchWatchlist:async()=>{subsequent++;return {processed:0};}}
  };
  const mod={exports:{}},code=fs.readFileSync(require.resolve('../src/core/stock-observation-monitor'),'utf8');
  const load=new Function('require','module',code);load(id=>{assert.ok(Object.hasOwn(mocks,id),id);return mocks[id];},mod);
  const r=await mod.exports.createStockObservationMonitor({queueRoot:'fixture',jobOptions:{}},{now:()=>123456,isPrimary:()=>true}).runOnce();
  assert.equal(published,revoke?0:1);assert.equal(subsequent,revoke?0:2);if(revoke)assert.equal(r.status,'paused-authorization');
 }
});
