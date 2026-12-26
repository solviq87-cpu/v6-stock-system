'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {bindAuthoritativePlan,decisionPlanPayload}=require('../src/core/paper-decision-plan');
const {buildPaperExecutionChecklist,buildPaperExecutionReport}=require('../src/core/paper-execution-checklist');
const {createPaperExecutionReportStore,MAX_TARGET_RUNS_PER_DAY}=require('../src/core/paper-execution-report-store');
const {createPaperExecutionReportRuntime}=require('../src/server/paper-execution-report-runtime');
const {createPaperExecutionChecklistCache}=require('../src/server/paper-execution-checklist-cache');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {createConditionalOrderStore}=require('../src/core/paper-conditional-orders');
const {observePaperPlans,sessions}=require('../src/core/paper-plan-observer');
const {createAutomaticInputProvenance}=require('../src/core/paper-input-provenance');
const {createFillEvidence}=require('../src/core/paper-fill-evidence');

const entryDay='2026-11-06',exitDay='2026-11-09',planId='plan-00000000-0000-4000-8000-000000000001';
const stamp=(day,time)=>Date.parse(day+'T'+time+'+08:00'),clone=value=>JSON.parse(JSON.stringify(value));
const calendar={isOpen:day=>[entryDay,exitDay].includes(day)};
function card(day=entryDay){return {authority:'fayo-decision-center',decisionId:'a'.repeat(64),code:'600000',name:'隔离测试',day,
  calculatedAt:stamp(day,'09:29:40'),strategyAt:stamp(day,'09:29:00'),quoteBasis:{source:'tencent',quoteAt:stamp(day,'09:29:39')},
  plan:{buyLow:9.8,buyHigh:10.1,stop:9.4,target:10.8,positionPct:19.6}};}
function plan(){const c=card();return bindAuthoritativePlan({id:planId,sampleSet:'real',frozenAt:new Date(stamp(entryDay,'09:29:50')).toISOString(),...decisionPlanPayload(c)},c);}
function book(entered=false){
  const entry={eventId:'original-buy',orderId:'buy-order',side:'buy',symbol:'600000',quantity:200,tradeDate:entryDay,
    timestamp:stamp(entryDay,'10:00:00'),price:10,reason:'作战台计划['+planId+'] 原账户风控'};
  return {revision:1,legacy:{enabled:true},feePolicy:{version:'legacy-A-B',feeBps:2.5,minFee:5,sellTaxBps:5},
    account:{cash:10000,events:entered?[entry]:[],positions:entered?{'600000':{quantity:200,
      lots:[{quantity:200,buyDate:entryDay,sellableDate:null,sourceEventId:entry.eventId}]}}:{}},orders:{}};
}
function quote(day,now,price=10){
  const row={code:'600000',name:'隔离测试',price,preClose:10,volume:100000,quoteSource:'tencent',quoteMode:'public-live-unverified',
    quoteAt:now,receivedAt:now,canTrade:true,suspended:false,tradable:true};
  return {symbol:'600000',price,quoteSource:'tencent',provider:'tencent',quoteAt:now,timestamp:now,receivedAt:now,tradeDate:day,
    mode:'public-live-unverified',volumeUnit:'shares',volume:10000000,upperLimit:11,lowerLimit:9,suspended:false,tradable:true,
    inputProvenance:createAutomaticInputProvenance({stock:row,observation:row,stockOrigin:'S.lastPx.wireQuote',priceOrigin:'S.lastPx.wireQuote',limitPct:.1})};
}
function observed(state,day,now,price=10){
  const q=quote(day,now,price),p=plan();
  const result=observePaperPlans({plans:[p],book:state,quotes:{'600000':q},day,now,calendar,continuous:true,
    entryEligibilityByPlan:{[p.id]:{allowed:true,reason:'原只读预检允许',checkedAt:now,quoteAt:now}},
    exitEligibilityByPlan:{[p.id]:{allowed:true,reason:'原只读退出检查允许',checkedAt:now,quoteAt:now}}});
  assert.deepEqual(result.rejected,[]);return result.records;
}
function sell(state,now,quantity){
  const q=quote(exitDay,now,9.3),event={eventId:'sell-'+now,orderId:'sell-order-'+now,side:'sell',symbol:'600000',quantity,
    tradeDate:exitDay,timestamp:now,price:9.3};
  event.fillEvidence=createFillEvidence(q,{executionAt:now,executionKind:'automatic-paper',symbol:'600000',tradeDate:exitDay,price:9.3});
  state.account.events.push(event);state.account.positions['600000'].quantity-=quantity;state.account.positions['600000'].lots[0].quantity-=quantity;
  if(!state.account.positions['600000'].quantity)delete state.account.positions['600000'];
}
function fixture(t,initial=stamp(entryDay,'15:15:00')){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'execution-report-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const state={now:initial,primary:true,enabled:true},root=path.join(base,'private-reports');
  const options={root,clock:()=>state.now,canWrite:()=>state.primary&&state.enabled};
  return {base,root,state,options,store:createPaperExecutionReportStore(options)};
}
const reportInput=(now,state=book(),day=entryDay)=>({day,now,book:state,plans:[plan()],observations:[],conditionalOrders:[],
  sources:{archiveRevision:1,observationRevision:0,conditionalRevision:0,ledgerReadAt:now}});

