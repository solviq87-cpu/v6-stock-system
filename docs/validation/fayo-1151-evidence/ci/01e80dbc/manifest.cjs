const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const m={};
for(const branch of ['original','candidate']){
  const root=fs.realpathSync(path.resolve(branch,'V6_BO'));
  const diag=require(root+'/src/core/evolution-diagnostic-version');
  const dm=diag.diagnosticImplementationManifest({root});
  const sm=require(root+'/src/core/signal-rule-manifest').buildSignalRuleSourceManifest(root);
  const server=crypto.createHash('sha256').update(fs.readFileSync(root+'/server.js')).digest('hex');
  m[branch]={server,dm,sm,seeds:diag.SEEDS};
  console.log('FINGERPRINT',branch,server,dm.files.length,dm.fingerprint,sm.files.length,sm.fingerprint);
}
for(const k of ['dm','sm']){
  const index=x=>new Map(x[k].files.map(f=>[f.path,f.sha256]));
  const a=index(m.original),b=index(m.candidate);
  const changes=[...new Set([...a.keys(),...b.keys()])].filter(p=>a.get(p)!==b.get(p)).map(p=>[p,a.get(p),b.get(p)]);
  m[k+'Diff']=changes;
  console.log('DELTA',k,changes.length,changes.filter(([,x,y])=>!x||!y).map(c=>c[0]).join(','));
}
fs.writeFileSync('manifests.json',JSON.stringify(m,null,2));
assert.equal(m.original.dm.files.length,456);
assert.equal(m.original.dm.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
assert.deepEqual(m.original.seeds,m.candidate.seeds);
