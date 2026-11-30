'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../src/strategy/repair-pattern-evaluation');
const copy=x=>JSON.parse(JSON.stringify(x));
const at=(d,t='16:00:00')=>Date.parse(d+'T'+t+'+08:00');
function fixture() {
  const dates=[];
  for(let n=0;dates.length<110;n++){
    const d=new Date(Date.UTC(2025,0,1+n));if(![0,6].includes(d.getUTCDay()))dates.push(d.toISOString().slice(0,10));
  }
  const bars=dates.map((date,i)=>{
    const close=10*(1.01**i),open=close/1.004;
    return {date,open,high:close*1.005,low:open*.995,close,volume:1e7,amount:1e8,
      knownAt:at(date),tradable:true,suspended:false,statusKnownAt:at(date,'08:00:00'),
      corporateAction:false,corporateActionKnownAt:at(date,'08:00:00'),
      noPriceLimit:false,limitUpPrice:open*1.09,limitDownPrice:open*.91,limitKnownAt:at(date,'08:00:00')};
  });
  const protocol=E.createRepairEvaluationProtocol({strategyVersion:'repair-test-v1',experimentId:'test-comparison-v1',
    registeredAt:at(dates[0],'08:00:00'),tradeDates:dates,horizons:[5,10],
    split:{trainEnd:dates[44],validationEnd:dates[74],testEnd:dates[109]},minTestSamples:20,originalStrategyVersion:'original-v1',
    benchmarkIdentities:{market:{code:'000300',source:'market',priceBasis:'unadjusted'},sectors:{bank:{code:'bank-index',source:'sector',priceBasis:'unadjusted'}}}});
  const stock={code:'600000',source:'synthetic-test-fixture',priceBasis:'unadjusted',bars};
  return {dates,bars,protocol,stock,asOf:at(dates.at(-1),'17:00:00')};
}
function input(f,i,{code='600000',state='repair_confirmed',original=true,rows,source=f.stock.source,...extra}={}) {
  return {code,source,priceBasis:'unadjusted',rows:rows??copy(f.bars.slice(Math.max(0,i-59),i+1)),sectorId:'bank',sectorKnownAt:at(f.dates[i]),
    signal:{code,signalId:`signal-${code}-${f.dates[i]}`,state,asOf:at(f.dates[i]),dataAt:at(f.dates[i],'15:10:00'),
      availableAt:at(f.dates[i]),source,strategyVersion:f.protocol.strategyVersion,lifecycle:'active',
      signalDate:f.dates[i],validUntil:at(f.dates[i],'15:10:00')+72*3600000,eligibleForPlanReview:state==='repair_confirmed',
      firstCandidateDate:f.dates[i-2],confirmedDate:state==='repair_confirmed'?f.dates[i]:null,
      patterns:[{id:'trend-pullback',matched:true}]},
    originalStrategy:original===null?null:{selected:original,version:'original-v1',availableAt:at(f.dates[i])},
    marketContext:{regime:'up',source:'observed-market',availableAt:at(f.dates[i])},...extra};
}
function scan(f,i,items=[input(f,i)]) {
  return E.freezeRepairScan({scanId:`scan-${f.dates[i]}`,protocol:f.protocol,asOf:at(f.dates[i]),tradeDate:f.dates[i],
    expectedSymbols:items.map(x=>x.code),items});
}
function run(f,scans,extra={}) {
  return E.evaluateRepairStudy({protocol:f.protocol,asOf:f.asOf,scans,series:[f.stock],
    marketSeries:{...f.stock,code:'000300',source:'market'},sectorSeries:{bank:{...f.stock,code:'bank-index',source:'sector'}},...extra});
}

test('protocol fixes horizons, costs and result definitions before outcomes',()=>{
  const f=fixture();assert.deepEqual(f.protocol.horizons,[5,10]);assert.equal(f.protocol.criteria.consecutiveUpDays,3);
  assert.match(f.protocol.paperExecution,/T\+1/);assert.equal(f.protocol.autoPromotion,false);
  const other=E.createRepairEvaluationProtocol({...f.protocol,costs:{feeBps:10,slippageBps:15,sellTaxBps:5}});
  assert.notEqual(f.protocol.fingerprint,other.fingerprint);
  assert.throws(()=>E.createRepairEvaluationProtocol({...f.protocol,horizons:[1]}),/期限/);
  assert.throws(()=>E.createRepairEvaluationProtocol({...f.protocol,tradeDates:[...f.dates,f.dates[0]]}),/日历/);
});

test('full scanner denominator retains missing, no-signal and insufficient records',()=>{
  const f=fixture(),first=input(f,30),other=input(f,30,{code:'000001',state:'no_signal'});
  delete other.signal;
  const frozen=E.freezeRepairScan({scanId:'complete-universe',protocol:f.protocol,asOf:at(f.dates[30]),tradeDate:f.dates[30],
    expectedSymbols:['600000','000001','000002'],items:[first,other]});
  assert.equal(frozen.records.length,3);assert.equal(frozen.records[1].selected,false);
  assert.equal(frozen.records[2].selected,null);assert.equal(frozen.records[2].qualityReason,'missing-scan-member');
  assert.throws(()=>scan(f,30,[first,first]),/重复/);
});

