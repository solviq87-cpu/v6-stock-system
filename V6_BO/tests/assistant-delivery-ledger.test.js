'use strict';

// Engineering fixtures only: exercise original runtime, schema and durable
// state semantics. No facts/approvals from these fixtures enter a live resolver.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createInvestmentAssistantRuntime,normalizeAssistantDispatchPolicy,
  normalizeAssistantDeliveryScope}=require('../src/server/investment-assistant-runtime');
const {normalizeRecord,nextRecord,normalizeIndex,projectRuleDeliveryHistory,
  readRuleDeliveryHistory}=require('../src/server/assistant-dispatch-index');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const at=Date.parse('2026-11-30T08:50:00+08:00'),day='2026-11-30';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const eventId=hash('investment-assistant:'+day+':premarket'),messageId=hash('isolated-message');
function policy(event=eventId,expiresAt=at+300000){
  return {decision:'allow',ruleVersion:'isolated-ledger-v1',eventId:event,category:'B',priority:'P3',
    expiresAt,privacy:'private',reasonCodes:[],sourceKind:'repository-rule-catalog',sourcePolicy:{
      schemaVersion:1,messageId,category:'B01',priority:'P3',generatedAt:at,expiresAt,eventId:event,
      eventVersion:1,phase:'first',severity:'info',privateChannel:true,sensitiveKind:'private',
      bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
    deliveryScope:{schemaVersion:1,userId:'isolated-user',accountId:'isolated-account',eventVersion:1,change:'first'}};
}
function record(patch={}){
  return {schemaVersion:1,eventId,messageId,reportKey:'premarket',day,createdAt:at,at,expiresAt:at+300000,
    sourceRefs:[],policy:normalizeAssistantDispatchPolicy(policy(),eventId,at),gatewayAccepted:null,
    receiverConfirmed:false,sequence:1,status:'queued',reason:'queued',...patch};
}
function state(status){
  const details={queued:[1,'queued',null],sending:[2,'dispatch-persisted',null],
    'gateway-accepted':[3,'gateway-accepted',true],failed:[3,'gateway-rejected',false],
    unknown:[3,'transport-unknown',null],expired:[3,'dispatch-expired-before-send',false],
    revoked:[3,'dispatch-recheck-blocked',false]};
  const [sequence,reason,gatewayAccepted]=details[status];
  return record({status,sequence,reason,gatewayAccepted,at:status==='expired'?at+300000:at});
}
function runtimeFixture(){
  const f={time:at,scope:policy().deliveryScope,rows:[],sends:[],writes:[],auth:{primary:true,privateReady:true,revision:1,epoch:1}};
  f.deps={now:()=>f.time,preferences:()=>validateAssistantPreferences({enabled:true}),
    authority:()=>({...f.auth}),session:()=>({day,minute:8*60+50,openDay:true,calendarKnown:true}),
    buildReport:()=>({ready:true,text:'隔离工程测试摘要',event:{center:'market',kind:'summary',sourceRefs:[],
      authorization:{authorized:true}}}),
    review:(event,{report})=>({...policy(event.eventId,report.expiresAt),deliveryScope:{...f.scope}}),
    readLog:()=>f.rows.map(row=>structuredClone(row)),
    appendLog:row=>{
      if(!nextRecord(f.rows[0],row))return false;
      f.rows=[structuredClone(row)];f.writes.push(structuredClone(row));return true;
    },
    send:(text,options)=>{f.sends.push({text,options});return true;}};
  f.create=()=>createInvestmentAssistantRuntime(f.deps);f.runtime=f.create();return f;
}

test('scoped policy survives the original index without raw bodies or unbounded extensions',()=>{
  const row=record(),normal=normalizeRecord(row);
  assert.deepEqual(normal,row);assert.deepEqual(normal.policy.deliveryScope,policy().deliveryScope);
  const index=normalizeIndex({version:1,day,entries:{[row.eventId]:row}});
  assert.deepEqual(index.entries[row.eventId].policy.deliveryScope,policy().deliveryScope);
  assert.equal(Object.isFrozen(normal.policy.deliveryScope),true);
  const extended=structuredClone(row);extended.policy.deliveryScope.privatePayload='do-not-save';
  assert.equal(normalizeRecord(extended),null);
});

test('scope cannot invent missing users, accounts, versions or event stages',()=>{
  const original=policy().sourcePolicy,scope=policy().deliveryScope;
  for(const patch of [{userId:undefined},{userId:''},{accountId:undefined},{accountId:''},
    {eventVersion:0},{eventVersion:2},{change:'resolved'},{change:'new'},
    {schemaVersion:2},{userId:'unbounded '+ 'x'.repeat(200)}]){
    assert.equal(normalizeAssistantDeliveryScope({...scope,...patch},original),null,JSON.stringify(patch));
  }
  const noAccount={...scope,accountId:null};
  assert.deepEqual(normalizeAssistantDeliveryScope(noAccount,original),noAccount,'explicit non-account scope is preserved');
  const accessor={...scope};Object.defineProperty(accessor,'userId',{enumerable:true,get:()=>scope.userId});
  assert.equal(normalizeAssistantDeliveryScope(accessor,original),null);
});

test('catalog policies cannot drop their scope while legacy metadata stays readable',()=>{
  const value=policy();delete value.deliveryScope;
  assert.equal(normalizeAssistantDispatchPolicy(value,eventId,at),null);
  value.sourceKind='repository-rules';
  assert.ok(normalizeAssistantDispatchPolicy(value,eventId,at));
  const old=record({policy:normalizeAssistantDispatchPolicy(value,eventId,at)});
  assert.ok(normalizeRecord(old));
  const result=projectRuleDeliveryHistory([old]);assert.equal(result.ok,false);
  assert.equal(result.reason,'ASSISTANT_DELIVERY_SCOPE_MISSING');assert.equal(result.rows,undefined);
});

test('a durable state transition cannot change user, account or event version',()=>{
  const initial=record(),sending=state('sending');assert.equal(nextRecord(initial,sending),true);
  for(const field of ['userId','accountId']){
    const changed=structuredClone(sending);changed.policy.deliveryScope[field]='another-'+field;
    assert.ok(normalizeRecord(changed));assert.equal(nextRecord(initial,changed),false);
  }
  const changed=structuredClone(sending);changed.policy.deliveryScope.eventVersion=2;
  changed.policy.sourcePolicy.eventVersion=2;
  assert.ok(normalizeRecord(changed));assert.equal(nextRecord(initial,changed),false);
});

test('all original outcomes project conservatively, never granting a device receipt',()=>{
  for(const [status,expected] of Object.entries({queued:'queued',sending:'unknown',
    'gateway-accepted':'accepted',failed:'rejected',unknown:'unknown',expired:'rejected',revoked:'rejected'})){
    const result=projectRuleDeliveryHistory([state(status)]);assert.equal(result.ok,true,status);
    assert.deepEqual(result.rows,[{messageId,eventId,eventVersion:1,userId:'isolated-user',
      accountId:'isolated-account',change:'first',status:expected}]);
    assert.equal(result.rows.some(row=>row.status==='receiver-confirmed'),false);
    assert.equal(Object.isFrozen(result.rows[0]),true);
  }
});

test('queued self-reservations remain in the rule history without a catalog continuation contract',()=>{
  const result=projectRuleDeliveryHistory([record()]);
  assert.equal(result.ok,true);assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].messageId,messageId);assert.equal(result.rows[0].status,'queued');
});

