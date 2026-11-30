'use strict';

// RECOVERY SUBSET: a new assembly of 21 complete original test bodies from
// visible historical reads/patches. This is not the original full 25/26-test file.
const test=require('node:test'),assert=require('node:assert/strict');
const {createInvestmentAssistantRuntime,normalizeAssistantDispatchPolicy,normalizeAssistantDispatchSourceRefs}=require('../src/server/investment-assistant-runtime');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {createQueue}=require('../feishuq');
const at=s=>Date.parse(s+'+08:00');

// Explicit isolated fixtures: the policy and gateway below are test evidence,
// never production A/B/C approval or proof that a real phone received anything.
function fixture(overrides={}){
  const f={time:at('2026-11-30T08:50:00'),prefs:validateAssistantPreferences({enabled:true}),
    auth:{primary:true,privateReady:true,revision:1,epoch:1},rows:[],writes:[],sends:[],builds:0,reviews:0};
  f.deps={
    now:()=>f.time,preferences:()=>f.prefs,authority:()=>({...f.auth}),
    session:now=>{const d=new Date(now+8*3600000);return {day:d.toISOString().slice(0,10),minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay:true,calendarKnown:true};},
    buildReport:()=>{f.builds++;return {ready:true,text:'市场观察：测试夹具，无投资建议。',
      event:{center:'market',kind:'summary',authorization:{authorized:true},sourceRefs:['fixture-source']}};},
    review:(event,{now,report})=>{f.reviews++;return {decision:'allow',ruleVersion:'fixture-not-production-v1',
      eventId:event.eventId,category:'B',priority:'P2',expiresAt:report.expiresAt,privacy:'private',reasonCodes:['FIXTURE_ONLY']};},
    readLog:({day,eventId})=>f.rows.filter(row=>row.day===day&&row.eventId===eventId).map(row=>structuredClone(row)),
    appendLog:row=>{f.writes.push(structuredClone(row));f.rows.push(structuredClone(row));return true;},
    send:(text,opts)=>{f.sends.push({text,opts});return true;},
    ...overrides
  };
  f.create=()=>createInvestmentAssistantRuntime(f.deps);
  f.runtime=f.create();return f;
}
const microtasks=async()=>{await Promise.resolve();await Promise.resolve();};
function originalWaitingQueue(f){
  const waits=[];let transports=0;
  const queue=createQueue((_text,done)=>{transports++;done(true,'ok');},{now:()=>f.time,minGap:0,
    sleep:(_delay,callback)=>waits.push(callback),setTimer:()=>1,clearTimer:()=>{}});
  f.deps.send=(text,opts)=>{
    f.sends.push({text,opts});let localReview;
    queue.send(text,(ok,msg)=>opts.onReceipt({ok,msg,...(localReview?{localReview}:{})}),{beforeSend(){
      const checked=opts.beforeSend();if(checked?.ok!==true)localReview=checked;return checked;
    }});
    return true;
  };
  return {dispatch:()=>waits.shift()(),transports:()=>transports};
}

test('preview applies the same real report and policy hooks but never writes or sends',async()=>{
  const f=fixture(),view=await f.runtime.preview();
  assert.equal(view.readOnly,true);assert.equal(view.canTrade,false);
  assert.equal(view.reports[0].status,'approved');assert.match(view.reports[0].text,/测试夹具/);
  assert.equal(view.reports[0].policy.ruleVersion,'fixture-not-production-v1');
  assert.equal(f.builds,1);assert.equal(f.reviews,1);assert.equal(f.writes.length,0);assert.equal(f.sends.length,0);
});

test('a rules-approved preview does not claim dispatch availability without the original private authority',async()=>{
  const f=fixture();f.auth.privateReady=false;
  const view=await f.runtime.preview();assert.equal(view.readOnly,true);assert.equal(view.requiresDispatchReview,true);
  assert.equal(view.authorityReady,false);assert.equal(view.reports[0].policyApproved,true);
  assert.equal(view.reports[0].dispatchEligible,false);assert.equal(f.sends.length,0);assert.equal(f.rows.length,0);
});

