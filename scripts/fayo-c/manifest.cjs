'use strict';
// Additional evidence, independent of the historical assertions in V6_BO.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname,'../..');
assert.ok(process.argv[2], 'provide the patched worktree');
const patched = path.resolve(process.argv[2]);
const base = '01e80dbc4c996d6e77f99a85ec82638882604dc8';
const git = (cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const expected = [
  'src/core/adaptive-market-lab.js','src/core/data-kind-paired-evidence.js',
  'src/core/factor-shadow-evolution.js','src/core/strategy-family-menu.cjs',
  'src/core/research-validation-suite.js','src/core/taskbook-real-verification-runtime.cjs',
  'src/core/total-taskbook-closure-runtime.cjs','src/core/wb129-learning-ledger.cjs',
  'src/core/wb129-research-evidence.cjs','src/strategy/cost-stress.js',
  'src/strategy/research36-observation.js','src/strategy/research36.js',
  'src/core/research-commission-stress.js','src/core/wb122-receipt.js'
].sort();
function scan(dir){
  const app=path.join(dir,'V6_BO');
  const changes = [git(dir,'diff','--name-only',base,'--','V6_BO'),
    git(dir,'ls-files','--others','--exclude-standard','--','V6_BO')].join('\n').split('\n')
      .filter(Boolean).map(p=>p.slice(6)).sort();
  const m=require(path.join(app,'src/core/evolution-diagnostic-version')).diagnosticImplementationManifest({root:app});
  const s=require(path.join(app,'src/core/signal-rule-manifest')).buildSignalRuleSourceManifest(app);
  const count=(file,re)=>fs.readFileSync(path.join(app,'src/core',file+'.js'),'utf8')
    .match(re)[1].split(',').filter(x=>x.trim()).length;
  const lists = [
    count('factor-candidate-prereg',/const policyFiles=\[([\s\S]*?)\];/),
    count('evolution-diagnostic-version',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),
    count('research-workspace',/const files=\[([\s\S]*?)\];/),
    count('signal-rule-manifest',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/)
  ];
  const paths=m.files.map(x=>x.path);
  assert.equal(new Set(paths).size,460);
  for(const p of ['public/assets/complete-workbench.js','src/core/complete-workbench.js','src/strategy/cost-stress.js'])
    assert.equal(paths.includes(p),false);
  assert.equal(s.status,'complete');
  assert.equal(s.files.length,25);
  return {changes,m,s,lists,paths};
}
const a=scan(root),b=scan(patched);
assert.deepEqual(a.changes,[]);
assert.deepEqual(b.changes,expected);
assert.deepEqual(a.paths,b.paths);
assert.deepEqual(a.s,b.s);
assert.deepEqual(a.lists,b.lists);
assert.deepEqual(a.lists,[16,26,24,25]);
assert.equal(a.m.fingerprint,'1cb18c171732506045b3f0fb113ca8480cbb8e40908ebafdb636b20d28027f46');
assert.equal(b.m.fingerprint,'de0df3f475ad7e8759b2056a936d0b9659cbdc75d4aeec5431d865b8d56f67a9');
const changed=b.m.files.filter((file,i)=>file.sha256!==a.m.files[i].sha256).map(x=>x.path).sort();
assert.deepEqual(changed,['src/core/adaptive-market-lab.js','src/core/data-kind-paired-evidence.js',
  'src/core/factor-shadow-evolution.js','src/strategy/research36-observation.js','src/strategy/research36.js']);
console.log(JSON.stringify({base,businessFiles:b.changes,manifestSize:b.paths.length,original:a.m.fingerprint,
  patched:b.m.fingerprint,changed,signalFiles:b.s.files.length,signalDigest:b.s.fingerprint,
  listCounts:b.lists,historicalAssertionsPassed:false},null,2));
