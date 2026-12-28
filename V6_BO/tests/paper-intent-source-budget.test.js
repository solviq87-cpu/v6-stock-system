'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {preflightPaperExecution}=require('../src/core/paper-execution-preflight');
const {simulatePaperIntents}=require('../src/core/paper-intent-simulator');
const day='2026-11-16',open=Date.parse(day+'T09:30:00+08:00'),fingerprint='b'.repeat(64);
const first='600000',second='600001';
function fixture(symbols=[first],cash=1006){
 const plan={mode:'paper-order-intent-plan',canTrade:false,executed:false,datasetFingerprint:fingerprint,
  intents:symbols.map(symbol=>({system:'fourteen',symbol,side:'buy',executionDate:day,
   quantity:100,status:'proposal-only',referencePrice:10}))};
 const snapshot={datasetFingerprint:fingerprint,asOf:day,symbols:symbols.map(symbol=>({symbol,price:10,open:10,
  volume:1000,complete:true,tradable:true,stale:false}))};
 return {plan,snapshot,account:{cash,positions:{},ledger:[]}};
}
const pre=f=>preflightPaperExecution(f.plan,f.snapshot,f.account);
function run(f,options){
 const copy=structuredClone(f);
 const result=simulatePaperIntents(f.plan,f.snapshot,f.account,options);
 assert.deepEqual(f,copy);assert.equal(result.canTrade,false);assert.equal(result.accountMutated,false);
 assert.equal(result.executed,false);assert.equal(result.brokerConnected,false);return result;
}
function reservation(failure){
 const f=fixture([first,second]),earlier=run(fixture()).ledger[0];
 if(failure==='repeat')f.account.ledger=[earlier];
 if(failure==='capacity')f.account.ledger=[{...earlier,intentId:'earlier'}];
 if(failure==='cost')f.snapshot.symbols[0].open=10.1;
 return f;
}
test('STR06 rejected duplicate, exhausted participation and modeled cost never consume the next reservation',()=>{
 for(const [failure,reason] of [['repeat',/重复/],['capacity',/参与率/],['cost',/滑点和费用/]]){
  const f=reservation(failure),result=run(f);
  assert.equal(result.fills.length,1,failure);
  assert.deepEqual(result.fills.map(x=>[x.symbol,x.price,x.gross,x.fee]),[[second,10.01,1001,5]]);
  assert.equal(result.cash,0);assert.equal(result.blocked.length,1);
  assert.equal(result.blocked[0].status,'blocked');assert.match(result.blocked[0].reason,reason);
  assert.deepEqual(result.ledger.slice(0,-1),f.account.ledger);
  assert.deepEqual(Object.keys(result.positions),[second]);
  assert.equal(result.positions[second].sellable,0);
 }
});
test('STR06 only accepted orders consume either estimate, actual cash or same-session shared volume',()=>{
 for(const duplicate of [true,false]){
  const f=fixture([first,second],2012);
  f.plan.intents.splice(1,0,{...f.plan.intents[0],system:duplicate?'fourteen':'gpt'});
  const result=run(f);
  assert.deepEqual(result.fills.map(x=>x.symbol),[first,second]);
  assert.match(result.blocked[0].reason,duplicate?/重复/:/参与率/);assert.equal(result.cash,0);
 }
 const f=fixture([first,second],2011);
 assert.equal(pre(f).passCount,2);
 assert.equal(run(f).fills.length,1);
 assert.equal(run(f,{slippageBps:0}).fills.length,2);
 const expensive=fixture([first],1005);
 assert.equal(run(expensive).fills.length,0);
 assert.equal(run(expensive,{slippageBps:0}).cash,0);
 // Passing the actual check alone cannot relax the existing estimate.
 const short=fixture([first],1004);short.snapshot.symbols[0].open=9.8;
 assert.equal(pre(short).passCount,0);assert.equal(run(short).fills.length,0);
});
const layers=[x=>x,x=>({quality:x}),x=>({feed:x}),x=>({feed:{quality:x}}),x=>({sourceReceipt:x}),
 x=>({sourceReceipt:{quality:x}})];