test('checklist reads original pending/cancelled intents and ledger facts; no pending intention is a fill',t=>{
  const x=fixture(t,stamp(entryDay,'10:01:00')),p=plan(),b=book();
  const intents=createConditionalOrderStore({root:path.join(x.base,'intents'),clock:()=>x.state.now});
  const value=intents.create({requestId:'report-intent-001',plan:p,authorization:{mode:'local',principal:null,generation:0}},{readBook:()=>b});
  const input={day:entryDay,now:x.state.now,plans:[p],book:b,candidates:[card()]};
  assert.equal(buildPaperExecutionChecklist({...input,plans:[]}).items[0].state,'not-planned');
  assert.equal(buildPaperExecutionChecklist(input).items[0].state,'frozen');
  assert.equal(buildPaperExecutionChecklist({...input,conditionalOrders:value.orders}).items[0].state,'waiting-condition');
  const cancelled=intents.cancel({orderId:value.order.id,expectedRevision:value.revision},{readBook:()=>b});
  assert.equal(buildPaperExecutionChecklist({...input,conditionalOrders:cancelled.orders}).items[0].state,'frozen');
  const executed=buildPaperExecutionChecklist({...input,book:book(true)}).items[0];
  assert.equal(executed.state,'executed');assert.equal(executed.entry.eventId,'original-buy');
  assert.equal(executed.observation.riskStatus,'unknown');assert.equal(executed.review,null);
  const fake={...value.orders[0],status:'executed',fill:{eventId:'not-in-original-ledger'}};
  assert.equal(buildPaperExecutionChecklist({...input,conditionalOrders:[fake]}).items[0].state,'unknown');
  assert.equal(buildPaperExecutionChecklist({...input,book:null}).items[0].state,'unknown');
  assert.equal(b.account.events.length,0);
});

test('same-millisecond replacement intents follow original store order regardless of UUID; distinct timestamps retain chronological order',t=>{
  const x=fixture(t,stamp(entryDay,'10:01:00')),p=plan(),b=book(),bookBefore=JSON.stringify(b);
  const root=path.join(x.base,'intents'),intents=createConditionalOrderStore({root,clock:()=>x.state.now});
  const authorization={mode:'local',principal:null,generation:0},options={readBook:()=>b};
  const first=intents.create({requestId:'same-ms-intent-001',plan:p,authorization},options);
  intents.cancel({orderId:first.order.id,expectedRevision:first.revision},options);
  const second=intents.create({requestId:'same-ms-intent-002',plan:p,authorization},options);
  const projected=intents.read().orders,storedBefore=fs.readFileSync(path.join(root,'conditional-orders.json'));
  assert.deepEqual(projected.map(row=>row.id),[second.order.id,first.order.id],'original persisted append order is projected newest first');
  assert.deepEqual(projected.map(row=>row.status),['pending','cancelled']);
  assert.equal(projected[0].createdAt,projected[1].createdAt,'no clock advancement hides the tie');
  const ids=['cond-00000000-0000-4000-8000-000000000001','cond-ffffffff-ffff-4fff-8fff-ffffffffffff'];
  const input={day:entryDay,now:x.state.now,plans:[p],book:b};
  for(const pair of [ids,[...ids].reverse()]){
    const tied=projected.map((row,index)=>({...row,id:pair[index]})),before=JSON.stringify(tied);
    const result=buildPaperExecutionChecklist({...input,conditionalOrders:tied}).items[0];
    assert.equal(result.state,'waiting-condition');assert.equal(result.intent.id,tied[0].id);
    assert.equal(JSON.stringify(tied),before,'projection does not reorder or mutate its source');
    const later={...tied[0],createdAt:x.state.now+1,updatedAt:x.state.now+1};
    for(const rows of [[later,tied[1]],[tied[1],later]]){
      const different=buildPaperExecutionChecklist({...input,now:x.state.now+1,conditionalOrders:rows}).items[0];
      assert.equal(different.state,'waiting-condition');assert.equal(different.intent.id,later.id);
    }
  }
  assert.equal(JSON.stringify(b),bookBefore);
  assert.deepEqual(fs.readFileSync(path.join(root,'conditional-orders.json')),storedBefore,'readonly projection never rewrites original intentions');
});

test('real observed stop remains pending through partial exit; full exit clears risk without inventing a complete review',()=>{
  const b=book(true),trigger=stamp(exitDay,'10:00:00'),records=observed(b,exitDay,trigger,9.3),before=JSON.stringify(b);
  const input={day:exitDay,now:trigger,plans:[plan()],book:b,observations:records};
  const first=buildPaperExecutionChecklist(input).items[0];
  assert.equal(first.state,'risk-pending');assert.equal(first.risk[0].source,'tencent');assert.equal(first.risk[0].availability,'allowed');
  assert.equal(JSON.stringify(b),before);
  sell(b,trigger+5000,100);
  assert.equal(buildPaperExecutionChecklist({...input,now:trigger+5000}).items[0].state,'risk-pending');
  sell(b,trigger+10000,100);
  const last=buildPaperExecutionChecklist({...input,now:trigger+10000}).items[0];
  assert.equal(last.state,'executed');assert.equal(last.remainingQuantity,0);assert.equal(last.review,null);
  const report=buildPaperExecutionReport({...input,now:stamp(exitDay,'15:15:00')});
  assert.equal(report.score.score,null);assert.equal(report.score.unknown,1,'one trigger cannot prove the full stop observation interval');
});

test('daily report saves unknown evidence, persists late fills as a new version, supports as-of reads and is idempotent across restart',t=>{
  const x=fixture(t),empty=book(),firstAt=x.state.now;
  const first=x.store.save(reportInput(firstAt,empty));
  assert.equal(first.report.score.score,null);assert.equal(first.reportVersion,1);assert.equal(first.checklist.items[0].state,'frozen');
  const original=fs.readFileSync(path.join(x.root,'days',entryDay,'000001.json'));
  x.state.now+=3600000;
  const late=book(true),second=x.store.save(reportInput(x.state.now,late));
  assert.equal(second.reportVersion,2);assert.equal(second.report.score.score,100);
  assert.equal(second.checklist.items[0].state,'reviewed');assert.equal(second.checklist.items[0].review.recordedAt,x.state.now);
  assert.equal(second.previousReportHash,first.reportHash);assert.deepEqual(fs.readFileSync(path.join(x.root,'days',entryDay,'000001.json')),original);
  assert.equal(x.store.read({day:entryDay,asOf:firstAt}).report.score.score,null);
  assert.equal(x.store.history({day:entryDay}).versions.length,2);
  x.state.now+=60000;
  const reopened=createPaperExecutionReportStore(x.options),same=reopened.save(reportInput(x.state.now,late));
  assert.equal(same.reused,true);assert.equal(same.reportVersion,2);assert.equal(same.recordedAt,second.recordedAt);
  assert.equal(same.report.sources.ledger.receivedAt,second.recordedAt,'an unchanged input does not backdate or refresh the saved evidence time');
});

