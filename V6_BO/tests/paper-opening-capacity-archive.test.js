'use strict';
// STR06. Preserve the two published research archives byte for byte. Plans,
// order sizes and cash below are controls, never historical orders or profits.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {preflightPaperExecution}=require('../src/core/paper-execution-preflight');
const {simulatePaperIntents}=require('../src/core/paper-intent-simulator');
const {sessions}=require('../src/core/paper-plan-observer');
function readArchive(name,expected){
 const raw=fs.readFileSync(path.join(__dirname,'../../docs/validation',name));
 const fingerprint=crypto.createHash('sha256').update(raw).digest('hex');
 assert.equal(fingerprint,expected);
 return {original:JSON.parse(raw),fingerprint};
}
const daily=readArchive('fayo-wb122-real-market-input-20261225.json',
 '0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
const minute=readArchive('fayo-wb125-real-minute-input-20261225.json',
 '65b7ae8e19df7b651bb46f82e1258bfbba386b38bb9f4ba3c7efe9062172379d');
function control(datasetFingerprint,asOf,symbols,quantity=200,meta={}){
 const account={cash:100000000,positions:{},ledger:[]};
 const snapshot={datasetFingerprint,asOf,symbols,...meta};
 const plan={datasetFingerprint,mode:'paper-order-intent-plan',canTrade:false,executed:false,
  intents:symbols.map(row=>({symbol:row.symbol,system:'fourteen',side:'buy',status:'proposal-only',
   referencePrice:row.open,executionDate:asOf,quantity}))};
 return {
  preflight:patch=>preflightPaperExecution(plan,{...snapshot,...patch},account),
  simulate:patch=>simulatePaperIntents(plan,{...snapshot,...patch},account)
 };
}
test('STR06 original daily prices remain readable while full-day volume cannot establish opening capacity',t=>{
 const {stocks,tradeDates,priceAdjustment,source,provider}=daily.original;
 const counts={rows:0,priceControls:0,explicitDenials:0,missingClockFills:0,laterClockFills:0,capacityDenials:0};
 for(const [i,date] of tradeDates.entries()){
  const openAt=sessions(date)[0][0],closeAt=Date.parse(date+'T15:00:00+08:00');
  const symbols=stocks.map(stock=>{
   const bar=stock.bars[i];
   assert.equal(bar.date,date);assert.equal(bar.priceBasis,'unadjusted');
   assert.equal(Date.parse(bar.knownAt),closeAt);assert.equal(Date.parse(bar.observedAt),closeAt);
   assert.ok(bar.open>0&&bar.volume>0);
   // Use the original open as the comparison price. Do not move the
   // original 15:00 availability or the cumulative daily volume to 09:30.
   return {...bar,symbol:stock.symbol,provider:stock.provider,source:stock.source,price:bar.open,complete:bar.closed};
  });
  const f=control(daily.fingerprint,date,symbols,200,{source,provider,priceAdjustment});
  const dateOnly=f.preflight(),early=f.simulate({executionAt:openAt}),late=f.simulate({executionAt:closeAt});
  const omitted=f.simulate();
  counts.rows+=symbols.length;counts.priceControls+=dateOnly.passCount;
  counts.explicitDenials+=early.blocked.length;counts.missingClockFills+=omitted.fills.length;
  counts.laterClockFills+=late.fills.length;
  counts.capacityDenials+=omitted.blocked.filter(r=>/成交量|容量/.test(r.reason)).length;
  assert.deepEqual(dateOnly.decisions.map(r=>r.estimatedPrice),symbols.map(s=>s.open));
  assert.equal(early.executed,false);assert.equal(early.canTrade,false);
 }
 t.diagnostic(JSON.stringify(counts));
 assert.deepEqual(counts,{rows:9336,priceControls:9336,explicitDenials:9336,missingClockFills:0,
  laterClockFills:0,capacityDenials:9336});
});
test('STR06 original 09:30 minute labels preserve the historical opening price and bounded lot participation',t=>{
 const {date,symbols}=minute.original;
 assert.equal(symbols.length,2);
 for(const stock of symbols){
  const first=stock.bars[0],bar=daily.original.stocks.find(s=>s.symbol===stock.symbol).bars.at(-1);
  assert.equal(first.time,'0930');assert.equal(bar.date,date);
  assert.equal(first.price,stock.qt.open);assert.equal(first.price,bar.open);
  // The label is descriptive. Neither receive time nor first-known time
  // is asserted by this minute file. Never supply one on its behalf.
  const row={symbol:stock.symbol,date,open:stock.qt.open,price:first.price,
   volume:first.cumulativeVolumeLots,volumeUnit:'lots',complete:first.price>0&&first.cumulativeVolumeLots>0};
  const capacity=Math.floor(first.cumulativeVolumeLots/10)*100;
  const simulate=q=>control(minute.fingerprint,date,[row],q).simulate();
  const inside=simulate(capacity),outside=simulate(capacity+100);
  const cents=Math.floor((Math.round(first.price*100)*10010+5000)/10000);
  const feeCents=Math.max(500,Math.floor((capacity*cents*8+5000)/10000));
  assert.equal(inside.fills.length,1);assert.equal(inside.fills[0].price,cents/100);
  assert.equal(inside.fills[0].fee,feeCents/100);
  assert.equal(inside.cash,(10000000000-capacity*cents-feeCents)/100);
  assert.equal(inside.positions[stock.symbol].sellable,0);
  assert.equal(outside.fills.length,0);assert.match(outside.blocked[0].reason,/参与率/);
  assert.equal(outside.cash,outside.initialCash);assert.equal(inside.brokerConnected,false);
  t.diagnostic(JSON.stringify({symbol:row.symbol,minuteLabel:first.time,lots:row.volume,
   simulatedShares:capacity,refusedShares:capacity+100,firstKnownAt:null,liveVerified:false}));
 }
});
test('STR06 later field-specific availability cannot be hidden by a prior price or a date-only snapshot',()=>{
 const day='2026-11-16',at=sessions(day)[0][0];
 const base={symbol:'600000',price:10,open:10,volume:1000,volumeUnit:'shares',complete:true,priceKnownAt:at};
 const simulate=patch=>control('a'.repeat(64),day,[{...base,...patch}],100).simulate();
 assert.equal(simulate({volumeKnownAt:at}).fills.length,1);
 for(const patch of [{volumeKnownAt:at+1},{quality:{volumeKnownAt:new Date(at+1).toISOString()}},
  {sourceReceipt:{quality:{priceKnownAt:at+1}}},{statusKnownAt:at+1},{limitKnownAt:at+1},
  {knownAt:at+1},{feed:{capturedAt:at+1}},{frequency:'1d',volumeKnownAt:at},
  {sourceReceipt:{frequency:'1d'}},{validUntil:at-1}]){
  const r=simulate(patch);assert.equal(r.fills.length,0,JSON.stringify(patch));
  assert.equal(r.cash,r.initialCash);assert.deepEqual(r.ledger,[]);
 }
});
