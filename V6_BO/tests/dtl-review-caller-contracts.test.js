'use strict';
// Offline synthetic boundary fixtures only. Native private journal readers
// exercise the caller; these are not real market observations or acceptance.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {freezeBoard,dailyReview,readPickReviewResearch}=require('../src/core/daily-pick-review');
const {appendEvent,readEvents}=require('../src/core/research-workspace-store');
const stamp=(d,time='16:10:00')=>Date.parse(d+'T'+time+'+08:00');
const dates=['2026-11-20','2026-11-23','2026-11-24'],now=stamp(dates[2]);

function fixture(t,{missingSecondFreeze=false,lateStrategy=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-case-caller-'));
 fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const config={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'workspace'),
  calendarFile:path.join(dir,'calendar.json'),day:dates[1],now,
  caseContractThresholds:{successPct:0,missedPct:5,horizonDays:1}};
 fs.writeFileSync(config.calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',
  source:'synthetic-private-calendar-contract',from:dates[0],to:dates[2],
  firstObservedAt:'2026-11-19T16:00:00+08:00',sessions:[
   {date:dates[0],open:true},{date:'2026-11-21',open:false},
   {date:'2026-11-22',open:false},{date:dates[1],open:true},{date:dates[2],open:true}]}),{mode:0o600});
 for(const [i,day] of dates.slice(0,2).entries()){
  if(i===1&&missingSecondFreeze)continue;
  const at=stamp(day,'10:10:00'),decisionId=(i?'b':'a').repeat(64);
  const card={code:'600000',authority:'fayo-decision-center',day,decisionId,
   reason:'合成原冻结路径',priceBasis:'unadjusted',score:70,strategyAt:lateStrategy?at+1:at,frozenWeather:{status:'green'},
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},
   quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-200},
   resonanceStrategies:[{id:'volume',label:'合成量价'}],conclusion:{evidence:[]}};
  freezeBoard(config.root,{authority:card.authority,schemaVersion:1,day,
   calculatedAt:at,sessionOpen:true,ruleVersion:'synthetic-original-rule',ruleFingerprint:'c'.repeat(64),
   scan:{status:'finished',validQuotes:2,examined:2},weather:{status:'green',canConsider:true},
   reasons:[],cards:[card],reviewControls:[{code:'600001',role:'blocked',reason:'合成封板拒绝',
    exclusionKind:'sealed-limit',score:60,price:10,priceBasis:'unadjusted',source:'tencent',
    quoteAt:at-300,receivedAt:at-100}]},
  {now:at,authorize:()=>true,calendarFile:config.calendarFile});
 }
 for(const code of ['600000','600001']){
  const bars=dates.slice(1).map((date,i)=>{const close=code==='600001'?9:i?9:11;
   return {date,open:10,high:Math.max(10,close),low:Math.min(10,close),close,volume:9000,
    knownAt:stamp(date)-3000,corporateAction:false,corporateActionKnownAt:stamp(date)-4000};});
  appendEvent(config.workspaceRoot,'analysis',{asOf:now-2000,symbol:code,provider:'tencent',
   observationHash:'d'.repeat(64),priceBasis:'unadjusted',bars},
  {requestId:'case_caller_'+code,now});
 }
 return config;
}

test('recent caller reconciles all original days and both roles, without mistaking a formation day for the target cutoff',t=>{
 const cfg=fixture(t),before=readEvents(cfg.workspaceRoot).length;
 const view=readPickReviewResearch(cfg),r=view.recentStrategyCaseEvidence;
 assert.equal(view.rows.length,2,'current-day view stays scoped to its original day');
 assert.equal(r.denominator.suppliedCases,4,'recent cases include both original freeze days');
 assert.equal(r.denominator.declaredFrozenSignals,4);
 assert.equal(r.denominator.completeness,'declared-denominator-reconciled');
 assert.equal(r.denominator.verifiedInPeriod,4);
 assert.equal(r.strategyPerformance.samples,2);
 assert.equal(r.correctRejections.samples,2);
 assert.equal(r.period.to,dates[2]);
 assert.deepEqual(r.frozenScope.missingFreezeDays,[]);
 assert.deepEqual(r.frozenScope.days,dates.slice(0,2));
 assert.equal(r.frozenScope.fullMarketCertified,false);
 assert.equal(readEvents(cfg.workspaceRoot).length,before,'read-only caller does not append results');
});

test('a missing original freeze keeps the whole-period denominator unknown, retaining observed rows',t=>{
 const cfg=fixture(t,{missingSecondFreeze:true});
 const r=readPickReviewResearch(cfg).recentStrategyCaseEvidence;
 assert.equal(r.denominator.suppliedCases,2);
 assert.equal(r.denominator.declaredFrozenSignals,null);
 assert.equal(r.denominator.completeness,'unknown');
 assert.deepEqual(r.frozenScope.missingFreezeDays,[dates[1]]);
 assert.equal(r.frozenScope.reason,'original-freeze-days-missing');
 assert.equal(r.strategyPerformance.samples,1);
});

