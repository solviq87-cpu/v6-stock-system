'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessDtlDataReceiptReadiness,planDtlIncrementalRerun,DTL_READINESS_CATALOG}
 =require('../src/core/dtl-data-receipt-readiness');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const asOf=Date.parse('2026-12-13T12:00:00+08:00');
const H=n=>String(n).padStart(64,'a').slice(0,64).replace(/a/g,()=>'abcdef0123'[n%10]);
const env=(n,extra={})=>({source:'dat-owner',datasetId:'ds-'+n,receiptHash:H(n),
 knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:'2026-12-01',coverageEnd:'2026-12-11',
 denominator:100,observedCount:95,...extra});
const row=(r,key)=>r.rows.find(x=>x.key===key);

test('catalog covers exactly the 27 data + 14 receipt conditions, no acceptance claimed',()=>{
 const ids=DTL_READINESS_CATALOG.flatMap(c=>c.conditionIds);
 assert.equal(ids.length,41);assert.equal(new Set(ids).size,41);
 assert.equal(DTL_READINESS_CATALOG.filter(c=>c.kind==='receipt')
   .reduce((n,c)=>n+c.conditionIds.length,0),14);
 assert.equal(DTL_READINESS_CATALOG.filter(c=>c.kind==='data')
   .reduce((n,c)=>n+c.conditionIds.length,0),27);
 const r=assessDtlDataReceiptReadiness({asOf,evidence:{}});
 assert.deepEqual(r.counts,{'waiting-receipt':9,'waiting-data':8});
 assert.ok(r.rows.every(x=>x.acceptanceClaimed===false&&x.dispatchAllowed===false&&
   x.releaseCondition&&x.owner&&x.nextAction));
 assert.equal(r.acceptanceClaimed,false);assert.equal(r.canTrade,false);
});

test('valid owner receipts become ready-to-consume; malformed stay fail-closed',()=>{
 const evidence={
  'source-scope-receipt':env(1,{licenseScope:'research-use',priceBasis:'unadjusted'}),
  'fund-flow-receipt':env(2,{unit:'cny',scope:'all-a'}),
  'producer-exclusion-receipt':env(3,{exclusionKind:'risk-filter',decisionId:'d-1',freezeHash:H(9)}),
  'auction-minute-method-receipt':env(4,{methodId:'qs-window',methodVersion:'v2',methodHash:H(8)}),
  'event-original-receipt':env(5,{eventId:'ev-1',revision:2}),
  'recovery-contract-receipt':env(6,{contractId:'qs-rec',contractVersion:'v1',
    dimensions:['breadth','volume','coreStocks','strategySignals']}),
  'daily-eligibility-receipt':env(7,{environmentBasis:'pit-regime'}),
  'trading-rule-contract-receipt':env(8,{ruleVersion:'c-20261212',boardTypes:['main','gem'],stHandling:'unknown-reject'}),
  'liquidity-original-receipt':env(9,{unit:'cny',scope:'all-a'}),
  'style-membership-pit':env(10,{styleBasis:'mcap-pit'})};
 const r=assessDtlDataReceiptReadiness({asOf,evidence});
 for(const k of Object.keys(evidence))assert.equal(row(r,k).status,'ready-to-consume',k);
 // future knownAt, simulated, over-coverage and missing fields all fail closed
 const bad=assessDtlDataReceiptReadiness({asOf,evidence:{
  'fund-flow-receipt':env(2,{unit:'cny',scope:'all-a',knownAt:asOf+1}),
  'source-scope-receipt':env(1,{licenseScope:'x',priceBasis:'y',simulated:true}),
  'liquidity-original-receipt':env(9,{unit:'cny',scope:'all-a',observedCount:101}),
  'producer-exclusion-receipt':env(3,{decisionId:'d-1'})}});
 for(const k of ['fund-flow-receipt','source-scope-receipt','liquidity-original-receipt','producer-exclusion-receipt'])
  assert.equal(row(bad,k).status,'invalid-receipt',k);
 assert.ok(row(bad,'producer-exclusion-receipt').missing.includes('exclusionKind'));
});

test('same receipt hash reused across checks is an identity conflict',()=>{
 const e=env(1,{licenseScope:'x',priceBasis:'y'});
 const r=assessDtlDataReceiptReadiness({asOf,evidence:{
  'source-scope-receipt':e,'fund-flow-receipt':{...e,unit:'cny',scope:'all-a'}}});
 // Both sides of a contested identity are invalid: the first occurrence
 // may be the impostor, so it must not stay ready-to-consume.
 for(const k of ['source-scope-receipt','fund-flow-receipt']){
  assert.equal(row(r,k).status,'invalid-receipt',k);
  assert.ok(row(r,k).missing.includes('reused-receipt-across-checks'),k);}
});

