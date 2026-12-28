'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const fixture=require.resolve('./auction-resonance-read-isolation.test.js');
const text=fs.readFileSync(fixture,'utf8');
// Execute the same real scanner and existing clock harness, with unchanged
// permissions, and add raw receipt mutations before, during and after a scan.
const {engine,attachOpeningReceipts,now}=new Function('require','__dirname',
 text.slice(0,text.indexOf("test('viewer GET"))+'return {engine,attachOpeningReceipts,now};')(createRequire(fixture),path.dirname(fixture));
function setup(){
 const x=engine();attachOpeningReceipts(x.S);return x;
}
const byCode=(r,code='000001')=>r.items.find(row=>row.code===code);
function sectorOnly(d){
 const row=byCode(d);
 assert.equal(row.auctionInputStatus,'sector-only');assert.equal(row.openingEvidence,null);
 assert.equal(row.auctionPct,null);assert.equal(row.auctionQuoteAt,null);
 assert.equal(row.reasons.some(r=>r.includes('竞价')),false);
 assert.equal(byCode(d,'000002').openingEvidence.price,10.3);
}
test('FD205 invalid original opening rows cannot affect an independently qualifying sector fallback',async()=>{
 for(const change of [
   a=>a[0].withdrawn=true,a=>a[0].fourteenAuctionEvidence.revoked=true,
   a=>a[0].quality={sourceConflict:true},a=>a[0].fourteenAuctionEvidence.feed={withdrawn:true},
   a=>a[0].fourteenAuctionEvidence.amount++,a=>a[0].symbol='000002',
   a=>a[0].fourteenAuctionEvidence.amountStatus='estimated',
   a=>a.push({...a[0],score:145}),a=>a[0].amountConflict=true]){
  const {S,events,scan}=setup();change(S.auction.strong);
  const d=await scan({board:'all',force:true});sectorOnly(d);
  assert.equal(events.logged,0);assert.equal(events.pushed,0);
 }
});
test('FD205 stale or ambiguous opening cannot independently carry a weak stock into the list',async()=>{
 for(const change of [a=>a[0].withdrawn=true,a=>a.push({...a[0]})]){
  const {S,scan}=setup();S.stocks[0].pct=1;change(S.auction.strong);
  const d=await scan({force:true});
  assert.equal(byCode(d),undefined);assert.equal(d.count,1);assert.equal(d.screening.unjudged,1);
 }
});
test('FD205 receipt must precede explicit auction capture, and a mutable cached opening can be withdrawn',async()=>{
 const {S,scan}=setup();
 assert.equal(byCode(await scan({force:true})).openingEvidence.price,10.2);
 S.auction.strong[0].fourteenAuctionEvidence.withdrawn=true;
 sectorOnly(await scan());
 const x=setup();x.S.stocksAt=now;
 Object.assign(x.S.auction,{publishedAt:now,signalObservedAt:now-500,time:'09:25:44'});
 const result=await x.scan({force:true});
 assert.equal(result.items.some(row=>row.openingEvidence),false);
});
test('FD205 in-place opening changes during K-line enrichment cannot commit a prior score',async()=>{
 const {S,scan,events}=setup();
 events.onRead=()=>{S.auction.strong[0].fourteenAuctionEvidence.withdrawn=true;};
 const r=await scan({force:true,internal:true});
 assert.equal(r.status,'computing');assert.equal(r.count,null);
 assert.equal(events.smoothWrites,0);assert.equal(events.logged,0);assert.equal(events.pushed,0);
});
