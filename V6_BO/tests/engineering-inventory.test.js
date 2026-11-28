'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync, spawnSync} = require('node:child_process');
const script = path.resolve(__dirname, '../../scripts/audit-engineering-inventory.py');
function fixture(t, files){
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-engineering-inventory-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git', args, {cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  function write(rel,content){const target=path.join(root,rel);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content);}
  git('init','-q');write('scripts/audit-engineering-inventory.py',fs.readFileSync(script));
  for(const [rel,content] of Object.entries(files))write(rel,content);
  function commit(){git('add','-A');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-qm','fixture');return git('rev-parse','HEAD');}
  const head=commit();
  function run(ref=head){return spawnSync(process.env.V6_NATIVE_PYTHON||'python3',['scripts/audit-engineering-inventory.py','--ref',ref],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});}
  function report(ref=head){const r=run(ref);assert.ifError(r.error);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);}
  return {root,head,write,commit,run,report};
}
const j=value=>JSON.stringify(value);
test('inventory binds to a committed tree and ignores dirty files and later commits',t=>{
  const f=fixture(t,{'V6_BO/src/app.js':'fetch("https://public.example/path?key=PRIVATE_FIXTURE");'});
  f.write('V6_BO/src/app.js','fetch("https://dirty.example");');
  const first=f.report();assert.equal(first.revision,f.head);assert.ok(first.literalHttpHosts.some(x=>x.host==='public.example'));
  assert.ok(!first.literalHttpHosts.some(x=>x.host==='dirty.example'));assert.doesNotMatch(JSON.stringify(first),/PRIVATE_FIXTURE/);
  const later=f.commit();assert.notEqual(later,f.head);assert.deepEqual(f.report(),first);
  assert.ok(f.report(later).literalHttpHosts.some(x=>x.host==='dirty.example'));assert.notEqual(f.run('--all').status,0);
});
test('duplicate candidates and static relative references are reported without code deletion',t=>{
  const body='// '+ 'same source '.repeat(15)+'\nmodule.exports=1;';
  const f=fixture(t,{'V6_BO/src/shared.js':body,'V6_WEB/src/shared.js':body,'V6_BO/src/app.js':'const x=require("./shared"); const y=require("./absent");','V6_BO/tests/duplicate.test.js':body,'docs/historical.js':body});
  const r=f.report();assert.deepEqual(r.exactDuplicateSources.find(x=>x.paths.includes('V6_BO/src/shared.js')).paths,['V6_BO/src/shared.js','V6_WEB/src/shared.js']);
  assert.deepEqual(r.literalRelativeJsReferences.find(x=>x.target==='V6_BO/src/shared.js').consumers,['V6_BO/src/app.js']);
  assert.equal(r.unresolvedOrAmbiguousLiteralReferences.find(x=>x.path==='V6_BO/src/app.js').count,1);
  assert.ok(r.sameBasenameReview.some(x=>x.name==='shared.js'));assert.ok(r.limitations.some(x=>x.includes('unreachable-code')));
});
test('npm inventory distinguishes locked metadata, install scripts, missing integrity and mismatches',t=>{
  const f=fixture(t,{'V6_BO/package.json':j({dependencies:{good:'1.0.0',bad:'^2.0.0'}}),'V6_BO/package-lock.json':j({lockfileVersion:3,packages:{'':{dependencies:{good:'1.0.0',bad:'^1.0.0'}},'node_modules/good':{version:'1.0.0',integrity:'sha512-'+Buffer.alloc(64).toString('base64'),resolved:'https://registry.npmjs.org/good/-/good-1.0.0.tgz',license:'MIT'},'node_modules/bad':{version:'1.0.0',resolved:'https://user:SECRET_FIXTURE@private.example/pkg?token=SECRET_QUERY',hasInstallScript:true}}}),'V6_WEB/package.json':j({devDependencies:{typescript:'5.9.3'}})});
  const r=f.report();const bo=r.npm.find(x=>x.path==='V6_BO/package.json');assert.equal(bo.status,'review-required');assert.deepEqual(bo.rootDeclarationMismatch,['dependencies']);assert.deepEqual(bo.missingIntegrity,['node_modules/bad']);assert.deepEqual(bo.installScriptPackages,['node_modules/bad']);assert.deepEqual(bo.nonRegistryOrUnverifiedSource,['node_modules/bad']);assert.deepEqual(bo.missingLicenseMetadata,['node_modules/bad']);
  assert.equal(r.npm.find(x=>x.path==='V6_WEB/package.json').status,'missing-lock');assert.doesNotMatch(JSON.stringify(r),/SECRET_FIXTURE|SECRET_QUERY/);
});
test('Python requirements report exact/range, conditional markers, includes and unresolved review without executing',t=>{
  const f=fixture(t,{'V6_BO/tools/requirements-models.txt':'scikit-learn==1.8.0\n-r requirements-extra.txt\n-c missing.txt\n','V6_BO/tools/requirements-extra.txt':'numpy>=1.26; python_version >= "3.11"\nprivate @ https://user:TOKEN@private.example/pkg\n--extra-index-url https://private.example/simple\n','V6_BO/tools/models/fake.onnx':Buffer.from([1,2,3])});
  const r=f.report();const model=r.pythonRequirements.find(x=>x.path.endsWith('requirements-models.txt'));assert.equal(model.declarations[0].kind,'exact');assert.equal(model.declarations[1].available,true);assert.equal(model.declarations[2].available,false);assert.equal(model.transitiveLockVerified,false);assert.equal(model.installedArtifactsVerified,false);
  const extra=r.pythonRequirements.find(x=>x.path.endsWith('requirements-extra.txt'));assert.equal(extra.declarations[0].kind,'range-or-unpinned');assert.equal(extra.declarations[0].conditional,true);assert.equal(extra.declarations[1].kind,'manual-review');assert.equal(extra.declarations[2].kind,'manual-review');assert.equal(r.candidateModelArtifacts.length,1);assert.doesNotMatch(JSON.stringify(r),/TOKEN/);
});
test('invalid text and oversized input are visible evidence gaps, not silent coverage',t=>{
  const f=fixture(t,{'V6_BO/src/invalid.js':Buffer.from([255,254]),'V6_BO/src/large.js':Buffer.alloc(2*1024*1024+1,97),'V6_BO/package.json':'{broken'});
  const gaps=f.report().notScannedOrUninterpreted;assert.ok(gaps.some(x=>x.path==='V6_BO/src/invalid.js'&&x.reason==='non-utf8'));assert.ok(gaps.some(x=>x.path==='V6_BO/src/large.js'&&x.reason==='scan-size-limit'));assert.ok(gaps.some(x=>x.path==='V6_BO/package.json'&&x.reason==='manifest-not-safely-interpreted'));
});

