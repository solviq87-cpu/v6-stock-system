'use strict';

// Exercise the production snapshot and original archive consumers. All records
// and accounts below are isolated; no provider request or notification occurs.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createRequire}=require('node:module');
const {buildAssistantCenter,buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {createRiskWorkbenchRuntime}=require('../src/server/risk-workbench-runtime');
const {createRiskAlertLifecycle}=require('../src/core/risk-alert-lifecycle');
const {accountEpochOf}=require('../src/core/account-equity-evidence');
const {createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
const {createQueue}=require('../feishuq');
const {createDabankeReview}=require('../src/research/dabanke-review');
const {fixture}=require('./helpers/account-equity-fixture');
const NOW=Date.parse('2026-11-30T11:35:00+08:00'),DAY='2026-11-30';
const MARKET_AT=NOW-360000;
const serverPath=require.resolve('../server.js'),serverRequire=createRequire(serverPath);
const serverSource=fs.readFileSync(process.env.FAYO_SNAPSHOT_SERVER_SOURCE||serverPath,'utf8');
const reviewSource=fs.readFileSync(process.env.FAYO_SNAPSHOT_REVIEW_SOURCE||serverPath,'utf8');
function actualSnapshot(dependencies){
  const start=serverSource.indexOf('function investmentAssistantSnapshot('),end=serverSource.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start);
  return new Function(...Object.keys(dependencies),serverSource.slice(start,end)+'\nreturn investmentAssistantSnapshot;')(...Object.values(dependencies));
}
function distribution(patch={}){
  return {kind:'market-distribution-intraday',scope:'沪深京 A 股（含 ST）',source:'打板客盘中涨跌分布',day:DAY,
    quoteAt:MARKET_AT,knownAt:NOW-30000,total:5000,observed:4500,adv:2500,dec:1500,flat:500,
    upLimit:100,downLimit:50,buckets:{limit_up:100,over_7:200,up_5_7:300,up_3_5:400,up_0_3:1500,
      flat:500,limit_down:50,below_7:100,down_5_7:200,down_3_5:300,down_0_3:850},...patch};
}
function report(row=distribution()){
  return {version:1,day:row.day,mode:row.kind==='market-distribution'?'收盘':'盘中',knownAt:row.knownAt,
    revision:'a'.repeat(16),index:{day:row.day,knownAt:row.knownAt,distribution:row}};
}
function operation(patch={}){
  return {state:'success',kind:'force',startedAt:NOW-30000,finishedAt:NOW-10000,
    beforeMatured:10,afterMatured:12,newOutcomes:2,attempted:2,fetched:2,error:null,...patch};
}
function harness({market=report(),marketReader=null,learning=operation(),preferences={},riskRuntime=null}={}){
  let time=NOW;const calls={peek:[],accounts:0};
  const readMarket=(day,mode)=>{calls.peek.push([day,mode]);return market&&market.day===day&&market.mode===mode?market:null;};
  const deps={S:{candidatePool:[],sectors:[],news:{},auction:null},HD:{raw:{items:[]}},
    fastStockWatch:{read:()=>[]},require:serverRequire,Date,
    taskState:()=>({}),newsDecisionAllowsItem:()=>false,
    investmentAssistantSession:at=>{const d=new Date(at+28800000);return {day:d.toISOString().slice(0,10),
      minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay:true,calendarKnown:true};},
    dabankeReview:marketReader||{peek:readMarket,originalRecord:readMarket},
    previousResearchDay:()=> '2026-11-27',learningOperation:learning,_riskWorkbenchRuntime:riskRuntime};
  const read=actualSnapshot(deps),prefs=readAssistantPreferences({enabled:true,...preferences});
  return {deps,calls,prefs,read:()=>read(time,prefs),get now(){return time;},setNow:value=>{time=value;}};
}
const plan={key:'noon',day:DAY,dueAt:NOW,expiresAt:NOW+300000};

test('original market distribution reaches the actual snapshot, center and scheduled report without a mood claim',()=>{
  const h=harness({learning:null}),snapshot=h.read(),center=buildAssistantCenter(snapshot.input);
  const market=center.cards.find(row=>row.id==='market');
  assert.equal(market.ready,true);
  assert.equal(market.sourceRefs[0].sourceAt,MARKET_AT);
  assert.equal(market.sourceRefs[0].receivedAt,NOW-30000);
  assert.match(market.message.text,/涨2500.*跌1500.*平500/);
  assert.match(market.message.text,/4500\/5000/);
  assert.doesNotMatch(market.message.text,/原市场研究判断|加仓|偏暖/);
  const built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.equal(built.ready,true);assert.match(built.text,/4500\/5000/);
  assert.deepEqual(built.event.contentCategories,['market']);
  assert.equal(built.event.sourceAt,MARKET_AT);
  assert.equal(built.authorizesDelivery,false);assert.equal(built.canTrade,false);
});

test('GET and later clocks never renew original market or learning timestamps',()=>{
  const h=harness(),first=h.read().input;
  h.setNow(NOW+600000);const second=h.read().input;
  assert.ok(first.market);assert.ok(first.learning);
  assert.equal(second.market.sourceAt,first.market.sourceAt);
  assert.equal(second.market.receivedAt,first.market.receivedAt);
  assert.equal(second.learning.sourceAt,NOW-10000);
  assert.equal(second.learning.receivedAt,NOW-10000);
  assert.equal(buildAssistantCenter(second).sourceQuality.market.status,'historical');
});

test('the original completed learning event supplies its recorded result without recounting current signals',()=>{
  const h=harness({market:null});h.deps.S.learn={signals:Array(100).fill({})};
  const snapshot=h.read(),view=buildAssistantCenter(snapshot.input);
  const research=view.cards.find(row=>row.id==='research');assert.equal(research.ready,true);
  assert.match(research.message.text,/原任务完成|原任务已完成/);
  assert.match(research.message.text,/12/);assert.doesNotMatch(research.message.text,/100|胜率\s*100/);
  assert.equal(research.sourceRefs[0].sourceAt,NOW-10000);
  assert.equal(snapshot.input.learning.sampleCount,undefined);
  const built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.equal(built.ready,true);assert.deepEqual(built.event.contentCategories,['research']);
  assert.equal(built.event.canTrade,false);
});

test('invalid original distribution clocks, counts, flags or record binding remain unknown',()=>{
  for(const patch of [{quoteAt:null},{knownAt:NOW+1},{quoteAt:NOW+1},{quoteAt:NOW-1,knownAt:NOW-2},
    {day:'2026-11-27'},{observed:4501},{adv:2501},{total:4499},{upLimit:99},{sourceConflict:true},{simulated:true},
    {source:'synthetic-market'},{scope:'other'},{buckets:{flat:500}},{quoteMode:'simulated'},{imported:true}]){
    const row=distribution(patch),h=harness({market:report(row),learning:null});
    assert.equal(h.read().input.market,null,JSON.stringify(patch));
  }
  for(const patch of [{version:2},{revision:''},{knownAt:NOW-60001},{day:'2026-11-27'},{mode:'收盘'}]){
    assert.equal(harness({market:{...report(),...patch},learning:null}).read().input.market,null,JSON.stringify(patch));
  }
});

test('partial and failed learning runs retain uncertainty and do not synthesize final counts',()=>{
  for(const patch of [{state:'idle'},{state:'running',finishedAt:null},{finishedAt:null},{finishedAt:NOW+1},
    {startedAt:NOW},{afterMatured:-1},{newOutcomes:9},{kind:'unknown'}]){
    assert.equal(harness({market:null,learning:operation(patch)}).read().input.learning,null,JSON.stringify(patch));
  }
  const failed=harness({market:null,learning:operation({state:'failed',newOutcomes:0,error:'private internal exception'})}).read();
  assert.ok(failed.input.learning);assert.match(failed.input.learning.status,/未完成|失败/);
  assert.doesNotMatch(JSON.stringify(failed.input.learning),/private internal exception|登记成熟结果/);
});

test('disabled categories and scoped modes avoid reading unrelated original source or account stores',()=>{
  let accountReads=0;const riskRuntime={originalObservations(){accountReads++;throw Error('must not read');}};
  const h=harness({riskRuntime,preferences:{categories:{market:false,research:false,portfolio:false}}});
  const snapshot=h.read();assert.equal(h.calls.peek.length,0);assert.equal(accountReads,0);
  assert.equal(snapshot.input.market,null);assert.equal(snapshot.input.learning,null);assert.deepEqual(snapshot.input.holdings,[]);
  const personal=harness({riskRuntime,preferences:{mode:'watchlist-only'}});personal.read();
  assert.equal(personal.calls.peek.length,0);assert.equal(accountReads,0);
});

function savedRisk(sourceAt=NOW-10000,patch={}){
  return {id:'risk-source-600000',rootCauseId:'quote/600000',category:'data',object:{type:'security',id:'600000',label:'原持仓'},
    severity:'warning',evidenceStatus:'available',executionStatus:'blocked',status:'active',sourceAt,source:'tencent',
    facts:['原报价门禁仍需核对'],impact:'原持仓风险待核',restrictions:['依照原独立风险门禁'],checks:['核对原来源'],
    releaseConditions:['取得同一原风险的新证据'],priceDependent:true,...patch};
}
function riskHarness(t,{secondHolding=false}={}){
  // Both positions precede the 11:35 lunch-break observation.
  const f=fixture(t);f.setNow(Date.parse(DAY+'T11:25:00+08:00'));f.buy();
  if(secondHolding)f.buy('600001');
  f.setNow(NOW);let primary=true,book=f.service.read();
  const root=path.join(f.root,'risk'),key={accountId:'pool',accountEpoch:accountEpochOf(book,'pool')};
  const store=createRiskAlertLifecycle({root:path.join(root,'notifications'),clock:()=>f.now,canWrite:()=>primary});
  const counts={quotes:0,plans:0,orders:0,sends:0};
  const runtime=createRiskWorkbenchRuntime({root,clock:()=>f.now,isPrimary:()=>primary,readBook:()=>book,
    readQuotes:()=>{counts.quotes++;throw Error('do not calculate a new risk snapshot');},
    readPlans:()=>{counts.plans++;throw Error('do not run research');},
    sendPrivate:()=>{counts.sends++;},session:()=>({continuous:true})});
  store.observe({...key,risks:[savedRisk()],observedAt:NOW});
  return {f,root,key,store,runtime,counts,setPrimary:value=>{primary=value;},setBook:value=>{book=value;}};
}

test('a previous-session source keeps its original date without creating a present market judgment',()=>{
  const at=Date.parse('2026-11-27T15:00:00+08:00');
  const raw=report(distribution({day:'2026-11-27',kind:'market-distribution',source:'打板客收盘涨跌分布',
    quoteAt:at,knownAt:at+60000}));
  const h=harness({market:raw,learning:null}),snapshot=h.read(),view=buildAssistantCenter(snapshot.input);
  const card=view.cards.find(row=>row.id==='market');
  assert.equal(card.ready,true);assert.equal(card.mode,'dated-observation');
  assert.deepEqual(view.sourceQuality.market.originalDates,['2026-11-27']);
  assert.equal(card.sourceRefs[0].sourceAt,at);assert.match(card.message.text,/2026-11-27/);
  const built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.equal(built.ready,true);assert.equal(built.event.dataQualityStatus,'historical');
  assert.equal(built.canTrade,false);assert.equal(built.authorizesDelivery,false);
});

test('scope filters retain only matching original account observations and never fabricate a missing one',t=>{
  const r=riskHarness(t),h=harness({market:null,learning:null,riskRuntime:r.runtime,preferences:{mode:'holdings-only'}});
  h.deps.HD.raw.items=[{code:'600001'}];let snapshot=h.read();
  const out=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs,subscriptionHoldings:snapshot.holdings});
  assert.equal(out.ready,false);
  h.deps.HD.raw.items=[{code:'600000'}];snapshot=h.read();
  const matched=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs,subscriptionHoldings:snapshot.holdings});
  assert.equal(matched.ready,true);assert.deepEqual(matched.event.codes,['600000']);
  assert.match(matched.text,/模拟账户/);
});

