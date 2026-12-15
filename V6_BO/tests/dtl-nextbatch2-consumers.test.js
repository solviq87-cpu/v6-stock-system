'use strict';
/* DTL next-batch-2 consumers: 04.a/b, 09.k/s/q, 10.a, 11.a/b, 12.a, 13.a,
 * 14.a/b, 15.a/b, 16.a/b, 17.a, 18.a, 21.a/b, 32.h/j, 40.a, 50.e.
 * Descriptive projections only; acceptance stays 43/80, 357/452. */
const test=require('node:test'),assert=require('node:assert/strict');
const {auditHistoricalRosterCompleteness}=require('../src/core/historical-universe');
const {projectIndexBreadthDivergence}=require('../src/core/market-regime');
const {projectExtremeSessions,projectStrategyExtremeExposure,projectAuctionIntradayWindows}=require('../src/core/market-mechanism-risk');
const {projectIntradayResponseChain}=require('../src/core/observed-market-timing');
const {stratifyReplayOutcomes}=require('../src/core/strategy-evidence-replay');
const {projectRepeatRecommendationDecay,projectScoreCalibration}=require('../src/core/pick-review-diagnostics');

const master=(over={})=>({source:'dat',dataVersion:'v1',knownAt:'2026-11-30T08:00:00+08:00',
 availableAt:'2026-11-30T08:00:00+08:00',listedOn:'2020-01-01',delistedOn:null,board:'main',
 isST:false,suspended:false,limitPct:10,priceBasis:'unadjusted',corporateActionStatus:'none',
 actionIds:[],feeVersion:'f1',evidenceHash:'a'.repeat(64),...over});
const row=(symbol,from,through,over={})=>({symbol,from,through,eligible:true,source:'dat',
 knownAt:'2026-11-30T08:00:00+08:00',securityMaster:master(),...over});

test('04 roster audit: lifecycle buckets, missing date, unexplained entry/exit, late known',()=>{
 const cal=['2026-12-01','2026-12-02','2026-12-03'];
 const rows=[
  row('600001','2026-12-01','2026-12-03'),
  row('600002','2026-12-02','2026-12-03',{securityMaster:master({listedOn:'2026-12-02'})}),
  row('600003','2026-12-01','2026-12-01',{securityMaster:master({delistedOn:'2026-12-02',suspended:true,isST:true})}),
  row('600004','2026-12-03','2026-12-03'), // unexplained entry (listed long ago)
  row('600005','2026-12-01','2026-12-02',{knownAt:'2026-12-02T10:00:00+08:00'}), // late + unexplained exit
 ];
 const out=auditHistoricalRosterCompleteness(rows,cal);
 assert.equal(out.status,'roster-gaps-observed');
 assert.equal(out.dates[0].suspended,1);assert.equal(out.dates[0].st,1);
 assert.equal(out.dates[1].newListings,1);
 assert.deepEqual(out.unexplainedEntries,[{date:'2026-12-03',symbol:'600004'}]);
 assert.deepEqual(out.unexplainedExits,[{date:'2026-12-03',symbol:'600005'}]);
 assert.ok(out.lateKnownRows>=1);
 assert.equal(out.fullHistoricalUniverseVerified,false);
 assert.equal(auditHistoricalRosterCompleteness(null,cal).missingDates.length,3);
 assert.equal(auditHistoricalRosterCompleteness(rows,['2026-02-30']).reason,'authorized-calendar-required');
});

test('09k/09s/10a/14a divergence: sign pattern, unknown session, weak rebound needs QS def',()=>{
 const series=[
  {date:'2026-12-01',indexReturnPct:1,advancers:1000,decliners:3000,limitDown:50,turnover:100},
  {date:'2026-12-02',indexReturnPct:0.5,advancers:1200,decliners:2800,limitDown:80,turnover:90},
  {date:'2026-12-03',indexReturnPct:-1,advancers:800,decliners:3200,limitDown:300,turnover:70},
  {date:'2026-12-04',indexReturnPct:null,advancers:null,decliners:null,turnover:60}];
 const out=projectIndexBreadthDivergence(series);
 assert.equal(out.weightSupportPatternDays,2);
 assert.equal(out.unknownSessions,1);
 assert.equal(out.sessions[3].divergence,null);
 assert.equal(out.longWindow.weakReboundDays,null);
 assert.equal(out.riskFacts.maxLimitDownShare,0.075);
 const withDef=projectIndexBreadthDivergence(series,{weakRebound:{maxIndexReturnPct:1,maxAdvShare:0.4}});
 assert.equal(withDef.longWindow.weakReboundDays,2);
 assert.equal(projectIndexBreadthDivergence([{date:'2026-13-01'}]).status,'unknown');
});

