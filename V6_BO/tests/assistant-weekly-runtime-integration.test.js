'use strict';

// Exercise the actual root adapters, original archive reader and original
// runtime/queue using isolated archives, explicit calendar and a test-only
// original-policy fixture. No production account, gateway or phone is used.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire,Module}=require('node:module');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const {createAssistantWeeklySource}=require('../src/server/assistant-weekly-source');
const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
const {createAssistantSendAuthority}=require('../src/server/assistant-send-authority');
const {buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const {readAssistantPreferences,assistantSchedule}=require('../src/core/investment-assistant-preferences');
const {createQueue}=require('../feishuq');
const runtimePath=require.resolve('../src/server/investment-assistant-runtime');
function runtimeModule(){
  if(!process.env.FAYO_ASSISTANT_RUNTIME_SOURCE)return require(runtimePath);
  const loaded=new Module(runtimePath,module);loaded.filename=runtimePath;loaded.paths=module.paths;
  loaded._compile(fs.readFileSync(process.env.FAYO_ASSISTANT_RUNTIME_SOURCE,'utf8'),runtimePath);return loaded.exports;
}
const {createInvestmentAssistantRuntime}=runtimeModule();
const serverPath=require.resolve('../server.js'),serverSource=fs.readFileSync(serverPath,'utf8'),serverRequire=createRequire(serverPath);
const SUNDAY=Date.parse('2026-11-29T21:00:00+08:00');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function actual(name,deps){
  const start=serverSource.indexOf('function '+name+'('),end=serverSource.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,name+' must remain an actual server function');
  return new Function(...Object.keys(deps),serverSource.slice(start,end)+'\nreturn '+name+';')(...Object.values(deps));
}
function fixture(t,patch={}){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-weekly-root-'));fs.chmodSync(root,0o700);
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'research.json');
  const archive={scope:'live',revision:1,schemaVersion:1,researchOnly:true,canTrade:false,canNotify:false,
    ...Object.fromEntries(['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'].map(key=>[key,[]])),
    notes:[{id:'root-review',date:'2026-11-27',period:'day',kind:'brief',sampleSetFilter:'research',qualityFilter:'standard',
      createdAt:'2026-11-27T08:00:00.000Z',text:'# 日复盘\n\n## 盘面与指数\n\n- 原市场复盘隔离资料。\n\n## 个人交易复盘\n\n- 不得复制的私人明细。'}],
    plans:[{id:'root-plan',code:'000001',name:'隔离观察',sampleSet:'real',frozenAt:'2026-11-29T12:00:00.000Z',
      intendedDate:'2026-11-30',entryMax:10,stop:9,target:12,logic:'原条件仍待复核'}]};
  const write=()=>fs.writeFileSync(file,JSON.stringify({digest:hash(archive),state:archive}),{mode:0o600});write();
  const sessions=[];
  for(let date=new Date('2026-11-23T00:00:00Z');date.toISOString().slice(0,10)<='2026-12-06';date.setUTCDate(date.getUTCDate()+1))
    sessions.push({date:date.toISOString().slice(0,10),open:![0,6].includes(date.getUTCDay())});
  const calendar=createTradingCalendar({schemaVersion:1,exchange:'SSE',source:'isolated-root-explicit-calendar',
    from:'2026-11-23',to:'2026-12-06',sessions});
  const f={time:SUNDAY,preferences:readAssistantPreferences({enabled:true,schedule:{weekendSummary:true},...patch}),
    captureCalls:0,sourceInstances:0,rechecks:[],rows:[],pushes:[],transports:[],waits:[],watchlist:[],historyPrepares:[],afterCapture:null};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.time]));}static now(){return f.time;}}
  const display=at=>{const d=new Date(at+28800000),day=d.toISOString().slice(0,10);return {
    day:day.replaceAll('-',''),minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay:calendar.isOpen(day)};};
  const readPreferences=()=>readAssistantPreferences(f.preferences);
  const readCalendar=actual('investmentAssistantCalendar',{Date:Clock,marketDisplaySession:display,
    configuredTradingCalendar:calendar,require:serverRequire});
  const session=actual('investmentAssistantSession',{Date:Clock,marketDisplaySession:display,
    configuredTradingCalendar:calendar,investmentAssistantCalendar:readCalendar});
  const weeklySource=actual('investmentAssistantWeeklySource',{_investmentAssistantWeeklySource:null,
    shortlineResearchDir:()=>root,investmentAssistantCalendar:readCalendar,require:name=>{
      if(name!=='./src/server/assistant-weekly-source')return serverRequire(name);
      return {createAssistantWeeklySource(options){
        f.sourceInstances++;const source=createAssistantWeeklySource({...options,now:()=>f.time});
        return {capture:async at=>{f.captureCalls++;const value=await source.capture(at);if(f.afterCapture)f.afterCapture();return value;},
          recheck:(...args)=>{f.rechecks.push(args);return source.recheck(...args);}};
      }};
    }});
  const S={config:{},candidatePool:[],sectors:[],news:{goodAll:[],badAll:[],neutralAll:[]}};
  const HD={raw:{items:[]}},fastStockWatch={read:()=>f.watchlist};
  // This isolated source never claims that the production news journal exists.
  const newsDecisionAllowsItem=item=>S.news.neutralAll.some(row=>row.id===item.id&&row.title===item.title&&
    row.newsEvidence?.eventHash===item.newsEvidence?.eventHash);
  const snapshot=actual('investmentAssistantSnapshot',{Date:Clock,S,HD,fastStockWatch,require:serverRequire,
    investmentAssistantPreferences:readPreferences,investmentAssistantSession:session,newsDecisionAllowsItem,taskState:()=>({})});
  const policy=createAssistantPolicyBridge({config:()=>S.config,deliveryReview:text=>({ok:true,text,canRecommend:false}),
    loadRules:()=>({ruleVersion:'isolated-weekly-rule-v1',fingerprint:'a'.repeat(64),sourceKind:'isolated-fixture',
      admission:{preparePushPolicy(text,options){return {ok:true,policy:{schemaVersion:1,messageId:'b'.repeat(64),category:'B01',priority:'P3',
        generatedAt:options.pushPolicy.generatedAt,expiresAt:options.pushPolicy.expiresAt,eventId:options.pushPolicy.eventId,
        eventVersion:null,phase:'first',severity:'info',privateChannel:true,sensitiveKind:options.sensitiveKind,
        bypassOrdinaryQuota:false,urgent:false,purpose:'assistant-summary'}};},reviewPushPolicy:()=>({ok:true})},
      content:{reviewPushContent:text=>({ok:true,text})}})});
  const review=actual('reviewInvestmentAssistantEvent',{investmentAssistantPolicy:policy,
    investmentAssistantWeeklySource:weeklySource,newsDecisionAllowsItem,HD,fastStockWatch});
  const sendAuthority=createAssistantSendAuthority({review,now:()=>f.time});
  const queue=createQueue((text,done)=>{f.transports.push(text);done(true,'ok');},{now:()=>f.time,minGap:0,
    sleep:(_delay,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer:()=>{}});
  const pushAll=(text,force,options)=>{
    f.pushes.push({text,force,options});let localReview;
    const grant=sendAuthority.claim(options.assistantAdmission,text);assert.equal(grant?.ok,true);
    queue.send(text,(ok,msg)=>options.onReceipt({ok,msg,...(localReview?{localReview}:{})}),{beforeSend(){
      const checked=grant.beforeSend();if(checked?.ok!==true)localReview=checked;return checked;
    }});return true;
  };
  const runtimeFactory=actual('investmentAssistantRuntime',{_investmentAssistantRuntime:null,
    createInvestmentAssistantRuntime:deps=>{f.dependencies=deps;return createInvestmentAssistantRuntime({...deps,now:()=>f.time});},
    investmentAssistantPreferences:readPreferences,investmentAssistantSession:session,investmentAssistantWeeklySource:weeklySource,
    isReplica:()=>false,privReady:()=>true,userConfigStore:{verify:()=>1},require:()=>({noticeAuthorityVersion:()=>1}),
    investmentAssistantSnapshot:snapshot,buildAssistantScheduledReport,reviewInvestmentAssistantEvent:review,
    investmentAssistantSendAuthority:sendAuthority,readAssistantDispatchLog:({day,eventId})=>f.rows.filter(row=>row.day===day&&row.eventId===eventId),
    // Isolated original archive boundary, not production coverage. The real
    // archive writer, readback and failure paths have separate native tests.
    prepareInvestmentAssistantRuleHistory:(report,eventId,at)=>{
      assert.equal(eventId,crypto.createHash('sha256').update(report.dedupeKey).digest('hex'));
      assert.equal(at,f.time);f.historyPrepares.push({report,eventId,at});return true;
    },
    appendInvestmentAssistantLog:record=>{f.rows.push(structuredClone(record));return true;},pushAll,_pushLast:{},
    sendResultUnknown:actual('sendResultUnknown',{})});
  f.runtime=runtimeFactory();f.archive=archive;f.write=write;f.file=file;f.S=S;f.HD=HD;f.session=session;f.review=review;
  f.report=()=>assistantSchedule(readPreferences(),{now:f.time,session:session(f.time)}).reports[0];
  f.context=event=>({now:f.time,eventId:event.eventId,text:f.pushes[0]?.text||'隔离周摘要',report:f.report()});
  f.dispatch=()=>{assert.equal(f.waits.length,1);f.waits.shift()();};
  f.addNews=()=>S.news.neutralAll.push({id:'isolated-news',title:'隔离原新闻',summary:'隔离原摘要',type:'neutral',
    publishedAt:f.time-1000,receivedAt:f.time,codes:[],sectors:[],newsEvidence:{eventHash:'c'.repeat(64),sourceRevisionId:'isolated-1'}});
  return f;
}

