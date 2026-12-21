'use strict';
// Defect batch A: (P0) corporate-action-unknown windows must enter collection
// demand and heal when a producer finally declares the evidence, without ever
// promoting unknown to observed; (P1) an unavailable calendar (past the
// bundled calendar's coverage, e.g. 2027) must fail closed and never
// overwrite an already observed receipt with calendar-unknown.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {captureProducerPublication,freezeProducerPublication}=require('../src/core/pick-producer-freeze');
const {appendEvent,readEvents}=require('../src/core/research-workspace-store');
const day='2026-10-30',at=Date.parse(day+'T10:10:00+08:00'),code='600000';
const days=Array.from({length:33},(_,i)=>new Date(Date.UTC(2026,9,29+i)).toISOString().slice(0,10));
const sessions=days.filter(d=>d>day&&![0,6].includes(new Date(d+'T00:00:00Z').getUTCDay())).slice(0,20);
const close=d=>Date.parse(d+'T15:10:00+08:00'),end=d=>Date.parse(d+'T16:10:00+08:00'),after=end(sessions.at(-1));
// Collector-like bar: the public collector declares corporateActions unknown
// and writes no corporateAction / corporateActionKnownAt at all.
const rawBar=d=>({date:d,open:10,high:12,low:9,close:10.5,volume:100,knownAt:close(d)+1000});
const declaredBar=d=>({...rawBar(d),corporateAction:false,corporateActionKnownAt:close(d)});
function setup(t,codes=[code]){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-defect-a-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const calendarFile=path.join(dir,'test-calendar.json');
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-test-calendar',from:days[0],to:days.at(-1),firstObservedAt:'2026-10-28T12:00:00+08:00',sessions:days.map(date=>({date,open:![0,6].includes(new Date(date+'T00:00:00Z').getUTCDay())}))}));
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize:()=>true,calendarFile,serial:0};
 const board={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'fixture',scan:{status:'finished',validQuotes:codes.length,examined:codes.length},weather:{status:'green'},reasons:[],reviewControls:[],
  cards:codes.map((c,i)=>({code:c,authority:'fayo-decision-center',day,decisionId:String(i+1).repeat(64),reason:'原选择',priceBasis:'unadjusted',plan:{decisionId:String(i+1).repeat(64),buyLow:9,buyHigh:10,target:12,stop:8},quoteBasis:{code:c,price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}))};
 freezeBoard(cfg.root,board,{now:at,authorize:cfg.authorize,calendarFile});
 return cfg;
}
function observe(cfg,rows,when=after,symbol=code){
 return appendEvent(cfg.workspaceRoot,'analysis',{asOf:when-500,symbol,provider:'tencent',priceBasis:'unadjusted',observationHash:'f'.repeat(64),bars:rows},{requestId:'observation_'+(++cfg.serial),now:when});
}
const review=(cfg,save=true,now=after+1000,extra={})=>dailyReview({...cfg,now,save,...extra});
const missingCalendar=cfg=>path.join(path.dirname(cfg.root),'no-such-calendar.json');

test('P0 collector-like bars stay corporate-action-unknown with labelled unadjusted raw change, never observed',t=>{
 const cfg=setup(t);observe(cfg,sessions.map(rawBar));
 const r=review(cfg);
 for(const w of r.rows[0].windows){
  assert.equal(w.status,'corporate-action-unknown');
  assert.equal(w.changePct,null);
  assert.ok(Math.abs(w.rawChangePct-5)<1e-8);
  assert.equal(w.rawChangePctBasis,'unadjusted');
  assert.equal(w.corporateActionEvidence,'unknown');
  assert.deepEqual(w.corporateActionUnknownDates,sessions.slice(0,w.days));
 }
 assert.equal(r.counts.observed,0);assert.equal(r.counts.unknown,1);
});