test('a new account period cannot inherit the prior original risk archive after restart',t=>{
  const r=riskHarness(t);
  const {createPaperApplicationService}=require('../src/core/paper-application-service');
  const next=createPaperApplicationService({file:path.join(r.f.root,'second-authority.json'),clock:()=>NOW,calendar:{isOpen:()=>true}});
  next.initialize(200000);r.setBook(next.read());
  const view=r.runtime.originalObservations('pool');
  assert.notEqual(view.accountEpoch,r.key.accountEpoch);assert.deepEqual(view.groups,[]);
  assert.deepEqual(harness({market:null,learning:null,riskRuntime:r.runtime}).read().input.holdings,[]);
  const restarted=createRiskWorkbenchRuntime({root:r.root,clock:()=>NOW,isPrimary:()=>true,readBook:()=>r.f.service.read()});
  assert.equal(restarted.originalObservations('pool').groups.length,1);
  assert.equal(restarted.originalObservations('pool').groups[0].risks[0].sourceAt,NOW-10000);
});

test('same-read account mutation and role revocation deny archived account context',t=>{
  const r=riskHarness(t);let reads=0,primary=true;
  const revoked=createRiskWorkbenchRuntime({root:r.root,clock:()=>NOW,isPrimary:()=>primary,
    readBook:()=>{if(++reads===2)primary=false;return r.f.service.read();}});
  assert.throws(()=>revoked.originalObservations('pool'));
  assert.deepEqual(r.counts,{quotes:0,plans:0,orders:0,sends:0});
});

