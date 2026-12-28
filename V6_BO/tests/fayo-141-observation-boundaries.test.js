'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const quotes=require('../src/core/quote-observation-view');
const monitor=require('../src/core/monitor-capacity');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const {attachAuctionObservation}=require('../src/research/shortline-auction-observation');
const {assertUnadjustedExecutionPriceBasis}=require('../src/core/historical-execution-price-basis');
const now=Date.parse('2026-11-26T10:00:00+08:00');
const row={code:'600001',name:'样本',price:10,quoteSource:'eastmoney',priceBasis:'unadjusted',quoteAt:now-1000,receivedAt:now,canTrade:true,canNotify:true,pct:3,speed:1,turnover:5,amount:2e8,floatCap:4e9};
const funds={mainInflow:0,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:now-1000,fundsRetrievedAt:now};
test('141-01 non-market quote modes cannot authorize trade or notification',()=>{
 for(const mode of ['demo','paper-live','backtest-replay'])for(const k of ['mode','quoteMode']){
  const r=quotes.quoteUseEligibility({...row,[k]:mode},now);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
 }
 assert.equal(quotes.quoteUseEligibility(row,now).canNotify,true);
});
test('141-02 offline provenance survives original price snapshot projection',()=>{
 for(const source of ['paper-feed','demo','backtest-cache','x'.repeat(101)+'-demo']){
  const r={...row,quoteSource:source},p={price:10,...quotes.quoteSnapshotFields(r)};
  for(const x of [r,p]){assert.equal(quotes.quoteObservationView(x,now).quoteStatus,'unknown');assert.equal(quotes.quoteUseEligibility(x,now).canNotify,false);}
  assert.equal(p.evidenceStatus,'invalidated');
 }
});
test('141-03 explicit stale, unknown or future funds evidence cannot be revived by receipt',()=>{
 for(const k of ['fundsFreshness','fundsEvidenceStatus','fundsStatus'])for(const status of ['stale','historical','unknown','future','unavailable'])for(const sourceAt of [now-1000,null]){
  const v=quotes.fundsObservationView({...funds,[k]:status,fundsSourceTimestamp:sourceAt},now);
  assert.equal(v.analysisEligible,false);assert.equal(v.receiptAnalysisEligible,false);assert.equal(v.value,0);
 }
 const stale=quotes.fundsObservationView({...funds,fundsFreshness:'stale'},now);assert.equal(stale.reportedEstimateEligible,true);
 assert.equal(quotes.fundsObservationView(funds,now).analysisValue,0);
 assert.equal(quotes.fundsObservationView({...funds,fundsSourceTimestamp:null},now).receiptAnalysisEligible,true);
});
test('141-04 offline funds labels are excluded from both strategy and monitor evidence',()=>{
 for(const p of [{fundsSource:'paper-feed'},{fundsMode:'demo'},{fundsStatus:'backtest'}]){
  const v=quotes.fundsObservationView({...funds,...p},now);assert.equal(v.analysisEligible,false);assert.equal(v.receiptAnalysisEligible,false);assert.equal(v.reportedEstimateEligible,false);
 }
});
test('141-05 invalid batch clocks cannot nominate discovery symbols',()=>{
 for(const at of [undefined,NaN,Infinity,0,String(now),now-1,now+90001,9e15]){
  assert.deepEqual(monitor.batchDiscoveryCodes({rows:[row],receivedAt:now,now:at}),[]);
 }
 assert.deepEqual(monitor.batchDiscoveryCodes({rows:[row],receivedAt:now,now}),[row.code]);
});
test('141-06 original discovery cache cannot outlive a correction or be changed by its caller',()=>{
 const r={...row},batch={rows:[r],receivedAt:now,now};let first=monitor.batchDiscoveryCodes(batch);
 assert.deepEqual(first,[row.code]);first.push('600009');assert.deepEqual(monitor.batchDiscoveryCodes(batch),[row.code]);
 r.canNotify=false;assert.deepEqual(monitor.batchDiscoveryCodes(batch),[]);
 const stable={rows:Object.freeze([Object.freeze({...row})]),receivedAt:now,now};monitor.batchDiscoveryCodes(stable).pop();
 assert.deepEqual(monitor.batchDiscoveryCodes(stable),[row.code]);monitor.batchDiscoveryCodes(stable).pop();
 assert.deepEqual(monitor.batchDiscoveryCodes(stable),[row.code]);
});
test('141-07 bounded private watch read rejects malformed bytes, permissions, symlinks and excessive size',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-watch-boundary-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'watch.json'),store=createFastStockWatch(file);assert.deepEqual(store.read(),[]);
 store.set('600001',true,'样本');assert.deepEqual(store.read(),[{code:'600001',name:'样本'}]);
 const raw=fs.readFileSync(file);fs.chmodSync(file,0o400);assert.equal(store.read().length,1);fs.chmodSync(file,0o600);
 fs.writeFileSync(file,Buffer.concat([Buffer.from('{"schemaVersion":1,"items":[{"code":"600001","name":"'),Buffer.from([0xff]),Buffer.from('"}]}')]));
 assert.throws(()=>store.read(),/UTF-8/);
 fs.writeFileSync(file,raw);fs.chmodSync(file,0o644);assert.throws(()=>store.read());fs.chmodSync(file,0o600);
 fs.writeFileSync(file,Buffer.alloc(8193));assert.throws(()=>store.read());fs.writeFileSync(file,raw);
 const alias=path.join(root,'alias.json');fs.symlinkSync(file,alias);assert.throws(()=>createFastStockWatch(alias).read());
 assert.equal(store.read().length,1);
});
function auctionFixture(){
 const day='2026-11-20',code='600001',close=Date.parse(day+'T15:00:00+08:00'),quote=Date.parse(day+'T09:25:00+08:00'),weekend=Date.parse('2026-11-21T14:00:00+08:00');
 const daily={date:day,code,name:'甲',role:'stock',period:'日K',priceBasis:'unadjusted',open:10.26,high:11,low:10,close:10.8,volume:30000,knownAt:close,availableAt:day+' 15:00'};
 return {snapshot:{code,day,stock:{},latestClosed:true,bars:[daily],observedAtMs:weekend,evidence:[]},ticks:{tradeDate:day,quoteSource:'eastmoney-auction',preClose:10,receivedAt:quote+30100,bars:[{t:'09:24',quoteAt:quote-60000,price:10.1,vol:10},{t:'09:25',quoteAt:quote,price:10.26,vol:120}]},daily,weekend};
}
const target=(f,k)=>k==='stock'?f.snapshot.stock:k==='daily'?f.daily:k==='ticks'?f.ticks:f.ticks.bars[1];
test('141-08 withdrawn or invalidated auction evidence cannot attach opening-gap signals',()=>{
 for(const k of ['stock','daily','ticks','minute'])for(const p of [{revoked:true},{expired:true},{quoteWithdrawnAt:now},{evidenceStatus:'superseded'},{invalidated:'false'}]){
  const f=auctionFixture();Object.assign(target(f,k),p);assert.equal(attachAuctionObservation(f.snapshot,f.ticks,f.weekend),false);assert.equal(f.snapshot.stock.auctionGap,undefined);assert.deepEqual(f.snapshot.evidence,[]);
 }
 const f=auctionFixture();assert.equal(attachAuctionObservation(f.snapshot,f.ticks,f.weekend),true);assert.equal(f.snapshot.stock.auctionGap,2.6);
});
test('141-09 adjusted aliases cannot silently enter raw auction gap evidence',()=>{
 for(const k of ['stock','daily','ticks','minute'])for(const p of [{adjust:'qfq'},{adjustment:'hfq'},{priceAdjustment:{mode:'qfq'}}]){
  const f=auctionFixture();Object.assign(target(f,k),p);assert.equal(attachAuctionObservation(f.snapshot,f.ticks,f.weekend),false);
 }
});
test('141-10 adjusted vendor source aliases are rejected at every simulated execution level',()=>{
 for(const k of ['dataset','stock','bar','adjustment'])for(const source of ['eastmoney-public-history-fqt-1','baostock-adjustflag-2']){
  const d={priceBasis:'unadjusted',stocks:[{bars:[{}]}],priceAdjustment:{mode:'unadjusted'}};
  const t=k==='dataset'?d:k==='stock'?d.stocks[0]:k==='bar'?d.stocks[0].bars[0]:d.priceAdjustment;t.source=source;
  assert.throws(()=>assertUnadjustedExecutionPriceBasis(d),/矛盾/);
 }
 assert.equal(assertUnadjustedExecutionPriceBasis({source:'baostock-adjustflag-3',priceBasis:'unadjusted'}).canTrade,false);
});

