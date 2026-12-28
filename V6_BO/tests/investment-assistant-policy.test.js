'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createAssistantPolicyBridge,RULE_FILES}=require('../src/server/investment-assistant-policy');
// Isolated sample rule contract only. These fixtures do not implement A/B/C
// admission, inspect live market data, contact Feishu or prove phone receipt.
const NOW=Date.parse('2026-11-30T00:50:00Z'),EVENT='e'.repeat(64),MESSAGE='b'.repeat(64);
const FIELDS=['schemaVersion','messageId','category','priority','generatedAt','expiresAt','eventId',
  'eventVersion','phase','severity','privateChannel','sensitiveKind','bypassOrdinaryQuota','urgent','purpose'];
function fixture(){
  const calls=[],state={fingerprint:'a'.repeat(64),ruleVersion:'isolated-fixture-v1'};
  const event={eventId:EVENT,center:'market',judgedAt:NOW-1000};
  const marker={source:'existing-memory'},config={pushDailyMsgs:15,pushCooldownMin:30};
  const context={now:NOW,eventId:EVENT,text:'隔离样例：已有研究摘要',report:{expiresAt:NOW+300000},
    sendOptions:{marker,private:false,public:true,pushPolicy:{eventId:'wrong'},sensitiveKind:'otp'}};
  const delivery={ok:true,text:context.text,canRecommend:false,referenceMarker:marker};
  const loaded={sourceKind:'isolated-fixture',admission:{
    preparePushPolicy(text,options,review,now){
      calls.push({method:'prepare',text,options,review,now});
      const policy={schemaVersion:1,messageId:MESSAGE,category:'B01',priority:'P2',generatedAt:options.pushPolicy.generatedAt,
        expiresAt:options.pushPolicy.expiresAt,eventId:options.pushPolicy.eventId,eventVersion:null,
        phase:'first',severity:'info',privateChannel:true,sensitiveKind:options.sensitiveKind,
        bypassOrdinaryQuota:false,urgent:false,purpose:'assistant-summary'};
      state.policy=Object.assign(policy,state.policyPatch||{});
      return state.prepare?state.prepare(state.policy):{ok:true,policy:state.policy};
    },
    reviewPushPolicy(policy,current,now){calls.push({method:'review',policy,current,now});return state.judge?state.judge(policy):{ok:true};}
  },content:{reviewPushContent(text,options){calls.push({method:'content',text,options});return state.content?state.content(text):{ok:true,text};}}};
  const deps={loadRules(){calls.push({method:'load'});if(state.error)throw state.error;
      return state.loaded!==undefined?state.loaded:{...loaded,ruleVersion:state.ruleVersion,fingerprint:state.fingerprint};},
    config(){calls.push({method:'config'});return state.config?state.config():config;},
    deliveryReview(text,options,now){calls.push({method:'delivery',text,options,now});return state.delivery?state.delivery():delivery;}};
  const bridge=createAssistantPolicyBridge(deps);
  return {bridge,state,calls,event,context,config,marker,delivery,loaded,deps,review:()=>bridge.review(event,context)};
}
function blocked(result){assert.notEqual(result.decision,'allow');assert.equal(result.receiverConfirmed,false);assert.equal(result.gatewayAccepted,false);}

test('a reviewed sample preserves original arguments while returning only immutable source-policy scalars',()=>{
  const f=fixture();f.state.policyPatch={opaque:{webhook:'isolated-sensitive-placeholder'},extra:'ignored'};
  const original=structuredClone({event:f.event,context:f.context,config:f.config}),result=f.review();
  assert.equal(result.decision,'allow');assert.equal(result.category,'B');assert.equal(result.categoryCode,'B01');
  assert.equal(result.ruleVersion,'isolated-fixture-v1');assert.equal(result.sourceMessageId,MESSAGE);
  assert.equal(result.receiverConfirmed,false);assert.equal(result.gatewayAccepted,false);
  assert.deepEqual(Object.keys(result.sourcePolicy).sort(),FIELDS.slice().sort());
  assert.equal(JSON.stringify(result).includes('isolated-sensitive-placeholder'),false);
  assert.equal(Object.isFrozen(result.sourcePolicy),true);
  const delivery=f.calls.find(call=>call.method==='delivery'),prepare=f.calls.find(call=>call.method==='prepare');
  const review=f.calls.find(call=>call.method==='review'),content=f.calls.find(call=>call.method==='content');
  assert.equal(delivery.options,prepare.options);assert.equal(prepare.review,f.delivery);
  assert.equal(prepare.options.marker,f.marker);assert.equal(review.policy,f.state.policy);assert.equal(review.current,f.config);
  assert.equal(prepare.options.private,true);assert.equal(prepare.options.public,false);
  assert.equal(prepare.options.sensitiveKind,'private');assert.equal(prepare.options.pushPolicy.eventId,EVENT);
  assert.equal(prepare.options.pushPolicy.generatedAt,f.event.judgedAt);
  assert.deepEqual(content.options,{privateChannel:true,sensitiveKind:'private',allowOtp:false});
  assert.deepEqual({event:f.event,context:f.context,config:f.config},original);
});

