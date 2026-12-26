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
 const row={code:'600000',signalId:'a'.repeat(64),producer:'yier',sourceDay:'2026-12-10',canObserve:true,priceBasis:'unadjusted',source:'tencent'},task={...row,originalWindowVerified:true,days:1,target:'2026-12-11',status:'observed',changePct:0,netReturn:null,performanceCertified:false,ohlc:{open:10,high:11,low:9,close:10}};
 assert.equal(producerWindowReadout(row,task).changePct,0);
 for(const patch of [{status:'late-observation'},{performanceCertified:true},{netReturn:2},{changePct:NaN},{days:2}])assert.equal(producerWindowReadout(row,{...task,...patch}).changePct,null);
 assert.equal(producerWindowReadout({...row,priceBasis:'qfq'},task).changePct,null);
 assert.equal(producerWindowReadout(row,null).changePct,null);
});

test('producer review never borrows the change from another signal or a different stock',()=>{
 const row={code:'600000',signalId:'a'.repeat(64),sourceDay:'2026-11-20',producer:'yier',canObserve:true,source:'tencent',priceBasis:'unadjusted'};
 const task={...row,days:1,target:'2026-11-23',status:'observed',outcomeStatus:'observed',changePct:0,netReturn:null,performanceCertified:false,ohlc:{open:10,high:11,low:9,close:10}};
 for(const patch of [{code:'000001'},{signalId:'b'.repeat(64)},{sourceDay:'2026-11-19'},{producer:'ztPre'},{source:'eastmoney'},{originalWindowVerified:false}]){
  const result=producerWindowReadout(row,{...task,originalWindowVerified:true,...patch});
  assert.equal(result.changePct,null);assert.equal(result.outcome,null);assert.equal(result.prices,null);
 }
});

test('dated frozen scan is bound to code, day, source and original receipt clocks', async()=>{
 const {frozenScanText}=await import('../public/nova/producer-review-readout.mjs');
 const code='000586',date='2026-12-17',now=Date.parse(date+'T15:10:00+08:00');
 const r={code,day:date,ok:true,source:'frozen-candidate-pool-archive',rejectionCauseVerified:false,
  status:'valid',stage:'published',stagesHash:'3'.repeat(64),freezeHash:'2'.repeat(64),capturedAt:now,finishedAt:now-1000};
 assert.match(frozenScanText(r,code,date,now),/已进入该批最终精选名单/);
 const selection={signalId:'a'.repeat(64),inputHash:'b'.repeat(64),snapshotVersion:'c'.repeat(64),
  ruleFingerprint:'d'.repeat(64),quoteAt:now-510000,receivedAt:now-509000,evaluatedAt:now-1020,price:11.61,
  quoteSource:'tencent',strategyVersion:'historical',score:60,threshold:58,fundingGate:1,missingMultiDayAllowed:true,
  canTrade:false,canNotify:false,fallback:false};
 assert.match(frozenScanText({...r,selection},code,date,now),/历史入池核对，非即时确认.*评分 60.*不代表资金流入/);
 for(const bad of [{signalId:null},{quoteAt:now},{canTrade:true},{canNotify:true},{score:null},{evaluatedAt:now}])
  assert.match(frozenScanText({...r,selection:{...selection,...bad}},code,date,now),/入池条件凭证不足/);
 for(const patch of [{code:'002045'},{day:'2026-12-16'},{stage:'toString'},{stagesHash:null},{source:'current'},{capturedAt:now+1},{finishedAt:now+1000},{status:'conflict'}])
  assert.match(frozenScanText({...r,...patch},code,date,now),/待核对/);
});

test('mature producer windows distinguish original evidence gaps from a pending quote',()=>{
 const row={code:'600000',signalId:'a'.repeat(64),producer:'trendScan',sourceDay:'2026-12-18',canObserve:true,priceBasis:'unadjusted',source:'tencent'};
 const task={...row,originalWindowVerified:true,days:1,target:'2026-12-21',status:'observed',changePct:1,netReturn:null,performanceCertified:false,ohlc:{open:10,high:11,low:9,close:10.1}};
 const missingOriginal=['ORIGINAL_PRICE_BASIS_UNVERIFIED','ORIGINAL_PROVIDER_UNSUPPORTED'];
 const waiting=producerWindowReadout(row,{...task,status:'awaiting-original-evidence',missingOriginal});
 assert.match(waiting.label,/暂不可回验/);
 assert.deepEqual(waiting.missing,['原记录价未核实为未复权价','原来源不支持同源原价回验']);
 for(const patch of [{missingOriginal},{outcomeStatus:'invalid-bar'},{ohlc:null},{ohlc:{...task.ohlc,high:9}}]){
  const w=producerWindowReadout(row,{...task,...patch});
  assert.equal(w.changePct,null);assert.equal(w.prices,null);assert.match(w.label,/待核验/);
 }
});
