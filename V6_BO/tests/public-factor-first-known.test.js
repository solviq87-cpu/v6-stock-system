'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyzePublicFactors}=require('../src/server/public-factor-job');
const {publicFeaturesAt}=require('../src/strategy/model-public-features');

// Arithmetic inputs only. This does not assert a provider or investment result.
function fixture(){
 const tradingDates=[];
 for(let t=Date.UTC(2026,5,1);tradingDates.length<22;t+=86400000){
  const d=new Date(t);
  if(![0,6].includes(d.getUTCDay()))tradingDates.push(d.toISOString().slice(0,10));
 }
 const bars=tradingDates.map((date,i)=>{
  const close=100+i%3;
  return {date,open:close,high:close+1,low:close-1,close,volume:1000+i*i,amount:1e6+i*100,
   availableAt:date+'T15:06:00+08:00',complete:true};
 });
 const asOf=tradingDates[20],observedAt=Date.parse(asOf+'T15:10:00+08:00');
 const factorMetadata={source:'isolated-arithmetic',datasetVersion:'arithmetic-v1',volumeUnit:'shares',
  priceAdjustment:'split-dividend-adjusted',volumeAdjustment:'split-adjusted',adjustmentAsOf:observedAt-1000,
  amountBasis:'actual-unadjusted-turnover',amountUnit:'CNY'};
 return {schemaVersion:1,asOf,observedAt,tradingDates,stocks:[{symbol:'600001',bars,factorMetadata}]};
}
const run=input=>analyzePublicFactors(input).observations[0];
const baseline=run(fixture());
const object=(input,scope)=>[input,input.stocks[0],input.stocks[0].factorMetadata,input.stocks[0].bars[20]][scope];
const unavailable=(item,label)=>{
 assert.equal(item.status,'unavailable',label);
 assert.ok(Object.values(item.values).every(value=>value===null),label);
};
function noAmount(item,label){
 assert.equal(item.status,'partial',label);
 assert.deepEqual(item.values,{...baseline.values,amihud_illiq20_rmb:null},label);
 assert.notEqual(item.provenance.inputSha256,baseline.provenance.inputSha256,label);
}
test('FN093 price and first observation clocks at every level cannot arrive after the factor decision',()=>{
 for(const scope of [0,1,2,3]){
  for(const field of ['priceKnownAt','firstObservedAt','factorsPublishedAt']){
   for(const value of [fixture().observedAt+1,null,'2026-02-30T15:00:00+08:00','2026-06-29T15:03:00']){
    const input=fixture();object(input,scope)[field]=value;
    unavailable(run(input),JSON.stringify([scope,field,value]));
   }
  }
 }
});
test('FN093 price, source, version and share conflicts survive narrow factor projection',()=>{
 for(const scope of [0,1,2,3]){
  for(const patch of [{volumeUnitConflict:true},{volumeConflict:true},{volumeStatus:'estimated'},
   {priceBasis:'unadjusted'},{feed:{withdrawn:true}},{feed:{firstKnownAt:fixture().observedAt+1}},
   {quality:{firstKnownAt:fixture().observedAt+1}},{expiredAt:fixture().observedAt-1}]){
   const input=fixture();Object.assign(object(input,scope),patch);
   unavailable(run(input),JSON.stringify([scope,patch]));
  }
 }
 for(const scope of [0,1])for(const patch of [{source:'different'},{datasetVersion:'other'}]){
  const input=fixture();Object.assign(object(input,scope),patch);
  unavailable(run(input),JSON.stringify([scope,patch]));
 }
 const input=fixture();object(input,3).volumeShares=1;
 unavailable(run(input),'inconsistent shares');
});
test('FN093 amount-only issues do not erase independent price/volume factors',()=>{
 for(const scope of [0,1,2,3]){
  for(const patch of [{amountKnownAt:fixture().observedAt+1},{amountKnownAt:null},
   {amountKnownAt:'2026-02-30T15:00:00+08:00'},{amountStatus:'estimate'},{amountStatus:'missing'},
   {amountConflict:true},{currency:'USD'},{feed:{amountUnit:'wan'}}]){
   const input=fixture();Object.assign(object(input,scope),patch);
   noAmount(run(input),JSON.stringify([scope,patch]));
  }
 }
 for(const patch of [{amountKnownAt:fixture().asOf+'T14:59:59+08:00'},{amountYuan:1}]){
  const input=fixture();Object.assign(object(input,3),patch);
  noAmount(run(input),JSON.stringify(patch));
 }
});
test('FN093 accepted supplemental clocks bind the used evidence in UTC and China time',()=>{
 assert.equal(baseline.status,'available');
 for(const key of ['firstObservedAt','priceKnownAt','amountKnownAt']){
  const input=fixture(),bar=object(input,3);
  bar[key]=input.asOf+'T15:05:00+08:00';
  const first=run(input);assert.deepEqual(first.values,baseline.values);
  assert.notEqual(first.provenance.inputSha256,baseline.provenance.inputSha256,key);
  bar[key]=input.asOf+'T07:05:00Z';
  assert.deepEqual(run(input),first);
 }
});
test('FN093 conditional knowledge after receipt and pre-close bars cannot supply adjusted factors',()=>{
 const input=fixture(),bar=object(input,3),receipt=Date.parse(bar.availableAt);
 for(const patch of [{firstObservedAt:receipt+1,receivedAt:receipt},{priceKnownAt:receipt+1,recordedAt:receipt},
   {quoteAt:receipt+1,receivedAt:receipt},{priceKnownAt:input.asOf+'T14:59:59+08:00'}]){
  const x=fixture();Object.assign(object(x,3),patch);
  unavailable(run(x),JSON.stringify(patch));
 }
});
test('FN093 unknown source clocks, warmup amount and post-decision values stay out of the factor calculation',()=>{
 const input=fixture(),bars=input.stocks[0].bars;
 Object.assign(bars[0],{amountKnownAt:input.observedAt+1,amountStatus:'estimate'});
 Object.assign(bars[21],{priceKnownAt:input.observedAt+1,amountStatus:'estimate',volumeUnitConflict:true});
 assert.deepEqual(run(input),baseline);
 Object.assign(object(input,3),{sourceTimestamp:null,quoteAt:null,amountYuan:bars[20].amount,
  volumeShares:bars[20].volume,priceKnownAt:input.observedAt,amountKnownAt:input.observedAt});
 assert.deepEqual(run(input).values,baseline.values);
});
test('FN093 model history cannot read a later price through the earlier availableAt alias',()=>{
 const input=fixture(),{symbol,bars,factorMetadata:metadata}=input.stocks[0];
 const stock={symbol,bars:[{date:input.asOf,knownAt:input.observedAt}],factorHistory:{bars,metadata}};
 const observe=()=>publicFeaturesAt(stock,0,input.tradingDates,'public-volume-liquidity-v1');
 assert.deepEqual(observe().values,baseline.values);
 bars[17].priceKnownAt=input.observedAt+1;
 unavailable(observe(),'later price in older session');
});
test('FN093 a nested provider cannot contradict identity, vintage, field units or parent receipt',()=>{
 for(const patch of [{feed:{timestamp:fixture().observedAt+1}},
  {feed:{symbol:'600000'}},{feed:{adjustmentAsOf:fixture().observedAt+1}},
  {recordedAt:fixture().observedAt-1,feed:{receivedAt:fixture().observedAt}}]){
  const input=fixture();Object.assign(object(input,3),patch);
  unavailable(run(input),JSON.stringify(patch));
 }
});
test('FN093 original HTTP worker isolates later amounts, price and units across peer stocks',{timeout:120000},async()=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const server=await createFixture({count:3});
 try{
  const payload=fixture();
  for(const [i,patch] of [{amountKnownAt:payload.observedAt+1},{priceKnownAt:payload.observedAt+1},
   {volumeUnitConflict:true},{amountStatus:'estimate'}].entries()){
   const next=structuredClone(payload.stocks[0]);next.symbol=String(600002+i);
   Object.assign(next.bars[6],patch);
   payload.stocks.push(next);
  }
  const response=await server.request('/api/research/public-factors','POST',payload);
  assert.equal(response.status,200);assert.match(response.headers['cache-control'],/no-store/);
  const {observations,canTrade,productionWeightsChanged,autoPromotion}=response.body.result;
  assert.equal(observations.length,5);
  assert.deepEqual([canTrade,productionWeightsChanged,autoPromotion],[false,false,false]);
  assert.deepEqual(observations[0],baseline);
  noAmount(observations[1],'late amount');
  unavailable(observations[2],'late price');
  unavailable(observations[3],'share conflict');
  noAmount(observations[4],'estimate');
  const denied=await server.request('/api/research/public-factors','POST',payload,server.viewerToken);
  assert.equal(denied.status,403);
 }finally{await server.close();}
});
