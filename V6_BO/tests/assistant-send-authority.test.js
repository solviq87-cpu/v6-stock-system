'use strict';

// The original pushAll and message gate execute against a controlled policy
// provider and transport. These are engineering counterexamples, not a rule
// owner's approval, a real gateway result or a receiving-device receipt.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createAssistantSendAuthority}=require('../src/server/assistant-send-authority');
const source=fs.readFileSync(process.env.FAYO_ASSISTANT_SEND_SERVER||require.resolve('../server'),'utf8');
const NOW=Date.parse('2026-11-30T10:00:00+08:00'),eventId='a'.repeat(64),messageId='b'.repeat(64);
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a);return source.slice(a,b);}
function fixture(priority='P0'){
  const f={time:NOW,decision:'allow',quiet:false,ready:true,replica:false,current:true,reviews:0,calls:[],logs:[]};
  f.text='隔离严重故障\n这是受控工程样例。';
  f.policy={decision:'allow',ruleVersion:'isolated-rule-v1',eventId,category:'A',priority,expiresAt:NOW+60000,
    privacy:'private',reasonCodes:[],sourcePolicy:{schemaVersion:1,messageId,category:'A08',priority,
      generatedAt:NOW,expiresAt:NOW+60000,eventId,eventVersion:1,phase:'first',severity:'critical',
      privateChannel:true,sensitiveKind:'private',bypassOrdinaryQuota:priority==='P0',urgent:priority==='P0',purpose:'system_alert'}};
  f.options={private:true,eventId,assistantEventId:eventId,assistantEvent:{eventId,judgedAt:NOW,center:'operations'},
    assistantReport:{key:'premarket',day:'2026-11-30',dueAt:NOW,expiresAt:NOW+60000},
    assistantPolicy:structuredClone(f.policy),expiresAt:NOW+60000,beforeSend:()=>({ok:f.current})};
  f.review=(event,context)=>{f.reviews++;f.reviewContext=context;f.onReview?.();return {...structuredClone(f.policy),decision:f.decision};};
  f.authority=createAssistantSendAuthority({review:f.review,now:()=>f.time});
  f.issue=()=>f.authority.issue(f.text,f.options);
  f.claim=token=>f.authority.claim(token,f.text);
  class Clock extends Date{static now(){return f.time;}}
  const dependencies={Date:Clock,prepareRecommendationDelivery:text=>({ok:true,text,canRecommend:false}),
    redactSecrets:text=>text,extractStockCodes:()=>[],inManualPush:()=>false,isReplica:()=>f.replica,
    investmentAssistantSendAuthority:f.authority,pushLog:(...args)=>f.logs.push(args),
    inQuietHours:()=>f.quiet,quietWindow:()=>({start:'23:00',end:'08:00'}),_hhmm:()=>0,
    console:{log(){},error(){}},sseSendEdit(){},sseSend:()=>assert.fail('private message reached public SSE'),
    privReady:()=>f.ready,feishuSecMask:()=>'(isolated)',govReleaseAll(){},modDayRelease(){},
    feishuSendPrivate:(text,options)=>{
      f.calls.push({text,options});return new Promise(resolve=>{f.settle=resolve;});
    },todayStr:()=> '20261130',_govCfg:()=>15,envCold:()=>false,
    process:{env:{}},require,sendResultUnknown:()=>true};
  f.original=new Function(...Object.keys(dependencies),
    'let _pushLast={};\n'+section('const MSG_CAP = ','// ⛔⛔ 返回值语义')+'\n'+fn('pushAll')+
    '\nreturn {pushAll,MSG_STAT,last:()=>_pushLast};')(...Object.values(dependencies));
  f.original.MSG_STAT.day='20261130';f.original.MSG_STAT.total=15;f.original.MSG_STAT.by={'其它':1};
  f.push=(token,patch={},force=false)=>f.original.pushAll(f.text,force,{...f.options,assistantAdmission:token,...patch});
  return f;
}

test('an approved P0 reaches the original private sender with ordinary quota exhausted and quiet hours active',()=>{
  const f=fixture();f.quiet=true;const before=JSON.stringify(f.original.MSG_STAT);
  assert.equal(f.push(f.issue()),true);assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].options.priority,'P0');assert.equal(f.calls[0].options.manual,false);
  assert.equal(f.calls[0].options.beforeSend().ok,true);
  assert.equal(JSON.stringify(f.original.MSG_STAT),before,'P0 neither reserves nor releases ordinary quota');
  assert.ok(f.reviews>=4,'admission and actual queue guard both re-evaluate the same rules');
});

test('P1 P2 P3 continue to obey ordinary quota even with caller supplied manual force and urgent flags',()=>{
  for(const priority of ['P1','P2','P3']){
    const f=fixture(priority);
    f.push(f.issue(),{manual:true,priority:'P0',urgent:true,bypassOrdinaryQuota:true},true);
    assert.equal(f.calls.length,0,priority);assert.match(f.original.last().why,/条数闸门/);
  }
});