test('P0 declared corporate-action evidence heals unknown windows; defined contradiction still conflicts',t=>{
 const cfg=setup(t);observe(cfg,sessions.map(rawBar));
 assert.equal(review(cfg).rows[0].windows[0].status,'corporate-action-unknown');
 // A later full archive that finally declares false+knownAt is evidence
 // completion, not a conflict with the earlier unknown archive.
 observe(cfg,sessions.map(declaredBar),after+100000);
 const healed=review(cfg,true,after+101000);
 for(const w of healed.rows[0].windows){
  assert.equal(w.status,'observed');assert.ok(Math.abs(w.changePct-5)<1e-8);
  assert.equal(w.corporateActionEvidence,'declared-no-action');
  assert.equal(w.corporateActionUnknownDates,undefined);
 }
 assert.equal(healed.counts.observed,1);
 // false -> true is a defined contradiction and must conflict, not heal.
 const cfg2=setup(t);observe(cfg2,sessions.map(declaredBar));
 observe(cfg2,sessions.map(d=>({...declaredBar(d),corporateAction:true})),after+100000);
 assert.equal(review(cfg2,true,after+101000).rows[0].windows[0].status,'conflict');
});

test('P0 central worker demand includes corporate-action-unknown, missing bars first',async t=>{
 const cfg=setup(t,[code,'600001']);
 observe(cfg,[rawBar(sessions[0])],end(sessions[0]));
 const jobs=require('../src/server/research-workspace-job');
 const {authorize:unused,...paths}=cfg;
 const result=await jobs.runWorkspaceJob({...paths,action:'daily-pick-update',through:sessions[0],
  now:end(sessions[0])+1000,guardWorkspaceWrite:true},{authorize:()=>true});
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.deepEqual(result.result.needed,[{symbol:'600001',provider:'tencent'},{symbol:code,provider:'tencent'}]);
});

test('P0 producer demand includes corporate-action-unknown and heals on declaration',t=>{
 const cfg=setup(t);
 const raw={code,price:10,quoteSource:'tencent',tradeDate:day,quoteAt:at-1000,receivedAt:at-999,priceBasis:'unadjusted',canTrade:false};
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[raw],strategyVersion:'fixture',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:at});
 freezeProducerPublication(cfg.root,publication,{now:at,authorize:cfg.authorize,calendarFile:cfg.calendarFile});
 observe(cfg,sessions.map(rawBar));
 const unknown=review(cfg);
 assert.ok(unknown.producerReview.rows[0].tasks.every(task=>task.status==='corporate-action-unknown'&&task.changePct===null));
 assert.deepEqual(unknown.producerReview.needed,[{symbol:code,provider:'tencent',target:sessions[0]}]);
 observe(cfg,sessions.map(declaredBar),after+100000);
 const healed=review(cfg,true,after+101000);
 assert.ok(healed.producerReview.rows[0].tasks.every(task=>task.status==='observed'));
 assert.deepEqual(healed.producerReview.needed,[]);
});

test('P1 unavailable calendar preserves observed central and producer receipts on save and read',t=>{
 const cfg=setup(t);
 const raw={code,price:10,quoteSource:'tencent',tradeDate:day,quoteAt:at-1000,receivedAt:at-999,priceBasis:'unadjusted',canTrade:false};
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[raw],strategyVersion:'fixture',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:at});
 freezeProducerPublication(cfg.root,publication,{now:at,authorize:cfg.authorize,calendarFile:cfg.calendarFile});
 observe(cfg,sessions.map(declaredBar));
 const first=review(cfg);
 assert.ok(first.rows[0].windows.every(w=>w.status==='observed'));
 // Sweep save past calendar coverage: no fabricated sessions, no downgrade.
 const swept=review(cfg,true,after+200000,{calendarFile:missingCalendar(cfg)});
 assert.equal(swept.rows[0].calendarStatus,'unavailable');
 assert.ok(swept.rows[0].windows.every(w=>w.status==='observed'&&w.calendarPreserved===true&&Math.abs(w.changePct-5)<1e-8));
 assert.equal(swept.counts.observed,1);assert.equal(swept.counts.unknown,0);
 assert.ok(swept.producerReview.rows[0].tasks.every(task=>task.status==='observed'&&task.calendarPreserved===true));
 assert.deepEqual(swept.producerReview.needed,[]);
 const journal=path.join(cfg.root,day);
 const latestOutcomes=readEvents(journal).filter(e=>e.data.type==='daily-pick-outcomes').at(-1);
 assert.ok(latestOutcomes.data.facts[0][3].every(w=>w.status==='observed'));
 const latestProducer=readEvents(journal).filter(e=>e.data.type==='daily-pick-producer-outcomes').at(-1);
 assert.ok(latestProducer.data.facts[0].tasks.every(task=>task.observation[0]==='observed'));
 // Read path past coverage also keeps the observed receipt.
 const read=review(cfg,false,after+300000,{calendarFile:missingCalendar(cfg)});
 assert.ok(read.rows[0].windows.every(w=>w.status==='observed'));
 assert.equal(read.counts.observed,1);
});

