'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {audit,literalRefs}=require('../scripts/audit-evidence-call-sites');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'evidence-call-sites-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 function write(file,body){const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,body);}
 write('V6_BO/server.js',"require('./src/core/entry');\n");
 write('V6_BO/src/core/entry.js',"const value=require('./used');\nmodule.exports=value;\n");
 for(const n of ['used','test-only','orphan','changed'])write('V6_BO/src/core/'+n+'.js','module.exports=1;\n');
 write('V6_BO/tests/example.test.js',"require('../src/core/test-only');\n");
 const git=args=>execFileSync('git',args,{cwd:root,stdio:'pipe'});
 git(['init','-q']);git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','synthetic fixture']);
 return {root,write,categories:{test:['core/used.js','core/test-only.js','core/orphan.js','core/changed.js','core/missing.js']}};
}
test('literal source inventory uses unique relative references, not dynamic expressions or package imports',()=>{
 assert.deepEqual(literalRefs("require('./a'); require('./a'); import b from '../b'; import('./c'); require(name); require('fs');"),['./a','../b','./c']);
});
test('tracked source graph separates server reachability, test references, and unknown modules without executing code',t=>{
 const x=fixture(t),r=audit(x.root,{categories:x.categories}),[used,testOnly,orphan,,missing]=r.categories[0].modules;
 assert.equal(used.staticallyReachableFromServer,true);assert.equal(testOnly.status,'test-reference-only');assert.equal(orphan.status,'no-literal-reference-found');assert.equal(missing.status,'not-in-head');
 assert.equal(r.scannedCodeFiles,r.trackedCodeFiles);assert.equal(r.actualRuntimeCoverage,null);assert.equal(r.unusedModulesCertified,false);assert.equal(r.canTrade,false);
});
test('changed working-tree bytes do not impersonate immutable Git HEAD evidence',t=>{
 const x=fixture(t);x.write('V6_BO/src/core/changed.js',"require('./orphan');\n");const r=audit(x.root,{categories:x.categories});
 assert.equal(r.staticCoverageComplete,false);assert.equal(r.categories[0].modules[3].status,'not-scanned');assert.equal(r.categories[0].modules[2].status,'no-literal-reference-found');
 assert.ok(r.skips.some(x=>x.reason==='working-tree-does-not-match-head'));
});
