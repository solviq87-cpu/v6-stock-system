'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {normalizeRecord,projectRuleDeliveryHistory}=require('../src/server/assistant-dispatch-index');
const {dataset}=require('./helpers/assistant-history-fixture');
const {candidateOpportunityReview,observedPlanPath}=require('../src/core/research-opportunity-review');

const now=Date.parse('2026-11-30T08:50:00+08:00'),code='600000',day='2026-11-30';
function harness(){
  const f={time:now,enabled:true,rows:[],queue:[]};
  const runtime=()=>createInvestmentAssistantRuntime({
    now:()=>f.time,preferences:()=>validateAssistantPreferences({enabled:f.enabled}),
    authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    session:()=>({day,minute:530,calendarKnown:true,openDay:true}),
    buildReport:()=>({ready:true,text:'隔离工作区回执测试',event:{center:'market',kind:'summary',authorization:{authorized:true},sourceRefs:['test-only']}}),
    review:(event,{report})=>{f.reviewHook?.();return {decision:'allow',ruleVersion:'synthetic-only',eventId:event.eventId,category:'B',priority:'P3',
      expiresAt:report.expiresAt,privacy:'private',reasonCodes:['TEST_ONLY']};},
    appendLog:row=>{f.rows.push(structuredClone(row));return true;},
    readLog:({eventId})=>f.rows.filter(row=>row.eventId===eventId).map(row=>structuredClone(row)),
    send:(_text,options)=>{f.queue.push(options);return true;}
  });
  return {...f,get time(){return f.time;},set time(v){f.time=v;},set enabled(v){f.enabled=v;},set reviewHook(v){f.reviewHook=v;},runtime};
}

test('once a queued announcement observes revocation the same dispatch cannot revive',async()=>{
  const f=harness(),runtime=f.runtime();await runtime.tick();
  const opts=f.queue[0];assert.equal(opts.beforeSend().ok,true);
  f.enabled=false;
  const blocked=opts.beforeSend();assert.equal(blocked.ok,false);
  f.enabled=true;assert.deepEqual(opts.beforeSend(),blocked);
  opts.onReceipt({ok:false,localReview:blocked});
  assert.equal(f.rows.at(-1).status,'revoked');
  await f.runtime().tick();assert.equal(f.queue.length,1);
});
test('contradictory or unbound receipts never certify gateway acceptance, even across restart',async()=>{
  for(const receipt of [
    {ok:true},{ok:true,status:'accepted',notSent:true},{ok:true,status:'accepted',gatewayAccepted:false},
    {ok:true,status:'accepted',eventId:'a'.repeat(64)},{ok:true,status:'accepted',messageId:'b'.repeat(64)},
    {ok:false,status:'rejected',gatewayAccepted:true}
  ]){
    const f=harness();await f.runtime().tick();
    f.queue[0].onReceipt(receipt);
    assert.equal(f.rows.at(-1).status,'unknown',JSON.stringify(receipt));
    assert.equal(f.rows.at(-1).gatewayAccepted,null);assert.equal(f.rows.at(-1).receiverConfirmed,false);
    await f.runtime().tick();assert.equal(f.queue.length,1);
  }
});
test('reported acceptance after a recorded pre-send denial is unresolved; delayed genuine ACK remains valid',async()=>{
  const denied=harness();await denied.runtime().tick();denied.enabled=false;
  const opts=denied.queue[0];assert.equal(opts.beforeSend().ok,false);
  opts.onReceipt({ok:true,status:'accepted',msg:'ok'});
  assert.equal(denied.rows.at(-1).status,'unknown');
  const good=harness();await good.runtime().tick();
  good.time=good.queue[0].expiresAt+1000;
  good.queue[0].onReceipt({ok:true,status:'accepted',eventId:good.rows[0].eventId,messageId:good.rows[0].messageId});
  assert.equal(good.rows.at(-1).status,'gateway-accepted');
  assert.equal(good.rows.at(-1).receiverConfirmed,false);
});
test('restart refuses competing identities for the same dispatch sequence',async()=>{
  const f=harness();await f.runtime().tick();
  f.rows.push({...structuredClone(f.rows.at(-1)),sourceRefs:['a'.repeat(64)]});
  const r=await f.runtime().preview();
  assert.equal(r.reports[0].reason,'history-unavailable');assert.equal(f.queue.length,1);
});
test('recorded authorizations cannot start sending at expiry; impossible standalone sequences remain unknown',()=>{
  const {all}=dataset(2),[queued,sending,accepted]=all.slice(3,6);
  assert.equal(accepted.status,'gateway-accepted');
  for(const invalid of [{...queued,at:queued.expiresAt},{...sending,at:sending.expiresAt},{...sending,sequence:4},
    {...accepted,sequence:2},{...accepted,sequence:99}]){
    assert.equal(normalizeRecord(invalid),null);assert.equal(projectRuleDeliveryHistory([invalid]).ok,false);
  }
  assert.ok(normalizeRecord({...accepted,at:accepted.expiresAt+5}));
});
test('opportunity review rejects wrong request day, source identity, synthetic lineage and unavailable receipt',()=>{
  const t=Date.parse(day+'T10:01:01+08:00'),source='eastmoney-clist';
  const row={code,source,requestDate:day,quoteDate:day,quoteAt:t-1000,observedLatestPrice:12,quoteTimeStatus:'recent-source-unverified',canTrade:false};
  const review=(r,date=day)=>candidateOpportunityReview({code,finalScore:93},{code,riskStatus:'research-only',evidenceReady:true},
    {date,source:r.source,usable:true,items:[r]},t);
  assert.equal(review(row).quoteStatus,'recent-source-unverified');
  for(const [r,date] of [[{...row,requestDate:'2026-11-27'},'2026-11-27'],[{...row,symbol:'000001'},day],
    [{...row,source:'simulated-quote'},day],[{...row,modelGenerated:true},day],[{...row,receivedAt:t+1},day],[{...row,quoteAgeMs:1001},day],[{...row,validUntil:t},day]]){
    const result=review(r,date);assert.equal(result.quote,null);assert.equal(result.canTrade,false);
  }
});
test('later price samples do not reactivate a previously invalidated frozen scenario',()=>{
  const t=now+3600000,plan={id:'p',code,frozenAt:new Date(t-1000).toISOString(),entryMin:10,entryMax:11,stop:9,target:13};
  const rows=[8,12,10.5].map((price,i)=>({code,day,price,planId:'p',source:'research-feed',quoteAt:t+i*1000,
    receivedAt:t+i*1000+1,observedAt:t+i*1000+2,fingerprint:String(i).padStart(64,'0')}));
  const review=observedPlanPath(plan,rows,{day,cutoff:t+3000});
  assert.equal(review.firstStop.price,8);assert.equal(review.firstReturn.price,10.5);
  assert.equal(review.invalidated,true);assert.ok(review.scenarios.every(s=>s.observed===null));assert.equal(review.canTrade,false);
});

test('a queued guard cannot authorize dispatch if the policy read crosses the frozen deadline',async()=>{
  const f=harness();await f.runtime().tick();
  const options=f.queue[0];
  f.reviewHook=()=>{f.time=options.expiresAt;};
  const check=options.beforeSend();
  assert.deepEqual(check,{ok:false,why:'assistant-message-expired'});
  options.onReceipt({ok:false,localReview:check});
  assert.equal(f.rows.at(-1).status,'expired');assert.equal(f.rows.at(-1).gatewayAccepted,false);
});
