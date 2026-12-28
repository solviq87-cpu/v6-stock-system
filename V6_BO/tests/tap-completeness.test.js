'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {verifyTap}=require('../scripts/verify-tap-completeness');
test('complete TAP with nested test counts is accepted',()=>{assert.equal(verifyTap('# Subtest: a\n    # Subtest: child\n    ok 1 - child\nok 1 - a\n1..1\n# tests 2\n').complete,true);});
test('dangling subtest header is rejected even with a zero-failure summary',()=>{assert.throws(()=>verifyTap('# Subtest: a\nok 1 - a\n# Subtest: lost\n1..1\n# fail 0\n'),/未完整/);});
test('missing plan and discontinuous result sequences are rejected',()=>{assert.throws(()=>verifyTap('# Subtest: a\nok 1 - a\n'),/结束计划/);assert.throws(()=>verifyTap('# Subtest: a\nok 2 - a\n1..1\n'),/不连续/);});
test('failed test result is never accepted as a passing run',()=>{assert.throws(()=>verifyTap('# Subtest: a\nnot ok 1 - a\n1..1\n'),/失败/);});
test('Node plain-script file wrapper numbering is accepted without weakening ordinary case sequencing',()=>{assert.equal(verifyTap('# Subtest: a\nok 1 - a\n# Subtest: tests/plain.test.js\nok 7 - tests/plain.test.js\n# Subtest: b\nok 3 - b\n1..3\n').complete,true);});
test('zero-test and unsafe-sized plans are rejected as full runs',()=>{
 for(const plan of ['1..0','1..9007199254740992'])assert.throws(()=>verifyTap(plan+'\n'),/计划/);
});
test('a plan followed by top-level tests cannot be a final completion receipt',()=>{
 assert.throws(()=>verifyTap('1..1\n# Subtest: a\nok 1 - a\n'),/结束计划/);
 assert.throws(()=>verifyTap('# Subtest: a\n1..1\nok 1 - a\n'),/结束计划/);
});
test('terminal summaries and bailout must not contradict success',()=>{
 for(const tail of ['# fail 1\n','# cancelled 1\n','# fail 0\n# fail 1\n','Bail out! premature termination\n']){
  assert.throws(()=>verifyTap('# Subtest: a\nok 1 - a\n1..1\n'+tail),/失败|取消|中止|重复/);
 }
});
test('nonzero honest receipt accepts separate optional skip counts',()=>{
 assert.deepEqual(verifyTap('# Subtest: a\nok 1 - a # SKIP optional\n1..1\n# tests 1\n# fail 0\n# cancelled 0\n# skipped 1\n'),{topLevelTests:1,complete:true});
});
test('malformed or misplaced failure summaries cannot certify a run',()=>{
 for(const line of ['# fail -1','# fail unknown','# cancelled NaN','# fail 0 extra','# fail 9007199254740992']){
  assert.throws(()=>verifyTap('# Subtest: a\nok 1 - a\n1..1\n'+line+'\n'),/摘要/);
 }
 assert.throws(()=>verifyTap('# Subtest: a\nok 1 - a\n# fail 1\n1..1\n# fail 0\n'),/摘要/);
});
test('nested failure and bailout cannot be hidden by a passing parent',()=>{
 for(const child of ['    not ok 1 - child','    Bail out! incomplete child']){
  assert.throws(()=>verifyTap('# Subtest: a\n    # Subtest: child\n'+child+'\nok 1 - a\n1..1\n# fail 0\n'),/失败|中止/);
 }
});
test('legitimate nested TODO results retain Node TAP semantics',()=>{
 assert.equal(verifyTap('# Subtest: a\n    # Subtest: child\n    not ok 1 - child # TODO known\nok 1 - a\n1..1\n# fail 0\n# todo 1\n').complete,true);
});

