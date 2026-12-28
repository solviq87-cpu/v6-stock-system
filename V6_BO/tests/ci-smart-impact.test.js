'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {impact,parse,hash}=require('../../scripts/ci/impact.cjs');
const {validateReceipt,classifyFailure,firstLoggedKey,browserWorkerCount}=require('../../scripts/ci/runner.cjs');
function fixture(changes,extra={}){
 const old={...extra,...Object.fromEntries(Object.entries(changes).map(([f,v])=>[f,v[0]]))};
 const next={...extra,...Object.fromEntries(Object.entries(changes).map(([f,v])=>[f,v[1]]))};
 return impact({changed:Object.keys(changes),before:f=>old[f]??null,after:f=>next[f]??null,files:new Set([...Object.keys(old),...Object.keys(next)]),readBefore:f=>old[f],readAfter:f=>next[f]});
}
test('L0 docs and actual AST-identical comments do not execute unrelated tests',()=>{
 assert.equal(fixture({'README.md':['a','b']}).level,'L0');
 assert.equal(fixture({'V6_BO/public/nova/tiny.js':['const x="/* not comment */";','// real comment\nconst x="/* not comment */";']}).level,'L0');
 assert.notEqual(parse('x.js','const x="a"').tokens,parse('x.js','const x="b"').tokens);
 assert.notEqual(fixture({'V6_BO/public/nova/x.js':['/* c */ const a=1','/* c\n const a=2']}).level,'L0');
});
test('L1 CSS keeps nine viewport geometry; CSS resource or code injection escalates',()=>{
 assert.equal(fixture({'V6_BO/public/nova/theme.css':['.x{color:pink}', '.x{color:purple}']}).level,'L1');
 assert.equal(fixture({'V6_BO/public/nova/theme.css':['','@import "https://x.test/x.css"']}).level,'L4');
});
test('L2 changed assertions execute the changed real test instead of every suite',()=>{
 const p=fixture({'V6_BO/tests/simple.test.js':['assert.equal(1,1)','assert.equal(2,2)']});assert.equal(p.level,'L2');assert.deepEqual(p.tests,['V6_BO/tests/simple.test.js']);assert.deepEqual(p.browsers,[]);
});
test('L3 follows direct and transitive imports to actual business tests',()=>{
 const p=fixture({'V6_BO/src/core/trend.js':['exports.x=1','exports.x=2']},{'V6_BO/src/core/screen.js':'require("./trend")','V6_BO/tests/screen.test.js':'require("../src/core/screen")'});
 assert.equal(p.level,'L3');assert.ok(p.affected.includes('V6_BO/src/core/screen.js'));assert.ok(p.tests.includes('V6_BO/tests/screen.test.js'));
});
test('removed old import edges remain in dependency closure',()=>{
 const p=fixture({'V6_BO/src/core/screen.js':['require("./trend")','exports.x=2']},{'V6_BO/src/core/trend.js':'exports.x=1','V6_BO/tests/screen.test.js':'require("../src/core/screen")'});
 assert.ok(p.tests.includes('V6_BO/tests/screen.test.js'));
});
for(const f of ['V6_BO/src/core/paper-account.js','V6_BO/src/core/quote-risk-guard.js','V6_BO/src/server/auth.js','.github/workflows/v6-ci.yml','scripts/ci/impact.cjs','V6_BO/package-lock.json','V6_BO/config/owner.json'])test('L4 cannot be lowered by a one-byte or comment-only change: '+f,()=>assert.equal(fixture({[f]:['//a','//b']}).level,'L4'));
test('an apparently ordinary helper affecting a protected account consumer escalates to L4',()=>{
 const p=fixture({'V6_BO/src/core/trend.js':['exports.x=1','exports.x=2']},{'V6_BO/src/core/account.js':'require("./trend")','V6_BO/tests/account.test.js':'require("../src/core/account")'});assert.equal(p.level,'L4');
});
test('unknown source, missing tests and unresolved dynamic consumer fail closed to full coverage',()=>{
 for(const [change,extra]of [ [{'unknown.js':['','exports.x=1']},{}],[{'V6_BO/src/core/trend.js':['','exports.x=1']},{}],[{'V6_BO/src/core/trend.js':['','exports.x=1']},{'V6_BO/src/core/screen.js':'require("./trend");require(variable)','V6_BO/tests/screen.test.js':'require("../src/core/screen")'}] ]){
  const p=fixture(change,extra);assert.equal(p.level,'L4');assert.deepEqual(p.tests,['*']);assert.deepEqual(p.browsers,['*']);
 }
});
function receiptFixture(){const expected={level:'L2',sourceSha:'a'.repeat(40),suite:'backend',environment:{image:'ubuntu-20261204'},phase:'acceptance',config:'config',lock:'lock',baseSha:'b'.repeat(40)};
 const receipt={identity:expected,result:'success',runId:10,jobId:20,attempt:1,workflowPath:'.github/workflows/v6-ci.yml',eventHeadSha:'c'.repeat(40),jobName:'verify'};
 const run={id:10,path:receipt.workflowPath,repository:{full_name:'solviq87-cpu/v6-stock-system'},head_repository:{full_name:'solviq87-cpu/v6-stock-system'},head_sha:receipt.eventHeadSha,run_attempt:1,status:'completed',conclusion:'success'};
 const job={id:20,name:'verify',run_id:10,head_sha:receipt.eventHeadSha,run_attempt:1,status:'completed',conclusion:'success'};return {expected,receipt,run,job};}
