'use strict';

// NEW tests written during recovery. These are not recovered original tests.
// No external rules, network, account, sender or receiving device are used.
const test=require('node:test'),assert=require('node:assert/strict');
const {createInvestmentAssistantRuntime,normalizeAssistantDispatchPolicy}=require('../src/server/investment-assistant-runtime');
const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const NOW=Date.parse('2026-11-30T00:50:00Z');
function fixture(review){
  const state={rows:[],writes:0,sends:0};
  state.runtime=createInvestmentAssistantRuntime({now:()=>NOW,
    preferences:()=>validateAssistantPreferences({enabled:true}),
    session:()=>({day:'2026-11-30',minute:530,calendarKnown:true,openDay:true}),
    authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    buildReport:()=>({ready:true,text:'恢复测试中的已有观察摘要',event:{center:'market',kind:'summary',authorization:{authorized:true}}}),
    review,readLog:()=>state.rows,
    appendLog:record=>{state.writes++;state.rows.push(record);return true;},
    send:()=>{state.sends++;return true;}});
  return state;
}

test('NEW: real bridge missing-module diagnostics survive preview and tick with no log or sender call',async()=>{
  const bridge=createAssistantPolicyBridge({loadRules:()=>{throw Object.assign(Error('private internal path'),{code:'ENOENT'});}});
  const f=fixture(bridge.review);
  const preview=await f.runtime.preview(),tick=await f.runtime.tick();
  for(const report of [preview.reports[0],tick.reports[0]]){
    assert.equal(report.status,'blocked');assert.equal(report.policy.decision,'unknown');
    assert.deepEqual(report.policy.reasonCodes,['RULE_MODULE_MISSING']);assert.equal(report.policy.diagnosticOnly,true);
    assert.equal(report.text,undefined);assert.equal(JSON.stringify(report).includes('private internal path'),false);
  }
  assert.equal(f.writes,0);assert.equal(f.sends,0);assert.equal(f.rows.length,0);
});

test('NEW: incomplete deny or unknown diagnostics never become an accepted dispatch or journal policy',async()=>{
  for(const decision of ['deny','unknown']){
    const f=fixture(event=>({decision,eventId:event.eventId,reasonCodes:['RULE_MODULE_MISSING'],
      secret:'must-not-be-projected',category:null,priority:null,ruleVersion:null}));
    const view=await f.runtime.preview(),diagnostic=view.reports[0].policy;
    assert.equal(diagnostic.decision,decision);assert.equal(diagnostic.diagnosticOnly,true);
    assert.equal(diagnostic.secret,undefined);
    assert.equal(normalizeAssistantDispatchPolicy(diagnostic,diagnostic.eventId,NOW),null);
    await f.runtime.tick();assert.equal(f.sends,0);assert.equal(f.writes,0);
    f.rows=[{schemaVersion:1,eventId:diagnostic.eventId,messageId:'a'.repeat(64),reportKey:'premarket',day:'2026-11-30',
      createdAt:NOW,expiresAt:NOW+300000,at:NOW,sequence:1,status:'queued',reason:'queued',sourceRefs:[],
      policy:diagnostic,gatewayAccepted:null,receiverConfirmed:false}];
    const attempted=await f.runtime.tick();assert.equal(attempted.reports[0].reason,'history-unavailable');
    assert.equal(f.sends,0);assert.equal(f.writes,0);
  }
});

test('NEW: diagnostics require the exact event and bounded nonempty scalar reason codes',async()=>{
  const variants=[{decision:'allow'},{eventId:'b'.repeat(64)},{eventId:undefined},{reasonCodes:[]},
    {reasonCodes:'RULE_MODULE_MISSING'},{reasonCodes:new Array(33).fill('RULE_MODULE_MISSING')},
    {reasonCodes:Array(1)},{reasonCodes:['contains private text']},{reasonCodes:['X'.repeat(161)]},
    {reasonCodes:['RULE_MODULE_MISSING\nSECRET']},{reasonCodes:[{}]}];
  for(const patch of variants){
    const f=fixture(event=>({decision:'unknown',eventId:event.eventId,reasonCodes:['RULE_MODULE_MISSING'],...patch}));
    const view=await f.runtime.preview();assert.equal(view.reports[0].status,'blocked');
    assert.equal(view.reports[0].policy,null);assert.equal(view.reports[0].text,undefined);
    await f.runtime.tick();assert.equal(f.sends,0);assert.equal(f.writes,0);
  }
});

test('NEW: known rule version and prohibited classification remain visible but cannot be persisted as a dispatch policy',async()=>{
  const f=fixture(event=>({decision:'deny',eventId:event.eventId,ruleVersion:'catalog:2026-11-30.2',
    category:'C',priority:null,matchedRules:['C01.01'],reasonCodes:['PROHIBITED_CONTENT'],privateText:'must-not-escape'}));
  const view=await f.runtime.preview(),diagnostic=view.reports[0].policy;
  assert.equal(diagnostic.category,'C');assert.equal(diagnostic.ruleVersion,'catalog:2026-11-30.2');
  assert.deepEqual(diagnostic.matchedRules,['C01.01']);assert.equal(diagnostic.privateText,undefined);
  assert.equal(diagnostic.diagnosticOnly,true);
  assert.equal(normalizeAssistantDispatchPolicy({...diagnostic,decision:'allow',priority:'P0',expiresAt:NOW+60000,privacy:'private'},diagnostic.eventId,NOW),null);
  await f.runtime.tick();assert.equal(f.writes,0);assert.equal(f.sends,0);
});
