'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateUpload,validateLedgerUpload}=require('../src/strategy/research-upload-validator');
const {ledgerBacktest}=require('../src/strategy/position-ledger-backtest');
const {ledgerBacktest:v2}=require('../src/strategy/research-v2-position-ledger-backtest');
const {walkForward,legacyWalkForward}=require('../src/strategy/walk-forward-backtest');
const {adaptMemoryResearch}=require('../src/strategy/cached-kline-adapter');
const {snapshotInputs}=require('../src/server/research-disk-operations');

const now=Date.parse('2026-12-20T00:00:00Z'),symbol='600519';
function sample(){
 const bars=[];
 for(let t=Date.parse('2026-11-02T00:00:00Z');bars.length<32;t+=86400000){
  if([0,6].includes(new Date(t).getUTCDay()))continue;
  const date=new Date(t).toISOString().slice(0,10);
  bars.push({date,open:10,high:11,low:9,close:10,volume:1000,isST:false,suspended:false,tradable:true,
   statusKnownAt:Date.parse(date+'T09:30:00+08:00'),knownAt:Date.parse(date+'T15:10:00+08:00')});
 }
 return {strictHistoricalStatus:true,tradingDates:bars.map(b=>b.date),priceBasis:'unadjusted',
   stocks:[{symbol,market:'main',bars,feed:{source:'imported',timestamp:bars.at(-1).knownAt}}]};
}
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality','provenance','provenance.quality'];
function declare(obj,layer,patch){
 for(const k of layer.split('.').filter(Boolean))obj=obj[k]??={};
 Object.assign(obj,patch);
}
function check(b,expected){
 const saved=structuredClone(b);
 for(const validate of [validateUpload,validateLedgerUpload]){
  const error=validate(b,{now});
  if(expected)assert.equal(error,null);else assert.match(error,/日线|K线/);
 }
 assert.deepEqual(b,saved);
}

test('FN103/104: data receipt withdrawal, contradictory clocks and restoration on an earlier bar and the series',()=>{
 for(const scope of ['stock','bar'])for(const layer of layers){
  const b=sample(),s=b.stocks[0],row=scope==='stock'?s:s.bars[26];
  const cutoff=scope==='stock'?s.feed.timestamp:row.knownAt;
  declare(row,layer,{publishedAt:cutoff,receivedAt:cutoff,withdrawn:false});
  check(b,true);
  for(const patch of [{withdrawn:true},{revoked:true},{withdrawnAt:cutoff},{status:'retracted'},
   {conflict:true},{sourceConflict:true},{usable:false},{complete:false},{invalidated:true},
   {publishedAt:cutoff+1},{receivedAt:cutoff+1},{availableAt:cutoff+1},{receivedAt:s.feed.timestamp+1},{firstKnownAt:s.feed.timestamp+1},
   {availableAt:s.feed.timestamp+1},{capturedAt:'invalid'},{revisedAt:s.feed.timestamp+1}]){
   const copy=structuredClone(b),stock=copy.stocks[0];
   declare(scope==='stock'?stock:stock.bars[26],layer,patch);
   check(copy,false);
  }
  check(b,true);
 }
});
test('STR08: no receipt can backdate a price or hide an invalid source from the replay engines',()=>{
 for(const run of [ledgerBacktest,v2,walkForward,legacyWalkForward]){
  const b=sample();
  assert.ok(run(b).equity.length);
  for(const patch of [{withdrawn:true},{receivedAt:b.stocks[0].feed.timestamp+1},
   {sourceReceipt:{quality:{revoked:true}}},{publishedAt:b.stocks[0].bars[26].knownAt+1}]){
   const bad=structuredClone(b);Object.assign(bad.stocks[0].bars[26],patch);
   assert.throws(()=>run(bad),/日线|K线/);
  }
  const bad=structuredClone(b);bad.stocks[0].feed.quality={revoked:true};
  assert.throws(()=>run(bad),/日线|K线/);
  const outside=structuredClone(b);outside.stocks[0].bars.at(-1).withdrawn=true;
  assert.ok(run({...outside,end:28}).equity.length,'a bar beyond the requested window is not consumed');
 }
});
test('FN106/109: inspect cache envelopes before selecting export fields and ledger projections',()=>{
 for(const layer of layers){
  const stock=sample().stocks[0],stamp=stock.feed.timestamp;
  const k={src:'tx',code:symbol,receivedAt:stamp,adjust:'unadjusted',rows:stock.bars};
  const snap=value=>snapshotInputs([symbol],new Map([[symbol,value]]),new Map([[symbol,now]]))[0];
  const read=(value,ledger)=>adaptMemoryResearch(symbol,value,{now:stamp+100,cachedAt:now,ledger}).stock;
  declare(k,layer,{publishedAt:stamp});
  assert.ok(snap(k).snapshot);assert.ok(read(k,true));assert.ok(read(k,false));
  for(const patch of [{revoked:true},{publishedAt:stamp+1},{availableAt:stamp+1},{valid:false}]){
   const next=structuredClone(k);declare(next,layer,patch);
   assert.equal(snap(next).invalid,true);
   assert.equal(read(next,false),null);assert.equal(read(next,true),null);
  }
 }
});
test('historical status, factor publication and simulated research keep their separate contracts',()=>{
 const b=sample(),s=b.stocks[0],bar=s.bars[26];
 bar.tradable=false;bar.suspended=true;bar.volume=0;
 check(b,true);
 s.feed.source='simulated';
 assert.equal(validateUpload(b,{now}),null);
 bar.sourceReceipt={quality:{withdrawn:true}};
 assert.match(validateUpload(b,{now}),/K线|日线/);
});

test('only the original receipt sets the cutoff, independent of the cache access clock',()=>{
 const b=sample(),bar=b.stocks[0].bars[26],t=bar.knownAt;
 bar.priceKnownAt=t;delete bar.knownAt;
 bar.sourceReceipt={quality:{publishedAt:new Date(t).toISOString()}};
 check(b,true);
 bar.sourceReceipt.quality.publishedAt=new Date(t+1).toISOString();
 check(b,false);
 bar.sourceReceipt.quality.publishedAt=t;
 bar.feed={timestamp:t+1};
 check(b,false);
 delete bar.feed;
 b.sourceReceipt={quality:{revoked:true}};
 check(b,false);
});
