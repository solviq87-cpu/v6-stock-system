'use strict';
// Batch 40 PR-C: #9 rerun consumer registry gaps, #10 frozen-signal
// next-session readback, #11 T+ horizon append precheck. Synthetic
// fixtures only; no acceptance is claimed for any condition.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DTL_RERUN_CONSUMERS,DTL_RERUN_CONSUMER_GAPS,dtlRerunRegistryReport}
 =require('../src/core/dtl-rerun-schedule');
const {DTL_READINESS_CATALOG,dtlRerunConsumerMap}
 =require('../src/core/dtl-data-receipt-readiness');
const {captureProducerPublication,freezeProducerPublication}
 =require('../src/core/pick-producer-freeze');
const {dailyReview,freezeBoard}=require('../src/core/daily-pick-review');
const {pickReviewHorizonPrecheck}=require('../src/core/pick-review-precheck');
const authorize=()=>true;
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-batch40c-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return{root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),
  authorize};
}

test('#9 registry gaps name every catalog key with its owner; no fake consumer',()=>{
 const registered=['fund-flow-receipt','extreme-session-coverage','index-breadth-same-window','recovery-dimension-series',
  'source-scope-receipt','producer-exclusion-receipt','auction-minute-method-receipt','event-original-receipt','recovery-contract-receipt','daily-eligibility-receipt',
  'trading-rule-contract-receipt','liquidity-original-receipt','frozen-cohort-maturity','long-window-regime-accumulation','intraday-minute-clock',
  'style-membership-pit','ablation-independent-sample'];
 assert.deepEqual(Object.keys(DTL_RERUN_CONSUMERS),registered);
 assert.equal(DTL_RERUN_CONSUMER_GAPS.length,DTL_READINESS_CATALOG.length-registered.length);
 assert.deepEqual(DTL_RERUN_CONSUMER_GAPS.map(g=>g.key),
  DTL_READINESS_CATALOG.filter(c=>!registered.includes(c.key)).map(c=>c.key));
 for(const gap of DTL_RERUN_CONSUMER_GAPS){
  const cat=DTL_READINESS_CATALOG.find(c=>c.key===gap.key);
  assert.equal(gap.owner,cat.owner);
  assert.deepEqual([...gap.conditionIds],cat.conditionIds);
  assert.deepEqual([...gap.missingActions],['consume','withdraw']);
  assert.equal(gap.gap,'no-original-consumer-in-repo');
 }
 const report=dtlRerunRegistryReport();
 assert.equal(report.totalKeys,DTL_READINESS_CATALOG.length);
 assert.equal(report.registeredConsume,registered.length);
 assert.equal(report.registeredWithdraw,registered.length);
 assert.equal(report.fullyRegistered,registered.length);
 assert.equal(report.gaps.length,report.totalKeys-registered.length);
 assert.equal(report.acceptanceClaimed,false);
 assert.deepEqual(report.gaps.map(g=>g.key),DTL_RERUN_CONSUMER_GAPS.map(g=>g.key));
 for(const key of registered){
  assert.equal(typeof DTL_RERUN_CONSUMERS[key].consume,'function');
  assert.equal(DTL_RERUN_CONSUMERS[key].consume({}).ok,false);
 }
 // A real injected handler clears only its own action from the gap list.
 const key=DTL_READINESS_CATALOG[0].key;
 const partial=dtlRerunRegistryReport({[key]:{consume:()=>({status:'ok'})}});
 assert.equal(partial.registeredConsume,1);
 assert.deepEqual(partial.gaps.find(g=>g.key===key).missingActions,
  ['withdraw']);
 const full=dtlRerunRegistryReport({[key]:{consume:()=>{},withdraw:()=>{}}});
 assert.equal(full.fullyRegistered,1);
 assert.equal(full.gaps.some(g=>g.key===key),false);
 assert.equal(dtlRerunConsumerMap(DTL_RERUN_CONSUMERS).registeredConsume,registered.length);
});