test('observation gaps and old provider quotes remain visible as uncertainty without renewal',t=>{
  const r=riskHarness(t);r.f.setNow(NOW+60000);
  r.store.observe({...r.key,risks:[],observedAt:r.f.now,complete:true});
  const h=harness({market:null,learning:null,riskRuntime:r.runtime});h.setNow(r.f.now);
  const snapshot=h.read(),card=buildAssistantCenter(snapshot.input).cards.find(row=>row.id==='portfolio');
  assert.equal(card.ready,true);assert.match(card.message.text,/缺档|未知/);
  assert.equal(card.sourceRefs[0].sourceAt,NOW-10000);assert.equal(card.mode,'dated-observation');
  assert.equal(card.canTrade,false);assert.equal(card.authorizesDelivery,false);
});

test('original persisted risk observations reach the actual center as paper-account facts without new risk work or writes',t=>{
  const r=riskHarness(t),before=fs.readFileSync(path.join(r.root,'notifications',fs.readdirSync(path.join(r.root,'notifications')).find(x=>x.endsWith('.json'))),'utf8');
  const h=harness({market:null,learning:null,riskRuntime:r.runtime});
  const snapshot=h.read(),center=buildAssistantCenter(snapshot.input),portfolio=center.cards.find(row=>row.id==='portfolio');
  assert.equal(portfolio.ready,true);assert.match(portfolio.message.text,/模拟账户/);
  assert.match(portfolio.message.text,/原报价门禁仍需核对/);
  assert.equal(portfolio.sourceRefs[0].sourceAt,NOW-10000);
  assert.equal(portfolio.sourceRefs[0].receivedAt,NOW);
  assert.deepEqual(r.counts,{quotes:0,plans:0,orders:0,sends:0});
  assert.equal(fs.readFileSync(path.join(r.root,'notifications',fs.readdirSync(path.join(r.root,'notifications')).find(x=>x.endsWith('.json'))),'utf8'),before);
  const built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.equal(built.ready,true);assert.match(built.text,/模拟账户/);assert.equal(built.canTrade,false);
});