test('reading and saving reports leaves the actual authority ledger byte-identical and never creates private storage on denied/empty reads',t=>{
  const x=fixture(t),file=path.join(x.base,'original-pool.json');
  const account=createPaperApplicationService({file,clock:()=>x.state.now,calendar});account.initialize(10000);
  const before=fs.readFileSync(file),snapshot=account.read();
  assert.equal(x.store.read({day:entryDay}).status,'missing');assert.equal(fs.existsSync(x.root),false);
  x.state.primary=false;assert.throws(()=>x.store.save(reportInput(x.state.now,snapshot)),/原主实例/);
  assert.throws(()=>x.store.reserve({day:entryDay,now:x.state.now}),/原主实例/);assert.equal(fs.existsSync(x.root),false);
  x.state.primary=true;x.store.save(reportInput(x.state.now,snapshot));x.store.read({day:entryDay});
  assert.deepEqual(fs.readFileSync(file),before);assert.deepEqual(account.read(),snapshot);
  assert.equal(fs.statSync(path.join(x.root,'days',entryDay,'000001.json')).mode&0o777,0o600);
  assert.equal(fs.statSync(x.root).mode&0o777,0o700);
});

test('role revocation immediately before commit leaves no report; corrupt or linked report paths refuse reads and updates',t=>{
  const x=fixture(t),revoked=createPaperExecutionReportStore({...x.options,faultInjector:phase=>{
    if(phase==='before-report-write')x.state.primary=false;
  }});
  assert.throws(()=>revoked.save(reportInput(x.state.now)),/原主实例/);
  assert.equal(revoked.read({day:entryDay}).status,'missing');
  x.state.primary=true;x.store.save(reportInput(x.state.now));
  const file=path.join(x.root,'days',entryDay,'000001.json'),valid=fs.readFileSync(file),broken=JSON.parse(valid);
  broken.data.report.score.score=100;fs.writeFileSync(file,JSON.stringify(broken));const bad=fs.readFileSync(file);
  assert.throws(()=>x.store.read({day:entryDay}),/完整性/);assert.throws(()=>x.store.save(reportInput(x.state.now)),/完整性/);
  assert.deepEqual(fs.readFileSync(file),bad);fs.writeFileSync(file,valid);
  const outside=path.join(x.base,'outside');fs.mkdirSync(outside,{mode:0o700});
  const linked=path.join(x.base,'linked');fs.symlinkSync(outside,linked);
  assert.throws(()=>createPaperExecutionReportStore({root:linked}),/符号链接/);
});

test('the report process lock rejects an overlapping writer; repeated identical saves produce one immutable version',t=>{
  const x=fixture(t),inputFile=path.join(x.base,'input.json'),modulePath=require.resolve('../src/core/paper-execution-report-store');
  fs.writeFileSync(inputFile,JSON.stringify(reportInput(x.state.now)),{mode:0o600});let other;
  const first=createPaperExecutionReportStore({...x.options,faultInjector:phase=>{
    if(phase!=='before-report-write')return;
    const script=`const fs=require('node:fs');const {createPaperExecutionReportStore}=require(process.argv[1]);const input=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));try{createPaperExecutionReportStore({root:process.argv[2],clock:()=>input.now,canWrite:()=>true}).save(input);process.exitCode=3;}catch(e){if(!/正在处理/.test(e.message))throw e;}`;
    other=spawnSync(process.execPath,['-e',script,modulePath,x.root,inputFile],{encoding:'utf8',timeout:15000});
  }});
  first.save(reportInput(x.state.now));assert.equal(other.status,0,other.stderr);
  assert.equal(x.store.save(reportInput(x.state.now)).reused,true);assert.equal(x.store.history({day:entryDay}).total,1);
});

test('durable attempt reservations survive crash/restart, enforce backoff/limits and reject corrupt run journals',t=>{
  const x=fixture(t,stamp(exitDay,'00:15:00'));
  const first=x.store.reserve({day:entryDay,now:x.state.now});assert.equal(first.reserved,true);
  let reopened=createPaperExecutionReportStore(x.options);
  assert.equal(reopened.reserve({day:entryDay,now:x.state.now}).status,'backoff');
  assert.equal(reopened.schedule().attempts[0].completed,false);
  for(let i=1;i<MAX_TARGET_RUNS_PER_DAY;i++){
    x.state.now+=15*60000;reopened=createPaperExecutionReportStore(x.options);
    const attempt=reopened.reserve({day:entryDay,now:x.state.now});assert.equal(attempt.reserved,true);
    reopened.complete(attempt,{status:'unavailable',reason:'来源暂缺'});
  }
  x.state.now+=15*60000;assert.equal(reopened.reserve({day:entryDay,now:x.state.now}).status,'target-daily-limit');
  assert.equal(reopened.schedule().attempts.length,MAX_TARGET_RUNS_PER_DAY);
  const file=path.join(x.root,'runs',exitDay,'000001.json');fs.appendFileSync(file,'invalid');
  assert.throws(()=>reopened.schedule(),/JSON|Unexpected/);
});

