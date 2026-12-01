'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/participation-plan-fixture');
const {createParticipationPlan}=require('../src/core/participation-plan');
const R=require('../src/core/participation-plan-replay');
function sample(){
  const x=fixture(),plan=createParticipationPlan(x),now=x.now;
  const observation={observedAt:now,quote:x.quote,confirmation:x.confirmations};
  const bar=(offset,patch={})=>({openAt:now+offset,closeAt:now+offset+60000,availableAt:now+offset+60000,
    open:10.22,close:10.22,low:10.21,high:10.24,volume:2e6,volumeUnit:'shares',complete:true,...patch});
  const assumptions={executionModel:'next-open-after-confirmation',sameBarPolicy:'stop-first',settlementDays:1,quantity:1000,
    maxParticipationRate:.01,calendar:{isOpen:()=>true}};
  return {...x,plan,bar,assumptions,confirmations:[observation],asOf:now+3*86400000};
}

test('historical range touches without prior explicit confirmation never create a hypothetical fill',()=>{
  const x=sample(),r=R.replayParticipationPlan({...x,bars:[x.bar(60000,{low:10,high:11})],confirmations:[]});
  assert.equal(r.status,'not-filled');assert.equal(r.entry,null);assert.equal(r.exit,null);assert.equal(r.netPnl,null);
  assert.equal(r.actualExecutionClaim,false);assert.equal(r.independentValueCertified,false);
});

test('entry confirmation uses next opening, fails when price gaps past the upper bound or liquidity is unavailable',()=>{
  const x=sample();
  for(const patch of [{open:x.plan.entry.high+.5,high:x.plan.entry.high+1,close:x.plan.entry.high+.5},
    {limitUp:true},{suspended:true},{volume:10},{volumeUnit:'hands'}]){
    const r=R.replayParticipationPlan({...x,bars:[x.bar(60000,patch)]});
    assert.equal(r.entry,null);assert.equal(r.status,'not-filled');assert.equal(r.unfilledReason,'next-open-outside-range-or-not-executable');
  }
  const r=R.replayParticipationPlan({...x,bars:[x.bar(60000)]});
  assert.equal(r.status,'hypothetical-open');assert.equal(r.entry.at,x.now+60000);assert.equal(r.entry.confirmedAt,x.now);
  assert.equal(r.entry.fillAssumption,'next-open-model-only');
});

test('a stop condition is recorded separately; same-day sale is blocked and a gap exits only under the later opening model',()=>{
  const x=sample(),stop=x.plan.risk.initialStop;
  const bars=[x.bar(60000,{low:stop-.1}),x.bar(120000,{open:stop-.1,close:stop-.1,low:stop-.2,high:10.24}),
    x.bar(86400000,{open:9.7,close:9.7,low:9.6,high:9.8})];
  const r=R.replayParticipationPlan({...x,bars});
  assert.equal(r.status,'hypothetical-closed');assert.equal(r.events.find(e=>e.kind==='condition-triggered').actualSale,false);
  assert.ok(r.events.some(e=>e.kind==='exit-not-executable'&&e.reason==='T+1'));
  assert.equal(r.exit.at,x.now+86400000);assert.ok(r.exit.price<stop);assert.equal(r.exit.reason,'risk-triggered');assert.ok(r.netPnl<0);
  assert.equal(r.exit.fillAssumption,'next-open-model-only');
});

test('same-bar target and risk may be explicitly ambiguous or conservatively prioritized, never optimistically sequenced',()=>{
  const x=sample(),both=x.bar(60000,{high:x.plan.targets[0].high+.1,low:x.plan.risk.initialStop-.1});
  const uncertain=R.replayParticipationPlan({...x,bars:[both],assumptions:{...x.assumptions,sameBarPolicy:'ambiguous'}});
  assert.equal(uncertain.status,'ambiguous');assert.equal(uncertain.netPnl,null);assert.equal(uncertain.exit,null);
  const conservative=R.replayParticipationPlan({...x,bars:[both,x.bar(86400000,{open:9.8,close:9.8,high:9.9,low:9.7})]});
  assert.equal(conservative.exit.reason,'risk-triggered');assert.ok(conservative.netPnl<0);
  assert.equal(conservative.pendingExit.sameBarConservative,true);
});

test('limit-down and suspension prevent modeled exits; a risk cannot be overwritten by a later target',()=>{
  const x=sample(),bars=[x.bar(60000,{low:x.plan.risk.initialStop-.1}),
    x.bar(86400000,{limitDown:true,high:x.plan.targets[0].high+.1}),
    x.bar(86400000+60000,{suspended:true}),x.bar(2*86400000,{open:9.8,close:9.8,low:9.7,high:10})];
  const r=R.replayParticipationPlan({...x,bars});assert.equal(r.exit.reason,'risk-triggered');
  assert.ok(r.events.some(e=>e.reason==='limit-down'));assert.ok(r.events.some(e=>e.reason==='liquidity-or-suspension'));
});

test('fixed and adaptive methods share observations, costs and conservative fill assumptions without declaring a winner',()=>{
  const x=sample(),bars=[x.bar(60000,{high:12.3,low:9.7}),x.bar(86400000,{open:9.8,close:9.8,high:9.9,low:9.7})];
  const fixedPolicy={version:'fixed-control-v1',frozenAt:x.now-100000,entryLowPct:-2.3,entryHighPct:-1.8,stopPct:5,target1Pct:6,target2Pct:12};
  const r=R.compareParticipationPlans({...x,structuralPlan:x.plan,fixedPolicy,bars});
  assert.equal(r.status,'descriptive-comparison');assert.equal(r.winner,null);assert.equal(r.independentValueCertified,false);
  assert.equal(r.fixed.assumptions.executionModel,r.structural.assumptions.executionModel);
  assert.equal(r.fixed.assumptions.sameBarPolicy,'stop-first');assert.equal(r.fixed.actualExecutionClaim,false);
  assert.equal(r.fixed.entry.at,r.structural.entry.at);assert.equal(typeof r.netDifference,'number');
  assert.throws(()=>R.fixedPercentageReference(x.plan,{...fixedPolicy,frozenAt:x.now+1}),/事前冻结/);
});