test('full suite checks the local locked compiler before any test child or network access',t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const {spawnSync}=require('node:child_process');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-suite-deps-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 for(const dir of ['scripts','tests','node_modules/typescript'])fs.mkdirSync(path.join(root,dir),{recursive:true});
 for(const file of ['scripts/run-full-regression.sh','scripts/verify-tap-completeness.js','package-lock.json'])
  fs.copyFileSync(path.resolve(__dirname,'..',file),path.join(root,file));
 const api=path.join(root,'node_modules/typescript/index.js');
 const run=()=>spawnSync('bash',['scripts/run-full-regression.sh'],{cwd:root,encoding:'utf8',timeout:20000,
  env:{PATH:process.env.PATH,V6_NATIVE_PYTHON:process.execPath,V6_TEST_CONCURRENCY:'1'}});
 const marker=path.join(root,'started'),moduleMarker=path.join(root,'module-started');
 fs.writeFileSync(path.join(root,'tests/check.test.js'),"const test=require('node:test');test('loaded',()=>require('node:fs').writeFileSync('started','1'));");
 fs.writeFileSync(path.join(root,'tests/check.test.mjs'),"import test from 'node:test';import fs from 'node:fs';test('module',()=>fs.writeFileSync('module-started','1'));");
 for(const wrong of [null,'module.exports={version:"0.0.1",createSourceFile(){}}','throw Error("not loadable")']){
  if(wrong)fs.writeFileSync(api,wrong);
  const r=run();assert.equal(r.status,2,r.stderr);assert.match(r.stderr,/TypeScript.*npm ci/);
  assert.equal(fs.existsSync(marker),false);
 }
 fs.writeFileSync(api,'module.exports={version:'+JSON.stringify(require('../package-lock.json').packages['node_modules/typescript'].version)+',createSourceFile(){}}');
 const r=run();assert.equal(r.status,0,r.stdout+r.stderr);assert.equal(fs.readFileSync(marker,'utf8'),'1');
 assert.equal(fs.readFileSync(moduleMarker,'utf8'),'1');
});

test('full suite passes bounded glob patterns to Node instead of expanding every test path',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const script=fs.readFileSync(path.resolve(__dirname,'../scripts/run-full-regression.sh'),'utf8');
 const commands=script.split(/\r?\n/).filter(line=>line.includes('"$NODE_BIN"')&&line.includes('--test '));
 assert.equal(commands.length,2);
 for(const command of commands)
  assert.match(command,/"tests\/\*\.test\.js" "tests\/\*\.test\.mjs"/);
});

test('a failed TAP retains the first timeout, preserves failure status, and does not overwrite evidence on retry',t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-tap-timeout-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const dir of ['scripts','tests','node_modules/typescript'])fs.mkdirSync(path.join(root,dir),{recursive:true});
 for(const name of ['scripts/run-full-regression.sh','scripts/verify-tap-completeness.js','package-lock.json'])
  fs.copyFileSync(path.resolve(__dirname,'..',name),path.join(root,name));
 const version=require('../package-lock.json').packages['node_modules/typescript'].version;
 fs.writeFileSync(path.join(root,'node_modules/typescript/index.js'),'module.exports={version:"'+version+'",createSourceFile(){}}');
 const file=path.join(root,'tests/clock.test.js');
 fs.writeFileSync(file,"require('node:test')('clock',{timeout:15},async()=>new Promise(r=>setTimeout(r,75)));");
 fs.writeFileSync(path.join(root,'tests/other.test.mjs'),"import t from 'node:test';t('other',()=>{});");
 const run=()=>require('node:child_process').spawnSync('bash',['scripts/run-full-regression.sh'],{
  cwd:root,encoding:'utf8',timeout:20000,env:{TMPDIR:root,PATH:process.env.PATH,V6_NATIVE_PYTHON:process.execPath,V6_TEST_CONCURRENCY:'1'}});
 const result=run();
 assert.ok(result.status>0,result.stderr);
 const logged=result.stderr.match(/Retained failed TAP: (.*)/)[1].trim();
 const translated=process.platform==='win32'?require('node:child_process').spawnSync('cygpath',['-w',logged],{encoding:'utf8'}):null;
 if(translated)assert.equal(translated.status,0,translated.stderr);
 const log=translated?translated.stdout.trim():logged;
 assert.equal(fs.existsSync(log),true,'retained TAP must be readable through the host path');
 const report=JSON.parse(fs.readFileSync(log+'.failure.json','utf8'));
 assert.equal(report.complete,false);
 assert.equal(report.runner,result.status);
 assert.equal(report.writer,0);
 assert.equal(report.concurrency,1);
 assert.equal(report.failures.length,1);
 assert.match(report.failures[0].location,/clock\.test\.js/);
 assert.equal(report.failures[0].timeout,true);
 assert.equal(fs.existsSync(path.join(path.dirname(log),'python3')),false);
 fs.writeFileSync(file,"require('node:test')('clock',()=>{});");
 assert.equal(run().status,0);
 assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(log)).digest('hex'),report.sha256);
});
