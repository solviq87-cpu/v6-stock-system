'use strict';
// Replay saved public snapshots at the measured publication clock. Never
// backdate the live server or copy raw market payloads into the ledger.
// node scripts/verify-focus-publication.cjs REPORT ROSTER SNAPSHOT... > receipt.json
const fs=require('node:fs'),assert=require('node:assert/strict');
const sha=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const {quoteUseEligibility,baseQuoteEligibility}=require('../src/core/quote-observation-view');
const [reportFile,rosterFile,...files]=process.argv.slice(2);
const raw=fs.readFileSync(reportFile),d=JSON.parse(raw);
const rosterBytes=fs.readFileSync(rosterFile),roster=JSON.parse(rosterBytes);
assert.ok(d.live&&!d.partial&&d.end>d.start&&files.length);
const scans=d.observations.filter(o=>o.stockSnapshotAt);
assert.equal(files.length,scans.length);
const snapshots=new Map();
for(const file of files){
 const bytes=fs.readFileSync(file),snapshot=JSON.parse(bytes);
 assert.equal(snapshotVersionOf(snapshot),snapshot.snapshotVersion);
 snapshots.set(snapshot.snapshotVersion,{snapshot,digest:sha(bytes)});
}
assert.equal(snapshots.size,files.length);
for(const scan of scans){
 const {snapshot,digest}=snapshots.get(scan.snapshotVersion);
 snapshots.delete(scan.snapshotVersion);
 const at=scan.publishedAt;
 assert.equal(snapshot.at,scan.stockSnapshotAt);
 assert.equal(scan.rosterSha256,sha(rosterBytes));
 assert.equal(scan.listings.day,roster.day);
 assert.ok(scan.startedAt<=snapshot.at&&d.start<=snapshot.at&&snapshot.at<=at&&at<=scan.at&&scan.at<=d.end);
 const rows=snapshot.rows,counts=new Map();
 assert.deepEqual(rows.map(x=>x.code).sort(),Object.keys(roster.securities).sort());
 let expired=0,screened=0,recent=0,revoked=0,late=0,missingSpeed=0;
 for(const row of rows){
  assert.equal(row.tradeDate,roster.day);
  assert.ok(row.quoteAt<=row.receivedAt&&row.receivedAt<=snapshot.at);
  counts.set(row.quoteSource,(counts.get(row.quoteSource)||0)+1);
  const decision=quoteUseEligibility(row,at);
  if(baseQuoteEligibility(row,at).screeningEligible)screened++;
  if(row.receivedAt-row.quoteAt>15000)late++;
  if(row.speed==null)missingSpeed++;
  if(at-row.quoteAt>15000){
   assert.equal(decision.canTrade,false);
   assert.equal(decision.canNotify,false);
   expired++;
   if(row.canTrade||row.canNotify){
    assert.ok(snapshot.at-row.quoteAt<=15000);
    revoked++;
   }
  }else if(decision.canNotify)recent++;
 }
 assert.equal(screened,scan.base10m.eligible);
 assert.equal(missingSpeed,scan.baseInputs.missingSpeed);
 assert.equal(late,scan.rosterQuality.beforeReceipt);
 assert.equal(expired-late,scan.rosterQuality.afterReceipt);
 assert.equal(rows.length-expired,scan.rosterQuality.usableTime);
 Object.assign(scan,{snapshotFileSHA256:digest,sourceCounts:Object.fromEntries(counts),
  replay:{expired,screened,recent,revoked,expiredGranted:0}});
}
// Windows overlap. Retain each sample independently, never sum them.
const windows=d.focusSamples.map(({at,providers})=>({at,providers:Object.fromEntries(
 Object.entries(providers).map(([provider,p])=>{
  const {timing,...quality}=p;
  return [provider,{...quality,gap:timing.receivedGapMs,advanced:timing.advancedReceived5To10,
   over10:timing.receivedOver10,sourceRepeated:timing.sourceRepeated,delay:timing.receiveDelayMs}];
 }))}));
const fields=['start','end','session','live','batchScreens','poolGaps','focusOverruns','emptyPairedWindow',
 'errors','storageChanges','unverified','readTimings','focusScreens'];
const selected=Object.fromEntries(fields.map(k=>[k,d[k]]));
console.log(JSON.stringify({...selected,rawSHA256:sha(raw),scans,windows},null,2));
