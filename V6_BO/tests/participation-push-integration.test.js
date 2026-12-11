'use strict';

// Independent integration review: actual lifecycle runtime, server subscription
// gate, pushAll, msgGate, private queue and shared transport scheduler. Only the
// source account/quote adapters, timers and final network I/O are isolated here.
// These tests never contact Feishu or certify delivery to a real device.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createQueue}=require('../feishuq');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
const settings=require('../src/server/investment-assistant-settings');
const {fixture:planFixture}=require('./helpers/participation-plan-fixture');
const {createParticipationPlan}=require('../src/core/participation-plan');
const {createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
const {digest}=require('../src/core/research-workspace-store');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fn(name){const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,'actual server function '+name);return source.slice(start,end);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'actual server section '+start);return source.slice(a,b);}

function scenario(t,preferences={}){
  const x=planFixture(),plan=createParticipationPlan(x),root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-original-push-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const f={now:x.now+1000,sequence:0,timers:new Map(),calls:[],attempts:[],logs:[],epoch:1,revision:1,
    primary:true,privateReady:true,transport:()=>Promise.resolve({ok:true,msg:'success'}),legacy:[],watchlist:[],sector:'银行'};
  f.later=(run,delay)=>{const id=++f.sequence;f.timers.set(id,{at:f.now+delay,run});return id;};
  const clearTimer=id=>f.timers.delete(id),queueClock={now:()=>f.now,sleep:(delay,run)=>f.later(run,delay),setTimer:f.later,clearTimer};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  const config={pushRole:'primary'};
  f.configure=patch=>Object.assign(config,settings.assistantSettingsPatch(config,{investmentAssistant:patch},{},{}));
  f.configure({enabled:true,minimumPriority:'P3',quietHours:{enabled:false},maxOrdinaryPerDay:15,cooldownMinutes:0,...preferences});
  const context={Date:Clock,process:{env:{}},S:{config,stocks:[],sectors:[]},_pushLast:{},
    userConfigStore:{verify:()=>f.revision},fastStockWatch:{read:()=>f.watchlist},sectorOfStock:()=>f.sector,
    participationLifecycleRuntime:()=>f.runtime,
    isReplica:()=>!f.primary,inManualPush:()=>false,inQuietHours:()=>false,
    privReady:()=>f.privateReady,feishuSecMask:()=>'(isolated private channel)',
    feishuSecId:()=>f.privateReady?'isolated-private':null,feishuId:()=> 'isolated-public',
    feishuChannel:()=>({id:'isolated-private',secret:'isolated-no-credential',revision:1}),
    feishuProbeAuthority:()=>({epoch:f.epoch,revision:f.revision}),
    feishuProbeSend:(id,secret,text)=>{const call={id,text,at:f.now};f.calls.push(call);return f.transport(call);},
    feishuSendOnce:()=>assert.fail('private participation content must not reach public I/O'),
    _govCfg:key=>config[key]??({pushDailyMsgs:15,pushCooldownMin:30}[key]),
    todayStr:()=>new Date(f.now+28800000).toISOString().slice(0,10),envCold:()=>false,savePushGov:()=>true,
    govReleaseAll(){},modDayRelease(){},redactSecrets:value=>value,pushLog:(...args)=>f.logs.push(args),
    sseSendEdit(){},sseSend:()=>assert.fail('private participation content must not reach public SSE'),
    console:{log(){},warn(){},error(){}},
    require(name){
      if(name==='./feishuq.js')return {createQueue:(send,options)=>createQueue(send,{...options,...queueClock})};
      if(name==='./src/server/feishu-transport-scheduler')return {createFeishuTransportScheduler:options=>
        createFeishuTransportScheduler({...options,now:()=>f.now,setTimer:f.later,clearTimer})};
      if(name.startsWith('./src/'))return require('../'+name.slice(2));
      throw Error('Unexpected integration module or network access: '+name);
    }};
  const c=require('./helpers/notice-archive-fixture').createContext(context);
  for(const name of ['prepareRecommendationDelivery','extractStockCodes','pushAll','participationNotificationAllowed','bindParticipationRows','sendResultUnknown'])
    vm.runInContext(fn(name),c);
  vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
  vm.runInContext(section("const FSQ = require('./feishuq.js');",'// opts.priority'),c);
  f.context=c;f.config=config;
  f.quota=()=>JSON.parse(vm.runInContext('JSON.stringify(MSG_STAT)',c));
  f.advance=async delta=>{
    const target=f.now+delta;
    for(let count=0;;count++){
      assert.ok(count<1000,'original queue must make bounded timer progress');
      const next=[...f.timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
      if(!next||next[1].at>target)break;
      f.timers.delete(next[0]);f.now=next[1].at;next[1].run();await flush();
    }
    f.now=target;await flush();
  };
  const position={positionId:digest(['original-private-queue-position']),symbol:plan.code,name:'隔离确认持仓',openedAt:x.now,
    quantity:100,availableToSell:0,entryPrice:10.22,maxConfirmedPrice:10.22,costPrice:10.22,costCents:102200,
    evidenceRevision:'original-fill',priceAdjustmentRevision:0,currentPriceFactor:1,adjustments:[],userConfirmed:true,
    planRefs:[{recordId:'isolated-original-plan',planId:plan.planId,planVersion:1}]};
  const manual={revision:1,headHash:'c'.repeat(64),positions:[position],activePositions:[position],
    plans:[{id:'isolated-original-plan',participationPlan:plan}]};
  let quote={...x.quote,price:plan.risk.warningLine-.01,quoteAt:f.now,receivedAt:f.now};
  f.setQuote=patch=>{quote={...quote,...patch,quoteAt:f.now,receivedAt:f.now};};
  const runtimeOptions={root,clock:()=>f.now,isPrimary:()=>f.primary,
    readManual:async()=>manual,readManualHead:()=>manual.headHash,readQuotes:()=>({[plan.code]:quote}),
    readCandidates:()=>[],readSignals:()=>[],readLegacyPreferences:()=>f.legacy,calendar:{isOpen:()=>true},
    session:()=>({continuous:true}),privateReady:()=>f.privateReady,authorityVersion:()=>f.epoch,
    notificationAllowed:input=>c.participationNotificationAllowed(input),
    sendPrivate:(text,options)=>{f.attempts.push({text,options});return c.pushAll(text,false,options);}};
  f.restart=()=>{f.runtime=createParticipationLifecycleRuntime(runtimeOptions);};f.restart();
  f.tick=async()=>{await f.runtime.tick();await f.advance(0);return f.runtime.read();};
  return Object.assign(f,{plan,position,manual});
}

test('a warning keeps P1 through the actual private queue and gateway acceptance is distinct from receiver confirmation',async t=>{
  const f=scenario(t,{minimumPriority:'P1'}),view=await f.tick();
  assert.equal(f.attempts.length,1);assert.equal(f.attempts[0].options.priority,'P1');
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].id,'isolated-private');
  assert.equal(view.monitor.deliveries.length,1);assert.equal(view.monitor.deliveries[0].status,'gateway-accepted');
  assert.notEqual(view.monitor.deliveries[0].status,'receiver-confirmed');
});