test('11/12/13 extreme sessions: labels only with thresholds, exit/queue unknown, streaks',()=>{
 const series=[{date:'2026-12-01',advancers:200,decliners:3800,flat:0,limitDown:600,limitUp:10,turnover:50,suspended:20},
  {date:'2026-12-02',advancers:3500,decliners:500,flat:0,limitDown:5,limitUp:400,turnover:200}];
 const noTh=projectExtremeSessions(series);
 assert.equal(noTh.labelledSessions,null);
 assert.match(noTh.sessions[0].verdict,/qs-thresholds/);
 assert.match(noTh.exitability,/unknown/);assert.match(noTh.queueFill,/unknown/);
 const th=projectExtremeSessions(series,{thresholds:{broadDeclineMaxAdvShare:0.1,panicMinLimitDownShare:0.1,broadRallyMinAdvShare:0.8,limitUpCrowdingMinShare:0.05},
  symbolLimitRows:[{symbol:'600001',date:'2026-12-01',state:'limit-down'},{symbol:'600001',date:'2026-12-02',state:'limit-down'},
   {symbol:'600002',date:'2026-12-01',state:'unknown'},{symbol:'600002',date:'2026-12-02',state:'limit-up'}]});
 assert.deepEqual(th.sessions[0].labels,['broad-decline','panic-selling-observed']);
 assert.deepEqual(th.sessions[1].labels,['broad-rally','limit-up-crowding']);
 assert.equal(th.limitStreaks.maxConsecutiveLimitDown,2);
 assert.equal(th.limitStreaks.unknownStates,1);
});

test('11b strategy extreme exposure: matured-only error rate, duplicate rejected',()=>{
 const rows=[
  {strategyId:'s1',symbol:'600001',date:'2026-12-01',selected:true,filteredOut:false,maturedReturnPct:-5},
  {strategyId:'s1',symbol:'600002',date:'2026-12-01',selected:true,filteredOut:false,maturedReturnPct:null},
  {strategyId:'s1',symbol:'600003',date:'2026-12-01',selected:false,filteredOut:true,maturedReturnPct:-8},
  {strategyId:'s1',symbol:'600004',date:'2026-12-02',selected:true,filteredOut:false,maturedReturnPct:9}];
 const out=projectStrategyExtremeExposure(rows,['2026-12-01']);
 assert.equal(out.strategies[0].selected.errorRate,1);
 assert.equal(out.strategies[0].selected.unknownLabel,1);
 assert.equal(out.strategies[0].filteredOut.meanMaturedReturnPct,-8);
 assert.equal(projectStrategyExtremeExposure([rows[0],rows[0]],['2026-12-01']).status,'unknown');
});

test('16/17 auction windows: gap/fade/spike measured, verdict unknown without QS, lookahead rejected',()=>{
 const t0=Date.parse('2026-12-01T00:00:00+08:00');
 const mk=(minute,price,volume,phase)=>({symbol:'600001',date:'2026-12-01',minute,price,volume,phase,
  prevClose:10,knownAt:t0+minute*60000+30000});
 const rows=[mk(565,10.5,100,'auction'),mk(570,10.5,100,'open'),mk(571,10.2,100,'minute'),
  mk(572,9.9,1000,'minute'),mk(573,9.5,100,'minute')];
 const out=projectAuctionIntradayWindows(rows,{thresholds:{fadePct:3,volumeSpikeMultiple:3}});
 const s=out.symbols[0];
 assert.equal(s.auctionGapPct,5);assert.ok(s.maxFadeFromOpenPct<-9);
 assert.equal(s.fadeWithinMinutes,2);assert.equal(s.volumeSpikeMinute,572);
 assert.ok(s.reversalAfterSpikePct<0);
 assert.match(projectAuctionIntradayWindows(rows).symbols[0].verdict,/unknown-qs/);
 const bad=rows.map(r=>({...r}));bad[2].knownAt=t0; // known before its minute
 assert.equal(projectAuctionIntradayWindows(bad).status,'unknown');
});

