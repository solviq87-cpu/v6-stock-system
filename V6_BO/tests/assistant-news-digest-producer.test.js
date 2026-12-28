'use strict';
// Original timers/manual handler -> original builder -> pushAll/private queue.
// Only clock, provider input and gateway are isolated. Journal and both paper
// accounts use the original durable services in disposable directories.
process.env.TZ='Asia/Shanghai';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),{createQueue}=require('../feishuq');
const Journal=require('../src/core/news-evidence-journal');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {projectLegacy}=require('../src/core/legacy-paper-projection');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),serverRequire=createRequire(serverPath),baseDir=path.dirname(serverPath);
const source=fs.readFileSync(process.env.FAYO_P17_SERVER_SOURCE||serverPath,'utf8');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function fixture(t,{preferences,kind='daily'}={}){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'news-digest-producer-')),root=path.join(directory,'news');
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const f={now:Date.parse((kind.includes('holiday')?'2026-10-07':kind==='weekend'?'2026-11-29':'2026-11-30')+'T13:00:00Z'),
  waits:[],slots:[],timers:[],jobs:[],sent:[],publicCalls:0,logs:[],manual:false,primary:true,privateReady:true,
  configRevision:1,configFailure:false,accountReads:0,paperReads:0,transport:{ok:true,msg:'isolated gateway accepted'}};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
 const day=()=>new Date(f.now+28800000).toISOString().slice(0,10);
 const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},
  stocks:[{code:'000001',name:'隔离公司甲'},{code:'600000',name:'隔离公司乙'}],sectors:[{name:'银行'},{name:'新能源'}],secStocks:new Map(),
  news:{good:[],bad:[],goodAll:[],badAll:[],neutralAll:[],goodCodes:new Set(),badCodes:new Set(),badSectors:new Set(),goodPushed:new Set(),holidayBuf:[]}};
 const PAPER_CFG={pool:{name:'A·跟单盘',initial:100000},pre:{name:'B·预选盘',initial:500000}},PAPER={},accounts={},revisions={},files={};
 for(const key of Object.keys(PAPER_CFG)){
  files[key]=path.join(directory,key+'.json');
  accounts[key]=createPaperApplicationService({file:files[key],clock:()=>f.now,calendar:{isOpen:()=>true}});
  const initial=PAPER_CFG[key].initial;
  const book=accounts[key].adoptLegacy({initial,cash:initial,realized:0,enabled:true,positions:{},trades:[]});
  PAPER[key]=projectLegacy(book);delete PAPER[key].initial;revisions[key]=book.revision;
 }
 const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,fs,path,__dirname:baseDir,process:{env:{V6_NEWS_EVIDENCE_DIR:root}},S,PAPER,PAPER_CFG,
  _paperAuthority:Object.fromEntries(Object.entries(accounts).map(([key,app])=>[key,{read(){f.accountReads++;return app.read();}}])),_paperAuthorityRevision:revisions,
  require:name=>{
   if(name==='./src/core/news-evidence-journal')return {...Journal,
    captureProviderBatch:(p,raw)=>Journal.captureProviderBatch(p,raw,{now:f.now}),readJournal:p=>Journal.readJournal(p,{now:f.now})};
   if(name==='./src/core/news-china-clock')return {newsChinaClock:(now=f.now)=>serverRequire(name).newsChinaClock(now)};
   return serverRequire(name);
  },
  userConfigStore:{verify(){if(f.configFailure)throw Error('isolated settings unavailable');return f.configRevision;}},
  assistantSettings:serverRequire('./src/server/investment-assistant-settings'),assistantLegacySettings:()=>({}),
  FSQ:{createQueue:(send,options)=>(f.queue=createQueue(send,{...options,now:()=>f.now,minGap:0,
   sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}}))},
  feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
  redactSecrets:text=>text,inManualPush:()=>f.manual,isReplica:()=>!f.primary,inQuietHours:()=>false,
  todayStr:()=>day().replaceAll('-',''),_govCfg:key=>key==='pushDailyMsgs'?100:0,
  sseSendEdit(){},sseSend(){},privReady:()=>f.privateReady,mailReady:()=>false,feishuReady:()=>true,
  feishuChannel:()=>({id:'isolated-digest-private',secret:'',revision:1}),feishuSecId:()=> 'isolated-digest-private',feishuSecMask:()=> 'isolated',
  feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport;},
  feishuSend(){f.publicCalls++;},sendQQMail(){f.publicCalls++;},
  pushLog:(...args)=>f.logs.push(args),_pushLast:{},govReleaseAll(){},modDayRelease(){},
  isTradeDay:d=>{const date=typeof d.isoDay==='string'?d.isoDay:
   d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
   if(date>='2026-10-01'&&date<='2026-10-07')return false;return d.getDay()!==0&&d.getDay()!==6;},
  sentToday:(lock,ds)=>lock===ds,setInterval:callback=>{f.timers.push(callback);},
  requireEditor:()=>true,json:(_res,body)=>body,
  console:{log(){},warn(){},error(){}}});
 Object.defineProperty(c,'PAPER',{get(){f.paperReads++;return PAPER;},configurable:true});
 vm.runInContext(section('const NEWS_EVIDENCE_ROOT=','const HOLIDAY_BUF_CAP'),c);
 vm.runInContext(section('function classifyNews(','function mergeArchive('),c);
 for(const name of ['prepareRecommendationDelivery','extractStockCodes','sendResultUnknown','pushAll','feishuProbeAuthority',
  'investmentAssistantPreferences','buildNewsDigest','fmtD8','holidaySpanUpToToday','holidayDigestShouldFire'])vm.runInContext(fn(name),c);
 for(const name of ['newsDigestAccounts','pushNewsDigest'])if(source.includes('function '+name+'('))vm.runInContext(fn(name),c);
 vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
 vm.runInContext(section('const _fsPrivateQueue =','// 将同一轮触发的信号'),c);
 const originalPushAll=c.pushAll;
 c.pushAll=(text,force,options)=>{f.jobs.push({text,force,options});return originalPushAll(text,force,options);};
 c.pushWecom=c.pushAll;
 vm.runInContext("let digestSentDate='',weekendSentDate='',holidaySentDate='';",c);
 vm.runInContext(section('  // 每日新闻汇总推送：','  // ═══ go 轮 B2+B3'),c);
 const holidayStart=source.indexOf('  // ⛔ 2026-10-06 补：长假最后一晚重启一次');
 const holidayTimer=source.indexOf('  setInterval(() => {',holidayStart);
 const holidayEnd=source.indexOf('  }, 20000);',holidayTimer)+'  }, 20000);'.length;
 vm.runInContext(source.slice(holidayTimer,holidayEnd),c);
 const manual=section("  if (p === '/api/news-digest'",'  // 立即巡检 / 盘中推送链路自检');
 const manualHandler=vm.runInContext('(function(body){const p="/api/news-digest",req={method:"POST"},res={},u={searchParams:new URLSearchParams()};'+manual+'})',
  Object.assign(c,{URLSearchParams}));
 f.invoke=()=>{if(kind.startsWith('manual')){f.manual=true;try{return manualHandler(JSON.stringify({holiday:kind==='manual-holiday'}));}finally{f.manual=false;}}
  return f.timers[kind==='daily'?0:kind==='weekend'?1:2]();};
 f.raw=(patch={})=>({code:'digest-event',title:'银行公司中标重大订单',summary:'隔离原新闻资料',showTime:new Date(f.now-1000).toISOString(),stockList:['0.000001'],...patch});
 f.load=rows=>{
  c.captureNewsEvidence(rows);const names=new Map(S.stocks.map(row=>[row.code,row.name]));
  const items=[...c.classifyNews(rows,names),...c.classifyNeutral(rows,names)];
  for(const key of ['good','bad','neutral'])S.news[key+'All']=items.filter(row=>row.type===key);
  S.news.holidayBuf=items;return items;
 };
 f.revise=(eventId,patch={})=>{
  f.now+=1000;const original=Journal.readJournal(root,{now:f.now}).filter(row=>row.evidence.eventId===eventId).at(-1);
  const evidence=Object.fromEntries(Object.entries(original.evidence).filter(([key])=>!['bodyHash','uncertainty'].includes(key)));
  return Journal.appendBatch(root,[{...evidence,kind:'retracted',sourceRevisionId:'digest-revision-'+(original.sequence+1),
   supersedes:original.eventHash,receivedAt:f.now,revisedAt:f.now,...patch}],{now:f.now}).results[0];
 };
 f.hold=code=>{
  const legacy={initial:100000,cash:99000,realized:0,enabled:true,trades:[],positions:{[code]:{
   code,name:'原账户持仓',shares:100,buyPrice:10,basis:1000,buyTs:f.now-86400000}}};
  const book=accounts.pool.saveLegacy(legacy,accounts.pool.read().revision,{action:'reset'});
  PAPER.pool=projectLegacy(book);delete PAPER.pool.initial;revisions.pool=book.revision;
 };
 f.dispatch=async()=>{for(let i=0;i<20;i++){
  while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
  await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
 }};
 f.S=S;f.c=c;f.root=root;f.accounts=accounts;f.files=files;f.revisions=revisions;f.paper=PAPER;
 f.quota=vm.runInContext('MSG_STAT',c);return f;
}
function blocked(f){assert.equal(f.sent.length,0);assert.equal(f.publicCalls,0);assert.equal(f.queue.stats().retried,0);}