test('the original candidate binder preserves a new signal identity for the same security and strategy',t=>{
  const f=scenario(t),input=planFixture(),row={...input.quote,name:f.plan.name,signal:f.plan.signal,participationPlan:f.plan};
  const first=f.context.bindParticipationRows([row])[0].participationPlan;
  const nextSignal={...input.signal,signalId:input.signal.signalId+'-new-identity',dataAt:f.now-100};
  const candidate=createParticipationPlan({...input,signal:nextSignal,now:f.now});
  const next=f.context.bindParticipationRows([{...row,signal:nextSignal,participationPlan:candidate}])[0].participationPlan;
  assert.equal(next.signalId,nextSignal.signalId,'same code and strategy do not authorize substituting a previous signal');
  assert.notEqual(next.planId,first.planId);assert.equal(next.planVersion,1);
  assert.ok(f.runtime.candidates().some(p=>p.planId===first.planId));
  assert.ok(f.runtime.candidates().some(p=>p.planId===next.planId));
});

test('the original candidate binder makes an explicit next signal version a reasoned plan version without chasing price',t=>{
  const f=scenario(t),input=planFixture(),row={...input.quote,name:f.plan.name,signal:f.plan.signal,participationPlan:f.plan};
  const first=f.context.bindParticipationRows([row])[0].participationPlan;
  const nextSignal={...input.signal,signalVersion:2,dataAt:f.now-100};
  const candidate=createParticipationPlan({...input,signal:nextSignal,quote:{...input.quote,price:first.entry.high+.5},now:f.now});
  const incoming={...row,signal:nextSignal,participationPlan:candidate};
  const next=f.context.bindParticipationRows([incoming])[0].participationPlan;
  assert.equal(next.signalVersion,2,'an explicit strategy signal version cannot disappear behind frozen terms');
  assert.equal(next.planId,first.planId);assert.equal(next.planVersion,2);
  assert.ok(next.revision.reason.trim().length>=4);assert.equal(next.revision.previousVersion,1);
  assert.deepEqual(next.entry,first.entry);assert.equal(next.canParticipate,false);
  const repeated=f.context.bindParticipationRows([incoming])[0].participationPlan;
  assert.equal(repeated.planVersion,2);assert.equal(repeated.termsHash,next.termsHash);
});

