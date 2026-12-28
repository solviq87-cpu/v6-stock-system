'use strict';

// Exercise the actual refreshNews -> pushAll -> private queue path against the
// original append-only journal. Providers, clock and gateway are isolated;
// neither real credentials nor a real external notification are used.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {spawnSync}=require('node:child_process');
const Journal=require('../src/core/news-evidence-journal');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const {createQueue}=require('../feishuq');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const assistantSettings=require('../src/server/investment-assistant-settings');
const serverPath=require.resolve('../server.js'),baseDir=path.dirname(serverPath),serverRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_P12_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T02:00:00Z');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}

function fixture(t,{preferences,holdings=[]}={}){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'news-producer-dispatch-')),root=path.join(directory,'news');
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const watch=createFastStockWatch(path.join(directory,'watch.json'));
  const f={now:NOW,batch:[],waits:[],slots:[],queue:null,jobs:[],sent:[],logs:[],errors:[],publicCalls:0,
    configRevision:1,primary:true,privateReady:true,watchReads:0,holdingsReads:0,quota:0,released:0,
    transport:{ok:true,msg:'isolated gateway accepted'},configReads:0};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  const S={config:preferences===undefined?{}:{investmentAssistant:validateAssistantPreferences(preferences)},
    stocks:[{code:'000001',name:'隔离直接甲'},{code:'600000',name:'隔离直接乙'}],
    sectors:[{name:'银行'},{name:'新能源'}],secStocks:new Map(),
    news:{good:[],bad:[],goodAll:[],badAll:[],neutralAll:[],goodCodes:new Set(),badCodes:new Set(),
      badSectors:new Set(),goodPushed:new Set(),holidayBuf:[]}};
  const rawHoldings={items:holdings.map(code=>({code}))};
  const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,fs,path,__dirname:baseDir,process:{env:{V6_NEWS_EVIDENCE_DIR:root}},S,
    require:name=>{
      if(name==='./src/core/news-evidence-journal')return {...Journal,
        captureProviderBatch:(p,raw)=>Journal.captureProviderBatch(p,raw,{now:f.now}),
        readJournal:p=>Journal.readJournal(p,{now:f.now})};
      if(name==='./src/core/private-news-relevance')return {createPrivateNewsRelevance:options=>
        serverRequire(name).createPrivateNewsRelevance({...options,clock:()=>f.now})};
      return serverRequire(name);
    },
    userConfigStore:{verify(){f.configReads++;return f.configRevision;}},assistantSettings,assistantLegacySettings:()=>({}),
    fastStockWatch:{read(){f.watchReads++;return watch.read();}},
    HD:{get raw(){f.holdingsReads++;return rawHoldings;}},
    FSQ:{createQueue:(send,options)=>(f.queue=createQueue(send,{...options,now:()=>f.now,minGap:0,
      sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}}))},
    feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
    HOLIDAY_BUF_CAP:1200,NEWS_ARCHIVE_CAP:300,within3Days:()=>true,isTradeDay:()=>true,isTradingTime:()=>true,
    fetchNewsPage:async()=>({data:{fastNewsList:f.batch}}),ensureSectorStocks:async()=>{},saveNews(){},
    A:{isJunkName:()=>false},redactSecrets:text=>text,inManualPush:()=>false,isReplica:()=>!f.primary,
    msgGate:()=>{f.quota++;return {ok:true,release(){f.released++;return true;}};},inQuietHours:()=>false,
    sseSendEdit(){},sseSend(){},privReady:()=>f.privateReady,
    feishuChannel:()=>({id:'isolated-news-private',secret:'',revision:1}),feishuSecId:()=> 'isolated-news-private',feishuSecMask:()=> 'isolated',
    feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return typeof f.transport==='function'?f.transport():f.transport;},
    feishuSend(){f.publicCalls++;},mailReady:()=>false,sendQQMail(){f.publicCalls++;},
    pushLog:(...args)=>f.logs.push(args),_pushLast:{},govReleaseAll(){},modDayRelease(){},
    console:{log(){},warn(){},error(...args){f.errors.push(args.map(String).join(' '));}}});
  for(const [start,end]of [['const NEWS_EVIDENCE_ROOT=','const HOLIDAY_BUF_CAP'],
    ['const NEWS_BAD_KW =','function saveNews()'],['function classifyNews(','async function fetchNewsPage(']])
    vm.runInContext(section(start,end),c);
  for(const name of ['prepareRecommendationDelivery','extractStockCodes','sendResultUnknown','pushAll',
    'feishuProbeAuthority','investmentAssistantPreferences'])vm.runInContext(fn(name),c);
  vm.runInContext('let _privateNewsRelevance=null;\n'+section('function privateNewsRelevance()','const observeFastStockMoves ='),c);
  vm.runInContext(section('const _fsPrivateQueue =','// 将同一轮触发的信号'),c);
  const originalPushAll=c.pushAll;
  c.pushAll=(message,force,options)=>{f.jobs.push({message,force,options});return originalPushAll(message,force,options);};
  vm.runInContext(section('async function refreshNews()','// 每日新闻汇总'),c);
  f.raw=(patch={})=>({code:'isolated-news-event',title:'公司中标重大订单',summary:'隔离消息，仅供测试原生产链',
    showTime:new Date(f.now-1000).toISOString(),stockList:['0.000001'],...patch});
  f.refresh=async rows=>{f.batch=rows;await c.refreshNews();};
  f.dispatch=async()=>{
    for(let n=0;n<20;n++){
      while(f.waits.length)f.waits.shift()();
      while(f.slots.length)f.slots.shift().run();
      await new Promise(setImmediate);
      if(!f.waits.length&&!f.slots.length)break;
    }
  };
  f.revise=(patch={},eventId)=>{
    f.now+=1000;
    const rows=Journal.readJournal(root,{now:f.now});
    const original=eventId?rows.filter(row=>row.evidence.eventId===eventId).at(-1):rows.at(-1);
    const evidence=Object.fromEntries(Object.entries(original.evidence).filter(([key])=>!['bodyHash','uncertainty'].includes(key)));
    return Journal.appendBatch(root,[{...evidence,kind:'revised',sourceRevisionId:'isolated-revision-'+(original.sequence+1),
      supersedes:original.eventHash,receivedAt:f.now,revisedAt:f.now,...patch}],{now:f.now}).results[0];
  };
  f.c=c;f.S=S;f.root=root;f.watch=watch;f.holdings=rawHoldings;
  return f;
}
function assertBlocked(f){assert.equal(f.sent.length,0);assert.equal(f.publicCalls,0);assert.equal(f.queue.stats().retried,0);}

