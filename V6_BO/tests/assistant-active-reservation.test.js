'use strict';

// 仅为隔离审核与队列夹具，不构成生产事实或真实投递证明。
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const catalog=require('../src/core/push-rules');
const {fixture}=require('./helpers/push-rule-fixture');
const {createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
const {nextRecord,projectRuleDeliveryHistory}=require('../src/server/assistant-dispatch-index');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');

function reservedFixture(){
  const f=fixture();
  f.input.context.previousDeliveries=[f.delivery({messageId:f.input.message.id,status:'queued'})];
  return f;
}
test('the exact active local attempt can recheck without removing its queued ledger row',()=>{
  const f=reservedFixture(),before=JSON.stringify(f.input);let checked;
  const result=catalog.evaluatePushRules(f.input,{...f.options,verifyReservationContinuation:value=>{
    checked=value;return true;
  }});
  assert.equal(result.decision,'allow',JSON.stringify(result.reasons));
  assert.equal(checked.payloadDigest,catalog.payloadDigest(f.input));
  assert.equal(checked.messageId,f.input.message.id);assert.equal(checked.userId,f.input.context.userId);
  assert.equal(checked.accountId,f.input.context.accountId);assert.equal(checked.now,f.options.now);
  assert.equal(Object.isFrozen(checked),true);assert.equal(JSON.stringify(f.input),before);
  assert.equal(result.canExecute,false);assert.equal(result.deliveryVerified,false);
});
test('a reservation exception cannot exempt another message, duplicate row or terminal acceptance',()=>{
  for(const patch of [{messageId:'another-message'},{status:'accepted'},{status:'receiver-confirmed'}]){
    const f=reservedFixture();Object.assign(f.input.context.previousDeliveries[0],patch);let calls=0;
    const result=catalog.evaluatePushRules(f.input,{...f.options,verifyReservationContinuation:()=>{calls++;return true;}});
    assert.equal(result.decision,'deny');assert.equal(calls,0);
  }
  const f=reservedFixture();f.input.context.previousDeliveries.push({...f.input.context.previousDeliveries[0]});
  assert.equal(catalog.evaluatePushRules(f.input,{...f.options,verifyReservationContinuation:()=>true}).decision,'deny');
});
test('missing, failed, async and throwing continuation verification preserve duplicate protection',async()=>{
  for(const verify of [undefined,()=>false,()=>({ok:true}),()=>{throw Error('PRIVATE_ERROR');},()=>Promise.resolve(true),()=>Promise.reject(Error('PRIVATE_ERROR'))]){
    const f=reservedFixture();f.input.context.activeReservation=true;
    const result=catalog.evaluatePushRules(f.input,{...f.options,verifyReservationContinuation:verify});
    assert.equal(result.decision,'deny');assert.ok(result.reasons.some(r=>r.code==='DUPLICATE_EVENT_VERSION'));
    assert.equal(JSON.stringify(result).includes('PRIVATE_ERROR'),false);
  }
  await new Promise(resolve=>setImmediate(resolve));
});

function runtimeFixture(){
  const at=Date.parse('2026-11-30T08:50:00+08:00'),day='2026-11-30';
  const f={at,day,rows:[],sends:[],time:at,authority:{primary:true,privateReady:true,revision:1,epoch:1}};
  const source=fixture('B01.01'),eventId=hash('investment-assistant:'+day+':premarket'),messageId=hash('isolated-active-reservation');
  Object.assign(source.input.message,{id:messageId,eventId,generatedAt:at,expiresAt:at+60000});
  source.input.context.severity='info';Object.assign(source.input.context.schedule,{at,windowEnd:at+300000});
  for(const row of Object.values(source.records)){row.eventId=eventId;row.observedAt=at-1000;if(row.publishedAt!==undefined)row.publishedAt=at-1000;}
  source.seal();for(const row of Object.values(source.records))if(row.kind!=='fact')row.observedAt=at;
  f.deps={now:()=>f.time,preferences:()=>validateAssistantPreferences({enabled:true}),
    session:()=>({day,minute:530,calendarKnown:true,openDay:true}),authority:()=>({...f.authority}),
    buildReport:()=>({ready:true,text:source.input.message.text,event:{eventId,judgedAt:at,center:'market',kind:'summary',
      authorization:{authorized:true},sourceRefs:[]}}),
    review:(event,context)=>{
      const history=projectRuleDeliveryHistory(f.rows);assert.equal(history.ok,true);
      source.input.context.previousDeliveries=f.omitCatalogHistory?[]:history.rows;
      const result=catalog.evaluatePushRules(source.input,{...source.options,now:context.now,
        verifyReservationContinuation:context.verifyReservationContinuation});
      if(result.decision!=='allow')return {decision:'deny',eventId,reasonCodes:result.reasons.map(r=>r.code)};
      return {decision:'allow',eventId,ruleVersion:'sha256:'+hash(catalog.RULE_SET_VERSION),sourceKind:'repository-rule-catalog',
        category:'B',priority:'P3',expiresAt:at+59000,privacy:'private',reasonCodes:[],reviewDigest:catalog.payloadDigest(source.input),
        ruleSetVersion:catalog.RULE_SET_VERSION,
        sourcePolicy:{schemaVersion:1,messageId,category:'B01',priority:'P3',generatedAt:at,expiresAt:at+59000,eventId,
          eventVersion:1,phase:'first',severity:'info',privateChannel:true,sensitiveKind:'private',bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
        deliveryScope:{schemaVersion:1,userId:source.input.context.userId,accountId:source.input.context.accountId,eventVersion:1,change:'first'}};
    },readLog:()=>f.rows.map(r=>structuredClone(r)),appendLog:row=>{
      assert.equal(nextRecord(f.rows.at(-1),row),true);f.rows.push(structuredClone(row));return true;
    },send:(text,options)=>{f.sends.push({text,options});return true;}};
  f.create=()=>createInvestmentAssistantRuntime(f.deps);f.runtime=f.create();return f;
}
test('original runtime and real catalog continue one local attempt through queued and sending stages',async()=>{
  const f=runtimeFixture(),result=await f.runtime.tick();
  assert.equal(result.dispatched,1,JSON.stringify({result,rows:f.rows}));assert.equal(f.sends.length,1);
  assert.deepEqual(f.rows.map(r=>r.status),['queued','sending']);
  assert.equal(f.sends[0].options.beforeSend().ok,true);
  f.sends[0].options.onReceipt({ok:true,status:'accepted'});
  assert.equal(f.rows.at(-1).status,'gateway-accepted');assert.equal(f.rows.at(-1).receiverConfirmed,false);
  assert.equal(f.sends[0].options.beforeSend().ok,false);
  await f.runtime.tick();assert.equal(f.sends.length,1);
});
test('restart, unknown outcome, authority change and expiry cannot revive an active attempt',async()=>{
  for(const kind of ['restart','unknown','authority','expiry','archive-unavailable','archive-missing','payload-drift','settings-revoked','external-unknown','external-accepted']){
    const f=runtimeFixture();await f.runtime.tick();assert.equal(f.sends.length,1,kind);
    const options=f.sends[0].options;
    if(kind==='restart'){
      await f.create().tick();assert.equal(f.rows.at(-1).status,'unknown');
    }else if(kind==='unknown')options.onReceipt({ok:false,status:'unknown'});
    else if(kind==='authority')f.authority.epoch++;
    else if(kind==='expiry')f.time+=60000;
    else if(kind==='archive-unavailable')f.deps.readLog=()=>{throw Error('private storage failure');};
    else if(kind==='archive-missing')f.deps.readLog=()=>[];
    else if(kind==='settings-revoked')f.deps.preferences=()=>validateAssistantPreferences({enabled:false});
    else if(kind.startsWith('external-')){
      const accepted=kind==='external-accepted';
      f.deps.appendLog({...f.rows.at(-1),sequence:3,status:accepted?'gateway-accepted':'unknown',
        reason:accepted?'gateway-accepted':'transport-unknown',gatewayAccepted:accepted?true:null});
    }
    else f.deps.review=()=>({decision:'deny',eventId:f.rows[0].eventId,reasonCodes:['PAYLOAD_CHANGED']});
    assert.equal(options.beforeSend().ok,false,kind);assert.equal(f.sends.length,1,kind);
  }
});
test('a continuation proof must bind the current payload, account, identity, scope, clock and ledger stage',async()=>{
  const patches=[{schemaVersion:2},{ruleSetVersion:'other-rule-version'},{messageId:hash('other-message')},{eventId:hash('other-event')},
    {eventVersion:2},{userId:'other-user'},{accountId:'other-account'},{payloadDigest:hash('other-body')},
    {reservedStatus:'accepted'},{now:0},{now:Date.parse('2030-01-01')}];
  for(const patch of patches){
    const f=runtimeFixture(),original=f.deps.review;
    f.deps.review=(event,context)=>original(event,{...context,
      verifyReservationContinuation:context.verifyReservationContinuation&&
        (proof=>context.verifyReservationContinuation({...proof,...patch}))});
    const result=await f.runtime.tick();
    assert.equal(result.dispatched,0,JSON.stringify(patch));assert.equal(f.sends.length,0);
    assert.equal(f.rows.at(-1).status,'revoked');
  }
});
test('realistic clock movement during review works, while storage-triggered authority changes block',async()=>{
  const f=runtimeFixture(),read=f.deps.readLog;
  f.deps.readLog=query=>{f.time++;return read(query);};
  const result=await f.runtime.tick();assert.equal(result.dispatched,1);
  assert.equal(f.sends[0].options.beforeSend().ok,true);
  f.deps.readLog=query=>{const rows=read(query);f.authority.epoch++;return rows;};
  assert.equal(f.sends[0].options.beforeSend().ok,false);
});

const {createAssistantSendAuthority}=require('../src/server/assistant-send-authority');
const realAuthority=f=>createAssistantSendAuthority({review:(event,context)=>f.deps.review(event,context),now:()=>f.time});

test('H01 actual runtime reservation survives independent send authority review and grants exactly one capability',async()=>{
  const f=runtimeFixture();await f.runtime.tick();
  const {text,options}=f.sends[0],authority=realAuthority(f);
  const token=authority.issue(text,options);
  assert.ok(token,'the independently re-reviewed original reservation must issue a grant');
  assert.equal(authority.issue(text,options),null);
  assert.equal(realAuthority(f).issue(text,options),null,'another authority cannot claim the same runtime closure');
  const grant=authority.claim(token,text);
  assert.ok(grant);assert.equal(authority.claim(token,text),null);
  assert.equal(grant.beforeSend().ok,true);
  options.onReceipt({ok:true,status:'accepted'});
  assert.equal(grant.beforeSend().ok,false);
  assert.equal(f.rows.at(-1).status,'gateway-accepted');assert.equal(f.rows.at(-1).receiverConfirmed,false);
});
test('H01 caller options or wrapped guard cannot create a trusted reservation continuation',async()=>{
  const f=runtimeFixture();await f.runtime.tick();
  const {text,options}=f.sends[0],authority=realAuthority(f);
  assert.equal(authority.issue(text,{...options,beforeSend:()=>options.beforeSend(),
    verifyReservationContinuation:()=>true}),null);
  assert.equal(authority.issue(text,{...options,beforeSend:()=>({ok:true}),
    verifyReservationContinuation:()=>true}),null);
  assert.ok(authority.issue(text,options));
});
test('H01 independent grant is revoked on terminal unknown and cannot be recreated',async()=>{
  const f=runtimeFixture();await f.runtime.tick();
  const {text,options}=f.sends[0],authority=realAuthority(f),token=authority.issue(text,options);
  assert.ok(token);
  options.onReceipt({ok:false,status:'unknown'});
  assert.equal(authority.claim(token,text),null);
  assert.equal(realAuthority(f).issue(text,options),null);
  assert.equal(f.rows.at(-1).status,'unknown');
  await f.runtime.tick();assert.equal(f.sends.length,1);
});
test('H01 granted queue guard re-reads durable evidence and current authority; revocation never revives',async()=>{
  for(const kind of ['archive','authority','expiry']){
    const f=runtimeFixture();await f.runtime.tick();
    const {text,options}=f.sends[0],authority=realAuthority(f),token=authority.issue(text,options);
    assert.ok(token,kind);const grant=authority.claim(token,text);assert.ok(grant,kind);
    assert.equal(grant.beforeSend().ok,true);
    const read=f.deps.readLog,epoch=f.authority.epoch,time=f.time;
    if(kind==='archive')f.deps.readLog=()=>[];
    else if(kind==='authority')f.authority.epoch++;
    else f.time+=60000;
    assert.equal(grant.beforeSend().ok,false,kind);
    f.deps.readLog=read;f.authority.epoch=epoch;f.time=time;
    assert.equal(grant.beforeSend().ok,false,kind+' revoked grant cannot revive');
  }
});

test('H01 a catalog that omits the current durable reservation cannot treat it as a first send',async()=>{
  const f=runtimeFixture();f.omitCatalogHistory=true;
  const result=await f.runtime.tick();
  assert.equal(result.queued,1);assert.equal(result.dispatched,0);
  assert.equal(f.sends.length,0);
  assert.deepEqual(f.rows.map(row=>row.status),['queued','revoked']);
  assert.equal(f.rows.at(-1).gatewayAccepted,false);
});
test('H01 a waiting local queue cannot send after the rule history loses its active row',async()=>{
  const f=runtimeFixture();await f.runtime.tick();
  const {options}=f.sends[0];assert.equal(options.beforeSend().ok,true);
  f.omitCatalogHistory=true;
  const check=options.beforeSend();
  assert.deepEqual(check,{ok:false,why:'assistant-reservation-recheck-missing'});
  assert.equal(f.rows.at(-1).status,'sending');
  assert.equal(f.rows.at(-1).receiverConfirmed,false);
});
test('H01 independent send authority cannot grant when its own review omits the reservation',async()=>{
  const f=runtimeFixture();await f.runtime.tick();
  const {text,options}=f.sends[0];
  const authority=createAssistantSendAuthority({now:()=>f.time,review:(event,context)=>{
    f.omitCatalogHistory=true;
    try{return f.deps.review(event,context);}finally{f.omitCatalogHistory=false;}
  }});
  assert.equal(options.beforeSend().ok,true);
  assert.equal(authority.issue(text,options),null);
  assert.equal(f.rows.at(-1).status,'sending');
});
test('H01 independent claimed grant permanently revokes when its later review loses the reservation',async()=>{
  const f=runtimeFixture();await f.runtime.tick();
  const {text,options}=f.sends[0];let omit=false;
  const authority=createAssistantSendAuthority({now:()=>f.time,review:(event,context)=>{
    f.omitCatalogHistory=omit;
    try{return f.deps.review(event,context);}finally{f.omitCatalogHistory=false;}
  }});
  const token=authority.issue(text,options);assert.ok(token);
  const grant=authority.claim(token,text);assert.ok(grant);
  assert.equal(grant.beforeSend().ok,true);
  omit=true;assert.equal(grant.beforeSend().ok,false);
  omit=false;assert.equal(grant.beforeSend().ok,false);
  assert.equal(f.rows.at(-1).status,'sending');
});