function runtimeFixture(x,{readArchive,readObservations}={}){
  const source={book:book(true),calls:[]};
  const options={clock:()=>x.state.now,isPrimary:()=>x.state.primary,enabled:()=>x.state.enabled,
    session:()=>({day:new Date(x.state.now+28800000).toISOString().slice(0,10).replaceAll('-',''),
      minute:new Date(x.state.now+28800000).getUTCHours()*60+new Date(x.state.now+28800000).getUTCMinutes()}),calendar,
    readArchive:readArchive||(async()=>{source.calls.push('archive');return {ok:true,state:{plans:[plan()],revision:1}};}),
    readBook:()=>{source.calls.push('ledger');return clone(source.book);},
    readObservations:readObservations||(async({day})=>{source.calls.push('observations:'+day);return {day,records:[],revision:0};}),
    readConditionalOrders:()=>{source.calls.push('intent');return {orders:[],revision:0};},store:x.store};
  return {source,options,runtime:createPaperExecutionReportRuntime(options)};
}

test('bounded close scheduler persists one day per job, discovers historical evidence and resumes from durable throttles',async t=>{
  const x=fixture(t,stamp(exitDay,'15:14:00')),r=runtimeFixture(x);
  assert.equal((await r.runtime.tick()).status,'waiting-close');assert.equal(r.source.calls.length,0);
  x.state.now+=60000;const first=await r.runtime.tick();assert.equal(first.status,'saved');assert.equal(first.lastResult.day,exitDay);
  const reads=r.source.calls.length;await r.runtime.tick();assert.equal(r.source.calls.length,reads);
  x.state.now+=5*60000;
  const restarted=createPaperExecutionReportRuntime(r.options),second=await restarted.tick();
  assert.equal(second.lastResult.day,entryDay);assert.equal(second.lastResult.score,100);
  assert.equal(x.store.read({day:exitDay}).reportVersion,1);assert.equal(x.store.read({day:entryDay}).reportVersion,1);
  x.state.now+=15*60000;const unchanged=await restarted.tick();
  assert.equal(unchanged.lastResult.day,exitDay);assert.equal(unchanged.status,'unchanged');
  assert.equal(x.store.read({day:exitDay}).reportVersion,1);
});

test('a 17:30 late ledger receipt still appends a new daily report after earlier successful checks and restart',async t=>{
  const x=fixture(t),r=runtimeFixture(x);r.source.book=book();
  const first=await r.runtime.tick();assert.equal(first.lastResult.score,null);const firstHash=first.lastResult.reportHash;
  for(let i=0;i<4;i++){x.state.now+=15*60000;await r.runtime.tick();}
  assert.equal(x.store.read({day:entryDay}).reportVersion,1);
  x.state.now=stamp(entryDay,'17:30:00');r.source.book=book(true);
  const reopened=createPaperExecutionReportRuntime(r.options),updated=await reopened.tick();
  assert.equal(updated.status,'saved');assert.equal(updated.lastResult.reportVersion,2);assert.equal(updated.lastResult.score,100);
  const daily=x.store.read({day:entryDay});assert.equal(daily.previousReportHash,firstHash);
  assert.equal(daily.recordedAt,stamp(entryDay,'17:30:00'));assert.equal(daily.report.sources.ledger.receivedAt,daily.recordedAt);
  assert.equal(x.store.schedule().attempts.length,6);
});

test('close scheduler records an attempt before await; revocation, concurrent ticks and bad source evidence cannot publish a report',async t=>{
  const x=fixture(t);let release,reads=0;
  const r=runtimeFixture(x,{readArchive:()=>{reads++;return new Promise(resolve=>{release=resolve;});}});
  const first=r.runtime.tick();await new Promise(setImmediate);
  assert.equal(x.store.schedule().attempts.length,1);await r.runtime.tick();assert.equal(reads,1);
  x.state.primary=false;release({ok:true,state:{plans:[plan()],revision:1}});
  assert.equal((await first).status,'disabled-or-replica');assert.equal(x.store.read({day:entryDay}).status,'missing');
  assert.equal(x.store.schedule().attempts[0].completed,false);
  x.state.primary=true;x.state.now+=15*60000;
  const failed=runtimeFixture(x,{readObservations:async()=>{throw Error('原观察链指纹损坏');}});
  const result=await failed.runtime.tick();assert.equal(result.status,'evidence-unavailable');assert.match(result.lastError,/指纹损坏/);
  assert.equal(x.store.read({day:entryDay}).status,'missing');assert.equal(x.store.schedule().attempts.length,2);
});

test('homepage checklist is memory-only, invalidates frozen/filled state, and never scans full observation journals',async t=>{
  const x=fixture(t,stamp(entryDay,'10:01:00'));let reads=0,current=book(),plans=[];
  const cache=createPaperExecutionChecklistCache({clock:()=>x.state.now,isPrimary:()=>x.state.primary,enabled:()=>x.state.enabled,
    readArchive:async()=>{reads++;return {ok:true,state:{plans:clone(plans),revision:1}};},readBook:()=>clone(current),
    readConditionalOrders:()=>({orders:[],revision:0}),readDailyReport:()=>({status:'missing'})});
  for(let i=0;i<50;i++)assert.equal(cache.read({day:entryDay,candidates:[card()]}).items[0].state,'unknown');
  assert.equal(reads,0);await cache.tick();assert.equal(reads,1);
  for(let i=0;i<50;i++)assert.equal(cache.read({day:entryDay,candidates:[card()]}).items[0].state,'not-planned');
  await cache.tick();assert.equal(reads,1);
  plans=[plan()];cache.invalidate();assert.equal(cache.read({day:entryDay,candidates:[card()]}).items[0].state,'unknown');
  await cache.tick();assert.equal(cache.read({day:entryDay,candidates:[card()]}).items[0].state,'frozen');
  current=book(true);cache.invalidate();await cache.tick();assert.equal(cache.read({day:entryDay}).items[0].state,'executed');
  x.state.enabled=false;assert.equal(cache.read({day:entryDay,candidates:[card()]}).status,'disabled-or-replica');
  const before=reads;await cache.tick();assert.equal(reads,before);assert.equal(fs.existsSync(x.root),false);
});

