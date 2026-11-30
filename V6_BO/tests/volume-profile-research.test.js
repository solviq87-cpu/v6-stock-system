'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../src/strategy/volume-profile-research');
const copy=x=>JSON.parse(JSON.stringify(x));
const at=(d,t='16:00:00')=>Date.parse(d+'T'+t+'+08:00');
function fixture(){
  const tradeDates=['2026-11-23','2026-11-24','2026-11-25','2026-11-26'];
  const rows=tradeDates.map((date,i)=>({date,open:9.5+i*.25,close:9.8+i*.4,high:10.5+i*.4,low:9+i*.2,
    volume:1000000*(i+1),knownAt:at(date),turnoverPct:i+1,turnoverKnownAt:at(date),turnoverSource:'public-turnover',
    corporateAction:false,corporateActionKnownAt:at(date,'08:00:00')}));
  return {code:'600000',rows,tradeDates,source:'public-archived-prices',asOf:at(tradeDates.at(-1)),priceBasis:'unadjusted',volumeUnit:'shares',
    binEdges:[8,9,10,11,12,13],window:{startDate:tradeDates[0],endDate:tradeDates[2]},allocation:'close-allocation',
    currentPrice:10.5,currentPriceAt:at(tradeDates.at(-1))-10000,
    freeFloatHistory:[{effectiveDate:'2026-11-20',floatShares:100000000,knownAt:at('2026-11-20'),source:'public-capital',verified:true}],estimateHoldings:true};
}

test('A reports historical traded volume; B stays a named assumption with unknown initial holdings',()=>{
  const f=fixture(),r=P.buildVolumeProfile(f);
  assert.equal(r.status,'approximation-only');assert.equal(r.A.totalVolume,6000000);assert.equal(r.A.actualHoldings,false);
  assert.match(r.A.approximation,/未观察真实逐价/);assert.equal(r.B.status,'assumption-only');
  assert.ok(Math.abs(r.B.unobservedInitialMass-Math.exp(-.06))<1e-8);
  assert.ok(Math.abs(r.B.observedModelCoverage+r.B.unobservedInitialMass-1)<1e-7);
  assert.equal(r.B.actualCost,false);assert.equal(r.independentEvidenceCount,1);
});

test('bins and input window are fixed and never silently expanded to accommodate prices',()=>{
  const f=fixture(),original=copy(f);f.binEdges=[10,11,12];
  const r=P.buildVolumeProfile(f);assert.equal(r.status,'insufficient-evidence');assert.ok(r.gaps.includes('fixed-bins-do-not-cover-window'));
  assert.deepEqual(r.binEdges,[10,11,12]);assert.deepEqual(f.rows,original.rows);
  assert.throws(()=>P.buildVolumeProfile({...f,binEdges:[8,9,9]}),/分箱/);
});

test('different daily approximations are explicit and preserve total allocated volume',()=>{
  const f=fixture(),close=P.buildVolumeProfile(f),uniform=P.buildVolumeProfile({...f,allocation:'daily-uniform-range'});
  assert.match(uniform.A.approximation,/均匀/);
  assert.ok(Math.abs(uniform.A.distribution.bins.reduce((n,b)=>n+b.volume,0)-6000000)<1e-6);
  assert.notDeepEqual(uniform.A.distribution.bins,close.A.distribution.bins);
  assert.equal(uniform.A.actualCost,false);
});

test('price-level mode needs source-bound original observations and reconciled totals',()=>{
  const f=fixture();f.allocation='price-level';
  assert.equal(P.buildVolumeProfile(f).status,'insufficient-evidence');
  for(const row of f.rows)Object.assign(row,{priceLevels:[{price:row.close,volume:row.volume}],priceLevelsKnownAt:row.knownAt,
    priceLevelsSource:f.source,priceLevelsKind:'observed-trades',priceLevelsReceiptHash:'a'.repeat(64)});
  assert.equal(P.buildVolumeProfile(f).status,'observed-volume-only');
  f.rows[1].priceLevels[0].volume-=1;
  assert.ok(P.buildVolumeProfile(f).gaps.includes('price-level-volume-total-mismatch'));
});

test('stale, future and unknown reference prices never produce current above/below cost claims',()=>{
  const f=fixture(),fresh=P.buildVolumeProfile(f);
  assert.ok(fresh.A.distribution.peaks.length);assert.notEqual(fresh.A.distribution.abovePriceShare,null);
  const stale=P.buildVolumeProfile({...f,currentPriceAt:f.asOf-15001});
  assert.equal(stale.referencePrice.status,'stale');assert.equal(stale.A.distribution.abovePriceShare,null);
  assert.ok(stale.A.distribution.peaks.every(p=>p.relativeToPrice==='unknown'));
  assert.equal(P.buildVolumeProfile({...f,currentPriceAt:f.asOf+1}).referencePrice.status,'unknown');
  assert.equal(P.buildVolumeProfile({...f,currentPriceAt:f.asOf-15000}).referencePrice.status,'fresh-original-price');
});