test('late or future feature observations cannot become old signals',()=>{
  const f=fixture(),item=input(f,30);item.rows[10].knownAt=at(f.dates[31]);
  const frozen=scan(f,30,[item]);assert.equal(frozen.records[0].selected,null);
  assert.equal(frozen.records[0].qualityReason,'unavailable-or-invalid-feature-history');
  const future=input(f,30);future.rows.push(copy(f.bars[31]));
  assert.equal(scan(f,30,[future]).records[0].selected,null);
  const unready=input(f,30);unready.signal.availableAt=at(f.dates[31]);
  assert.equal(scan(f,30,[unready]).records[0].qualityReason,'signal-evidence-identity-or-time');
});

test('unknown source, basis, trading date and raw volume stay unknown',()=>{
  const f=fixture();
  for(const mutate of [x=>{x.source='';x.signal.source='';},x=>x.priceBasis='forward-adjusted',
    x=>x.rows.at(-1).volume=0,x=>x.rows.at(-1).date=f.dates[29]]){
    const item=input(f,30);mutate(item);assert.equal(scan(f,30,[item]).records[0].selected,null);
  }
});

test('future prices change outcome only and never mutate frozen decisions',()=>{
  const f=fixture(),frozen=scan(f,30),prior=copy(frozen),a=run(f,[frozen]);
  for(let i=31;i<41;i++){
    const b=f.stock.bars[i];b.close*=.8;b.open=b.close;b.high=b.close*1.01;b.low=b.close*.99;
  }
  const b=run(f,[frozen]);assert.deepEqual(frozen,prior);assert.equal(a.rows[0].selected,b.rows[0].selected);
  assert.notEqual(a.rows[0].cumulativeReturnPct,b.rows[0].cumulativeReturnPct);
  const changed=copy(frozen);changed.records[0].selected=false;
  assert.throws(()=>run(f,[changed]),/篡改/);
});

test('up-day streak, cumulative rise and pop-then-retreat are different labels',()=>{
  const f=fixture(),frozen=scan(f,30),base=f.bars[30].close;
  const gains=[1.04,1.02,1.025,1.015,1.002];
  for(let j=0;j<gains.length;j++){
    const b=f.bars[31+j];b.close=base*gains[j];b.open=b.close;b.high=b.close*1.01;b.low=b.close*.99;
  }
  const r=run(f,[frozen]).rows.find(r=>r.horizon===5);
  assert.equal(r.labelStatus,'mature');assert.equal(r.upDays,2);assert.equal(r.consecutiveRise,false);
  assert.equal(r.overallRise,false);assert.equal(r.popThenRetreat,true);assert.equal(r.success,false);
});

test('train, validation and final-test labels cannot cross a time boundary',()=>{
  const f=fixture(),r=run(f,[scan(f,40),scan(f,70),scan(f,105)]);
  assert.equal(r.rows.find(r=>r.signalDate===f.dates[40]&&r.horizon===5).exclusion,'cross-boundary-label-purged');
  assert.equal(r.rows.find(r=>r.signalDate===f.dates[70]&&r.horizon===5).exclusion,'cross-boundary-label-purged');
  assert.equal(r.rows.find(r=>r.signalDate===f.dates[105]&&r.horizon===10).labelStatus,'immature');
});

test('same-symbol overlap purges after a fixed schedule, including nonselected windows',()=>{
  const f=fixture(),a=scan(f,25,[input(f,25,{state:'observing'})]),b=scan(f,26);
  const r=run(f,[b,a]);assert.equal(r.rows.length,4);
  assert.equal(r.rows.find(r=>r.signalDate===f.dates[26]&&r.horizon===5).exclusion,'same-symbol-overlap-purged');
  assert.equal(r.rows.find(r=>r.signalDate===f.dates[25]&&r.horizon===5).selected,false);
});

test('duplicate identical scans are idempotent; conflicting IDs and multiple same-day scans reject',()=>{
  const f=fixture(),a=scan(f,30);assert.equal(run(f,[a,a]).scans,1);
  const different=E.freezeRepairScan({scanId:a.scanId,protocol:f.protocol,asOf:at(f.dates[31]),tradeDate:f.dates[31],expectedSymbols:['600000'],items:[input(f,31)]});
  assert.throws(()=>run(f,[a,different]),/冲突/);
  const sameDate=E.freezeRepairScan({scanId:'another-scan',protocol:f.protocol,asOf:a.asOf,tradeDate:a.tradeDate,expectedSymbols:['600000'],items:[input(f,30)]});
  assert.throws(()=>run(f,[a,sameDate]),/同一交易日/);
});

test('missing calendar session and late outcome receipt remain unknown rather than compressing the horizon',()=>{
  const f=fixture(),a=scan(f,30);f.stock.bars=f.stock.bars.filter(b=>b.date!==f.dates[33]);
  const r=run(f,[a]).rows[0];assert.equal(r.labelStatus,'unknown');assert.equal(r.reason,'missing-or-conflicting-label-session');
  const g=fixture(),b=scan(g,30);g.bars[33].knownAt=g.asOf+1;
  assert.equal(run(g,[b]).rows[0].labelStatus,'unknown');
});

test('conflicting outcome prices cannot rewrite the frozen origin',()=>{
  const f=fixture(),a=scan(f,30);f.bars[30].close*=1.001;
  assert.equal(run(f,[a]).rows[0].reason,'frozen-origin-price-conflict');
  const g=fixture(),b=scan(g,30);g.stock.bars.push(copy(g.bars[33]));
  assert.equal(run(g,[b]).rows[0].reason,'missing-or-conflicting-label-session');
});

