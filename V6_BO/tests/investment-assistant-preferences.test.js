'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {openUserConfigStore}=require('../src/server/user-config-store');
const {DEFAULT_INVESTMENT_ASSISTANT,ASSISTANT_MODES,ASSISTANT_REPORTS,readAssistantPreferences,
  validateAssistantPreferences,assistantSchedule,assistantSubscription}=require('../src/core/investment-assistant-preferences');
const at=s=>Date.parse(s+'+08:00');
const prefs=patch=>validateAssistantPreferences({enabled:true,...patch});
function session(now,openDay=true,extra={}){
  const d=new Date(now+8*3600000);
  return {day:d.toISOString().slice(0,10),minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay,calendarKnown:true,...extra};
}
function plan(local,config=prefs(),openDay=true,extra={}){
  const now=at(local);return assistantSchedule(config,{now,session:session(now,openDay,extra)});
}
const authorized={authorized:true,allowHoldings:true,allowWatchlist:true};
const stock={center:'stock',kind:'opportunity',codes:['600519'],sectors:['白酒'],opportunityLevel:1,authorization:authorized};

test('an unconfigured assistant is opt-in and defaults cannot be mutated across reads',()=>{
  const raw=readAssistantPreferences();
  assert.equal(raw.enabled,false);
  assert.equal(raw.maxOrdinaryPerDay,15);assert.equal(raw.cooldownMinutes,30);
  assert.equal(plan('2026-11-30T08:50:00',undefined).reports[0].key,'premarket');
  assert.equal(assistantSchedule(undefined,{now:at('2026-11-30T08:50:00')}).enabled,false);
  raw.categories.market=false;raw.schedule.premarket.time='08:00';
  assert.equal(readAssistantPreferences().categories.market,true);
  assert.equal(DEFAULT_INVESTMENT_ASSISTANT.schedule.premarket.time,'08:50');
  assert.deepEqual(assistantSubscription(undefined,stock),{applies:false,matches:false,reason:'assistant-disabled',canTrade:false});
});

test('partial edits preserve unrelated categories, schedule and user preferences',()=>{
  const current=prefs({mode:'industries-only',industries:['白酒'],schedule:{close:{time:'15:20'}}});
  const next=validateAssistantPreferences({categories:{stock:false},schedule:{noon:{enabled:false}}},{current});
  assert.equal(next.mode,'industries-only');assert.deepEqual(next.industries,['白酒']);
  assert.equal(next.categories.stock,false);assert.equal(next.categories.research,true);
  assert.equal(next.schedule.close.time,'15:20');assert.equal(next.schedule.noon.enabled,false);
  assert.equal(current.categories.stock,true);assert.equal(current.schedule.noon.enabled,true);
});

test('unknown keys, coercions, unsafe structures, dates and versions fail before persistence',()=>{
  const bad=[null,[],true,'enabled',{schemaVersion:2},{enabled:'true'},{enabled:1},
    {categories:{stock:'false'}},{categories:{unknown:true}},{schedule:{day:'2026-11-30'}},
    {schedule:{evening:{time:'24:00'}}},{schedule:{evening:{time:'21:99'}}},
    {schedule:{premarket:{time:'8:50'}}},{schedule:{auction:{time:'09:30'}}},
    {schedule:{auction:{time:'09:20'}}},{schedule:{premarket:{time:'09:25'}}},
    {schedule:{close:{time:'14:59'}}},{quietHours:{start:'-1:00'}},{quietHours:{enabled:'false'}},
    {maxOrdinaryPerDay:201},{maxOrdinaryPerDay:-1},{maxOrdinaryPerDay:1.5},{cooldownMinutes:NaN},{cooldownMinutes:10081},
    {includeLowConfidence:'yes'},{investmentHorizon:'guaranteed'},{mode:'aggressive'},
    {industries:['银行',' 银行 ']},{industries:['\n']},{industries:new Array(101).fill('银行')},
    {riskOverride:true},JSON.parse('{"__proto__":{"enabled":true}}'),{schedule:{noon:JSON.parse('{"constructor":{}}')}},
    Object.create({enabled:true})];
  for(const item of bad)assert.throws(()=>validateAssistantPreferences(item),{code:'CONFIG_INVALID'});
  assert.throws(()=>readAssistantPreferences({enabled:true,mode:'bad'}),{code:'CONFIG_INVALID'});
  assert.throws(()=>validateAssistantPreferences({enabled:true},{current:{schemaVersion:999}}),{code:'CONFIG_INVALID'});
  assert.equal(validateAssistantPreferences({maxOrdinaryPerDay:0,cooldownMinutes:0}).maxOrdinaryPerDay,0);
});

