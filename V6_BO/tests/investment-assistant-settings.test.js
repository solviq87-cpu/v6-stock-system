'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openUserConfigStore}=require('../src/server/user-config-store');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {readAssistantSettings,assistantSettingsPatch}=require('../src/server/investment-assistant-settings');
const prefs=patch=>validateAssistantPreferences({enabled:true,...patch});
const legacy={pushDailyMsgs:27,pushCooldownMin:45,quietStart:'23:10',quietEnd:'07:20'};
const mirrored=()=>({investmentAssistant:prefs({mode:'watchlist-only',maxOrdinaryPerDay:27,cooldownMinutes:45,
  quietHours:{enabled:true,start:'23:10',end:'07:20'}}),...legacy,unrelated:'preserved'});
const invalid=fn=>assert.throws(fn,{code:'CONFIG_INVALID',statusCode:400});

test('legacy values project into disabled assistant defaults without changing legacy configuration',()=>{
  const config={unrelated:'preserved'},original=structuredClone(config),old=structuredClone(legacy);
  const result=readAssistantSettings(config,legacy);
  assert.equal(result.enabled,false);assert.equal(result.maxOrdinaryPerDay,27);assert.equal(result.cooldownMinutes,45);
  assert.deepEqual(result.quietHours,{enabled:true,start:'23:10',end:'07:20'});
  assert.deepEqual(config,original);assert.deepEqual(legacy,old);
  const disabled=readAssistantSettings({}, {...legacy,quietEnd:legacy.quietStart});
  assert.equal(disabled.quietHours.enabled,false);
});

test('stored preferences are authoritative and independent returned snapshots cannot mutate settings',()=>{
  const config=mirrored(),before=structuredClone(config);
  const first=readAssistantSettings(config,{pushDailyMsgs:1,pushCooldownMin:2,quietStart:'01:00',quietEnd:'02:00'});
  assert.deepEqual(first,config.investmentAssistant);
  first.categories.stock=false;first.schedule.evening.time='22:00';first.industries.push('银行');
  assert.deepEqual(config,before);assert.deepEqual(readAssistantSettings(config),before.investmentAssistant);
});

test('assistant edits produce one complete patch for original limits, quiet hours and unrelated settings',()=>{
  const config=mirrored(),input={investmentAssistant:{maxOrdinaryPerDay:11,cooldownMinutes:90,
    quietHours:{enabled:true,start:'00:40',end:'08:00'},categories:{research:false}}};
  const patch={favoriteWorkspaces:['operations']},before=structuredClone({config,input,patch});
  const result=assistantSettingsPatch(config,input,patch,legacy);
  assert.equal(result.pushDailyMsgs,11);assert.equal(result.pushCooldownMin,90);
  assert.equal(result.quietStart,'00:40');assert.equal(result.quietEnd,'08:00');
  assert.equal(result.investmentAssistant.categories.research,false);assert.equal(result.investmentAssistant.mode,'watchlist-only');
  assert.deepEqual(result.favoriteWorkspaces,['operations']);assert.deepEqual({config,input,patch},before);
});

test('conflicting old and new values reject the whole patch while equal values are accepted',()=>{
  const config=mirrored(),input={investmentAssistant:{maxOrdinaryPerDay:12,cooldownMinutes:75,
    quietHours:{enabled:true,start:'01:00',end:'07:00'}}};
  const common={pushDailyMsgs:12,pushCooldownMin:75,quietStart:'01:00',quietEnd:'07:00'};
  for(const [key,value] of Object.entries({pushDailyMsgs:13,pushCooldownMin:76,quietStart:'02:00',quietEnd:'08:00'})){
    const patch={...common,[key]:value},before=structuredClone({config,input,patch});
    invalid(()=>assistantSettingsPatch(config,input,patch,legacy));assert.deepEqual({config,input,patch},before);
  }
  const accepted=assistantSettingsPatch(config,input,common,legacy);
  for(const [key,value] of Object.entries(common))assert.equal(accepted[key],value);
});

test('old-client limit edits update stored assistant settings and preserve zero as unlimited',()=>{
  const config=mirrored(),before=structuredClone(config);
  const result=assistantSettingsPatch(config,{pushDailyMsgs:0,pushCooldownMin:10080},{pushDailyMsgs:0,pushCooldownMin:10080},legacy);
  assert.equal(result.investmentAssistant.maxOrdinaryPerDay,0);assert.equal(result.investmentAssistant.cooldownMinutes,10080);
  assert.equal(result.investmentAssistant.mode,'watchlist-only');assert.deepEqual(config,before);
  const oldOnly=assistantSettingsPatch({unrelated:true},{pushDailyMsgs:0},{pushDailyMsgs:0},legacy);
  assert.deepEqual(oldOnly,{pushDailyMsgs:0});assert.equal(Object.hasOwn(oldOnly,'investmentAssistant'),false);
});