test('the original Sunday slot captures the original archive, clips saved categories and carries its receipt to dispatch',async t=>{
  const f=fixture(t,{categories:{research:false}}),before=fs.readFileSync(f.file,'utf8');
  const view=await f.runtime.preview();assert.equal(view.reports[0].policyApproved,true);
  assert.equal(f.captureCalls,1);assert.equal(f.sourceInstances,1);assert.equal(f.rows.length,0);assert.equal(f.pushes.length,0);assert.equal(f.historyPrepares.length,0);
  assert.match(view.reports[0].text,/原市场复盘隔离资料/);assert.doesNotMatch(view.reports[0].text,/下周原冻结计划|私人明细/);
  await f.runtime.tick();assert.equal(f.pushes.length,1);assert.equal(f.captureCalls,2);assert.equal(f.historyPrepares.length,1);
  const event=f.pushes[0].options.assistantEvent;
  assert.equal(event.weeklyEvidenceUsed,true);assert.match(event.weeklyEvidenceId,/^[a-f0-9]{64}$/);
  assert.equal(event.authorizesDelivery,false);assert.equal(event.canTrade,false);assert.equal(event.center,'market');
  assert.deepEqual(event.contentCategories,['market','sector']);assert.equal(Object.isFrozen(event),true);
  assert.ok(f.rechecks.some(args=>args[0]===event.weeklyEvidenceId));
  const checks=f.rechecks.length;f.dispatch();assert.ok(f.rechecks.length>checks);
  assert.equal(f.transports.length,1);assert.equal(f.rows.at(-1).status,'gateway-accepted');
  assert.equal(f.rows.at(-1).receiverConfirmed,false);assert.equal(fs.readFileSync(f.file,'utf8'),before);
});