test('bins crossing the reference price are kept separate rather than claiming exact support or resistance',()=>{
  const r=P.buildVolumeProfile(fixture()),d=r.A.distribution;
  assert.ok(d.straddlingPriceShare>0);assert.ok(Math.abs(d.abovePriceShare+d.belowPriceShare+d.straddlingPriceShare-1)<1e-7);
  assert.equal(d.bins.find(b=>b.lower===10).relativeToPrice,'straddles');
});

test('unknown units, mixed prices, unavailable bars and missing sessions degrade the profile',()=>{
  const changes=[f=>delete f.volumeUnit,f=>f.rows[1].priceBasis='qfq',f=>f.rows[1].knownAt=f.asOf+1,
    f=>f.rows.splice(1,1),f=>f.rows[1].volume=0,f=>f.rows.push(copy(f.rows[1])),f=>delete f.tradeDates];
  for(const mutate of changes){const f=fixture();mutate(f);assert.equal(P.buildVolumeProfile(f).status,'insufficient-evidence');}
});

test('a future day outside the frozen window cannot affect the earlier distribution',()=>{
  const f=fixture(),r=P.buildVolumeProfile(f),changed=copy(f);changed.rows[3].close=999;changed.rows[3].volume=1;
  assert.deepEqual(P.buildVolumeProfile(changed),r);
});

test('missing or unverified historical free float suppresses only B, leaving A visible',()=>{
  const changes=[f=>delete f.freeFloatHistory,f=>delete f.freeFloatHistory[0].verified,
    f=>f.freeFloatHistory[0].knownAt=f.asOf,f=>f.freeFloatHistory[0].floatShares=null];
  for(const mutate of changes){const f=fixture();mutate(f);const r=P.buildVolumeProfile(f);
    assert.equal(r.A.status,'approximation-only');assert.equal(r.B.status,'unavailable');assert.equal(r.B.bins,null);}
});

test('free-float changes, unknown corporate actions and contradictory turnover never create a true cost',()=>{
  const cases=[['free-float-change-needs-reconciliation',f=>f.freeFloatHistory.push({effectiveDate:'2026-11-24',floatShares:200000000,knownAt:at('2026-11-24','08:00:00'),source:'public-capital',verified:true})],
    ['corporate-action-state-unknown-or-changed',f=>delete f.rows[1].corporateAction],
    ['turnover-free-float-denominator-conflict',f=>f.rows[1].turnoverPct=15],
    ['missing-historical-turnover-evidence',f=>f.rows[1].turnoverKnownAt=f.asOf+1]];
  for(const [reason,mutate] of cases){const f=fixture();mutate(f);assert.equal(P.buildVolumeProfile(f).B.reason,reason);}
});

test('a future capital-history revision does not alter an earlier holding model',()=>{
  const f=fixture(),a=P.buildVolumeProfile(f);f.freeFloatHistory.push({effectiveDate:'2026-12-01',floatShares:null,knownAt:f.asOf+10000});
  assert.deepEqual(P.buildVolumeProfile(f).B,a.B);
});

test('adjusted prices need a frozen adjustment reference and never become actual account cost',()=>{
  const f=fixture();f.priceBasis='qfq';assert.ok(P.buildVolumeProfile(f).gaps.includes('unfrozen-adjustment-version'));
  f.adjustmentRef='qfq-asof-20261126';f.adjustmentKnownAt=f.asOf;
  const r=P.buildVolumeProfile(f);assert.equal(r.A.status,'approximation-only');assert.equal(r.B.reason,'adjusted-prices-not-account-cost');
});

test('comparisons reject changed bins, unequal windows and mixed price basis',()=>{
  const f=fixture(),first=P.buildVolumeProfile(f),later={...f,window:{startDate:f.tradeDates[1],endDate:f.tradeDates[3]}};
  const good=P.compareVolumeProfiles(first,P.buildVolumeProfile(later));assert.equal(good.status,'descriptive-comparison');
  assert.equal(good.migration.kind,'historical-allocated-volume-center-change');assert.ok(good.migration.priceChange>0);
  assert.equal(P.compareVolumeProfiles(first,P.buildVolumeProfile({...later,binEdges:[8,9,10.1,11,12,13]})).status,'not-comparable');
  assert.equal(P.compareVolumeProfiles(first,P.buildVolumeProfile({...later,window:{startDate:f.tradeDates[2],endDate:f.tradeDates[3]}})).status,'not-comparable');
  const mutated=copy(first);mutated.A.totalVolume+=1;assert.throws(()=>P.compareVolumeProfiles(mutated,first),/指纹/);
});