test('fees and slippage are charged on both sides and T+1 uses a later session exit',()=>{
  const f=fixture(),r=run(f,[scan(f,30)]).rows.find(r=>r.horizon===5),a=f.bars[31].open,b=f.bars[36].open;
  const expected=100*(b*(1-.001)*(1-.0008-.0005)/(a*(1+.001)*(1+.0008))-1);
  assert.equal(r.entryDate,f.dates[31]);assert.equal(r.exitDate,f.dates[36]);
  assert.equal(r.netReturnPct,+expected.toFixed(6));assert.ok(r.netReturnPct<100*(b/a-1));
});

test('limit, suspension, unknown status and prior liquidity produce no invented fill',()=>{
  const cases=[['limit-up-at-entry',f=>f.bars[31].limitUpPrice=f.bars[31].open],
    ['limit-down-at-exit',f=>f.bars[36].limitDownPrice=f.bars[36].open],
    ['nontradable-session',f=>f.bars[31].suspended=true],
    ['unknown-session-status',f=>delete f.bars[31].statusKnownAt],
    ['missing-price-limit-evidence',f=>delete f.bars[31].limitKnownAt]];
  for(const [reason,mutate] of cases){const f=fixture(),s=scan(f,30);mutate(f);const r=run(f,[s]).rows[0];
    assert.equal(r.executionReason,reason);assert.equal(r.netReturnPct,null);assert.equal(r.selected,true);}
  const f=fixture(),item=input(f,30);for(const b of item.rows)b.amount=10000;
  assert.equal(run(f,[scan(f,30,[item])]).rows[0].executionReason,'low-prior-liquidity');
  const missing=input(f,30);delete missing.rows[20].amount;
  assert.equal(run(f,[scan(f,30,[missing])]).rows[0].executionReason,'unknown-prior-liquidity');
});

test('opening prices contradicting known limits cannot create impossible paper profits',()=>{
  for(const [i,limit,delta] of [[31,'limitDownPrice',.02],[36,'limitUpPrice',-.02],
    [31,'limitUpPrice',-.02],[36,'limitDownPrice',.02]]){
    const f=fixture(),s=scan(f,30),bar=f.bars[i];bar[limit]=bar.open+delta;
    const report=run(f,[s]),r=report.rows.find(row=>row.horizon===5);
    assert.equal(r.selected,true);
    assert.equal(r.labelStatus,'mature');
    assert.equal(r.executionStatus,'nonexecutable-or-unknown');
    assert.equal(r.executionReason,'open-outside-price-limit');
    assert.equal(r.netReturnPct,null);
    assert.equal(report.byHorizon[5].all.nonexecutableOrUnknown,1);
  }
  // Preserve the original opposite-side paper assumptions and documented
  // no-price-limit sessions; these are not proof of real executable orders.
  const f=fixture(),s=scan(f,30);
  f.bars[31].limitDownPrice=f.bars[31].open;
  f.bars[36].limitUpPrice=f.bars[36].open;
  assert.equal(run(f,[s]).rows[0].executionStatus,'paper-assumption');
  f.bars[31].noPriceLimit=true;
  delete f.bars[31].limitUpPrice;delete f.bars[31].limitDownPrice;
  assert.equal(run(f,[s]).rows[0].executionStatus,'paper-assumption');
});

test('corporate action and missing action evidence cannot become a successful raw-price label',()=>{
  const f=fixture(),s=scan(f,30);f.bars[32].corporateAction=true;
  assert.equal(run(f,[s]).rows[0].reason,'corporate-action-needs-point-in-time-adjustment');
  const g=fixture(),a=scan(g,30);delete g.bars[32].corporateAction;
  assert.equal(run(g,[a]).rows[0].reason,'unknown-label-corporate-action');
});

test('all attempted samples survive including false signals, missed winners and isolated extremes',()=>{
  const f=fixture(),a=scan(f,24,[input(f,24,{state:'observing'})]),b=scan(f,36),c=scan(f,52,[input(f,52,{cohort:'extreme'})]);
  for(let i=37;i<=42;i++){
    const row=f.bars[i];row.close=f.bars[36].close*(1-.005*(i-36));row.open=row.close;row.high=row.close*1.01;row.low=row.close*.99;
  }
  const r=run(f,[a,b,c]);assert.equal(r.rows.length,6);
  assert.equal(r.byHorizon[5].all.falseSignals,1);assert.equal(r.byHorizon[5].all.missedWithinScannedUniverse,1);
  assert.equal(r.excluded['extreme-cohort-isolated'],2);
});

test('benchmarks use exactly the same dates and absent comparisons remain null',()=>{
  const f=fixture(),s=scan(f,30),r=run(f,[s]);
  assert.equal(r.byHorizon[5].comparisons.train.summary.market.meanNetExcessPct,0);
  assert.equal(r.byHorizon[5].comparisons.train.summary.original.meanNetExcessPct,0);
  const missing=run(f,[s],{marketSeries:null,sectorSeries:{}});
  assert.equal(missing.byHorizon[5].comparisons.train.summary.market.pairedDates,0);
  assert.equal(missing.byHorizon[5].comparisons.train.summary.market.meanNetExcessPct,null);
  const unknown=run(f,[scan(f,30,[input(f,30,{original:null})])]);
  assert.equal(unknown.byHorizon[5].comparisons.train.summary.original.pairedDates,0);
});