test('15/18 response chain: segment delays, missing unknown, reversed invalid, state reversals',()=>{
 const base=Date.parse('2026-12-01T10:00:00+08:00');
 const out=projectIntradayResponseChain([
  {eventId:'e1',eventAt:base,detectedAt:base+5000,dataUpdatedAt:base+8000,
   strategyRespondedAt:base+9000,notifiedAt:base+20000,stateSequence:['calm','risk','calm','risk']},
  {eventId:'e2',eventAt:base,detectedAt:base+3000},
  {eventId:'e3',eventAt:base,detectedAt:base-1}]);
 assert.equal(out.events[0].delaysMs['eventAt->detectedAt'],5000);
 assert.equal(out.events[0].complete,true);
 assert.equal(out.events[1].delaysMs['detectedAt->dataUpdatedAt'],null);
 assert.equal(out.events[2].status,'invalid-clock-order-or-future');
 assert.equal(out.stateChanges.totalReversals,2);
 assert.equal(out.segmentSummary['eventAt->detectedAt'].count,2);
});

test('21/32/40 stratified outcomes: denominators, unknown bucket, tradable subset, min sample',()=>{
 const rows=[
  {system:'a',symbol:'600001',signalDate:'2026-12-01',netReturnPct:5,tradable:true,blocked:false,style:'growth',environment:'risk-off',liquidity:'low'},
  {system:'a',symbol:'600002',signalDate:'2026-12-01',netReturnPct:-3,tradable:false,blocked:true,style:'growth',environment:'risk-off',liquidity:'low'},
  {system:'b',symbol:'600003',signalDate:'2026-12-01',netReturnPct:null,tradable:false,blocked:false}];
 const out=stratifyReplayOutcomes(rows,{minSample:2});
 const growth=out.dimensions.style.find(x=>x.value==='growth');
 assert.equal(growth.count,2);assert.equal(growth.meanNetReturnPct,1);
 assert.equal(growth.sampleBasis,'meets-caller-min-sample');
 assert.equal(out.dimensions.style.find(x=>x.value==='unknown').unknownOutcome,1);
 assert.equal(out.tradable.tradable.meanNetReturnPct,5);
 assert.equal(out.tradable.notTradable.blocked,1);
 assert.equal(stratifyReplayOutcomes([rows[0],rows[0]]).status,'unknown');
});

test('14b repeat decay + 09q/50e calibration: ordinal/bucket denominators, no claim without min sample',()=>{
 const rows=[];
 for(let i=0;i<3;i++)rows.push({decisionId:'d'+i,code:'600001',date:'2026-12-0'+(i+1),maturedReturnPct:6-i*4});
 rows.push({decisionId:'d9',code:'600002',date:'2026-12-01',maturedReturnPct:null});
 const decay=projectRepeatRecommendationDecay(rows);
 assert.equal(decay.ordinals[0].meanMaturedReturnPct,6);
 assert.equal(decay.ordinals[0].unknownOutcome,1);
 assert.equal(decay.decayObserved,null);
 assert.equal(projectRepeatRecommendationDecay(rows,{minSample:1}).decayObserved,true);
 const calRows=[{decisionId:'c1',date:'2026-12-01',score:40,maturedReturnPct:-2},
  {decisionId:'c2',date:'2026-12-01',score:90,maturedReturnPct:8},
  {decisionId:'c3',date:'2026-12-01',score:95,maturedReturnPct:null}];
 const cal=projectScoreCalibration(calRows,{edges:[60,80]});
 assert.equal(cal.buckets[2].count,2);assert.equal(cal.buckets[2].unknownOutcome,1);
 assert.equal(cal.highScoreAdvantage,null);
 assert.equal(projectScoreCalibration(calRows).reason,'qs-score-edges-required');
 assert.equal(projectScoreCalibration([calRows[0],calRows[0]],{edges:[60]}).status,'unknown');
});