test('only complete persisted daily assessment marks reviewed, including after a live-cache restart',async t=>{
  const x=fixture(t),b=book(),records=[];
  for(const [start,end] of sessions(entryDay))for(let at=start;at<end;at+=15000)records.push(...observed(b,entryDay,at,10.5));
  const saved=x.store.save({...reportInput(x.state.now,b),observations:records});
  assert.equal(saved.report.score.score,100);assert.equal(saved.checklist.items[0].state,'reviewed');
  const cache=createPaperExecutionChecklistCache({clock:()=>x.state.now,isPrimary:()=>true,enabled:()=>true,
    readArchive:async()=>({ok:true,state:{plans:[plan()],revision:1}}),readBook:()=>b,
    readConditionalOrders:()=>({orders:[],revision:0}),readDailyReport:({day})=>x.store.read({day})});
  cache.read({day:entryDay});await cache.tick();
  const item=cache.read({day:entryDay}).items[0];assert.equal(item.state,'reviewed');assert.equal(item.review.reportHash,saved.reportHash);
  assert.equal(item.review.facts[0].status,'符合');assert.equal(item.review.coverageComplete,true);
  assert.throws(()=>buildPaperExecutionReport({...reportInput(stamp(entryDay,'14:59:00'),b)}),/收盘/);
  assert.throws(()=>buildPaperExecutionReport({...reportInput(x.state.now,b),sources:{ledgerReadAt:x.state.now+1}}),/时点/);
});

test('execution checklist keeps unknown on shared-worker contention and retries only in the existing bounded background loop',async t=>{
  const x=fixture(t,stamp(entryDay,'10:01:00'));let reads=0,mono=0,admit=false;
  const cache=createPaperExecutionChecklistCache({clock:()=>x.state.now,monotonicClock:()=>mono,isPrimary:()=>true,enabled:()=>true,
    readArchive:async()=>{reads++;return admit?{ok:true,state:{plans:[],revision:1}}:{ok:false,httpStatus:503,code:'WORKSPACE_BUSY'};},
    readBook:()=>book(),readConditionalOrders:()=>({orders:[],revision:0}),readDailyReport:()=>({status:'missing'})});
  const query={day:entryDay,candidates:[card()]};
  assert.equal(cache.read(query).items[0].state,'unknown');await cache.tick();
  assert.equal(reads,1);assert.equal(cache.read(query).items[0].state,'unknown');
  for(let i=0;i<30;i++){cache.read(query);await cache.tick();}
  assert.equal(reads,1,'page reads and repeated ticks before the deadline do not dispatch more work');
  for(let i=1;i<=3;i++){mono=i*1000;await cache.tick();assert.equal(cache.read(query).items[0].state,'unknown');}
  assert.equal(reads,4);admit=true;mono=100000;await cache.tick();
  assert.equal(reads,4,'exhausted contention budget waits for the regular refresh interval');
  x.state.now+=60000;await cache.tick();assert.equal(reads,5);
  assert.equal(cache.read(query).items[0].state,'not-planned','only an actual successful original archive read supports the negative statement');
  assert.equal(fs.existsSync(x.root),false);
});

test('read-only checklist and score expose a paper fill only from its execution time', () => {
  const p = plan(), ledger = book(true), original = JSON.stringify(ledger);
  const fill = ledger.account.events[0];
  const at = fill.timestamp;
  const input = {day: entryDay, book: ledger, plans: [p]};
  const {paperExecutionScore} = require('../src/core/paper-decision-plan');
  const earlier = buildPaperExecutionChecklist({...input, now: at - 1}).items[0];
  const noFill = {...input, book: book(), now: at - 1};
  assert.deepEqual(earlier, buildPaperExecutionChecklist(noFill).items[0]);
  assert.deepEqual(paperExecutionScore({...input, now: at - 1}).rows, paperExecutionScore(noFill).rows);
  const observed = buildPaperExecutionChecklist({...input, now: at}).items[0];
  assert.deepEqual([observed.state, observed.entry.eventId, observed.entry.price], ['executed', fill.eventId, fill.price]);

  const second = {...fill, eventId: 'additional-later-fill', timestamp: at + 1000};
  const newer = {...ledger, account: {...ledger.account, events: [fill, second]}};
  assert.deepEqual(buildPaperExecutionChecklist({...input, book: newer, now: at}).items[0], observed);
  assert.deepEqual(paperExecutionScore({...input, book: newer, now: at}).rows, paperExecutionScore({...input, now: at}).rows);
  assert.equal(buildPaperExecutionChecklist({...input, book: newer, now: second.timestamp}).items[0].state, 'unknown');
  const undated = {...ledger, account: {...ledger.account, events: [{...fill, timestamp: null}]}};
  const unresolved = buildPaperExecutionChecklist({...input, book: undated, now: at}).items[0];
  assert.equal(unresolved.state, 'unknown');
  assert.equal(unresolved.entry, null);
  const uncertainScore = paperExecutionScore({...input, book: undated, now: at}).rows[0];
  assert.equal(uncertainScore.entryDay, null);
  assert.ok(uncertainScore.facts.every(fact => fact.status === '资料不足'));
  assert.equal(JSON.stringify(ledger), original);
});