test('a blocked selected member cannot disappear from a flattering matched daily comparison',()=>{
  const f=fixture(),s=scan(f,30,[input(f,30),input(f,30,{code:'000001'})]),second={...copy(f.stock),code:'000001'};
  second.bars[31].suspended=true;
  const r=run(f,[s],{series:[f.stock,second]}),daily=r.byHorizon[5].comparisons.train.daily[0];
  assert.equal(daily.selected,2);assert.equal(daily.executable,1);assert.equal(daily.netReturnPct,null);
  assert.equal(r.byHorizon[5].comparisons.train.summary.market.pairedDates,0);
});

test('unknown market regimes do not backfill later market classifications',()=>{
  const f=fixture(),item=input(f,30);item.marketContext.availableAt=at(f.dates[31]);
  const r=run(f,[scan(f,30,[item])]);assert.equal(r.byHorizon[5].byRegime.unknown.scheduled,1);
  assert.equal(r.byHorizon[5].byRegime.up.scheduled,0);
});

test('candidate lead and confirmation delay use recorded dates, never hindsight lows',()=>{
  const f=fixture(),item=input(f,30),r=run(f,[scan(f,30,[item])]);
  assert.equal(r.rows[0].candidateLeadSessions,2);assert.equal(r.rows[0].confirmationDelaySessions,2);
  item.signal.firstCandidateDate=f.dates[31];
  assert.equal(run(f,[scan(f,30,[item])]).rows[0].candidateLeadSessions,null);
});

test('attempt history is immutable and reuse of a final test by another parameter version stays visible',()=>{
  const f=fixture(),later=E.createRepairEvaluationProtocol({...f.protocol,parameters:{threshold:2}});
  const history=E.registerRepairAttempt([],{attemptId:'attempt-a',protocol:later,registeredAt:later.registeredAt,finalTestUsed:true});
  assert.deepEqual(E.registerRepairAttempt(history,{attemptId:'attempt-a',protocol:later,registeredAt:later.registeredAt,finalTestUsed:true}),history);
  assert.throws(()=>E.registerRepairAttempt(history,{attemptId:'attempt-a',protocol:f.protocol,registeredAt:f.protocol.registeredAt}),/不能改写/);
  const r=run(f,[scan(f,80)],{attempts:history});assert.equal(r.testReuseDetected,true);assert.equal(r.effectVerified,false);
});

test('geometry remains in the sample while expired, invalidated, risk-blocked and projected old confirmations are not fresh selections',()=>{
  const patches=[
    {lifecycle:'expired',eligibleForPlanReview:false,validUntil:0},
    {lifecycle:'invalidated',eligibleForPlanReview:false},
    {eligibleForPlanReview:false,planReviewBlockers:['historical-traded-volume-overhead']},
    {independentRisks:[{id:'triggered-stop'}]},
    {planReviewBlockers:['historical-traded-volume-overhead']},
  ];
  for(const patch of patches){
    const f=fixture(),item=input(f,30);Object.assign(item.signal,patch);
    if(patch.validUntil===0)item.signal.validUntil=at(f.dates[29]);
    const frozen=scan(f,30,[item]),report=run(f,[frozen]),record=frozen.records[0];
    assert.equal(record.qualityReason,null);assert.equal(record.geometrySelected,true);
    assert.equal(record.planReviewSelected,false);assert.equal(record.selected,false);
    assert.ok(record.selectionReasons.length>0);
    assert.equal(report.byHorizon[5].all.geometricConfirmations,1);
    assert.equal(report.byHorizon[5].all.geometryBlockedFromPlanReview,1);
    assert.equal(report.byHorizon[5].all.selected,0);assert.equal(report.byHorizon[5].all.paperReturns,0);
    assert.equal(report.rows[0].labelStatus,'mature');
  }
  const f=fixture(),old=input(f,30);
  old.signal.signalDate=f.dates[29];old.signal.dataAt=at(f.dates[29],'15:10:00');
  const record=scan(f,30,[old]).records[0];
  assert.equal(record.geometrySelected,true);assert.equal(record.selected,false);
  assert.ok(record.selectionReasons.includes('projected-prior-or-mismatched-signal-date'));
  const dayOnly=input(f,30);dayOnly.signal.signalDate=f.dates[29];
  assert.equal(scan(f,30,[dayOnly]).records[0].selected,false);
});

test('unknown plan eligibility and validity remain unknown instead of manufacturing selection or a missed winner',()=>{
  for(const key of ['eligibleForPlanReview','validUntil','lifecycle']){
    const f=fixture(),item=input(f,30);delete item.signal[key];
    const report=run(f,[scan(f,30,[item])]);
    assert.equal(report.rows[0].geometrySelected,true);assert.equal(report.rows[0].selected,null);
    assert.equal(report.byHorizon[5].all.unknownPlanReviewEligibility,1);
    assert.equal(report.byHorizon[5].all.missedWithinScannedUniverse,0);
  }
  const f=fixture(),item=input(f,30);item.signal.validUntil=at(f.dates[30]);
  assert.equal(scan(f,30,[item]).records[0].selected,false);
  assert.equal(scan(f,30).records[0].selected,true);
});

