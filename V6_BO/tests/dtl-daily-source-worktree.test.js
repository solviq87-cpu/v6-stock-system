'use strict';
// Tiny isolated Git repositories exercise identity checks only. No strategy,
// market, account or original working-tree file is mutated by these controls.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const source=fs.readFileSync(path.join(__dirname,'../docs/validation/digital-twin-20261211/daily-archive-study.cjs'),'utf8');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-driver-git-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init','--quiet');const file=path.join(root,'V6_BO/docs/validation/digital-twin-20261211/daily-archive-study.cjs');
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,source);
 const dependency=path.join(root,'V6_BO/src/core/probe.js');fs.mkdirSync(path.dirname(dependency),{recursive:true});fs.writeFileSync(dependency,'module.exports=1;\n');
 const commit=()=>{git('add','.');git('-c','user.name=DTL isolated fixture','-c','user.email=dtl-fixture@example.invalid','commit','--quiet','-m','isolated identity fixture');return git('rev-parse','HEAD');};
 const first=commit(),module={exports:{}};
 function requireFixture(id){
  if(id.startsWith('node:'))return require(id);
  if(id.endsWith('/bounded-evidence-json'))return {readBoundedEvidenceBytes:p=>({raw:fs.readFileSync(p)})};
  if(id.endsWith('/native-strategy-experiment'))return {sourceObservation:()=>{
   const modules=fs.readdirSync(path.dirname(dependency)).sort().filter(n=>n.endsWith('.js')).map(n=>({path:'src/core/'+n,sha256:digest(fs.readFileSync(path.join(path.dirname(dependency),n)))}));
   return {modules,fingerprint:digest(JSON.stringify(modules))};
  }};
  return {};
 }
 vm.runInNewContext(source,{require:requireFixture,module,exports:module.exports,__filename:file,__dirname:path.dirname(file),Buffer,console,process},{filename:file});
 return {root,git,commit,first,dependency,validate:module.exports.validateSourceCommit};
}
test('clean current Git source identity is accepted in an isolated fixture',t=>{
 const f=fixture(t);assert.equal(f.validate(f.first),f.first);
});
test('same driver bytes in an older commit cannot label the current checkout',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,'unrelated.md'),'new checkout\n');f.commit();
 assert.throws(()=>f.validate(f.first),/当前检出/);
});
for(const stage of [false,true])test('changed '+(stage?'staged':'unstaged')+' research dependency cannot claim the old source identity',t=>{
 const f=fixture(t);fs.writeFileSync(f.dependency,'module.exports=2;\n');if(stage)f.git('add','V6_BO/src/core/probe.js');
 assert.throws(()=>f.validate(f.first),/研究依赖/);
});
test('untracked observed source cannot be attributed to a committed source corpus',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(path.dirname(f.dependency),'later.js'),'module.exports=3;\n');
 assert.throws(()=>f.validate(f.first),/研究依赖/);
});
test('Git assume-unchanged cannot conceal changed observed dependency bytes',t=>{
 const f=fixture(t);f.git('update-index','--assume-unchanged','V6_BO/src/core/probe.js');fs.writeFileSync(f.dependency,'module.exports=4;\n');
 assert.throws(()=>f.validate(f.first),/研究依赖/);
});
test('unrelated documentation edits do not invalidate a clean research source corpus',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,'notes.md'),'documentation only\n');assert.equal(f.validate(f.first),f.first);
});
