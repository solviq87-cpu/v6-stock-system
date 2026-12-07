'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {readAssistantPreferences,validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const view=import(pathToFileURL(require.resolve('../public/nova/investment-assistant-view.mjs')).href);
const clone=value=>JSON.parse(JSON.stringify(value));
test('empty assistant preview distinguishes unknown calendar, unavailable data, disabled reports and verified absence',async()=>{
  const {assistantEmptyPreview}=await view;
  const known={session:{calendarKnown:true,openDay:true},preview:{status:'ready',reports:[],schedule:{enabled:true,mode:'trading-day',calendarStatus:'open'}}};
  const original=clone(known);
  assert.equal(assistantEmptyPreview(known),'当前没有到时报告');
  assert.equal(assistantEmptyPreview({...known,session:{calendarKnown:true,openDay:false},preview:{...known.preview,schedule:{enabled:true,mode:'non-trading-research',calendarStatus:'closed'}}}),'当前没有到时报告');
  assert.equal(assistantEmptyPreview({...known,session:{calendarKnown:false,openDay:null},preview:{...known.preview,schedule:{enabled:true,mode:'unknown',calendarStatus:'unknown'}}}),'交易日历待核验');
  for(const session of [undefined,{}, {calendarKnown:false,openDay:null},{calendarKnown:true,openDay:false}])
    assert.equal(assistantEmptyPreview({...known,session}),'交易日历待核验');
  assert.equal(assistantEmptyPreview({...known,preview:{...known.preview,schedule:{enabled:true,mode:'trading-day',calendarStatus:'closed'}}}),'交易日历待核验');
  assert.equal(assistantEmptyPreview({...known,preview:{...known.preview,schedule:{enabled:false,mode:'disabled',calendarStatus:'open'}}}),'投资助理报告已关闭');
  for(const preview of [undefined,{}, {...known.preview,status:'unavailable',reason:'settings-or-calendar-unavailable'},
    {...known.preview,reports:null},{...known.preview,reports:[null]}, {...known.preview,schedule:{}},
    {...known.preview,schedule:{...known.preview.schedule,enabled:'true'}}])
    assert.equal(assistantEmptyPreview({...known,preview}),'消息预览暂不可用');
  assert.deepEqual(known,original,'the empty-state projection never changes the original report or schedule');
});
function configuration(preferences={},revision=4,writable=true){
  return {ok:true,revision,writable,investmentAssistant:readAssistantPreferences(preferences)};
}

test('assistant UI reads canonical booleans and zero limits without inventing an incomplete default',async()=>{
  const {assistantPreferencesForUI}=await view;
  const source=readAssistantPreferences({maxOrdinaryPerDay:0,cooldownMinutes:0,enabled:false,
    categories:{news:false},schedule:{monitor:false},quietHours:{enabled:false}});
  const result=assistantPreferencesForUI({...source,unrelatedPrivateValue:'do-not-copy'});
  assert.equal(result.maxOrdinaryPerDay,0);assert.equal(result.cooldownMinutes,0);
  assert.equal(result.enabled,false);assert.equal(result.categories.news,false);
  assert.equal(result.schedule.monitor,false);assert.equal(result.quietHours.enabled,false);
  assert.doesNotMatch(JSON.stringify(result),/do-not-copy/);
  result.categories.market=false;assert.equal(source.categories.market,true);
  for(const value of [undefined,{}, {...source,categories:{}},{...source,schemaVersion:2},
    {...source,enabled:'true'},{...source,maxOrdinaryPerDay:null},
    {...source,schedule:{...source.schedule,auction:{enabled:true,time:'25:00'}}}])
    assert.throws(()=>assistantPreferencesForUI(value),/设置/);
});