test('valid-looking short SRI and SHA1-only metadata remain review findings',t=>{
  const f=fixture(t,{'V6_BO/package.json':j({dependencies:{short:'1.0.0',weak:'1.0.0'}}),
    'V6_BO/package-lock.json':j({lockfileVersion:3,packages:{'':{dependencies:{short:'1.0.0',weak:'1.0.0'}},
    'node_modules/short':{version:'1.0.0',license:'MIT',resolved:'https://registry.npmjs.org/short/-/short-1.0.0.tgz',integrity:'sha512-YQ=='},
    'node_modules/weak':{version:'1.0.0',license:'MIT',resolved:'https://registry.npmjs.org/weak/-/weak-1.0.0.tgz',integrity:'sha1-'+Buffer.alloc(20).toString('base64')}}})});
  const r=f.report().npm[0];
  assert.deepEqual(r.missingIntegrity,['node_modules/short']);
  assert.deepEqual(r.weakIntegrity,['node_modules/weak']);
  assert.equal(r.status,'review-required');
  assert.equal(r.lockedPackages.find(x=>x.name==='node_modules/weak').license,'MIT');
});
test('test consumers and duplicate symbol leads do not imply runtime hosts or dead code',t=>{
  const f=fixture(t,{'V6_BO/src/a.js':'function sharedCalculation(){return 1;}','V6_BO/src/b.js':'function sharedCalculation(){return 2;}',
    'V6_BO/tests/a.test.js':'require("../src/a"); fetch("https://test-fixture.example/api");'});
  const r=f.report();
  assert.deepEqual(r.literalTestReferences.find(x=>x.target==='V6_BO/src/a.js').tests,['V6_BO/tests/a.test.js']);
  assert.ok(!r.literalHttpHosts.some(x=>x.host==='test-fixture.example'));
  assert.deepEqual(r.sameNamedFunctions.find(x=>x.name==='sharedCalculation').paths,['V6_BO/src/a.js','V6_BO/src/b.js']);
  assert.ok(r.noLiteralIncomingCandidates.includes('V6_BO/src/b.js'));
  assert.ok(r.limitations.some(x=>x.includes('unreachable-code')));
});


