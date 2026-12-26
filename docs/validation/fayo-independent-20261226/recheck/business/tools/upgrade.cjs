'use strict';
// Run only the original two DTL version probes and the original strategy regression.
// The actual candidate preparation controller is loaded with process creation replaced by
// a tracing function. Fetch, package building, server startup and installation are impossible.
// Real TAP from the targeted tests exercises the phase gates, never certifies a full suite.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const req=require('node:module').createRequire(path.resolve('server.js')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(path.resolve(f)),rev=process.env.AUDIT_SHA;assert.match(rev,/^[0-9a-f]{40}$/);
const {verifyTap}=req('./scripts/verify-tap-completeness');
const checker='deploy/windows-host/safe-updater.js',probe='tests/dtl-version-regression-probe.test.js';
const probeSource='docs/validation/digital-twin-20261211/version-regression-probe.cjs';
assert.ok(['original','patch'].includes(process.argv[2]));
const files=[checker,probeSource,'scripts/run-full-regression.sh','package.json','scripts/verify-tap-completeness.js',probe,'tests/strategy-pack-regression.test.js','src/strategy/universe-scanner.js','myrules.js','tests/full-server-isolated-smoke.js','tests/wb129-eight-api-groups.test.mjs','server.js','public/nova/tianshu.html'];
const output={sha:rev,code:process.argv[2],node:process.version,scope:'Native regression tests with original generated fixtures. Two documented noncandidate fault modes run in subprocess memory only. Controller uses simulated process exits and replayed targeted TAP. No fetch/build/deployment or full-suite claim.',
 files:Object.fromEntries(files.map(f=>[f,sha(read(f))])),tests:[],guard:[],deployments:0};
assert.equal(JSON.parse(read('package.json')).scripts.test,'bash scripts/run-full-regression.sh');
const runner=read('scripts/run-full-regression.sh').toString();
assert.ok(runner.includes('"tests/*.test.js" "tests/*.test.mjs"'));assert.ok(runner.includes('scripts/verify-tap-completeness.js'));
const capture=(name,args,fault)=>{
 const res=cp.spawnSync(process.execPath,['--test','--test-reporter=tap','--test-concurrency=1',...args],{env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,TZ:'UTC',DTL_SYNTHETIC_REGRESSION_FAULT:fault},timeout:60000,encoding:'utf8'});
 assert.equal(res.error,undefined);assert.equal(res.stderr,'');
 const n=k=>Number(new RegExp('^# '+k+' (\\d+)$','m').exec(res.stdout)[1]);
 let refused=false;try{verifyTap(res.stdout)}catch{refused=true}
 const diagnostics=res.stdout.split('\n').filter(l=>l.startsWith('# {"caseId"')).map(l=>JSON.parse(l.slice(2)));
 const sample={name,fault,exit:res.status,checks:n('tests'),passed:n('pass'),failed:n('fail'),skipped:n('skipped'),refused,digest:sha(res.stdout),diagnostics};
 assert.equal(sample.checks,2);assert.equal(sample.skipped,0);
 assert.equal(sample.exit,fault==='none'?0:1);assert.equal(sample.failed,sample.exit);assert.equal(refused,sample.exit!==0);
 if(fault==='scan-range'){
   sample.failure=res.stdout.includes('SCAN_RANGE_REDUCED')?'SCAN_RANGE_REDUCED':'stale-fault-anchor';
   if(sample.failure==='stale-fault-anchor'){
     assert.match(res.stdout,/fault anchor must occur exactly once/);assert.equal(process.argv[2],'original');
   }else{assert.match(res.stdout,/99 !== 100/);assert.equal(sample.diagnostics[0].total,99);}
 }
 if(fault==='strategy-loss'){assert.match(res.stdout,/STRATEGY_PASS_COHORT_LOST/);sample.failure='STRATEGY_PASS_COHORT_LOST';assert.equal(sample.diagnostics[0].passes,0);}
 output.tests.push(sample);return res;
};
const normal=capture('normal',['--test-name-pattern=^DTL74 scan|^DTL74 original positive',probe],'none');
const broken=capture('scan',['--test-name-pattern=^DTL74 scan|^normal A-share',probe,'tests/strategy-pack-regression.test.js'], 'scan-range');
const lost=capture('strategy',['--test-name-pattern=^DTL74 original positive|^normal A-share',probe,'tests/strategy-pack-regression.test.js'],'strategy-loss');
capture('restored',['--test-name-pattern=^DTL74 scan|^DTL74 original positive',probe],'none');
capture('scoring',['tests/strategy-pack-regression.test.js'],'none');
assert.deepEqual(output.tests[0].diagnostics,output.tests[3].diagnostics);
const original=cp.spawnSync;let gate=null;
cp.spawnSync=(cmd,args,opts)=>{
 const ok=(stdout='',status=0)=>({stdout,status});
 if(cmd==='git'){
  if(args.includes('rev-parse'))return ok(rev+'\n');
  if(args.includes('diff')){gate.calls.push('diff');return ok('',gate.name==='dirty'?3:0)}
  if(args.includes('ls-tree'))return ok('100644 blob '+rev+'\tV6_BO/server.js\n');
  assert.ok(args.some(c=>['init','fetch','worktree'].includes(c)));return ok();
 }
 if(cmd==='npm'&&args[0]==='run'){assert.equal(args[1],'check');gate.calls.push('check');return ok('',gate.name==='check'?1:0)}
 if(cmd==='npm'&&args[0]==='test'){
  gate.calls.push('test');assert.equal(opts.env.V6_TEST_CONCURRENCY,'2');
  if(gate.name==='scan')return ok(broken.stdout,broken.status);
  if(gate.name==='strategy')return ok(lost.stdout,lost.status);
  if(gate.name==='missing')return ok('');
  if(gate.name==='failedSummary')return ok(broken.stdout);
  return ok(normal.stdout);
 }
 if(cmd===process.execPath&&args[0]==='tests/full-server-isolated-smoke.js'){
   gate.calls.push('http');return ok('',gate.name==='http'?2:0);
 }
 if(cmd==='python3'&&args[0].endsWith('build-windows-host-bundle.py')){
  gate.calls.push('packaging-blocked');return ok('',1);
 }
 throw Error('unexpected command blocked');
};
const api=req('./'+checker);cp.spawnSync=original;
const cases={check:'candidate-check-failed',scan:'candidate-tests-failed',strategy:'candidate-tests-failed',missing:'candidate-test-evidence-missing',failedSummary:'candidate-test-evidence-missing',http:'candidate-http-permissions-smoke-failed',dirty:'candidate-source-modified-by-tests',passUntilPackage:'candidate-package-build-failed'};
(async()=>{
 for(const [name,expected] of Object.entries(cases)){
   gate={name,calls:[]};const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'audit-gate-'));
   try{await api.prepareCandidate({sha:rev},tmp);assert.fail('unexpected execution')}catch(e){assert.equal(e.code,expected);gate.result=e.code;}
   finally{fs.rmSync(tmp,{recursive:true,force:true});}
   assert.equal(gate.calls.includes('packaging-blocked'),name==='passUntilPackage');
   output.guard.push(gate);
 }
 assert.deepEqual(gate.calls,['check','test','http','diff','packaging-blocked']);
 for(const f of files)assert.equal(sha(read(f)),output.files[f]);
 console.log(JSON.stringify(output,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
