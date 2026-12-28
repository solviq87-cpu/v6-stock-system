'use strict';
// Counterexamples for MD13, MD23 and the stock discovery inputs. Offline
// controls use the real batch publication, never a live or verified quote.
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
const {quoteCounts}=require('../src/server/exchange-roster');
const {batchDiscoveryCodes,completeDiscoveryFields}=require('../src/core/monitor-capacity');
const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
const {quoteNumbers}=require('../src/core/stock-measurements');
const day='2026-12-28',at=Date.parse(day+'T10:10:00+08:00');
const version='a'.repeat(64);
const quote=(n,fields={})=>({code:String(600000+n),name:'离线验证',quoteSource:'eastmoney',quoteAt:at,
 receivedAt:at,priceBasis:'unadjusted',price:10.3,preClose:10,pct:3,tradeDate:day,volume:300000,
 volumeUnit:'lots',amount:3e8,amountUnit:'CNY',amountMethod:'reported',turnover:3,floatCap:10e9,
 open:10,low:9.9,high:10.4,speed:1,...fields});
function stage(){
 return createMarketBatchEvidence({clock:()=>at,active:()=>true,candidates:()=>[],prior:()=>null,
  readFunds:()=>null,readHistory:()=>new Map(),sessionAt:()=>({day:'20261228',openDay:true})});
}
function roster(rows){return {day,codes:new Set(rows.map(r=>r.code)),receivedAt:at-1,sha256:'b'.repeat(64)};}

test('MD13 missing, contradictory and estimated measurements stay separate from reported measures',()=>{
 const rows=[{}, {volumeStatus:'conflict'}, {amountStatus:'conflict'}, {volumeStatus:'estimated'},
   {amountMethod:'market-cap-times-turnover-estimate'},{turnoverConflict:true},{turnoverUnit:'ratio'},
   {turnover:-20},{amount:-10000},{floatCap:-1}].map((p,i)=>quote(i,p));
 const r=roster(rows),x=stage().commit(rows,version,at,r).result;
 const fields=quoteCounts(r,rows,at).measurements[0].fields;
 assert.equal(x.baseInputs.sameRound,10);
 // Volume is not a required input to the original five-field discovery.
 assert.equal(x.baseInputs.complete,3);
 assert.equal(fields.volumeShares.conflict,1);
 assert.equal(fields.volumeShares.estimated,1);
 assert.equal(fields.volumeShares.present,8);
 assert.equal(fields.amountYuan.conflict,1);
 assert.equal(fields.amountYuan.estimated,1);
 assert.equal(fields.turnover.conflict,1);
 assert.equal(fields.turnover.invalid,2);
 const {byField}=x.speedCoverage;
 assert.equal(byField.price.usable,10);
 assert.equal(byField.volume.usable,8);
 assert.equal(byField.turnover.usable,7);
 assert.equal(byField.amount.usable,7);
 assert.equal(byField.floatCap.usable,9);
 assert.equal(x.quoteGovernance.complete,false);
 for(const row of Object.values(fields))assert.equal(Object.values(row).reduce((a,b)=>a+b,0),10);
});

test('MD13 publication counts the actual same-stock intersection, including distinct zero volume',()=>{
 const rows=[quote(1,{quoteAt:at-600000}),quote(2,{quoteAt:at-600001}),quote(3,{volume:0,amount:0,turnover:0}),
  quote(4,{amount:null}),quote(5,{volume:null}),quote(6,{turnover:null}),quote(7,{receivedAt:at-1,quoteAt:at-1}),
  quote(8,{sourceConflict:true}),quote(9),quote(9),quote(10,{quoteSource:'tencent',speed:null}),
  quote(11,{amount:1e9}),quote(12,{volumeStatus:'estimated'}),quote(13,{amountConflict:true})];
 const r=roster(rows);r.codes.add('600014');
 const capture=stage().commit([...rows,quote(15)],version,at,r).result;
 assert.equal(capture.listings.expected,14);
 assert.equal(capture.base10m.priorReceipt,1);
 const j=capture.speedCoverage.sameStock;
 assert.deepEqual(j,{priceVolume:7,zeroVolume:1,withAmount:3,withTurnover:2});
 const bySource=Object.fromEntries(capture.speedCoverage.providers.map(p=>[p.source,p.sameStock]));
 assert.equal(bySource.tencent.withTurnover,1);
 assert.equal(bySource.eastmoney.withTurnover,1);
 for(const key of Object.keys(j))assert.equal(Object.values(bySource).reduce((n,g)=>n+g[key],0),j[key]);
 assert.equal(capture.canNotify||capture.canTrade||capture.fullMarketCertified,false);
});