test('root supply-chain manifests, shell and CSS dependencies are included in inventory',t=>{
  const f=fixture(t,{'package.json':j({dependencies:{local:'1.0.0'}}),
    'package-lock.json':j({lockfileVersion:3,packages:{'':{dependencies:{local:'1.0.0'}},'node_modules/local':{version:'1.0.0',license:'MIT',resolved:'https://registry.npmjs.org/local/-/local-1.0.0.tgz',integrity:'sha512-'+Buffer.alloc(64).toString('base64')}}}),
    'requirements.txt':'numpy==1.0.0\n-r constraints.txt\n','constraints.txt':'scipy==1.0.0\n',
    'uv.lock':'[[package]]\nname = "numpy"\n','Dockerfile':'FROM local/base\n',
    'V6_BO/public/site.css':'body { background: url(https://asset.example/image.png); }',
    'V6_BO/tools/check.bash':'curl https://source.example/status'});
  const r=f.report(); const root=r.npm.find(x=>x.path==='package.json');
  assert.equal(root.lockPath,'package-lock.json');
  assert.equal(root.status,'lock-metadata-consistent');
  assert.ok(r.pythonRequirements.find(x=>x.path==='requirements.txt').declarations[1].available);
  assert.ok(r.otherManifestsManualReview.includes('uv.lock'));
  assert.ok(r.literalHttpHosts.some(x=>x.host==='asset.example'));
  assert.ok(r.literalHttpHosts.some(x=>x.host==='source.example'));
});
test('Python tests and colocated JS test files do not inflate runtime candidates or hosts',t=>{
  const f=fixture(t,{'V6_BO/src/app.js':'module.exports=1;',
    'V6_BO/src/app.spec.js':'require("./app"); fetch("https://spec.example/status");',
    'V6_BO/src/__tests__/app.js':'require("../app"); fetch("https://suite.example/status");',
    'V6_BO/tools/test_provider.py':'url="https://pyfixture.example/data"\n',
    'streamlit_readonly/tests/provider.py':'url="https://pysuite.example/data"\n',
    'V6_BO/tools/provider.py':'url="https://actual.example/data"\n'});
  const r=f.report();
  assert.ok(r.literalHttpHosts.some(x=>x.host==='actual.example'));
  assert.ok(!r.literalHttpHosts.some(x=>['spec.example','suite.example','pyfixture.example','pysuite.example'].includes(x.host)));
  assert.deepEqual(r.literalTestReferences.find(x=>x.target==='V6_BO/src/app.js').tests,
    ['V6_BO/src/__tests__/app.js','V6_BO/src/app.spec.js']);
  assert.ok(!r.noLiteralIncomingCandidates.some(p=>p.endsWith('app.spec.js')||p.endsWith('test_provider.py')));
});

test('usage review distinguishes path mentions, ambiguous references, independent entries and unresolved sources',t=>{
  const f=fixture(t,{
    'V6_BO/scripts/start.js':'module.exports=1;',
    'V6_BO/scripts/review.py':"if __name__ == '__main__': pass\n",
    'V6_BO/public/chart.js':'console.log(1);',
    'V6_BO/public/index.html':'<script src="/chart.js"></script>',
    'V6_BO/src/shared.js':'module.exports=1;',
    'V6_WEB/src/shared.js':'module.exports=2;',
    'V6_BO/package.json':j({scripts:{test:'node shared.js'}}),
    '.github/workflows/test.yml':'run: node V6_BO/scripts/start.js',
    'V6_BO/src/orphan.js':'module.exports=1;',
    'V6_BO/src/_old.js':'module.exports=2;',
    'V6_BO/src/unread.js':Buffer.from([255,254]),
    'V6_BO/src/self.js':'// self.js'
  });
  const r=f.report(), by=Object.fromEntries(r.sourceUsageReview.map(row=>[row.path,row]));
  assert.equal(by['V6_BO/scripts/start.js'].category,'path-mention');
  assert.deepEqual(by['V6_BO/scripts/start.js'].pathMentionExamples,['.github/workflows/test.yml']);
  assert.equal(by['V6_BO/scripts/review.py'].category,'entry-or-resource-candidate');
  assert.equal(by['V6_BO/public/chart.js'].category,'path-mention');
  assert.equal(by['V6_BO/src/shared.js'].category,'possible-reference');
  assert.equal(by['V6_WEB/src/shared.js'].category,'possible-reference');
  assert.equal(by['V6_BO/src/orphan.js'].category,'unresolved');
  assert.equal(by['V6_BO/src/self.js'].category,'unresolved');
  assert.equal(by['V6_BO/src/_old.js'].category,'unresolved-legacy-utility');
  assert.deepEqual(by['V6_BO/src/unread.js'].reasons,['source-not-scanned']);
  assert.deepEqual(r.sourceUsageReview.map(x=>x.path),r.noLiteralIncomingCandidates);
  assert.equal(Object.values(r.sourceUsageReviewSummary).reduce((a,b)=>a+b,0),r.noLiteralIncomingCandidates.length);
  assert.equal(r.sourceRemovalAuthorized,false);
  assert.ok(r.sourceUsageReview.every(x=>x.unreachableProven===false&&x.removeAuthorized===false));
});
