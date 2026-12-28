'use strict';
// Real Git snapshots, actual planner CLI and original Node test execution.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const repo=path.resolve(__dirname,'../..');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ci-real-')),root=path.join(dir,'repo');fs.mkdirSync(root);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(p,s)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),s);};
 for(const f of ['impact.cjs','runner.cjs','browser-suites.json'])put('scripts/ci/'+f,fs.readFileSync(path.join(repo,'scripts/ci',f)));
 put('README.md','# Declared CI fixture\n');put('.gitignore','node_modules/\n');
 put('V6_BO/tests/selected.test.js','require("node:assert/strict").equal(1,1)');
 put('V6_BO/tests/unrelated.test.js','throw Error("unrelated suite must not be executed")');
 fs.mkdirSync(path.join(root,'V6_BO/node_modules'),{recursive:true});fs.symlinkSync(path.join(repo,'V6_BO/node_modules/typescript'),path.join(root,'V6_BO/node_modules/typescript'),'dir');
 const git=(...a)=>cp.execFileSync('git',a,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init','-q');git('config','user.email','ci-fixture@example.test');git('config','user.name','CI isolated fixture');
 const commit=()=>{git('add','.');git('commit','-qm','fixture');return git('rev-parse','HEAD');};const base=commit();
 const event=path.join(dir,'event.json');fs.writeFileSync(event,JSON.stringify({before:base}));
 const run=(cmd,at=root,flags=[])=>cp.spawnSync(process.execPath,[...flags,'scripts/ci/runner.cjs',cmd],{cwd:at,env:{...process.env,GITHUB_EVENT_PATH:event,GITHUB_EVENT_NAME:'push',GITHUB_TOKEN:'',GITHUB_OUTPUT:'',GITHUB_STEP_SUMMARY:'',RUNNER_TEMP:path.join(dir,'out')},encoding:'utf8',timeout:30000});
 const read=()=>JSON.parse(fs.readFileSync(path.join(dir,'out/fayo-smart-ci/plan.json')));
 return {put,commit,run,read,root,git,evidence:path.join(dir,'out/fayo-smart-ci')};
}
test('actual L0 CLI validates changed documents without executing an unrelated failing business suite',t=>{
 const x=setup(t);x.put('README.md','# Declared CI fixture\n\nA changed explanation.\n');x.commit();
 assert.equal(x.run('plan').status,0);assert.equal(x.read().level,'L0');assert.equal(x.run('targeted').status,0);
});
test('actual L2 CLI executes the changed test; an assertion failure really blocks it',t=>{
 const x=setup(t);x.put('V6_BO/tests/selected.test.js','require("node:assert/strict").equal(1,2)');x.commit();
 assert.equal(x.run('plan').status,0);assert.equal(x.read().level,'L2');const bad=x.run('targeted');assert.notEqual(bad.status,0);assert.match(bad.stdout,/not ok|failing tests/);assert.doesNotMatch(bad.stdout,/unrelated suite must not/);
 x.put('V6_BO/tests/selected.test.js','require("node:assert/strict").equal(2,2)');x.commit();assert.equal(x.run('plan').status,0);assert.equal(x.run('targeted').status,0);
});
test('actual plan refuses a dirty tracked tree rather than binding different code to a SHA',t=>{
 const x=setup(t);x.put('README.md','uncommitted content');const r=x.run('plan');assert.notEqual(r.status,0);
});

test('actual L0 fails on a newly broken internal link',t=>{
 const x=setup(t);x.put('README.md','# Example\n[broken](does-not-exist.md)\n');x.commit();assert.equal(x.run('plan').status,0);assert.equal(x.read().level,'L0');assert.notEqual(x.run('targeted').status,0);
});
test('actual bounded browser batch waits for every suite and propagates a child failure',t=>{
 const x=setup(t);x.put('scripts/ci/browser-suites.json',JSON.stringify([['tests/declared-a.js'],['tests/declared-b.js']]));
 x.put('V6_BO/tests/declared-a.js','console.log("declared isolated A")');x.put('V6_BO/tests/declared-b.js','throw Error("declared intentional failure")');x.commit();
 assert.equal(x.run('plan').status,0);assert.equal(x.read().level,'L4');const r=x.run('browser');assert.notEqual(r.status,0);assert.match(r.stderr,/declared intentional failure/);
 const records=JSON.parse(fs.readFileSync(path.join(x.evidence,'executions-browser.json')));assert.equal(records.length,2);assert.equal(records.filter(x=>x.exitCode===0).length,1);assert.equal(new Set(records.map(x=>x.log)).size,2);
});

