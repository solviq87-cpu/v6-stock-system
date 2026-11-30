'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const repo=path.resolve(__dirname,'..');
const D=require(path.join(repo,'src/core/research-workspace-decision'));
const S=require(path.join(repo,'src/core/research-workspace-store'));
const {buildDailyConclusion:build}=require(path.join(repo,'src/core/research-daily-conclusion'));
const {at,dates}=require(path.join(repo,'tests/helpers/research-workspace-fixtures'));
function item(){return {symbol:'600000',name:'独立合成检查',signalId:'review-signal',horizon:5,expiresAt:at(71),
 quality:{usable:true},blockedBySafety:false,tradable:true,strategy:{version:'source-v1',pass:true,riskFilter:{pass:true}},
 rationale:{symbol:'600000',asOf:at(70),rationaleVersion:'review-v1',strategyVersion:'source-v1',
 selection:{watchEligible:true},reviewPriority:{lane:'observed-watch',order:0,missing:[],riskReasons:[],sourceStatus:'unique'},
 sector:{name:'合成行业',status:'imported-unverified'},conditions:{satisfied:[{id:'original',status:'reported-match'}],waiting:[],invalidation:['原证据撤回则失效']},risks:[],
 // This remains a synthetic test. Use a permitted provider label so the
 // positive control and each negative isolate timing/status, not name rejection.
 evidenceReferences:['feed','market','sector'].map(kind=>({kind,source:'tencent',tradeDate:dates[70],observedAt:at(70)-1000,
  knownAt:at(70)-800,availableAt:at(70)-900,recordedAt:at(70)-700,status:'observed-unverified'})),
 evidenceIndependence:{independenceCertified:false,independentConfirmations:null}}};}
function screen(value,sequence=1){const data=D.screeningRecord({items:[value]},{asOf:at(70)+sequence,provenance:'independent-synthetic-review'});
 return {kind:'screen',data,sequence,recordedAt:at(70)+sequence,hash:S.digest({data,sequence})};}
const rows=[];
function inspect(id,patch){const value=item();patch?.(value);const e=screen(value),out=build([e],{asOf:at(70)+10});
 rows.push({id,input:value,context:e.data.rows[0].researchContext,actual:{priority:out.priority.length,watch:out.watch.length,
  counterEvidence:[...out.priority,...out.watch].map(c=>c.counterEvidence),risks:out.risks,reasons:[...out.priority,...out.watch].map(c=>c.reasons)}});return out;}
test('control: original complete same-day evidence is review eligible',()=>assert.equal(inspect('valid-control').priority.length,1));
test('explicit fixture source never becomes eligible even with complete clocks',()=>{
 const out=inspect('explicit-fixture-source',x=>x.rationale.evidenceReferences.forEach(r=>r.source='provided-review-fixture'));assert.equal(out.priority.length,0);
});
test('P1: observed clock without any original availability clock must remain observation-only',()=>{
 const out=inspect('no-known-or-receipt-clock',x=>x.rationale.evidenceReferences.forEach(r=>{delete r.knownAt;delete r.availableAt;delete r.recordedAt;}));assert.equal(out.priority.length,0);
});
test('P1: prior-day references must not qualify as same-day market/sector evidence',()=>{
 const out=inspect('prior-day-references',x=>x.rationale.evidenceReferences.forEach(r=>{r.tradeDate=dates[69];r.observedAt=at(69)-1000;r.availableAt=at(69)-900;r.knownAt=at(69)-800;r.recordedAt=at(69)-700;}));assert.equal(out.priority.length,0);
});
test('P1: superseded references must not qualify positive support',()=>{
 const out=inspect('superseded-reference',x=>x.rationale.evidenceReferences[1].status='superseded');assert.equal(out.priority.length,0);
});
test('P1: an absent reference status does not certify observed evidence',()=>{
 const out=inspect('missing-reference-status',x=>delete x.rationale.evidenceReferences[1].status);assert.equal(out.priority.length,0);
});
test('P1: separately archived counterevidence must affect candidate review and risk summary',()=>{
 const out=inspect('explicit-counterevidence',x=>x.rationale.counterEvidence=['原公告已被撤回，支持依据不再有效']);assert.equal(out.priority.length,0);assert.ok(out.risks.rows.some(x=>/撤回/.test(x)));
});
test('P2: invalid horizon values do not become a declared evaluation horizon',()=>{
 for(const horizon of [0,-1,false,{},[]]){const out=inspect('invalid-horizon-'+JSON.stringify(horizon),x=>x.horizon=horizon);assert.equal(out.priority.length,0,String(horizon));}
});
test('P1: an earlier explicit validity bound cannot be ignored in favor of later expiry',()=>{
 const out=inspect('conflicting-validity-bounds',x=>x.validUntil=at(70)-1);assert.equal(out.priority.length,0);
});
test('P2: a changed expiry is material in the daily changes projection',()=>{
 const a=item(),b=item();b.expiresAt=at(70)+100;
 const one=screen(a,1),two=screen(b,2),out=build([one,two],{asOf:at(70)+10});
 rows.push({id:'changed-expiry',before:a.expiresAt,after:b.expiresAt,actual:out.changes.screen});assert.equal(out.changes.screen.total,1);
});
