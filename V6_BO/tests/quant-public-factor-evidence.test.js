'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {featureObservation}=require('../src/strategy/public-factor-features');
const {createFixture}=require('./helpers/v6-studio-fixture');
function observation(){
 const days=[];for(let t=Date.UTC(2025,0,2);days.length<26;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))days.push(new Date(t).toISOString().slice(0,10));
 const asOf=days[20],at=Date.parse(asOf+'T15:10:00+08:00');
 const stock={symbol:'600001',bars:days.map((date,i)=>{const close=100+i+(i%3)*2;return {date,open:close-1,high:close+2,low:close-2,close,volume:1000+30*i+(i%4)*100,amount:120000+i*500,complete:true,availableAt:date+'T15:05:00+08:00'};}),factorMetadata:{source:'isolated-quant-fixture',datasetVersion:'arithmetic-v1',priceAdjustment:'split-dividend-adjusted',volumeAdjustment:'split-adjusted',volumeUnit:'shares',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',adjustmentAsOf:asOf+'T15:06:00+08:00'}};
 return {stock,options:{asOf,observedAt:at,tradingDates:days},at};
}
for(const level of ['stock','metadata','bar'])test('public factor rejects late declared '+level+' knowledge instead of using earlier availability',()=>{
 const f=observation(),row=level==='stock'?f.stock:level==='metadata'?f.stock.factorMetadata:f.stock.bars[10];row.knownAt=f.at+1;
 const r=featureObservation(f.stock,f.options);assert.equal(r.status,'unavailable');assert.ok(Object.values(r.values).every(v=>v===null));assert.equal(r.canTrade,false);
});
test('public factor rejects declared wrong bar or metadata security identity',()=>{
 for(const level of ['bar','metadata']){const f=observation();(level==='bar'?f.stock.bars[10]:f.stock.factorMetadata).code='600002';assert.equal(featureObservation(f.stock,f.options).status,'unavailable');}
});
test('public factor time parser never normalizes 24:00 as a daily evidence time',()=>{
 const f=observation();f.stock.bars[10].availableAt=f.stock.bars[10].date+'T24:00:00+08:00';assert.equal(featureObservation(f.stock,f.options).status,'unavailable');
});
test('admitted same-value factor receipt changes bind the evidence fingerprint',()=>{
 const f=observation(),before=featureObservation(f.stock,f.options);f.stock.bars[10].recordedAt=f.at;
 const after=featureObservation(f.stock,f.options);assert.equal(before.status,'available');assert.equal(after.status,'available');assert.deepEqual(before.values,after.values);assert.notEqual(before.provenance.inputSha256,after.provenance.inputSha256);
});
test('explicit null source clocks remain unknown without removing legitimate arithmetic values',()=>{
 const f=observation(),before=featureObservation(f.stock,f.options);
 for(const row of [f.stock,f.stock.factorMetadata,f.stock.bars[10]]){row.sourceTimestamp=null;row.quoteAt=null;}
 const after=featureObservation(f.stock,f.options);assert.equal(after.status,'available');assert.deepEqual(after.values,before.values);assert.equal(after.provenance.sourceTimestamp,null);assert.equal(after.verifiedLive,false);
});
test('source clocks are bounded separately and contradictory daily closure stays unavailable',()=>{
 for(const field of ['sourceTimestamp','quoteAt']){const f=observation();f.stock.bars[10][field]=f.at+1;assert.equal(featureObservation(f.stock,f.options).status,'unavailable');}
 const f=observation();f.stock.bars[10].closed=false;assert.equal(featureObservation(f.stock,f.options).status,'unavailable');
});
test('original private HTTP and worker return actual factor values, then reject late metadata and wrong identity',{timeout:120000},async()=>{
 const server=await createFixture({count:3});
 try{
  const f=observation(),payload={schemaVersion:1,stocks:[f.stock],asOf:f.options.asOf,observedAt:f.options.observedAt,tradingDates:f.options.tradingDates};
  const good=await server.request('/api/research/public-factors','POST',payload);assert.equal(good.status,200,good.raw);assert.equal(good.body.result.observations.length,1);assert.equal(good.body.result.observations[0].status,'available');assert.ok(Object.values(good.body.result.observations[0].values).some(Number.isFinite));
  f.stock.factorMetadata.recordedAt=f.at+1;
  const bad=await server.request('/api/research/public-factors','POST',payload);assert.equal(bad.status,200,bad.raw);assert.equal(bad.body.result.observations.length,1);assert.equal(bad.body.result.observations[0].status,'unavailable');assert.ok(Object.values(bad.body.result.observations[0].values).every(v=>v===null));
  delete f.stock.factorMetadata.recordedAt;f.stock.bars[10].code='600002';
  const wrong=await server.request('/api/research/public-factors','POST',payload);assert.equal(wrong.body.result.observations[0].status,'unavailable');
  // A historical viewer is blocked before invoking the factor worker.
  const denied=await server.request('/api/research/public-factors','POST',payload,server.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body.ok,false);assert.equal(denied.body.locked,true);assert.equal(Object.hasOwn(denied.body,'result'),false);
 }finally{await server.close();}
});
function model(){
 const dates=[];for(let t=Date.UTC(2025,0,2);dates.length<104;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 return {source:'simulated',splitDay:88,models:['ridge'],featureSet:'public-volume-v1',tradingDates:dates,stocks:Array.from({length:5},(_,j)=>{
  const bars=dates.map((date,i)=>{const open=10+j+i*.03+.15*Math.sin(i/3+j),close=open+.03*Math.cos(i+j);return {date,open,high:Math.max(open,close)+.1,low:Math.min(open,close)-.1,close,volume:10000+i*13+100*Math.sin(i/2+j),availableAt:date+'T15:10:00+08:00'};});
  return {symbol:String(600000+j),bars,factorHistory:{metadataByDate:Object.fromEntries(dates.map(date=>[date,{source:'isolated-quant-fixture',datasetVersion:'frozen-arithmetic-v1',priceAdjustment:'split-dividend-adjusted',volumeAdjustment:'split-adjusted',volumeUnit:'shares',adjustmentAsOf:date+'T15:00:00+08:00'}])),bars:bars.map(b=>({...b,open:b.open*100,high:b.high*100,low:b.low*100,close:b.close*100,complete:true,availableAt:b.date+'T15:01:00+08:00'}))}};
 })};
}
function run(t,input){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-quant-factor-model-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'input.json');fs.writeFileSync(file,JSON.stringify(input));
 const r=spawnSync(process.execPath,[path.resolve(__dirname,'../tools/research-runner.js'),'models',file],{encoding:'utf8',timeout:45000,env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}
for(const kind of ['late-history-receipt','late-metadata-receipt','wrong-history-symbol'])test('original models CLI excludes optional adjusted '+kind+' from the actual training cohort',{timeout:60000},t=>{
 const x=model(),history=x.stocks[0].factorHistory;
 if(kind==='late-history-receipt')history.recordedAt='2026-01-01T15:00:00+08:00';
 if(kind==='late-metadata-receipt')for(const metadata of Object.values(history.metadataByDate))metadata.knownAt='2026-01-01T15:00:00+08:00';
 if(kind==='wrong-history-symbol')history.symbol='600099';
 const r=run(t,x);assert.equal(r.trainingRows,104);assert.equal(r.latest.length,4);assert.ok(r.latest.every(row=>row.symbol!=='600000'));assert.equal(r.autoTrade,false);
});

test('public factor amount declaration cannot relabel an estimate as reported turnover',()=>{
 for(const where of ['stock','bar','metadata']){
  const f=observation();
  const row=where==='stock'?f.stock:where==='bar'?f.stock.bars[8]:f.stock.factorMetadata;
  row.amountMethod='close-times-volume-estimate';
  const r=featureObservation(f.stock,f.options);
  assert.equal(r.status,'partial');
  assert.equal(r.values.amihud_illiq20_rmb,null);
  assert.equal(r.factors.filter(x=>x.status==='available').length,3);
  assert.deepEqual(r.reasons,['ACTUAL_CNY_AMOUNT_REQUIRED']);
 }
});

test('public factor jobs bind even missing-evidence responses to the submitted batch',()=>{
 const {analyzePublicFactors:run}=require('../src/server/public-factor-job');
 const payload={schemaVersion:1,stocks:[{symbol:'600001'}]};
 const original=run(payload);
 payload.stocks[0].bars=[];
 assert.notEqual(run(payload).batchSha256,original.batchSha256);
 payload.stocks[0].code='600002';
 assert.throws(()=>run(payload),/标识冲突/);
});

test('FN093 HTTP and worker isolate mixed ten-thousand-yuan amounts and share lots from a valid peer',{timeout:120000},async()=>{
 const server=await createFixture({count:3});
 try{
  const {stock,options}=observation(),other={...structuredClone(stock),symbol:'600002'};
  const submit=async()=>{
   const response=await server.request('/api/research/public-factors','POST',{schemaVersion:1,...options,stocks:[stock,other]});
   assert.equal(response.status,200);
   const result=response.body.result;
   assert.equal(result.canTrade,false);assert.equal(result.productionWeightsChanged,false);assert.equal(result.autoPromotion,false);
   assert.deepEqual(result.observations[0],featureObservation(stock,options));
   return result.observations[1];
  };
  const baseline=await submit();
  assert.equal(baseline.status,'available');
  assert.ok(baseline.values.amihud_illiq20_rmb>0);
  other.amountUnit='wan';
  for(const bar of other.bars)bar.amount/=10000;
  const mixed=await submit();
  assert.deepEqual(mixed.values,{...baseline.values,amihud_illiq20_rmb:null});
  assert.deepEqual(mixed.reasons,['MIXED_AMOUNT_METADATA']);
  delete other.amountUnit;
  other.bars=structuredClone(stock.bars);
  other.volumeUnit='lots';
  for(const bar of other.bars)bar.volume/=100;
  const rejected=await submit();
  assert.deepEqual(rejected.reasons,['MIXED_BAR_METADATA']);
  assert.ok(Object.values(rejected.values).every(v=>v===null));
  delete other.volumeUnit;
  other.bars=structuredClone(stock.bars);
  assert.deepEqual(await submit(),baseline);
 }finally{await server.close();}
});

test('FN093 public batch binds parent receipts and rejects a withdrawn or late batch',()=>{
 const {analyzePublicFactors}=require('../src/server/public-factor-job');
 const {stock,options,at}=observation();
 const run=extra=>analyzePublicFactors({schemaVersion:1,...options,stocks:[stock],...extra});
 const base=run({}),timely=run({receivedAt:at-1});
 assert.deepEqual(base.observations[0],featureObservation(stock,options));
 assert.deepEqual(timely.observations[0].values,base.observations[0].values);
 assert.notEqual(timely.batchSha256,base.batchSha256);
 assert.notEqual(timely.observations[0].provenance.inputSha256,base.observations[0].provenance.inputSha256);
 for(const extra of [{receivedAt:at+1},{firstKnownAt:at+1},{withdrawn:true},{quality:{usable:false}},{revisedAt:at}]){
   const r=run(extra);
   assert.notEqual(r.batchSha256,base.batchSha256);
   assert.deepEqual(r.observations[0].reasons,['CONTEXT_NOT_AVAILABLE_AT_CUTOFF']);
   assert.ok(Object.values(r.observations[0].values).every(v=>v===null));
 }
});

test('FN093 public batch unit conflicts propagate without suppressing independent non-amount factors',()=>{
 const {analyzePublicFactors}=require('../src/server/public-factor-job');
 const {stock,options}=observation();
 const run=extra=>analyzePublicFactors({schemaVersion:1,...options,stocks:[stock],...extra}).observations[0];
 const base=run({});
 for(const extra of [{amountUnit:'wan'},{amountBasis:'estimated'},{amountMethod:'close-times-volume-estimate'}]){
  const r=run(extra);
  assert.deepEqual(r.values,{...base.values,amihud_illiq20_rmb:null});
  assert.equal(r.status,'partial');
  assert.notEqual(r.provenance.inputSha256,base.provenance.inputSha256);
 }
 for(const extra of [{volumeUnit:'lots'},{priceAdjustment:'unadjusted'},{volumeAdjustment:'raw'},{adjustmentAsOf:0}]){
  assert.deepEqual(run(extra).reasons,['MIXED_BAR_METADATA']);
 }
});