test('frozen cohort maturity: pending stays waiting with next date, matured ready, dup unknown',()=>{
 const cal={source:'authorized-calendar',hash:H(3),
  tradeDates:['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-14']};
 const pending=assessDtlDataReceiptReadiness({asOf,evidence:{'frozen-cohort-maturity':
  {calendar:cal,frozen:[{signalDate:'2026-12-09',horizons:[1,5],freezeHash:H(4)}]}}});
 const p=row(pending,'frozen-cohort-maturity');
 assert.equal(p.status,'waiting-data');
 assert.deepEqual(p.detail.horizons.map(h=>[h.horizonSessions,h.matured,h.pending,h.nextMaturityDate]),
  [[1,1,0,null],[5,0,1,null]]); // beyond declared calendar: unknown, not invented
 const matured=assessDtlDataReceiptReadiness({asOf,evidence:{'frozen-cohort-maturity':
  {calendar:cal,frozen:[{signalDate:'2026-12-07',horizons:[1,3],freezeHash:H(4)}]}}});
 assert.equal(row(matured,'frozen-cohort-maturity').status,'ready-to-consume');
 const dup=assessDtlDataReceiptReadiness({asOf,evidence:{'frozen-cohort-maturity':
  {calendar:cal,frozen:[{signalDate:'2026-12-07',horizons:[1],freezeHash:H(4)},
   {signalDate:'2026-12-08',horizons:[1],freezeHash:H(4)}]}}});
 assert.equal(row(dup,'frozen-cohort-maturity').status,'invalid-receipt');
 assert.equal(row(dup,'frozen-cohort-maturity').detail.unknownRows,1);
});

test('series checks: same-window, extreme thresholds only when caller-declared, long-window',()=>{
 const rows=[{date:'2026-12-10',indexReturn:.01,advancers:900,decliners:3000,limitUp:20,limitDown:800,turnover:1e11},
             {date:'2026-12-11',indexReturn:-.02,advancers:500,decliners:3400,limitUp:10,limitDown:1200,turnover:9e10}];
 const r=assessDtlDataReceiptReadiness({asOf,evidence:{
  'index-breadth-same-window':env(1,{rows}),
  'extreme-session-coverage':env(2,{rows}),
  'long-window-regime-accumulation':env(3,{rows})}});
 assert.equal(row(r,'index-breadth-same-window').status,'ready-to-consume');
 assert.equal(row(r,'extreme-session-coverage').detail.candidateExtremeDays,null);
 const declared=assessDtlDataReceiptReadiness({asOf,evidence:{
  'extreme-session-coverage':env(2,{rows,thresholds:{limitDownAtLeast:1000}})}});
 assert.deepEqual(row(declared,'extreme-session-coverage').detail.candidateExtremeDays,['2026-12-11']);
 const unordered=assessDtlDataReceiptReadiness({asOf,evidence:{
  'long-window-regime-accumulation':env(3,{rows:[rows[1],rows[0]]})}});
 assert.equal(row(unordered,'long-window-regime-accumulation').status,'invalid-receipt');
});

test('intraday clock, recovery dimensions partial, ablation independence',()=>{
 const bars=[570,575].map(minute=>({date:'2026-12-11',minute,knownAt:asOf-5000,recordedAt:asOf-4000}));
 const r=assessDtlDataReceiptReadiness({asOf,evidence:{
  'intraday-minute-clock':env(1,{expectedMinutesPerDay:2,rows:bars}),
  'recovery-dimension-series':{breadth:env(2,{rows:[{date:'2026-12-11',value:.4}]}),
    volume:env(3,{rows:[{date:'2026-12-11',value:null}]})},
  'ablation-independent-sample':{
    reference:{periodStart:'2026-01-01',periodEnd:'2026-06-30',symbols:['600000','000001'],receiptHash:H(4)},
    independent:{periodStart:'2026-07-01',periodEnd:'2026-12-11',symbols:['300750'],receiptHash:H(5)}}}});
 assert.equal(row(r,'intraday-minute-clock').status,'ready-to-consume');
 assert.equal(row(r,'intraday-minute-clock').detail.completeDays,1);
 const rec=row(r,'recovery-dimension-series');
 assert.deepEqual(rec.detail.readyDimensions,['breadth']); // all-null volume is not ready, never zero-filled
 assert.equal(rec.status,'invalid-receipt'); // coreStocks/strategySignals still missing
 assert.ok(rec.missing.includes('coreStocks'));
 assert.equal(row(r,'ablation-independent-sample').status,'ready-to-consume');
 const overlap=assessDtlDataReceiptReadiness({asOf,evidence:{'ablation-independent-sample':{
   reference:{periodStart:'2026-01-01',periodEnd:'2026-06-30',symbols:['600000'],receiptHash:H(4)},
   independent:{periodStart:'2026-06-01',periodEnd:'2026-12-11',symbols:['600000'],receiptHash:H(5)}}}});
 assert.equal(row(overlap,'ablation-independent-sample').status,'invalid-receipt');
 const dupBar=assessDtlDataReceiptReadiness({asOf,evidence:{
  'intraday-minute-clock':env(1,{expectedMinutesPerDay:2,rows:[bars[0],bars[0]]})}});
 assert.equal(row(dupBar,'intraday-minute-clock').status,'invalid-receipt');
});

