'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compileObservation}=require('../src/strategy/research36-observation');
function fixture(){
 const dates=Array.from({length:70},(_,i)=>new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10));
 const asOf=Date.parse(dates.at(-1)+'T16:30:00+08:00'),symbol='600000';
 const bars=dates.map((date,i)=>({date,open:10+i*.1,close:10.02+i*.1,high:10.1+i*.1,low:9.9+i*.1,volume:1000+i*10,knownAt:asOf}));
 return {dates,obs:{asOf,stock:{symbol,source:'tencent',provider:'tencent',priceBasis:'unadjusted',observedAt:asOf,bars},observation:{observationHash:'a'.repeat(64)},
  marketContext:{funds:{stock:{source:'eastmoney',symbol,unit:'CNY',fundsMethod:'vendor-order-size-estimate',rawHash:'b'.repeat(64),retrievedAt:asOf,
   records:dates.slice(-5).map(tradeDate=>({tradeDate,mainNetInflow:100}))}},indices:{source:'eastmoney',rawHash:'c'.repeat(64),retrievedAt:asOf,records:dates.map((tradeDate,i)=>({tradeDate,shanghaiClose:3000+i}))}}}};
}
test('existing observation derives timestamped technical, consecutive funds and Shanghai-relative fields with no production permission',()=>{
 const {obs,dates}=fixture(),{input,result}=compileObservation(obs,{tradingDates:dates});
 assert.equal(result.evaluations.length,36);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.ok(result.pipeline.derivedFields.includes('ma5Over10'));assert.ok(result.pipeline.derivedFields.includes('bandWidthRatio'));assert.ok(result.pipeline.derivedFields.includes('priorBreakoutRetestHeld'));
 assert.equal(input.stock.features.netFlow5.value,500);assert.equal(input.stock.features.positiveFlowDays.value,5);
 assert.ok(input.stock.features.relativeReturn20Pct.value>0);assert.ok(input.stock.features.relativeReturn60Pct.value>0);
 assert.equal(input.stock.bars[0].availableAt,obs.asOf);assert.notEqual(input.stock.bars[0].observedAt,obs.asOf);
 assert.equal(input.stock.features.netFlow5.recordedAt,obs.asOf);assert.equal(result.predictionProbability,null);
});
test('zero flow is known and ends positive continuity while unknown or nonfinite flow prevents all window metrics',()=>{
 const {obs,dates}=fixture();obs.marketContext.funds.stock.records.at(-1).mainNetInflow=0;
 let x=compileObservation(obs,{tradingDates:dates});assert.equal(x.input.stock.features.positiveFlowDays.value,0);assert.equal(x.input.stock.features.netFlow5.value,400);
 for(const bad of [null,undefined,NaN,Infinity,'0']){obs.marketContext.funds.stock.records.at(-1).mainNetInflow=bad;x=compileObservation(obs,{tradingDates:dates});assert.equal(x.input.stock.features.netFlow5,undefined);}
});
test('fund window rejects wrong code/unit, missing raw identity, future receipt, simulated or duplicate sessions',()=>{
 for(const patch of [{symbol:'000001'},{unit:'lots'},{rawHash:null},{retrievedAt:Infinity},{simulated:true},{retracted:true}]){
  const {obs,dates}=fixture();Object.assign(obs.marketContext.funds.stock,patch);assert.equal(compileObservation(obs,{tradingDates:dates}).input.stock.features.netFlow5,undefined);
 }
 const {obs,dates}=fixture();obs.marketContext.funds.stock.retrievedAt=obs.asOf+1;assert.equal(compileObservation(obs,{tradingDates:dates}).input.stock.features.netFlow5,undefined);
 obs.marketContext.funds.stock.retrievedAt=obs.asOf;obs.marketContext.funds.stock.records[0].tradeDate=obs.marketContext.funds.stock.records[1].tradeDate;
 assert.equal(compileObservation(obs,{tradingDates:dates}).input.stock.features.netFlow5,undefined);
});
test('calendar gaps, bad OHLCV, missing clocks and cross-source bars do not silently shrink technical windows',()=>{
 const changes=[b=>b.splice(20,1),b=>b[20].knownAt=undefined,b=>b[20].source='eastmoney',b=>b[20].high=1,b=>b[20].date=b[19].date,b=>b[20]=null];
 for(const change of changes){const {obs,dates}=fixture();change(obs.stock.bars);assert.equal(compileObservation(obs,{tradingDates:dates}).result.pipeline.barsUsed,0);}
 const {obs}=fixture();assert.equal(compileObservation(obs).result.pipeline.barsUsed,0);
});
test('newly received history cannot be evaluated before its actual archive availability',()=>{
 const {obs,dates}=fixture();obs.asOf-=1;const result=compileObservation(obs,{tradingDates:dates}).result;
 assert.equal(result.matched,0);assert.equal(result.pipeline.barsUsed,0);assert.ok(result.evaluations.every(s=>s.score===null));
});
test('explicit config applies to automated observation without changing archive content or mutating the input',()=>{
 const {obs,dates}=fixture(),before=structuredClone(obs);
 const x=compileObservation(obs,{tradingDates:dates,config:{ma_trend:{enabled:false}}});
 assert.equal(x.result.evaluations.find(s=>s.id==='ma_trend').status,'disabled');assert.deepEqual(obs,before);
 assert.throws(()=>compileObservation(obs,{tradingDates:dates,config:{ma_trend:{weight:-1}}}));
});
test('missing and future index receipts cannot create relative strength or substitute a different horizon',()=>{
 const {obs,dates}=fixture();obs.marketContext.indices.records.splice(10,1);
 const r=compileObservation(obs,{tradingDates:dates}).input.stock.features;assert.equal(r.relativeReturn60Pct,undefined);assert.ok(r.relativeReturn20Pct);
 obs.marketContext.indices.retrievedAt=obs.asOf+1;assert.equal(compileObservation(obs,{tradingDates:dates}).input.stock.features.relativeReturn20Pct,undefined);
});
test('archive-based technical staleness uses last bar session, not the read or capture clock',()=>{
 const {obs,dates}=fixture();obs.asOf+=4*86400000;
 const result=compileObservation(obs,{tradingDates:dates}).result;
 assert.ok(result.evaluations.find(s=>s.id==='ma_trend').missing.some(c=>c.missing==='证据超过研究时效'));
});
module.exports={fixture};