test('structured source references retain original instants and types without storing private source labels',async()=>{
  const f=fixture(),build=f.deps.buildReport;
  const ref={kind:'market',source:'original-private-source-reference',sourceAt:f.time-2000,
    receivedAt:f.time-1000,tradeDate:'2026-11-30'};
  f.deps.buildReport=(...args)=>{const value=build(...args);value.event.sourceRefs=[ref];return value;};
  await f.runtime.tick();assert.equal(f.sends.length,1);
  const saved=f.rows[0].sourceRefs[0];assert.equal(saved.kind,'market');assert.match(saved.sourceId,/^[a-f0-9]{64}$/);
  assert.equal(saved.sourceAt,ref.sourceAt);assert.equal(saved.receivedAt,ref.receivedAt);assert.equal(saved.tradeDate,ref.tradeDate);
  assert.equal(JSON.stringify(f.rows).includes(ref.source),false);
  assert.deepEqual(normalizeAssistantDispatchSourceRefs(f.rows[0].sourceRefs,f.rows[0].createdAt),f.rows[0].sourceRefs);
  assert.deepEqual(normalizeAssistantDispatchPolicy(f.rows[0].policy,f.rows[0].eventId,f.rows[0].createdAt),f.rows[0].policy);
  const restarted=f.create();await restarted.tick();assert.equal(f.sends.length,1);
});

test('bad or conflicting source structures block both preview and enqueue without silently dropping evidence',async()=>{
  const f=fixture(),valid={kind:'market',source:'original-market',sourceAt:f.time-2000,receivedAt:f.time-1000,tradeDate:'2026-11-30'};
  for(const ref of [{...valid,unknown:'secret'},{...valid,sourceAt:f.time+1},{...valid,receivedAt:f.time+1},
    {...valid,tradeDate:'2026-11-29'},{...valid,kind:'private-extension'},{...valid,source:''}]){
    const g=fixture(),build=g.deps.buildReport;
    g.deps.buildReport=(...args)=>{const value=build(...args);value.event.sourceRefs=[ref];return value;};
    const view=await g.runtime.preview();assert.equal(view.reports[0].status,'blocked');
    await g.runtime.tick();assert.equal(g.sends.length,0);assert.equal(g.rows.length,0);
  }
  assert.equal(normalizeAssistantDispatchSourceRefs(new Array(65).fill('source'),f.time),null);
});

test('rejected async policy and persistence implementations fail closed without process-level rejection',async()=>{
  const policy=fixture({review:()=>Promise.reject(Error('isolated invalid async policy'))});
  await policy.runtime.tick();assert.equal(policy.sends.length,0);
  const write=fixture({appendLog:()=>Promise.reject(Error('isolated invalid async persistence'))});
  await write.runtime.tick();assert.equal(write.sends.length,0);
  await new Promise(resolve=>setImmediate(resolve));
});

test('queued and sending records are durable before the original sender is invoked',async()=>{
  const f=fixture();
  f.deps.send=(text,opts)=>{
    assert.deepEqual(f.rows.map(row=>row.status),['queued','sending']);
    assert.equal(opts.beforeSend().ok,true);f.sends.push({text,opts});return true;
  };
  const result=await f.runtime.tick();
  assert.equal(result.queued,1);assert.equal(result.dispatched,1);assert.equal(f.sends.length,1);
  const {opts}=f.sends[0];assert.equal(opts.private,true);
  assert.equal(opts.assistantEventId,f.rows[0].eventId);assert.match(opts.eventId,/^[a-f0-9]{64}$/);
  assert.equal(f.rows[0].policy.ruleVersion,opts.assistantPolicy.ruleVersion);
  assert.equal(f.rows[0].messageId,f.rows[1].messageId);assert.equal(f.rows[1].sequence,2);
  assert.equal(f.rows[0].receiverConfirmed,false);assert.equal(f.rows[0].gatewayAccepted,null);
  assert.ok(f.rows[0].sourceRefs.every(value=>/^[a-f0-9]{64}$/.test(value)));
  assert.ok(!JSON.stringify(f.rows).includes('市场观察'));assert.ok(!JSON.stringify(f.rows).includes('fixture-source'));
});