test('P1 unavailable calendar without a prior observed receipt stays honest calendar-unknown',t=>{
 const cfg=setup(t);observe(cfg,sessions.map(declaredBar));
 const r=review(cfg,true,after+1000,{calendarFile:missingCalendar(cfg)});
 assert.ok(r.rows[0].windows.every(w=>w.status==='calendar-unknown'&&w.changePct===null&&w.target===null));
 assert.equal(r.counts.observed,0);assert.equal(r.counts.unknown,1);
 assert.equal(r.rows[0].calendarStatus,'unavailable');
 assert.ok(r.rows[0].calendarReason);
});

test('P1 tampered observed receipt is not preserved under an unavailable calendar',t=>{
 const cfg=setup(t);observe(cfg,sessions.map(declaredBar));
 const first=review(cfg),journal=path.join(cfg.root,day);
 const original=readEvents(journal).find(e=>e.hash===first.reviewHash),data=structuredClone(original.data);
 for(const w of data.facts[0][3])w.changePct=30;
 appendEvent(journal,'diagnostic',data,{requestId:'tampered_review',now:after+2000});
 const r=review(cfg,true,after+3000,{calendarFile:missingCalendar(cfg)});
 assert.ok(r.rows[0].windows.every(w=>w.status==='calendar-unknown'&&w.changePct===null));
 assert.equal(r.counts.observed,0);
});

test('an unknown action cannot mask conflicting declarations at target or inside longer windows',t=>{
 for(const unknownFirst of [true,false]){
  const cfg=setup(t),raw=sessions.map(rawBar),declared=sessions.map(declaredBar);
  const action=declared.map((bar,i)=>({...bar,corporateAction:i===0}));
  (unknownFirst?[raw,action,declared]:[declared,action,raw]).forEach((bars,i)=>observe(cfg,bars,after+i*100000));
  const windows=review(cfg,true,after+201000).rows[0].windows;
  assert.deepEqual(windows.map(w=>w.status),Array(5).fill('conflict'));
  assert.ok(windows.every(w=>w.changePct===null));
 }
});

function bothReviews(t){
 const cfg=setup(t);
 const raw={code,price:10,quoteSource:'tencent',tradeDate:day,quoteAt:at-1000,receivedAt:at-999,priceBasis:'unadjusted',canTrade:false};
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[raw],strategyVersion:'fixture',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:at});
 freezeProducerPublication(cfg.root,publication,{now:at,authorize:cfg.authorize,calendarFile:cfg.calendarFile});
 observe(cfg,sessions.map(declaredBar));review(cfg);
 return cfg;
}
test('a missing calendar never overrides a later contradictory archive in either review',t=>{
 const cfg=bothReviews(t);
 observe(cfg,sessions.map(d=>({...declaredBar(d),close:11})),after+2000);
 const r=review(cfg,true,after+3000,{calendarFile:missingCalendar(cfg)});
 for(const windows of [r.rows[0].windows,r.producerReview.rows[0].tasks])
  assert.ok(windows.every(w=>w.status==='conflict'&&w.changePct===null));
});
test('an available calendar rejecting the frozen day takes precedence over an old receipt',t=>{
 const cfg=bothReviews(t),calendar=JSON.parse(fs.readFileSync(cfg.calendarFile));
 calendar.sessions.find(r=>r.date===day).open=false;
 fs.writeFileSync(cfg.calendarFile,JSON.stringify(calendar));
 const r=review(cfg,true,after+3000);
 assert.equal(r.rows[0].calendarStatus,'available');
 for(const windows of [r.rows[0].windows,r.producerReview.rows[0].tasks])
  assert.ok(windows.every(w=>w.status!=='observed'&&!w.calendarPreserved));
});
test('valid journal hashes cannot authenticate altered producer math, duplicated tasks or substituted identity',t=>{
 for(const mutate of [f=>{for(const w of f.tasks)w.observation[1]=99;},
   f=>{f.tasks.push(...structuredClone(f.tasks));},f=>{f.code='600001';},f=>{f.firstFreezeHash='f'.repeat(64);} ]){
  const cfg=bothReviews(t),journal=path.join(cfg.root,day);
  const data=structuredClone(readEvents(journal).filter(e=>e.data.type==='daily-pick-producer-outcomes').at(-1).data);
  mutate(data.facts[0]);data.checkedAt=after+2000;
  data.key=require('../src/core/research-workspace-store').digest([data.sourceHashes,data.facts,data.outcomeReceipts,data.sessionWindows]);
  appendEvent(journal,'diagnostic',data,{requestId:'tampered_producer',now:data.checkedAt});
  const r=review(cfg,true,after+3000,{calendarFile:missingCalendar(cfg)});
  assert.ok(r.producerReview.rows[0].tasks.every(w=>w.status!=='observed'&&w.changePct===null));
 }
});