test('P12 original legacy news without watch context keeps its private queue, dedup and honest acceptance result',async t=>{
  const f=fixture(t);await f.refresh([f.raw()]);assert.equal(f.jobs.length,1);assert.equal(f.sent.length,0);
  assert.equal(f.jobs[0].force,false);assert.equal(f.jobs[0].options.private,true);
  assert.doesNotMatch(f.jobs[0].message,/与你相关·原自选/);await f.dispatch();assert.equal(f.sent.length,1);
  assert.equal(f.publicCalls,0);assert.equal(f.released,0);assert.equal(f.holdingsReads,0);
  await f.refresh([f.raw()]);await f.dispatch();assert.equal(f.sent.length,1,'original goodPushed remains the only producer dedup');
});

test('P12 news without watch context cannot dispatch after an original journal retraction',async t=>{
  const f=fixture(t);await f.refresh([f.raw()]);assert.equal(f.jobs.length,1);
  f.revise({kind:'retracted'});await f.dispatch();assertBlocked(f);
});

test('P12 same-title original body revision invalidates the sealed queued news even if its mutable projection is replaced',async t=>{
  const f=fixture(t);await f.refresh([f.raw()]);const message=f.jobs[0].message;
  const revised=f.revise({body:'新版本正文，原消息必须停止'});
  const row=f.S.news.goodAll[0];row.summary='新版本正文，原消息必须停止';
  row.newsEvidence={...row.newsEvidence,eventHash:revised.eventHash,sourceRevisionId:'isolated-revision-2',recordedAt:f.now};
  assert.equal(f.c.newsDecisionAllowsItem(row),true,'current projection now genuinely matches the revised journal');
  await f.dispatch();assertBlocked(f);assert.equal(f.jobs[0].message,message);
});

test('P12 original publication expiry cannot be renewed by another successful poll or receipt clock',async t=>{
  const f=fixture(t);await f.refresh([f.raw({showTime:'2026-11-28T02:00:00Z'})]);assert.equal(f.jobs.length,1);
  f.now=Date.parse('2026-11-30T16:00:00Z');f.S.news.riskSnapshot.checkedAt=f.now;
  assert.equal(f.c.newsRiskSnapshotView().status,'available');
  assert.equal(f.c.newsDecisionAllowsItem(f.S.news.goodAll[0]),false);await f.dispatch();assertBlocked(f);
});

