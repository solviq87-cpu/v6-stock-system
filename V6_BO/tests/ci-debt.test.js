'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {git}=require('../../scripts/ci/impact.cjs');
const {audit,inspect,delta}=require('../../scripts/ci/debt.cjs');

test('real Git debt delta isolates new raw logging without disclosing content or blocking old debt',async t=>{
  const {retiredOwnerRoute}=await import('../public/nova/muse-wiring-permissions.mjs');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-debt-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  git(root,'init','-q');
  const file='V6_BO/src/server/sample.js';
  fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
  const commit=text=>{
    fs.writeFileSync(path.join(root,file),text);
    git(root,'add','.');
    git(root,'-c','user.name=Fixture','-c','user.email=ci@example.test','commit','-qm','fixture');
    return git(root,'rev-parse','HEAD').trim();
  };
  const old="console.error(req.headers.authorization);\n";
  const base=commit(old);
  const good=commit(old+"Object.hasOwn(handlers,'/api/lock/pending-status');\n");
  assert.deepEqual(audit(root,base,good,retiredOwnerRoute).review,[]);
  fs.writeFileSync(path.join(root,'package.json'),'{}');
  const bad=commit(old+`
    console.error('never-print-this',req.headers['cookie']);
    fetch('/api/lock/pending-status?q=1');
    require('./missing');require('new-dep');
    console.error(req.headers.authorization);
  `);
  const report=audit(root,good,bad,retiredOwnerRoute);
  assert.equal(report.blocked,true);
  assert.deepEqual(report.review.map(r=>r.rule).sort(),[
    'dependency-manifest','external-import','raw-credential-log','raw-credential-log',
    'retired-route-call','unresolved-relative-import'
  ]);
  assert.doesNotMatch(JSON.stringify(report),/never-print-this|authorization|cookie|q=1/);
  assert.equal(audit(root,bad,good,retiredOwnerRoute).blocked,false);
  const entryPoints=['server.js','em.js','cloud.js','public/nova/fixture.html'];
  fs.mkdirSync(path.join(root,'V6_BO/public/nova'),{recursive:true});
  for(const entry of entryPoints)fs.writeFileSync(path.join(root,'V6_BO',entry),
    entry.endsWith('.html')?'<script type="module">\nconsole.info(user.password);\n</script>':old);
  const entries=audit(root,bad,commit(old),retiredOwnerRoute);
  assert.deepEqual(entries.review.filter(r=>r.rule==='raw-credential-log').map(r=>r.file).sort(),
    entryPoints.map(f=>'V6_BO/'+f).sort());
});

test('new exact function clones and large-module growth are review items, builtins and resolved imports are not',()=>{
  const file='V6_BO/public/a.js',files=new Set([file,'V6_BO/public/nova/x.js']);
  const scan=s=>inspect(file,s,files,()=>false);
  const body="{return '"+'x'.repeat(210)+"';}";
  const old="import '/nova/x.js';require('node:fs');require('./nova/x');function f()"+body;
  const next=old+'\n'.repeat(1001)+'function g()'+body;
  assert.deepEqual(delta(file,scan(old),scan(next)).map(x=>x.rule),['duplicate-function-body','large-module-growth']);
  assert.deepEqual(delta(file,scan(next),scan(next)),[]);
});