test('risk source reader rejects replicas, changed account periods and corrupt original archives',t=>{
  const r=riskHarness(t);assert.ok(r.runtime.originalObservations('pool').groups.length);
  r.setPrimary(false);assert.throws(()=>r.runtime.originalObservations('pool'));
  r.setPrimary(true);assert.throws(()=>r.runtime.originalObservations('unknown'));
  const book=r.f.service.read();book.initialCash=200000;r.setBook(book);
  assert.throws(()=>r.runtime.originalObservations('pool'),'invalid authority cannot authorize old risks');
  r.setBook(r.f.service.read());
  const file=path.join(r.root,'notifications',fs.readdirSync(path.join(r.root,'notifications')).find(x=>x.endsWith('.json')));
  fs.writeFileSync(file,'{}',{mode:0o600});assert.throws(()=>r.runtime.originalObservations('pool'));
  assert.deepEqual(harness({market:null,learning:null,riskRuntime:r.runtime}).read().input.holdings,[]);
});

test('manual holdings edit clocks and arbitrary row alerts cannot create broker or account risk evidence',()=>{
  const h=harness({market:null,learning:null});
  h.deps.HD.raw.items=[{code:'600000',updatedAt:NOW,alerts:['unsafe fabricated risk'],source:'broker',sourceAt:NOW,receivedAt:NOW}];
  const snapshot=h.read();assert.deepEqual(snapshot.input.holdings,[]);
  assert.equal(buildAssistantCenter(snapshot.input).cards.find(row=>row.id==='portfolio').ready,false);
});