test('a second shallow checkout consumes the exact source plan and fetches only its missing base object',t=>{
 const x=setup(t);x.put('README.md','# changed explanation\n');x.commit();assert.equal(x.run('plan').status,0);const p=x.read(),clone=path.join(path.dirname(x.root),'shallow');
 cp.execFileSync('git',['clone','--quiet','--depth=1','file://'+x.root,clone]);fs.mkdirSync(path.join(clone,'V6_BO/node_modules'),{recursive:true});fs.symlinkSync(path.join(repo,'V6_BO/node_modules/typescript'),path.join(clone,'V6_BO/node_modules/typescript'),'dir');
 assert.notEqual(cp.spawnSync('git',['cat-file','-e',p.baseSha+'^{commit}'],{cwd:clone}).status,0);
 const r=x.run('targeted',clone);assert.equal(r.status,0,r.stderr);
 assert.equal(cp.spawnSync('git',['cat-file','-e',p.baseSha+'^{commit}'],{cwd:clone}).status,0);
 assert.equal(cp.execFileSync('git',['rev-list','--count','HEAD'],{cwd:clone,encoding:'utf8'}).trim(),'1');
});

test('Git paths with Chinese names are classified and checked without quoted-path ambiguity',t=>{const x=setup(t);x.put('docs/中文说明.md','# 真实文档夹具\n');x.commit();assert.equal(x.run('plan').status,0);assert.equal(x.read().level,'L0');assert.ok(x.read().changed.includes('docs/中文说明.md'));assert.equal(x.run('targeted').status,0);});

test('partial browser mapping fails before running a misleading subset',t=>{
 const x=setup(t);
 x.put('scripts/ci/browser-suites.json',JSON.stringify([['tests/declared.js']]));
 x.put('V6_BO/tests/declared.js','console.log("browser fixture")');
 x.commit();
 assert.equal(x.run('plan').status,0);
 const plan={...x.read(),browsers:['V6_BO/tests/declared.js','V6_BO/tests/unmapped.js']};
 fs.writeFileSync(path.join(x.evidence,'plan.json'),JSON.stringify(plan));
 const r=x.run('browser');
 assert.notEqual(r.status,0);
 assert.match(r.stderr,/browser-consumer-not-mapped/);
 assert.equal(fs.existsSync(path.join(x.evidence,'executions-browser.json')),false);
});

test('a deleted input cannot be supplied by an untracked replacement',t=>{
 const x=setup(t);
 x.git('rm','-q','V6_BO/tests/selected.test.js');
 x.commit();
 x.put('V6_BO/tests/selected.test.js','require("node:assert/strict").equal(1,1)');
 const r=x.run('plan');
 assert.equal(r.status,0,r.stderr);
 assert.equal(x.read().level,'L4');
 assert.ok(x.read().reasons.includes('removed-test-contract:V6_BO/tests/selected.test.js'));
});

test('a browser that exits zero on SIGTERM still failed its deadline',t=>{
 const x=setup(t);
 x.put('scripts/ci/browser-suites.json',JSON.stringify([['tests/slow.js']]));
 x.put('tests-clock.cjs',`
  const set=global.setTimeout;
  global.setTimeout=(fn,ms,...args)=>set(fn,ms===600000?1000:ms,...args);
 `);
 x.put('V6_BO/tests/slow.js',`
  process.once('SIGTERM',()=>{console.log('cleanup-on-term');process.exit(0);});
  setTimeout(()=>process.exit(9),8000);
 `);
 x.commit();
 assert.equal(x.run('plan').status,0);
 const result=x.run('browser',x.root,['--require','./tests-clock.cjs']);
 const records=JSON.parse(fs.readFileSync(path.join(x.evidence,'executions-browser.json')));
 assert.equal(records.length,1);
 assert.equal(records[0].exitCode,0);
 assert.match(fs.readFileSync(path.join(x.evidence,records[0].log),'utf8'),/cleanup-on-term/);
 assert.notEqual(result.status,0);
 assert.equal(records[0].failure,'timeout');
});
