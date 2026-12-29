'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {archiveBook,closeAt,security}=require('../src/server/personal-daily-store');
const {scanDay,nextReview,createPersonalDaily}=require('../src/server/personal-daily');
const {scanSteadyUp}=require('../src/server/personal-steady');
const {barsToIndicators}=require('../src/strategy/historical-indicators');
const {reviewRecommendationEvidence}=require('../src/core/recommendation-evidence-review');

const day='2026-12-25',prior='2026-12-24',now=closeAt(day)+3600000;
const book=archiveBook(now);
test('WB122 prefix → original momentum driver, original gates, adjacent-day evidence',()=>{
 const scan=scanDay(book,prior),later=scanDay(book,day);
 assert.equal(scan.count,9); // 8 on 9664a741 before restoring pctChange and volumeRatio
 assert.equal(later.count,12);
 for(const [result,expected] of [[scan,[113.5,111.6,1.7025,0.9387]],[later,[115.5,113.5,1.7621,1.0857]]]){
  const row=result.market.find(s=>s.code==='688981');
  assert.deepEqual([row.price,row.previousClose,row.changePct,row.volumeRatio],expected);
  assert.equal(row.volumeRatio,barsToIndicators(book.stocks.get(row.code).filter(b=>b.date<=result.day)).volumeRatio);
  assert.equal(row.changeBasis,'previous-unadjusted-close');
  assert.equal(row.signal.score,16.45);
  assert.deepEqual(row.signal.matchedStrategies,[{name:'momentum',score:50,minScore:50}]);
  assert.equal(row.signal.reasons.find(r=>r.label==='动量').detail,'动量强度 30 分；收盘强度 20 分');
  assert.ok(row.signal.risks.includes('缺少可核对的人民币成交额'));
  assert.equal(row.amount,null);
  assert.equal(row.signal.modelPass,false);
  assert.equal(result.steadyUp.count,null);
  assert.equal(result.steadyUp.unjudged,24);
  for(const r of [result,result.steadyUp,row.signal]){
   assert.equal(r.canNotify,false);
   assert.equal(r.canRecommend,false);
   assert.equal(r.learningEligible,false);
  }
 }
 const review=nextReview(book,scan);
 const comp=review.comparisons.find(r=>r.code==='600007');
 assert.deepEqual([comp.price,comp.close,comp.changePct,comp.next],[21,21.24,1.1429,day]);
 assert.equal(comp.signalId,scan.market.find(s=>s.code===comp.code).signal.signalId);
 assert.equal(comp.learningEligible,false);
 const missing=scanDay(book,'2026-12-28');
 assert.deepEqual([missing.status,missing.count,missing.steadyUp.count],['unavailable',null,null]);
});
test('an observation ID binds its own prefix and configuration, never the next price or the batch',()=>{
 const code='688981',rows=structuredClone(book.stocks.get(code));
 const run=(kind='archive')=>scanDay({kind,stocks:new Map([[code,rows]])},prior).market[0].signal;
 const first=run();
 assert.match(first.signalId,/^[a-f0-9]{64}$/);
 rows.at(-1).close=0;
 assert.deepEqual(run(),first);
 rows.pop();
 assert.equal(run().signalId,first.signalId);
 rows.at(-1).volume+=1;
 assert.notEqual(run().signalId,first.signalId);
 for(const r of rows.slice(-6,-1))r.volume=0;
 assert.equal(run(),undefined); // no default volumeRatio = 1
});
test('dated list/review share the verified restore hook, charts are retired',()=>{
 let restored=0;
 const daily=createPersonalDaily(null,{clock:()=>now,restore:(b,d)=>{
  restored++;
  return scanDay(b,d);
 }});
 const scan=daily.read({kind:'archive',day});
 daily.read({kind:'archive',day,version:scan.version});
 const review=daily.read({kind:'archive',day,version:scan.version,view:'review'});
 assert.equal(review.selected.day,day);
 assert.equal(restored,2); // one read of current day and one of preceding day
 assert.throws(()=>daily.read({kind:'archive',day,version:scan.version,view:'chart'}),/不支持/);
});