function originalReview(h,policy){
  const start=reviewSource.indexOf('function reviewInvestmentAssistantEvent('),end=reviewSource.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start);
  const dependencies={...h.deps,investmentAssistantPolicy:policy||{review(event,context){return {decision:'allow',ruleVersion:'isolated-original-source-review',
    eventId:event.eventId,category:'B',priority:'P3',expiresAt:context.report.expiresAt,privacy:'private',reasonCodes:[]};}}};
  return new Function(...Object.keys(dependencies),reviewSource.slice(start,end)+'\nreturn reviewInvestmentAssistantEvent;')(...Object.values(dependencies));
}
function queuedReport(h){
  const records=[],waits=[],sent=[],review=originalReview(h);
  const queue=createQueue((text,callback)=>{sent.push(text);callback(true,'ok');},{now:()=>h.now,minGap:0,
    sleep:(_delay,callback)=>waits.push(callback),setTimer:()=>1,clearTimer:()=>{}});
  const runtime=createInvestmentAssistantRuntime({now:()=>h.now,preferences:()=>h.prefs,
    session:()=>h.deps.investmentAssistantSession(h.now),authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    buildReport:report=>{
      const snapshot=h.read(),built=buildAssistantScheduledReport(report,{...snapshot.input,candidates:[],candidateScope:undefined,
        preferences:h.prefs,subscriptionHoldings:snapshot.holdings,subscriptionWatchlist:snapshot.watchlist});
      return built.ready?{...built,event:{...built.event,subscriptionMode:h.prefs.mode,
        holdings:snapshot.holdings,watchlist:snapshot.watchlist,newsEvidenceRows:[],authorization:snapshot.authorization}}:built;
    },
    review,readLog:({day,eventId})=>records.filter(row=>row.day===day&&row.eventId===eventId),
    appendLog:row=>{records.push(structuredClone(row));return true;},
    send(text,options){let localReview;
      queue.send(text,(ok,msg)=>options.onReceipt({ok,msg,...(localReview?{localReview}:{}),status:ok?'accepted':'rejected'}),
        {beforeSend(){const result=options.beforeSend();if(result?.ok!==true)localReview=result;return result;}});
    }});
  return {runtime,records,sent,waits,dispatch(){assert.equal(waits.length,1);waits.shift()();}};
}

test('original runtime dispatch rechecks the final market source and retains the original queue semantics',async()=>{
  const market=report(),h=harness({market,learning:null}),q=queuedReport(h);
  await q.runtime.tick();assert.deepEqual(q.records.map(row=>row.status),['queued','sending']);assert.equal(q.sent.length,0);
  q.dispatch();assert.equal(q.sent.length,1);assert.equal(q.records.at(-1).status,'gateway-accepted');
  assert.equal(q.records.at(-1).receiverConfirmed,false);
});

