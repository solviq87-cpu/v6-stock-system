'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
test('real checkout engineering inventory emits exact revision-bound evidence',t=>{
 const root=path.resolve(__dirname,'../..');
 const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const child=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',['scripts/audit-engineering-inventory.py','--ref',revision],
  {cwd:root,encoding:'utf8',timeout:90000,maxBuffer:32*1024*1024});
 assert.ifError(child.error);assert.equal(child.status,0,child.stderr);
 const r=JSON.parse(child.stdout);
 assert.equal(r.revision,revision);
 assert.equal(r.tree,execFileSync('git',['rev-parse',revision+'^{tree}'],{cwd:root,encoding:'utf8'}).trim());
 assert.ok(r.sourceFileCount>100);
 assert.ok(r.npm.some(x=>x.path==='V6_BO/package.json'));
 assert.ok(r.pythonRequirements.some(x=>x.path==='V6_BO/tools/requirements-models.txt'));
 assert.ok(r.literalTestReferences.some(x=>x.target==='V6_BO/src/core/quote-observation-view.js'&&x.tests.includes('V6_BO/tests/quote-observation-view.test.js')));
 assert.deepEqual(r.sourceUsageReview.map(x=>x.path),r.noLiteralIncomingCandidates);
 assert.equal(Object.values(r.sourceUsageReviewSummary).reduce((a,b)=>a+b,0),r.noLiteralIncomingCandidates.length);
 assert.equal(r.sourceRemovalAuthorized,false);
 assert.ok(r.sourceUsageReview.every(x=>x.unreachableProven===false&&x.removeAuthorized===false));
 t.diagnostic(JSON.stringify({revision:r.revision,tree:r.tree,tracked:r.trackedEntries,scanned:r.scannedTextCount,
  exactDuplicateGroups:r.exactDuplicateSources.length,sameNameGroups:r.sameNamedFunctions.length,
  directTestTargets:r.literalTestReferences.length,reviewCandidates:r.noLiteralIncomingCandidates.length,usageReview:r.sourceUsageReviewSummary,
  incomplete:r.notScannedOrUninterpreted,npm:r.npm.map(x=>({path:x.path,status:x.status,locked:x.lockedPackageCount,
  invalidIntegrity:x.missingIntegrity,weakIntegrity:x.weakIntegrity,missingLicense:x.missingLicenseMetadata})),
  python:r.pythonRequirements.map(x=>({path:x.path,declarations:x.declarations.length})),
  modelCandidates:r.candidateModelArtifacts.length}));
});