// Synthetic arithmetic for the pure rule. These are not provider data,
// live observations, probabilities or a model/notification acceptance.
function sample(code='600000',series=[10.1,10.2,10.3]){
 const dates=book.dates.slice(-25);
 let previous=10;
 const rows=dates.map((date,i)=>{
  const close=series[i-25+series.length]??10,volume=1000000;
  const pct=+((close/previous-1)*100).toFixed(2);
  previous=close;
  return {date,open:close,high:close+0.1,low:close-0.1,close,volume,pct,amount:close*volume};
 });
 return {code,name:security(code).name,rows,source:'offline-contract',sourceAt:closeAt(day),
  receivedAt:now-1000,priceBasis:'unadjusted',floatCap:50e8,volumeUnit:'shares',amountUnit:'CNY'};
}
const scan=(...snapshots)=>scanSteadyUp({day,now,snapshots});
test('original 25-bar rule, all total-cap labels leave the original float-cap rule intact',()=>{
 const baseline=scan(sample());
 const row=baseline.items[0];
 assert.equal(baseline.count,1);
 assert.equal(baseline.modelReady,false);
 assert.equal(row.canNotify,false);
 assert.equal(row.canRecommend,false);
 assert.equal(row.ztP,null);
 assert.deepEqual([row.run,row.cum,row.ma20,row.volTrend,row.amp20,row.capYi],[3,3,10.03,1,2,50]);
 // Vary only the *ignored* preference label. A 29亿 issuer cannot
 // physically have 50亿 float; never present this isolation as a real hit.
 for(const totalCap of [29e8,200e8,500e8])assert.deepEqual(scan({...sample(),totalCap}),baseline);
 for(const floatCap of [29e8,40e8,50e8-1]){
  const miss=scan({...sample(),floatCap});
  assert.equal(miss.count,0);
  assert.equal(miss.skipped.trHyg,1);
 }
 assert.equal(scan({...sample(),floatCap:null,totalCap:500e8}).count,null);
 assert.equal(scan({...sample(),floatCapUnit:'USD'}).count,null);
});
test('verified miss vs missing, ambiguous, partial and expired batches',()=>{
 const hit=sample(),miss=sample('600007',[]),short=sample('600008');
 short.rows.shift();
 assert.equal(scan(miss).count,0);
 assert.equal(scan(miss).skipped.suRun,1);
 assert.equal(scan(short).count,null);
 assert.equal(scan(hit,hit).count,null);
 const mixed=scan(miss,short);
 assert.equal(mixed.count,null);
 assert.equal(mixed.status,'partial');
 assert.equal(mixed.unjudged,1);
 const partial=scanSteadyUp({day,now,snapshots:[hit],scope:2});
 assert.deepEqual([partial.status,partial.items.length,partial.count],['partial',1,null]);
 miss.rows[8].feed={quality:{validUntil:now+10}};
 const result=scan(hit,miss);
 assert.equal(result.items[0].researchEvidence.validUntil,now+10);
 const review=t=>reviewRecommendationEvidence(result.items[0],{purpose:'dated-observation',now:t});
 assert.equal(review(now).canObserve,true);
 assert.equal(review(now+10).canObserve,false);
 assert.equal(scan({...hit,validUntil:now}).status,'expired');
});
test('identity, origin, finality, retrospective edits, units and risk cannot silently pass',()=>{
 for(const mutate of [
  k=>k.price=42,k=>k.close=42,k=>k.pctChange=-11,k=>k.volume=1,
  k=>k.rows.at(-1).sourceAt=now+1,k=>k.rows[1].receivedAt=now,k=>k.rows.at(-1).price=42,
  k=>k.rows.at(-1).tradable=false,k=>k.name='错名',k=>k.exchange='SZSE',k=>k.priceBasis='qfq',k=>k.imported=true,k=>k.kind='archive',
  k=>k.sourceAt=now,k=>k.receivedAt=now+1,k=>k.receivedAt=closeAt(day)+1,k=>k.source='fixture',
  k=>k.amountUnit='USD',k=>k.rows.at(-1).amount*=100,k=>k.volumeUnit='lots',k=>k.rows.at(-1).amount=null,
  k=>k.rows[5].pct=null,k=>k.rows[5].volume=null,k=>k.rows[3].sourceReceipt={quality:{revoked:true}},
  k=>k.rows[4].quality={knownAt:now},k=>k.rows[7].feed={symbol:'600001'},k=>k.rows[3].suspended=true,
  k=>k.rows[1].complete=false,k=>k.rows[1].volumeUnit='lots',k=>k.rows[1].priceBasis='qfq',
  k=>k.rows.shift(),k=>k.rows[1].date=k.rows[0].date,k=>k.rows.at(-1).date='2026-12-28'
 ]){
  const k=sample();mutate(k);
  assert.equal(scan(k).count,null,String(mutate));
 }
 for(const flags of [{st:true},{riskScore:99},{tradeStatus:'suspended'}]){
  const k=sample();
  Object.assign(k,{isST:false,riskScore:0,tradable:true,tradeStatus:'normal'});
  Object.assign(k.rows.at(-1),flags);
  assert.deepEqual(scan(k).skipped,{trRisk:1});
 }
 for(const patch of [{riskScore:85},{isST:true},{tradable:false},{riskWarning:true}]){
  const blocked=scan({...sample(),...patch});
  assert.equal(blocked.count,0);
  assert.deepEqual(blocked.skipped,{trRisk:1});
 }
});
test('daily and cumulative bounds, trend hygiene, ranking and volume arithmetic',()=>{
 assert.equal(scan(sample('600000',[10.05,10.1,10.19])).skipped.suCum,1);
 assert.equal(scan(sample('600000',[10.05,10.1,10.2])).count,1);
 assert.equal(scan(sample('600000',[10.1,10.2,10.92])).skipped.suGentle,1);
 assert.equal(scan(sample('600000',[10.1,10.2,11.18])).skipped.trSealed,1);
 assert.equal(scan(sample('600000',[10.5,11,11.5,12,12.6])).skipped.suCum,1);
 assert.equal(scan(sample('600000',[8.1,8.2,8.3,8.4])).skipped.suMa,1);
 const jumpy=sample();
 for(const r of jumpy.rows.slice(-20))r.high+=1;
 assert.equal(scan(jumpy).skipped.trHyg,1);
 const longer=sample('600007',[10.1,10.2,10.3,10.4]);
 for(const r of longer.rows.slice(-5)){r.volume*=2;r.amount*=2;}
 const [top,second]=scan(sample(),longer).items;
 assert.deepEqual([top.code,top.run,top.volTrend,second.run],['600007',4,1.6,3]);
});