test('MD23 invalid volume, turnover and float declarations cannot manufacture a discovery input',()=>{
 for(const fields of [{turnoverConflict:true},{turnoverUnit:'ratio'},{floatCapConflict:true},{floatCapUnit:'万元'},
   {amountUnit:'USD'},{amountStatus:'conflict'},{amountStatus:'estimated'},{amountMethod:'close-times-volume-estimate'},
   {amountConflict:true},{amountYuan:1},{volume:0}]){
  const row=quote(1,fields),batch={rows:[row],receivedAt:at,now:at};
  assert.equal(completeDiscoveryFields(row,at),false,JSON.stringify(fields));
  assert.deepEqual(batchDiscoveryCodes(batch),[]);
  assert.deepEqual(batchDiscoveryCodes({...batch,rows:[{...row,speed:null}]},true),[]);
  for(const pct of [0,3,10]){
    const q={...row,pct};
    const evaluator=createOpportunityEvaluator({quotes:[q],now:at});
    assert.equal(evaluator.requiresHistory(q),false,JSON.stringify({fields,pct}));
  }
 }
 for(const fields of [{},{turnoverUnit:'%'},{turnoverUnit:'percent'},{volume:null},{floatCapUnit:'CNY'},
   {amountMethod:undefined,amountUnit:undefined},{amountUnit:undefined},{amountMethod:undefined},{amountStatus:'reported'}]){
  const q=quote(1,fields);
  assert.equal(completeDiscoveryFields(q,at),true,JSON.stringify(fields));
  assert.deepEqual(batchDiscoveryCodes({rows:[q],receivedAt:at,now:at}),[q.code]);
 }
 assert.equal(quoteNumbers(quote(1,{volumeStatus:'conflict'})).volumeShares,null);
 assert.equal(quoteNumbers(quote(1,{volumeStatus:'estimated'})).volumeShares,null);
 for(const invalid of [{volumeConflict:true},{volumeStatus:'conflict'},{volumeStatus:'estimated'}])
   assert.equal(quoteNumbers(quoteNumbers(quote(1,invalid))).volumeShares,null);
 assert.equal(quoteNumbers(quote(1,{amountConflict:true})).amountYuan,null);
 assert.equal(quoteNumbers(quoteNumbers(quote(1,{amountStatus:'estimated'}))).amountYuan,null);
 assert.equal(quoteNumbers(quote(1,{turnoverConflict:true})).turnover,null);
 assert.equal(quoteNumbers(quote(1,{turnoverUnit:'ratio'})).turnover,null);
 assert.equal(quoteNumbers(quote(1,{floatCapConflict:true})).floatCap,null);
});

test('a later conflict on the same numeric record cannot inherit a prepared screening decision',async()=>{
 const row=quote(1),r=roster([row]),w=stage();
 await w.onBatch([row]);await w.finish();
 assert.equal(w.commit([row],version,at,r).result.assessedInBatches,1);
 for(const patch of [{amountConflict:true},{amountYuan:1},{turnoverConflict:true},{turnoverUnit:'ratio'},
   {floatCapUnit:'万元'},{floatCapConflict:true},{volumeStatus:'estimated'}]){
   const x=w.commit([{...row,...patch}],version,at,r);
   assert.equal(x.prepared.size+x.basePrepared.size,0,JSON.stringify(patch));
   assert.equal(x.result.assessedInBatches,0,JSON.stringify(patch));
 }
});