test('the five configured default times select only their own existing report type',()=>{
  const points=['08:50','09:25','11:35','15:15','21:00'];
  for(let i=0;i<points.length;i++){
    const result=plan('2026-11-30T'+points[i]+':00');
    assert.equal(result.reports.length,1,points[i]);
    assert.equal(result.reports[0].key,ASSISTANT_REPORTS[i]);
    assert.equal(result.reports[0].canTrade,false);
    assert.equal(result.calendarStatus,'open');
  }
});

test('catchup expires at five minutes and auction never crosses continuous-session opening',()=>{
  assert.equal(plan('2026-11-30T08:49:59').reports.length,0);
  assert.equal(plan('2026-11-30T08:54:59').reports[0].key,'premarket');
  assert.equal(plan('2026-11-30T08:55:00').reports.length,0);
  const changed=prefs({schedule:{auction:{time:'09:29'},premarket:{time:'09:24'}}});
  assert.equal(plan('2026-11-30T09:24:59',changed).reports[0].key,'premarket');
  assert.equal(plan('2026-11-30T09:25:00',changed).reports.length,0);
  assert.equal(plan('2026-11-30T09:29:59',changed).reports[0].key,'auction');
  assert.equal(plan('2026-11-30T09:30:00',changed).reports.length,0);
});

test('schedule changes do not invent a second per-day report identity',()=>{
  const first=plan('2026-11-30T15:15:00').reports[0];
  const changed=prefs({schedule:{close:{time:'15:20'}}});
  const second=plan('2026-11-30T15:20:00',changed).reports[0];
  assert.equal(first.dedupeKey,second.dedupeKey);
  assert.notEqual(first.dueAt,second.dueAt);
  assert.notEqual(first.dedupeKey,plan('2026-12-01T15:20:00',changed).reports[0].dedupeKey);
});

test('custom report time and disable state are the effective values',()=>{
  const configured=prefs({schedule:{noon:{time:'12:10'},close:{enabled:false}}});
  assert.equal(plan('2026-11-30T11:35:00',configured).reports.length,0);
  assert.equal(plan('2026-11-30T12:10:00',configured).reports[0].key,'noon');
  assert.equal(plan('2026-11-30T15:15:00',configured).reports.length,0);
});

test('intraday monitoring is bounded by the two original windows and grants no trading permission',()=>{
  for(const [time,expected] of [['09:29:59',null],['09:30:00','morning'],['11:29:59','morning'],
    ['11:30:00',null],['12:59:59',null],['13:00:00','afternoon'],['14:59:59','afternoon'],['15:00:00',null]]){
    const state=plan('2026-11-30T'+time);assert.equal(state.intradayWindow,expected,time);assert.equal(state.canTrade,false);
  }
  assert.equal(plan('2026-11-30T10:00:00',prefs({schedule:{monitor:false}})).intradayWindow,null);
  assert.equal(plan('2026-11-29T10:00:00',prefs(),false).intradayWindow,null);
});

test('a real closed holiday permits research evening only, with optional Sunday summary',()=>{
  for(const date of ['2026-10-01','2026-11-29']){
    assert.equal(plan(date+'T08:50:00',prefs(),false).reports.length,0);
    const state=plan(date+'T21:00:00',prefs(),false);
    assert.equal(state.calendarStatus,'closed');assert.equal(state.reports.length,1);
    assert.equal(state.reports[0].researchOnly,true);assert.equal(state.reports[0].mode,'non-trading-research');
  }
  assert.equal(plan('2026-11-29T21:00:00',prefs({schedule:{weekendSummary:true}}),false).reports[0].mode,'weekly-research');
  assert.equal(plan('2026-11-29T21:00:00',prefs({schedule:{nonTradingResearch:false}}),false).reports.length,0);
});

