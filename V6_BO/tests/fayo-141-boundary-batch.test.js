'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteObservationView:view,quoteUseEligibility:use,quoteSnapshotFields:fields,fundsObservationView:funds}=require('../src/core/quote-observation-view');
const {batchDiscoveryCodes:discover}=require('../src/core/monitor-capacity');
const {attachAuctionObservation:attach}=require('../src/research/shortline-auction-observation');
const {assertUnadjustedExecutionPriceBasis:basis}=require('../src/core/historical-execution-price-basis');
const now=Date.parse('2026-11-20T10:00:00+08:00');
const valid={code:'600001',name:'正常样本',price:10,quoteSource:'tencent',quoteAt:now-500,receivedAt:now,canTrade:true,canNotify:true,quoteMode:'public-live-unverified',pct:3,speed:2,turnover:3,amount:3e8,floatCap:4e9};
const fund={mainInflow:0,fundsSource:'eastmoney',fundsUnit:'CNY',fundsSourceTimestamp:now-500,fundsRetrievedAt:now,fundsMethod:'vendor-order-size-estimate'};
test('B05-1 demo and paper modes are observation-only even with fresh clocks',()=>{
 for(const patch of [{quoteMode:'demo'},{mode:'paper'},{mode:'paper-execution'},{quoteStatus:'backtest'}]){
  const q={...valid,...patch};assert.equal(view(q,now).quoteStatus,'unknown');assert.equal(use(q,now).canTrade,false);assert.equal(use(q,now).canNotify,false);
 }
 assert.equal(use(valid,now).canTrade,true);
});
test('B05-2 explicit pseudo quote providers cannot grant current use',()=>{
 for(const patch of [{quoteSource:'tencent-demo'},{quoteSource:'paper-feed'},{quoteProvider:'tencent-paper'},{source:'tencent-demo'}]){
  const q={...valid,...patch};assert.equal(use(q,now).canTrade,false);assert.equal(use(q,now).canNotify,false);
 }
 assert.equal(use({...valid,source:'eastmoney',fundsSource:'eastmoney'},now).canTrade,true);
});
test('L01-3 candidate projection retains a non-market provider veto after alias removal',()=>{
 const raw={...valid,quoteProvider:'tencent-demo'},projected={code:raw.code,price:raw.price,...fields(raw)};
 assert.equal(projected.quoteAt,raw.quoteAt);assert.equal(projected.quoteSource,raw.quoteSource);
 assert.equal(projected.canTrade,false);assert.equal(projected.canNotify,false);assert.equal(view(projected,now).quoteStatus,'unknown');
});
test('L11/L13-4 explicit noncurrent funds status cannot be refreshed by a local clock',()=>{
 for(const status of ['stale','historical','future','unknown','not-realtime']){
  for(const patch of [{fundsStatus:status},{fundsFreshness:status},{fundsEvidenceStatus:status}]){
   const r=funds({...fund,...patch},now);assert.equal(r.value,0);assert.equal(r.analysisEligible,false);assert.equal(r.receiptAnalysisEligible,false);
  }
 }
 assert.equal(funds({...fund,fundsStatus:'stale'},now).reportedEstimateEligible,true);
 assert.equal(funds({...fund,fundsStatus:'unknown'},now).reportedEstimateEligible,false);
 assert.equal(funds({...fund,fundsSourceTimestamp:null,fundsStatus:'stale'},now).receiptAnalysisEligible,false);
 assert.equal(funds(fund,now).analysisValue,0);
});
test('L12/L13-5 synthetic paper funds cannot become real sector or stock evidence',()=>{
 for(const patch of [{fundsSource:'eastmoney-paper'},{fundsMode:'demo'},{fundsStatus:'backtest'},{fundsSource:'paper-feed'}]){
  const r=funds({...fund,...patch},now);assert.equal(r.analysisEligible,false);assert.equal(r.receiptAnalysisEligible,false);assert.equal(r.reportedEstimateEligible,false);
 }
});
test('A15/A27-6 invalid batch clocks never nominate stocks or throw',()=>{
 const rows=[{...valid}];
 for(const bad of [undefined,NaN,Infinity,0,-1,now-.5,now+90001])assert.deepEqual(discover({rows,receivedAt:now,now:bad}),[]);
 for(const receivedAt of [0,-1,NaN,Infinity,now-.5])assert.deepEqual(discover({rows,receivedAt,now}),[]);
 assert.deepEqual(discover({rows,receivedAt:now,now}),['600001']);
});
test('B09/A27-7 mutable source corrections and consumer edits cannot reuse poisoned nominations',()=>{
 const rows=[{...valid}],batch={rows,receivedAt:now,now};
 const first=discover(batch);assert.deepEqual(first,['600001']);first.push('600002');
 assert.deepEqual(discover(batch),['600001']);
 rows[0].revoked=true;assert.deepEqual(discover(batch),[]);
 delete rows[0].revoked;assert.deepEqual(discover(batch),['600001']);
 const frozen=Object.freeze([Object.freeze({...valid})]),fixed={rows:frozen,receivedAt:now,now};
 const result=discover(fixed);result.push('600003');assert.deepEqual(discover(fixed),['600001']);
});
const day='2026-11-20',opening=Date.parse(day+'T09:25:00+08:00'),close=Date.parse(day+'T15:00:00+08:00');
function fixture(){
 const daily={code:'600001',date:day,role:'stock',period:'日K',priceBasis:'unadjusted',open:10.26,knownAt:close,availableAt:day+' 15:00'};
 return {snapshot:{code:'600001',day,stock:{},latestClosed:true,bars:[daily],observedAtMs:close,evidence:[]},
 ticks:{tradeDate:day,quoteSource:'eastmoney-auction',preClose:10,receivedAt:opening+1000,bars:[{t:'09:25',quoteAt:opening,price:10.26,vol:120}]}};
}
test('L19-9 withdrawn or superseded auction evidence cannot attach to later research',()=>{
 for(const [where,patch] of [['stock',{revoked:true}],['daily',{superseded:true}],['ticks',{withdrawnAt:opening}],['row',{evidenceStatus:'retracted'}],['row',{quoteSourceConflict:true}]]){
  const {snapshot,ticks}=fixture(),target={stock:snapshot.stock,daily:snapshot.bars[0],ticks,row:ticks.bars[0]}[where];
  Object.assign(target,patch);assert.equal(attach(snapshot,ticks,close),false);assert.equal(snapshot.stock.auctionEvidence,undefined);
 }
 const {snapshot,ticks}=fixture();assert.equal(attach(snapshot,ticks,close),true);assert.equal(snapshot.stock.auctionGap,2.6);
});
test('B05/L19-10 conflicting adjusted metadata cannot enter auction or historical execution',()=>{
 for(const [where,patch] of [['stock',{adjustment:'qfq'}],['daily',{adjust:'hfq'}],['ticks',{priceBasis:'qfq'}],['row',{priceAdjustment:{mode:'hfq'}}]]){
  const {snapshot,ticks}=fixture();Object.assign({stock:snapshot.stock,daily:snapshot.bars[0],ticks,row:ticks.bars[0]}[where],patch);
  assert.equal(attach(snapshot,ticks,close),false);
 }
 for(const patch of [{source:'eastmoney-public-history-fqt-1'},{priceAdjustment:{mode:'unadjusted',source:'baostock-adjustflag-2'}},{stocks:[{bars:[{source:'baostock-adjustflag-1'}]}]}])
  assert.throws(()=>basis({priceBasis:'unadjusted',...patch}),/复权/);
 assert.equal(basis({priceBasis:'unadjusted',source:'eastmoney-public-history-fqt-0'}).canTrade,false);
});
test('A27-8 private watch reads stay bounded and reject changed or unsafe paths',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {createFastStockWatch}=require('../src/core/fast-stock-watch');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-141-watch-boundary-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'watch.json'),store=createFastStockWatch(file);
 assert.deepEqual(store.read(),[]);store.set('600001',true,'正常样本');assert.equal(store.read()[0].code,'600001');
 const original=fs.readFileSync(file);
 fs.chmodSync(file,0o644);assert.throws(()=>store.read());fs.chmodSync(file,0o600);
 fs.writeFileSync(file,Buffer.alloc(8193));assert.throws(()=>store.read());fs.writeFileSync(file,original);
 const parent=path.join(root,'alias');fs.symlinkSync(root,parent,'dir');
 assert.throws(()=>createFastStockWatch(path.join(parent,'watch.json')).read());
 fs.unlinkSync(parent);assert.equal(store.read()[0].code,'600001');
 const lstat=fs.lstatSync;let seen=0;
 try{
  fs.lstatSync=function(name,...args){if(name===file&&++seen===2){const error=Error('disappeared during read');error.code='ENOENT';throw error;}return lstat.call(this,name,...args);};
  assert.throws(()=>store.read(),/disappeared/);
 }finally{fs.lstatSync=lstat;}
 assert.deepEqual(fs.readFileSync(file),original);
});
