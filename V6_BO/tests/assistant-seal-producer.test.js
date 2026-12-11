'use strict';

process.env.TZ='Asia/Shanghai';

// Exercise the original producer, fact reviewer, pushAll and private queue.
// Provider rows, current configuration, time and the gateway are isolated.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {createQueue}=require('../feishuq');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),realRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_SEAL_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T02:00:00Z');
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fixture({preferences,reason=''}={}){
  const f={now:NOW,waits:[],slots:[],sent:[],publicSent:[],logs:[],releases:[],queues:[],primary:true,ready:true,
    transport:{ok:true,msg:'isolated acceptance'},configReads:0,privateReads:0,reason,configAvailable:true};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  f.row=code=>({code,name:'原池证券'+code,sector:'银行',price:10,sealAmount:1e8,firstSeal:'09:40:00',
    factEvidence:{kind:'provider-limit-up-pool-record',tradeDate:'2026-11-30',source:'em',observedAt:NOW-1000}});
  const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},
    lastPx:new Map(),sectors:[{name:'银行'},{name:'新能源'}],ztPool:[f.row('000001')],stocks:[],
    ztPoolFetchOk:true,ztPoolSourceStatus:{status:'ready',requestedTradeDate:'2026-11-30',sourceTradeDate:'2026-11-30',receivedAt:NOW-1000}};
  const queue=(send,options={})=>{const q=createQueue(send,{...options,now:()=>f.now,minGap:0,
    sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}});f.queues.push(q);return q;};
  const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:realRequire,structuredClone,Buffer,process:{env:{}},S,
    SignalEvidence:realRequire('./src/core/signal-evidence-chain'),
    userConfigStore:{verify(){f.configReads++;if(!f.configAvailable)throw Error('isolated unavailable original config');return 1;}},
    HD:{get raw(){f.privateReads++;return {items:[{code:'000001'}]};}},
    fastStockWatch:{read(){f.privateReads++;return [{code:'000001'}];}},
    FSQ:{createQueue:queue},feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
    redactSecrets:text=>text,inManualPush:()=>false,isReplica:()=>!f.primary,inQuietHours:()=>false,
    todayStr:()=>new Date(f.now+8*3600000).toISOString().slice(0,10).replaceAll('-',''),
    _govCfg:key=>key==='pushDailyMsgs'?100:0,sseSendEdit(){},sseSend(){},privReady:()=>f.ready,
    sectorOfStock:row=>S.ztPool.find(s=>s.code===row.code)?.sector||'',sectorHeat:()=>({hot:true}),
    _ztSentPushed:new Set(),pushIntensityOf:()=>1,ztReasonOf:()=>f.reason,sentLogPush(){},
    logSignal(){},learningSignalExtra:(row,extra)=>({...extra,sourceRecord:row}),
    feishuChannel:kind=>({id:kind==='public'?'isolated-public':'isolated-private',secret:'',revision:1}),
    feishuSecId:()=> 'isolated-private',feishuSecMask:()=> 'isolated',feishuReady:()=>true,mailReady:()=>false,
    feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport;},
    pushLog:(...args)=>f.logs.push(args),_pushLast:{},
    govReleaseAll:rows=>f.releases.push(...rows),modDayRelease:key=>f.releases.push(key),
    console:{log(){},warn(){},error(){}}});
  require('./helpers/news-known-empty-fixture').install(c);
  for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions',
    'prepareRecommendationDelivery','extractStockCodes','pushAll','sendResultUnknown','feishuProbeAuthority','feishuSend',
    'signalCondition','annotateSignalConditions','ztSealPush'])vm.runInContext(fn(name),c);
  vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
  vm.runInContext(section('const _fsPrivateQueue =','// opts.priority'),c);
  vm.runInContext(section('const _fmtSealY =','function ztSealPush'),c);
  c._fsQueue=queue((text,done)=>{f.publicSent.push(text);done(f.transport.ok,f.transport.msg);});
  f.dispatch=async()=>{
    for(let turn=0;turn<20;turn++){
      while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
      await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
    }
  };
  f.run=()=>c.ztSealPush(S.ztPool,S.ztPool.filter(row=>row&&row.code).length);
  f.quota=vm.runInContext('MSG_STAT',c);f.c=c;f.S=S;return f;
}
function none(f){assert.equal(f.sent.length,0);assert.equal(f.publicSent.length,0);}