test('source record replacement and vanished original records revoke an already queued report',async()=>{
  for(const change of ['revision','same-revision-content','missing','future']){
    const market=report(),h=harness({market,learning:null}),q=queuedReport(h);
    await q.runtime.tick();assert.deepEqual(q.records.map(row=>row.status),['queued','sending']);
    if(change==='revision')market.revision='b'.repeat(16);
    else if(change==='same-revision-content'){
      market.index.distribution.adv++;market.index.distribution.flat--;
      market.index.distribution.buckets.up_0_3++;market.index.distribution.buckets.flat--;
    }else if(change==='missing')h.deps.dabankeReview.peek=h.deps.dabankeReview.originalRecord=()=>null;
    else market.index.distribution.knownAt=NOW+1;
    q.dispatch();assert.equal(q.sent.length,0,change);assert.equal(q.records.at(-1).status,'revoked',change);
  }
});

test('changed learning events and current account epochs revoke the frozen final source',async t=>{
  const learning=operation(),h=harness({market:null,learning}),q=queuedReport(h);
  await q.runtime.tick();learning.state='failed';learning.newOutcomes=0;
  q.dispatch();assert.equal(q.sent.length,0);assert.equal(q.records.at(-1).status,'revoked');
  const r=riskHarness(t),portfolio=harness({market:null,learning:null,riskRuntime:r.runtime}),pending=queuedReport(portfolio);
  await pending.runtime.tick();assert.deepEqual(pending.records.map(row=>row.status),['queued','sending']);
  const {createPaperApplicationService}=require('../src/core/paper-application-service');
  const next=createPaperApplicationService({file:path.join(r.f.root,'replacement-authority.json'),clock:()=>NOW,calendar:{isOpen:()=>true}});
  next.initialize(200000);r.setBook(next.read());
  pending.dispatch();assert.equal(pending.sent.length,0);assert.equal(pending.records.at(-1).status,'revoked');
});

test('a filtered market source leaves no hidden receipt dependency at dispatch',async()=>{
  const market=report(),learning=operation(),h=harness({market,learning,preferences:{categories:{market:false}}});
  const snapshot=h.read(),built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.deepEqual(built.event.originalSourceEvidence.map(row=>row.kind),['learning']);
  const q=queuedReport(h);await q.runtime.tick();market.revision='c'.repeat(16);
  h.deps.dabankeReview.peek=h.deps.dabankeReview.originalRecord=()=>{throw Error('filtered market must not be read');};
  q.dispatch();assert.equal(q.sent.length,1);assert.equal(q.records.at(-1).status,'gateway-accepted');
});

test('original sources excluded by the rendered body budget leave no receipt or source reference',()=>{
  const h=harness({learning:operation()}),snapshot=h.read();
  snapshot.input.sectors=Array.from({length:32},(_,index)=>({name:'原板块'+index+'长'.repeat(150),pct:index,
    source:'original-sector-observation',sourceAt:NOW-10000,receivedAt:NOW-1000}));
  const built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.equal(built.ready,true);assert.doesNotMatch(built.text,/原自主学习状态/);
  assert.ok(built.event.originalSourceEvidence.some(row=>row.kind==='market'));
  assert.ok(!built.event.originalSourceEvidence.some(row=>row.kind==='learning'));
  assert.ok(!built.event.sourceRefs.some(row=>row.source==='original-learning-operation'));
  h.deps.learningOperation.state='failed';h.deps.learningOperation.newOutcomes=0;
  assert.equal(originalReview(h)(built.event,{now:NOW,report:plan,text:built.text}).decision,'allow');
});