test('the original ordinary quota admits a second distinct milestone within its configured capacity after cooldown',async t=>{
  const f=scenario(t,{maxOrdinaryPerDay:3,cooldownMinutes:0});await f.tick();assert.equal(f.calls.length,1);
  await f.advance(180000);f.setQuote({price:f.plan.targets[0].low+.01});const view=await f.tick();
  assert.equal(f.calls.length,2,'a participation milestone must use its actual ordinary policy, not the unrelated one-per-day other bucket');
  assert.equal(view.monitor.deliveries.filter(d=>d.status==='gateway-accepted').length,2);
});

test('configured ordinary cooldown prevents a new ordinary reservation while keeping its risk fact visible',async t=>{
  const f=scenario(t,{maxOrdinaryPerDay:3,cooldownMinutes:60});await f.tick();assert.equal(f.calls.length,1);
  await f.advance(300000);f.setQuote({price:f.plan.targets[0].low+.01});const view=await f.tick();
  assert.ok(view.monitor.positions[0].alerts.some(a=>a.kind==='target-'+f.plan.planId+'-v1-1'),'cooldown does not erase target facts');
  assert.equal(view.monitor.deliveries.length,1,'the user 60-minute cooldown cannot silently become the lifecycle default 2 minutes');
  assert.equal(f.calls.length,1);
});

test('a local original-quota rejection cannot be reported as queued or uncertain network delivery',async t=>{
  const f=scenario(t,{maxOrdinaryPerDay:1,cooldownMinutes:0});
  assert.equal(f.context.pushAll('═══ 盘中推送 ═══\n隔离普通额度占用',false,{private:true,public:false}),true);
  await f.advance(0);assert.equal(f.calls.length,1);assert.equal(f.quota().total,1);
  await f.tick();await f.advance(31000);const view=await f.runtime.read();
  assert.equal(f.calls.length,1);assert.equal(f.attempts.length,1,'lifecycle admission must reach the real upstream quota gate');
  assert.equal(f.quota().blocked,1);assert.equal(view.monitor.deliveries.length,1);
  assert.equal(view.monitor.deliveries[0].status,'not-queued');
  assert.equal(view.monitor.deliveries[0].queueStatus,'not-queued');
  assert.equal(view.monitor.deliveries[0].queueAdmittedAt,null);
  assert.equal(view.monitor.deliveries[0].queuedAt,null);
});

test('a newly triggered critical risk remains independent of prior ordinary quota and ordinary cooldown',async t=>{
  const f=scenario(t,{maxOrdinaryPerDay:1,cooldownMinutes:60});await f.tick();assert.equal(f.calls.length,1);
  await f.advance(1500);f.setQuote({price:f.plan.risk.initialStop-.05});const view=await f.tick();
  assert.equal(f.calls.length,2);assert.equal(f.attempts.at(-1).options.priority,'P0');
  assert.ok(view.monitor.positions[0].alerts.some(a=>a.kind==='stop'));
  assert.ok(view.monitor.positions[0].restrictions.some(reason=>reason.includes('可卖数量为0')));
});

