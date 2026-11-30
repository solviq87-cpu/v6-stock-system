'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const preferences=require('../src/core/investment-assistant-preferences');
const {createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
const {assistantSettingsPatch,readAssistantSettings}=require('../src/server/investment-assistant-settings');
const {openUserConfigStore}=require('../src/server/user-config-store');
const view=import(pathToFileURL(require.resolve('../public/nova/investment-assistant-view.mjs')).href);

function fixture(minimumPriority='P3',priority='P2'){
  const at=Date.parse('2026-11-30T08:50:00+08:00');
  const f={preferences:preferences.validateAssistantPreferences({enabled:true}),rows:[],sent:[],priority};
  // Assigning the prospective preference also reproduces the current runtime
  // failure before the server validation learns the field.
  f.preferences.minimumPriority=minimumPriority;
  const deps={now:()=>at,preferences:()=>f.preferences,authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    session:()=>({day:'2026-11-30',minute:530,calendarKnown:true,openDay:true}),
    buildReport:()=>({ready:true,text:'隔离优先级筛选核验',event:{center:'market',kind:'summary',priority:'P0',
      authorization:{authorized:true},sourceRefs:[]}}),
    review:(event,{report})=>({decision:'allow',ruleVersion:'isolated-priority-test-v1',eventId:event.eventId,
      category:'B',priority:f.priority,expiresAt:report.expiresAt,privacy:'private',reasonCodes:['FIXTURE_ONLY']}),
    readLog:({eventId})=>f.rows.filter(row=>row.eventId===eventId),
    appendLog:row=>{f.rows.push(structuredClone(row));return true;},
    send:(text,options)=>{f.sent.push({text,options});return true;}};
  f.runtime=createInvestmentAssistantRuntime(deps);return f;
}

test('priority preferences migrate old settings, validate exact levels and remain a narrowing filter',()=>{
  assert.equal(preferences.readAssistantPreferences({enabled:true}).minimumPriority,'P3');
  for(const minimumPriority of ['P0','P1','P2','P3']){
    const config=preferences.validateAssistantPreferences({enabled:true,minimumPriority});
    for(const priority of ['P0','P1','P2','P3']){
      const actual=preferences.assistantPrioritySubscription(config,{decision:'allow',priority});
      assert.equal(actual.matches,Number(priority[1])<=Number(minimumPriority[1]));
      assert.equal(actual.canTrade,false);
    }
    assert.equal(preferences.assistantPrioritySubscription(config,{decision:'deny',priority:'P0'}).matches,false);
    assert.equal(preferences.assistantPrioritySubscription(config,{priority:'P0'}).matches,false);
    assert.equal(preferences.assistantPrioritySubscription(config,{decision:'allow',priority:'P9'}).matches,false);
  }
  for(const minimumPriority of [undefined,null,0,'p0','P0\n','P4',[],{}])
    assert.throws(()=>preferences.validateAssistantPreferences({minimumPriority}),{code:'CONFIG_INVALID'});
});

test('preview, enqueue and final dispatch all consume the independently reviewed priority',async()=>{
  const f=fixture('P1','P2');
  const preview=await f.runtime.preview();
  assert.equal(preview.reports[0].status,'blocked');
  assert.equal(preview.reports[0].reason,'priority-preference-denied');
  await f.runtime.tick();assert.equal(f.sent.length,0);assert.equal(f.rows.length,0);
  const allowed=fixture('P1','P1');
  await allowed.runtime.tick();assert.equal(allowed.sent.length,1);
  assert.equal(allowed.sent[0].options.assistantPolicy.priority,'P1','the event P0 claim cannot promote a reviewed P1');
  allowed.preferences.minimumPriority='P0';
  assert.deepEqual(allowed.sent[0].options.beforeSend(),{ok:false,why:'assistant-preference-revoked'});
  allowed.sent[0].options.onReceipt({ok:false,localReview:{ok:false,why:'assistant-preference-revoked'}});
  assert.equal(allowed.rows.at(-1).status,'revoked');
});

test('P0 remains selected at every threshold and an invalid or disabled preference never authorizes it',async()=>{
  for(const minimumPriority of ['P0','P1','P2','P3']){
    const f=fixture(minimumPriority,'P0');await f.runtime.tick();assert.equal(f.sent.length,1);
  }
  const disabled=fixture('P0','P0');disabled.preferences.enabled=false;
  await disabled.runtime.tick();assert.equal(disabled.sent.length,0);
  const invalid=fixture('P9','P0');await invalid.runtime.tick();assert.equal(invalid.sent.length,0);
});

test('priority saves through the original configuration CAS and survives a fresh store read',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-priority-config-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'config.json'),store=openUserConfigStore(file,file);
  const before={investmentAssistant:preferences.readAssistantPreferences(),unrelated:'kept'};
  store.persist(before,0);
  const patch=assistantSettingsPatch(before,{investmentAssistant:{minimumPriority:'P1'}},{},{});
  store.persist({...before,...patch},1);
  const reloaded=openUserConfigStore(file,file).initial;
  assert.equal(readAssistantSettings(reloaded).minimumPriority,'P1');
  assert.equal(reloaded.unrelated,'kept');
  assert.throws(()=>store.persist({...reloaded,investmentAssistant:preferences.readAssistantPreferences()},1),{code:'CONFIG_CONFLICT'});
});