test('quiet disable and re-enable mirror the original equal-times convention without losing the saved end',()=>{
  const config=mirrored();
  const off=assistantSettingsPatch(config,{investmentAssistant:{quietHours:{enabled:false}}},{},legacy);
  assert.equal(off.quietStart,'23:10');assert.equal(off.quietEnd,'23:10');
  assert.deepEqual(off.investmentAssistant.quietHours,{enabled:false,start:'23:10',end:'07:20'});
  const on=assistantSettingsPatch({...config,...off},{investmentAssistant:{quietHours:{enabled:true}}},{},
    {...legacy,quietEnd:'23:10'});
  assert.equal(on.quietEnd,'07:20');assert.equal(on.investmentAssistant.quietHours.enabled,true);
  const oldOff=assistantSettingsPatch(config,{quietEnd:'23:10'},{quietEnd:'23:10'},legacy);
  assert.deepEqual(oldOff.investmentAssistant.quietHours,{enabled:false,start:'23:10',end:'23:10'});
});

test('a partial old-client quiet edit uses the effective other endpoint and does not change unrelated fields',()=>{
  const config=mirrored();
  const start=assistantSettingsPatch(config,{quietStart:'22:00'},{quietStart:'22:00'},legacy);
  assert.deepEqual(start.investmentAssistant.quietHours,{enabled:true,start:'22:00',end:'07:20'});
  const end=assistantSettingsPatch(config,{quietEnd:'08:00'},{quietEnd:'08:00'},legacy);
  assert.deepEqual(end.investmentAssistant.quietHours,{enabled:true,start:'23:10',end:'08:00'});
  assert.equal(end.investmentAssistant.mode,'watchlist-only');
});

test('malformed settings, shared limits and containers reject without mutating any input',()=>{
  const config=mirrored(),before=structuredClone(config);
  for(const investmentAssistant of [null,[],{enabled:'true'},{schemaVersion:99},{unknown:true},
    {quietHours:{enabled:'false'}},{maxOrdinaryPerDay:201},{cooldownMinutes:-1}])
    invalid(()=>assistantSettingsPatch(config,{investmentAssistant},{},legacy));
  for(const patch of [{pushDailyMsgs:null},{pushDailyMsgs:'20'},{pushDailyMsgs:201},
    {pushCooldownMin:NaN},{pushCooldownMin:10081},{quietStart:null},{quietEnd:'25:00'}]){
    invalid(()=>assistantSettingsPatch(config,patch,patch,legacy));
    invalid(()=>assistantSettingsPatch({},patch,patch,legacy));
  }
  for(const value of [null,[],true,'bad',Object.create({investmentAssistant:{enabled:true}})]){
    invalid(()=>readAssistantSettings(value,legacy));
    invalid(()=>assistantSettingsPatch(config,value,{},legacy));
    invalid(()=>assistantSettingsPatch(config,{},value,legacy));
  }
  assert.deepEqual(config,before);
});

test('an enabled empty quiet window cannot claim to be active while the original sender treats it as disabled',()=>{
  invalid(()=>assistantSettingsPatch(mirrored(),{investmentAssistant:{quietHours:{enabled:true,start:'07:00',end:'07:00'}}},{},legacy));
});

test('mirrored settings persist together in the original store and stale revisions cannot replace the winning edit',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-assistant-settings-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'config.json'),store=openUserConfigStore(file,file),config=mirrored();
  store.persist(config,0);
  const desktop=openUserConfigStore(file,file),mobile=openUserConfigStore(file,file);
  const patch=assistantSettingsPatch(desktop.initial,{investmentAssistant:{maxOrdinaryPerDay:19,
    quietHours:{enabled:false}}},{},legacy);
  desktop.persist({...desktop.initial,...patch},1);
  const stale=assistantSettingsPatch(mobile.initial,{pushDailyMsgs:77},{pushDailyMsgs:77},legacy);
  assert.throws(()=>desktop.persist({...mobile.initial,...stale},1),{code:'CONFIG_CONFLICT'});
  // A second process seeing an external file change is deliberately stricter
  // than a stale client revision: the existing store stops with unavailable.
  assert.throws(()=>mobile.persist({...mobile.initial,...stale},1),{code:'CONFIG_UNAVAILABLE'});
  const restarted=openUserConfigStore(file,file).initial;
  assert.equal(restarted.userSettingsRevision,2);assert.equal(restarted.pushDailyMsgs,19);
  assert.equal(restarted.investmentAssistant.maxOrdinaryPerDay,19);
  assert.equal(restarted.quietStart,restarted.quietEnd);assert.equal(restarted.investmentAssistant.quietHours.enabled,false);
  assert.equal(restarted.unrelated,'preserved');assert.equal(fs.statSync(file).mode&0o777,0o600);
  assert.equal(mobile.initial.pushDailyMsgs,27);assert.equal(mobile.initial.investmentAssistant.maxOrdinaryPerDay,27);
});