for(const fault of ['expired-source-snapshot','unknown-source','damaged-journal'])
test('P12 no-watch queued news fails closed for '+fault,async t=>{
  const f=fixture(t);await f.refresh([f.raw()]);
  if(fault==='expired-source-snapshot')f.now+=300001;
  else if(fault==='unknown-source')f.S.news.riskSnapshot.status='unknown';
  else fs.writeFileSync(path.join(f.root,'000001.json'),'{}');
  await f.dispatch();assertBlocked(f);
});

for(const preferences of [{enabled:false},{enabled:true,categories:{news:false}},
  {enabled:true,mode:'risk-only'},{enabled:true,mode:'important-opportunities'},{enabled:true,mode:'ai-research'}])
test('P12 an already saved news subscription narrows original producer admission: '+JSON.stringify(preferences),async t=>{
  const f=fixture(t,{preferences});await f.refresh([f.raw()]);await f.dispatch();assertBlocked(f);
  assert.equal(f.S.news.goodPushed.has('isolated-news-event'),true,'filtered old news must not flood when the mode is reopened');
});

test('P12 current news category is checked again after queueing',async t=>{
  const f=fixture(t,{preferences:{enabled:true}});await f.refresh([f.raw()]);assert.equal(f.jobs.length,1);
  f.S.config.investmentAssistant=validateAssistantPreferences({categories:{news:false}},{current:f.S.config.investmentAssistant});
  await f.dispatch();assertBlocked(f);
});

test('P12 current original holdings are reread rather than reusing the list at admission',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});
  await f.refresh([f.raw()]);assert.equal(f.queue.running,true);f.holdings.items=[];
  await f.dispatch();assertBlocked(f);assert.ok(f.holdingsReads>=2);
});

for(const mode of ['holdings-only','watchlist-only'])
test('P12 mixed direct securities are rejected for '+mode+' instead of approving the matching subset',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode},holdings:['000001']});f.watch.set('000001',true,'隔离自选');
  await f.refresh([f.raw({stockList:['0.000001','1.600000']})]);
  assert.match(f.jobs[0].message,/600000/);await f.dispatch();assertBlocked(f);
});

test('P12 industry subscriptions apply to every original sector in an aggregated news body',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'industries-only',industries:['银行']}});
  await f.refresh([f.raw({title:'银行板块及新能源板块公司中标重大订单'})]);
  assert.deepEqual([...f.S.news.goodAll[0].sectors],['银行','新能源']);await f.dispatch();assertBlocked(f);
});

test('P12 indirect stock names rendered from the sector cache cannot bypass the subscribed symbol scope',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});
  f.S.secStocks.set('银行',{list:[{code:'600000',name:'隔离范围外成分股',pct:2}]});
  await f.refresh([f.raw({title:'银行板块公司中标重大订单'})]);
  assert.match(f.jobs[0].message,/隔离范围外成分股/);await f.dispatch();assertBlocked(f);
});

test('P12 an extra security written in original summary text is part of the frozen message scope',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});
  await f.refresh([f.raw({summary:'公司公告同时涉及证券 600000（隔离样例）'})]);
  assert.match(f.jobs[0].message,/600000/);await f.dispatch();assertBlocked(f);
});

test('P12 a removed indirect watchlist member blocks a message whose original personalized direct match is unchanged',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'watchlist-only'}});
  f.watch.set('000001',true,'隔离直接');f.watch.set('600000',true,'隔离间接');
  f.S.secStocks.set('银行',{list:[{code:'600000',name:'隔离间接',pct:1}]});
  await f.refresh([f.raw({title:'银行板块公司中标重大订单'})]);assert.equal(f.queue.running,true);
  f.watch.set('600000',false);await f.dispatch();assertBlocked(f);
});

test('P12 a persisted enabled matching subscription and unchanged original private relevance still send',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'watchlist-only'}});f.watch.set('000001',true,'隔离自选');
  await f.refresh([f.raw()]);await f.dispatch();assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/与你相关·原自选/);assert.equal(f.publicCalls,0);assert.ok(f.configReads>0);
});

test('P12 an uncertain original private receipt retains the original producer dedup and quota hold',async t=>{
  const f=fixture(t);f.transport={ok:false,msg:'送达结果未知：socket timeout'};
  await f.refresh([f.raw()]);await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.released,0);
  await f.refresh([f.raw()]);await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicCalls,0);
  assert.equal(f.queue.stats().retried,0);assert.ok(f.logs.some(row=>String(row[0]).includes('结果未知')));
});