test('unsaved original seal facts still reach only the private queue with their original source time and quota exemption',async()=>{
  const f=fixture();f.run();assert.equal(f.sent.length,0);await f.dispatch();assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/原池证券000001\(000001\).*池中记录价 10/);
  assert.match(f.sent[0],/记录日期 2026-11-30 · 来源 em · 本机观察 2026-11-30T01:59:59.000Z/);
  assert.match(f.sent[0],/封单 1.0亿 · 首封 09:40:00/);assert.equal(f.publicSent.length,0);assert.equal(f.quota.total,0);
});
test('saved assistant and stock shutdown each block the actual original seal sender',async()=>{
  for(const preferences of [{enabled:false},{enabled:true,categories:{stock:false}}]){
    const f=fixture({preferences});f.run();await f.dispatch();none(f);assert.equal(f.quota.total,0);
    assert.equal(f.c._ztSentPushed.has('000001'),true,'the original early daily marker is not rearmed');
  }
});
test('a saved custom subscription preserves the source fact and cannot acquire an opportunity, risk or research label',async()=>{
  const f=fixture({preferences:{enabled:true}});f.run();await f.dispatch();assert.equal(f.sent.length,1);
  for(const mode of ['important-opportunities','risk-only','market-summary','ai-research']){
    const f=fixture({preferences:{enabled:true,mode}});f.run();await f.dispatch();none(f);
  }
});
test('full-pool context and unstructured reasons do not inherit a principal stock personal or industry permission',async()=>{
  for(const mode of ['holdings-only','watchlist-only','industries-only']){
    const f=fixture({preferences:{enabled:true,mode,industries:['银行']},reason:'银行及其他未绑定主题共同变化'});
    f.S.ztPool.push({...f.row('000002'),sector:'新能源',sealAmount:1e7});
    f.run();await f.dispatch();none(f);assert.equal(f.privateReads,0);
  }
});
test('the original queue rereads saved shutdown, mode changes and deletion rather than reverting to legacy',async()=>{
  for(const change of ['enabled','stock','mode','removed']){
    const f=fixture({preferences:{enabled:true}});f.run();
    if(change==='enabled')f.S.config.investmentAssistant.enabled=false;
    else if(change==='stock')f.S.config.investmentAssistant.categories.stock=false;
    else if(change==='mode')f.S.config.investmentAssistant.mode='holdings-only';
    else delete f.S.config.investmentAssistant;
    await f.dispatch();none(f);assert.equal(f.quota.total,0);
  }
});
test('a legacy queued observation starts respecting a newly saved shutdown',async()=>{
  const f=fixture();f.run();f.S.config.investmentAssistant=readAssistantPreferences({enabled:false});
  await f.dispatch();none(f);
});
test('current source failure, changed count or changed source period invalidates the waiting original body',async()=>{
  for(const change of ['unavailable','count','day']){
    const f=fixture({preferences:{enabled:true}});f.run();
    if(change==='unavailable'){f.S.ztPoolFetchOk=false;f.S.ztPoolSourceStatus.status='unavailable';}
    else if(change==='count')f.S.ztPool.push({...f.row('000002'),sealAmount:1e7});
    else f.S.ztPoolSourceStatus.sourceTradeDate='2026-11-27';
    await f.dispatch();none(f);
  }
});
test('a revised, replaced or withdrawn original selected record cannot silently replace a sealed message',async()=>{
  for(const change of ['fact','price','replaced','removed']){
    const f=fixture({preferences:{enabled:true}});f.run();
    if(change==='fact')f.S.ztPool[0].factEvidence.source='new-provider';
    else if(change==='price')f.S.ztPool[0].price=11;
    else if(change==='replaced')f.S.ztPool[0]={...f.S.ztPool[0],factEvidence:{...f.S.ztPool[0].factEvidence,observedAt:NOW}};
    else f.S.ztPool=[];
    await f.dispatch();none(f);
  }
});
test('a reason revision while waiting does not authorize the already rendered original free text',async()=>{
  const f=fixture({preferences:{enabled:true},reason:'原说明'});f.run();f.reason='修订后说明';await f.dispatch();none(f);
});
test('the original dated fact purpose does not become a fabricated fifteen-second quote or approved TTL',async()=>{
  const f=fixture({preferences:{enabled:true}}),observedAt=Date.parse('2026-11-27T08:00:00Z');
  Object.assign(f.S.ztPool[0],{quoteAt:observedAt,receivedAt:observedAt,canNotify:false});
  Object.assign(f.S.ztPool[0].factEvidence,{tradeDate:'2026-11-27',observedAt});
  Object.assign(f.S.ztPoolSourceStatus,{requestedTradeDate:'2026-11-27',sourceTradeDate:'2026-11-27',receivedAt:observedAt});
  f.run();f.now+=16000;await f.dispatch();assert.equal(f.sent.length,1);assert.match(f.sent[0],/记录日期 2026-11-27/);
  for(const factEvidence of [null,{...f.row('000001').factEvidence,observedAt:NOW+1},
    {...f.row('000001').factEvidence,sourceConflict:true}]){
    const bad=fixture();bad.S.ztPool[0].factEvidence=factEvidence;bad.run();await bad.dispatch();none(bad);
    assert.equal(bad.c._ztSentPushed.size,0,'original failed fact review precedes daily mutation');
  }
});
test('unavailable saved configuration or private authority prevents the original waiting send',async()=>{
  for(const change of ['config','replica','private']){
    const f=fixture({preferences:{enabled:true}});f.run();
    if(change==='config')f.configAvailable=false;else if(change==='replica')f.primary=false;else f.ready=false;
    await f.dispatch();none(f);assert.equal(f.publicSent.length,0);
  }
});
test('an unknown original gateway receipt preserves the daily marker without retry or public fallback',async()=>{
  const f=fixture({preferences:{enabled:true}});f.transport={ok:false,msg:'送达结果未知：socket timeout'};
  f.run();await f.dispatch();assert.equal(f.sent.length,1);f.run();await f.dispatch();assert.equal(f.sent.length,1);
  assert.equal(f.c._ztSentPushed.has('000001'),true);assert.equal(f.quota.total,0);assert.equal(f.publicSent.length,0);
  assert.equal(f.queues.reduce((n,q)=>n+q.stats().retried,0),0);assert.deepEqual(f.releases,[]);
});