test('a full original queue that rejects admission records not-queued instead of an unconfirmed reservation',async t=>{
  const f=scenario(t);f.transport=()=>new Promise(()=>{});
  void f.context.feishuSendPrivate('isolated active request',{private:true,priority:'P0'});await f.advance(0);
  for(let i=0;i<200;i++)void f.context.feishuSendPrivate('isolated queued urgent '+i,{private:true,priority:'P0'});
  const view=await f.tick();assert.equal(f.calls.length,1);assert.equal(f.attempts.length,1);
  assert.equal(view.monitor.deliveries.length,1);
  assert.equal(view.monitor.deliveries[0].queueAdmittedAt,null);
  assert.equal(view.monitor.deliveries[0].status,'not-queued');
  assert.equal(view.monitor.deliveries[0].queueStatus,'not-queued');
});

test('a changed subscription is rechecked by the original queue before final transport',async t=>{
  const f=scenario(t);let release;
  f.transport=call=>call.text==='isolated preceding request'?new Promise(resolve=>{release=resolve;}):Promise.resolve({ok:true,msg:'success'});
  const preceding=f.context.feishuSendPrivate('isolated preceding request',{private:true});await f.advance(0);
  await f.tick();assert.equal(f.calls.length,1);assert.equal(f.attempts.length,1);
  f.configure({enabled:false});release({ok:true,msg:'success'});await preceding;await f.advance(1200);
  assert.equal(f.calls.length,1,'revoked subscription must not start a private network request');
  const view=await f.runtime.read();assert.equal(view.monitor.deliveries[0].status,'gateway-rejected');
  assert.equal(view.monitor.deliveries[0].queueStatus,'queued');
});

test('restart restores deduplication and the user cooldown, then releases the pending milestone only after that cooldown',async t=>{
  const f=scenario(t,{maxOrdinaryPerDay:3,cooldownMinutes:60});await f.tick();assert.equal(f.calls.length,1);
  f.restart();await f.advance(180000);f.setQuote({price:f.plan.risk.warningLine-.01});await f.tick();
  assert.equal(f.calls.length,1,'same holding stage cannot resend merely because the runtime restarted');
  await f.advance(120000);f.setQuote({price:f.plan.targets[0].low+.01});let view=await f.tick();
  assert.equal(f.calls.length,1);assert.equal(view.monitor.deliveries.length,1);
  await f.advance(3300000);f.setQuote({price:f.plan.targets[0].low+.01});view=await f.tick();
  assert.equal(f.calls.length,2);assert.equal(view.monitor.deliveries.filter(d=>d.status==='gateway-accepted').length,2);
});

test('saved mute, lock, channel availability, category and scope choices preserve risk facts without rerouting',async t=>{
  for(const variation of ['muted','locked','unavailable','portfolio-disabled','watchlist-only','quiet']){
    const f=scenario(t);f.setQuote({price:f.plan.risk.initialStop-.05});
    if(variation==='muted')f.legacy=[{code:f.plan.code,muted:true}];
    if(variation==='locked')f.legacy=[{code:f.plan.code,locked:true}];
    if(variation==='unavailable')f.privateReady=false;
    if(variation==='portfolio-disabled')f.configure({categories:{portfolio:false}});
    if(variation==='watchlist-only')f.configure({mode:'watchlist-only'});
    if(variation==='quiet')f.configure({quietHours:{enabled:true,start:'09:00',end:'11:00'}});
    const view=await f.tick();assert.ok(view.monitor.positions[0].alerts.some(a=>a.kind==='stop'),variation+' keeps the triggered risk');
    assert.equal(f.calls.length,variation==='locked'?1:0,variation);
    assert.ok(f.calls.every(call=>call.id==='isolated-private'));
    if(variation==='muted')assert.equal(view.monitor.positions[0].muted,true);
    if(variation==='locked')assert.equal(view.monitor.positions[0].locked,true);
  }
});