test('unknown calendars, stale session days, wrong minutes and invalid clocks fail closed',()=>{
  const now=at('2030-01-02T21:00:00');
  for(const value of [undefined,null,{openDay:true},session(now,false,{calendarKnown:false}),
    session(now,true,{day:'2029-12-31'}),session(now,true,{minute:1261}),session(now,true,{openDay:1}),
    session(now,true,{calendarKnown:'true'})]){
    const state=assistantSchedule(prefs(),{now,session:value});
    assert.equal(state.calendarStatus,'unknown');assert.equal(state.mode,'unknown');
    assert.equal(state.reports.length,0);assert.equal(state.intradayWindow,null);
  }
  for(const clock of [null,0,-1,Infinity,NaN,'2026-11-30',Date.parse('9999-12-31T16:00:00Z')]){
    const state=assistantSchedule(prefs(),{now:clock,session:session(now)});
    assert.equal(state.calendarStatus,'unknown');assert.deepEqual(state.reports,[]);
  }
});

test('Shanghai midnight cannot replay yesterday and output is independent of host timezone',()=>{
  const cfg=prefs({schedule:{evening:{time:'23:59'}}});
  assert.equal(plan('2026-11-30T23:59:59',cfg).reports[0].day,'2026-11-30');
  assert.equal(plan('2026-12-01T00:00:00',cfg).reports.length,0);
  const modulePath=require.resolve('../src/core/investment-assistant-preferences');
  const input={now:at('2026-11-30T08:50:00'),session:session(at('2026-11-30T08:50:00'),true,{day:'20261130'})};
  const script='const m=require('+JSON.stringify(modulePath)+');process.stdout.write(JSON.stringify(m.assistantSchedule(m.validateAssistantPreferences({enabled:true}),'+JSON.stringify(input)+')))';
  const outputs=['UTC','America/New_York','Asia/Tokyo'].map(TZ=>execFileSync(process.execPath,['-e',script],{env:{...process.env,TZ},encoding:'utf8'}));
  assert.equal(outputs[0],outputs[1]);assert.equal(outputs[1],outputs[2]);
  assert.equal(JSON.parse(outputs[0]).reports[0].key,'premarket');
});

test('explicit category and sender authorization are required even for high-priority or force-like input',()=>{
  assert.equal(assistantSubscription(prefs(),stock).matches,true);
  for(const authorization of [undefined,{},true,{authorized:'true'},{authorized:false}])
    assert.equal(assistantSubscription(prefs(),{...stock,authorization,priority:'P0',force:true}).matches,false);
  assert.equal(assistantSubscription(prefs({categories:{stock:false}}),stock).matches,false);
  assert.equal(assistantSubscription(prefs(),{...stock,center:'unknown'}).matches,false);
  assert.equal(assistantSubscription(prefs(),{...stock,kind:'trade-now'}).matches,false);
});

test('the eight modes only narrow categories and never create risk or trading authority',()=>{
  assert.equal(ASSISTANT_MODES.length,8);
  const samples={
    'holdings-only':{...stock,holdings:[{code:'600519'}]},
    'watchlist-only':{...stock,watchlist:['600519']},
    'industries-only':stock,
    'important-opportunities':stock,
    'risk-only':{...stock,kind:'risk'},
    'market-summary':{center:'market',kind:'summary',authorization:authorized},
    'ai-research':{center:'research',kind:'research',authorization:authorized},
    custom:stock
  };
  for(const mode of ASSISTANT_MODES){
    const result=assistantSubscription(prefs({mode,industries:['白酒']}),samples[mode]);
    assert.equal(result.matches,true,mode);assert.equal(result.canTrade,false);
    assert.equal(assistantSubscription(prefs({mode,industries:['白酒'],categories:{[samples[mode].center]:false}}),samples[mode]).matches,false,mode);
  }
  assert.equal(assistantSubscription(prefs({mode:'risk-only'}),stock).matches,false);
  assert.equal(assistantSubscription(prefs({mode:'important-opportunities'}),{...stock,opportunityLevel:2}).matches,false);
  assert.equal(assistantSubscription(prefs({mode:'market-summary'}),stock).matches,false);
});