test('incremental rerun plan: only newly ready rerun, regression withdraws, unchanged idempotent',()=>{
 const before=assessDtlDataReceiptReadiness({asOf,evidence:{}});
 const after=assessDtlDataReceiptReadiness({asOf,evidence:{
  'fund-flow-receipt':env(2,{unit:'cny',scope:'all-a'})}});
 const plan=planDtlIncrementalRerun(before,after);
 assert.deepEqual(plan.rerunOriginalConsumers,['fund-flow-receipt']);
 assert.deepEqual(plan.conditionIdsForRerun,['09.h','30.c']);
 assert.equal(plan.actualDispatch,false);
 assert.equal(planDtlIncrementalRerun(after,after).unchanged,true);
 assert.deepEqual(planDtlIncrementalRerun(after,after).rerunOriginalConsumers,[]);
 const regressed=planDtlIncrementalRerun(after,before);
 assert.deepEqual(regressed.withdrawPriorProjection,['fund-flow-receipt']);
});

test('wired into buildSystemReadiness only when evidence supplied (default unchanged)',()=>{
 const plain=buildSystemReadiness({now:asOf});
 assert.equal(plain.dtlDataReceiptReadiness,null);
 const wired=buildSystemReadiness({now:asOf,dtlEvidence:{}});
 assert.equal(wired.dtlDataReceiptReadiness.conditionCount,41);
 assert.equal(wired.canTrade,false);
 assert.throws(()=>assessDtlDataReceiptReadiness({asOf:0,evidence:{}}));
});

test('illegal calendar dates are rejected fail-closed, never RangeError',()=>{
 for(const bad of ['2026-13-01','2026-00-10','2026-12-32','2026-02-29','2026-04-31']){
  const r=assessDtlDataReceiptReadiness({asOf,evidence:{
   'source-scope-receipt':env(1,{licenseScope:'x',priceBasis:'y',coverageStart:bad})}});
  assert.equal(row(r,'source-scope-receipt').status,'invalid-receipt',bad);
  assert.ok(row(r,'source-scope-receipt').missing.includes('coverageWindow'),bad);}
 const leap=assessDtlDataReceiptReadiness({asOf,evidence:{
  'source-scope-receipt':env(1,{licenseScope:'x',priceBasis:'y',
   coverageStart:'2024-02-29',coverageEnd:'2024-03-01'})}});
 assert.equal(row(leap,'source-scope-receipt').status,'ready-to-consume');
 const series=assessDtlDataReceiptReadiness({asOf,evidence:{
  'index-breadth-same-window':env(1,{rows:[{date:'2026-13-01',indexReturn:.01,
   advancers:1,decliners:2,limitUp:0,limitDown:0,turnover:1}]})}});
 assert.equal(row(series,'index-breadth-same-window').status,'invalid-receipt');
});

test('ready check with changed receipt/detail reruns; identical stays idempotent',()=>{
 const v1=assessDtlDataReceiptReadiness({asOf,evidence:{
  'fund-flow-receipt':env(2,{unit:'cny',scope:'all-a'})}});
 const v2=assessDtlDataReceiptReadiness({asOf,evidence:{
  'fund-flow-receipt':env(3,{unit:'cny',scope:'all-a',observedCount:99})}});
 assert.equal(row(v1,'fund-flow-receipt').status,'ready-to-consume');
 assert.equal(row(v2,'fund-flow-receipt').status,'ready-to-consume');
 assert.notEqual(v1.fingerprint,v2.fingerprint);
 assert.deepEqual(planDtlIncrementalRerun(v1,v2).rerunOriginalConsumers,['fund-flow-receipt']);
 assert.deepEqual(planDtlIncrementalRerun(v1,v1).rerunOriginalConsumers,[]);
 const rows1=[{date:'2026-12-10',indexReturn:.01,advancers:900,decliners:3000,limitUp:20,limitDown:800,turnover:1e11}];
 const rows2=[...rows1,{date:'2026-12-11',indexReturn:-.02,advancers:500,decliners:3400,limitUp:10,limitDown:1200,turnover:9e10}];
 const s1=assessDtlDataReceiptReadiness({asOf,evidence:{'index-breadth-same-window':env(1,{rows:rows1})}});
 const s2=assessDtlDataReceiptReadiness({asOf,evidence:{'index-breadth-same-window':env(1,{rows:rows2})}});
 assert.deepEqual(planDtlIncrementalRerun(s1,s2).rerunOriginalConsumers,['index-breadth-same-window']);
});