test('peak and concentration summaries remain one price-volume evidence family',()=>{
  const r=P.buildVolumeProfile(fixture()),s=P.summarizeVolumeProfile(r);
  assert.equal(s.evidenceFamily,'price-volume');assert.equal(s.independentEvidenceCount,1);
  assert.equal(s.actualCost,false);assert.equal(s.hypotheticalCost.actualCost,false);
  assert.ok(s.tradedVolume.peaks.length<=3);assert.ok(JSON.stringify(s).length<4000);
  assert.equal(s.calibratedProbability,false);assert.equal(s.canTrade,false);
});

test('holding-cost assumptions cannot use another security or invalid share units',()=>{
  for(const patch of [{code:'600001'},{floatSharesUnit:'lots'},{floatShares:100000000.5}]){
    const f=fixture();f.code='600000';Object.assign(f.freeFloatHistory[0],patch);
    const result=P.buildVolumeProfile(f);
    assert.equal(result.A.status,'approximation-only');
    assert.equal(result.B.status,'unavailable');
    assert.equal(result.B.actualCost,false);
  }
});

test('a later receipt alias or invalid clock cannot authorize a historical volume profile or cost denominator',()=>{
  for(const availableAt of [fixture().asOf+1,'invalid-clock']){
    const f=fixture();f.rows[1].availableAt=availableAt;
    assert.equal(P.buildVolumeProfile(f).status,'insufficient-evidence');
    const g=fixture();g.freeFloatHistory[0].availableAt=availableAt;
    const result=P.buildVolumeProfile(g);
    assert.equal(result.A.status,'approximation-only');
    assert.equal(result.B.status,'unavailable');
  }
});

test('frozen profile migration requires the same explicit security identity',()=>{
  const f=fixture(), first=P.buildVolumeProfile(f);
  const later={...f,window:{startDate:f.tradeDates[1],endDate:f.tradeDates[3]}};
  assert.equal(P.compareVolumeProfiles(first,P.buildVolumeProfile(later)).status,'descriptive-comparison');
  for(const code of ['600001',undefined]){
    const comparison=P.compareVolumeProfiles(first,P.buildVolumeProfile({...later,code}));
    assert.equal(comparison.status,'not-comparable');
    assert.ok(comparison.reasons.includes('security-identity-missing-or-changed'));
    assert.equal(comparison.migration,null);
  }
  assert.equal(P.compareVolumeProfiles(P.buildVolumeProfile({...f,code:undefined}),P.buildVolumeProfile({...later,code:undefined})).status,'not-comparable');
});
test('raw reference prices cannot be compared with differently adjusted profile bins',()=>{
  const f=fixture();
  assert.equal(P.buildVolumeProfile({...f,currentPriceBasis:'qfq'}).A.distribution.abovePriceShare,null);
  const adjusted={...f,priceBasis:'qfq',adjustmentRef:'qfq-frozen-v1',adjustmentKnownAt:f.asOf};
  for(const patch of [{},{currentPriceBasis:'unadjusted'},{currentPriceBasis:'qfq',currentPriceAdjustmentRef:'other-vintage'}]){
    const r=P.buildVolumeProfile({...adjusted,...patch});
    assert.equal(r.status,'approximation-only');
    assert.equal(r.referencePrice.status,'unknown');
    assert.equal(r.A.distribution.abovePriceShare,null);
  }
  const matched=P.buildVolumeProfile({...adjusted,currentPriceBasis:'qfq',currentPriceAdjustmentRef:'qfq-frozen-v1'});
  assert.equal(matched.referencePrice.status,'fresh-original-price');
  assert.notEqual(matched.A.distribution.abovePriceShare,null);
});

test('volume profile and hypothetical capital evidence stay bound to the declared security',()=>{
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'}]){
    const f=fixture();Object.assign(f.rows[1],patch);
    const result=P.buildVolumeProfile(f);
    assert.equal(result.status,'insufficient-evidence');
    assert.ok(result.gaps.includes('security-identity-conflict'));
  }
  const same=fixture();same.rows.forEach(row=>Object.assign(row,{code:'600000',symbol:'600000'}));
  assert.equal(P.buildVolumeProfile(same).A.status,'approximation-only');
  assert.equal(P.buildVolumeProfile({...same,code:undefined}).status,'insufficient-evidence');
  const cap=fixture();Object.assign(cap.freeFloatHistory[0],{code:'600000',symbol:'600001'});
  const result=P.buildVolumeProfile(cap);
  assert.equal(result.A.status,'approximation-only');
  assert.equal(result.B.status,'unavailable');
});
