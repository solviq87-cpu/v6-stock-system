'use strict';

// Original cache reader, wash calculation and scan -> pushAll -> private FSQ.
// Market inputs, clock and gateway are isolated; no real account or network I/O.
process.env.TZ='Asia/Shanghai';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {createQueue}=require('../feishuq');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),realRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_WASH_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T10:00:00+08:00');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fn(name){
 let a=source.indexOf('function '+name+'(');assert.ok(a>=0,name);
 const line=source.slice(a,source.indexOf('\n',a));
 let b=line.endsWith('}')?a+line.length:source.indexOf('\n}\n',a)+2;
 assert.ok(b>a,name);if(source.slice(a-6,a)==='async ')a-=6;return source.slice(a,b);
}
const iso=at=>new Date(at+28800000).toISOString().slice(0,10);
function fixture({preferences,distribute=false,withoutFlow=false}={}){
 const f={now:NOW,primary:true,privateReady:true,configFailure:false,onFlow:null,waits:[],slots:[],jobs:[],sent:[],publicCalls:0,
  logs:[],errors:[],flowCalls:0,transport:{ok:true,msg:'isolated gateway accepted'}};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
 const dates=[];for(let at=NOW;dates.length<30;at-=86400000){const d=new Date(at);if(d.getDay()>0&&d.getDay()<6)dates.unshift(iso(at));}
 const rows=dates.map((date,i)=>{
  const close=distribute?20-i*.1:i<27?10+i*.05:11.3-(i-27)*.05;
  return {date,close,open:close+(distribute?.15:i>26?.1:-.05),high:close+.2,low:close-(distribute?.2:.7),
   volume:distribute?(i<25?1000:2000):(i<25?1000:700),pct:distribute?-2:i>26?-1:1};
 });
 const snapshot={rows,src:'eastmoney-kline',receivedAt:f.now-1000,adjust:'qfq',frequency:'1d'};
 const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},
  stocks:[{code:'000001',name:'原持仓证券'}],sectors:[],ztPool:[],lastPx:new Map(),klines:new Map([['000001',snapshot]])};
 const PAPER={pool:{positions:{'000001':{code:'000001',name:'原持仓证券',shares:100}}},pre:{positions:{}}};
 const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:realRequire,structuredClone,Buffer,process:{env:{}},S,PAPER,
  PAPER_CFG:{pool:{name:'A'},pre:{name:'B'}},A:require('../analysis'),
  userConfigStore:{verify(){if(f.configFailure)throw Error('isolated configuration unavailable');return 1;}},
  FSQ:{createQueue:(send,options)=>(f.queue=createQueue(send,{...options,now:()=>f.now,minGap:0,
   sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}}))},
  feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
  redactSecrets:text=>text,inManualPush:()=>false,isReplica:()=>!f.primary,inQuietHours:()=>false,
  todayStr:()=>iso(f.now).replaceAll('-',''),isTradeDay:d=>d.getDay()>0&&d.getDay()<6,
  _govCfg:key=>key==='pushDailyMsgs'?100:0,sseSendEdit(){},sseSend(){},privReady:()=>f.privateReady,
  feishuChannel:()=>({id:'isolated-private',secret:'',revision:1}),feishuSecId:()=> 'isolated-private',feishuSecMask:()=> 'isolated',
  feishuReady:()=>true,mailReady:()=>false,
  feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport;},
  feishuSend(){f.publicCalls++;},sendQQMail(){f.publicCalls++;},
  pushLog:(...args)=>f.logs.push(args),_pushLast:{},govReleaseAll(){},modDayRelease(){},
  em:{fetchBatchFlowEM:async()=>{f.flowCalls++;if(f.onFlow)await f.onFlow();return withoutFlow?[]:[{
   pct:distribute?-3:3,today:100000,superNet:1000,bigNet:2000,midNet:-1000,smallNet:-2000,
   fundsMethod:'vendor-order-size-estimate',retrievedAt:f.now,sourceTimestamp:f.now-1000}];},fetchThsActive:async()=>null},
  aShareCalendarDate:at=>iso(at),console:{log(){},warn(){},error:(...args)=>f.errors.push(args.join(' '))}});
 for(const name of ['reviewRecommendation','researchSnapshotFields','prepareRecommendationDelivery','extractStockCodes','sendResultUnknown',
  'pushAll','feishuProbeAuthority','fundsNumber','fundsRounded','stockNameOf','klineMaOf','klineLastDate','latestTradeDate','isMarketOpenNow','klineRows'])vm.runInContext(fn(name),c);
 vm.runInContext(section('const isTradingTime =','// ⛔ 2026-10-27 修（用户实指'),c);
 vm.runInContext(section('const isDataWindow =','// ── 「我还没拉到」'),c);
 vm.runInContext('const _klineReadMeta=new Map(),_klineAt=new Map(),KLINE_INTRADAY_TTL=5*60000;let _ltdCache="",_ltdTs=0;',c);
 vm.runInContext(section('const KL_FLOW_TTL =','// 给大单卡片补'),c);
 vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
 vm.runInContext(section('const _fsPrivateQueue =','// 将同一轮触发的信号'),c);
 const original=c.pushAll;c.pushAll=(text,force,options)=>{f.jobs.push({text,force,options});return original(text,force,options);};
 f.run=async()=>{await c.scanWashDistributeAlerts();await new Promise(setImmediate);};
 f.dispatch=async()=>{for(let i=0;i<20;i++){
  while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
  await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
 }};
 f.flow=()=>vm.runInContext('_klFlowCache.get("000001")',c);
 f.lock=()=>vm.runInContext('[..._washWarnSent]',c);
 f.quota=vm.runInContext('MSG_STAT',c);f.c=c;f.S=S;f.paper=PAPER;f.rows=rows;f.snapshot=snapshot;
 return f;
}
function blocked(f){assert.deepEqual(f.errors.filter(text=>text.startsWith('[wash-alert]')),[]);assert.equal(f.sent.length,0);assert.equal(f.publicCalls,0);assert.equal(f.queue.stats().retried,0);}