test('an archive edit after enqueue revokes the original queue without a transport or recipient confirmation',async t=>{
  const f=fixture(t);await f.runtime.tick();assert.equal(f.pushes.length,1);
  const event=f.pushes[0].options.assistantEvent,originalId=event.weeklyEvidenceId;
  f.archive.revision++;f.archive.notes[0].text+='\n- 后续更正。';f.write();
  const result=f.review(event,f.context(event));assert.equal(result.decision,'deny');
  assert.deepEqual(result.reasonCodes,['WEEKLY_EVIDENCE_CHANGED_OR_UNAVAILABLE']);
  assert.equal(event.weeklyEvidenceId,originalId);f.dispatch();
  assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');assert.equal(f.rows.at(-1).receiverConfirmed,false);
});

test('saved preferences changing during asynchronous archive capture cancel that original report build',async t=>{
  const f=fixture(t);f.afterCapture=()=>{f.preferences.categories.market=false;};
  const result=await f.dependencies.buildReport(f.report(),f.time);
  assert.equal(f.captureCalls,1);assert.equal(result.ready,false);assert.equal(result.reason,'ASSISTANT_SETTINGS_CHANGED_DURING_REPORT');
  assert.equal(f.rows.length,0);assert.equal(f.pushes.length,0);assert.equal(f.transports.length,0);
});