test('valid foreign owners and accounts are preserved for the rule engine to compare',()=>{
  const foreignUser=record(),foreignAccount=record();
  foreignUser.policy=structuredClone(foreignUser.policy);foreignAccount.policy=structuredClone(foreignAccount.policy);
  foreignUser.policy.deliveryScope.userId='another-user';foreignAccount.policy.deliveryScope.accountId='another-account';
  const result=projectRuleDeliveryHistory([record(),foreignUser,foreignAccount]);
  assert.equal(result.ok,true);assert.equal(result.rows.length,3);
  assert.deepEqual(result.rows.map(row=>[row.userId,row.accountId]),[
    ['isolated-user','isolated-account'],['another-user','isolated-account'],['isolated-user','another-account']]);
});

test('damaged or conflicting history cannot be discarded to manufacture empty history',()=>{
  const damaged=record();damaged.policy=structuredClone(damaged.policy);delete damaged.policy.deliveryScope.userId;
  const conflict=record({messageId:hash('other-message')});conflict.policy=structuredClone(conflict.policy);
  conflict.policy.sourceMessageId=conflict.messageId;conflict.policy.sourcePolicy.messageId=conflict.messageId;
  for(const rows of [null,{},[damaged],[record(),damaged],[record(),conflict]]){
    const result=projectRuleDeliveryHistory(rows);assert.equal(result.ok,false);assert.equal(result.rows,undefined);
  }
  const unknown=record({status:'invented'});assert.equal(projectRuleDeliveryHistory([unknown]).ok,false);
});

test('a verified complete rejection chain projects only its terminal rejection',()=>{
  const result=projectRuleDeliveryHistory([state('failed'),state('queued'),state('sending')]);
  assert.equal(result.ok,true);assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].status,'rejected');
  const pending=projectRuleDeliveryHistory([state('sending'),state('queued')]);
  assert.equal(pending.ok,true);assert.equal(pending.rows.length,1);assert.equal(pending.rows[0].status,'unknown');
});

test('identical repeated sequence records are idempotent',()=>{
  const accepted=state('gateway-accepted');
  const same=projectRuleDeliveryHistory([accepted,structuredClone(accepted)]);
  assert.equal(same.ok,true);assert.equal(same.rows.length,1);assert.equal(same.rows[0].status,'accepted');
});

test('same-sequence contradictory states or times are rejected as conflicts',()=>{
  const accepted=state('gateway-accepted');
  for(const conflicted of [state('failed'),{...accepted,at:at+1}]){
    const result=projectRuleDeliveryHistory([accepted,conflicted]);
    assert.equal(result.ok,false);assert.equal(result.reason,'ASSISTANT_DELIVERY_HISTORY_CONFLICT');
    assert.equal(result.rows,undefined);
  }
});

