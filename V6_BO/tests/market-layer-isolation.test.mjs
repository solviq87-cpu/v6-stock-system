// These are contract counterexamples, never market acceptance receipts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const gates=require('../src/core/wb129-realtime-gates.cjs');
const baseline=gates.loadArchives();
const ten=a=>gates.evaluateTenMinuteGate(a);
const focus=a=>gates.evaluateFifteenSecondGate(a);
function sample(){
 const a=structuredClone(baseline);
 const source=a.intraday108.observations.find(r=>r.listings?.covered===r.listings?.expected&&r.base10m?.eligible===r.listings?.expected);
 const rows=Array.from({length:3},(_,i)=>{
  const r=structuredClone(source);
  const at=Date.parse('2026-12-22T09:40:00+08:00')+600000*i;
  r.snapshotVersion=String(i+1).padStart(64,'0');
  r.publishedAt=r.base10m.checkedAt=r.at=at;
  r.startedAt=at-600000;r.cadence.elapsedMs=600000;r.cadence.publicationGapMs=i?600000:null;
  r.baseInputs.complete=r.listings.expected;r.baseInputs.missingSpeed=0;
  Object.assign(r.rosterQuality,{usableTime:0,beforeReceipt:0,afterReceipt:r.base10m.eligible});
  return r;
 });
 a.intraday108.observations=rows;
 a.focusOrder.scans=[];a.publishedAge.observations=[];
 return a;
}
test('MD13: a full ten-minute round is independent of the optional 15-second diagnostics',()=>{
 const a=sample();
 assert.equal(ten(a).verdict,'通过');
 assert.deepEqual(ten(a).stillMissing,[]);
 const before=focus(a);
 for(const r of a.intraday108.observations)Object.assign(r.rosterQuality,{usableTime:r.listings.expected,afterReceipt:0});
 a.publishedAge.continuousCoverageCertified=true;
 assert.equal(ten(a).verdict,'通过');
 assert.deepEqual(focus(a).reasons,before.reasons);
 assert.equal(focus(a).verdict,'未通过');
});
test('MD13: incomplete, overdue, wrong-round or missing denominator cannot pass even with perfect instant diagnostics',()=>{
 for(const mutate of [
   r=>r.listings.covered--,r=>r.base10m.unverified++,r=>r.base10m.expired++,
   r=>r.baseInputs.missingSpeed++,r=>r.baseInputs.complete--,r=>r.baseInputs.sameRound--,
   r=>r.startedAt--,r=>r.cadence.elapsedMs++,r=>r.base10m.maxAgeMs=15000,
   r=>r.base10m.checkedAt--,r=>delete r.listings.expected,r=>r.rosterQuality.duplicate++
 ]){
  const a=sample();
  for(const r of a.intraday108.observations)Object.assign(r.rosterQuality,{usableTime:r.listings.expected,afterReceipt:0});
  a.publishedAge.continuousCoverageCertified=true;
  mutate(a.intraday108.observations[1]);
  assert.equal(ten(a).verdict,'未通过',mutate.toString());
 }
});
test('Focus: a ten-second gap and 15-second source age are inclusive and independent',()=>{
 const a=sample(),at=Date.parse('2026-12-22T10:00:00+08:00');
 for(const [gap,age,valid] of [[10000,15000,true],[10001,15000,false],[10000,15001,false],[-1,0,false],[9000,-1,false]]){
  a.intraday108.tencentWindows={sample:[at,at-age,1,1,1,1,gap]};
  assert.equal(focus(a).checks[1].met,valid);
 }
});
test('Focus cross-check: future, stale at decision, and repeated publisher are not independent live confirmation',()=>{
 const a=sample(),src=a.focusComparison.sources.filter(x=>x.status==='eligible-for-comparison');
 assert.equal(focus(a).checks[3].met,true);
 const at=Date.parse(a.focusComparison.checkedAt),original={...src[0]};
 for(const change of [{provider:src[1].provider},{receivedAt:at+1},{quoteAt:at-15001},{quoteAt:at+1},{quoteAt:null}]){
  Object.assign(src[0],original,change);
  assert.equal(focus(a).checks[3].met,false,JSON.stringify(change));
  assert.equal(ten(a).verdict,'通过');
 }
});