test('normal in-process ticks never replay an accepted or still pending scheduled report',async()=>{
  const f=fixture();await f.runtime.tick();await f.runtime.tick();
  assert.equal(f.sends.length,1);assert.equal(f.builds,1);assert.equal(f.rows.at(-1).status,'sending');
  f.sends[0].opts.onReceipt({ok:true,msg:'ok'});
  assert.equal(f.rows.at(-1).status,'gateway-accepted');assert.equal(f.rows.at(-1).gatewayAccepted,true);
  assert.equal(f.rows.at(-1).receiverConfirmed,false);
  await f.runtime.tick();assert.equal(f.sends.length,1);
});

test('timeout and ambiguous receipts remain unknown through restart without automatic resend',async()=>{
  for(const receipt of [{ok:false,status:'unknown',msg:'timeout'},
    {ok:true,status:'accepted',msg:'送达结果未知'}, {ok:false,msg:'network error'}]){
    const f=fixture();await f.runtime.tick();f.sends[0].opts.onReceipt(receipt);
    assert.equal(f.rows.at(-1).status,'unknown');assert.equal(f.rows.at(-1).gatewayAccepted,null);
    const restarted=f.create();await restarted.tick();assert.equal(f.sends.length,1);
    assert.equal(f.rows.at(-1).receiverConfirmed,false);
  }
});

test('restart pending records project unknown read-only, then conservatively record unknown without replay',async()=>{
  const f=fixture();await f.runtime.tick();const restarted=f.create();
  const before=f.writes.length,preview=await restarted.preview();
  assert.equal(preview.reports[0].status,'unknown');assert.equal(f.writes.length,before);
  await restarted.tick();assert.equal(f.sends.length,1);
  assert.equal(f.rows.at(-1).status,'unknown');assert.equal(f.rows.at(-1).reason,'restart-unconfirmed');
  assert.equal(f.rows.at(-1).policy.ruleVersion,'fixture-not-production-v1');
  await restarted.tick();assert.equal(f.writes.length,before+1);
});

test('storage failure before reservation or sending blocks all sender access, including later ticks',async()=>{
  for(const failAt of [1,2]){
    const f=fixture(),append=f.deps.appendLog;let calls=0;
    f.deps.appendLog=row=>{if(++calls===failAt)throw Error('private-token-must-not-leak');return append(row);};
    const result=await f.runtime.tick();assert.equal(result.dispatched,0);assert.equal(f.sends.length,0);
    await f.runtime.tick();assert.equal(f.sends.length,0);
    assert.equal(f.runtime.status().lastError,'storage-unavailable');
    assert.ok(!JSON.stringify(f.rows).includes('private-token-must-not-leak'));
  }
  const f=fixture({appendLog:()=>Promise.resolve(true)});
  await f.runtime.tick();assert.equal(f.sends.length,0);
});

test('corrupt or unreadable existing history fails closed before building a new report',async()=>{
  for(const readLog of [()=>{throw Error('broken ledger');},()=>null,()=>new Array(65).fill({})]){
    const f=fixture({readLog});await f.runtime.tick();assert.equal(f.sends.length,0);assert.equal(f.builds,0);
  }
  const f=fixture();await f.runtime.tick();f.rows[0].sequence=NaN;
  const r=f.create();await r.tick();assert.equal(f.sends.length,1);
});

test('data-unavailable reports leave no repetitive log or send trail',async()=>{
  const f=fixture({buildReport:()=>({ready:false})});
  for(let i=0;i<4;i++){await f.runtime.tick();f.time+=60000;}
  assert.equal(f.sends.length,0);assert.equal(f.rows.length,0);
  assert.equal(f.runtime.status().blocked,4);
});