test('recent control cases recheck original receipts after withdrawal instead of inheriting saved success',t=>{
 const cfg=fixture(t);
 for(const day of dates.slice(0,2))dailyReview({...cfg,day,save:true,authorize:()=>true});
 assert.equal(readPickReviewResearch(cfg).recentStrategyCaseEvidence.correctRejections.samples,2);
 appendEvent(cfg.workspaceRoot,'analysis',{asOf:now+100,symbol:'600001',provider:'tencent',
  observationHash:'e'.repeat(64),priceBasis:'unadjusted',retracted:true},
 {requestId:'case_control_withdrawal',now:now+200});
 const r=readPickReviewResearch({...cfg,now:now+300}).recentStrategyCaseEvidence;
 assert.equal(r.denominator.suppliedCases,4);
 assert.equal(r.denominator.declaredFrozenSignals,4);
 assert.equal(r.correctRejections.samples,0);
 assert.equal(r.strategyPerformance.samples,2);
});

for(const duplicate of ['fact-identity','horizon-window'])test('recent cases retain original '+duplicate+' conflicts across both days and roles',t=>{
 const cfg=fixture(t);
 for(const day of dates.slice(0,2))dailyReview({...cfg,day,save:true,authorize:()=>true});
 assert.equal(readPickReviewResearch(cfg).recentStrategyCaseEvidence.denominator.verifiedInPeriod,4);
 for(const day of dates.slice(0,2)){
  const journal=path.join(cfg.root,day),original=readEvents(journal).filter(e=>e.data.type==='daily-pick-outcomes').at(-1);
  const data=structuredClone(original.data);
  if(duplicate==='fact-identity')data.facts.push(...structuredClone(data.facts));
  else for(const fact of data.facts)fact[3].push(structuredClone(fact[3].find(w=>w.days===1)));
  appendEvent(journal,'diagnostic',data,{requestId:'duplicate_'+duplicate,now:now+100});
  const dated=dailyReview({...cfg,day,now:now+200});
  assert.ok(dated.rows.every(row=>row.windows[0].status==='conflict'));
 }
 const before=dates.slice(0,2).map(day=>readEvents(path.join(cfg.root,day)).length);
 const r=readPickReviewResearch({...cfg,now:now+200}).recentStrategyCaseEvidence;
 assert.equal(r.denominator.suppliedCases,4);
 assert.equal(r.denominator.declaredFrozenSignals,4,'a disputed result does not erase the original freeze denominator');
 assert.equal(r.denominator.verifiedInPeriod,0,'fresh good prices cannot resolve ambiguous original review identities');
 assert.equal(r.strategyPerformance.samples,0);
 assert.equal(r.correctRejections.samples,0);
 assert.deepEqual(dates.slice(0,2).map(day=>readEvents(path.join(cfg.root,day)).length),before);
});

test('declared cost hash and QS inputs cannot turn original gross price windows into net strategy degradation',t=>{
 const cfg=fixture(t);
 const view=readPickReviewResearch({...cfg,degradationHorizonDays:1,
  degradationBasis:{version:'original-v1',costFingerprint:'e'.repeat(64),regimeDefinitionFingerprint:'f'.repeat(64)},
  degradationQs:{minSamples:1,declineThresholdPct:1}});
 const r=view.strategyDegradationEvidence;
 assert.equal(r.groups.length,1);
 assert.equal(r.status,'unknown');
 assert.equal(r.groups[0].status,'unknown');
 assert.equal(r.groups[0].verdict,'unknown');
 assert.equal(r.groups[0].reason,'original-same-horizon-net-outcomes-unavailable');
 assert.equal(r.groups[0].grossPriceEvidence.observedRows,2);
 assert.equal(r.groups[0].grossPriceEvidence.basis,'unadjusted-price-change-before-costs');
 assert.equal(r.groups[0].baseline?.meanNetReturnPct,undefined);
 assert.equal(r.groups[0].current?.meanNetReturnPct,undefined);
 assert.equal(r.degradationVerified,false);
});


test('original review entry consumes the actual selected freeze and mature prices for calibration and repeat decay',t=>{
 const cfg=fixture(t),before=readEvents(cfg.workspaceRoot).length;
 const r=readPickReviewResearch({...cfg,scoreCalibrationEdges:[60,80],frozenSignalMinSample:1}).frozenSignalResearch;
 const h=r.horizons.find(x=>x.horizonDays===1);
 assert.equal(h.denominator.selectedRowsRead,2);assert.equal(h.denominator.eligibleRows,2);
 assert.equal(h.repeat.ordinals.length,2);assert.equal(h.repeat.decayObserved,true);
 assert.equal(h.calibration.buckets[1].count,2);assert.equal(h.calibration.highScoreAdvantage,null);
 assert.equal(h.returnBasis,'gross-price-change-not-net-return');
 assert.equal(readEvents(cfg.workspaceRoot).length,before);
});
test('original review entry retains original selected denominator while excluding a late strategy clock',t=>{
 const cfg=fixture(t,{lateStrategy:true});
 const h=readPickReviewResearch({...cfg,scoreCalibrationEdges:[60,80],frozenSignalMinSample:1})
  .frozenSignalResearch.horizons.find(x=>x.horizonDays===1);
 assert.equal(h.denominator.selectedRowsRead,2);assert.equal(h.denominator.excludedRows,2);
 assert.equal(h.excluded['strategy-after-signal'],2);assert.equal(h.repeat.status,'unknown');
});