test('MD13 repeated projections cannot turn explicit rejection into a valid screening field',()=>{
 const {quoteMeasureFields}=require('../src/core/quote-observation-view');
 for(const [k,invalid] of [
   ['turnover',{turnoverStatus:'conflict'}],['turnover',{turnoverStatus:'different'}],
   ['turnover',{turnoverStatus:'estimated'}],['turnover',{turnoverUnit:'ratio'}],
   ['floatCap',{floatCapStatus:'estimated'}],['floatCap',{floatCapStatus:'invalid'}],
   ['floatCap',{floatCapConflict:true}],['floatCap',{floatCapUnit:'万元'}],
   ['amountYuan',{amountUnit:'USD'}],['amountYuan',{amountMethod:'invalid'}],
   ['amountYuan',{amountConflict:true}],['amountYuan',{amountStatus:'estimated'}],['amountYuan',{amountYuan:1}]
 ]){
  const original=quote(1,invalid),copy=row=>({...quote(1),...quoteMeasureFields(row)});
  for(const q of [original,copy(original),copy(copy(original))]){
   assert.equal(quoteNumbers(q)[k],null,JSON.stringify(invalid));
   assert.equal(completeDiscoveryFields(q,at),false,JSON.stringify(invalid));
  }
 }
 for(const status of [null,undefined,'reported','consistent']){
  const q=quote(1,{floatCapStatus:status,turnoverStatus:status});
  assert.equal(completeDiscoveryFields(q,at),true);
 }
});

test('C03 live six-rule snapshots retain valid independent fields and clear disproved multiples',t=>{
 t.mock.method(Date,'now',()=>at);
 const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
 const {volumeAtRead}=require('../src/core/quote-observation-view');
 const volumeStats={unit:'shares',quoteAt:at,tradeDate:day,status:'intraday',tradingMinutes:40,
  observedRatio:2,liveVolumeRatio:2,volumeChange:'放量',turnoverMultiple:1.5,amountMultiple:3};
 for(const patch of [{},{volumeUnit:'g'},{volumeShares:1},{volumeStatus:'conflict'},{volumeConflict:true},{volumeStatus:'estimated'},
   {turnoverConflict:true},{turnoverStatus:'different'},{amountStatus:'conflict'},{amountConflict:true}]){
  const q=quote(1,{volRatio:2,volumeRatio:2,volumeStats,turnoverRatio:1.5,hit:[{id:2,text:'离线验证'}],...patch});
  const store=createV6MatchesSnapshotStore();
  assert.equal(store.publish({board:'all',totalScanned:1,asOf:at,items:[q]}).ok,true);
  for(const row of [volumeAtRead(q,at),store.page().items[0]]){
   const denied=!!(patch.volumeStatus||patch.volumeConflict||patch.volumeUnit||patch.volumeShares);
   assert.equal(row.volRatio,denied?null:2,JSON.stringify(patch));
   assert.equal(row.volumeStats.liveVolumeRatio,denied?null:2);
   assert.equal(row.volumeStats.turnoverMultiple,patch.turnoverConflict||patch.turnoverStatus?null:1.5);
   assert.equal(row.turnoverRatio,patch.turnoverConflict||patch.turnoverStatus?null:1.5);
   assert.equal(row.volumeStats.amountMultiple,patch.amountConflict||patch.amountStatus?null:3);
   assert.equal(row.price,10.3);
  }
  assert.equal(q.volumeStats.liveVolumeRatio,2);
 }
});

test('MD02 invalid trading quantities cannot enter breadth, unknown metadata never supplies a board',()=>{
 const rows=[{}, {volumeStatus:'estimated'},{volumeStatus:'conflict'},{volumeConflict:true},{volumeUnit:'USD'},
   {volume:0},{volumeUnit:undefined}].map((p,i)=>quote(i,p));
 const r=roster(rows);
 const {totals,measurements:[m]}=quoteCounts(r,rows,at);
 assert.equal(totals.rising,2);
 assert.equal(totals.changeUnknown,5);
 assert.equal(m.fields.floatCap.present,7);
 assert.equal(m.fields.mktcap.missing,7);
 assert.equal(m.fields.mktcap.zero,0);
 assert.equal(m.boardCoverage,undefined);
 const unverified={...r,identity:{verifiedMembership:true},boards:new Map(rows.map(q=>[q.code,'沪市主板']))};
 assert.equal(quoteCounts(unverified,rows,at).measurements[0].boardCoverage,undefined);
});

