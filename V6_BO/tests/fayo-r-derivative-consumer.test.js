'use strict';
// Isolated declarations, never production/provider data or an entitlement.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const W=require('../src/core/deep-research-workspace');
const {reviewAssetTransmission}=require('../src/core/asset-transmission-review');
const T=Date.parse('2026-11-27T14:50:00+08:00');
const {derivativeSnapshot:snapshot}=require('./fixtures/conditional-derivatives');

function row(){return {id:'derivative-view-1',revision:1,source:'research-source',kind:'index-derivative-snapshot',publishedAt:T,snapshot:snapshot()};}
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-derivative-consumer-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function save(dir,r,{stamp=T+2000,revision=0,authorize=()=>true}={}){return W.importDeepEvidence(dir,{type:'assetObservations',records:[r],revision,requestId:'derivative-import-'+revision},{now:stamp,authorize});}
function projection(dir,now=T+3000){return reviewAssetTransmission(W.readDeepEvidence(dir,{asOf:now}).materials.assetObservations,{asOf:now}).derivatives;}
const flags=r=>{assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.canTrain,false);assert.equal(r.independentValueVerified,false);};

test('F28 existing private journal and deep module69 consume all four conditional calculations without account writes',async t=>{
 const dir=root(t),r=row(),original=JSON.stringify(r.snapshot),saved=save(dir,r),before=fs.readFileSync(path.join(dir,'000001.json'));
 const report=await W.runDeepResearch({root:dir,shortlineRoot:path.join(dir,'missing-shortline'),newsRoot:path.join(dir,'missing-news'),now:T+3000,replica:true});
 const p=report.research.modules[69].assetTransmission.derivatives;flags(p);assert.equal(p.status,'conditional-imported-research');assert.equal(p.snapshots.length,1);
 const x=p.snapshots[0];assert.equal(x.archiveHash,saved.hash);assert.equal(x.snapshotAsOf,T);assert.equal(x.firstKnownAt,T+2000);assert.equal(x.evaluatedAt,T+3000);assert.equal(x.timing,'retrospective-explicit-import');
 assert.equal(x.result.options[0].status,'conditional-model-implied');assert.equal(x.result.termStructure[0].status,'conditional-matched-moneyness');assert.equal(x.result.skew[0].status,'conditional-symmetric-otm-skew');assert.equal(x.result.basis[0].status,'conditional-carry-reference');
 assert.deepEqual(p.optionVolatilities[0].impliedVolatility,x.result.options[0].volatility);assert.deepEqual(p.termStructure[0].farMinusNear,x.result.termStructure[0].farMinusNear);assert.deepEqual(p.skew[0].putMinusCall,x.result.skew[0].putMinusCall);assert.equal(p.basis[0].rawBasisPoints,x.result.basis[0].rawBasisPoints);assert.equal(p.currentRiskAssessment,false);
 for(const k of ['authorizationVerified','sourceVerified','liveDataVerified','modelIndependentlyValidated','canTrade','canTrain','canNotify'])assert.equal(x.result[k],false);
 assert.equal(report.writesAccount,false);assert.equal(report.canTrade,false);assert.deepEqual(fs.readFileSync(path.join(dir,'000001.json')),before);assert.equal(JSON.stringify(r.snapshot),original);
});
test('F28 actual import receipt cannot be backdated by nested snapshot time or a late read',t=>{
 const dir=root(t),r=row();r.firstKnownAt=T-86400000;save(dir,r);
 assert.equal(projection(dir,T+1999).snapshots.length,0);
 const early=projection(dir),late=projection(dir,T+10000);assert.equal(early.snapshots[0].firstKnownAt,T+2000);assert.equal(late.snapshots[0].firstKnownAt,T+2000);assert.equal(late.snapshots[0].snapshotAsOf,T);
 late.snapshots[0].result.options[0].volatility.mid=999;assert.notEqual(projection(dir).snapshots[0].result.options[0].volatility.mid,999);
});
test('F28 mismatched provider, future snapshot and expired current declared usage never borrow a valid older result',t=>{
 for(const [i,mutate] of [r=>{r.snapshot.provider='another'},r=>{r.snapshot.asOf=T+5000},r=>{r.snapshot.scope.validUntil=T+2500}].entries()){
  const dir=path.join(root(t),'case'+i);save(dir,row());const r=row();r.revision=2;mutate(r);save(dir,r,{revision:1,stamp:T+2100});
  const p=projection(dir);flags(p);assert.equal(p.snapshots.length,1);assert.equal(p.snapshots[0].result.status,'unknown');assert.deepEqual(p.snapshots[0].result.options,[]);
 }
});
test('F28 withdrawn and contradictory original revisions cannot resurrect prior imported calculations',t=>{
 for(const sameRevision of [false,true]){const dir=root(t);save(dir,row());const r=row();r.retracted=true;r.revision=sameRevision?1:2;save(dir,r,{revision:1,stamp:T+2100});const p=projection(dir);flags(p);assert.equal(p.status,'not-observed');assert.deepEqual(p.snapshots,[]);}
});
test('F28 stale or impossible source quotes retain original per-contract unknown and never become current risk',t=>{
 const dir=root(t),r=row();r.snapshot.options[0].bid=120;r.snapshot.options[0].ask=121;r.snapshot.futures[0].observedAt=T-15001;r.snapshot.futures[0].receivedAt=T-15000;save(dir,r);
 const p=projection(dir);flags(p);assert.equal(p.snapshots[0].result.options[0].status,'unknown');assert.equal(p.snapshots[0].result.basis[0].status,'unknown');assert.equal(p.snapshots[0].result.riskPreference,null);
});
test('F28 more than four active snapshots blocks the whole conditional batch rather than selecting advantageous reports',t=>{
 const dir=root(t);for(let i=0;i<5;i++){const r=row();r.id+='-'+i;save(dir,r,{revision:i});}
 const p=projection(dir);flags(p);assert.equal(p.status,'input-budget-exceeded');assert.equal(p.requestedSnapshots,5);assert.deepEqual(p.snapshots,[]);
});
test('F28 normal empty research does not execute a derivative model or add a provider dependency',()=>{
 const {reviewDerivativeRisk}=require('../src/core/public-market-context');const raw=JSON.stringify(reviewDerivativeRisk());
 const p=reviewAssetTransmission([],{asOf:T+3000}).derivatives;flags(p);assert.equal(p.status,'not-observed');assert.deepEqual(p.snapshots,[]);assert.equal(JSON.stringify(reviewDerivativeRisk()),raw);
});
test('F28 original editor authorization and idempotent journal request remain authoritative',t=>{
 const dir=root(t);assert.throws(()=>save(dir,row(),{authorize:()=>false}),/授权/);assert.equal(W.readDeepEvidence(dir).events.length,0);
 const first=save(dir,row()),repeat=save(dir,row(),{stamp:T+9000});assert.equal(repeat.hash,first.hash);assert.equal(projection(dir).snapshots[0].firstKnownAt,T+2000);assert.equal(W.readDeepEvidence(dir).events.length,1);
});
test('F28 same-named contracts retain underlying and dataset identity in every shallow consumer row',t=>{
 const dir=root(t),a=row();save(dir,a);const b=row();b.id='derivative-view-2';
 b.snapshot=JSON.parse(JSON.stringify(b.snapshot),(key,value)=>key==='underlyingId'?'SSE50':key==='datasetId'?'dataset-other':value);
 save(dir,b,{revision:1,stamp:T+2200});const p=projection(dir);
 assert.deepEqual(p.snapshots.map(r=>[r.id,r.underlyingId,r.datasetId]),[['derivative-view-1','CSI300','dataset-derivatives'],['derivative-view-2','SSE50','dataset-other']]);
 for(const key of ['optionVolatilities','termStructure','skew','basis']){
  assert.ok(p[key].some(r=>r.snapshotId==='derivative-view-1'&&r.underlyingId==='CSI300'&&r.datasetId==='dataset-derivatives'));
  assert.ok(p[key].some(r=>r.snapshotId==='derivative-view-2'&&r.underlyingId==='SSE50'&&r.datasetId==='dataset-other'));
 }
});
