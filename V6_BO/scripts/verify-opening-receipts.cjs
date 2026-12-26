'use strict';
// Negative replay only. The post-close limit pool never supplies a pre-open clock.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {atLockedLimit}=require('../src/strategy/historical-session');
function read(file){
 const raw=fs.readFileSync(file);
 return {hash:createHash('sha256').update(raw).digest('hex'),data:JSON.parse(raw)};
}
const [quotes,pools]=process.argv.slice(2).map(read);
const pool=pools.data.limitPools.broken,day=pool.tradeDate;
assert.equal(quotes.data.summary.date,day);
assert.equal(pool.complete,true);
assert.equal(pool.records.length,pool.totalCount);
assert.equal(pool.firstObservedAt,pool.retrievedAt);
assert.ok(pool.firstObservedAt>Date.parse(day+'T15:00:00+08:00'));
const rows=new Map(quotes.data.snapshot.stocks.map(q=>[q.code,q]));
const blocked=[],atUpper=[];
for(const r of pool.records){
 const q=rows.get(r.symbol);
 assert.equal(q.tradeDate,day);
 assert.equal(q.priceBasis,'unadjusted');
 assert.equal(q.quoteSource,'tencent');
 assert.equal(q.high,r.limitUpPrice);
 assert.ok(q.open>0&&q.open<=r.limitUpPrice);
 if(q.open===r.limitUpPrice)atUpper.push(q.code);
 const bar={code:q.code,date:day,open:q.open,priceBasis:q.priceBasis,
  limitUpPrice:r.limitUpPrice,limitKnownAt:pool.firstObservedAt};
 for(const side of ['buy','sell']){
  const result=atLockedLimit(bar,null,{symbol:q.code},side);
  assert.equal(result.blocked,true);
  assert.match(result.reason,/开盘时不可知/);
 }
 blocked.push(q.code);
}
assert.equal(new Set(blocked).size,pool.totalCount);
console.log(JSON.stringify({day,quotesHash:quotes.hash,poolHash:pools.hash,rawHash:pool.rawHash,
 limitKnownAt:pool.firstObservedAt,blockedBothSides:blocked.sort(),atUpper:atUpper.sort(),
 scope:'post-close-evidence-only',ordersPlaced:0},null,2));
