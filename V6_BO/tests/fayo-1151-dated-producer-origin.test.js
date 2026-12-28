'use strict';
// #168 SYS06 STATE01 C37 SYS42. All sources and prices here are isolated
// fixture data. Historical qualification is distinct from intraday rights.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../src/core/recommendation-evidence-review');
const P=require('../src/core/pick-producer-freeze');
const {frozenProducerStrategyEvaluation}=require('../src/core/strategy-health-monitor');
function fromSuite(name,until,fields){
 const path=require.resolve('./'+name+'.test.js'),src=fs.readFileSync(path,'utf8'),end=src.indexOf(until);
 assert.ok(end>0);
 return Function('require',src.slice(0,end)+'\nreturn {'+fields+'}')(require('node:module').createRequire(path));
}
const {setup,day,publication,write,store}=fromSuite('pick-producer-freeze',"\ntest('",'setup,day,publication,write,store');
const {sandbox,stock,now}=fromSuite('signal-condition-producers','async function pair(','sandbox,stock,now');
const at=Date.parse(day+'T10:15:00+08:00'),layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
const set=(row,path,patch)=>Object.assign(path?path.split('.').reduce((v,k)=>v[k]??={},row):row,patch);
const dated=row=>R.reviewRecommendationEvidence(row,{purpose:'dated-observation',now:at});
const observation=(code='600000')=>({code,price:10,priceBasis:'unadjusted',canTrade:false,canNotify:false,
 tradeDate:day,quoteAt:at-30000,receivedAt:at-500,quoteSource:'tencent'});
const research=()=>({source:'tencent',tradeDate:day,receivedAt:at-500});
test('an optional quote permission is not dated authority and old observations never acquire instant rights',()=>{
 for(const path of layers)for(const target of ['row','research']){
  const row={...observation(),researchEvidence:research()};
  const obj=target==='row'?row:row.researchEvidence;
  set(obj,path,{firstKnownAt:at-500,canTrade:false,canNotify:false});
  assert.equal(dated(row).canObserve,true);assert.equal(dated(row).canRecommend,false);
  for(const change of [{withdrawn:true},{sourceConflict:true},{symbol:'688888'},{validUntil:at-1},
    {receivedAt:at+1},{quoteAvailableAt:at+1},{firstKnownAt:at+1},{publishedAt:at+1},
    {firstKnownAt:at-1,knownAt:at-10},{evidenceStatus:'invalidated'},{status:'unavailable'}]){
   const copy=structuredClone(row);set(target==='row'?copy:copy.researchEvidence,path,change);
   assert.equal(dated(copy).canObserve,false,JSON.stringify([target,path,change]));
  }
 }
 const fact={...observation(),feed:{quality:{revoked:true}},factEvidence:{kind:'issuer-announcement',
   source:'issuer',tradeDate:day,observedAt:at-200}};
 assert.equal(R.reviewRecommendationEvidence(fact,{purpose:'fact-broadcast',now:at}).canBroadcast,true);
});
test('real yier and lianban producers preserve a source veto and the original expiry beyond projection',()=>{
 for(const name of ['scanYiEr','scanLianbanRelay']){
  const {c,rows,run}=sandbox();run(name);
  const date='2026-11-13',receipt={tradeDate:date,source:'em',receivedAt:now-100};
  const row=stock({limitUpCount:name==='scanYiEr'?1:2,sealAmount:2e8,breakCount:0,
   sector:'板块',tradeDate:date,researchEvidence:receipt,sourceReceipt:{quality:{validUntil:now+5}}});
  c.S.ztPool=[row,stock({code:'000009',limitUpCount:name==='scanYiEr'?1:3,sealAmount:2e8,sector:'板块'})];
  c.S.ztBySector={'板块':c.S.ztPool};c.S.stocks=c.S.ztPool;
  for(const z of c.S.ztPool)c.S.klines.set(z.code,{rows});
  const good=c[name]()[0];
  assert.equal(good.researchEvidence.validUntil,now+5);
  const review=(r,t)=>R.reviewRecommendationEvidence(r,{purpose:'dated-observation',now:t}).canObserve;
  assert.equal(review(good,now),true);assert.equal(review(good,now+6),false);
  row.sourceReceipt.quality.withdrawn=true;
  const rejected=c[name]()[0];
  assert.equal(review(rejected,now),false);assert.equal(review(good,now),true);
  assert.deepEqual(receipt,{tradeDate:date,source:'em',receivedAt:now-100});
 }
});
test('rechecking a legacy selection does not edit the journal or give its five task IDs to a later receipt',t=>{
 const cfg=setup(t),list=[observation('600000'),observation('600001')];
 const frozen=write(cfg.root,publication('candidate-pool',list,at),at+1);
 const legacy=structuredClone(frozen);
 const row=legacy.data.rows[1];assert.equal(row.status,'selected');
 row.raw.quoteAvailableAt=at+1;
 const actual=store.digest(legacy),ids=row.tasks.map(x=>x.id);
 const review=P.reviewProducerPublications({...cfg,day,events:[legacy],now:at+60000});
 const good=review.rows.find(x=>x.code===list[0].code),bad=review.rows.find(x=>x.code===row.code);
 assert.equal(good.status,'selected');assert.equal(bad.canObserve,false);assert.notEqual(bad.status,'selected');
 assert.equal(review.producerCounts['candidate-pool'].selected,1);
 assert.equal(review.producerCounts['candidate-pool'].rejectedOnRead,1);
 assert.equal(bad.versions[0].recordedStatus,'selected');
 assert.deepEqual(bad.tasks.map(x=>x.id),ids);assert.ok(bad.tasks.every(x=>x.status==='original-evidence-incomplete'));
 const result=frozenProducerStrategyEvaluation([{day,status:'recorded',producerReview:review}],{expectedDays:[day],asOf:at+60000});
 assert.equal(result.summary.selected,1);assert.equal(result.invalidOriginalRows,1);
 assert.equal(store.digest(legacy),actual);
});