test('the normal daily path remains synchronous and never opens the weekly archive source',t=>{
  const f=fixture(t);f.time=Date.parse('2026-11-30T08:50:00+08:00');f.addNews();fs.unlinkSync(f.file);
  const report=f.report();assert.equal(report.key,'premarket');assert.notEqual(report.mode,'weekly-research');
  const result=f.dependencies.buildReport(report,f.time);
  assert.equal(typeof result?.then,'undefined');assert.equal(result.ready,true);
  assert.equal(result.event.weeklyEvidenceUsed,false);assert.equal(Object.hasOwn(result.event,'weeklyEvidenceId'),false);
  assert.equal(f.sourceInstances,0);assert.equal(f.captureCalls,0);
});

test('a saved personal-only scope cannot relabel unscoped original review prose or future plans',async t=>{
  for(const mode of ['holdings-only','watchlist-only']){
    const f=fixture(t,{mode});f.HD.raw.items=[{code:'000001'}];f.watchlist=[{code:'000001'}];
    const result=await f.dependencies.buildReport(f.report(),f.time);
    assert.equal(result.ready,false,mode);assert.equal(result.reason,'NO_VERIFIABLE_SOURCE_SNAPSHOT');
    await f.runtime.tick();assert.equal(f.pushes.length,0);assert.equal(f.transports.length,0);
  }
});

test('a fully filtered archive creates a news-only fallback with no residual private-archive receipt or conditions',async t=>{
  const f=fixture(t,{categories:{market:false,sector:false,stock:false,research:false}});f.addNews();
  await f.runtime.tick();assert.equal(f.captureCalls,1);assert.equal(f.pushes.length,1);
  const {text,options}=f.pushes[0],event=options.assistantEvent;
  assert.equal(event.weeklyEvidenceUsed,false);assert.equal(Object.hasOwn(event,'weeklyEvidenceId'),false);
  assert.deepEqual(event.contentCategories,['news']);assert.match(text,/下周交易日历待核实/);
  assert.doesNotMatch(text,/原市场复盘|原冻结计划|首个已知交易日/);
  fs.writeFileSync(f.file,'isolated corrupt archive');f.dispatch();
  assert.equal(f.rechecks.length,0);assert.equal(f.transports.length,1);assert.equal(f.rows.at(-1).receiverConfirmed,false);
});

test('turning off the saved weekly switch after enqueue revokes the old weekly body even when the daily slot remains',async t=>{
  const f=fixture(t);await f.runtime.tick();assert.equal(f.pushes.length,1);
  const original=f.pushes[0].options.assistantReport;assert.equal(original.mode,'weekly-research');
  f.preferences.schedule.weekendSummary=false;
  const current=f.report();assert.equal(current.mode,'non-trading-research');
  for(const key of ['key','day','dueAt','expiresAt'])assert.equal(current[key],original[key]);
  f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
  assert.equal(f.rows.at(-1).receiverConfirmed,false);
});
