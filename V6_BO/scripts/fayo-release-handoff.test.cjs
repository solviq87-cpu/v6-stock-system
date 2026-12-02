'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compare,fixed}=require('./fayo-release-handoff.cjs');
function fixture(c){
 const row=path=>({path,sha256:'a'.repeat(64),bytes:10});
 return {schemaVersion:1,scope:'exact-committed-source-review',sourceSha:c.repeat(40),treeSha:c.repeat(40),sourceVerified:true,
  versions:{compatible:true,appVersion:'v1',frontendVersion:'v1',frontendRevision:'rev1',serviceWorkerVersion:'v1'},
  files:fixed.map(row),sources:[row('V6_BO/public/nova/app.js'),row('V6_BO/public/nova/index.html')],
  artifact:{sha256:'b'.repeat(64),sizeBytes:1000,maxBytes:2097152,remainingBytes:2096152,requiredReleaseHeadroomBytes:1024}};
}
test('changed bytes with unchanged labels need review, not auto approval',()=>{
 const a=fixture('a'),b=fixture('b');b.files.find(r=>r.path.endsWith('/client.js')).sha256='c'.repeat(64);
 b.artifact.sha256='d'.repeat(64);b.artifact.sizeBytes+=10;b.artifact.remainingBytes-=10;
 const result=compare(a,b);assert.equal(result.sourceChangedWithoutLabelChange,true);assert.equal(result.artifactSizeDelta,10);assert.equal(result.reviewRequired,true);assert.equal(result.releaseApproved,false);
});
test('lockfile changes and missing or inconsistent manifests stay visible',()=>{
 const a=fixture('a'),b=fixture('b');b.files.find(r=>r.path==='V6_WEB/package-lock.json').sha256='c'.repeat(64);
 assert.deepEqual(compare(a,b).locksChanged,['V6_WEB/package-lock.json']);
 b.files.pop();assert.throws(()=>compare(a,b),/incomplete/);
});
test('reject inconsistent capacity, duplicate source or traversal',()=>{
 for(const change of [r=>{r.artifact.remainingBytes++;},r=>{r.sources.push({...r.sources[0],sha256:'c'.repeat(64)});},r=>{r.sources.push({path:'V6_BO/../private',sha256:'d'.repeat(64),bytes:1});}]){
  const a=fixture('a'),b=fixture('b');change(b);assert.throws(()=>compare(a,b));
 }
});