test('missing, unknown, malformed and forbidden policy outcomes never create an outgoing job',async()=>{
  for(const variant of ['missing','throw','unknown','deny','C','public','wrong-event','empty-version','expired','async']){
    const f=fixture(),original=f.deps.review;
    if(variant==='missing')delete f.deps.review;
    else f.deps.review=(event,ctx)=>{
      if(variant==='throw')throw Error('private policy token');
      const p=original(event,ctx);
      if(['unknown','deny'].includes(variant))p.decision=variant;
      else if(variant==='C')p.category='C';
      else if(variant==='public')p.privacy='public';
      else if(variant==='wrong-event')p.eventId='0'.repeat(64);
      else if(variant==='empty-version')p.ruleVersion='';
      else if(variant==='expired')p.expiresAt=ctx.now;
      else if(variant==='async')return Promise.resolve(p);
      return p;
    };
    const preview=await f.runtime.preview();assert.equal(preview.reports[0].status,'blocked',variant);
    assert.equal(preview.reports[0].text,undefined,variant);
    await f.runtime.tick();assert.equal(f.sends.length,0,variant);assert.equal(f.rows.length,0,variant);
  }
});

test('queued policy version changes, revoked preference and role ABA are blocked on actual dispatch',async()=>{
  for(const scenario of ['policy-version','policy-denied','prefs-disabled','category-disabled','role','private','revision','aba','expired','clock-backward']){
    const f=fixture();await f.runtime.tick();const before=f.sends[0].opts.beforeSend;
    if(scenario==='policy-version'){const review=f.deps.review;f.deps.review=(e,c)=>({...review(e,c),ruleVersion:'fixture-v2'});}
    else if(scenario==='policy-denied'){const review=f.deps.review;f.deps.review=(e,c)=>({...review(e,c),decision:'deny'});}
    else if(scenario==='prefs-disabled')f.prefs=validateAssistantPreferences({enabled:false},{current:f.prefs});
    else if(scenario==='category-disabled')f.prefs=validateAssistantPreferences({categories:{market:false}},{current:f.prefs});
    else if(scenario==='role')f.auth.primary=false;
    else if(scenario==='private')f.auth.privateReady=false;
    else if(scenario==='revision')f.auth.revision++;
    else if(scenario==='aba'){f.auth.primary=false;f.auth.epoch++;f.auth.primary=true;}
    else if(scenario==='expired')f.time+=300000;
    else f.time--;
    assert.equal(before().ok,false,scenario);
    f.sends[0].opts.onReceipt({ok:false,localReview:{ok:false}});
    assert.equal(f.rows.at(-1).status,scenario==='clock-backward'?'sending':'revoked');
    assert.equal(f.rows.at(-1).receiverConfirmed,false);
  }
});

test('policy expiry is frozen and never extended by a later allowed decision',async()=>{
  const f=fixture(),review=f.deps.review;
  f.deps.review=(event,ctx)=>({...review(event,ctx),expiresAt:ctx.now+1000});
  await f.runtime.tick();const sent=f.sends[0];
  assert.equal(sent.opts.expiresAt,at('2026-11-30T08:50:01'));
  f.time+=1000;assert.equal(sent.opts.beforeSend().ok,false);
});

test('the original queue records expired only when waiting past deadline prevented the transport',async()=>{
  const f=fixture(),queue=originalWaitingQueue(f);await f.runtime.tick();
  assert.equal(queue.transports(),0);assert.equal(f.rows.at(-1).status,'sending');
  f.time=f.sends[0].opts.expiresAt;queue.dispatch();
  assert.equal(queue.transports(),0);assert.equal(f.rows.at(-1).status,'expired');
  assert.equal(f.rows.at(-1).reason,'dispatch-expired-before-send');
  assert.equal(f.rows.at(-1).gatewayAccepted,false);assert.equal(f.rows.at(-1).receiverConfirmed,false);
  const pending=fixture();await pending.runtime.tick();pending.time=pending.sends[0].opts.expiresAt;
  pending.sends[0].opts.onReceipt({ok:false,status:'unknown',msg:'timeout'});
  assert.equal(pending.rows.at(-1).status,'unknown');assert.equal(pending.rows.at(-1).reason,'transport-unknown');
});