test('missing, unreadable and invalid rule loaders fail closed without calling original review or content',()=>{
  for(const code of ['ENOENT','MODULE_NOT_FOUND','EACCES','RULE_READ_FAILED']){
    const f=fixture();f.state.error=Object.assign(Error('sensitive internal error'),{code});
    const status=f.bridge.status();assert.equal(status.available,false);assert.deepEqual(status.sourceFiles,RULE_FILES);
    assert.equal(status.reason,['ENOENT','MODULE_NOT_FOUND'].includes(code)?'RULE_MODULE_MISSING':code);
    const result=f.review();blocked(result);assert.equal(JSON.stringify(result).includes('sensitive internal error'),false);
    assert.equal(f.calls.some(call=>call.method==='delivery'),false);
  }
  for(const loaded of [null,{},Promise.resolve({}),{admission:{},content:{}},
    {admission:{preparePushPolicy(){},reviewPushPolicy(){}},content:{reviewPushContent(){}},ruleVersion:'bad version',fingerprint:'a'.repeat(64)}]){
    const f=fixture();f.state.loaded=loaded;blocked(f.review());assert.equal(f.bridge.status().available,false);
  }
});

test('rule exceptions and rejected, ambiguous or asynchronous stage results never authorize a message',()=>{
  for(const stage of ['delivery','prepare','judge','content']){
    for(const response of [null,{},true,{ok:'true'},{ok:false,reason:'SAMPLE_DENY'},Promise.resolve({ok:true})]){
      const f=fixture();f.state[stage]=()=>response;blocked(f.review());
    }
    const f=fixture();f.state[stage]=()=>{throw Error('secret callback detail');};
    const result=f.review();blocked(result);assert.equal(JSON.stringify(result).includes('secret callback detail'),false);
  }
  const f=fixture();const missing=createAssistantPolicyBridge({...f.deps,deliveryReview:undefined});
  const result=missing.review(f.event,f.context);blocked(result);assert.deepEqual(result.reasonCodes,['ORIGINAL_DELIVERY_REVIEW_MISSING']);
});

test('unknown or asynchronous original configuration cannot be treated as approved review input',()=>{
  for(const value of [null,undefined,[],Promise.resolve({})]){
    const f=fixture();f.state.config=()=>value;blocked(f.review());
    assert.equal(f.calls.some(call=>call.method==='review'),false);
  }
});

test('expired, invalid, conflicting and future event context is blocked before rules run',()=>{
  const changes=[f=>f.context.now=NaN,f=>f.context.now=''+NOW,f=>f.context.report.expiresAt=NOW,
    f=>f.context.report.expiresAt=NOW-1,f=>f.context.eventId='bad',f=>f.context.text='',
    f=>f.event.eventId='c'.repeat(64),f=>f.event.judgedAt=NOW+1,f=>f.event.judgedAt='unknown'];
  for(const change of changes){const f=fixture();change(f);blocked(f.review());assert.equal(f.calls.length,0);}
});

test('every original source-policy scalar must match the reviewed private event contract',()=>{
  const patches=[{schemaVersion:2},{messageId:'bad'},{messageId:undefined},{category:'C01'},{category:'B1'},
    {priority:'P4'},{eventId:'c'.repeat(64)},{privateChannel:false},{generatedAt:NOW+1},{generatedAt:0},
    {expiresAt:NOW},{expiresAt:NOW+300001},{eventVersion:{}},{phase:'unsafe text'},
    {severity:'severe'},{sensitiveKind:{}},{bypassOrdinaryQuota:'false'},{urgent:undefined},{purpose:''}];
  for(const policyPatch of patches){
    const f=fixture();f.state.policyPatch=policyPatch;blocked(f.review());
    assert.equal(f.calls.some(call=>call.method==='review'),false,JSON.stringify(policyPatch));
  }
});

