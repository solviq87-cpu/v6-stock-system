import test from 'node:test';
import assert from 'node:assert/strict';
import {readProducerReview,producerWindowReadout,PRODUCER_LABELS} from '../public/nova/producer-review-readout.mjs';

test('independent publications keep seven original denominators and do not imply central or performance certification',()=>{
 const value={scope:'independent-dated-producers',status:'recorded',centralCoverageCertified:false,performanceCertified:false,
  freezeCount:2,taskCount:10,sourceHashes:['a'.repeat(64),'b'.repeat(64)],reviewHash:null,
  producerCounts:Object.fromEntries(Object.keys(PRODUCER_LABELS).map(id=>[id,{status:id==='yier'?'observed-publications':'unobserved',publications:id==='yier'?2:0,sourceRowCount:2,uniqueSignalVersions:2,selected:0,missing:0,withdrawn:0,incomplete:2,contra:0}])),
  rows:[{producer:'yier',code:'600000',signalId:'c'.repeat(64)},{producer:'lianban',code:'600000',signalId:'d'.repeat(64)}]};
 const before=structuredClone(value),result=readProducerReview(value);assert.equal(result.producers.length,7);assert.equal(result.rows.length,2);
 assert.equal(result.producers.find(p=>p.id==='yier').counts.selected,0);assert.equal(result.producers[0].counts.status,'unobserved');assert.deepEqual(value,before);
 assert.equal(readProducerReview({...value,performanceCertified:true}),null);assert.equal(readProducerReview({...value,centralCoverageCertified:true}),null);
 assert.equal(readProducerReview({...value,scope:'central'}),null);
});
test('only a certified original observation is shown as raw price change, including a legitimate zero',()=>{
 const row={canObserve:true,priceBasis:'unadjusted',source:'tencent'},task={days:1,target:'2026-12-11',status:'observed',changePct:0,netReturn:null,performanceCertified:false,ohlc:{open:10,high:11,low:9,close:10}};
 assert.equal(producerWindowReadout(row,task).changePct,0);
 for(const patch of [{status:'late-observation'},{performanceCertified:true},{netReturn:2},{changePct:NaN},{days:2}])assert.equal(producerWindowReadout(row,{...task,...patch}).changePct,null);
 assert.equal(producerWindowReadout({...row,priceBasis:'qfq'},task).changePct,null);
 assert.equal(producerWindowReadout(row,null).changePct,null);
});