for(const preferences of [{enabled:true,mode:'holdings-only'},
  {enabled:true,mode:'industries-only',industries:['银行']}])
test('P12 a matching saved scope still delivers: '+preferences.mode,async t=>{
  const f=fixture(t,{preferences,holdings:['000001']});
  await f.refresh([f.raw({title:'银行板块公司中标重大订单'})]);await f.dispatch();
  assert.equal(f.sent.length,1);assert.equal(f.publicCalls,0);assert.equal(f.released,0);
});

test('P12 every actually selected event in a multi-news body is bound to the original journal revision',async t=>{
  const f=fixture(t);await f.refresh([f.raw(),f.raw({code:'isolated-second-event',title:'第二家公司中标重大订单'})]);
  assert.match(f.jobs[0].message,/第二家公司/);f.revise({kind:'retracted'},'isolated-second-event');
  assert.equal(f.c.newsDecisionAllowsItem(f.S.news.goodAll.find(row=>row.id==='isolated-news-event')),true,'the first original news remains eligible');
  await f.dispatch();assertBlocked(f);
});

test('P12 rendered explicit sectors beyond the two-sector preview still belong to the subscription scope',async t=>{
  const f=fixture(t,{preferences:{enabled:true,mode:'industries-only',industries:['银行','新能源']}});
  f.S.sectors.push({name:'半导体'});
  await f.refresh([f.raw({title:'银行板块及新能源板块公司中标重大订单',summary:'本消息还涉及半导体板块。隔离原文。'})]);
  assert.deepEqual([...f.S.news.goodAll[0].sectors],['银行','新能源']);
  assert.match(f.jobs[0].message,/半导体板块/);await f.dispatch();assertBlocked(f);
});

test('P12 an original rate-limit receipt is terminal even after a journal revision',async t=>{
  const f=fixture(t);f.transport=()=>{f.revise({kind:'retracted'});return {ok:false,msg:'HTTP 429 too many requests'};};
  await f.refresh([f.raw()]);await f.dispatch();
  assert.equal(f.sent.length,1);assert.equal(f.queue.stats().retried,0);assert.equal(f.publicCalls,0);
  assert.equal(f.queue.running,false);assert.equal(f.S.news.goodPushed.has('isolated-news-event'),true);
});

test('P12 saved assistant configuration cannot disappear into legacy allowance for an already queued news message',async t=>{
  const f=fixture(t,{preferences:{enabled:true}});await f.refresh([f.raw()]);assert.equal(f.queue.running,true);
  delete f.S.config.investmentAssistant;await f.dispatch();assertBlocked(f);
});

test('P12 first observed saved preferences bind even a message originally admitted under legacy settings',async t=>{
  const f=fixture(t);await f.refresh([f.raw()]);
  f.S.config.investmentAssistant=validateAssistantPreferences({enabled:true});
  assert.equal(f.jobs[0].options.beforeSend().ok,true);
  delete f.S.config.investmentAssistant;await f.dispatch();assertBlocked(f);
});

for(const variant of ['resolved-with-forged-ok','rejected'])
test('P12 personal review remains synchronous and drains an unsupported Promise: '+variant,()=>{
  // Strict rejection handling in an isolated child makes an unhandled Promise
  // an actual process failure, without weakening the parent test runner.
  const script=[
    "const assert=require('node:assert/strict');",
    "const {newsProducerSendGuard}=require('./src/server/news-producer-send-guard');",
    "const check=newsProducerSendGuard({items:[{codes:['000001']}],contentCodes:['000001'],contentSectors:[],",
    "allowOriginalNewsItem:()=>true,readPreferences:()=>undefined,isAuthorized:()=>true,sourceReady:()=>true,",
    variant==='rejected'?"beforeSend:()=>Promise.reject(Error('isolated-private-review-failure'))});":
      "beforeSend:()=>Object.assign(Promise.resolve({ok:true}),{ok:true})});",
    "assert.equal(check().ok,false);setImmediate(()=>process.stdout.write('synchronous-block-without-unhandled-rejection'));"
  ].join('\n');
  const child=spawnSync(process.execPath,['--unhandled-rejections=strict','-e',script],{cwd:baseDir,encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);assert.match(child.stdout,/synchronous-block-without-unhandled-rejection/);
});