test('assistant settings use the original revision CAS and verify the persisted readback',async()=>{
  const {createAssistantSettingsSession}=await view;
  let stored=configuration(),writes=0,reads=0,body;
  const session=createAssistantSettingsSession(stored,{
    write:async patch=>{
      writes++;body=clone(patch);assert.equal(patch.expectedRevision,stored.revision);
      stored={...stored,revision:stored.revision+1,
        investmentAssistant:validateAssistantPreferences(patch.investmentAssistant,{current:stored.investmentAssistant})};
      return clone(stored);
    },read:async()=>{reads++;return clone(stored);}
  });
  const draft=readAssistantPreferences({maxOrdinaryPerDay:0,cooldownMinutes:17,categories:{news:false},
    mode:'industries-only',industries:['银行'],schedule:{evening:{time:'20:59'}}}),original=clone(draft);
  assert.equal(writes,0);assert.equal(reads,0);
  const saved=await session.save(draft);
  assert.equal(writes,1);assert.equal(reads,1);
  assert.deepEqual(Object.keys(body).sort(),['expectedRevision','investmentAssistant']);
  assert.deepEqual(saved.preferences,draft);assert.deepEqual(draft,original);
  assert.equal(session.current().revision,5);assert.deepEqual(stored.investmentAssistant,draft);
});

test('empty numeric drafts never silently become zero or an unlimited message budget during sync',async()=>{
  const {assistantIntegerDraft}=await view;
  assert.equal(assistantIntegerDraft('0','每日上限'),0);
  assert.equal(assistantIntegerDraft('17','冷却时间'),17);
  for(const value of ['', ' ', '1.5', 'Infinity',undefined,null,0])
    assert.throws(()=>assistantIntegerDraft(value,'每日上限'),/须填写整数/);
});

test('a concurrent 409 leaves the draft and baseline intact and does not retry the write',async()=>{
  const {createAssistantSettingsSession,assistantSaveError}=await view;
  const baseline=configuration(),draft=readAssistantPreferences({maxOrdinaryPerDay:9}),original=clone(draft);
  let writes=0,reads=0;
  const conflict=Object.assign(Error('revision-conflict'),{status:409});
  const session=createAssistantSettingsSession(baseline,{
    write:async()=>{writes++;throw conflict;},read:async()=>{reads++;return configuration({},5);}
  });
  await assert.rejects(session.save(draft),error=>error===conflict);
  assert.equal(writes,1);assert.equal(reads,0);assert.deepEqual(draft,original);
  assert.equal(session.current().revision,baseline.revision);
  assert.match(assistantSaveError(conflict),/409.*草稿保留/);
});

test('an accepted setting write with failed readback is only reread on an explicit retry',async()=>{
  const {createAssistantSettingsSession}=await view;
  let stored=configuration(),failRead=true,writes=0,reads=0;
  const draft=readAssistantPreferences({cooldownMinutes:21});
  const session=createAssistantSettingsSession(stored,{
    write:async patch=>{writes++;stored={...stored,revision:5,investmentAssistant:clone(patch.investmentAssistant)};return clone(stored);},
    read:async()=>{reads++;if(failRead)throw Error('readback-network-failed');return clone(stored);}
  });
  await assert.rejects(session.save(draft),/readback-network-failed/);
  assert.equal(session.current().revision,4);assert.equal(writes,1);
  await assert.rejects(session.save({...draft,cooldownMinutes:22}),/已有写入回执/);
  assert.equal(writes,1);assert.equal(reads,1);
  failRead=false;
  assert.equal((await session.save(draft)).revision,5);
  assert.equal(writes,1,'never POSTs again after the confirmed write');assert.equal(reads,2);
});

test('a later concurrent update cannot be mistaken for the saved draft',async()=>{
  const {createAssistantSettingsSession}=await view;
  const draft=readAssistantPreferences({cooldownMinutes:17});
  let writes=0;
  const session=createAssistantSettingsSession(configuration(),{
    write:async()=>{writes++;return configuration(draft,5);},
    read:async()=>configuration({cooldownMinutes:18},6)
  });
  await assert.rejects(session.save(draft),/不一致.*草稿保留/);
  assert.equal(session.current().revision,4);
  const inspected=await session.inspectLatest(draft);
  assert.deepEqual(inspected.conflicts,['cooldownMinutes']);
  assert.equal(inspected.latest.revision,6);assert.equal(inspected.merged.cooldownMinutes,17);
  assert.equal(session.current().revision,4,'a read or comparison does not adopt a new version');
  assert.equal(writes,1);
});