test('141-02 original quote provider aliases retain offline veto through projection',()=>{
 for(const patch of [{quoteProvider:'tencent-demo'},{source:'tencent-paper'},{quoteProvider:'tencent-mock'}]){
  const r={...row,...patch},projected={code:r.code,price:r.price,...quotes.quoteSnapshotFields(r)};
  for(const x of [r,projected]){assert.equal(quotes.quoteObservationView(x,now).quoteStatus,'unknown');assert.equal(quotes.quoteUseEligibility(x,now).canTrade,false);assert.equal(quotes.quoteUseEligibility(x,now).canNotify,false);}
  assert.equal(projected.evidenceStatus,'invalidated');assert.equal(projected.quoteAt,r.quoteAt);
 }
 const separate={...row,source:'eastmoney',fundsSource:'eastmoney'};
 assert.equal(quotes.quoteUseEligibility(separate,now).canTrade,true);
});
test('141-07 a disappearing file during bounded read is not an empty watch list',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-watch-race-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'watch.json'),store=createFastStockWatch(file);store.set('600001',true,'样本');
 const before=fs.readFileSync(file),lstat=fs.lstatSync;let seen=0;
 try{
  fs.lstatSync=function(name,...args){if(name===file&&++seen===2){const e=Error('disappeared during read');e.code='ENOENT';throw e;}return lstat.call(this,name,...args);};
  assert.throws(()=>store.read(),/disappeared/);
 }finally{fs.lstatSync=lstat;}
 assert.deepEqual(fs.readFileSync(file),before);
});
