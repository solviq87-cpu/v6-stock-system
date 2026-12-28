'use strict';
// Synthetic controls, including newly hashed invalid receipts. No forecast evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const core=process.cwd()+'/V6_BO/src/core/';
const {projectDataKindContribution}=require(core+'factor-shadow-evolution');
const {pairedReceipt,qualityPct}=require(core+'data-kind-paired-evidence');
const hash=s=>createHash('sha256').update(s).digest('hex');
const at=Date.parse('2026-12-18T16:00:00+08:00');
const next=Date.parse('2026-12-21T09:30:00+08:00');
const asOf=Date.parse('2026-12-25T16:00:00+08:00');
const sources={
  funds:{net:0,unit:'CNY',scope:'stock'},
  news:{publishedAt:at,eventId:'control',contentHash:hash('released')},
  fundamental:{publishedAt:at,reportPeriod:'2026-09-30',filingId:'control',contentHash:hash('filing')},
  knowledge:{recordId:hash('record'),validUntil:asOf,snapshotHash:hash('snapshot')}
};
function project(dataKind,patch={},cutoff=at+1){
  const arm={dataKind,scope:'with-vs-without-data-kind',source:'control',horizonDays:5,
    cohortFingerprint:hash('cohort'),costFingerprint:hash('event'),windowFingerprint:hash('window')};
  const evidence={symbol:'600000',source:arm.source,tradeDate:'2026-12-18',knownAt:at,recordedAt:at,
    revision:1,sourceHash:hash('source'),...sources[dataKind],...patch};
  const pair={pairId:'control',symbol:evidence.symbol,signalDate:evidence.tradeDate,targetDate:'2026-12-25',
    cutoff,outcomeKnownAt:asOf,evidence,withValuePct:qualityPct(75,true),withoutValuePct:qualityPct(50,true),
    quality:{observed:true,withPct:75,withoutPct:50,targetHash:hash('outcome'),modelHash:hash('model'),commonInputHash:hash('input')}};
  pair.receiptHash=pairedReceipt(arm,pair);
  const r=projectDataKindContribution({arms:[{...arm,pairs:[pair]}],asOf});
  assert.equal(r.autoPromotion,false);
  assert.equal(r.productionWeightsChanged,false);
  assert.equal(r.contributionVerified,false);
  assert.equal(r.results[0].verdict,'unknown');
  return r.results[0].pairedSamples;
}
for(const kind of Object.keys(sources)){
  test(kind+' cannot incorporate intervening sessions into a T+5 forecast',()=>{
    assert.equal(project(kind),1);
    assert.equal(project(kind,{},next-1),1);
    assert.equal(project(kind,{},next),0);
    assert.equal(project(kind,{},asOf-86400000),0);
  });
  test(kind+' late receipt or expired evidence invalidates a rehashed forecast',()=>{
    assert.equal(project(kind,{retrievedAt:at,observedAt:at,validUntil:at+2,withdrawnAt:at+2}),1);
    for(const change of [{retrievedAt:at+2},{observedAt:at+2},{sourceTimestamp:at+2},
      {firstObservedAt:at+2},{validUntil:at+1},{retrievedAt:'no timezone'},{availableAt:at+1}]){
      assert.equal(project(kind,change),0,JSON.stringify(change));
    }
  });
}
test('49.b source aliases cannot override matching net or calendar',()=>{
  assert.equal(project('funds',{fundsSourceTimestamp:at,fundsRetrievedAt:at,netInflowYuan:0}),1);
  for(const patch of [{fundsSourceTimestamp:at+2},{fundsRetrievedAt:at+2},{fundsSourceConflict:true},
    {fundsTradeDate:'2026-12-17'},{fundsUnit:'shares'},{provider:'another'}])
    assert.equal(project('funds',patch),0,JSON.stringify(patch));
});
test('49.b/d/e/g original quote and publication timestamps must precede the recorded version',()=>{
  for(const k of Object.keys(sources))for(const key of ['quoteAt','publishedAt']){
    assert.equal(project(k,{[key]:at}),1);
    assert.equal(project(k,{[key]:at+1}),0,k+' '+key);
  }
});