test('compiled close facts match original lab 33.3 and 33.6 at the same cutoff',async()=>{
 const {evaluate}=await import('../../ashare-strategy-lab/public/engine.mjs');
 const {obs,dates}=fixture(),run=()=>compileObservation(obs,{tradingDates:dates}).result;
 const f=run().labClose;
 assert.equal(f.knownAt,obs.stock.observedAt);assert.equal(f.observationHash,obs.observation.observationHash);
 const states=evaluate({stock:{close:f.close,ma5:f.ma5,ma10:f.ma10,ma20:f.ma20}}).rules.find(r=>r.id===33).clauses[0].criteria;
 assert.equal(states.find(c=>c.id==='33.3').state==='yes',f.near);
 assert.equal(states.find(c=>c.id==='33.6').state==='yes',f.bull);
 obs.stock.bars.at(-3).corporateAction=true;assert.equal(run().labClose,undefined);
 delete obs.stock.bars.at(-3).corporateAction;obs.stock.bars.at(-1).code='600001';
 assert.equal(run().pipeline.barsUsed,0);
});

test('raw declarations and later clocks cannot be stripped when adapting 36-rule observations',()=>{
 for(const patch of [{retracted:true},{quoteFreshness:'stale'},{securityCode:'000001'},{sourceConflict:true},{simulated:true},{final:false}]){
  const {obs,dates}=fixture();
  Object.assign(obs.stock.bars.at(-1),patch);
  assert.equal(compileObservation(obs,{tradingDates:dates}).input.stock.bars.length,0,JSON.stringify(patch));
 }
 const {obs,dates}=fixture();
 obs.marketContext.funds.stock.records[1].code='000001';
 obs.marketContext.indices.records.at(-1).retracted=true;
 const features=compileObservation(obs,{tradingDates:dates}).input.stock.features;
 assert.equal(features.netFlow5,undefined);
 assert.equal(features.relativeReturn20Pct,undefined);
 const other=fixture();other.obs.marketContext.funds.stock.records[0].receivedAt=other.obs.asOf+1;
 assert.equal(compileObservation(other.obs,{tradingDates:other.dates}).input.stock.features.netFlow5,undefined);
});