test('older clients omitting priority preserve the saved threshold through both configuration paths',async()=>{
  const saved=preferences.readAssistantPreferences({enabled:true,minimumPriority:'P1',cooldownMinutes:17});
  const original=structuredClone(saved),oldDraft=structuredClone(saved);
  delete oldDraft.minimumPriority;oldDraft.cooldownMinutes=19;
  const assistantPatch=assistantSettingsPatch({investmentAssistant:saved},{investmentAssistant:oldDraft},{},{});
  assert.equal(assistantPatch.investmentAssistant.minimumPriority,'P1');
  assert.equal(assistantPatch.investmentAssistant.cooldownMinutes,19);
  const legacyPatch=assistantSettingsPatch({investmentAssistant:saved},{pushCooldownMin:21},{pushCooldownMin:21},{});
  assert.equal(legacyPatch.investmentAssistant.minimumPriority,'P1');
  assert.equal(legacyPatch.investmentAssistant.cooldownMinutes,21);
  assert.deepEqual(saved,original,'reads and partial writes cannot rewrite the current configuration');
  const {assistantPreferencesForUI}=await view;
  assert.throws(()=>assistantPreferencesForUI(oldDraft),/设置/,'new UI cannot invent a threshold from an older backend response');
});

test('a changed independent priority verdict revokes the queued message instead of promoting it',async()=>{
  const f=fixture('P1','P1');
  await f.runtime.tick();assert.equal(f.sent.length,1);
  assert.deepEqual(f.sent[0].options.beforeSend(),{ok:true});
  f.priority='P0';
  assert.deepEqual(f.sent[0].options.beforeSend(),{ok:false,why:'assistant-policy-revoked'});
  f.sent[0].options.onReceipt({ok:false,localReview:{ok:false,why:'assistant-policy-revoked'}});
  assert.equal(f.rows.at(-1).status,'revoked');
  assert.equal(f.rows.at(-1).policy.priority,'P1','the original approval remains in the audit record');
  await f.runtime.tick();assert.equal(f.sent.length,1,'revocation does not auto-resend at the newly claimed level');
});

test('both device drafts preserve priority, detect competing edits, and distinguish message and event identifiers',async()=>{
  const {assistantPreferencesForUI,rebaseAssistantDraft,assistantHistoryRows}=await view;
  const initial=preferences.readAssistantPreferences(),edited=preferences.readAssistantPreferences(),latest=preferences.readAssistantPreferences();
  edited.minimumPriority='P1';latest.minimumPriority='P0';
  assert.equal(assistantPreferencesForUI(edited).minimumPriority,'P1');
  const rebase=rebaseAssistantDraft(initial,edited,latest);
  assert.deepEqual(rebase.conflicts,['minimumPriority']);assert.equal(rebase.merged.minimumPriority,'P1');
  const eventId='a'.repeat(64),messageId='b'.repeat(64);
  const row=assistantHistoryRows({history:[{eventId,messageId,at:100,sequence:1,status:'queued',
    policy:{priority:'P1',ruleVersion:'isolated-v1'},text:'PRIVATE-SENTINEL'}]})[0];
  assert.equal(row.eventId,eventId);assert.equal(row.messageId,messageId);
  assert.equal(row.receiverConfirmed,false);assert.doesNotMatch(JSON.stringify(row),/PRIVATE-SENTINEL/);
});

test('history preserves distinct message identities without exposing invalid identifiers',async()=>{
  const {assistantHistoryRows}=await view;
  const record={eventId:'a'.repeat(64),messageId:'b'.repeat(64),sequence:1,at:100,status:'queued'};
  const other={...record,messageId:'c'.repeat(64)};
  const projected=assistantHistoryRows({dispatch:[record],history:[record,other]});
  assert.equal(projected.length,2,'different message IDs must not disappear behind a shared event/status/time');
  assert.deepEqual(new Set(projected.map(row=>row.messageId)),new Set([record.messageId,other.messageId]));
  const invalid=assistantHistoryRows({history:[{...record,eventId:'invalid-id',messageId:'PRIVATE-SENTINEL'}]})[0];
  assert.equal(invalid.eventId,null);assert.equal(invalid.messageId,null);
  assert.doesNotMatch(JSON.stringify(invalid),/PRIVATE-SENTINEL/);
});

test('history labels recognize only documented stage and reason names',async()=>{
  const {assistantStageLabel,assistantReasonLabel}=await view;
  for(const name of ['__proto__','constructor','toString','receiver-confirmed',null,{}])
    assert.equal(assistantStageLabel(name),'状态待核验');
  for(const name of ['__proto__','constructor','toString'])
    assert.equal(typeof assistantReasonLabel(name),'string');
});
