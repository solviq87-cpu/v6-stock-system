'use strict';
// Compare two *complete* manifests on disk, without replacing either fingerprint or selecting paths from test output.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const sha=b=>createHash('sha256').update(b).digest('hex');
const [base,proposed,report]=process.argv.slice(2).map(x=>path.resolve(x));
const git=(where,...args)=>cp.execFileSync('git',['-C',where,...args],{encoding:'utf8'}).trim();
const anchor=git(base,'rev-parse','HEAD');
assert.equal(git(proposed,'rev-parse','HEAD'),anchor);
assert.equal(git(base,'status','--porcelain'),'');
const delta=git(proposed,'diff','--name-only',anchor).split('\n').filter(Boolean);
function get(where,kind){
 const root=where+'/V6_BO', diag=kind==='diagnostic';
 const result=diag?require(root+'/src/core/evolution-diagnostic-version').diagnosticImplementationManifest({root}):
  require(root+'/src/core/signal-rule-manifest').buildSignalRuleSourceManifest(root);
 const {fingerprint,...body}=result;
 assert.equal(sha(JSON.stringify(body)),fingerprint);
 assert.equal(new Set(body.files.map(f=>f.path)).size,body.files.length);
 for(const f of body.files){
  const bytes=fs.readFileSync(path.join(root,f.path));
  assert.equal(f.sha256,sha(bytes));
  if(Object.hasOwn(f,'bytes'))assert.equal(f.bytes,bytes.length);
 }
 return {fingerprint,body};
}
const out={anchor,node:process.version,mode:'Comparison of isolated review variants only. Never installed, no changes to frozen contracts or strategy thresholds.',
 files:delta.map(f=>({path:f,before:sha(fs.readFileSync(path.join(base,f))),after:sha(fs.readFileSync(path.join(proposed,f)))}))};
for(const kind of ['diagnostic','signal']){
 const b=get(base,kind),p=get(proposed,kind);
 const changes=[];
 const recovered=structuredClone(p.body);
 assert.equal(b.body.files.length,p.body.files.length);
 for(const [i,file] of b.body.files.entries()){
  const next=p.body.files[i];
  assert.equal(file.path,next.path);
  if(file.sha256===next.sha256)continue;
  assert.ok(delta.includes('V6_BO/'+file.path));
  changes.push({path:file.path,before:file.sha256,after:next.sha256});
  recovered.files[i]=structuredClone(file);
 }
 // Verify every consumed file in both manifests and the prior identity after restoring the actual changed file entries in memory.
 assert.deepEqual(recovered,b.body);
 assert.equal(sha(JSON.stringify(recovered)),b.fingerprint);
 let reject=0;
 for(const row of recovered.files){
  const actual=row.sha256;
  row.sha256='0'.repeat(64);
  if(sha(JSON.stringify(recovered))!==b.fingerprint)reject++;
  row.sha256=actual;
 }
 assert.equal(reject,recovered.files.length);
 out[kind]={files:b.body.files.length,baseHash:b.fingerprint,variantHash:p.fingerprint,changes,priorRestoredInMemory:true,unrelatedDriftRejected:reject};
}
console.log(out.files.length,out.diagnostic.changes.map(c=>c.path),out.signal.changes.map(c=>c.path));
fs.writeFileSync(report,JSON.stringify(out,null,1)+'\n');
