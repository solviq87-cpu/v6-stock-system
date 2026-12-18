'use strict';

process.env.TZ='Asia/Shanghai';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {createQueue}=require('../feishuq');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),realRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_REVIEW_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T08:00:00Z');
function fn(name){let a=source.indexOf('function '+name+'(');const b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);if(source.slice(a-6,a)==='async ')a-=6;return source.slice(a,b);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
const day=at=>new Date(at+8*3600000).toISOString().slice(0,10).replaceAll('-','');
function fixture({preferences,now=NOW,reviewDay=day(now),dry=false,editor=true}={}){
  const f={now,waits:[],slots:[],sent:[],publicSent:[],logs:[],records:[],releases:[],queues:[],timers:[],timeouts:[],remedies:[],
    primary:true,ready:true,marketReady:true,stale:'fresh',editor,dry,computeError:false,reviewComputes:0,sectorError:false,sectorRefreshes:0,transport:{ok:true,msg:'isolated acceptance'}};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  const row={code:'000001',name:'原复盘证券',sector:'银行',price:10,prob:40,limitUpCount:1,aboveMa5:true,
    themes:['原始主题'],reasonRaw:'原来源说明',reason:'原归因',peers:[{code:'000002',n:'原关联证券',lb:2}]};
  const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},lastPx:new Map(),
    review:{date:reviewDay,time:'15:45:00',head:'原日盘面头\n',ztN:1,items:[structuredClone(row)],poolMembers:[{code:row.code,name:row.name,src:'em'}]},
    candidatePool:[{code:'000003',name:'原候选证券',pct:2,sector:'银行',score:70,paths:['原候选条件']}],trendPool:[],bigMoney:{items:[]},buzhang:{items:[]},
    learn:{signals:[],samples:0,hits:0,scoreThreshold:60},ztPool:[structuredClone(row)],stocks:[],sectors:[{name:'银行'}],ztReasonHit:'1/1',
    ztPoolFetchOk:true,ztPoolFetchedAt:now-1000,ztDay:day(now),ztDayProbed:true};
  const queue=(send,options={})=>{const q=createQueue(send,{...options,now:()=>f.now,minGap:0,
    sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}});f.queues.push(q);return q;};
  const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:realRequire,structuredClone,Buffer,process:{env:{}},S,
    readReviewScorecard:async closeDay=>f.readSheet?f.readSheet(closeDay):{ok:true,result:{closeDay,summary:'缺少冻结记录'}},
    userConfigStore:{verify:()=>1},HD:{raw:{items:[]}},fastStockWatch:{read:()=>[]},_taskBusy:new Map(),
    FSQ:{createQueue:queue},feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
    redactSecrets:text=>text,inManualPush:()=>false,isReplica:()=>!f.primary,inQuietHours:()=>false,
    todayStr:()=>day(f.now),isTradeDay:d=>d.getDay()>0&&d.getDay()<6,marketReady:()=>f.marketReady,staleOf:()=>f.stale,
    _govCfg:key=>key==='pushDailyMsgs'?100:0,sseSendEdit(){},sseSend(){},privReady:()=>f.ready,
    sectorOfStock:row=>(S.candidatePool.find(s=>s.code===row.code)||S.ztPool.find(s=>s.code===row.code))?.sector||'',themeOfSec:s=>s,
    feishuChannel:kind=>({id:kind==='public'?'isolated-public':'isolated-private',secret:'',revision:1}),
    feishuSecId:()=> 'isolated-private',feishuSecMask:()=> 'isolated',feishuReady:()=>true,mailReady:()=>false,
    feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport;},
    pushLog:(status,text,meta)=>{f.logs.push([status,text,meta]);f.records.unshift({ts:f.now,status,title:c.pushTitle(text)});},
    PUSH_LOG:f.records,dataCapOf:()=>1000,_pushLast:{},govReleaseAll:rows=>f.releases.push(...rows),modDayRelease:key=>f.releases.push(key),
    refreshSectorsZT:async()=>{f.sectorRefreshes++;if(f.sectorError)throw Error('isolated sector source failure');},computeReview:async()=>{f.reviewComputes++;if(f.computeError)throw Error('isolated computation failure');if(f.onComputeReview)f.onComputeReview(S);return S.review;},
    fetchMarketBeta:async()=>{},runLearnCycle:async()=>{},remedySkip:(...args)=>f.remedies.push(args),remedyDone:(...args)=>f.remedies.push(args),
    setInterval:(callback,ms)=>f.timers.push({callback,ms}),setTimeout:(callback,ms)=>f.timeouts.push({callback,ms}),
    console:{log(){},warn(){},error(){}}});
  require('./helpers/news-known-empty-fixture').install(c);
  // 云端补充将这两个原入口接到共享锁；执行真实guard/helper，只隔离外部板块供数，不能以总是成功的替身放行。
  for(const name of ['guard','guardedSectorRefresh','reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions',
    'prepareRecommendationDelivery','extractStockCodes','pushAll','sendResultUnknown','feishuProbeAuthority','feishuSend',
    'pushTitle','pushIsOutStatus','pushLogCoversToday','pushedToday','dayKeyOf','sentToday','poolConfirmedEmpty',
    'prevTradeDay','reviewDataDay','reviewIsStale','boardHeight','todayHead','learnFusedReport','fusedEvoLine','buzhangItems'])vm.runInContext(fn(name),c);
  vm.runInContext(section('function buildReviewMessage(', '// ---------------- 次日作战计划'),c);
  // The report's existing source helpers and sender alias remain real.
  vm.runInContext(section('function poolReasonSection','// ⛔⛔ 补涨池条目唯一读取入口'),c);
  vm.runInContext("const HIT_THR=3;\n"+section('const PROB_DEF =','function probTag'),c);
  vm.runInContext(source.match(/^const EMP_BUCKETS =[^\n]+/m)[0],c);
  vm.runInContext("let _pushLogCapWarnDate='';const _bootAt=Date.now()-3600000,_bootMin=900,BOOT_EVIDENCE_MS=1800000,LATE_BOOT_GRACE_MIN=30,_bootHadTodayLog=true;let _bootNoEvidenceWarn='';const pushWecom=pushAll;let reviewSentDate='';",c);
  vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
  vm.runInContext(section('const _fsPrivateQueue =','// opts.priority'),c);
  // The original automatic callback and original startup callbacks, registered
  // through isolated timers; no real interval or external computation is run.
  vm.runInContext(section("  let reviewBusy = false, reviewTries = 0, _rtDay = '';",'  // 一进二启动补发'),c);
  vm.runInContext(section('  const _healthHealReview = async () => {','  // —— 补推：次日作战计划'),c);
  const manual=section("  if (p === '/api/review-digest' && req.method === 'POST') {",'  // 手动补发「竞价强势票');
  c.manualBody=JSON.stringify({token:'isolated-editor',dry});c.requireEditor=()=>f.editor;c.json=(_res,response)=>{f.response=response;};
  vm.runInContext("function manualEntry(){const p='/api/review-digest',req={method:'POST'},res={},u={searchParams:new URLSearchParams()},body=manualBody;"+manual+'}',Object.assign(c,{URLSearchParams}));
  c._fsQueue=queue((text,done)=>{f.publicSent.push(text);done(f.transport.ok,f.transport.msg);});
  f.settle=async()=>{for(let i=0;i<3;i++)await new Promise(setImmediate);};
  f.dispatch=async()=>{
    for(let turn=0;turn<20;turn++){
      while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
      await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
    }
  };
  f.run=async path=>{
    if(path==='automatic')await f.timers[0].callback();
    else if(path==='startup')vm.runInContext('_reviewStartupCheck()',c);
    else if(path==='heal')f.healResult=await vm.runInContext('_healthHealReview()',c);
    else if(path==='manual')c.manualEntry();
    else throw Error('unexpected entry');
    await f.settle();
  };
  f.lock=()=>vm.runInContext('reviewSentDate',c);f.quota=vm.runInContext('MSG_STAT',c);f.c=c;f.S=S;return f;
}
function none(f){assert.equal(f.sent.length,0);assert.equal(f.publicSent.length,0);}
const paths=['automatic','startup','heal','manual'];