test('explicit draft rebase preserves the other device edits and identifies only actual conflicts',async()=>{
  const {rebaseAssistantDraft}=await view;
  const previous=readAssistantPreferences(),draft=readAssistantPreferences({maxOrdinaryPerDay:10,cooldownMinutes:19}),
    next=readAssistantPreferences({maxOrdinaryPerDay:9,mode:'holdings-only',industries:['银行']});
  const before=[previous,draft,next].map(clone);
  const result=rebaseAssistantDraft(previous,draft,next);
  assert.deepEqual(result.conflicts,['maxOrdinaryPerDay']);
  assert.equal(result.merged.maxOrdinaryPerDay,10);assert.equal(result.merged.cooldownMinutes,19);
  assert.equal(result.merged.mode,'holdings-only');assert.deepEqual(result.merged.industries,['银行']);
  assert.deepEqual([previous,draft,next],before);
});

test('replica settings remain read-only and defaults only form an in-memory draft',async()=>{
  const {createAssistantSettingsSession,assistantPreferencesForUI}=await view;
  let touched=0;
  const session=createAssistantSettingsSession(configuration({},4,false),{
    write:async()=>{touched++;},read:async()=>{touched++;}
  });
  const defaults=assistantPreferencesForUI(readAssistantPreferences());
  assert.equal(touched,0);defaults.enabled=true;
  assert.equal(session.current().preferences.enabled,false);
  await assert.rejects(session.save(defaults),/只读/);assert.equal(touched,0);
});

test('history uses only message metadata and never turns gateway acceptance into a device receipt',async()=>{
  const {assistantHistoryRows,assistantStageLabel}=await view;
  const row={eventId:'a'.repeat(64),sequence:3,at:50,reportKey:'premarket',status:'gateway-accepted',
    reason:'accepted',receiverConfirmed:true,text:'OTP-SENTINEL',webhook:'PRIVATE-SENTINEL'};
  const result=assistantHistoryRows({dispatch:[row],history:[row,{...row,sequence:2,at:40,status:'sending'}]});
  assert.equal(result.length,2);assert.equal(result[0].at,50);
  assert.equal(result[0].receiverConfirmed,false);
  assert.doesNotMatch(JSON.stringify(result),/SENTINEL/);
  assert.equal(assistantStageLabel(result[0].status),'网关已接受（接收未确认）');
  assert.equal(assistantStageLabel('receiver-confirmed'),'状态待核验','no invented receipt contract');
  assert.equal(assistantStageLabel('unknown'),'发送结果未知');
  assert.equal(assistantStageLabel('revoked'),'已撤销');
});