for(const kind of ['daily','manual','holiday','manual-holiday']){
 test(kind+' uses bound publication day for ISO and millisecond events at China midnight',async t=>{
  const f=fixture(t,{kind}),start=f.now-21*3600000;
  f.load([f.raw({code:'iso',title:'甲中标重大订单',showTime:new Date(start).toISOString()}),
   f.raw({code:'epoch',title:'乙中标重大订单',showTime:start+1}),
   f.raw({code:'undated',title:'丙中标重大订单',showTime:null})]);
  const result=f.invoke();await f.dispatch();
  if(kind.startsWith('manual'))assert.equal(result.ok,true);
  assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/甲中标重大订单/);
  assert.match(f.sent[0],/乙中标重大订单/);
  assert.doesNotMatch(f.sent[0],/丙中标重大订单/);
  assert.equal(f.publicCalls,0);
 });
}

for(const kind of ['daily','weekend','holiday','manual','manual-holiday']){
 test('P17 original '+kind+' entry preserves private legacy delivery and its original selected body',async t=>{
  const f=fixture(t,{kind}),before=Object.values(f.files).map(file=>fs.readFileSync(file));
  f.load([f.raw()]);const result=f.invoke();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicCalls,0);
  assert.match(f.sent[0],/银行公司中标重大订单/);assert.equal(f.quota.total,0);
  assert.deepEqual(Object.values(f.files).map(file=>fs.readFileSync(file)),before);
  if(kind.startsWith('manual'))assert.equal(result.ok,true);
 });
 test('P17 original '+kind+' entry cannot bypass a saved disabled assistant',async t=>{
  const f=fixture(t,{kind,preferences:{enabled:false}});f.load([f.raw()]);const result=f.invoke();await f.dispatch();blocked(f);
  if(kind.startsWith('manual'))assert.equal(result.ok,false,'a synchronous rejection is not an accepted manual send');
 });
}
for(const preferences of [{enabled:true,categories:{news:false}},
 {enabled:true,mode:'holdings-only'},{enabled:true,mode:'watchlist-only'},
 {enabled:true,mode:'industries-only',industries:['银行']},{enabled:true,mode:'risk-only'}])