test('reuse requires exact SHA, configuration, lock, image and independently completed GitHub run and job',()=>{
 const {receipt,expected,run,job}=receiptFixture();assert.equal(validateReceipt(receipt,expected,run,job,hash(expected)),true);
 for(const key of ['sourceSha','baseSha','config','lock','phase'])assert.equal(validateReceipt(receipt,{...expected,[key]:'changed'},run,job,hash(expected)),false);
 for(const conclusion of ['failure','cancelled','skipped',null]){assert.equal(validateReceipt(receipt,expected,{...run,conclusion},job,hash(expected)),false);assert.equal(validateReceipt(receipt,expected,run,{...job,conclusion},hash(expected)),false);}
 for(const altered of [{...run,head_sha:'d'.repeat(40)},{...run,repository:{full_name:'untrusted/fork'}},{...run,path:'.github/workflows/untrusted.yml'},{...run,run_attempt:2}])assert.equal(validateReceipt(receipt,expected,altered,job,hash(expected)),false);
 assert.equal(validateReceipt(receipt,{...expected,environment:{image:'local-unpinned'}},run,job),false);
 assert.equal(validateReceipt({...receipt,result:'failure'},expected,run,job,hash(expected)),false);
 assert.equal(validateReceipt({...receipt,identity:{...expected,config:'forged-cache'}},expected,run,job,hash(expected)),false);
 assert.equal(validateReceipt(receipt,expected,run,job,'forged-key'),false);assert.equal(validateReceipt(receipt,expected,run,job),false);
 assert.equal(hash(expected),hash(receipt.identity));
});
test('failure categories do not silently retry assertion failures or report accepted HTTP as device evidence',()=>{
 assert.equal(classifyFailure(1,null,'AssertionError'),'test-or-program-failure');assert.equal(classifyFailure(null,'SIGTERM',''),'infrastructure-or-timeout');assert.equal(classifyFailure(1,null,'ENOSPC'),'infrastructure-unconfirmed');
});

test('Markdown fixtures are business inputs, not automatically documentation',()=>{
 assert.equal(fixture({'V6_BO/tests/fixtures/rules.md':['allow','deny']}).level,'L4');
});

test('the immutable first standalone key cannot be replaced by a branch-name substring or later test output',()=>{
 const a='a'.repeat(64),b='b'.repeat(64),stamp='2026-12-04T16:00:00.1234567Z ';
 assert.equal(firstLoggedKey(stamp+'branch/FAYO_EVIDENCE_KEY='+a+'\n'),null);
 assert.equal(firstLoggedKey(stamp+'FAYO_EVIDENCE_KEY='+a+'\n'+stamp+'FAYO_EVIDENCE_KEY='+b+'\n'),a);
});

test('removed test contracts expand to full validation instead of disappearing from the selected set',()=>assert.equal(fixture({'V6_BO/tests/ordinary.test.js':['assert(true)',null]}).level,'L4'));

test('file fingerprints hash actual bytes, not a JSON Buffer representation',()=>assert.equal(hash(Buffer.from('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));

test('a changed test with transitive native process requirements receives the complete runtime',()=>assert.equal(fixture({'V6_BO/tests/forecast.test.js':['require(\"../src/core/forecast\");assert(1)','require(\"../src/core/forecast\");assert(2)']},{'V6_BO/src/core/forecast.js':'require(\"node:child_process\")'}).level,'L4'));

test('full acceptance cannot reuse an environment without a complete transitive ML lock',()=>{const {expected,receipt,run,job}=receiptFixture(),full={...expected,level:'L4'};assert.equal(validateReceipt({...receipt,identity:full},full,run,job,hash(full)),false);});

test('browser parallelism remains opt-in and cannot exceed the proven resource budget',()=>{assert.equal(browserWorkerCount(undefined,8,16*1024**3),1);assert.equal(browserWorkerCount('2',2,7*1024**3),1);assert.equal(browserWorkerCount('2',4,16*1024**3),2);assert.equal(browserWorkerCount('99',8,16*1024**3),1);});

test('unfrozen clock input forbids result reuse without forcing unrelated full tests',()=>{const p=fixture({'V6_BO/tests/ordinary.test.js':['assert(Date.now()>0)','assert(Date.now()>1)']});assert.equal(p.level,'L2');assert.equal(p.clockSensitive,true);const {expected,receipt,run,job}=receiptFixture(),current={...expected,clockSensitive:true};assert.equal(validateReceipt({...receipt,identity:current},current,run,job,hash(current)),false);});

test('automatic semicolon insertion changes the return value and must run the affected test',()=>{
 const file='V6_BO/tests/line-break.test.js';
 for(const newline of ['\n','/*\n*/']){
  const p=fixture({[file]:['function value(){return 1}', 'function value(){return'+newline+'1}']});
  assert.equal(p.level,'L2');
  assert.deepEqual(p.tests,[file]);
 }
});

test('trace unchanged consumers once and retain the removed edge of a changed consumer',()=>{
 const dep='V6_BO/src/core/trend.js',caller='V6_BO/src/core/screen.js',suite='V6_BO/tests/screen.test.js';
 const base={[dep]:'exports.x=1',[caller]:'require("./trend")',[suite]:'require("../src/core/screen")'};
 const next={...base,[dep]:'exports.x=2',[caller]:'exports.y=2'};
 const oldReads=[];
 const plan=impact({changed:[dep,caller],files:new Set(Object.keys(next)),before:f=>base[f],after:f=>next[f],
  readBefore:f=>{oldReads.push(f);return base[f];},readAfter:f=>next[f]});
 assert.ok(plan.tests.includes(suite));
 assert.ok(!oldReads.includes(suite));
});
