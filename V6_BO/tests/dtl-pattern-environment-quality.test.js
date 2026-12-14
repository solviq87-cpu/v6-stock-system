'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectPatternEnvironmentQuality,PATTERN_ENVIRONMENT_DEFINITION}=
 require('../src/core/research-pattern-candidates');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
// Synthetic archives in the exact archived shapes: 25 formation dates,
// index pairs from the second date on (24 pairs).
function archives({dropPairDate=null,labelFlip=false}={}){
 const dates=Array.from({length:25},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
 const labels=i=>[1,3,5,10,20].map(h=>i+h<25
  ?{horizon:h,state:'available-price-change',priceChangePct:h}
  :{horizon:h,state:'immature-at-archive-cutoff',priceChangePct:null});
 const pub={rows:dates.map((date,i)=>({date,labels:labels(i),candidates:[
  {id:'research/n-reversal',status:'fail'},
  {id:'research/web-box-break-close',status:i>=21?'pass':'fail'},
  {id:'research/old-duck-head',status:'unknown'}]}))};
 const nat={rows:dates.map((date,i)=>({date,labels:labels(i),patterns:[
  {id:'fourteen/volume-left-peak',status:'unknown'},
  {id:'fourteen/ma-glue-break',status:i>=21?'pass':'fail'}]}))};
 if(labelFlip)nat.rows[3].labels[0]={horizon:1,state:'available-price-change',priceChangePct:99};
 const pairs=dates.slice(1).filter(d=>d!==dropPairDate).map(date=>({date,
  shanghai:{priceChangePct:1,sign:'up'},shenzhen:{priceChangePct:1,sign:'up'}}));
 return {nativeArchive:nat,publicArchive:pub,indexArchive:{computed:{derivedPairs:pairs}}};
}
test('32.h definition is pre-declared and frozen',()=>{
 assert.equal(PATTERN_ENVIRONMENT_DEFINITION.declaredBeforeRun,true);
 assert.ok(Object.isFrozen(PATTERN_ENVIRONMENT_DEFINITION));
});
test('32.h main environment unknown until 20 pairs are known, then up',()=>{
 const r=projectPatternEnvironmentQuality(archives());
 assert.equal(r.status,'observed');
 // Formation i has i pairs on/before it; first 20 dates (i<20) are unknown.
 assert.deepEqual(r.environmentByDate.slice(0,20).map(e=>e.main),Array(20).fill('unknown'));
 assert.deepEqual(r.environmentByDate.slice(20).map(e=>e.main),Array(5).fill('up'));
 assert.equal(r.environmentByDate[0].sensitivity,'unknown'); // no pair on first date
 assert.equal(r.environmentByDate[1].sensitivity,'both-up');
});
test('32.h zero-match pattern reports zero cells, immature labels separate',()=>{
 const r=projectPatternEnvironmentQuality(archives());
 const zero=r.cells.main.filter(c=>c.patternId==='research/n-reversal'&&c.state==='pass');
 assert.ok(zero.length>0&&zero.every(c=>c.formationRows===0&&c.n===0&&c.meanPct===null));
 // Glue pass on last 4 dates, main=up: H20 all immature; H1 last date immature.
 const glueH20=r.cells.main.find(c=>c.patternId==='fourteen/ma-glue-break'&&c.state==='pass'&&c.environment==='up'&&c.horizon===20);
 assert.deepEqual([glueH20.formationRows,glueH20.n,glueH20.immature,glueH20.meanPct],[4,0,4,null]);
 const glueH1=r.cells.main.find(c=>c.patternId==='fourteen/ma-glue-break'&&c.state==='pass'&&c.environment==='up'&&c.horizon===1);
 assert.deepEqual([glueH1.n,glueH1.immature,glueH1.meanPct,glueH1.medianPct],[3,1,1,1]);
});
test('32.h missing join date or label disagreement fails closed',()=>{
 const missing=projectPatternEnvironmentQuality(archives({dropPairDate:'2026-01-10'}));
 assert.equal(missing.status,'invalid');assert.equal(missing.reason,'index-pair-date-missing');
 assert.deepEqual(missing.cells.main,[]);
 const flip=projectPatternEnvironmentQuality(archives({labelFlip:true}));
 assert.equal(flip.status,'invalid');assert.equal(flip.reason,'label-mismatch');
 assert.equal(projectPatternEnvironmentQuality({}).status,'invalid');
});
test('32.h complete workbench consumes the projection only when archives supplied',()=>{
 const history={source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',volumeUnit:'shares',
  bars:Array.from({length:65},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),
   open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000,amount:1000000};})}]};
 const withArchives=runCompleteWorkbench({history,patternEnvironmentArchives:archives()});
 assert.equal(withArchives.patternEnvironmentQuality.status,'observed');
 assert.equal(withArchives.patternEnvironmentQuality.patterns.length,5);
 const without=runCompleteWorkbench({history});
 assert.equal('patternEnvironmentQuality' in without,false);
});