test('P17 whole aggregate and portfolio body respects the saved content scope '+JSON.stringify(preferences),async t=>{
 const f=fixture(t,{preferences});f.load([f.raw()]);f.invoke();await f.dispatch();blocked(f);
});
for(const mode of ['custom','market-summary'])
test('P17 saved news-only '+mode+' renders and sends news without reading any account',async t=>{
 const f=fixture(t,{preferences:{enabled:true,mode,categories:{portfolio:false}}});f.load([f.raw()]);
 f.invoke();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicCalls,0);
 assert.match(f.sent[0],/银行公司中标重大订单/);assert.doesNotMatch(f.sent[0],/模拟盘|持仓|A·跟单盘|B·预选盘/);
 assert.equal(f.accountReads,0);assert.equal(f.paperReads,0);
});
for(const change of ['disabled','removed','unreadable'])
test('P17 queued original summary rereads saved preferences: '+change,async t=>{
 const f=fixture(t,{preferences:{enabled:true}});f.load([f.raw()]);f.invoke();assert.equal(f.jobs.length,1);
 if(change==='disabled')f.S.config.investmentAssistant=readAssistantPreferences({enabled:false});
 else if(change==='removed')delete f.S.config.investmentAssistant;
 else f.configFailure=true;
 await f.dispatch();blocked(f);
});
test('P17 every original aggregate contributor remains bound even beyond eight headline items',async t=>{
 const f=fixture(t);f.load(Array.from({length:10},(_,i)=>f.raw({code:'digest-'+i,title:'银行公司中标重大订单 '+i})));
 f.invoke();assert.doesNotMatch(f.jobs[0].text,/订单 9/);assert.match(f.jobs[0].text,/利好 10 条/);
 f.revise('digest-9');await f.dispatch();blocked(f);
});
test('P17 a wholly unrelated out-of-period event retraction does not invalidate this summary',async t=>{
 const f=fixture(t);f.load([f.raw(),f.raw({code:'other-day',showTime:'2026-11-29T01:00:00Z'})]);
 // The event remains in the append-only journal but contributes neither the
 // archive-count line nor this digest's selected facts or portfolio section.
 f.S.news.goodAll=f.S.news.goodAll.filter(row=>row.id!=='other-day');
 f.S.news.holidayBuf=f.S.news.holidayBuf.filter(row=>row.id!=='other-day');
 f.invoke();f.revise('other-day');await f.dispatch();assert.equal(f.sent.length,1);
});
test('P17 the literal archive-count line stays bound even when a removed row is outside the requested dates',async t=>{
 const f=fixture(t);f.load([f.raw(),f.raw({code:'archive-only',showTime:'2026-11-29T01:00:00Z'})]);
 f.invoke();assert.match(f.jobs[0].text,/近3日归档: 利空0\/利好2\/中性0/);
 f.S.news.goodAll=f.S.news.goodAll.filter(row=>row.id!=='archive-only');await f.dispatch();blocked(f);
});
test('P17 a current held negative outside the summary dates is an actual portfolio contributor',async t=>{
 const f=fixture(t);f.hold('000001');f.load([f.raw(),f.raw({code:'held-negative',title:'公司拟减持股份',showTime:'2026-11-29T01:00:00Z'})]);
 f.invoke();assert.match(f.jobs[0].text,/原账户持仓\(000001\).*持仓踩利空/);
 f.revise('held-negative');await f.dispatch();blocked(f);
});
test('P17 the current portfolio predicate expires independently of historical summary evidence',async t=>{
 const f=fixture(t);f.hold('000001');f.load([f.raw({title:'公司拟减持股份'})]);
 f.invoke();f.now+=3*86400000;
 assert.equal(f.c.newsEvidenceAllowsItem(f.S.news.badAll[0]),true);
 assert.equal(f.c.newsDecisionAllowsItem(f.S.news.badAll[0]),false);await f.dispatch();blocked(f);
});
test('P17 a deleted original account is not recreated or adopted by a digest',async t=>{
 const f=fixture(t);f.load([f.raw()]);fs.unlinkSync(f.files.pool);f.invoke();await f.dispatch();blocked(f);
 assert.equal(fs.existsSync(f.files.pool),false);
});
test('P17 a synchronous holiday subscription rejection leaves the original day available for a valid later attempt',async t=>{
 const f=fixture(t,{kind:'holiday',preferences:{enabled:false}});f.load([f.raw()]);
 f.invoke();await f.dispatch();blocked(f);
 f.S.config.investmentAssistant=readAssistantPreferences({enabled:true});f.invoke();await f.dispatch();assert.equal(f.sent.length,1);
});
test('P17 original historical holiday evidence retains its own dates rather than receiving a new current-news TTL',async t=>{
 const f=fixture(t,{kind:'holiday'});f.load([f.raw({showTime:'2026-10-02T01:00:00Z'})]);
 assert.equal(f.c.newsDecisionAllowsItem(f.S.news.goodAll[0]),false);
 assert.equal(f.c.newsEvidenceAllowsItem(f.S.news.goodAll[0]),true);
 f.invoke();await f.dispatch();assert.equal(f.sent.length,1);assert.match(f.sent[0],/银行公司中标重大订单/);
});
test('P17 an actual journal revision cannot lend its identity to an older queued body',async t=>{
 const f=fixture(t);f.load([f.raw()]);f.invoke();
 const revised=f.revise('digest-event',{kind:'revised',body:'修订正文'}),row=f.S.news.goodAll[0];
 row.summary='修订正文';row.newsEvidence={...row.newsEvidence,eventHash:revised.eventHash,sourceRevisionId:'digest-revision-2'};
 assert.equal(f.c.newsEvidenceAllowsItem(row),true);await f.dispatch();blocked(f);
});
for(const fault of ['unknown-intake','damaged-journal','damaged-account','reset-account','stale-projection'])
test('P17 queued summary rejects an unreadable or changed original dependency: '+fault,async t=>{
 const f=fixture(t);f.load([f.raw()]);f.invoke();
 if(fault==='unknown-intake')f.S.news.evidenceIntake={status:'unknown'};
 else if(fault==='damaged-journal')fs.writeFileSync(path.join(f.root,'000001.json'),'{}');
 else if(fault==='damaged-account')fs.writeFileSync(f.files.pool,'broken');
 else if(fault==='stale-projection')f.paper.pool.positions={'600000':{code:'600000',name:'未绑定替换'} };
 else{f.accounts.pool.saveLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]},
  f.accounts.pool.read().revision,{action:'reset'});}
 await f.dispatch();blocked(f);
});
test('P17 an unknown gateway result keeps the original daily marker without public fallback or retry',async t=>{
 const f=fixture(t);f.load([f.raw()]);f.transport={ok:false,msg:'送达结果未知：socket timeout'};
 f.invoke();await f.dispatch();f.invoke();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.publicCalls,0);
 assert.equal(f.queue.stats().retried,0);assert.equal(f.quota.total,0);
});
test('P17 automatic replicas preserve the original terminal receipt and daily lock without external delivery',async t=>{
 const f=fixture(t);f.primary=false;f.load([f.raw()]);
 f.invoke();await f.dispatch();f.invoke();await f.dispatch();blocked(f);
 assert.equal(f.jobs.length,1);assert.equal(f.c._pushLast.ret,true);
 assert.equal(f.logs.filter(row=>String(row[0]).includes('副本拦截')).length,1);
});