for(const mode of ['legacy','custom','holdings-only'])
test('P02 actual wash scan preserves '+mode+' observation and original private sender',async()=>{
 const f=fixture({preferences:mode==='legacy'?undefined:{enabled:true,mode}});
 await f.run();await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);assert.equal(f.publicCalls,0);
 assert.match(f.sent[0],/持仓历史形态观察·疑似洗盘/);assert.match(f.sent[0],/原持仓证券\(000001\)/);
 assert.match(f.sent[0],/数据日期 2026-11-30 · 来源 eastmoney-kline/);assert.match(f.sent[0],/历史形态观察，不代表当前交易指令。$/);
 assert.equal(f.flowCalls,1);assert.equal(f.quota.total,1);assert.deepEqual([...f.lock()],['20261130:000001:wash']);
});
test('P02 saved shutdown blocks the actual nonempty wash producer',async()=>{
 const f=fixture({preferences:{enabled:false}});await f.run();await f.dispatch();blocked(f);
 assert.deepEqual([...f.lock()],['20261130:000001:wash'],'preserve original per-day observation reservation');
});
test('P02 actual stock and portfolio categories plus monitor switch narrow the original wash observation',async()=>{
 for(const preferences of [{enabled:true,categories:{stock:false}},{enabled:true,categories:{portfolio:false}},
  {enabled:true,schedule:{monitor:false}}]){
  const f=fixture({preferences});await f.run();await f.dispatch();blocked(f);
 }
});
test('P02 a holding observation acquires no watchlist, industry, risk or approved-opportunity scope',async()=>{
 for(const mode of ['watchlist-only','industries-only','important-opportunities','risk-only','market-summary','ai-research']){
  const f=fixture({preferences:{enabled:true,mode,industries:['银行']}});await f.run();await f.dispatch();blocked(f);
 }
});
test('P02 deletion during the original asynchronous flow read cannot turn saved settings into legacy permission',async()=>{
 const f=fixture({preferences:{enabled:true}});f.onFlow=()=>{delete f.S.config.investmentAssistant;};
 await f.run();await f.dispatch();blocked(f);assert.equal(f.flowCalls,1);
});
test('P02 unreadable saved configuration fails closed in the original sender',async()=>{
 const f=fixture({preferences:{enabled:true}});f.configFailure=true;await f.run();await f.dispatch();blocked(f);
});
test('P02 queued wash observations recheck shutdown, category, mode and saved-setting removal',async()=>{
 for(const change of ['shutdown','portfolio','mode','removed']){
  const f=fixture({preferences:{enabled:true}});await f.run();assert.equal(f.jobs.length,1);
  if(change==='shutdown')f.S.config.investmentAssistant.enabled=false;
  else if(change==='portfolio')f.S.config.investmentAssistant.categories.portfolio=false;
  else if(change==='mode')f.S.config.investmentAssistant.mode='risk-only';else delete f.S.config.investmentAssistant;
  await f.dispatch();blocked(f);assert.equal(f.lock().length,1);
 }
});
test('P02 the original selected K-line tail is frozen even if an earlier bar is revised before dispatch',async()=>{
 const f=fixture();await f.run();f.rows[5].volume+=100;await f.dispatch();blocked(f);
});
test('P02 source replacement, original receive time and basis changes cannot refresh an older queued body',async()=>{
 for(const change of ['replacement','receivedAt','basis']){
  const f=fixture();await f.run();
  if(change==='replacement')f.S.klines.set('000001',structuredClone(f.snapshot));
  else if(change==='receivedAt')f.snapshot.receivedAt=f.now;else f.snapshot.adjust='hfq';
  await f.dispatch();blocked(f);
 }
});
test('P02 the original funding record is rechecked without another provider request',async()=>{
 const f=fixture();await f.run();f.flow().data.mainPct=-10;await f.dispatch();blocked(f);assert.equal(f.flowCalls,1);
});
test('P02 removing the original held symbol while waiting blocks the portfolio body',async()=>{
 const f=fixture({preferences:{enabled:true,mode:'holdings-only'}});await f.run();delete f.paper.pool.positions['000001'];
 await f.dispatch();blocked(f);
});
test('P02 queued observations retain the original trading window, day and monotonic clock',async()=>{
 for(const at of [Date.parse('2026-11-30T12:00:00+08:00'),NOW+86400000,NOW-1000]){
  const f=fixture();await f.run();f.now=at;await f.dispatch();blocked(f);
 }
});
test('P02 a missing funding observation keeps the original price-volume-only positive path',async()=>{
 const f=fixture({withoutFlow:true});await f.run();await f.dispatch();assert.equal(f.sent.length,1);
 assert.equal(f.flowCalls,1);assert.equal(f.publicCalls,0);assert.match(f.sent[0],/疑似洗盘/);
});
test('P02 an unknown original gateway result retains the day lock without retry or public fallback',async()=>{
 const f=fixture();f.transport={ok:false,msg:'送达结果未知：socket timeout'};await f.run();await f.dispatch();
 await f.run();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.jobs.length,1);assert.equal(f.publicCalls,0);
 assert.equal(f.queue.stats().retried,0);assert.equal(f.lock().length,1);assert.equal(f.quota.total,1);
});
test('P02 the adjacent distribute risk branch remains independent of ordinary assistant preferences',async()=>{
 const f=fixture({preferences:{enabled:false,categories:{stock:false,portfolio:false},schedule:{monitor:false}},distribute:true});
 await f.run();await f.dispatch();assert.deepEqual(f.errors,[]);assert.equal(f.sent.length,1);assert.match(f.sent[0],/出货特征/);
 assert.equal(f.jobs[0].options.beforeSend,undefined);assert.equal(f.quota.total,1);assert.equal(f.publicCalls,0);
});
