'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/pick-review-diagnostics');
const {projectExtremeSessions:E}=require('../src/core/market-mechanism-risk');
const {projectRegimeTransitions:T}=require('../src/core/observed-market-regime');
const S=require('../src/core/research-workspace-store');
const days=['2026-12-01','2026-12-02','2026-12-03'];
const at=d=>Date.parse(d+'T10:10:00+08:00');
test('50.e empty declared highest bucket cannot be replaced by an occupied lower bucket',()=>{
 const rows=[{decisionId:'a',date:days[0],score:40,maturedReturnPct:-3},{decisionId:'b',date:days[1],score:70,maturedReturnPct:4}];
 const r=D.projectScoreCalibration(rows,{edges:[60,80],minSample:1});
 assert.equal(r.buckets.at(-1).count,0);assert.equal(r.highScoreAdvantage,null);
});
test('14.b insufficient mature later recommendations are unknown, not a negative decay finding',()=>{
 const rows=[{decisionId:'a',code:'600000',date:days[0],maturedReturnPct:6},{decisionId:'b',code:'600000',date:days[1],maturedReturnPct:null}];
 assert.equal(D.projectRepeatRecommendationDecay(rows,{minSample:1}).decayObserved,null);
});
test('11/12/13 no threshold is unknown; complete non-hit is a true zero',()=>{
 const rows=[{date:days[0],advancers:50,decliners:50,flat:0,limitUp:0,limitDown:0}];
 assert.equal(E(rows).labelledSessions,null);
 const qs={broadDeclineMaxAdvShare:.1,panicMinLimitDownShare:.2,limitDownCrowdingMinShare:.2,broadRallyMinAdvShare:.9,limitUpCrowdingMinShare:.2};
 const r=E(rows,{thresholds:qs});assert.equal(r.labelledSessions,0);assert.equal(r.sessions[0].verdict,'evaluated-no-extreme-label');
});
test('11.a impossible market counts cannot produce an extreme label',()=>{
 const r=E([{date:days[0],advancers:1,decliners:99,flat:0,limitDown:200}],{thresholds:{panicMinLimitDownShare:.1}});
 assert.equal(r.sessions[0].limitDownShare,null);assert.equal(r.labelledSessions,null);
});
test('12.a limit streak cannot bridge missing declared sessions',()=>{
 const r=E(days.map(date=>({date,advancers:5,decliners:95})),{symbolLimitRows:[{symbol:'600000',date:days[0],state:'limit-down'},{symbol:'600000',date:days[2],state:'limit-down'}]});
 assert.equal(r.limitStreaks.maxConsecutiveLimitDown,1);assert.equal(r.limitStreaks.missingSessions,1);
});
test('25/26 explicit historical cutoff excludes a later-known regime',()=>{
 const r=T([{date:days[0],knownAt:days[0],regime:'risk_on'},{date:days[1],knownAt:days[2],regime:'risk_off'}],{tradeDates:days,asOf:days[1]});
 assert.equal(r.status,'unknown');assert.equal(r.transitions.length,0);
});
const frozen=(i,patch={})=>{const time=at(days[i]);return {role:'selected',code:'600000',date:days[i],at:time,freezeRecordedAt:time,freezeHash:S.digest(['freeze',i]),decisionId:S.digest(['decision',i]),price:10,priceBasis:'unadjusted',source:'tencent',quoteAt:time-500,receivedAt:time-100,score:70,
 windows:[{days:1,target:days[i+1],status:'observed',changePct:10,source:'tencent',receivedAt:Date.parse(days[i+1]+'T16:00:00+08:00'),archiveHash:'c'.repeat(64),observationHash:'d'.repeat(64),ohlc:{open:10,high:11,low:10,close:11}}],...patch};};
test('09.q/14.b original selected rows, gross-only mature window and original denominator',()=>{
 const result=D.projectFrozenReviewDiagnostics([{day:days[0],rows:[frozen(0),frozen(0,{role:'blocked'})]}],{asOf:Date.parse(days[2]+'T16:00:00+08:00'),horizonDays:1,edges:[60,80]});
 assert.equal(result.denominator.selectedRowsRead,1);assert.equal(result.repeat.ordinals[0].matured,1);assert.equal(result.calibration.buckets[1].count,1);assert.equal(result.returnBasis,'gross-price-change-not-net-return');
});
for(const [name,edit] of Object.entries({lateStrategy:r=>({strategyAt:r.at+1}),lateFreeze:r=>({freezeRecordedAt:r.at+15001}),staleQuote:r=>({quoteAt:r.at-15001}),badReceipt:r=>({receivedAt:r.quoteAt-1})}))test('frozen caller rejects '+name+' but retains the selected denominator',()=>{
 const row=frozen(0);Object.assign(row,edit(row));
 const result=D.projectFrozenReviewDiagnostics([{day:days[0],rows:[row]}],{asOf:Date.parse(days[2]+'T16:00:00+08:00'),horizonDays:1,edges:[60,80]});
 assert.equal(result.denominator.selectedRowsRead,1);assert.equal(result.denominator.excludedRows,1);assert.equal(result.repeat.status,'unknown');
});

test('11.a missing flat count cannot be assumed to be zero',()=>{
 const r=E([{date:days[0],advancers:1,decliners:99}],{thresholds:{broadDeclineMaxAdvShare:.1}});
 assert.equal(r.sessions[0].advShare,null);assert.deepEqual(r.sessions[0].labels,[]);
});
test('frozen duplicate identities exclude both copies rather than selecting the first',()=>{
 const r=frozen(0),v=D.projectFrozenReviewDiagnostics([{day:days[0],rows:[r,{...r,score:90}]}],{asOf:Date.parse(days[2]+'T16:00:00+08:00'),edges:[60,80]});
 assert.equal(v.denominator.selectedRowsRead,2);assert.equal(v.denominator.excludedRows,2);assert.equal(v.repeat.status,'unknown');
});
