'use strict';

// server.js sets this before constructing any legacy day keys in production.
process.env.TZ='Asia/Shanghai';

// The actual sector sentinel, pushAll, fact review and original private queue.
// Only source records, clock, private configuration and gateway are isolated.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {createQueue}=require('../feishuq');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),realRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_SECTOR_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T02:00:00Z');
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fixture({preferences,withPicks=false,priorLog=[]}={}){
  const f={now:NOW,waits:[],slots:[],sent:[],publicSent:[],logs:[],releases:[],queues:[],primary:true,ready:true,
    sourceReady:true,transport:{ok:true,msg:'isolated acceptance'},configReads:0,privateReads:0,records:structuredClone(priorLog)};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  f.row=code=>({code,name:'原池证券'+code,sector:'银行',price:10,
    factEvidence:{kind:'provider-limit-up-pool-record',tradeDate:'2026-11-30',source:'em',observedAt:NOW-1000}});
  const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},
    lastPx:new Map(),sectors:[{name:'银行'},{name:'新能源'}],ztPool:['000001','000002','000003'].map(f.row),
    ztPoolFetchOk:true,ztPoolSourceStatus:{status:'ready',requestedTradeDate:'2026-11-30',sourceTradeDate:'2026-11-30',receivedAt:NOW-1000},stocks:[]};
  if(withPicks)S.stocks=[{code:'000004',name:'原未封前排',sector:'银行',price:10,pct:3,mainInflow:1e8,quoteAt:NOW-1000,
    receivedAt:NOW,mode:'public-live-unverified',quoteSource:'isolated-original',canNotify:true,amount:1e8,volume:10000,ts:NOW}];
  const queue=(send,options={})=>{const q=createQueue(send,{...options,now:()=>f.now,minGap:0,
    sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}});f.queues.push(q);return q;};
  const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:realRequire,structuredClone,process:{env:{}},S,
    userConfigStore:{verify(){f.configReads++;return 1;}},
    HD:{get raw(){f.privateReads++;return {items:[]};}},fastStockWatch:{read(){f.privateReads++;return [];}},
    FSQ:{createQueue:queue},feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
    redactSecrets:text=>text,inManualPush:()=>false,isReplica:()=>!f.primary,inQuietHours:()=>false,
    todayStr:()=>new Date(f.now+8*3600000).toISOString().slice(0,10).replaceAll('-',''),
    _govCfg:key=>key==='pushDailyMsgs'?100:0,sseSendEdit(){},sseSend(){},privReady:()=>f.ready,
    sectorOfStock:row=>(S.stocks.find(s=>s.code===row.code)||S.ztPool.find(s=>s.code===row.code))?.sector||'',
    capTooSmall:()=>false,sentLogPush(){},PUSH_LOG:f.records,dataCapOf:()=>1000,
    feishuChannel:kind=>({id:kind==='public'?'isolated-public':'isolated-private',secret:'',revision:1}),
    feishuSecId:()=> 'isolated-private',feishuSecMask:()=> 'isolated',feishuReady:()=>true,mailReady:()=>false,
    feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport;},
    pushLog:(status,text,meta)=>{f.logs.push([status,text,meta]);f.records.unshift({ts:f.now,status,title:c.pushTitle(text)});},
    _pushLast:{},govReleaseAll:rows=>f.releases.push(...rows),modDayRelease:key=>f.releases.push(key),
    console:{log(){},warn(){},error(){}}});
  require('./helpers/news-known-empty-fixture').install(c);
  for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions',
    'prepareRecommendationDelivery','extractStockCodes','pushAll','sendResultUnknown','feishuProbeAuthority','feishuSend',
    'pushTitle','pushIsOutStatus','pushLogCoversToday','pushedToday','dayKeyOf'])vm.runInContext(fn(name),c);
  vm.runInContext("let _pushLogCapWarnDate='';",c);
  vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
  vm.runInContext(section('const _fsPrivateQueue =','// opts.priority'),c);
  vm.runInContext(section('const _secSurgeEv =','function ztSentinelTick'),c);
  c._fsQueue=queue((text,done)=>{f.publicSent.push(text);done(f.transport.ok,f.transport.msg);});
  f.dispatch=async()=>{
    for(let turn=0;turn<20;turn++){
      while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
      await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
    }
  };
  f.run=()=>c.sectorSurgeSentinel();f.quota=vm.runInContext('MSG_STAT',c);f.c=c;f.S=S;
  return f;
}
function none(f){assert.equal(f.sent.length,0);assert.equal(f.publicSent.length,0);}