test('projection edits cannot retain an original source receipt or a forged final reference',()=>{
  const h=harness({learning:null}),snapshot=h.read();
  snapshot.input.market.sourceFacts.adv++;snapshot.input.market.sourceFacts.flat--;
  assert.equal(buildAssistantCenter(snapshot.input).cards.find(row=>row.id==='market').ready,false);
  const fresh=h.read(),built=buildAssistantScheduledReport(plan,{...fresh.input,preferences:h.prefs}),review=originalReview(h);
  assert.equal(review(built.event,{now:NOW,report:plan,text:built.text}).decision,'allow');
  for(const variant of ['duplicate','omit-reference','alter-time','marker','delete-evidence']){
    const event=structuredClone(built.event);
    if(variant==='duplicate')event.originalSourceEvidence.push(event.originalSourceEvidence[0]);
    else if(variant==='omit-reference')event.sourceRefs=[];
    else if(variant==='alter-time')event.originalSourceEvidence[0].sourceAt=NOW;
    else if(variant==='marker')event.originalSourcesUsed=false;
    else {delete event.originalSourcesUsed;delete event.originalSourceEvidence;}
    const result=review(event,{now:NOW,report:plan,text:built.text});
    assert.equal(result.decision,'deny',variant);assert.deepEqual(result.reasonCodes,['ORIGINAL_SOURCE_CHANGED_OR_UNAVAILABLE']);
  }
});

test('complete original source facts cannot replace the missing final delivery approval',()=>{
  const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
  const h=harness(),snapshot=h.read(),built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs});
  assert.equal(built.ready,true);assert.equal(built.event.originalSourceEvidence.length,2);
  const policy=createAssistantPolicyBridge({config:()=>({}),deliveryReview:text=>({ok:true,text})});
  const result=originalReview(h,policy)(built.event,{now:NOW,report:plan,text:built.text,eventId:built.event.eventId});
  assert.notEqual(result.decision,'allow');assert.equal(result.gatewayAccepted,false);assert.equal(result.receiverConfirmed,false);
});

test('the actual closing reader rejects a changed or missing archive even when the original display cache is warm',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-assistant-close-readback-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const day='2026-11-27',sourceAt=Date.parse(day+'T15:00:00+08:00');
  for(const change of ['missing','same-revision-content','revision','future']){
    const directory=path.join(root,change);fs.mkdirSync(directory);
    const original=report(distribution({day,kind:'market-distribution',source:'打板客收盘涨跌分布',
      quoteAt:sourceAt,knownAt:sourceAt+60000})),file=path.join(directory,day+'.json');
    fs.writeFileSync(file,JSON.stringify(original));let requests=0,changes=0;
    const reader=createDabankeReview({directory,clock:()=>NOW,request:async()=>{requests++;throw Error('no new collection');},
      onChange:()=>{changes++;}}),cached=reader.peek(day,'收盘');
    assert.deepEqual(cached,original);
    const h=harness({marketReader:reader,learning:null}),q=queuedReport(h);
    await q.runtime.tick();assert.deepEqual(q.records.map(row=>row.status),['queued','sending']);
    if(change==='missing')fs.unlinkSync(file);
    else{
      const replacement=structuredClone(original);
      if(change==='revision')replacement.revision='b'.repeat(16);
      else if(change==='future')replacement.knownAt=NOW+1;
      else{
        replacement.index.distribution.adv++;replacement.index.distribution.flat--;
        replacement.index.distribution.buckets.up_0_3++;replacement.index.distribution.buckets.flat--;
      }
      fs.writeFileSync(file,JSON.stringify(replacement));
    }
    assert.equal(reader.peek(day,'收盘'),cached,'the original display cache contract is preserved');
    q.dispatch();assert.equal(q.sent.length,0,change);assert.equal(q.records.at(-1).status,'revoked',change);
    const next=h.read().input.market;
    if(['missing','future'].includes(change))assert.equal(next,null,change);
    else if(change==='same-revision-content')assert.equal(next.sourceFacts.adv,2501);
    else assert.equal(next.sourceRevision,'b'.repeat(16));
    assert.deepEqual({requests,changes},{requests:0,changes:0});
  }
});

