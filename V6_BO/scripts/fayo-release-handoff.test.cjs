'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compare,fixed,runtimeRootConfigPaths}=require('./fayo-release-handoff.cjs');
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

test('a changed committed tree cannot silently pass because the original fixed files are unchanged',()=>{
 const a=fixture('a'),b=fixture('b'),r=compare(a,b);
 assert.equal(r.changes.length,0);assert.equal(r.sourceTreeChanged,true);
 assert.equal(r.treeChangeOutsideObservedFiles,true);assert.equal(r.sourceChangedWithoutLabelChange,true);
 assert.equal(r.reviewRequired,true);assert.equal(r.releaseApproved,false);
 b.treeSha=a.treeSha;
 assert.equal(compare(a,b).reviewRequired,false);
});
test('root modules and tracked configuration supplement review without private runtime state',()=>{
 const row=(name,mode='100644')=>mode+' blob '+'a'.repeat(40)+'\tV6_BO/'+name+'\0';
 const raw=['server.js','analysis.js','myrules.js','_shortline.js','config/data-source-registry-2026.json',
 'config/research/rules.json','config/intelligence-skills.json','config.json','access.json','data/secret.js',
 'config/private/access.json','config/.workbuddy/private.json','config/durable/ledger.json','src/other.js','docs/notes.md'].map(x=>row(x)).join('');
 assert.deepEqual(runtimeRootConfigPaths(raw),['V6_BO/_shortline.js','V6_BO/analysis.js','V6_BO/config/data-source-registry-2026.json',
 'V6_BO/config/intelligence-skills.json','V6_BO/config/research/rules.json','V6_BO/myrules.js','V6_BO/server.js']);
 assert.throws(()=>runtimeRootConfigPaths(row('config/unsafe.json','120000')),/invalid-runtime-source-entry/);
 assert.throws(()=>runtimeRootConfigPaths(row('config/../unsafe.json')),/invalid-runtime-source-entry/);
 assert.throws(()=>runtimeRootConfigPaths(row('analysis.js')+row('analysis.js')),/invalid-runtime-source-entry/);
});
test('root configuration changes are visible in supplemental handoff comparisons',()=>{
 const a=fixture('a'),b=fixture('b'),name='V6_BO/config/intelligence-skills.json';
 for(const v of [a,b])v.runtimeReviewScope='tracked-root-js-and-versioned-config-json';
 a.files.push({path:name,sha256:'a'.repeat(64),bytes:10});
 b.files.push({path:name,sha256:'b'.repeat(64),bytes:11});
 const r=compare(a,b);
 assert.equal(r.runtimeReviewScopeComparable,true);assert.equal(r.reviewRequired,true);
 assert.equal(r.changes.length,1);assert.equal(r.changes[0].path,name);
 delete a.runtimeReviewScope;assert.equal(compare(a,b).runtimeReviewScopeComparable,false);
});