test('MD02 missing adapter fields stay distinct from a true zero and an attributed same-tick supplement',()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const tx=quote(1,{quoteSource:'tencent',speed:null,speedStatus:'no-verified-field'});
 const supplemented=supplementQuoteFields(tx,quote(1,{speed:0}),at,'base-analysis');
 const rows=[supplemented,{...tx,code:'600002'},{...tx,code:'600003',speedStatus:undefined},
    quote(4,{speed:0,mktcap:29e8,floatCap:20e8}),quote(5,{speed:1,mktcap:500e8,floatCapUnit:'USD'})];
 const fields=Object.fromEntries(quoteCounts(roster(rows),rows,at).measurements.map(g=>[g.provider,g]));
 assert.equal(fields.tencent.screeningFields.speed.noVerifiedField,1);
 assert.equal(fields.tencent.screeningFields.speed.missing,1);
 assert.equal(fields.tencent.screeningFields.speed.zero,1);
 assert.equal(fields.tencent.screeningAttribution.speed.supplemented,1);
 assert.equal(fields.tencent.screeningAttribution.speed.native,0);
 assert.equal(fields.eastmoney.screeningAttribution.speed.native,2);
 assert.equal(fields.eastmoney.fields.mktcap.present,2);
 assert.equal(fields.eastmoney.fields.floatCap.invalid,1);
 for(const g of Object.values(fields)){
  for(const f of Object.values(g.screeningFields))assert.equal(Object.values(f).reduce((a,b)=>a+b),g.dated);
 }
});

test('MD02 current breadth counts, amount and lot denominators retain independent evidence',()=>{
 const {currentMarketRows,turnoverSample}=require('../src/core/market-breadth');
 const rows=[{}, {volumeStatus:'estimated'},{volumeConflict:true},{volumeUnit:'USD'},
   {volume:0,amount:0},{volumeUnit:undefined},{floatCapStatus:'conflict'},{amountStatus:'estimated'},
   {amountConflict:true},{amountMethod:'market-cap-times-turnover-estimate'}]
   .map((p,i)=>quote(i,{canTrade:true,canNotify:true,...p}));
 const current=currentMarketRows(rows,at);
 assert.equal(current.quality.observed,6);
 assert.equal(current.quality.capitalObserved,5);
 assert.equal(current.quality.excluded.untraded,4);
 const {totals}=quoteCounts(roster(rows),rows,at);
 assert.equal(totals.rising,current.quality.observed);
 const fields=turnoverSample(current.rows);
 assert.deepEqual(fields,{amountBasis:'explicit',amountCount:3,amountCny:9e8,volumeCount:5,volumeLots:1500000});
 const stale=turnoverSample([quote(1,{volumeStatus:'estimated'}),quote(2,{volumeConflict:true})]);
 assert.equal(stale.volumeLots,null);
 assert.equal(stale.amountCount,2);
});

test('MD02 a conserved overall total cannot certify incorrect board denominators',()=>{
 const {currentMarketRows}=require('../src/core/market-breadth');
 const rows=[1,2,3].map(i=>quote(i,{canTrade:true,canNotify:true}));
 const r=roster(rows);
 Object.assign(r,{identity:{verifiedMembership:true},boards:new Map(rows.map((q,i)=>[q.code,i===0?'A':'B'])),counts:{A:1,B:2}});
 const acquisition={captureSession:{status:'continuous'},canTrade:false,canNotify:false,fullMarketCertified:false,
  snapshotVersion:version,stockSnapshotAt:at,startedAt:at,publishedAt:at,rosterSha256:r.sha256,
  listings:{day,receivedAt:r.receivedAt,expected:3,covered:3,missing:0}};
 const read=()=>currentMarketRows(rows,at,{acquisition,roster:r,snapshotVersion:version,stockSnapshotAt:at}).quality;
 assert.equal(read().decisionEligible,true);
 r.counts={A:2,B:1};
 assert.equal(read().decisionEligible,false);
 assert.equal(read().decisionMissingReason,'roster-board-coverage-invalid');
});