test('a checked market close exposes only evidenced predicates and never a live decision',()=>{
 const {compileMarketClose}=require('../src/strategy/research36-observation');
 const {quoteRecordId}=require('../src/core/quote-observation-view');
 const tradeDate='2026-12-18',quoteAt=Date.parse(tradeDate+'T15:12:00+08:00'),receivedAt=quoteAt+3000;
 const row={tradeDate,code:'600000',quoteAt,receivedAt,priceBasis:'unadjusted',price:11,preClose:10,low:9,high:11,
  quoteSource:'tencent',turnover:5,quoteMode:'public-live-unverified',quoteFreshness:'recent-unverified',canTrade:true};
 const asOf=quoteAt+61000;
 const receipt={source:'tencent',tradeDate,code:row.code,quoteAt,receivedAt,price:row.price,snapshotVersion:'a'.repeat(64),
  publishedAt:quoteAt+4000,historyReceivedAt:asOf-1,availableAt:asOf-1,checkedAt:asOf,quoteRecordId:quoteRecordId(row),
  turnoverStatus:'consistent',turnoverUnit:'percent',turnover:5,scope:'market-close',retrospective:true,canTrain:false,canNotify:false,canTrade:false};
 const review=(r={},c={})=>compileMarketClose({...row,...r},{...receipt,...c},asOf);
 const result=review();assert.equal(result.evaluations.length,36);
 assert.deepEqual(result.derivedFields,['closeLocation','dailyReturnPct','turnoverPct']);
 assert.equal(result.evaluations.find(r=>r.id==='turnover').status,'research_candidate');
 assert.equal(result.evaluations.filter(r=>r.status==='insufficient_data').length,35);
 assert.equal(result.canTrade||result.canNotify||result.canTrain,false);
 for(const patch of [{quoteFreshness:'stale'},{conflict:true},{suspended:true},{receivedAt:receivedAt+1},{symbol:'000586'},{recordedAt:asOf+10},{preClose:0},{priceBasis:'qfq'}])assert.equal(review(patch),null);
 for(const patch of [{checkedAt:asOf+10},{availableAt:quoteAt},{tradeDate:'2026-12-17'},{quoteRecordId:'b'.repeat(64)}])assert.equal(review({},patch),null);
 for(const change of [{turnoverStatus:'different'},{turnoverUnit:'ratio'},{turnover:null}]){
  const t=review({},change).evaluations.find(r=>r.id==='turnover');
  assert.equal(t.status,'insufficient_data');assert.equal(t.missing[0].field,'turnoverPct');
 }
 assert.ok(!review({low:11}).derivedFields.includes('closeLocation'));
});

test('dated review uses only the verified continuous suffix and discloses the break',()=>{
 const {obs,dates}=fixture();
 obs.stock.bars.splice(40,2);
 obs.stock.bars.splice(7,1);
 const run=end=>compileObservation(obs,{tradingDates:dates,reviewEnd:end});
 assert.equal(run().input.stock.bars.length,0);
 assert.equal(run(dates.at(-2)).input.stock.bars.length,0);
 const {input,reviewWindow}=run(dates.at(-1));
 assert.deepEqual(reviewWindow,{start:dates[42],end:dates.at(-1),excluded:39,lastMissing:dates[41]});
 assert.deepEqual(input.stock.bars.map(b=>b.date),dates.slice(42));
 assert.equal(input.stock.features.relativeReturn60Pct,undefined);
 assert.equal(input.stock.features.priorBreakoutRetestHeld,undefined);
 obs.stock.bars[0].high=0;
 assert.equal(run(dates.at(-1)).input.stock.bars.length,0);
});

test('Tencent whole lots vs THS shares require exact quote lineage before prior-close isolation',()=>{
 const {evaluateClose}=require('../src/strategy/research36-close');
 const code='600884',date='2026-12-22',now=1797933268092;
 const b={date,close:9.85,open:10,low:9.8,high:10.1,adjustedPreviousClose:10,periodComplete:true,
  volumeStatus:'reported',amountStatus:'reported',volumeShares:23931717,amountYuan:237314270};
 const m={code,tradeDate:date,source:'tencent',scope:'market-close',historySource:'ths',price:b.close,
  retrospective:true,canTrade:false,canTrain:false,canNotify:false,availableAt:now,quoteAt:1797927275000,
  historyVolumeShares:b.volumeShares,historyAmountYuan:b.amountYuan,amountUnit:'CNY',amountYuan:237310000,
  volumeShares:23931700,volumeComparison:'rounded-lots',closeSnapshotId:'a'.repeat(24),quoteRecordId:'b'.repeat(64)};
 function check(provider='tencent',bar={},changes={}){
  const snapshot={provider,source:provider,originalArchive:true,volumeUnit:'shares',priceBasis:'unadjusted',
   observationHash:'c'.repeat(64),receivedAt:now};
  const reader={read:()=>({rows:[{close:9},{...b,volume:m.volumeShares,...bar}],readMeta:{snapshot},
   observationHash:snapshot.observationHash,researchOnly:true,canTrade:false,canNotify:false})};
  return evaluateClose({code,date},{focusBar:b,closeMeasures:{...m,...changes}},now,reader);
 }
 assert.ok(check());
 for(const args of [['sina'],[undefined,{volume:23931701}],[undefined,{open:9.9}],
  [undefined,{},{amountYuan:237320000}],[undefined,{},{closeSnapshotId:''}],[undefined,{volume:23931800},{volumeShares:23931800}]])
  assert.throws(()=>check(...args),/原始日线与收盘证据冲突/);
});
