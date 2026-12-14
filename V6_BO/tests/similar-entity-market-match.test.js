'use strict';
// DTL 47.b: market entity through the original similar entry
// (validate -> admit -> match -> workbench read-out). Stock similarCases
// behaviour is regression-checked unchanged below.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {validateSimilarEntityQuery,matchSimilarEntityCandidates}=require('../src/core/similar-entity-query');
const {similarEntitySamples}=require('../src/core/research-interaction-workbench');
const FEATURES=[{name:'trend5',knownAtRequired:true,scale:5},{name:'vol20',knownAtRequired:true,scale:1}];
const query={entityType:'market',entityId:'sh-sz-equal-index-context',asOf:'2026-11-23',features:FEATURES,labelHorizons:[5]};
const qf={trend5:{value:-2,knownAt:'2026-11-23'},vol20:{value:1.3,knownAt:'2026-11-23'}};
const cand=(asOf,trend5,vol20,label)=>({entityType:'market',entityId:'sh-sz-equal-index-context',asOf,
  features:{trend5:{value:trend5,knownAt:asOf},vol20:{value:vol20,knownAt:asOf}},
  labels:{5:label}});
const mature=(value,maturedAt)=>({value,maturedAt,knownAt:maturedAt});

test('47.b market entity admitted and matched at original entry, workbench reads neighbours',()=>{
  assert.equal(validateSimilarEntityQuery(query).status,'accepted-pending-qs-dat');
  const candidates=[cand('2026-10-01',-2.1,1.35,mature(-3,'2026-10-09')),
    cand('2026-09-01',4,2.5,mature(2,'2026-09-09')),
    cand('2026-10-15',-1.8,1.2,mature(-1,'2026-10-23'))];
  const r=matchSimilarEntityCandidates(query,qf,candidates,{k:2,horizon:5});
  assert.equal(r.status,'descriptive-similar-entity-neighbours');
  assert.deepEqual(r.neighbours.map(n=>n.asOf),['2026-10-01','2026-10-15']);
  assert.equal(r.prediction,-2); // mean of mature neighbour labels
  assert.equal(r.unconditionalMean,-2/3);
  assert.equal(r.similarityScoreComputed,true);assert.equal(r.canTrade,false);
  for(const n of r.neighbours)assert.ok(Math.abs(n.similarity-1/(1+n.distance))<1e-12);
  const viaWorkbench=similarEntitySamples('/tmp',{...query,queryFeatures:qf,candidates,match:{k:2,horizon:5}});
  assert.equal(viaWorkbench.status,'descriptive-similar-entity-neighbours');
  assert.deepEqual(viaWorkbench.neighbours.map(n=>n.asOf),['2026-10-01','2026-10-15']);
  assert.equal(viaWorkbench.prediction,-2);assert.equal(viaWorkbench.similarityScoreComputed,true);
  // Without queryFeatures/match the previous admission-only behaviour is unchanged.
  const admissionOnly=similarEntitySamples('/tmp',{...query,candidates});
  assert.equal(admissionOnly.status,'candidates-admitted-pending-qs-similarity');
  assert.equal(admissionOnly.similarityScoreComputed,false);
});

test('47.b future candidate and not-yet-known features are rejected, never ranked',()=>{
  const future=cand('2026-11-24',-2,1.3,mature(9,'2026-11-23'));
  const lateFeature=cand('2026-10-01',-2,1.3,mature(-3,'2026-10-09'));
  lateFeature.features.trend5.knownAt='2026-10-02'; // known after its own asOf
  const r=matchSimilarEntityCandidates(query,qf,[future,lateFeature],{k:10,horizon:5});
  assert.equal(r.status,'unknown');assert.deepEqual(r.neighbours,[]);
  assert.equal(r.rejectedCount,2);
  assert.ok(r.rejected.some(x=>x.reasons.includes('candidate-not-historical')));
  assert.ok(r.rejected.some(x=>x.reasons.includes('feature-not-known-at-candidate-asOf:trend5')));
  const badQuery=matchSimilarEntityCandidates(query,
    {trend5:{value:-2,knownAt:'2026-11-24'},vol20:qf.vol20},[],{k:10,horizon:5});
  assert.equal(badQuery.status,'rejected');
  assert.ok(badQuery.errors.includes('query-feature-not-known-at-asOf:trend5'));
});

test('47.b immature label neighbour is preserved but excluded from prediction',()=>{
  const candidates=[cand('2026-11-20',-2,1.3,mature(8,'2026-11-27')), // matures after query asOf
    cand('2026-10-01',-2.2,1.4,mature(-4,'2026-10-09'))];
  const r=matchSimilarEntityCandidates(query,qf,candidates,{k:2,horizon:5});
  assert.equal(r.neighbours.length,2);
  assert.equal(r.neighbours[0].asOf,'2026-11-20');
  assert.equal(r.neighbours[0].outcome,null);assert.equal(r.neighbours[0].labelStatus,'unknown');
  assert.equal(r.prediction,-4);assert.equal(r.coverage.mature,1);assert.equal(r.coverage.unavailable,1);
});

test('47.b stock substitution, bad scale and undeclared horizon stay rejected',()=>{
  assert.equal(matchSimilarEntityCandidates({...query,entityId:'600000'},qf,[],{}).status,'rejected');
  assert.equal(validateSimilarEntityQuery({...query,features:[{name:'x',knownAtRequired:true,scale:0}]}).status,'rejected');
  assert.equal(validateSimilarEntityQuery({...query,features:[{name:'x',knownAtRequired:true,scale:NaN}]}).status,'rejected');
  const r=matchSimilarEntityCandidates(query,qf,[],{k:10,horizon:20});
  assert.equal(r.status,'rejected');assert.ok(r.errors.includes('horizon-not-declared-in-labelHorizons'));
});

test('47.b stock similarCases path unchanged (categorical matched/total, causal neighbours)',()=>{
  const base=path.join(__dirname,'../public/nova/shortline');
  const {signals,parseKCsv,similarCases}=require(path.join(base,'backtest.mjs'));
  const bars=parseKCsv(fs.readFileSync(path.join(base,'sample-kline.csv'),'utf8'));
  const dates=[...new Set(bars.map(b=>b.date))].sort();
  const market=dates.map((date,i)=>({date,indexChange:i%2?1:-1,trend:'多头',availableAt:date+' 15:00'}));
  const state={catalog:require(path.join(base,'catalog.json')),bars,market,corrections:[]};
  const target=signals(state).find(t=>similarCases(state,t).neighbours.length>0);
  assert.ok(target);
  const r=similarCases(state,target);
  assert.equal(r.version,'causal-similarity-2');
  for(const n of r.neighbours){
    assert.equal(n.similarity,n.coverage.matched/n.coverage.total);
    assert.ok(n.date<target.date);assert.ok(n.similarity>=0.6);
  }
  const sorted=[...r.neighbours].sort((a,b)=>b.similarity-a.similarity);
  assert.deepEqual(r.neighbours.map(n=>n.similarity),sorted.map(n=>n.similarity));
});