test('all four original review entries preserve the original builder and private sender for unsaved users',async()=>{
  for(const path of paths){
    const f=fixture(),body=f.c.buildReviewMessage()+'\n\n缺少冻结记录';await f.run(path);await f.dispatch();
    assert.equal(f.sent.length,1,path);assert.equal(f.sent[0],body,path);assert.equal(f.publicSent.length,0);
    assert.equal(f.quota.total,0);assert.equal(f.lock(),'20261130');
  }
});
for(const path of paths)test('saved shutdown blocks the actual '+path+' review entry without claiming the day sent',async()=>{
  const f=fixture({preferences:{enabled:false}});await f.run(path);await f.dispatch();none(f);assert.equal(f.lock(),'');
});
test('the mixed original report consumes its market, sector, stock and research categories and close-report switch',async()=>{
  for(const category of ['market','sector','stock','research','close']){
    const preferences=category==='close'?{enabled:true,schedule:{close:{enabled:false}}}:{enabled:true,categories:{[category]:false}};
    const f=fixture({preferences});await f.run('automatic');await f.dispatch();none(f);assert.equal(f.lock(),'');
  }
});
test('mixed review text and name-only peers do not acquire a personal, industry, risk or opportunity scope',async()=>{
  for(const mode of ['holdings-only','watchlist-only','industries-only','important-opportunities','risk-only','market-summary','ai-research']){
    const f=fixture({preferences:{enabled:true,mode,industries:['银行']}});await f.run('automatic');await f.dispatch();none(f);
  }
});
test('waiting reviews reread shutdown, schedule, mode and deletion of an already saved setting',async()=>{
  for(const change of ['enabled','close','mode','removed']){
    const f=fixture({preferences:{enabled:true}});await f.run('automatic');assert.equal(f.lock(),'20261130');
    if(change==='enabled')f.S.config.investmentAssistant.enabled=false;
    else if(change==='close')f.S.config.investmentAssistant.schedule.close.enabled=false;
    else if(change==='mode')f.S.config.investmentAssistant.mode='holdings-only';else delete f.S.config.investmentAssistant;
    await f.dispatch();none(f);assert.equal(f.lock(),'20261130','existing admitted daily reservation remains');
  }
});
test('waiting original reviews reject revisions of the report, peers, auxiliary pool or learning figures',async()=>{
  for(const change of ['review','peers','pool','learning']){
    const f=fixture({preferences:{enabled:true}});await f.run('automatic');
    if(change==='review')f.S.review.items[0].reasonRaw='修订原因';
    else if(change==='peers')f.S.review.items[0].peers[0].n='修订关联证券';
    else if(change==='pool')f.S.candidatePool[0].paths=['修订条件'];
    else {f.S.learn.samples=10;f.S.learn.hits=5;}
    await f.dispatch();none(f);
  }
});
test('waiting review data held, a changed data date and a new calendar day stop the old body',async()=>{
  for(const change of ['held','date','day']){
    const f=fixture({preferences:{enabled:true}});await f.run('automatic');
    if(change==='held')f.stale='held';else if(change==='date')f.S.review.date='20261127';else f.now+=86400000;
    await f.dispatch();none(f);
  }
});
test('the healing entry cannot send a retained prior-day or held report as today',async()=>{
  for(const change of ['date','held']){
    const f=fixture({preferences:{enabled:true}});if(change==='date')f.S.review.date='20261127';else f.stale='held';
    await f.run('heal');await f.dispatch();none(f);assert.equal(f.lock(),'');
  }
});
test('healing a retained nonempty review recomputes once only on a confirmed matching source day',async()=>{
  const f=fixture({preferences:{enabled:true},reviewDay:'20261127'});
  f.onComputeReview=S=>{S.review={...S.review,date:day(f.now)};f.stale='fresh';};
  await f.run('heal');await f.dispatch();
  assert.equal(f.reviewComputes,1);assert.equal(f.sent.length,1);assert.equal(f.lock(),day(f.now));
  for(const reason of ['unprobed','wrong-day','still-held','failed']){
    const x=fixture({preferences:{enabled:true},reviewDay:'20261127'});
    if(reason==='unprobed')x.S.ztDayProbed=false;
    if(reason==='wrong-day')x.S.ztDay='20261127';
    if(reason==='still-held')x.stale='held';
    if(reason==='failed')x.computeError=true;
    await x.run('heal');await x.dispatch();none(x);assert.equal(x.lock(),'');
    assert.equal(x.reviewComputes,['unprobed','wrong-day'].includes(reason)?0:1,reason);
  }
});
test('manual previous-day replay keeps its actual date prefix and original day lock',async()=>{
  const f=fixture({preferences:{enabled:true},now:Date.parse('2026-11-30T01:00:00Z'),reviewDay:'20261127'});
  await f.run('manual');await f.dispatch();assert.equal(f.sent.length,1);assert.match(f.sent[0],/^📌 补发 · 数据日 20261127\n/);
  assert.equal(f.lock(),'20261127');
});
test('a freshly calculated today report in a manual morning request does not inherit the previous day label',async()=>{
  const f=fixture({preferences:{enabled:true},now:Date.parse('2026-11-30T01:00:00Z'),reviewDay:'20261130'});
  await f.run('manual');await f.dispatch();assert.equal(f.sent.length,1);assert.doesNotMatch(f.sent[0],/^📌 补发 · 数据日 20261127/);
  assert.equal(f.lock(),'20261130');
});
test('manual dry and original editor rejection remain non-sending and do not claim the day',async()=>{
  for(const options of [{dry:true},{editor:false}]){
    const f=fixture(options);await f.run('manual');await f.dispatch();none(f);assert.equal(f.lock(),'');
  }
});
test('a manual send rejected by the original private-channel gate does not claim the review day',async()=>{
  const f=fixture({preferences:{enabled:true}});f.ready=false;
  await f.run('manual');await f.dispatch();none(f);assert.equal(f.lock(),'');
});
test('an unknown review receipt retains the original daily reservation and no retry or public fallback occurs',async()=>{
  const f=fixture({preferences:{enabled:true}});f.transport={ok:false,msg:'送达结果未知：socket timeout'};
  await f.run('automatic');await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.lock(),'20261130');
  await f.run('startup');await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicSent.length,0);
  assert.equal(f.queues.reduce((n,q)=>n+q.stats().retried,0),0);assert.deepEqual(f.releases,[]);
});