test('P1 cannot bypass quiet hours through force or manual and releases its unused ordinary reservation',()=>{
  const f=fixture('P1');f.quiet=true;f.original.MSG_STAT.total=0;f.original.MSG_STAT.by={};
  assert.equal(f.push(f.issue(),{manual:true,priority:'P0'},true),false);
  assert.equal(f.calls.length,0);assert.equal(f.original.MSG_STAT.total,0);
  assert.match(f.original.last().why,/夜间静默/);
});

test('fabricated, serialized, replayed or other-authority capabilities never acquire quota exemption',()=>{
  const f=fixture(),other=fixture(),token=f.issue();
  for(const forged of [null,{},JSON.parse(JSON.stringify(token)),other.issue(),{priority:'P0',bypassOrdinaryQuota:true}]){
    assert.equal(f.push(forged,{manual:true,priority:'P0'},true),false);
  }
  assert.equal(f.calls.length,0);assert.equal(f.push(token),true);assert.equal(f.push(token),false);
  assert.equal(f.calls.length,1);
});

test('an issued capability is bound to exact original content and cannot be repurposed',()=>{
  const f=fixture(),token=f.issue();
  assert.equal(f.authority.claim(token,f.text+' changed'),null);
  assert.equal(f.claim(token),null,'failed claim is consumed');
});

test('a valid private capability cannot be redirected to a public route or a different event',()=>{
  const f=fixture();assert.equal(f.push(f.issue(),{private:false,public:true}),false);
  assert.equal(f.calls.length,0);
  const g=fixture();assert.equal(g.push(g.issue(),{assistantEventId:'c'.repeat(64)}),false);
  assert.equal(g.calls.length,0);
});

test('P0 labels without a current approving review or with altered source policy cannot issue a capability',()=>{
  for(const decision of ['deny','unknown']){const f=fixture();f.decision=decision;assert.equal(f.issue(),null);}
  const f=fixture();f.policy.priority='P1';f.policy.sourcePolicy.priority='P1';assert.equal(f.issue(),null);
  const g=fixture();g.options.assistantPolicy.sourcePolicy.bypassOrdinaryQuota=false;assert.equal(g.issue(),null);
  const h=fixture();h.policy.sourcePolicy.urgent=false;h.options.assistantPolicy.sourcePolicy.urgent=false;
  assert.equal(h.claim(h.issue()).bypassOrdinaryQuota,false);
});

test('revocation, changed rule version, changed ownership and expiry while queued block transport recheck',()=>{
  for(const mutate of [f=>{f.current=false;},f=>{f.decision='deny';},
    f=>{f.policy.ruleVersion='isolated-rule-v2';},f=>{f.time=NOW+60000;},
    f=>{f.policy.deliveryScope={schemaVersion:1,userId:'different-user',accountId:null,eventVersion:1,change:'first'};}]){
    const f=fixture(),grant=f.claim(f.issue());assert.equal(grant.ok,true);mutate(f);
    assert.equal(grant.beforeSend().ok,false);
    f.current=true;f.decision='allow';f.time=NOW;f.policy.ruleVersion='isolated-rule-v1';delete f.policy.deliveryScope;
    assert.equal(grant.beforeSend().ok,false,'a revoked capability never revives');
  }
});

test('unknown receipt settlement guard and clock rollback cannot authorize another attempt',()=>{
  const f=fixture(),grant=f.claim(f.issue());f.current=false;
  assert.equal(grant.beforeSend().ok,false);
  const g=fixture(),other=g.claim(g.issue());g.time=NOW+500;assert.equal(other.beforeSend().ok,true);
  g.time=NOW+100;assert.equal(other.beforeSend().ok,false);
});

test('expiry during the existing guard or synchronous policy evaluation is rejected at the later real clock',()=>{
  const f=fixture();f.options.beforeSend=()=>{f.time=NOW+60000;return {ok:true};};
  assert.equal(f.issue(),null);assert.equal(f.reviews,0);
  const g=fixture();g.onReview=()=>{g.time=NOW+60000;};assert.equal(g.issue(),null);
});

test('missing identity report private route or asynchronous original guards fail closed',async()=>{
  for(const patch of [{assistantReport:null},{assistantReport:{}},{private:false},{public:true},
    {assistantEventId:'c'.repeat(64)},{expiresAt:NOW},{beforeSend:()=>Promise.reject(Error('isolated rejection'))}]){
    const f=fixture();Object.assign(f.options,patch);assert.equal(f.issue(),null);
  }
  await new Promise(resolve=>setImmediate(resolve));
});

test('primary role and private-channel readiness remain effective for approved P0',()=>{
  const f=fixture();f.replica=true;f.push(f.issue(),{manual:true},true);assert.equal(f.calls.length,0);
  const g=fixture();g.ready=false;assert.equal(g.push(g.issue()),false);assert.equal(g.calls.length,0);
});