function distributionHtml(row){
  const at=new Date(row.quoteAt+28800000).toISOString().slice(11,19),live=row.kind==='market-distribution-intraday';
  return '<h1 id="page-title">'+row.day+' 连板梯队</h1><section><h2 id="home-market-distribution-title">全市场涨跌分布</h2>'+
    '<span>'+row.day+'</span>截至 '+row.day+' '+at+' 沪深京 A 股 · 含 ST <strong class="home-market-state '+
    (live?'is-live">盘中':'is-final">收盘数据')+'</strong> 有效 '+row.observed+' / '+row.total+' </header>'+
    '<span class="market-total-rise">上涨 <strong>'+row.adv+'</strong></span>'+
    '<span class="market-total-flat">平盘 <strong>'+row.flat+'</strong></span>'+
    '<span class="market-total-fall">下跌 <strong>'+row.dec+'</strong></span>'+
    Object.entries(row.buckets).map(([name,value])=>'<div class="short-pool-bar-row market-bucket-'+name+'"><span>区间</span><strong>'+value+'</strong></div>').join('')+'</section>';
}

test('the actual intraday collector keeps its original in-memory event usable without a nonexistent archive or another collection',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-assistant-intraday-readback-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const directory=path.join(root,'never-created');let requests=0,changes=0;
  const reader=createDabankeReview({directory,clock:()=>NOW,request:async()=>{
    requests++;return {raw:Buffer.from(distributionHtml(distribution())),receivedAt:NOW-30000};},onChange:()=>{changes++;}});
  const collected=await reader.refresh(DAY,{intraday:true});assert.ok(collected?.index?.distribution);
  const h=harness({marketReader:reader,learning:null}),snapshot=h.read(),q=queuedReport(h);
  assert.equal(snapshot.input.market.sourceAt,MARKET_AT);assert.equal(snapshot.input.market.receivedAt,NOW-30000);
  await q.runtime.tick();q.dispatch();assert.equal(q.sent.length,1);assert.equal(q.records.at(-1).status,'gateway-accepted');
  assert.deepEqual({requests,changes},{requests:1,changes:1});assert.equal(fs.existsSync(directory),false);
  assert.equal(reader.peek(DAY,'盘中'),collected);
});

test('two actual portfolio observations with identical source clocks each require their own final receipt',async t=>{
  const r=riskHarness(t,{secondHolding:true});
  const second=savedRisk(NOW-10000,{id:'risk-source-600001',rootCauseId:'quote/600001',
    object:{type:'security',id:'600001',label:'第二原持仓'},facts:['第二原报价门禁仍需核对']});
  r.store.observe({...r.key,risks:[savedRisk(),second],observedAt:NOW});
  const h=harness({market:null,learning:null,riskRuntime:r.runtime}),snapshot=h.read();
  const built=buildAssistantScheduledReport(plan,{...snapshot.input,preferences:h.prefs}),review=originalReview(h);
  assert.equal(built.ready,true);assert.equal(built.event.sourceRefs.length,2);
  assert.deepEqual(built.event.sourceRefs[0],built.event.sourceRefs[1]);
  assert.equal(built.event.originalSourceEvidence.length,2);assert.match(built.text,/第二原持仓/);
  assert.equal(review(built.event,{now:NOW,report:plan,text:built.text}).decision,'allow');
  const missing=structuredClone(built.event);
  missing.originalSourceEvidence=missing.originalSourceEvidence.filter(row=>row.recordId!=='risk-source-600001');
  assert.equal(missing.originalSourceEvidence.length,1);
  assert.equal(review(missing,{now:NOW,report:plan,text:built.text}).decision,'deny','one receipt cannot cover two source references');
  const q=queuedReport(h);await q.runtime.tick();assert.deepEqual(q.records.map(row=>row.status),['queued','sending']);
  r.store.observe({...r.key,risks:[{...second,facts:['第二原风险事实已变化']}],observedAt:NOW});
  assert.equal(review(missing,{now:NOW,report:plan,text:built.text}).decision,'deny');
  q.dispatch();assert.equal(q.sent.length,0);assert.equal(q.records.at(-1).status,'revoked');
});
