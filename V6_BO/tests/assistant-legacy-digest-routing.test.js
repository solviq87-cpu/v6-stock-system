'use strict';

process.env.TZ='Asia/Shanghai';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {createQueue}=require('../feishuq');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),realRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_DIGEST_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T01:30:00Z');
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fixture(preferences){
  const f={now:NOW,waits:[],slots:[],sent:[],publicSent:[],queues:[],logs:[],ticks:0,verify:0,manual:false};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},
    lastPx:new Map(),stocks:[],sectors:[],ztPool:[],ztDay:'20261130',auction:{}};
  const queue=(send,options={})=>{const q=createQueue(send,{...options,now:()=>f.now,minGap:0,
    sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}});f.queues.push(q);return q;};
  const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:realRequire,structuredClone,process:{env:{}},S,
    userConfigStore:{verify(){f.verify++;if(f.verifyHook)f.verifyHook();return 1;}},
    assistantSettings:realRequire('./src/server/investment-assistant-settings'),assistantLegacySettings:()=>({}),
    investmentAssistantRuntime:()=>({tick:async()=>{f.ticks++;}}),
    FSQ:{createQueue:queue},feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
    redactSecrets:text=>text,inManualPush:()=>f.manual,isReplica:()=>false,inQuietHours:()=>false,
    todayStr:()=>new Date(f.now+28800000).toISOString().slice(0,10).replaceAll('-',''),
    _govCfg:key=>key==='pushDailyMsgs'?100:0,sseSendEdit(){},sseSend(){},privReady:()=>true,
    feishuChannel:kind=>({id:kind==='public'?'isolated-public':'isolated-private',secret:'',revision:1}),
    feishuSecId:()=> 'isolated-private',feishuSecMask:()=> 'isolated',feishuReady:()=>true,mailReady:()=>false,
    feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport||{ok:true,msg:'isolated acceptance'};},
    pushLog:(...args)=>f.logs.push(args),_pushLast:{},govReleaseAll(){},modDayRelease(){},
    marketMood:()=>null,marketReady:()=>false,ztDayTag:()=> '2026-11-30',isTradeDay:()=>true,
    cfgSetOf:key=>key==='digestSilent'?S.config.digestSilent===true:undefined,
    sentToday:(lock,day)=>lock===day,
    guard:(_name,callback)=>callback,setInterval(callback,ms){assert.equal(ms,60000);f.tick=callback;},
    console:{log(){},warn(){},error(){}}});
  require('./helpers/news-known-empty-fixture').install(c);
  for(const name of ['reviewRecommendation','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions',
    'prepareRecommendationDelivery','extractStockCodes','pushAll','sendResultUnknown','feishuProbeAuthority','feishuSend',
    'investmentAssistantPreferences','buildDigestMessage','pushDigest'])vm.runInContext(fn(name),c);
  vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
  vm.runInContext(section('const _fsPrivateQueue =','// opts.priority'),c);
  vm.runInContext("let digestMorningSentDate='',digestNoonSentDate='',digestCloseSentDate='';",c);
  const verifyTimer=require('./helpers/fayo-traced-scheduler-fixture').install(c,source,'digest',60000);
  const start=source.indexOf("  tracedInterval('digest',guard('digest', async () => {"),end=source.indexOf('  }), 60 * 1000);',start);
  assert.ok(start>=0&&end>start);vm.runInContext(source.slice(start,end+'  }), 60 * 1000);'.length),c);
  verifyTimer();
  c._fsQueue=queue((text,done)=>{f.publicSent.push(text);done(true,'isolated public');});
  f.dispatch=async()=>{for(let i=0;i<20;i++){
    while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
    await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
  }};
  f.push=kind=>c.pushDigest(kind);f.S=S;f.c=c;f.quota=vm.runInContext('MSG_STAT',c);
  return f;
}
const noSend=f=>{assert.equal(f.sent.length,0);assert.equal(f.publicSent.length,0);assert.equal(f.quota.total,0);};

test('the actual existing minute scheduler retains three legacy reports only for an unsaved user',async()=>{
  const f=fixture();
  for(const time of ['01:30','03:30','07:00']){f.now=Date.parse('2026-11-30T'+time+':00Z');await f.tick();await f.dispatch();}
  assert.equal(f.sent.length,3);assert.equal(f.publicSent.length,0);assert.equal(f.ticks,0);
  for(const label of ['早盘','午盘','收盘'])assert.ok(f.sent.some(text=>text.includes('盘面摘要 · '+label)));
});
test('a saved disabled assistant does not fall back to the old three-report scheduler',async()=>{
  const f=fixture({enabled:false});
  for(const time of ['01:30','03:30','07:00']){f.now=Date.parse('2026-11-30T'+time+':00Z');await f.tick();await f.dispatch();}
  noSend(f);assert.equal(f.ticks,0);
});
test('a saved enabled assistant continues to own the single original scheduler',async()=>{
  const f=fixture({enabled:true});await f.tick();await f.dispatch();noSend(f);assert.equal(f.ticks,1);
});
test('the original direct digest entry cannot bypass a saved shutdown or an assistant-owned schedule',async()=>{
  for(const enabled of [false,true]){const f=fixture({enabled});f.push('morning');await f.dispatch();noSend(f);}
});
test('saving shutdown while an old report waits cancels its real private delivery',async()=>{
  const f=fixture();await f.tick();assert.equal(f.sent.length,0);
  f.S.config.investmentAssistant=readAssistantPreferences({enabled:false});await f.dispatch();noSend(f);
});
test('enabling the assistant while an old report waits cannot send both generations of report',async()=>{
  const f=fixture();await f.tick();f.S.config.investmentAssistant=readAssistantPreferences({enabled:true});
  await f.dispatch();noSend(f);
});
test('the original digest-silent switch is reread before gateway I/O',async()=>{
  const f=fixture();await f.tick();f.S.config.digestSilent=true;await f.dispatch();noSend(f);
});
test('verification refresh of the original config is consumed by the actual direct producer',async()=>{
  const f=fixture();f.verifyHook=()=>{f.S.config.investmentAssistant=readAssistantPreferences({enabled:false});};
  f.push('morning');await f.dispatch();noSend(f);assert.ok(f.verify>0);
});
test('the old force flag and an authorized manual context cannot reopen disabled digest routing',async()=>{
  const f=fixture({enabled:false});f.manual=true;f.push('morning');await f.dispatch();noSend(f);
});
test('an unknown real queue result retains the original day marker and never retries',async()=>{
  const f=fixture();f.transport={ok:false,msg:'送达结果未知：socket timeout'};
  await f.tick();await f.dispatch();await f.tick();await f.dispatch();
  assert.equal(f.sent.length,1);assert.equal(f.publicSent.length,0);
  // The original legacy digest passes force=true and consumes no ordinary
  // quota. Its original daily marker, not a new quota, must prevent replay.
  assert.equal(f.quota.total,0);
  assert.equal(f.queues.reduce((n,q)=>n+q.stats().retried,0),0);
});