test('history preserves the priority and rule version from the original durable policy contract',async()=>{
  const {assistantHistoryRows}=await view;
  const {createHash}=require('node:crypto');
  const {normalizeAssistantDispatchPolicy}=require('../src/server/investment-assistant-runtime');
  const {normalizeRecord}=require('../src/server/assistant-dispatch-index');
  const at=Date.parse('2026-11-30T08:50:00+08:00'),day='2026-11-30';
  const hash=value=>createHash('sha256').update(value).digest('hex');
  const eventId=hash('investment-assistant:'+day+':premarket'),messageId=hash('isolated-ui-message');
  const ruleVersion='sha256:'+hash('isolated-ui-rule'),expiresAt=at+60000;
  const policy=normalizeAssistantDispatchPolicy({decision:'allow',ruleVersion,eventId,category:'B',priority:'P3',
    expiresAt,privacy:'private',reasonCodes:[],sourceKind:'repository-rule-catalog',sourcePolicy:{
      schemaVersion:1,messageId,category:'B01',priority:'P3',generatedAt:at,expiresAt,eventId,
      eventVersion:1,phase:'first',severity:'info',privateChannel:true,sensitiveKind:'private',
      bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
    deliveryScope:{schemaVersion:1,userId:'isolated-ui-user',accountId:null,eventVersion:1,change:'first'}},eventId,at);
  const row=normalizeRecord({schemaVersion:1,eventId,messageId,reportKey:'premarket',day,createdAt:at,at,
    expiresAt,sourceRefs:[],policy,gatewayAccepted:true,receiverConfirmed:false,sequence:3,
    status:'gateway-accepted',reason:'gateway-accepted'});
  assert.ok(row,'the fixture must satisfy the original durable record validator');
  const before=JSON.stringify(row),result=assistantHistoryRows({dispatch:[row],history:[row]});
  assert.equal(result.length,1);assert.equal(result[0].priority,'P3');assert.equal(result[0].ruleVersion,ruleVersion);
  assert.equal(result[0].receiverConfirmed,false);assert.equal(result[0].policy,undefined);
  assert.doesNotMatch(JSON.stringify(result),/isolated-ui-user|sourcePolicy|deliveryScope/);
  assert.equal(JSON.stringify(row),before,'the UI must not rewrite stored approval metadata');
});

test('history uses stored policy metadata before legacy top-level fields and never fills an invalid policy',async()=>{
  const {assistantHistoryRows}=await view;
  const row={eventId:'a'.repeat(64),sequence:1,at:50,status:'queued',priority:'P0',ruleVersion:'legacy-v1'};
  const projected=policy=>assistantHistoryRows({dispatch:[{...row,policy}]})[0];
  const current=projected({priority:'P3',ruleVersion:'catalog-v2',privateText:'PRIVATE-SENTINEL'});
  assert.equal(current.priority,'P3');assert.equal(current.ruleVersion,'catalog-v2');
  assert.doesNotMatch(JSON.stringify(current),/PRIVATE-SENTINEL/);
  for(const policy of [undefined,null,[],{},'invalid',{priority:'P9',ruleVersion:'invalid version'},
    {priority:0,ruleVersion:'x'.repeat(181)},{priority:'P0\n',ruleVersion:'secret\nvalue'}]){
    const result=projected(policy);
    assert.equal(result.priority,undefined);assert.equal(result.ruleVersion,undefined);
  }
});

test('history retains only bounded valid legacy metadata when no stored policy exists',async()=>{
  const {assistantHistoryRows}=await view;
  const row={eventId:'a'.repeat(64),sequence:1,at:50,status:'queued'};
  const projected=fields=>assistantHistoryRows({dispatch:[{...row,...fields}]})[0];
  const valid=projected({priority:'P1',ruleVersion:'legacy-v1'});
  assert.equal(valid.priority,'P1');assert.equal(valid.ruleVersion,'legacy-v1');
  for(const fields of [{},{priority:'P4',ruleVersion:'invalid version'},
    {priority:1,ruleVersion:'x'.repeat(181)},{priority:'P0\n',ruleVersion:{secret:'PRIVATE-SENTINEL'}}]){
    const result=projected(fields);
    assert.equal(result.priority,undefined);assert.equal(result.ruleVersion,undefined);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE-SENTINEL/);
  }
});

test('a viewer cannot start any assistant settings or private preview request',async()=>{
  const {renderInvestmentAssistant}=await view;
  let calls=0;const denied={kind:'existing-private-view'};
  const result=renderInvestmentAssistant({role:'view'},{
    privateView:()=>denied,request:()=>{calls++;throw Error('must not request');},
    asyncRegion:()=>{calls++;throw Error('must not render private data');}
  });
  assert.equal(result,denied);assert.equal(calls,0);
});