test('an unversioned T+1 receipt cannot substitute later dates or throw on malformed dates',t=>{
 for(const dates of [[sessions[8]],'bad']){
  const cfg=setup(t);observe(cfg,sessions.map(declaredBar));
  const first=review(cfg),journal=path.join(cfg.root,day);
  const data=structuredClone(readEvents(journal).find(e=>e.hash===first.reviewHash).data);
  const w=data.facts[0][3][0];delete w.windowEvidenceVersion;w.windowEvidenceDates=dates;
  appendEvent(journal,'diagnostic',data,{requestId:'tampered_legacy',now:after+2000});
  const result=review(cfg,true,after+3000,{calendarFile:missingCalendar(cfg)});
  assert.equal(result.rows[0].windows[0].status,'calendar-unknown');
 }
});

test('a real later close cannot replace T+1 under a missing calendar, even with coherent price arithmetic',t=>{
 const cfg=setup(t);
 observe(cfg,sessions.map((date,i)=>({...declaredBar(date),close:i===8?11.5:10.5})));
 const first=review(cfg),journal=path.join(cfg.root,day);
 const data=structuredClone(readEvents(journal).find(e=>e.hash===first.reviewHash).data);
 const w=data.facts[0][3][0];
 w.target=sessions[8];w.windowEvidenceDates=[w.target];w.ohlc.close=11.5;
 w.rawChangePct=w.changePct=(11.5/10-1)*100;
 appendEvent(journal,'diagnostic',data,{requestId:'changed_target',now:after+2000});
 for(const save of [false,true]){
  const r=review(cfg,save,after+3000,{calendarFile:missingCalendar(cfg)});
  assert.equal(r.rows[0].windows[0].status,'calendar-unknown');
  assert.equal(r.counts.observed,0);
 }
});

test('mixed publication dates share the calendar but preserve separate registered windows',t=>{
 const cfg=setup(t),when=Date.parse(day+'T09:25:00+08:00');
 cfg.root=path.join(path.dirname(cfg.root),'mixed');
 const rows=[days[0],day].map((d,i)=>({code:'60000'+i,price:10,priceBasis:'unadjusted',canTrade:false,
  researchEvidence:{source:'tencent',tradeDate:d,receivedAt:when-500}}));
 const pub=captureProducerPublication({producer:'trendScan',sourceDay:day,completePublishedList:false,
  strategyVersion:'fixture',rows},{capturedAt:when});
 freezeProducerPublication(cfg.root,pub,{now:when,authorize:cfg.authorize,calendarFile:cfg.calendarFile});
 for(const row of rows)observe(cfg,[day,...sessions].map(declaredBar),after,row.code);
 for(const r of [review(cfg),review(cfg,true,after+2000,{calendarFile:missingCalendar(cfg)})]){
  const tasks=r.producerReview.rows.map(row=>row.tasks);
  assert.deepEqual(tasks.map(set=>set[0].target),[day,sessions[0]]);
  assert.equal(tasks.flat().filter(task=>task.status==='observed').length,10);
 }
});