test('a shifted final-test boundary cannot hide overlapping holdout reuse, but disjoint tests remain distinct',()=>{
  const f=fixture(),original=f.protocol;
  const attempts=E.registerRepairAttempt([],{attemptId:'holdout-already-used',protocol:original,
    registeredAt:original.registeredAt,finalTestUsed:true});
  const shifted=E.createRepairEvaluationProtocol({...original,experimentId:'one-day-shift',
    split:{...original.split,validationEnd:f.dates[75]}});
  const r=E.evaluateRepairStudy({protocol:shifted,scans:[],asOf:f.asOf,attempts});
  assert.equal(r.testReuseDetected,true);assert.equal(r.missingReadiness.sameTestReused,true);
  assert.deepEqual(r.testReuse[0],{attemptId:'holdout-already-used',protocolFingerprint:original.fingerprint,
    firstSharedDate:f.dates[76],lastSharedDate:f.dates[109],sharedTradingSessions:34});
  const touching=E.createRepairEvaluationProtocol({...original,experimentId:'one-common-trading-day',
    split:{trainEnd:f.dates[25],validationEnd:f.dates[55],testEnd:f.dates[75]}});
  assert.equal(E.evaluateRepairStudy({protocol:touching,scans:[],asOf:f.asOf,attempts}).testReuse[0].sharedTradingSessions,1);
  const separate=E.createRepairEvaluationProtocol({...original,experimentId:'disjoint-holdout',
    split:{trainEnd:f.dates[25],validationEnd:f.dates[44],testEnd:f.dates[74]}});
  assert.equal(E.evaluateRepairStudy({protocol:separate,scans:[],asOf:f.asOf,attempts}).testReuseDetected,false);
  assert.equal(r.effectVerified,false);assert.equal(r.autoPromotion,false);
});

test('late freeze, late protocol registration and unripe observations are retained without certification',()=>{
  const f=fixture(),item=input(f,30);
  const notYetFrozen=E.freezeRepairScan({scanId:'not-yet-frozen',protocol:f.protocol,asOf:at(f.dates[30]),frozenAt:at(f.dates[30],'17:00:00'),
    tradeDate:f.dates[30],expectedSymbols:['600000'],items:[item]});
  assert.throws(()=>E.evaluateRepairStudy({protocol:f.protocol,scans:[notYetFrozen],series:[f.stock],asOf:at(f.dates[30],'16:30:00')}),/未来/);
  const late=E.freezeRepairScan({scanId:'late-freeze',protocol:f.protocol,asOf:at(f.dates[30]),frozenAt:at(f.dates[31]),
    tradeDate:f.dates[30],expectedSymbols:['600000'],items:[item]});
  assert.equal(run(f,[late]).rows[0].exclusion,'late-scan-freeze');
  const p=E.createRepairEvaluationProtocol({...f.protocol,registeredAt:at(f.dates[32])});
  const unregistered=E.freezeRepairScan({scanId:'late-register',protocol:p,asOf:at(f.dates[30]),tradeDate:f.dates[30],expectedSymbols:['600000'],items:[item]});
  assert.equal(E.evaluateRepairStudy({protocol:p,asOf:f.asOf,scans:[unregistered],series:[f.stock]}).rows[0].exclusion,'unregistered-scan');
  const r=run(f,[scan(f,106)]);assert.equal(r.status,'unverified');assert.equal(r.rows[0].labelStatus,'immature');
  assert.equal(r.forwardObservationComplete,false);assert.equal(r.byHorizon[5].all.meanNetReturnPct,null);
});

test('actual repair-pattern engine output freezes without renaming its evaluatedAt clock',()=>{
  const R=require('../src/strategy/repair-pattern-research');
  const f=fixture();f.protocol=E.createRepairEvaluationProtocol({...f.protocol,strategyVersion:R.VERSION});
  const item=input(f,60);
  item.signal=R.evaluateRepairPattern({code:item.code,rows:item.rows,asOf:at(f.dates[60]),source:item.source,
    observedAt:at(f.dates[60]),priceBasis:item.priceBasis,amountUnit:'CNY'});
  const record=scan(f,60,[item]).records[0];
  assert.equal(record.qualityReason,null);assert.equal(record.state,item.signal.state);
  assert.equal(record.signalId,item.signal.signalId);
});

test('the original feature-quality gate and explicit calendar reject malformed volume and omitted sessions',()=>{
  const f=fixture(),a=input(f,30);a.rows.splice(10,1);
  assert.equal(scan(f,30,[a]).records[0].qualityReason,'missing-feature-trading-session');
  const b=input(f,30);b.rows[10].volume=1.5;
  assert.equal(scan(f,30,[b]).records[0].qualityReason,'invalid-original-feed-quality');
});

test('benchmark identity and original strategy version cannot be chosen after results',()=>{
  const f=fixture(),s=scan(f,30);
  const different=run(f,[s],{marketSeries:{...f.stock,code:'000001',source:'market'}});
  assert.equal(different.byHorizon[5].comparisons.train.summary.market.pairedDates,0);
  const item=input(f,30);item.originalStrategy.version='a-better-looking-version';
  const r=run(f,[scan(f,30,[item])]);assert.equal(r.byHorizon[5].comparisons.train.summary.original.pairedDates,0);
});

test('current sector membership cannot be backfilled into an old sector comparison',()=>{
  const f=fixture(),item=input(f,30);item.sectorKnownAt=at(f.dates[31]);
  const r=run(f,[scan(f,30,[item])]);assert.equal(r.byHorizon[5].comparisons.train.summary.sector.pairedDates,0);
  assert.equal(r.byHorizon[5].comparisons.train.summary.market.pairedDates,1);
});

