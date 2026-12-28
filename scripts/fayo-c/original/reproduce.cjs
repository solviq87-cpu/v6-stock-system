'use strict';
// Re-evaluate only the disclosed historical diagnostics, never register or spend a trial.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../..');
const hash=b=>createHash('sha256').update(b).digest('hex');
const file=p=>fs.readFileSync(path.join(root,'docs/validation/fayo-c',p));
const run=name=>execFileSync(process.execPath,['scripts/fayo-c/'+name+'.cjs'],{cwd:root,maxBuffer:2000000});
const verification={};
function check(name,report,fields=[]){
  const a=file(report), b=run(name),old=JSON.parse(a),current=JSON.parse(b);
  const changes={};
  for(const key of fields){
    const entry=key.split('/')[0];
    const u=key.includes('/')?old[entry]:old, v=key.includes('/')?current[entry]:current;
    const f=key.includes('/')?key.slice(entry.length+1):key;
    assert.match(u[f],/^[a-f0-9]{64}$/);
    assert.match(v[f],/^[a-f0-9]{64}$/);
    assert.notEqual(u[f],v[f]);
    changes[key]={previous:u[f],current:v[f]};
    if(entry==='files')assert.equal(v[f],hash(fs.readFileSync(path.join(root,f))));
    else assert.equal(v[f],JSON.parse(file('vertical/combined.json')).fit.currentFingerprint);
    u[f]=v[f];
  }
  assert.deepEqual(current,old);
  if(!fields.length)assert.ok(a.equals(b),name);
  verification[name]={report,archiveSha256:hash(a),reproducedSha256:hash(b),changes};
}
check('cost/replay','cost/wb122.json',['fit']);
check('shadow/monitor','shadow/monitor.json',['fit']);
check('vertical/sumd','vertical/combined.json');
check('catalog-strategy/review','catalog-strategy/review.json');
check('catalog-factor/training','catalog-factor/training.json');
check('catalog-factor/review','catalog-factor/menu.json',['files/V6_BO/src/core/total-taskbook-closure-runtime.cjs','files/V6_BO/src/core/wb129-research-evidence.cjs']);
check('trials/review','trials/after.json');
console.log(JSON.stringify(verification,null,2));