// These are validated original record contracts, not a fabricated production
// correction, receipt or relationship to an earlier investment judgment.
function originalChangedRecord(change='correction',eventVersion=2){
  const {createHash}=require('node:crypto');
  const {normalizeAssistantDispatchPolicy}=require('../src/server/investment-assistant-runtime');
  const {normalizeRecord}=require('../src/server/assistant-dispatch-index');
  const hash=value=>createHash('sha256').update(value).digest('hex');
  const at=Date.parse('2026-11-30T08:50:00+08:00'),day='2026-11-30',expiresAt=at+60000;
  const eventId=hash('investment-assistant:'+day+':premarket'),messageId=hash('isolated-change:'+change+':'+eventVersion);
  const policy=normalizeAssistantDispatchPolicy({decision:'allow',ruleVersion:'isolated-ui-change-v1',eventId,
    category:'B',priority:'P3',expiresAt,privacy:'private',reasonCodes:[],sourceKind:'repository-rule-catalog',sourcePolicy:{
      schemaVersion:1,messageId,category:'B01',priority:'P3',generatedAt:at,expiresAt,eventId,eventVersion,
      phase:change,severity:'info',privateChannel:true,sensitiveKind:'private',bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
    deliveryScope:{schemaVersion:1,userId:'private-owner-not-for-ui',accountId:'private-account-not-for-ui',eventVersion,change}},eventId,at);
  const record=normalizeRecord({schemaVersion:1,eventId,messageId,reportKey:'premarket',day,createdAt:at,at,expiresAt,
    sourceRefs:[],policy,gatewayAccepted:true,receiverConfirmed:false,sequence:3,status:'gateway-accepted',reason:'gateway-accepted'});
  assert.ok(record,'the sample must pass the existing original persistent record validator');return record;
}

test('history retains an original bound event change and version without manufacturing a predecessor or receipt',async()=>{
  const {assistantHistoryRows}=await view;
  for(const change of ['first','update','escalated','resolved','correction','retraction','reopened']){
    const original=originalChangedRecord(change),before=JSON.stringify(original);
    const result=assistantHistoryRows({dispatch:[original],history:[original]});
    assert.equal(result.length,1);assert.equal(result[0].eventVersion,2);assert.equal(result[0].eventChange,change);
    assert.equal(result[0].eventId,original.eventId);assert.equal(result[0].messageId,original.messageId);
    assert.equal(result[0].status,'gateway-accepted');assert.equal(result[0].receiverConfirmed,false);
    assert.equal(result[0].supersedes,undefined);assert.equal(result[0].previousMessageId,undefined);
    assert.doesNotMatch(JSON.stringify(result),/private-owner-not-for-ui|private-account-not-for-ui|sourcePolicy|deliveryScope/);
    assert.equal(JSON.stringify(original),before);
  }
});

test('history refuses caller labels, incomplete scope and conflicting original event bindings',async()=>{
  const {assistantHistoryRows}=await view,original=originalChangedRecord();
  const changes=[
    row=>{delete row.policy;row.eventVersion=2;row.eventChange='correction';},
    row=>{delete row.policy.sourcePolicy;},row=>{delete row.policy.deliveryScope;},
    row=>{row.policy.eventId='d'.repeat(64);},row=>{row.policy.sourcePolicy.eventId='d'.repeat(64);},
    row=>{row.policy.sourcePolicy.messageId='d'.repeat(64);},row=>{row.policy.sourceMessageId='d'.repeat(64);},
    row=>{row.policy.sourcePolicy.phase='retraction';},row=>{row.policy.sourcePolicy.eventVersion=3;},
    row=>{row.policy.deliveryScope.schemaVersion=99;},row=>{row.policy.sourcePolicy.schemaVersion=99;},
    row=>{row.policy.deliveryScope.change='unverified-correction';row.policy.sourcePolicy.phase='unverified-correction';},
    row=>{row.policy.deliveryScope.eventVersion=0;row.policy.sourcePolicy.eventVersion=0;},
    row=>{row.policy.deliveryScope.eventVersion='2';row.policy.sourcePolicy.eventVersion='2';},
    row=>{row.eventId='invalid-event';row.policy.eventId='invalid-event';row.policy.sourcePolicy.eventId='invalid-event';}
  ];
  for(const mutate of changes){
    const row=clone(original);mutate(row);const projected=assistantHistoryRows({history:[row]})[0];
    assert.equal(projected.eventVersion,undefined);assert.equal(projected.eventChange,undefined);
    assert.equal(projected.receiverConfirmed,false);
  }
});

test('the history cell distinguishes original corrections and retractions from missing change evidence',async()=>{
  const {assistantHistoryRows,assistantEventChangeLabel}=await view;
  for(const [change,label] of [['correction','原事件更正'],['retraction','原事件撤回']]){
    const row=assistantHistoryRows({history:[originalChangedRecord(change,3)]})[0];
    assert.equal(assistantEventChangeLabel(row),label+' · 版本 3');
  }
  for(const row of [{},{eventChange:'correction'},{eventChange:'unverified',eventVersion:2},
    {eventChange:'correction',eventVersion:'2'},{eventChange:'correction',eventVersion:0}])
    assert.equal(assistantEventChangeLabel(row),'未记录');
});