test('a clock rollback blocks the original queued dispatch without inventing a proven expiration',async()=>{
  const f=fixture(),queue=originalWaitingQueue(f);await f.runtime.tick();
  f.time+=1000;assert.equal(f.sends[0].opts.beforeSend().ok,true);
  f.time-=500;queue.dispatch();
  assert.equal(queue.transports(),0);assert.equal(f.rows.at(-1).status,'unknown');
  assert.equal(f.rows.at(-1).reason,'dispatch-clock-unverified');assert.equal(f.rows.at(-1).gatewayAccepted,null);
  assert.equal(f.rows.some(row=>row.status==='expired'),false);
  await f.create().tick();assert.equal(f.sends.length,1);
});

test('authority or time changes during durable writing cannot call the sender',async()=>{
  for(const change of ['authority','time']){
    const f=fixture(),append=f.deps.appendLog;
    f.deps.appendLog=row=>{const result=append(row);if(row.status==='sending'){
      if(change==='authority')f.auth.epoch++;else f.time+=300000;
    }return result;};
    await f.runtime.tick();assert.equal(f.sends.length,0,change);assert.equal(f.rows.at(-1).status,change==='time'?'expired':'revoked',change);
  }
});

test('delayed report completion is checked against authority and original expiry',async()=>{
  for(const scenario of ['epoch','expiry']){
    const f=fixture(),build=f.deps.buildReport;
    f.deps.buildReport=async(...args)=>{await Promise.resolve();if(scenario==='epoch')f.auth.epoch++;else f.time+=300000;return build(...args);};
    await f.runtime.tick();assert.equal(f.sends.length,0);assert.equal(f.rows.length,0);
  }
});

test('concurrent ticks share the original invocation and do not duplicate build or reservation',async()=>{
  const f=fixture(),build=f.deps.buildReport;let release;
  f.deps.buildReport=()=>new Promise(resolve=>{release=()=>resolve(build());});
  const first=f.runtime.tick(),second=await f.runtime.tick();assert.equal(second.pending,true);
  release();await first;assert.equal(f.sends.length,1);assert.equal(f.rows.length,2);
});

test('sender rejection, throw and rejected promise retain reservations and never certify a device',async()=>{
  for(const scenario of ['reject','throw','promise']){
    const f=fixture();f.deps.send=()=>{if(scenario==='reject')return false;if(scenario==='throw')throw Error('secret');return Promise.reject(Error('secret'));};
    await f.runtime.tick();await microtasks();
    assert.equal(f.rows.at(-1).status,scenario==='reject'?'failed':'unknown');
    assert.equal(f.rows.at(-1).receiverConfirmed,false);
    const writes=f.writes.length;await f.create().tick();assert.equal(f.writes.length,writes);
  }
});


test('only a real tick may prepare original rule history; missing coverage never builds or sends',async()=>{
  const f=fixture();let checkpoints=0;
  f.deps.prepareHistory=()=>{checkpoints++;return false;};
  await f.runtime.preview();assert.equal(checkpoints,0);
  const built=f.builds,result=await f.runtime.tick();
  assert.equal(checkpoints,1);assert.equal(f.builds,built);assert.equal(f.writes.length,0);assert.equal(f.sends.length,0);
  assert.equal(result.reports[0].reason,'rule-history-coverage-unavailable');
  f.deps.prepareHistory=()=>Promise.resolve(true);
  await f.runtime.tick();assert.equal(f.writes.length,0);assert.equal(f.sends.length,0);
  f.deps.prepareHistory=()=>true;
  await f.runtime.tick();assert.equal(f.sends.length,1);
  f.deps.prepareHistory=()=>{throw Error('must not prepare already reserved event');};
  await f.runtime.tick();assert.equal(f.sends.length,1);
});