test('declared corporate action blocks attribution without demanding identical price data again',async t=>{
 const cfg=setup(t);
 const raw={code,price:10,quoteSource:'tencent',tradeDate:day,quoteAt:at-1000,receivedAt:at-999,priceBasis:'unadjusted',canTrade:false};
 const pub=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[raw],strategyVersion:'fixture',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:at});
 freezeProducerPublication(cfg.root,pub,{now:at,authorize:cfg.authorize,calendarFile:cfg.calendarFile});
 const bars=sessions.map(declaredBar);
 bars[0].corporateAction=true;
 bars[1]=rawBar(sessions[1]);
 observe(cfg,bars);
 const {reviewWindowText}=await import('../public/nova/daily-pick-review.mjs');
 const {producerWindowReadout}=await import('../public/nova/producer-review-readout.mjs');
 const saved=review(cfg);
 for(const r of [saved,review(cfg,false,after+2000)]){
  assert.equal(r.counts.observed,0);
  assert.equal(r.counts.unknown,1);
  assert.deepEqual(r.producerReview.needed,[]);
  const row=r.rows[0],publication=r.producerReview.rows[0];
  for(const w of [...row.windows,...publication.tasks]){
   assert.equal(w.status,'corporate-action-present');
   assert.equal(w.corporateActionEvidence,'declared-action');
   assert.deepEqual(w.corporateActionDates,[sessions[0]]);
   assert.deepEqual(w.corporateActionUnknownDates,w.days===1?undefined:[sessions[1]]);
   assert.equal(w.changePct,null);assert.equal(w.netReturn,null);
   assert.equal(w.order,null);assert.equal(w.touches,null);
   assert.equal(w.ohlc.close,10.5);
  }
  assert.match(reviewWindowText(row,row.windows[0]),/原档声明发生公司行为/);
  const text=reviewWindowText(row,row.windows[1]);
  assert.ok(text.includes('公司行为日 '+sessions[0])&&text.includes('声明待核日 '+sessions[1]));
  assert.match(producerWindowReadout(publication,publication.tasks[0]).label,/原档声明发生公司行为/);
 }
 const {authorize,...paths}=cfg;
 const job=await require('../src/server/research-workspace-job').runWorkspaceJob({...paths,action:'daily-pick-update',
  through:sessions.at(-1),now:after+3000,guardWorkspaceWrite:true},{authorize});
 assert.equal(job.ok,true);
 assert.equal(job.result.day,day);
 assert.deepEqual(job.result.needed,[]);
});

test('future action declaration is unavailable, not a known event or a trading result',t=>{
 const cfg=setup(t),bars=sessions.map(declaredBar);
 Object.assign(bars[0],{corporateAction:true,corporateActionKnownAt:after+500});
 observe(cfg,bars);
 const w=review(cfg).rows[0].windows[0];
 assert.equal(w.status,'corporate-action-unknown');
 assert.deepEqual(w.corporateActionUnknownDates,[sessions[0]]);
 assert.equal(w.corporateActionDates,undefined);
 assert.equal(w.changePct,null);assert.equal(w.touches,null);
});

test('a dated withdrawal and a future price clock cannot mature into a longer reviewed window',()=>{
 const {reviewOriginalPriceWindow:window}=require('../src/core/daily-pick-review');
 const pick={code,source:'tencent',priceBasis:'unadjusted',price:10};
 const event=(time,bars,extra={})=>({kind:'analysis',recordedAt:time,hash:'a'.repeat(64),
  data:{provider:pick.source,symbol:code,priceBasis:pick.priceBasis,observationHash:'b'.repeat(64),asOf:time-1,bars,...extra}});
 const data=sessions.map(declaredBar),valid=event(after,data);
 const early=end(sessions[0]);
 for(const days of [1,3,5,10,20]){
  const read=(events,dates=sessions)=>window(pick,dates,days,events,after,true);
  assert.equal(read([valid]).status,'observed');
  const drop=event(early,[],{feed:{withdrawnAt:early-10}});
  assert.equal(read([drop,valid]).status,'invalid-bar');
  assert.equal(read([event(early,[],{quality:{sourceConflict:true}}),valid]).status,'conflict');
  assert.equal(read([event(early,[],{symbol:'000001',revokedAt:early}),valid]).status,'observed');
  for(const patch of [{priceKnownAt:after+1},{revokedAt:after-1},{firstObservedAt:after+1},{withdrawnAt:early}]){
   const invalid=read([event(after,[{...data[0],...patch},...data.slice(1)])]);
   assert.equal(invalid.status,'invalid-bar');
   assert.equal(invalid.changePct,null);
   assert.equal(invalid.path,undefined);
  }
  if(days>1)assert.equal(read([valid],[sessions[0],...sessions]).status,'calendar-unknown');
 }
});