function withAblation(f){
  f.protocol=E.createRepairEvaluationProtocol({...f.protocol,ablation:{baselineVersion:'repair-without-volume-v1',
    augmentedVersion:f.protocol.strategyVersion,deltaFeatures:['volume-process','fixed-volume-profile']}});
  return f;
}
function baseline(item,{selected=false,...extra}={}){
  item.ablationBaseline={code:item.code,source:item.source,version:'repair-without-volume-v1',selected,
    availableAt:item.signal.asOf,inputFingerprint:E.digest(item.rows.slice(-60)),...extra};return item;
}

test('paired ablation preserves both avoided misses and additional false signals without choosing a winner',()=>{
  const f=withAblation(fixture()),a=scan(f,24,[baseline(input(f,24))]),b=scan(f,36,[baseline(input(f,36))]);
  for(let i=37;i<=42;i++){
    const row=f.bars[i];row.close=f.bars[36].close*(1-.005*(i-36));row.open=row.close;row.high=row.close*1.01;row.low=row.close*.99;
  }
  const p=run(f,[a,b]).byHorizon[5].pairedAblation.train;
  assert.equal(p.pairedSamples,2);assert.equal(p.addedSelections,2);assert.equal(p.deltas.falseSignals,1);
  assert.equal(p.deltas.missedWithinScannedUniverse,-1);assert.equal(p.baseline.missedWithinScannedUniverse,1);
  assert.equal(p.augmented.falseSignals,1);assert.equal(p.matchedPaperDays,2);
  assert.equal(p.effectVerified,false);assert.equal(p.winnerSelected,false);assert.match(p.scope,/identical frozen stock-date/);
});

test('paired ablation rejects late, wrong-version and different-feature baseline decisions',()=>{
  const f=withAblation(fixture());
  for(const patch of [{availableAt:at(f.dates[31])},{version:'chosen-afterward'}, {inputFingerprint:'0'.repeat(64)}]){
    const s=scan(f,30,[baseline(input(f,30),patch)]),r=run(f,[s]);
    assert.equal(r.rows.length,2);assert.equal(r.byHorizon[5].pairedAblation.train.pairedSamples,0);
    assert.equal(r.byHorizon[5].pairedAblation.train.missingBaseline,1);
  }
});

test('nonexecutable ablation selections remain unknown, while an explicit no-selection baseline is cash',()=>{
  const f=withAblation(fixture()),s=scan(f,30,[baseline(input(f,30))]);f.bars[31].suspended=true;
  const p=run(f,[s]).byHorizon[5].pairedAblation.train;
  assert.equal(p.baseline.selected,0);assert.equal(p.augmented.nonexecutableOrUnknown,1);
  assert.equal(p.daily[0].paperDeltaPct,null);assert.equal(p.meanMatchedPaperDayDeltaPct,null);
});