test('personal modes require their own authorized source and cannot leak unrelated symbols in a mixed message',()=>{
  for(const [mode,key,permission] of [['holdings-only','holdings','allowHoldings'],['watchlist-only','watchlist','allowWatchlist']]){
    const cfg=prefs({mode});
    const selected={...stock,[key]:['600519']};
    assert.equal(assistantSubscription(cfg,selected).matches,true);
    assert.equal(assistantSubscription(cfg,{...selected,authorization:{authorized:true,[permission]:false}}).matches,false);
    assert.equal(assistantSubscription(cfg,{...selected,[key]:undefined}).matches,false);
    assert.equal(assistantSubscription(cfg,{...selected,[key]:[]}).matches,false);
    assert.equal(assistantSubscription(cfg,{...selected,codes:['600519','000001']}).matches,false);
    assert.equal(assistantSubscription(cfg,{...selected,codes:['600519','invalid']}).matches,false);
  }
  assert.equal(assistantSubscription(prefs({mode:'holdings-only'}),{center:'portfolio',kind:'risk',holdings:[],authorization:authorized}).matches,true);
  assert.equal(assistantSubscription(prefs(),{center:'portfolio',kind:'risk',authorization:{authorized:true}}).matches,false);
});

test('low-confidence opt-in cannot turn level four, absent grade or a score into a usable opportunity',()=>{
  const enabled=prefs({includeLowConfidence:true});
  assert.equal(assistantSubscription(prefs(),{...stock,opportunityLevel:3}).matches,false);
  assert.equal(assistantSubscription(enabled,{...stock,opportunityLevel:3}).matches,true);
  for(const opportunityLevel of [4,0,null,undefined,'1',99])
    assert.equal(assistantSubscription(enabled,{...stock,opportunityLevel,score:99,riskApproved:true}).matches,false);
  assert.equal(assistantSubscription(enabled,{...stock,kind:'risk',opportunityLevel:4}).matches,true);
});

test('security subscriptions remain independent but cannot bypass their own switch or authorization',()=>{
  const event={center:'operations',kind:'security',authorization:{authorized:true}};
  assert.equal(assistantSubscription(prefs({mode:'holdings-only'}),event).matches,true);
  assert.equal(assistantSubscription(prefs({categories:{security:false}}),event).matches,false);
  assert.equal(assistantSubscription(prefs(),{...event,authorization:{}}).matches,false);
});

test('mixed reports must satisfy every actual category, personal authorization and selected subscription scope',()=>{
  const market={center:'market',kind:'summary',authorization:authorized,contentCategories:['market','portfolio','research']};
  assert.equal(assistantSubscription(prefs(),market).matches,true);
  assert.equal(assistantSubscription(prefs({categories:{portfolio:false}}),market).matches,false);
  assert.equal(assistantSubscription(prefs(),{...market,authorization:{authorized:true}}).matches,false);
  assert.equal(assistantSubscription(prefs({mode:'market-summary'}),market).matches,false);
  const research={center:'research',kind:'research',authorization:authorized,contentCategories:['research','portfolio']};
  assert.equal(assistantSubscription(prefs({mode:'ai-research'}),research).matches,false);
  assert.equal(assistantSubscription(prefs({mode:'ai-research'}),{...research,contentCategories:['research','news']}).matches,true);
  for(const contentCategories of [null,[],['unknown'],['market','market'],'market'])
    assert.equal(assistantSubscription(prefs(),{...market,contentCategories}).matches,false);
  assert.equal(assistantSubscription(prefs({mode:'holdings-only'}),{...stock,holdings:['600519'],contentCategories:['stock','market']}).matches,false);
  assert.equal(assistantSubscription(prefs({mode:'industries-only',industries:['白酒']}),{...stock,sectors:['白酒','银行']}).matches,false);
});

test('validated preferences survive the existing private config store and preserve revision conflict protection',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-assistant-preferences-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'config.json'),store=openUserConfigStore(file,file);
  const original=prefs({mode:'watchlist-only',schedule:{noon:{time:'12:10'}}});
  const revision=store.persist({investmentAssistant:original,unrelated:'preserved'},0);
  assert.equal(revision,1);
  const restarted=openUserConfigStore(file,file);
  assert.deepEqual(readAssistantPreferences(restarted.initial.investmentAssistant),original);
  const edited=validateAssistantPreferences({categories:{research:false}},{current:restarted.initial.investmentAssistant});
  assert.throws(()=>restarted.persist({...restarted.initial,investmentAssistant:edited},0),{code:'CONFIG_CONFLICT'});
  restarted.persist({...restarted.initial,investmentAssistant:edited},1);
  const next=openUserConfigStore(file,file).initial;
  assert.equal(next.investmentAssistant.categories.research,false);
  assert.equal(next.investmentAssistant.schedule.noon.time,'12:10');
  assert.equal(next.unrelated,'preserved');assert.equal(next.userSettingsRevision,2);
  assert.equal(fs.statSync(file).mode&0o777,0o600);
});
