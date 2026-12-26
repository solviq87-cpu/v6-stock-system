import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateEnvelope} from '../public/nova/muse-wiring-envelope.mjs';
import {sameSessionArchive,bindCloseQuote,checkCloseStock,matchesCloseQuote} from '../public/nova/stock-close-binding.mjs';
const date='2026-12-21',code='600884',snapshot='a'.repeat(24);
const at=Date.parse(date+'T15:30:00+08:00');
const readOnly={canTrade:false,canNotify:false};
test('native stock study timestamp cannot certify a different receipt',()=>{
 const study={code,day:date,snapshotId:snapshot,generatedAt:at+1,lines:[],researchOnly:true,canTrain:false,...readOnly};
 const base={ok:true,code,asOf:date,historyThrough:date,historyReceivedAt:at,closeSnapshotId:snapshot,historicalOnly:true,...readOnly};
 const validate=(patch={},other={})=>validateEnvelope({...base,stockResearch:{...study,...patch},...other},{kind:'analyze',structuralOnly:true}).ok;
 assert.equal(validate(),true);
 for(const patch of [{snapshotId:null},{day:'2026-12-18'},{canTrain:true},{code:'600036'},{generatedAt:at-1},
   {generatedAt:Date.now()+600000},{canNotify:true},{researchOnly:false}])assert.equal(validate(patch),false);
 assert.equal(validate({},{other:study}),false);
 assert.equal(validate({},{historicalOnly:false}),false);
});
test('same-day receipts cannot use a live publication or next-day clock',()=>{
 const m={receiptBasis:'same-day-close-archive',delayedReceipt:false,quoteAt:at,receivedAt:at+1,
  historyReceivedAt:at+2,availableAt:at+2,checkedAt:at+3,quoteRecordId:'b'.repeat(64)};
 assert.equal(sameSessionArchive(m,date),true);
 for(const patch of [{quoteAt:at-3600000},{receivedAt:at-1},{publishedAt:at+1},{delayedReceipt:true},
   {historyReceivedAt:at+86400000},{availableAt:at+1},{snapshotVersion:'a'.repeat(64)},{turnoverCheck:{}}])
  assert.equal(sameSessionArchive({...m,...patch},date),false);
});

test('a matching scan cannot substitute another receipt for the selected stock',()=>{
 const quote={code,tradeDate:date,price:9.84,quoteAt:at-2000,receivedAt:at,quoteRecordId:'b'.repeat(64)};
 const base={code,day:date,snapshot};
 const analysis={...quote,currentQuote:quote,asOf:date,closeSnapshotId:snapshot};
 const binding=bindCloseQuote(base,analysis);
 const chart={code,closeSnapshotId:snapshot,rows:[{date}],currentQuote:quote};
 assert.equal(checkCloseStock(chart,binding),chart);
 for(const patch of [{code:'600797'},{tradeDate:'2026-12-18'},{price:9.85},
    {quoteAt:at-1000},{receivedAt:at+1},{quoteRecordId:'c'.repeat(64)}]){
  const changed={...quote,...patch};
  assert.throws(()=>bindCloseQuote(base,{...analysis,currentQuote:changed}));
  assert.throws(()=>checkCloseStock({...chart,currentQuote:changed},binding));
  assert.equal(matchesCloseQuote(binding,changed),false);
 }
 assert.throws(()=>checkCloseStock({...chart,currentQuote:null},binding));
 assert.equal(matchesCloseQuote(binding,quote),true);
});

test('browser checks the same Tencent precision at both sides of the half step',async()=>{
 const {closeAmountReceipt}=await import('../public/nova/stock-close-binding.mjs');
 const {sameTencentCloseAmount}=await import('../src/core/public-market.js');
 for(const code of ['920045','000001','688001']){
  for(const amountYuan of [612541200,612540000]){
   for(const historyAmountYuan of [612541220,612541150,612541149.99,612541250,612545000,612544999.99]){
    assert.equal(closeAmountReceipt({code,amountYuan,historyAmountYuan}),sameTencentCloseAmount(code,amountYuan,historyAmountYuan));
   }
  }
 }
});

test('the Shanghai half-step needs a reported THS close receipt and cannot stack a volume tolerance',async()=>{
 const {closeAmountReceipt}=await import('../public/nova/stock-close-binding.mjs');
 const m={source:'tencent',scope:'market-close',historySource:'ths',amountUnit:'CNY',code:'601988',
  volumeComparison:'rounded-lots',amountYuan:1483240000,historyAmountYuan:1483245000};
 assert.equal(closeAmountReceipt(m),true);
 for(const patch of [{amountUnit:'万元'},{historySource:'tx'},{source:'sina'},{historyAmountYuan:1483245000.01},
  {amountYuan:1000000,historyAmountYuan:1005000},{volumeComparison:'within-three-lots'}])
  assert.equal(closeAmountReceipt({...m,...patch}),false);
});

test('a reported daily chart can bind a close when search returned a retained market row',async()=>{
 const {reportedChartBinding:bind}=await import('../public/nova/stock-close-binding.mjs');
 const flags={historicalOnly:true,canTrade:false,canNotify:false};
 const meta={...flags,day:date,snapshotId:snapshot,decisionUsable:false,liveCertified:false,knownAt:at};
 const bars={...flags,ok:true,code,closeSnapshotId:snapshot,rows:[{date:'2026-12-18'},{date}]};
 const expected={code,day:date,snapshot};
 assert.deepEqual(bind(bars,meta,code),expected);
 for(const bad of [{closeSnapshotId:null},{code:'600276'},{historicalOnly:false},{canTrade:true},{canNotify:true},
   {ok:false},{rows:[]},{rows:[{date:'2026-12-18'}]},{rows:[{date:'2026-12-22'},{date}]}])
   assert.throws(()=>bind({...bars,...bad},meta,code));
 for(const bad of [{day:'2026-12-22'},{snapshotId:'bad'},{liveCertified:true},{decisionUsable:true},{canTrade:true}])
   assert.throws(()=>bind(bars,{...meta,...bad},code));
});

test('an explicit review may read a distinct same-day close after a stale dashboard was excluded',async()=>{
 const {historicalDisplay}=await import('../public/nova/market-read-scope.mjs');
 const d={snapshotDay:date,snapshotId:snapshot,historicalOnly:true,...readOnly,decisionUsable:false,
  knownAt:at,observedAt:at,mood:{upRatio:50}};
 const state={snapshotDay:'20261221',reviewDashboard:d,marketClock:{trading:false},
  localCloseBreadth:{day:date,kind:'local-close-breadth',quoteAt:at,observed:2,adv:1,dec:1,flat:0},
  closeScan:{snapshotId:snapshot,knownAt:at}};
 assert.equal(historicalDisplay(state),state);
 const stale=[{key:'dashboard',reason:'stale'}];
 assert.equal(historicalDisplay(state,stale).dashboard,d);
 assert.equal(state.dashboard,undefined);
 assert.equal(historicalDisplay(state,[{key:'dashboard',reason:'rejected'}]),state);
 for(const patch of [{snapshotDay:'20261220'},{dashboard:{rows:[]}},{marketClock:{trading:true}},
  {reviewDashboard:{...d,canTrade:true}},{reviewDashboard:{...d,snapshotId:'b'.repeat(24)}}]){
   const other={...state,...patch};
   assert.equal(historicalDisplay(other,stale),other);
 }
});