test('the offline CLI consumes the same frozen study and exports the full immutable report',()=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'repair-evaluation-cli-'));
  try{
    const f=fixture(),payload={protocol:f.protocol,asOf:f.asOf,scans:[scan(f,30)],series:[f.stock]},
      inputFile=path.join(tmp,'study.json'),outputFile=path.join(tmp,'report.json');
    fs.writeFileSync(inputFile,JSON.stringify(payload));
    const child=spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/research-repair-patterns.js'),'--input',inputFile,'--output',outputFile],{encoding:'utf8',timeout:10000});
    assert.equal(child.status,0,child.stderr);const report=JSON.parse(fs.readFileSync(outputFile,'utf8'));
    assert.equal(report.fingerprint,E.evaluateRepairStudy(payload).fingerprint);assert.equal(report.rows.length,2);
    assert.equal(JSON.parse(child.stdout).effectVerified,false);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('explicit insufficient evidence stays unknown, including legacy frozen decisions, without rewriting the scan',()=>{
  const f=fixture(),s=scan(f,30,[input(f,30,{state:'insufficient_evidence'})]),r=run(f,[s]);
  assert.equal(s.records[0].selected,null);
  assert.equal(s.records[0].geometrySelected,null);
  assert.equal(r.byHorizon[5].all.missedWithinScannedUniverse,0);
  assert.equal(r.byHorizon[5].all.unknownPlanReviewEligibility,1);
  const legacy=copy(s);Object.assign(legacy.records[0],{selected:false,geometrySelected:false,planReviewSelected:false,selectionReasons:['formation-not-confirmed']});
  delete legacy.fingerprint;legacy.fingerprint=E.digest(legacy);
  const before=copy(legacy),report=run(f,[legacy]);
  assert.deepEqual(legacy,before);
  assert.equal(report.rows[0].selected,null);
  assert.equal(report.byHorizon[5].all.missedWithinScannedUniverse,0);
});

test('signal cannot precede its evidence or claim a refreshed feature window as its original input',()=>{
  const f=fixture(),i=30,d=f.dates[i];
  for(const patch of [
    {dataAt:at(d,'16:10:00'),availableAt:at(d,'15:40:00')},
    {asOf:at(d,'15:30:00')},
    {availableAt:at(d,'15:45:00')}
  ]){
    const item=input(f,i);Object.assign(item.signal,patch);
    const r=scan(f,i,[item]).records[0];
    assert.equal(r.qualityReason,'signal-evidence-identity-or-time');
    assert.equal(r.selected,null);
  }
});

test('earliest scheduled window reserves overlap even when the first stock observation is missing',()=>{
  const f=fixture(),d=f.dates[25],first=E.freezeRepairScan({scanId:'missing-first',protocol:f.protocol,asOf:at(d),tradeDate:d,expectedSymbols:['600000'],items:[]});
  const r=run(f,[scan(f,26),first]);
  assert.equal(r.rows.find(x=>x.signalDate===d&&x.horizon===5).exclusion,'missing-scan-member');
  assert.equal(r.rows.find(x=>x.signalDate===f.dates[26]&&x.horizon===5).exclusion,'same-symbol-overlap-purged');
});

test('missing scheduled decisions invalidate full-date benchmarks and paired cash without deleting descriptive pairs',()=>{
  const f=withAblation(fixture()),i=30,d=f.dates[i];
  const frozen=E.freezeRepairScan({scanId:'partial-universe',protocol:f.protocol,asOf:at(d),tradeDate:d,
    expectedSymbols:['600000','000001'],items:[baseline(input(f,i))]});
  const r=run(f,[frozen]),h=r.byHorizon[5],daily=h.comparisons.train.daily[0],p=h.pairedAblation.train;
  assert.equal(daily.scheduledSymbols,2);assert.equal(daily.unknownDecisions,1);
  assert.equal(daily.selectionCoverageComplete,false);assert.equal(daily.netReturnPct,null);
  assert.equal(h.comparisons.train.summary.market.pairedDates,0);
  assert.equal(h.comparisons.train.summary.original.pairedDates,0);
  assert.equal(p.pairedSamples,1);assert.equal(p.incompleteDecisionRows,1);
  assert.equal(p.daily[0].missingPairs,1);assert.equal(p.daily[0].pairingComplete,false);
  assert.equal(p.daily[0].paperDeltaPct,null);assert.equal(p.matchedPaperDays,0);
});

test('paired date with an unknown old decision is not all-cash and future cash cannot be mature',()=>{
  const f=withAblation(fixture()),i=30,s=scan(f,i,[baseline(input(f,i)),input(f,i,{code:'000001',state:'observing'})]);
  const p=run(f,[s]).byHorizon[5].pairedAblation.train;
  assert.equal(p.pairedSamples,1);assert.equal(p.daily[0].missingPairs,1);
  assert.equal(p.daily[0].paperDeltaPct,null);
  const later=scan(f,106,[baseline(input(f,106,{state:'observing'}))]);
  const future=run(f,[later]).byHorizon[5].pairedAblation.test;
  assert.equal(future.daily[0].pairingComplete,true);assert.equal(future.daily[0].exitMature,false);
  assert.equal(future.daily[0].paperDeltaPct,null);
  const noSelection=scan(f,30,[baseline(input(f,30,{state:'observing'}))]);
  assert.equal(run(f,[noSelection]).byHorizon[5].pairedAblation.train.daily[0].paperDeltaPct,0);
});

test('unknown final-test decisions are explicitly reported as not ready',()=>{
  const f=fixture(),d=f.dates[80],s=E.freezeRepairScan({scanId:'test-missing',protocol:f.protocol,asOf:at(d),tradeDate:d,expectedSymbols:['600000','000001'],items:[input(f,80)]});
  const r=run(f,[s]);assert.equal(r.missingReadiness.incompleteFinalTestDecisions,true);
  assert.equal(r.status,'unverified');assert.equal(r.effectVerified,false);
});

test('evaluation requires both availability aliases and completed bars for features and future labels',()=>{
  const f=fixture(),i=30,d=f.dates[i];
  for(const patch of [{availableAt:at(d)+1},{availableAt:'invalid-clock'},{complete:false}]){
    const item=input(f,i);Object.assign(item.rows[10],patch);
    assert.equal(scan(f,i,[item]).records[0].selected,null);
  }
  const frozen=scan(f,i);
  f.bars[33].availableAt=f.asOf+1;
  assert.equal(run(f,[frozen]).rows[0].labelStatus,'unknown');
  delete f.bars[33].availableAt;f.bars[33].complete=false;
  assert.equal(run(f,[frozen]).rows[0].labelStatus,'unknown');
});

test('later declared original-strategy, regime and ablation evidence cannot enter matched comparisons',()=>{
  const f=withAblation(fixture()),i=30,item=baseline(input(f,i));
  item.originalStrategy.knownAt=at(f.dates[31]);item.marketContext.knownAt=at(f.dates[31]);
  item.ablationBaseline.knownAt=at(f.dates[31]);
  const frozen=scan(f,i,[item]),record=frozen.records[0];
  assert.equal(record.originalSelected,null);assert.equal(record.regime,'unknown');assert.equal(record.ablationBaselineSelected,null);
  assert.equal(run(f,[frozen]).byHorizon[5].pairedAblation.train.pairedSamples,0);
});

test('an explicitly mismatched signal price basis cannot enter a frozen evaluation selection',()=>{
  const f=fixture(),item=input(f,30);
  item.signal.priceBasis='qfq';
  const record=scan(f,30,[item]).records[0];
  assert.equal(record.selected,null);
  assert.equal(record.qualityReason,'signal-evidence-identity-or-time');
  item.signal.priceBasis='unadjusted';
  assert.equal(scan(f,30,[item]).records[0].selected,true);
});

test('shared context guard preserves unknown regime for retracted, synthetic, wrong-date or late evidence',()=>{
  const f=fixture(),i=30,d=f.dates[i],now=at(d);
  for(const patch of [{withdrawn:true},{synthetic:true},{status:'conflict'},{quality:{fresh:false}},
    {receivedAt:now+1},{recordedAt:'invalid-clock'},{tradeDate:f.dates[i-1]},{date:f.dates[i+1]}]){
    const item=input(f,i);Object.assign(item.marketContext,patch);
    const record=scan(f,i,[item]).records[0];
    assert.equal(record.regime,'unknown');
    assert.equal(record.selected,true);
  }
  const good=input(f,i);Object.assign(good.marketContext,{date:d,tradeDate:d,receivedAt:now,recordedAt:now});
  assert.equal(scan(f,i,[good]).records[0].regime,'up');
});

test('evaluation rejects explicit cross-security feature rows and outcome rows',()=>{
  const f=fixture(),i=30;
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'}]){
    const item=input(f,i);Object.assign(item.rows[10],patch);
    const record=scan(f,i,[item]).records[0];
    assert.equal(record.selected,null);
    assert.equal(record.qualityReason,'feature-security-identity-conflict');
  }
  const item=input(f,i);item.rows.forEach(row=>Object.assign(row,{code:'600000',symbol:'600000'}));
  assert.equal(scan(f,i,[item]).records[0].selected,true);
  const frozen=scan(f,i);
  f.bars[33].symbol='600001';
  assert.equal(run(f,[frozen]).rows[0].labelStatus,'unknown');
  delete f.bars[33].symbol;
  assert.notEqual(run(f,[frozen]).rows[0].labelStatus,'unknown');
  assert.equal(run(f,[frozen],{series:[{...f.stock,symbol:'600001'}]}).rows[0].labelStatus,'unknown');
});
test('explicit benchmark, original-strategy and signal identity contradictions stay unknown',()=>{
  const f=fixture(),i=30,item=input(f,i);
  item.originalStrategy.symbol='600001';
  assert.equal(scan(f,i,[item]).records[0].originalSelected,null);
  item.signal.symbol='600001';
  assert.equal(scan(f,i,[item]).records[0].selected,null);
  const frozen=scan(f,i),marketBars=copy(f.bars);
  marketBars[31].code='600000';
  const report=run(f,[frozen],{marketSeries:{code:'000300',source:'market',priceBasis:'unadjusted',bars:marketBars}});
  assert.equal(report.rows[0].marketNetReturnPct,null);
});