test('#10 producer freeze reads back next session with original identity, price, version',t=>{
 const cfg=setup(t),day='2026-11-20',next='2026-11-23';
 const at=Date.parse(day+'T18:45:00+08:00'),quoteAt=at-1000;
 const raw={code:'600000',name:'synthetic original',price:10.25,
  quoteSource:'tencent',tradeDate:day,quoteAt,receivedAt:quoteAt+1,
  priceBasis:'unadjusted',canTrade:false,calibrationCertified:false};
 const publication=captureProducerPublication({producer:'candidate-pool',
  sourceDay:day,rows:[raw],strategyVersion:'original-native-rule',
  ruleFingerprint:'a'.repeat(64),completePublishedList:true},
  {capturedAt:at});
 const frozen=freezeProducerPublication(cfg.root,publication,
  {now:at,authorize});
 const frozenRow=frozen.data.rows[0];
 // Next session (Monday) readback of Friday's freeze, before T+1 close.
 const read=dailyReview({...cfg,day,
  now:Date.parse(next+'T10:10:00+08:00')});
 const row=read.producerReview.rows[0];
 assert.equal(row.code,'600000');
 assert.equal(row.signalId,frozenRow.signalId);
 assert.equal(row.price,10.25);
 assert.equal(row.strategyVersion,'original-native-rule');
 assert.equal(row.ruleFingerprint,'a'.repeat(64));
 assert.equal(row.firstFreezeHash,frozen.hash);
 assert.equal(row.sourceDay,day);
 assert.deepEqual(row.tasks.map(task=>task.days),[1,3,5,10,20]);
 assert.deepEqual(row.tasks.map(task=>task.id),
  frozenRow.tasks.map(task=>task.id));
 assert.equal(row.tasks[0].target,next);
 assert.equal(row.tasks[0].status,'pending-close');
 assert.equal(row.tasks[0].changePct,null);
});

test('#10 central board freeze reads back next session with original identity, price, rule',t=>{
 const cfg=setup(t),day='2026-11-20',next='2026-11-23';
 const at=Date.parse(day+'T10:10:00+08:00'),decisionId='a'.repeat(64);
 const board={authority:'fayo-decision-center',schemaVersion:1,day,
  calculatedAt:at,sessionOpen:true,ruleVersion:'native-test-rule',
  ruleFingerprint:'b'.repeat(64),
  scan:{status:'finished',validQuotes:1,examined:1},
  weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],
  cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId,
   reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},
   quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,
    receivedAt:at-200},
   resonanceStrategies:[{id:'volume',label:'量价'}],
   conclusion:{evidence:[]}}]};
 const frozen=freezeBoard(cfg.root,board,{now:at,authorize});
 const read=dailyReview({...cfg,day,
  now:Date.parse(next+'T10:10:00+08:00')});
 assert.equal(read.rows.length,1);
 assert.equal(read.rows[0].code,'600000');
 assert.equal(read.rows[0].decisionId,decisionId);
 assert.equal(read.rows[0].price,10);
 assert.equal(read.rows[0].freezeHash,frozen.hash);
 assert.equal(read.rows[0].rule,'native-test-rule');
 assert.equal(read.rows[0].ruleFingerprint,'b'.repeat(64));
 assert.deepEqual(read.rows[0].windows.map(w=>w.days),[1,3,5,10,20]);
 assert.equal(read.rows[0].windows[0].target,next);
 assert.equal(read.rows[0].windows[0].status,'pending-close');
});

test('#11 precheck reports due horizons, missing cohorts and the real trigger',()=>{
 const dates=Array.from({length:35},(_,i)=>
  new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10))
  .filter(d=>![0,6].includes(new Date(d).getUTCDay()));
 const through=dates.at(-1);
 const available=dates.filter((_,i)=>i%2===0);
 const report=pickReviewHorizonPrecheck({tradeDates:dates,
  availableDays:available,through,prioritySlot:0});
 assert.equal(report.writes,false);
 assert.equal(report.acceptanceClaimed,false);
 assert.deepEqual(report.dueHorizons,[1,3,5,10,20]);
 for(const row of report.horizons){
  assert.equal(row.cohortDay,dates.at(-1-row.days));
  assert.equal(row.cohortFrozen,available.includes(row.cohortDay));
 }
 assert.deepEqual(report.missingCohorts,
  report.horizons.filter(r=>!r.cohortFrozen).map(r=>r.days));
 assert.equal(report.automaticTrigger.kind,'in-process-interval');
 assert.equal(report.automaticTrigger.externalTimerDeployed,false);
 assert.match(report.manualEntry,/daily-pick-update/);
 // Early through: long horizons not yet due, never fabricated.
 const early=pickReviewHorizonPrecheck({tradeDates:dates,
  availableDays:dates,through:dates[3],prioritySlot:5});
 assert.deepEqual(early.dueHorizons,[1,3]);
 assert.equal(early.horizons.find(r=>r.days===20).status,'not-yet-due');
 assert.equal(early.horizons.find(r=>r.days===20).cohortDay,null);
 // Invalid input fails closed to unknown, not a due claim.
 const bad=pickReviewHorizonPrecheck({tradeDates:null,availableDays:null,
  through:'not-a-date'});
 assert.equal(bad.through,null);
 assert.deepEqual(bad.dueHorizons,[]);
 assert.equal(bad.nextSweepDay,null);
});
