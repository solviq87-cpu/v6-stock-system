'use strict';
// Replay request order only. Never submit market requests or publish the historical rows.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {tencentBlockOrder}=require('../em');
const {readRoster}=require('../src/server/exchange-roster');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const {baseQuoteEligibility}=require('../src/core/quote-observation-view');
const [root,snapshot,report,nextSnapshot,out]=process.argv.slice(2);
const bytes=fs.readFileSync(snapshot),raw=JSON.parse(bytes);
assert.equal(snapshotVersionOf(raw),raw.snapshotVersion);
const r=JSON.parse(fs.readFileSync(report));
const a=r.observations.find(x=>x.snapshotVersion===raw.snapshotVersion);
assert.ok(r.live&&a.market.trading&&a.market.openDay&&a.captureSession.status==='continuous');
assert.equal(a.stockSnapshotAt,raw.at);
const roster=readRoster(root,a.listings.day);
assert.ok(roster?.identity.verifiedMembership);
assert.equal(roster.sha256,a.rosterSha256);
assert.equal(roster.receivedAt,a.listings.receivedAt);
const codes=[...roster.codes].sort(),priorCovered=new Set(raw.rows.map(x=>x.code));
assert.equal(codes.length,a.listings.expected);
assert.equal(priorCovered.size,a.listings.covered);
assert.equal(raw.rows.length,priorCovered.size);
assert.equal(codes.length-priorCovered.size,a.listings.missing);
assert.ok(raw.rows.every(q=>roster.codes.has(q.code)&&q.receivedAt>=a.startedAt&&q.receivedAt<=raw.at));
assert.equal(raw.rows.filter(q=>baseQuoteEligibility(q,a.publishedAt).eligible).length,a.base10m.eligible);
const prefix=raw.rows.length;
const start=codes.findIndex(c=>priorCovered.has(c));
assert.ok(start>=0&&codes.slice(start,start+prefix).every(c=>priorCovered.has(c)));
const offset=(start+600)%codes.length;
function project(prior){
 const order=tencentBlockOrder(codes,{incremental:true,priorCovered:prior,offset});
 assert.equal(order.length,codes.length);
 assert.deepEqual(new Set(order),roster.codes);
 const missedFirst=order.slice(0,prefix).filter(c=>!priorCovered.has(c)).length;
 return {missedFirst,repeatedFirst:prefix-missedFirst,blocks:Math.ceil(order.length/600)};
}
const nextBytes=fs.readFileSync(nextSnapshot),next=JSON.parse(nextBytes);
const b=r.observations.find(x=>x.snapshotVersion===next.snapshotVersion);
assert.ok(b?.market.trading&&b.market.openDay&&b.captureSession.status==='continuous');
assert.equal(snapshotVersionOf(next),b.snapshotVersion);
assert.equal(next.at,b.stockSnapshotAt);
assert.equal(b.rosterSha256,roster.sha256);
assert.equal(b.listings.receivedAt,roster.receivedAt);
assert.equal(b.cadence.publicationGapMs,b.publishedAt-a.publishedAt);
assert.ok(b.startedAt>a.publishedAt&&next.rows.every(q=>q.receivedAt>=b.startedAt&&q.receivedAt<=next.at));
const observed=new Set(next.rows.map(q=>q.code));
assert.equal(observed.size,prefix);
assert.deepEqual(observed,new Set(tencentBlockOrder(codes,{incremental:true,offset}).slice(0,prefix)));
const overlap=[...observed].filter(c=>priorCovered.has(c)).length;
const original=project(null),adjusted=project(priorCovered);
assert.equal(original.repeatedFirst,overlap);
assert.equal(original.blocks,adjusted.blocks);
assert.equal(adjusted.missedFirst,Math.min(prefix,a.listings.missing));
fs.writeFileSync(out,JSON.stringify({
 scope:'同名册请求顺序离线对照。保持实收前缀长度，未指定重点股，不代表下一轮实收或核价。',
 observedNext:{rawSha256:createHash('sha256').update(nextBytes).digest('hex'),receipt:b,overlap},
 rawSha256:createHash('sha256').update(bytes).digest('hex'),receipt:a,firstCoveredIndex:start,offset,prefix,original,adjusted
},null,2)+'\n',{flag:'wx'});
console.log({prefix,original,adjusted});