test('primary authority revision fences cached and already scheduled private checklist reads',async t=>{
  const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
  const x=fixture(t,stamp(entryDay,'10:01:00'));
  let resolveArchive,wait=false,bookReads=0;
  const response={ok:true,state:{plans:[plan()],revision:1}};
  const cache=createPaperExecutionChecklistCache({clock:()=>x.state.now,isPrimary:()=>x.state.primary,enabled:()=>x.state.enabled,
    readArchive:()=>wait?new Promise(resolve=>{resolveArchive=resolve;}):response,
    readConditionalOrders:()=>({orders:[]}),readBook:()=>{bookReads++;return book(true);},readDailyReport:()=>null});
  const query={day:entryDay,candidates:[card()]};
  cache.read(query);await cache.tick();assert.equal(cache.read(query).items[0].state,'executed');
  revokeNoticeAuthority();assert.equal(cache.read(query).items[0].state,'unknown');
  wait=true;const pending=cache.tick();revokeNoticeAuthority();resolveArchive(response);await pending;
  assert.equal(bookReads,1);assert.equal(cache.read(query).items[0].state,'unknown');
  wait=false;await cache.tick();assert.equal(cache.read(query).items[0].state,'executed');
  x.state.enabled=false;assert.equal(cache.read(query).status,'disabled-or-replica');
  x.state.enabled=true;assert.equal(cache.read(query).items[0].state,'unknown');
});

test('out-of-order plan observations keep the latest quote and invalid batches cannot commit a prefix',async t=>{
  const at=stamp(entryDay,'10:01:00'),x=fixture(t,at),b=book();
  const cache=createPaperExecutionChecklistCache({clock:()=>x.state.now,isPrimary:()=>true,enabled:()=>true,
    readArchive:()=>({ok:true,state:{plans:[plan()]}}),readConditionalOrders:()=>({orders:[]}),readBook:()=>b,readDailyReport:()=>null});
  const older=observed(b,entryDay,at-3000),newer=observed(b,entryDay,at-2000);
  cache.observe({records:[...newer,...older]});
  assert.throws(()=>cache.observe({records:[...observed(b,entryDay,at-1000),{}]}));
  cache.read({day:entryDay});await cache.tick();
  assert.equal(cache.read({day:entryDay}).items[0].observation.lastObservedAt,at-2000);
});

test('homepage checklist diagnostics with private storage failures expose no raw error details',async t=>{
  const x=fixture(t),cache=createPaperExecutionChecklistCache({clock:()=>x.state.now,isPrimary:()=>true,enabled:()=>true,
    readArchive:()=>{throw Error('internal-path-fixture');},readConditionalOrders:()=>({orders:[]}),readBook:()=>book(),readDailyReport:()=>null});
  cache.read({day:entryDay});await cache.tick();assert.doesNotMatch(JSON.stringify([cache.read({day:entryDay}),cache.status()]),/internal-path-fixture/);
  assert.match(cache.status().lastError,/暂不可用/);
});

test('L31 original dated paper activity is read from durable reports without rewriting selected sample or ledger',t=>{
 const x=fixture(t),file=path.join(x.base,'account.json');let now=stamp(entryDay,'09:30:00');
 const app=createPaperApplicationService({file,clock:()=>now,calendar});
 app.initialize(100000);
 const order={orderId:'l31-buy',symbol:'600000',side:'buy',quantity:100,limitPrice:10.2,tradeDate:entryDay};
 const simulated=(day,price)=>({symbol:'600000',tradeDate:day,timestamp:now,source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:100000,price,lowerLimit:9,upperLimit:11});
 app.submit(order);now=stamp(entryDay,'10:00:00');app.fill(order.orderId,'l31-buy-event',simulated(entryDay,10));
 const firstBook=app.read(),first=x.store.save(reportInput(x.state.now,firstBook));
 const reader=require('../src/core/daily-trade-review').dailyAccountReview;
 const early=reader({executionRoot:x.root,day:entryDay,now:x.state.now-1});
 assert.equal(early.paper.status,'time-unverifiable');
 const read=(day,at=x.state.now)=>reader({executionRoot:x.root,day,now:at});
 const review=read(entryDay);
 assert.equal(review.paper.status,'dated-ledger-activity');assert.equal(review.paper.counts,null);
 assert.equal(review.paper.activity.counts.datedFills,1);assert.equal(review.paper.activity.operations[0].eventId,'l31-buy-event');
 assert.equal(review.paper.activity.operations[0].planId,null);assert.equal(review.paper.activity.operations[0].quoteMode,'simulated');
 assert.equal(review.paper.activity.counts.feesCents,500);assert.equal(review.paper.activity.sourceReceipt.reportHash,first.reportHash);
 assert.equal(review.paper.activity.fullAccountCoverage,false);assert.equal(review.selectedDenominatorChanged,false);
 now=stamp(exitDay,'10:00:00');app.submit({...order,orderId:'l31-sell',side:'sell',limitPrice:10,tradeDate:exitDay});
 app.fill('l31-sell','l31-sell-event',simulated(exitDay,10.5));
 const b=app.read(),before=fs.readFileSync(file);x.state.now=stamp(exitDay,'15:15:00');
 const saved=x.store.save(reportInput(x.state.now,b,exitDay)),sale=read(exitDay);
 assert.equal(sale.paper.activity.counts.datedFills,1);assert.equal(sale.paper.activity.operations[0].eventId,'l31-sell-event');
 const ledger=b.account.events.find(e=>e.eventId==='l31-sell-event');
 assert.equal(sale.paper.activity.counts.realizedPnlCents,Math.round(ledger.realizedPnl*100));
 assert.equal(sale.paper.activity.counts.feesCents,Math.round(ledger.fee*100));assert.equal(sale.paper.activity.operations[0].planId,null);
 assert.equal(sale.paper.activity.sourceReceipt.reportHash,saved.reportHash);
 assert.deepEqual(read(entryDay,review.knowledgeAsOf),review);
 assert.deepEqual(fs.readFileSync(file),before);
 const {projectPaperDayActivity,readPaperDayActivity}=require('../src/core/paper-day-activity');
 assert.equal(projectPaperDayActivity({day:exitDay,throughAt:stamp(exitDay,'15:00:00'),ledgerReadAt:x.state.now,book:{...b,fingerprint:'0'.repeat(64)}}).status,'unavailable');
 assert.equal(projectPaperDayActivity({day:exitDay,throughAt:stamp(exitDay,'15:00:00'),book:b}).status,'unavailable');
 assert.equal(readPaperDayActivity(saved,{day:exitDay,now:x.state.now-1}),null);
 const changed=clone(saved);changed.report.dayActivity.operations[0].feeCents=0;
 assert.equal(readPaperDayActivity(changed,{day:exitDay,now:x.state.now}),null);
});

