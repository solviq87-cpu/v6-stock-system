'use strict';

// Synthetic archive in the isolated test process; no production approval.
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareScheduledCloseFacts:prepare}=require('../src/server/assistant-scheduled-close-facts');
const {projectAssistantMarket}=require('../src/server/assistant-snapshot-sources');
const {buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const {readAssistantPreferences,assistantSchedule}=require('../src/core/investment-assistant-preferences');
const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
const catalog=require('../src/core/push-rules');
const AT=Date.parse('2026-11-30T15:15:00+08:00'),DAY='2026-11-30';
function fixture(){
  const quoteAt=Date.parse(DAY+'T15:00:00+08:00'),knownAt=quoteAt+60000;
  const distribution={kind:'market-distribution',scope:'沪深京 A 股（含 ST）',source:'打板客收盘涨跌分布',
    day:DAY,quoteAt,knownAt,total:4500,observed:4500,adv:2500,dec:1500,flat:500,
    upLimit:100,downLimit:50,buckets:{limit_up:100,over_7:200,up_5_7:300,up_3_5:400,up_0_3:1500,
      flat:500,limit_down:50,below_7:100,down_5_7:200,down_3_5:300,down_0_3:850}};
  const f={raw:{version:1,day:DAY,mode:'收盘',knownAt,revision:'a'.repeat(16),
    index:{day:DAY,knownAt,distribution}},prefs:readAssistantPreferences({enabled:true,mode:'market-summary'})};
  const session=now=>({day:DAY,minute:Math.floor((now-AT)/60000)+915,openDay:true,calendarKnown:true});
  const report=assistantSchedule(f.prefs,{now:AT,session:session(AT)}).reports.find(row=>row.key==='close');
  assert.ok(report);
  const built=buildAssistantScheduledReport(report,{now:AT,session:session(AT),preferences:f.prefs,
    market:projectAssistantMarket([f.raw],{now:AT})});
  assert.equal(built.ready,true);assert.deepEqual(built.event.contentCategories,['market']);
  f.event={...built.event,subscriptionMode:f.prefs.mode,authorization:{authorized:true}};
  f.context={now:AT,eventId:f.event.eventId,text:built.text,report};
  f.deps={readIdentity:()=>({schemaVersion:1,principalId:'principal-isolated',systemId:'system-isolated',
    configRevision:1,validFrom:AT-1000000}),readPreferences:()=>f.prefs,readSession:session,
    readMarketRecord:(day,mode)=>day===DAY&&mode==='收盘'?f.raw:null};
  f.prepare=()=>prepare(f.event,f.context,f.deps);
  return f;
}
test('original close record, body, clock and identity form a stable factual rule input only',()=>{
  const f=fixture(),first=f.prepare();assert.ok(first);
  assert.deepEqual(first.input.message.ruleIds,['B01.04']);assert.deepEqual(first.input.reviews,{});
  assert.equal(first.records.length,1);assert.equal(first.records[0].kind,'fact');
  assert.equal(first.records[0].observedAt,f.raw.index.distribution.quoteAt);
  assert.equal(first.input.message.generatedAt,AT);assert.equal(first.input.context.accountId,null);
  f.context.now=AT+1000;assert.deepEqual(f.prepare(),first);
  assert.ok(Object.isFrozen(first.input)&&Object.isFrozen(first.records[0]));
});
test('changed, partial, marked, future, or missing archive evidence cannot manufacture a trigger',()=>{
  for(const change of [
    f=>{f.raw.revision='b'.repeat(16);},
    f=>{f.raw.index.distribution.total++;},
    f=>{f.raw.fixtureOnly=true;},
    f=>{f.raw.index.distribution.fixtureOnly=true;},
    f=>{f.raw.index.distribution.knownAt=AT+1;},
    f=>{f.raw=null;},
    f=>{f.context.text+=' changed';},
    f=>{f.event.contentCategories.push('news');},
    f=>{f.event.accountId='unverified-account';},
    f=>{f.context.now=f.context.report.expiresAt;},
    f=>{f.prefs=readAssistantPreferences({enabled:false});},
    f=>{f.deps.readIdentity=()=>null;}
  ]){
    const f=fixture();change(f);assert.equal(f.prepare(),null,String(change));
  }
});
test('the actual catalog does not turn these facts into final source or strategy review',()=>{
  const f=fixture(),bundle=f.prepare();assert.ok(bundle);
  const result=catalog.evaluatePushRules({...bundle.input,context:{...bundle.input.context,previousDeliveries:[]}},
    {now:AT,timingPolicies:{report:{maxAgeMs:3600000}},resolveEvidence:id=>bundle.records.find(row=>row.id===id)});
  assert.notEqual(result.decision,'allow');
  assert.ok(result.reasons.some(row=>row.code==='SOURCE_REVIEW_REQUIRED'));
  const bridge=createAssistantPolicyBridge({deliveryReview:text=>({ok:true,text}),
    prepareOriginalFacts:f.prepare,timingPolicies:()=>({report:{maxAgeMs:3600000}})});
  const status=bridge.status();assert.equal(status.originalFactAdapterConnected,true);
  assert.equal(status.evidenceAdapterReady,false);
  const reviewed=bridge.review(f.event,f.context);
  assert.notEqual(reviewed.decision,'allow');
  assert.ok(reviewed.reasonCodes.includes('SOURCE_REVIEW_REQUIRED'));
});
test('production uses the original market archive callback and not a substitute generator',()=>{
  const source=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
  const start=source.indexOf('function readInvestmentAssistantOriginalRuleFacts('),end=source.indexOf('\n}',start);
  assert.ok(start>=0&&end>start);assert.match(source,/prepareOriginalFacts:readInvestmentAssistantOriginalRuleFacts/);
  const f=fixture(),req=require('node:module').createRequire(require.resolve('../server.js'));
  const read=new Function('require','readInvestmentAssistantDeliveryIdentity','investmentAssistantPreferences',
    'investmentAssistantSession','dabankeReview',source.slice(start,end+2)+'\nreturn readInvestmentAssistantOriginalRuleFacts;')(
      req,f.deps.readIdentity,f.deps.readPreferences,f.deps.readSession,{originalRecord:f.deps.readMarketRecord});
  assert.deepEqual(read(f.event,f.context),f.prepare());
});


function pendingDraftFixture(){
  const f=fixture(),{createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
  f.time=AT;f.revision=1;f.builds=0;f.rows=[];f.sends=0;
  f.deps.readIdentity=()=>({schemaVersion:1,principalId:'principal-isolated',systemId:'system-isolated',
    identityRevision:1,configRevision:f.revision,channelRevision:1,channelDigest:'c'.repeat(64),validFrom:AT-1000000});
  const start=Date.parse(DAY+'T00:00:00+08:00');
  f.bridge=createAssistantPolicyBridge({deliveryReview:text=>({ok:true,text}),
    prepareOriginalFacts:(event,context)=>prepare(event,context,f.deps),
    timingPolicies:()=>({report:{maxAgeMs:3600000}}),
    readDeliveryIdentity:f.deps.readIdentity,
    readDeliveryHistory:(event,context)=>({ok:true,scope:'assistant-scheduled-reports-v1',
      eventId:event.eventId,reportDay:DAY,readAt:context.now,wholeHistoryComplete:false,completeForRequestedRange:true,
      coverage:{fromAt:start-1,throughAt:context.now,priorHistory:'unknown'},
      requestedRange:{fromAt:start,throughAt:context.now},rows:[]})});
  f.runtime=createInvestmentAssistantRuntime({now:()=>f.time,preferences:()=>f.prefs,session:f.deps.readSession,
    authority:()=>({primary:true,privateReady:true,revision:f.revision,epoch:1}),
    buildReport:(report,at)=>{
      f.builds++;
      const built=buildAssistantScheduledReport(report,{now:at,session:f.deps.readSession(at),preferences:f.prefs,
        market:projectAssistantMarket([f.raw],{now:at})});
      f.built={...built,event:{...built.event,subscriptionMode:f.prefs.mode,authorization:{authorized:true}}};
      return f.built;
    },review:f.bridge.review,readLog:()=>f.rows,appendLog:row=>{f.rows.push(row);return true;},
    send:()=>{f.sends++;return true;}});
  return f;
}
test('a scheduler captures the exact close review draft; repeated previews and ticks retain its original body and digest',async()=>{
  const f=pendingDraftFixture();
  const before=await f.runtime.preview();
  assert.equal(before.reports[0].reviewDraft,undefined);
  assert.equal(f.builds,1);assert.equal(f.rows.length,0);
  await f.runtime.tick();assert.equal(f.builds,2);
  const original=f.built,first=(await f.runtime.preview()).reports[0];
  assert.equal(first.status,'blocked');assert.equal(first.policyApproved,false);assert.equal(first.dispatchEligible,false);
  assert.ok(first.reviewDraft);assert.equal(first.reviewDraft.text,original.text);
  const facts=prepare(original.event,{...f.context,text:original.text},f.deps);
  assert.ok(facts);assert.equal(first.reviewDraft.payloadDigest,catalog.payloadDigest(facts.input));
  assert.equal(first.reviewDraft.messageId,facts.input.message.id);
  assert.equal(first.reviewDraft.authorizesDelivery,false);
  assert.equal(first.reviewDraft.bindingDigest,undefined);
  assert.equal(first.policy.reviewDraft,undefined);
  f.time+=1000;await f.runtime.tick();
  const next=(await f.runtime.preview()).reports[0];
  assert.deepEqual(next.reviewDraft,first.reviewDraft);assert.equal(f.builds,2);
  assert.equal(f.rows.length,0);assert.equal(f.sends,0);
});
test('the pending draft is not shown or sent after archive revision or recipient configuration changes',async()=>{
  const f=pendingDraftFixture();await f.runtime.tick();
  const first=(await f.runtime.preview()).reports[0].reviewDraft;assert.ok(first);
  f.raw.revision='b'.repeat(16);f.time+=1000;
  assert.equal((await f.runtime.preview()).reports[0].reviewDraft,undefined);
  await f.runtime.tick();await f.runtime.tick();
  const changed=(await f.runtime.preview()).reports[0].reviewDraft;
  assert.ok(changed);assert.notEqual(changed.messageId,first.messageId);
  f.revision++;f.time+=1000;
  assert.equal((await f.runtime.preview()).reports[0].reviewDraft,undefined);
  await f.runtime.tick();
  const owned=(await f.runtime.preview()).reports[0].reviewDraft;
  assert.ok(owned);assert.notEqual(owned.messageId,changed.messageId);
  f.time=f.context.report.expiresAt;
  assert.equal((await f.runtime.preview()).reports.length,0);
  assert.equal(f.rows.length,0);assert.equal(f.sends,0);
});
test('unverified history or private identity cannot produce a pending review draft',()=>{
  const f=fixture();
  for(const deps of [{},{readDeliveryIdentity:()=>null},{readDeliveryHistory:()=>null}]){
    const bridge=createAssistantPolicyBridge({deliveryReview:text=>({ok:true,text}),
      prepareOriginalFacts:f.prepare,timingPolicies:()=>({report:{maxAgeMs:3600000}}),...deps});
    const result=bridge.review(f.event,f.context);
    assert.notEqual(result.decision,'allow');assert.equal(result.reviewDraft,undefined);
  }
});