for(const path of ['automatic','manual'])test('actual '+path+' review shares the cloud busy gate without reserving a stale report',async()=>{
  const f=fixture({preferences:{enabled:true}});
  f.c._taskBusy.set('sectorsZT',{startedAt:f.now,warned:false});
  await f.run(path);await f.dispatch();none(f);
  assert.equal(f.sectorRefreshes,0);assert.equal(f.lock(),'');
  assert.equal(f.c._taskBusy.has('sectorsZT'),true,'a competing producer cannot release the current owner lock');
});
for(const path of ['automatic','manual'])test('actual '+path+' review stops on a failed shared refresh and can explicitly retry after recovery',async()=>{
  const f=fixture({preferences:{enabled:true}});f.sectorError=true;
  await f.run(path);await f.dispatch();none(f);assert.equal(f.lock(),'');
  assert.equal(f.c._taskBusy.size,0);assert.equal(f.sectorRefreshes,1);
  f.sectorError=false;await f.run(path);await f.dispatch();
  assert.equal(f.sent.length,1);assert.equal(f.publicSent.length,0);assert.equal(f.lock(),'20261130');
});

test('each original delivery path includes private frozen results and rechecks them on dispatch',async()=>{
 for(const path of paths){
  const f=fixture(),sheet={closeDay:'2026-11-30',summary:'昨日入选成绩',lines:['600000 较入选 -5.00%'],identity:'first'};
  f.readSheet=async closeDay=>({ok:closeDay===sheet.closeDay,result:sheet});
  await f.run(path);await f.dispatch();
  assert.equal(f.sent.length,1,path);assert.match(f.sent[0],/600000 较入选 -5.00%/);assert.equal(f.publicSent.length,0);
 }
 const f=fixture(),sheet={closeDay:'2026-11-30',summary:'昨日入选成绩',lines:['600000'],identity:'first'};
 f.readSheet=async()=>({ok:true,result:sheet});
 await f.run('automatic');sheet.identity='changed';await f.dispatch();none(f);
});
test('a busy or replaced archive read cannot reserve the close report',async()=>{
 for(const race of [false,true]){
  const f=fixture();
  f.readSheet=async closeDay=>{
   if(!race)return {ok:false,code:'WORKSPACE_BUSY'};
   f.S.review={...f.S.review};return {ok:true,result:{closeDay,summary:'旧成绩'}};
  };
  await f.run('automatic');await f.dispatch();none(f);assert.equal(f.lock(),'');
 }
});