test('STR06 offline snapshot and row receipt vetoes bind preflight and simulated fills to the original trade date',()=>{
 const failures=[{withdrawn:true},{suspended:true},{tradingStatus:'停牌'},{sourceConflict:true},{status:'rejected'},
  {pending:true},{revoked:true},{partial:true},{complete:false},{tradable:false},{priceBasis:'hfq'},
  {testSample:true},{quoteStatus:'simulated'},{readOnlyBackup:true},{closed:false},
  {priceAdjustment:{mode:'unadjusted',provider:'eastmoney-public-history-fqt-1'}},
  {sourceTradeDate:'20261113'},{knownAt:open+86400000},{firstKnownAt:open+1},{expiresAt:open-1},
  {revisedAt:new Date(open+1).toISOString()},{quoteAt:open-86400000}];
 for(const parent of ['snapshot','row'])for(const layer of layers){
  for(const patch of failures){
   const f=fixture([first,second],2012);f.snapshot.executionAt=open;
   Object.assign(parent==='snapshot'?f.snapshot:f.snapshot.symbols[0],layer(patch));
   const expected=parent==='snapshot'?[]:[second];
   assert.deepEqual(run(f).fills.map(x=>x.symbol),expected,parent+' '+JSON.stringify(layer(patch)));
   assert.equal(pre(f).passCount,expected.length);
  }
 }
});
test('STR06 same-source quantities, prices, limits and units remain coherent through the slipped price',()=>{
 for(const layer of layers.slice(1)){
  const f=fixture(),row=f.snapshot.symbols[0];
  Object.assign(row,layer({symbol:first,sourceTradeDate:'20261116',price:10,open:10,volume:10,
   volumeUnit:'手',volumeShares:1000,priceBasis:'unadjusted',knownAt:new Date(open).toISOString(),
   upperLimit:11,lowerLimit:9,atUpperLimit:false,canNotify:false}));
  assert.equal(pre(f).passCount,1);assert.equal(run(f).fills.length,1);
  for(const patch of [{price:10.01},{open:9.99},{volume:999},{volumeConflict:true},
   {volumeStatus:'estimated'},{volumeShares:999},{volume:10,volumeUnit:'lots',sharesPerLot:10},
   {code:second},{atUpperLimit:true},{atLowerLimit:true},{upperLimit:10.99},{lowerLimit:9.01}]){
   const blocked=fixture();
   Object.assign(blocked.snapshot.symbols[0],{upperLimit:11,lowerLimit:9},layer(patch));
   assert.equal(pre(blocked).passCount,0,JSON.stringify(patch));
   assert.equal(run(blocked).fills.length,0);
  }
  const limit=fixture();Object.assign(limit.snapshot.symbols[0],layer({limitUpPrice:10.01}));
  assert.equal(pre(limit).passCount,1);
  assert.match(run(limit).blocked[0].reason,/涨停/);
  assert.equal(run(limit,{slippageBps:0}).fills.length,1);
 }
 const old=fixture();old.snapshot.symbols[0].volumeStatus='estimated';
 assert.equal(run(old).fills.length,0);
});
test('STR06 intersect inherited timing bounds without relabeling a day as an exact execution clock',()=>{
 for(const [outer,inner] of [
  [{validUntil:open},{sourceReceipt:{quality:{knownAt:open+1}}}],
  [{availableAt:open+1},{executionAt:open}],
  [{},{sourceReceipt:{receivedAt:open-1,quality:{sourceObservedAt:open}}}],
  [{},{feed:{firstKnownAt:open+1,quality:{knownAt:open}}}],
  [{},{quoteAt:open,quality:{timestamp:open+1}}],
  [{},{quoteSource:'tencent',feed:{provider:'sina'}}],
  [{},{sourceReceipt:{executionAt:'bad'}}],
  [{},{quality:{qualityConflict:true}}]
 ]){
  const f=fixture();Object.assign(f.snapshot,outer);Object.assign(f.snapshot.symbols[0],inner);
  assert.equal(pre(f).passCount,0,JSON.stringify([outer,inner]));assert.equal(run(f).fills.length,0);
 }
 const f=fixture();
 f.snapshot.validUntil=open;f.snapshot.symbols[0].sourceReceipt={quality:{knownAt:open,executionAt:day+'T09:30:00+08:00'}};
 assert.equal(run(f).fills.length,1);
});
test('STR06 use the same board minimum as the paper account while retaining 100-share steps',()=>{
 for(const symbol of ['600000','000001','300001','688001','689001']){
  for(const quantity of [100,200,300]){
   const f=fixture([symbol],5000);f.plan.intents[0].quantity=quantity;f.snapshot.symbols[0].volume=10000;
   const count=quantity===100&&['688001','689001'].includes(symbol)?0:1;
   assert.equal(pre(f).passCount,count,symbol+'/'+quantity);assert.equal(run(f).fills.length,count);
  }
 }
});
test('STR06 original command stores a new simulation once with distinct read-only input and result files',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-offline-match-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=reservation('repeat'),args=['plan','snapshot','account'].map(name=>{
  const file=path.join(dir,name+'.json');fs.writeFileSync(file,JSON.stringify(f[name]));return file;
 });
 const result=path.join(dir,'result.json'),{main}=require('../scripts/paper-simulate-intents');
 const output=main([...args,result]);
 assert.deepEqual(output.fills.map(x=>x.symbol),[second]);
 const raw=fs.readFileSync(result);
 assert.deepEqual(JSON.parse(raw),output);
 assert.throws(()=>main([...args,result]),/拒绝覆盖/);
 assert.deepEqual(fs.readFileSync(result),raw);
 assert.deepEqual(args.map(file=>JSON.parse(fs.readFileSync(file))),[f.plan,f.snapshot,f.account]);
});
