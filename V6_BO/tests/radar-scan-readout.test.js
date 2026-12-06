'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projectRadarScan}=require('../src/core/radar-scan-readout');
const day='2026-12-04', now=Date.parse('2026-12-04T02:30:00Z');
const work={pending:42,asOf:now-1000,scope:'coalesced-original-public-input'};
const receipt={day,checkedAt:now-500,received:100,qualified:80,scope:'original-monitor-input',fullMarketCertified:false,
  firstQuoteAt:now-4000,lastQuoteAt:now-1000,spanMs:3000};
const hit={id:'rule/x',label:'原策略',version:'v1',source:'original',firstSeenAt:now-2000,quoteAt:now-1000};
const row=(code,hits,scope='public')=>({code,sourceConclusions:[{scope,strategyEvidence:hits}]});
const read=(extra={})=>projectRadarScan({day,now,work,receipt,items:[],...extra});
test('reports actual pending count and completed subbatch without inventing percentage',()=>{
  const r=read();assert.equal(r.work.status,'pending-reported');assert.equal(r.work.pending,42);
  assert.equal(r.lastBatch.qualified,80);assert.equal(r.lastBatch.spanMs,3000);
  assert.equal(r.progressPercent,null);assert.equal(r.fullMarketCertified,false);assert.equal(r.canTrade,false);
});
test('stale positive queue is unconfirmed, not a live scanning claim',()=>{
  const r=read({work:{...work,asOf:now-15001}});assert.equal(r.work.status,'pending-unconfirmed');
});
test('zero queue is not full market completion',()=>{
  const r=read({work:{...work,pending:0}});assert.equal(r.work.status,'queue-empty-reported');assert.equal(r.progressPercent,null);
});
test('capacity and observation failures retain original failure',()=>{
  for(const failed of ['capacity-exceeded','observation-failed']){
    const r=read({work:{pending:0,asOf:now,failed}});assert.equal(r.work.status,'failed');assert.equal(r.work.failure,failed);
  }
});
test('prior day, future, negative and unknown-scope work are not reported',()=>{
  for(const invalid of [{...work,asOf:now-86400000},{...work,asOf:now+1},{...work,pending:-1},{...work,scope:'other'}]){
    assert.equal(read({work:invalid}).work.pending,null);
  }
  const historical=read({day:'2026-12-03'});assert.equal(historical.work.pending,null);assert.equal(historical.lastBatch,null);
});
test('missing and invalid batch receipts never appear as zero or complete',()=>{
  for(const invalid of [null,{...receipt,qualified:101},{...receipt,day:'2026-12-03'},{...receipt,checkedAt:now+1},{...receipt,fullMarketCertified:true}]){
    assert.equal(read({receipt:invalid}).lastBatch,null);
  }
});
test('actual zero qualified remains zero, not unknown',()=>{
  const r=read({receipt:{...receipt,qualified:0,firstQuoteAt:null,lastQuoteAt:null,spanMs:null}});
  assert.equal(r.lastBatch.qualified,0);assert.equal(r.lastBatch.firstQuoteAt,null);
});
test('contradictory quote interval is not displayed',()=>{
  for(const invalid of [{...receipt,spanMs:1},{...receipt,lastQuoteAt:now},{...receipt,firstQuoteAt:now-86400000}]){
    assert.equal(read({receipt:invalid}).lastBatch.spanMs,null);
  }
});
test('deduplicates public securities and preserves strategy versions',()=>{
  const r=read({items:[row('600001',[hit,hit]),row('600001',[hit]),row('600002',[hit,{...hit,version:'v2'}])]});
  assert.equal(r.archive.securitiesWithVerifiedHits,2);assert.deepEqual(r.archive.strategies.map(s=>[s.version,s.archivedSecurities]),[['v1',2],['v2',1]]);
});
test('private, future, undated and unversioned hits cannot inflate counts',()=>{
  const r=read({items:[row('600001',[hit],'private'),row('600002',[{...hit,quoteAt:now+1}]),row('600003',[{...hit,version:null}]),row('600004',[{...hit,source:null}]),row('600005',[hit])]});
  assert.equal(r.archive.securitiesWithVerifiedHits,1);assert.equal(r.archive.securitiesWithMissingEvidence,3);
  assert.equal(r.archive.strategies[0].archivedSecurities,1);
});
test('absent input remains unknown and conflicting labels fall back to exact ID',()=>{
  assert.equal(read({items:null}).archive.available,false);
  const r=read({items:[row('600001',[hit]),row('600002',[{...hit,label:'其他名称'}])]});
  assert.equal(r.archive.strategies[0].label,hit.id);
});