test('the original no-picks sector observation still reaches the private queue for an unsaved legacy user',async()=>{
  const f=fixture();f.run();assert.equal(f.sent.length,0);await f.dispatch();assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/银行/);assert.match(f.sent[0],/首次见到3只封板记录/);assert.match(f.sent[0],/不是交易所封板发生时间/);
  assert.equal(f.publicSent.length,0);assert.equal(f.quota.total,1);
});
test('explicit saved assistant or sector shutdown blocks the actual no-picks producer before quota',async()=>{
  for(const preferences of [{enabled:false},{enabled:true,categories:{sector:false}}]){
    const f=fixture({preferences});f.run();await f.dispatch();none(f);assert.equal(f.quota.total,0);
  }
});
test('custom, market summary and a matching original industry preserve the same sector body',async()=>{
  for(const preferences of [{enabled:true},{enabled:true,mode:'market-summary'},
    {enabled:true,mode:'industries-only',industries:['银行']}]){
    const f=fixture({preferences});f.run();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.privateReads,0);
  }
});
test('a pure sector observation cannot acquire personal, opportunity, risk or research semantics',async()=>{
  for(const mode of ['holdings-only','watchlist-only','important-opportunities','risk-only','ai-research']){
    const f=fixture({preferences:{enabled:true,mode}});f.run();await f.dispatch();none(f);assert.equal(f.quota.total,0);assert.equal(f.privateReads,0);
  }
});
test('the original sector name must match a saved industry subscription',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'industries-only',industries:['新能源']}});f.run();await f.dispatch();none(f);assert.equal(f.quota.total,0);
});
test('queue wait rereads shutdown, scope change and deletion of an already saved record',async()=>{
  for(const change of ['enabled','sector','mode','removed']){
    const f=fixture({preferences:{enabled:true}});f.run();
    if(change==='enabled')f.S.config.investmentAssistant.enabled=false;
    else if(change==='sector')f.S.config.investmentAssistant.categories.sector=false;
    else if(change==='mode')f.S.config.investmentAssistant.mode='holdings-only';
    else delete f.S.config.investmentAssistant;
    await f.dispatch();none(f);assert.equal(f.quota.total,0);
  }
});
test('missing, future or conflicting original fact evidence cannot become a sector source approval',async()=>{
  for(const patch of [null,{observedAt:NOW+1},{sourceConflict:true}]){
    const f=fixture({preferences:{enabled:true}});
    f.S.ztPool[0].factEvidence=patch===null?null:{...f.S.ztPool[0].factEvidence,...patch};
    f.run();await f.dispatch();none(f);assert.equal(f.quota.total,0);
  }
});
test('an original source record changed while waiting cannot silently replace the sealed first observation',async()=>{
  const f=fixture({preferences:{enabled:true}});f.run();f.S.ztPool[0].factEvidence.source='changed-source';
  await f.dispatch();none(f);assert.equal(f.quota.total,0);
});
test('a source becoming unavailable after queueing stops the original sender',async()=>{
  const f=fixture({preferences:{enabled:true}});f.run();f.S.ztPoolFetchOk=false;f.S.ztPoolSourceStatus.status='unavailable';
  await f.dispatch();none(f);assert.equal(f.quota.total,0);
});
test('the original ten-minute local observation window and original day remain final send conditions',async()=>{
  for(const advance of [10*60*1000,24*60*60*1000]){
    const f=fixture({preferences:{enabled:true}});f.run();f.now+=advance;await f.dispatch();none(f);assert.equal(f.quota.total,0);
  }
});
test('only the original selected three first observations bind the sealed message',async()=>{
  const f=fixture({preferences:{enabled:true}});f.S.ztPool.push({...f.row('000005'),factEvidence:null});
  f.run();await f.dispatch();assert.equal(f.sent.length,1);assert.match(f.sent[0],/首次见到3只封板记录/);
});
test('the original picks branch keeps its existing stock guard and fifteen-second quote review',async()=>{
  for(const expire of [false,true]){
    const f=fixture({preferences:{enabled:true},withPicks:true});f.run();if(expire)f.now+=16000;
    await f.dispatch();assert.equal(f.sent.length,expire?0:1);if(!expire)assert.match(f.sent[0],/原未封前排\(000004\)/);
  }
});
test('a no-picks unknown gateway result retains the original quota and daily marker without retry',async()=>{
  const f=fixture({preferences:{enabled:true}});f.transport={ok:false,msg:'送达结果未知：socket timeout'};
  f.run();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.quota.total,1);
  f.run();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicSent.length,0);
  assert.equal(f.queues.reduce((n,q)=>n+q.stats().retried,0),0);assert.deepEqual(f.releases,[]);
});
test('a restarted sentinel preserves the actual accepted current-title record through original pushedToday',async()=>{
  const first=fixture({preferences:{enabled:true}});first.run();await first.dispatch();assert.equal(first.sent.length,1);
  const second=fixture({preferences:{enabled:true},priorLog:first.records});second.run();await second.dispatch();none(second);assert.equal(second.quota.total,0);
});
test('a restarted sentinel preserves the actual unknown current-title reservation through original pushedToday',async()=>{
  const first=fixture({preferences:{enabled:true}});first.transport={ok:false,msg:'送达结果未知：socket timeout'};
  first.run();await first.dispatch();assert.equal(first.sent.length,1);
  const second=fixture({preferences:{enabled:true},priorLog:first.records});second.run();await second.dispatch();none(second);assert.equal(second.quota.total,0);
});
test('sector dedupe only recognizes exact old or current sector titles and the original same-day receipt states',async()=>{
  for(const row of [
    {title:'═══ 🌋 板块暴动 · 银行 ═══',status:'✅ 已送达(私密)',blocked:true},
    {title:'═══ 🌋 板块观察 · 银行 ═══',status:'⚠️ 送达结果未知(私密)',blocked:true},
    {title:'═══ 🌋 板块观察 · 银行地产 ═══',status:'✅ 已送达(私密)',blocked:false},
    {title:'═══ 🌋 板块观察 · 银行 ═══',status:'✅ 已送达(私密)',ts:NOW-86400000,blocked:false},
    {title:'═══ 🌋 板块观察 · 银行 ═══',status:'✅ 计算完成(dry 未发送)',blocked:false}
  ]){
    const {blocked,...record}=row,f=fixture({preferences:{enabled:true},priorLog:[{ts:NOW,...record}]});
    f.run();await f.dispatch();assert.equal(f.sent.length,blocked?0:1,JSON.stringify(record));
  }
});