test('L31 original account reset retains dated fills with a reused event ID in separate periods',t=>{
 const x=fixture(t),file=path.join(x.base,'account-epochs.json');let now=stamp(entryDay,'09:30:00');
 const app=createPaperApplicationService({file,clock:()=>now,calendar});
 const empty=()=>({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
 app.adoptLegacy(empty());
 function buy(day){
  app.submit({orderId:'l31-reset-order',symbol:'600000',side:'buy',quantity:100,limitPrice:10.2,tradeDate:day});
  now=stamp(day,'10:00:00');app.fill('l31-reset-order','l31-reset-fill',{symbol:'600000',tradeDate:day,timestamp:now,
   source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:100000,price:10,lowerLimit:9,upperLimit:11});
 }
 buy(entryDay);
 now=stamp(exitDay,'09:30:00');app.saveLegacy(empty(),app.read().revision,{action:'reset'});
 buy(exitDay);const b=app.read(),before=fs.readFileSync(file),ledgerReadAt=stamp(exitDay,'15:15:00');
 assert.equal(b.archives.length,1);assert.equal(b.archives[0].account.events[0].eventId,b.account.events[0].eventId);
 const {projectPaperDayActivity}=require('../src/core/paper-day-activity');
 const item={state:'entered',planId,planVersion:'a'.repeat(64),decisionId:'b'.repeat(64),code:'600000',
  entry:{eventId:'l31-reset-fill',tradeDate:entryDay,executionAt:stamp(entryDay,'10:00:00'),quantity:100,price:10}};
 for(const [day,periodIndex] of [[entryDay,0],[exitDay,1]]){
  const slice=projectPaperDayActivity({day,throughAt:stamp(day,'15:00:00'),ledgerReadAt,book:b,items:[item]});
  assert.equal(slice.status,'observed-ledger-slice');assert.equal(slice.counts.datedFills,1);
  assert.equal(slice.operations[0].periodIndex,periodIndex);assert.equal(slice.operations[0].eventId,'l31-reset-fill');
  assert.equal(slice.operations[0].planId,null);assert.equal(slice.operations[0].planVersion,null);
  assert.equal(slice.operations[0].decisionId,null);assert.equal(slice.fullAccountCoverage,false);
 }
 assert.deepEqual(fs.readFileSync(file),before);
});


test('L31 dated activity rejects detached current and archived order-fill idempotency hashes even with a resealed book',t=>{
 const x=fixture(t),file=path.join(x.base,'l31-hash-index.json');let now=stamp(entryDay,'09:30:00');
 const app=createPaperApplicationService({file,clock:()=>now,calendar});
 const empty=()=>({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
 app.adoptLegacy(empty());
 function buy(day,orderId,eventId){
  app.submit({orderId,symbol:'600000',side:'buy',quantity:100,limitPrice:10.2,tradeDate:day});
  now=stamp(day,'10:00:00');app.fill(orderId,eventId,{symbol:'600000',tradeDate:day,timestamp:now,
   source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:100000,price:10,lowerLimit:9,upperLimit:11});
 }
 buy(entryDay,'hash-old-order','hash-old-fill');
 now=stamp(exitDay,'09:30:00');app.saveLegacy(empty(),app.read().revision,{action:'reset'});
 buy(exitDay,'hash-new-order','hash-new-fill');
 const original=app.read(),before=fs.readFileSync(file),ledgerReadAt=stamp(exitDay,'15:15:00');
 const {projectPaperDayActivity}=require('../src/core/paper-day-activity');
 const project=(book,day)=>projectPaperDayActivity({book,day,throughAt:stamp(day,'15:00:00'),ledgerReadAt});
 const reseal=book=>{delete book.fingerprint;book.fingerprint=require('node:crypto').createHash('sha256').update(JSON.stringify(book)).digest('hex');return book;};
 for(const day of [entryDay,exitDay])assert.equal(project(original,day).counts.datedFills,1);
 for(const [day,otherDay,archived,eventId] of [[entryDay,exitDay,true,'hash-old-fill'],[exitDay,entryDay,false,'hash-new-fill']]){
  const changed=clone(original),period=archived?changed.archives[0]:changed;
  period.account.eventHashes[eventId]=period.account.eventHashes[eventId]==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64);
  reseal(changed);
  const result=project(changed,day);
  assert.equal(result.status,'observed-ledger-slice');
  assert.deepEqual(result.operations,[]);
  assert.equal(result.counts.excluded,1);
  assert.equal(result.counts.feesCents,null);
  assert.equal(result.counts.realizedPnlCents,null);
  assert.equal(project(changed,otherDay).counts.datedFills,1,'independent valid period stays visible');
 }
 assert.deepEqual(fs.readFileSync(file),before);
});

function archivedOrderReplayFixture(t){
 const x=fixture(t),file=path.join(x.base,'l31-order-replay.json');let now=stamp(entryDay,'09:30:00');
 const app=createPaperApplicationService({file,clock:()=>now,calendar});
 const empty=()=>({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
 app.adoptLegacy(empty());
 function buy(day,orderId,eventId){
  app.submit({orderId,symbol:'600000',side:'buy',quantity:100,limitPrice:10.2,tradeDate:day});
  now=stamp(day,'10:00:00');app.fill(orderId,eventId,{symbol:'600000',tradeDate:day,timestamp:now,
   source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:100000,price:10,lowerLimit:9,upperLimit:11});
 }
 buy(entryDay,'replay-old-order','replay-old-fill');
 now=stamp(exitDay,'09:30:00');app.saveLegacy(empty(),app.read().revision,{action:'reset'});
 buy(exitDay,'replay-new-order','replay-new-fill');
 const original=app.read(),before=fs.readFileSync(file),ledgerReadAt=stamp(exitDay,'15:15:00');
 const {projectPaperDayActivity}=require('../src/core/paper-day-activity');
 const project=(book,day)=>projectPaperDayActivity({book,day,throughAt:stamp(day,'15:00:00'),ledgerReadAt});
 const reseal=book=>{delete book.fingerprint;book.fingerprint=require('node:crypto').createHash('sha256').update(JSON.stringify(book)).digest('hex');return book;};
 return {original,project,reseal,assertUnchanged:()=>assert.deepEqual(fs.readFileSync(file),before)};
}

test('L31 archived journal state must be replayable before the original fill is credited',t=>{
 const x=archivedOrderReplayFixture(t);
 assert.equal(x.project(x.original,entryDay).counts.datedFills,1);
 assert.equal(x.project(x.original,exitDay).counts.datedFills,1);
 const changed=clone(x.original),order=changed.archives[0].orders['replay-old-order'];
 order.state.fingerprint='0'.repeat(64);
 const slice=x.project(x.reseal(changed),entryDay);
 assert.equal(slice.status,'observed-ledger-slice');
 assert.deepEqual(slice.operations,[]);
 assert.equal(slice.counts.excluded,1);
 assert.equal(slice.counts.feesCents,null);
 assert.equal(slice.counts.realizedPnlCents,null);
 assert.equal(x.project(changed,exitDay).counts.datedFills,1);
 x.assertUnchanged();
});

test('L31 duplicate archived fill identity across order journals cannot be credited to either order',t=>{
 const x=archivedOrderReplayFixture(t);
 assert.equal(x.project(x.original,entryDay).counts.datedFills,1);
 const changed=clone(x.original),orders=changed.archives[0].orders;
 const duplicate=clone(orders['replay-old-order']);
 duplicate.order.orderId='replay-other-order';
 duplicate.events[0].orderId='replay-other-order';
 duplicate.state=require('../src/core/paper-order-state-machine').reducePaperOrderEvents(duplicate.order,duplicate.events);
 orders['replay-other-order']=duplicate;
 const slice=x.project(x.reseal(changed),entryDay);
 assert.equal(slice.status,'observed-ledger-slice');
 assert.deepEqual(slice.operations,[]);
 assert.equal(slice.counts.excluded,1);
 assert.equal(slice.counts.feesCents,null);
 assert.equal(slice.counts.realizedPnlCents,null);
 assert.equal(x.project(changed,exitDay).counts.datedFills,1);
 x.assertUnchanged();
});

test('a closed Sunday morning can persist Friday evidence without opening a Sunday position',async t=>{
 const x=fixture(t,stamp('2026-11-08','09:00:00')),r=runtimeFixture(x);
 const session=()=>({...r.options.session(),openDay:false,trading:false});
 const run=createPaperExecutionReportRuntime({...r.options,session});
 const saved=await run.tick();
 assert.equal(saved.status,'saved');
 assert.equal(saved.lastResult.day,entryDay);
 assert.deepEqual(x.store.days(),[entryDay]);
 assert.equal(saved.accountMutated,false);
 const restart=createPaperExecutionReportRuntime({...r.options,session});
 assert.equal((await restart.tick()).status,'backoff');
});

test('checklist applies partial fills once including the exact observation millisecond',()=>{
 const b=book(true),at=stamp(exitDay,'10:00:00');
 const before=observed(b,exitDay,at,9.3);
 sell(b,at+5000,100);
 const exact=observed(b,exitDay,at+5000,9.3);
 const after=observed(b,exitDay,at+10000,9.3);
 assert.deepEqual([...before,...exact,...after].map(r=>r.remainingQuantity),[200,100,100]);
 const input={day:exitDay,now:at+10000,plans:[plan()],book:b,observations:[...after,...before,...exact]};
 const original=structuredClone(input);
 assert.equal(buildPaperExecutionChecklist(input).items[0].remainingQuantity,100);
 assert.deepEqual(input,original);
});

test('checklist counts multiple sales at one cutoff but rejects a later journal reversal',()=>{
 const b=book(true),at=stamp(exitDay,'10:00:00');
 b.account.events[0].quantity=300;
 b.account.positions['600000'].quantity=300;
 b.account.positions['600000'].lots[0].quantity=300;
 const before=observed(b,exitDay,at-1,9.3);
 sell(b,at,100);
 const stale=observed(b,exitDay,at,9.3);
 sell(b,at,100);
 const last=b.account.events.at(-1);
 last.eventId+='-second';
 last.orderId+='-second';
 const exact=observed(b,exitDay,at,9.3);
 assert.deepEqual([...before,...stale,...exact].map(row=>row.remainingQuantity),[300,200,100]);
 const input={day:exitDay,now:at+1,plans:[plan()],book:b,observations:[...exact,...before]};
 assert.equal(buildPaperExecutionChecklist(input).items[0].remainingQuantity,100);
 assert.throws(()=>buildPaperExecutionChecklist({...input,observations:stale}),/部分卖出数量不一致/);
 sell(b,at-1,100);
 const item=buildPaperExecutionChecklist(input).items[0];
 assert.equal(item.state,'unknown');
 assert.match(item.reason,/时点倒序/);
});