test('future, overlapping bars, unavailable calendars and omitted assumptions cannot manufacture a successful replay',()=>{
  const x=sample();
  assert.throws(()=>R.replayParticipationPlan({...x,assumptions:null}),/缺少明确/);
  assert.throws(()=>R.replayParticipationPlan({...x,bars:[x.bar(60000),x.bar(90000)]}),/乱序/);
  assert.throws(()=>R.replayParticipationPlan({...x,bars:[x.bar(60000,{availableAt:x.asOf+1})]}),/尚未可知/);
  const r=R.replayParticipationPlan({...x,bars:[x.bar(60000)],assumptions:{...x.assumptions,calendar:{isOpen:()=>null}}});
  assert.equal(r.entry,null);assert.equal(r.events[0].kind,'calendar-block');
});

test('newer failed or conflicting confirmations do not revive an earlier positive confirmation',()=>{
  const x=sample(),old=x.confirmations[0],later=x.now+1000;
  const failed={observedAt:later,quote:{...x.quote,quoteAt:later,receivedAt:later},confirmation:{...old.confirmation,dataAt:later,availableAt:later,
    values:{...old.confirmation.values,reboundConfirmed:false}}};
  const r=R.replayParticipationPlan({...x,bars:[x.bar(60000)],confirmations:[old,failed]});assert.equal(r.entry,null);
  const conflict={...old,confirmation:{...old.confirmation,values:{...old.confirmation.values,reboundConfirmed:false}}};
  assert.equal(R.replayParticipationPlan({...x,bars:[x.bar(60000)],confirmations:[old,conflict]}).entry,null);
  const fixedPolicy={version:'fixed-control-v1',frozenAt:x.now-100000,entryLowPct:-2.3,entryHighPct:-1.8,stopPct:5,target1Pct:6,target2Pct:12};
  for(const patch of [{code:x.plan.code,symbol:'000001'},{code:'000001',symbol:x.plan.code}]){
    const compared=R.compareParticipationPlans({...x,structuralPlan:x.plan,fixedPolicy,bars:[x.bar(60000)],
      confirmations:[{...old,quote:{...old.quote,...patch}}]});
    assert.equal(compared.structural.entry,null);assert.equal(compared.fixed.entry,null,'a fixed-price comparison cannot bypass the shared identity gate');
  }
});

test('a gap beyond no-chase cancels the original plan and missing liquidity consumes the old confirmation',()=>{
  const x=sample(),gap=x.bar(60000,{open:11,high:11.1,low:10.21,close:10.22});
  const late={...x.confirmations[0],observedAt:x.now+119000,quote:{...x.quote,quoteAt:x.now+119000,receivedAt:x.now+119000},
    confirmation:{...x.confirmations[0].confirmation,dataAt:x.now+119000,availableAt:x.now+119000}};
  const cancelled=R.replayParticipationPlan({...x,bars:[gap,x.bar(120000)],confirmations:[...x.confirmations,late]});
  assert.equal(cancelled.entry,null);assert.equal(cancelled.events[0].cancelled,true);
  const used=R.replayParticipationPlan({...x,bars:[x.bar(60000,{volume:1}),x.bar(120000)]});
  assert.equal(used.entry,null);assert.equal(used.events.filter(e=>e.kind==='entry-not-executable').length,1);
});

test('cross-stock, retracted or adjusted historical rows cannot create hypothetical participation evidence',()=>{
 const x=sample();
 for(const patch of [{code:'000001'},{symbol:'000001'},{retracted:true},{sourceConflict:true},{priceBasis:'qfq'}]){
  assert.throws(()=>R.replayParticipationPlan({...x,bars:[x.bar(60000,patch)]}),/回放K线/);
 }
 const later=x.bar(2*86400000,{availableAt:x.asOf+1});
 assert.throws(()=>R.replayParticipationPlan({...x,bars:[x.bar(60000,{low:x.plan.risk.initialStop-.1}),x.bar(86400000),later]}),/尚未可知/);
});
test('fair comparison snapshots mutable calendar once per day and rejects non-T+1 comparison',()=>{
 const x=sample(),bars=[x.bar(60000,{high:12.3,low:9.7}),x.bar(86400000,{open:9.8,close:9.8,high:9.9,low:9.7})];
 const fixedPolicy={version:'fixed-control-v1',frozenAt:x.now-100000,entryLowPct:-2.3,entryHighPct:-1.8,stopPct:5,target1Pct:6,target2Pct:12};
 let calls=0;
 const args={...x,structuralPlan:x.plan,fixedPolicy,bars,assumptions:{...x.assumptions,calendar:{isOpen:()=>++calls<=2}}};
 const r=R.compareParticipationPlans(args);
 assert.equal(calls,2);assert.equal(r.status,'descriptive-comparison');assert.equal(r.calendarEvidence.days.length,2);assert.match(r.comparisonContractFingerprint,/^[a-f0-9]{64}$/);
 assert.throws(()=>R.compareParticipationPlans({...args,assumptions:{...x.assumptions,settlementDays:0}}),/T\+1/);
 assert.equal(r.structural.evidenceCoverage.providerVerified,false);assert.equal(r.fixed.evidenceCoverage.settlementBasis,'A-share-T+1-hypothetical');
});