test('explicit original and ablation decision dates cannot cross the frozen scan date',()=>{
  const f=withAblation(fixture()),d=f.dates[30],prior=f.dates[29],future=f.dates[31];
  for(const patch of [{date:prior},{tradeDate:future},{date:d,tradeDate:prior}]){
    const original=baseline(input(f,30));Object.assign(original.originalStrategy,patch);
    const s=scan(f,30,[original]);assert.equal(s.records[0].selected,true);
    assert.equal(s.records[0].originalSelected,null);
    assert.equal(run(f,[s]).byHorizon[5].comparisons.train.summary.original.pairedDates,0);
    const ablated=baseline(input(f,30),patch),a=scan(f,30,[ablated]);
    assert.equal(a.records[0].selected,true);assert.equal(a.records[0].ablationBaselineSelected,null);
    assert.equal(run(f,[a]).byHorizon[5].pairedAblation.train.pairedSamples,0);
  }
  const both=baseline(input(f,30),{date:d,tradeDate:d});
  Object.assign(both.originalStrategy,{date:d,tradeDate:d});
  const good=scan(f,30,[both]).records[0];
  assert.equal(good.originalSelected,true);assert.equal(good.ablationBaselineSelected,false);
});

test('ablation decision availability cannot precede its identical frozen input window',()=>{
  const f=withAblation(fixture()),d=f.dates[30],availableAt=at(d);
  const early=scan(f,30,[baseline(input(f,30),{availableAt:availableAt-1})]);
  assert.equal(early.records[0].selected,true);assert.equal(early.records[0].ablationBaselineSelected,null);
  const report=run(f,[early]).byHorizon[5].pairedAblation.train;
  assert.equal(report.pairedSamples,0);assert.equal(report.missingBaseline,1);
  const same=scan(f,30,[baseline(input(f,30),{availableAt})]);
  assert.equal(same.records[0].ablationBaselineSelected,false);
  const latestAlias=scan(f,30,[baseline(input(f,30),{availableAt:availableAt-1,knownAt:availableAt})]);
  assert.equal(latestAlias.records[0].ablationBaselineSelected,false);
  const future=scan(f,30,[baseline(input(f,30),{availableAt,knownAt:availableAt+1})]);
  assert.equal(future.records[0].ablationBaselineSelected,null);
});


test('explicit ablation price-basis contradictions stay unknown without changing the new selection',()=>{
  const f=withAblation(fixture()),i=30;
  for(const priceBasis of ['qfq','hfq','split-adjusted-point-in-time','']){
    const frozen=scan(f,i,[baseline(input(f,i),{priceBasis})]);
    assert.equal(frozen.records[0].selected,true);
    assert.equal(frozen.records[0].ablationBaselineSelected,null);
    const report=run(f,[frozen]).byHorizon[5].pairedAblation.train;
    assert.equal(report.pairedSamples,0);assert.equal(report.missingBaseline,1);
  }
  for(const patch of [{},{priceBasis:null},{priceBasis:'unadjusted'}]){
    const frozen=scan(f,i,[baseline(input(f,i),patch)]);
    assert.equal(frozen.records[0].ablationBaselineSelected,false);
    assert.equal(run(f,[frozen]).byHorizon[5].pairedAblation.train.pairedSamples,1);
  }
});