test('content sanitization may not silently change the text approved for preview and send',()=>{
  for(const response of [{ok:true,text:'替换后的文本'},{ok:true},{ok:true,text:42},{ok:false,text:'denied'}]){
    const f=fixture();f.state.content=()=>response;blocked(f.review());
  }
  const f=fixture();f.event.center='portfolio';assert.equal(f.review().decision,'allow');
  assert.equal(f.calls.find(call=>call.method==='content').options.sensitiveKind,'holdings');
});

test('original quote or delivery downgrades must not replace the body approved by preview',()=>{
  for(const text of [undefined,null,42,'降级后的观察文本']){
    const f=fixture();f.state.delivery=()=>({ok:true,text,canRecommend:false});
    const result=f.review();blocked(result);assert.deepEqual(result.reasonCodes,['ORIGINAL_DELIVERY_TEXT_CHANGED']);
    assert.equal(f.calls.some(call=>call.method==='prepare'),false);
  }
});

test('rejected asynchronous rule/config results are denied without unhandled rejection side effects',async()=>{
  for(const stage of ['delivery','prepare','judge','content','config']){
    const f=fixture();f.state[stage]=()=>Promise.reject(Error('isolated async rejection'));
    blocked(f.review());
  }
  const f=fixture();f.state.loaded=Promise.reject(Error('isolated loader rejection'));blocked(f.review());
  await new Promise(resolve=>setImmediate(resolve));
});

test('changed rule bytes or rule version revoke the pinned process until a fresh bridge is created',()=>{
  for(const key of ['fingerprint','ruleVersion']){
    const f=fixture();assert.equal(f.review().decision,'allow');
    f.state[key]=key==='fingerprint'?'d'.repeat(64):'isolated-fixture-v2';
    const count=f.calls.filter(call=>call.method==='prepare').length,result=f.review();blocked(result);
    assert.deepEqual(result.reasonCodes,['RULE_VERSION_CHANGED_RESTART_REQUIRED']);
    assert.equal(f.calls.filter(call=>call.method==='prepare').length,count);
    assert.equal(f.bridge.status().available,false);
    const restarted=createAssistantPolicyBridge(f.deps);assert.equal(restarted.review(f.event,f.context).decision,'allow');
  }
});

test('source files changing between fingerprint and require are rejected by the real loader contract',()=>{
  const f=fixture(),filename=require.resolve('../src/server/investment-assistant-policy');
  const script=fs.readFileSync(filename,'utf8'),isolated={exports:{}};let reads=0;
  const localRequire=name=>name==='node:fs'?{
    existsSync:file=>/[\\/]push-admission-policy\.js$/.test(file)||/[\\/]push-content-safety\.js$/.test(file),
    readFileSync:()=>Buffer.from(++reads<=2?'isolated-before':'isolated-after')}
    :/[\\/]push-admission-policy\.js$/.test(name)?f.loaded.admission
    :/[\\/]push-content-safety\.js$/.test(name)?f.loaded.content
    :name==='../core/a-share-calendar'?require('../src/core/a-share-calendar'):require(name);
  vm.runInNewContext('(function(require,module,exports,__dirname){'+script+'\n})',
    {Buffer,Promise},{filename})(localRequire,isolated,isolated.exports,'/isolated-rule-fixture');
  const bridge=isolated.exports.createAssistantPolicyBridge();
  const status=bridge.status();assert.equal(status.available,false);
  assert.equal(status.reason,'RULE_VERSION_CHANGED_RESTART_REQUIRED');assert.equal(reads,4);
});

test('review callbacks cannot change the validated policy or mutate an already returned decision',()=>{
  const f=fixture();f.state.judge=policy=>{policy.privateChannel=false;return {ok:true};};
  blocked(f.review());
  const g=fixture(),result=g.review();assert.equal(result.decision,'allow');
  g.state.policy.messageId='c'.repeat(64);g.state.policy.priority='P0';
  assert.equal(result.sourceMessageId,MESSAGE);assert.equal(result.sourcePolicy.messageId,MESSAGE);
  assert.equal(result.sourcePolicy.priority,'P2');
});

test('legacy review cannot extend an explicit original event expiration or swap its revision',()=>{
  for(const expiresAt of [NOW-1,NOW,NOW+1000,null,'invalid']){
    const f=fixture();f.event.expiresAt=expiresAt;
    assert.equal(f.review().decision,'deny');assert.equal(f.calls.length,0);
  }
  const f=fixture();f.event.eventVersion=2;
  blocked(f.review());
  f.state.policyPatch={eventVersion:2};
  assert.equal(f.review().decision,'allow');
});
