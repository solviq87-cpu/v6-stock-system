'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {makeScenario,read,at,T}=require('./helpers/fayo-forward-fixture.cjs');
const {adaptAuthorizedHistory}=require('../src/core/factor-authorized-market-bridge');
const {runOnce}=require('../scripts/factor-eod-capture');

function standalone(t,change){
 const s=makeScenario({root:path.resolve(__dirname,'..')});
 t.after(()=>s.cleanup());
 const {history,now}=s.prepare(0);
 const {picksFile,marketFile,factorsFile:factorFile}=s.cycle;
 const picks=read(picksFile),factors=read(factorFile),market=adaptAuthorizedHistory(history,{now});
 change({picks,factors,market,bar:market.stocks[0].bars.at(-1)});
 for(const [file,x] of [[picksFile,picks],[factorFile,factors],[marketFile,market]])
  fs.writeFileSync(file,JSON.stringify(x));
 const outputDir=path.join(s.dir,'standalone');
 return {outputDir,direct:()=>require('../src/core/factor-evidence-capture').captureFactorEpisode({
   candidates:picks,market,factorSnapshot:factors,now
 }),apply:()=>runOnce({picksFile,marketFile,factorFile,outputDir,now})};
}
const close=at(T,'15:00:00');
for(const [title,change] of [
 ['late hit price',({picks})=>picks.items[0].hit[0].priceKnownAt=picks.asOf+1],
 ['future industry revision',({factors})=>factors.rows[0].industryEvidence.revisedAt=factors.asOf+1],
 ['future quote source',({factors})=>factors.rows[0].feed.sourceTimestamp=factors.asOf+1],
 ['late total',({market,bar})=>bar.amountKnownAt=market.observedAt+1],
 ['evidence recorded before receipt',({market,bar})=>Object.assign(bar,{receivedAt:market.observedAt,recordedAt:market.observedAt-1})],
 ['unfinished daily bar',({bar})=>bar.complete=false],
 ['daily bar before close',({bar})=>bar.receivedAt=close-1],
 ['adjusted daily price',({bar})=>bar.priceBasis='adjusted'],
 ['conflicting hit symbol',({picks})=>picks.items[0].hit[0].code='600002'],
 ['stale proof',({factors})=>factors.rows[0].factorEvidence.leaderStrengthScore.stale=true]
]){
 test('SYS46 standalone capture declines '+title+' before writing',t=>{
  const {outputDir,apply,direct}=standalone(t,change);
  assert.throws(direct,/冻结研究的来源/);
  assert.throws(apply,/冻结研究的来源/);
  assert.deepEqual(fs.readdirSync(outputDir),[]);
 });
}
test('SYS46 standalone capture preserves cutoff equality, earlier source clocks and idempotence',t=>{
 const {outputDir,apply,direct}=standalone(t,({market,bar,factors,picks})=>{
  Object.assign(bar,{closed:true,receivedAt:market.observedAt,recordedAt:market.observedAt,
   sourceTimestamp:null,quoteAt:close-1000,firstObservedAt:close,priceBasis:'unadjusted'});
  factors.rows[0].industryEvidence.revisedAt=factors.asOf;
  picks.items[0].hit[0].priceKnownAt=picks.asOf;
 });
 const frozen=direct();
 assert.equal(frozen.cohort.canTrade,false);
 assert.equal(frozen.features.canTrade,false);
 const result=apply();
 assert.equal(result.cohortFingerprint,frozen.cohort.fingerprint);
 assert.equal(result.featureFingerprint,frozen.features.fingerprint);
 assert.equal(result.canTrade,false);
 assert.equal(result.productionWeightsChanged,false);
 assert.equal(result.status,'new-frozen-evidence');
 assert.equal(apply().status,'already-frozen-identical');
 assert.equal(fs.readdirSync(outputDir).length,3);
});
test('SYS46 bridge checks an explicit per-bar clock before conversion',t=>{
 const s=makeScenario({root:path.resolve(__dirname,'..')});
 t.after(()=>s.cleanup());
 const {history,now}=s.prepare(0);
 const bar=history.stocks[0].bars.at(-1);
 bar.amountKnownAt=history.observedAt+1;
 assert.throws(()=>adaptAuthorizedHistory(history,{now}),/历史市场数据的来源/);
 bar.amountKnownAt=history.observedAt;
 assert.equal(adaptAuthorizedHistory(history,{now}).asOf,T);
});
test('direct evidence rejects cycles but permits reused, consistent feed metadata',()=>{
 const {adverse}=require('../src/core/factor-capture-provenance');
 const shared={provider:'sample'}, metadata={first:shared,second:shared};
 const root={asOf:close,items:[],metadata};
 assert.equal(adverse(root,'picksFile'),false);
 shared.parent=metadata;
 assert.equal(adverse(root,'picksFile'),true);
});