test('review and relay retain unknown heights separately from true first boards and observed zeros',()=>{
 const f=fixture(),row=f.S.review.items[0];
 const entries=[{...row,name:'实报',breakCount:0,limitUpCount:1,sealAmount:0},
  {...row,name:'缺证',limitUpCount:null,breakCount:null,sealAmount:null},
  {...row,name:'窗口',limitUpCount:2,streakCont:false},
  {...row,name:'原连板',limitUpCount:2,streak:8},
  {...row,name:'高板',limitUpCount:9}];
 f.S.ztPool=entries;f.S.review.items=entries;
 const head=f.c.todayHead(),message=f.c.buildReviewMessage();
 assert.match(head,/9板 1只.*2板 1只.*首板 1只.*板位未知 2只/);
 assert.match(message,/首板1只 连板2只 板位未知2只/);
 assert.match(message,/缺证[(]板位未知[)]/);
 assert.match(message,/实报[(]首板[)].*开板0次/);
 assert.match(message,/原连板[(]2板[)]/);
 vm.runInContext(fn('relaySection'),f.c);
 const relay=f.c.relaySection(entries);
 assert.match(relay,/缺证.*板位未知.*封单未知/);
 assert.match(relay,/实报.*首板.*封单0元/);
 assert.match(relay,/窗口.*板位未知/);
 assert.equal(f.sent.length+f.publicSent.length,0);
});