test('missing sequence evidence and terminal-state rewrites cannot produce a permissive history',()=>{
  const cases=[
    [state('queued'),state('failed')],
    [state('sending'),{...state('failed'),sequence:4}],
    [state('gateway-accepted'),{...state('failed'),sequence:4}],
    [state('unknown'),{...state('failed'),sequence:4}],
    [{...state('sending'),at:at+1},state('failed')]
  ];
  for(const rows of cases){
    const result=projectRuleDeliveryHistory(rows);assert.equal(result.ok,false);
    assert.equal(result.reason,'ASSISTANT_DELIVERY_HISTORY_CONFLICT');assert.equal(result.rows,undefined);
  }
});

test('state-chain verification preserves other owners and events and a standalone latest index entry',()=>{
  const foreign=state('queued');foreign.policy=structuredClone(foreign.policy);
  foreign.policy.deliveryScope.userId='foreign-user';
  const otherEvent=state('queued'),otherId=hash('investment-assistant:'+day+':close');
  otherEvent.reportKey='close';otherEvent.eventId=otherId;otherEvent.policy=structuredClone(otherEvent.policy);
  otherEvent.policy.eventId=otherId;otherEvent.policy.sourcePolicy.eventId=otherId;
  const result=projectRuleDeliveryHistory([state('queued'),foreign,state('sending'),otherEvent,state('failed')]);
  assert.equal(result.ok,true);assert.equal(result.rows.length,3);
  assert.deepEqual(result.rows.map(row=>[row.userId,row.eventId,row.status]),[
    ['isolated-user',eventId,'rejected'],['foreign-user',eventId,'queued'],['isolated-user',otherId,'queued']]);
  const latest=projectRuleDeliveryHistory([state('failed')]);
  assert.equal(latest.ok,true);assert.equal(latest.rows.length,1);assert.equal(latest.rows[0].status,'rejected');
});

test('only a successful synchronous empty read produces an empty catalog history',async()=>{
  let query;const actual={day};
  assert.deepEqual(readRuleDeliveryHistory(q=>{query=q;return [];},actual),{ok:true,rows:[]});assert.equal(query,actual);
  for(const reader of [undefined,()=>undefined,()=>null,()=>{throw Error('EACCES');},
    ()=>Promise.resolve([]),()=>Promise.reject(Error('EIO'))]){
    const result=readRuleDeliveryHistory(reader,actual);assert.equal(result.ok,false);assert.equal(result.rows,undefined);
  }
  await new Promise(resolve=>setImmediate(resolve));
});

test('runtime freezes the catalog identity and report into original journal and sender options',async()=>{
  const f=runtimeFixture();await f.runtime.tick();assert.equal(f.sends.length,1);
  assert.deepEqual(f.rows[0].policy.deliveryScope,f.scope);
  assert.equal(Object.isFrozen(f.sends[0].options.assistantReport),true);
  assert.equal(f.sends[0].options.assistantReport.key,'premarket');
  const projected=readRuleDeliveryHistory(f.deps.readLog,{day});
  assert.equal(projected.ok,true);assert.equal(projected.rows[0].status,'unknown');
  f.sends[0].options.onReceipt({ok:true,status:'accepted',msg:'ok'});
  assert.equal(readRuleDeliveryHistory(f.deps.readLog,{day}).rows[0].status,'accepted');
  assert.equal(f.rows[0].receiverConfirmed,false);
});

for(const field of ['userId','accountId'])test('the original queued dispatch rejects changed '+field,async()=>{
  const f=runtimeFixture();await f.runtime.tick();const opts=f.sends[0].options;
  assert.equal(opts.beforeSend().ok,true);f.scope={...f.scope,[field]:'another-'+field};
  const denied=opts.beforeSend();assert.equal(denied.ok,false);assert.equal(denied.why,'assistant-policy-revoked');
  opts.onReceipt({ok:false,localReview:denied});assert.equal(f.rows[0].status,'revoked');
  assert.equal(f.rows[0].policy.deliveryScope[field],policy().deliveryScope[field]);
});

test('restart keeps a scoped pending message unknown and never replays it',async()=>{
  const f=runtimeFixture();await f.runtime.tick();assert.equal(f.sends.length,1);
  await f.create().tick();assert.equal(f.sends.length,1);assert.equal(f.rows[0].status,'unknown');
  assert.equal(f.rows[0].reason,'restart-unconfirmed');
  assert.equal(readRuleDeliveryHistory(f.deps.readLog,{day}).rows[0].status,'unknown');
});

test('same-sequence history with conflicting ownership blocks preview and enqueue',async()=>{
  const f=runtimeFixture();await f.runtime.tick();const conflict=structuredClone(f.rows[0]);
  conflict.policy.deliveryScope.userId='conflicting-user';f.rows.push(conflict);
  const restarted=f.create(),view=await restarted.preview();
  assert.equal(view.reports[0].reason,'history-unavailable');
  await restarted.tick();assert.equal(f.sends.length,1);
});
