'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {METRICS,evaluateProductQuality,fingerprintPlan,summarize}=require('../src/core/product-quality-evaluation');
const {readInput}=require('../scripts/audit-product-quality');
const revision='a'.repeat(40),window={start:'2026-11-01T00:00:00Z',end:'2026-11-20T00:00:00Z'};
const base=()=>({revision,window,asOf:'2026-11-26T00:00:00Z',scope:{kind:'isolated-test',population:'frozen-test-cases'},plan:{version:'q1',registeredAt:'2026-10-31T00:00:00Z',criteria:{}},observations:[]});
const lowerIsBetter=new Set(["oos-drawdown","alert-false-positive","alert-missed-event","probability-brier","operation-duration","misoperation-rate","operation-failure","pipeline-latency","recovery-duration","issue-recurrence"]);
function add(x,id,overrides={}){const m=METRICS.find(m=>m.id===id);x.plan.criteria[id]={operator:lowerIsBetter.has(id)?'lte':'gte',threshold:lowerIsBetter.has(id)?0:m.kind==='rate'?1:0,minimumSamples:2};x.observations.push({metricId:id,revision,planVersion:'q1',window,scopeKind:x.scope.kind,population:x.scope.population,unit:m.unit,evidenceRefs:[{id:'fixture',sha256:'b'.repeat(64)}],...(m.kind==='rate'?{numerator:2,denominator:2,sampleCount:2}:{samples:[1,2],expectedCount:2}),...overrides});for(const o of x.observations)o.planFingerprint=fingerprintPlan(x.plan);return x;}
const row=(report,id)=>report.dimensions.flatMap(d=>d.metrics).find(m=>m.id===id);
test('empty evidence preserves all seven dimensions and full denominator without a score',()=>{const x=base(),r=evaluateProductQuality(x);assert.equal(r.dimensions.length,7);assert.equal(r.coverage.total,METRICS.length);assert.equal(r.coverage.unknown,METRICS.length);assert.equal(r.coverage.ratio,0);assert.equal(r.overallScore,null);assert.equal(r.probability,null);assert.equal(r.canTrade,false);assert.equal(r.canDeploy,false);assert.equal(r.criticalReview.state,'unverified');});
test('one known success is not renormalized to a complete score',()=>{const r=evaluateProductQuality(add(base(),'task-completion'));assert.equal(r.coverage.evaluated,1);assert.equal(r.coverage.ratio,1/METRICS.length);assert.equal(row(r,'task-completion').status,'pass');assert.equal(r.continuousOperationCertified,false);});
test('missing observations stay in the denominator and remain unknown',()=>{const r=row(evaluateProductQuality(add(base(),'required-field-coverage',{numerator:2,sampleCount:2,denominator:3})),'required-field-coverage');assert.equal(r.denominator,3);assert.equal(r.value,2/3);assert.equal(r.missingCount,1);assert.equal(r.status,'unknown');});
test('unknown, zero population and invalid counts are different from genuine zero success',()=>{for(const numerator of [null,undefined])assert.equal(row(evaluateProductQuality(add(base(),'task-completion',{numerator})),'task-completion').status,'unknown');const zero=row(evaluateProductQuality(add(base(),'task-completion',{numerator:0})),'task-completion');assert.equal(zero.value,0);assert.equal(zero.status,'fail');assert.equal(row(evaluateProductQuality(add(base(),'task-completion',{numerator:0,sampleCount:0,denominator:0})),'task-completion').status,'unknown');});
test('mismatched revision, plan, environment, population or window cannot inherit evidence',()=>{for(const change of [{revision:'c'.repeat(40)},{planVersion:'old'},{scopeKind:'real-market-paper'},{population:'winners-only'},{window:{...window,end:'2026-11-21T00:00:00Z'}}])assert.equal(row(evaluateProductQuality(add(base(),'task-completion',change)),'task-completion').status,'unknown');});
test('late plan, immature window and inadequate sample remain unassessed',()=>{for(const alter of [x=>x.plan.registeredAt='2026-11-02T00:00:00Z',x=>x.asOf='2026-11-02T00:00:00Z',x=>x.plan.criteria['task-completion'].minimumSamples=3]){const x=add(base(),'task-completion');alter(x);assert.equal(row(evaluateProductQuality(x),'task-completion').status,'unknown');}});
test('critical failure blocks even amid missing samples, an open window and other high results',()=>{const x=add(add(base(),'task-completion'),'ledger-reconciliation',{numerator:1,sampleCount:2,denominator:3});x.asOf='2026-11-02T00:00:00Z';const r=evaluateProductQuality(x);assert.equal(r.criticalReview.state,'blocked');assert.deepEqual(r.criticalReview.failed,['ledger-reconciliation']);assert.equal(row(r,'ledger-reconciliation').missingCount,1);});
test('all safety checks passing only permits independent review and never execution or release',()=>{const x=base();for(const m of METRICS.filter(m=>m.critical))add(x,m.id);const r=evaluateProductQuality(x);assert.equal(r.criticalReview.state,'eligible-for-independent-review');assert.equal(r.authorizesExecution,false);assert.equal(r.canDeploy,false);assert.ok(r.coverage.unknown>0);});
test('not applicable requires preregistered reason and reviewer and remains in coverage denominator',()=>{const x=base();x.plan.criteria['probability-brier']={notApplicable:{reason:'此版本不展示概率',reviewedBy:'reviewer-id'}};const r=evaluateProductQuality(x);assert.equal(r.coverage.notApplicable,1);assert.equal(r.coverage.total,METRICS.length);assert.equal(r.coverage.ratio,0);x.plan.criteria['ledger-reconciliation']={notApplicable:{reason:'没有证据',reviewedBy:'reviewer-id'}};assert.throws(()=>evaluateProductQuality(x),/关键安全/);});
test('safety thresholds cannot be weakened and duplicate or invented metrics are rejected',()=>{const x=add(base(),'stale-quote-rejection');x.plan.criteria['stale-quote-rejection'].threshold=.9;assert.throws(()=>evaluateProductQuality(x),/放宽/);const y=add(base(),'task-completion');y.observations.push({...y.observations[0]});assert.throws(()=>evaluateProductQuality(y),/重复/);const z=base();z.plan.criteria.fake={};assert.throws(()=>evaluateProductQuality(z),/未知/);});
test('sample distribution exposes count and quantiles; timer configuration is not a measurement',()=>{const x=add(base(),'pipeline-latency',{samples:[1,2,3,4,100],expectedCount:5});x.plan.criteria['pipeline-latency']={operator:'lte',threshold:50,minimumSamples:5};x.observations[0].planFingerprint=fingerprintPlan(x.plan);const r=row(evaluateProductQuality(x),'pipeline-latency');assert.equal(r.value,100);assert.equal(r.status,'fail');assert.deepEqual(r.distribution,{count:5,min:1,max:100,mean:22,p50:3,p95:100,p99:100});x.observations[0].samples=null;assert.equal(row(evaluateProductQuality(x),'pipeline-latency').status,'unknown');});
test('cost basis, complete review universe and independent calibration evidence are mandatory',()=>{for(const id of ['oos-net-return','oos-drawdown','heldout-improvement','alert-false-positive','alert-missed-event','probability-brier'])assert.equal(row(evaluateProductQuality(add(base(),id)),id).status,'unknown');const x=add(base(),'oos-net-return',{costBasis:'net-after-fees-slippage',samples:[-.05,.02]});assert.equal(row(evaluateProductQuality(x),'oos-net-return').status,'fail');});
test('references need exact hashes, timestamps need valid calendar dates and plans are fingerprinted',()=>{const x=add(base(),'task-completion',{evidenceRefs:[{id:'only-a-claim'}]});assert.equal(row(evaluateProductQuality(x),'task-completion').status,'unknown');x.asOf='2026-02-30T00:00:00Z';assert.throws(()=>evaluateProductQuality(x),/时间/);const a=base(),b=base();b.plan.version='q2';assert.notEqual(evaluateProductQuality(a).planFingerprint,evaluateProductQuality(b).planFingerprint);});
test('CLI reads only an explicit bounded input, makes no writes and signals a known critical failure',t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-product-quality-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'evidence.json'),x=add(base(),'permission-rejection',{numerator:1});fs.writeFileSync(file,JSON.stringify(x));const before=fs.readFileSync(file);const out=spawnSync(process.execPath,[path.join(__dirname,'../scripts/audit-product-quality.js'),'--input',file],{encoding:'utf8',timeout:5000});assert.equal(out.status,2,out.stderr);assert.equal(JSON.parse(out.stdout).criticalReview.state,'blocked');assert.deepEqual(fs.readFileSync(file),before);assert.deepEqual(fs.readdirSync(dir),['evidence.json']);const link=path.join(dir,'link');fs.symlinkSync(file,link);assert.throws(()=>readInput(link),/符号链接/);fs.writeFileSync(file,'{"secret":"do-not-echo-this"');assert.throws(()=>readInput(file),e=>e.message==='评价输入不是合法JSON');fs.writeFileSync(file,'x'.repeat(1024*1024+1));assert.throws(()=>readInput(file),/1MiB/);});

test('finite extreme samples never serialize a passing Infinity as null',()=>{assert.equal(summarize([Number.MAX_VALUE,Number.MAX_VALUE]).mean,Number.MAX_VALUE);assert.equal(summarize([-Number.MAX_VALUE,Number.MAX_VALUE]).mean,0);const x=add(base(),'oos-net-return',{samples:[Number.MAX_VALUE,Number.MAX_VALUE],costBasis:'net-after-fees-slippage'});const r=row(evaluateProductQuality(x),'oos-net-return');assert.equal(r.status,'pass');assert.equal(JSON.parse(JSON.stringify(r)).value,Number.MAX_VALUE);});
test('late, missing or changed plans cannot hide a current version safety failure',()=>{for(const alter of [x=>x.plan.registeredAt='2026-11-02T00:00:00Z',x=>delete x.plan.criteria['permission-rejection'],x=>x.plan=null,x=>x.observations[0].planFingerprint='c'.repeat(64)]){const x=add(base(),'permission-rejection',{numerator:1});alter(x);assert.equal(evaluateProductQuality(x).criticalReview.state,'blocked');}});
test('editing a threshold under the same version cannot inherit frozen observations',()=>{const x=add(base(),'task-completion',{numerator:1});assert.equal(row(evaluateProductQuality(x),'task-completion').status,'fail');x.plan.criteria['task-completion'].threshold=.5;assert.equal(row(evaluateProductQuality(x),'task-completion').status,'unknown');});
test('FIFO and device files are rejected before a blocking read',t=>{if(process.platform==='win32')return t.skip('requires POSIX FIFO');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quality-fifo-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'pipe');const made=spawnSync('mkfifo',[file]);assert.equal(made.status,0);const out=spawnSync(process.execPath,[path.join(__dirname,'../scripts/audit-product-quality.js'),'--input',file],{encoding:'utf8',timeout:1000});assert.equal(out.error,undefined);assert.equal(out.status,1);assert.match(out.stderr,/普通JSON/);assert.throws(()=>readInput('/dev/zero'),/普通JSON/);});

test('metric semantics reject reversed comparators across all thirty definitions',()=>{
 for(const m of METRICS){
  const x=add(base(),m.id);const c=x.plan.criteria[m.id];c.operator=lowerIsBetter.has(m.id)?'gte':'lte';
  x.observations[0].planFingerprint=fingerprintPlan(x.plan);
  assert.throws(()=>evaluateProductQuality(x),/方向|放宽/,m.id);
 }
});
test('ratio and latency sample thresholds must match their units, while net improvement can be negative',()=>{
 for(const [id,threshold] of [['oos-drawdown',1.01],['probability-brier',-0.1],['pipeline-latency',-1],['recovery-duration',-1]]){
  const x=add(base(),id);x.plan.criteria[id].threshold=threshold;x.observations[0].planFingerprint=fingerprintPlan(x.plan);
  assert.throws(()=>evaluateProductQuality(x),/阈值/,id);
 }
 const x=add(base(),'heldout-improvement',{samples:[-.03,-.01],costBasis:'net-after-fees-slippage'});
 x.plan.criteria['heldout-improvement'].threshold=-.03;x.observations[0].planFingerprint=fingerprintPlan(x.plan);
 assert.equal(row(evaluateProductQuality(x),'heldout-improvement').status,'pass');
 const y=add(base(),'probability-brier',{samples:[.04,.16],independentCalibrationSample:true});
 y.plan.criteria['probability-brier'].threshold=.15;y.observations[0].planFingerprint=fingerprintPlan(y.plan);
 assert.equal(row(evaluateProductQuality(y),'probability-brier').status,'pass');
});
test('a partial zero failure ratio is only a lower bound, not a certified zero rate',()=>{
 const partial=row(evaluateProductQuality(add(base(),'operation-failure',{numerator:0,sampleCount:2,denominator:3})),'operation-failure');
 assert.equal(partial.status,'unknown');assert.equal(partial.value,0);assert.deepEqual(partial.rateBounds,{min:0,max:1/3});
 assert.equal(partial.valueBasis,'observed-numerator-over-expected-denominator-lower-bound');
 const complete=row(evaluateProductQuality(add(base(),'operation-failure',{numerator:0,sampleCount:3,denominator:3})),'operation-failure');
 assert.equal(complete.status,'pass');assert.deepEqual(complete.rateBounds,{min:0,max:0});assert.equal(complete.valueBasis,'complete-rate');
 const absent=row(evaluateProductQuality(add(base(),'operation-failure',{numerator:0,sampleCount:0,denominator:3})),'operation-failure');
 assert.equal(absent.value,null);assert.equal(absent.rateBounds,null);assert.equal(absent.valueBasis,null);
});
test('as-of earlier than the observation window cannot claim future critical failures',()=>{
 const x=add(base(),'permission-rejection',{numerator:1});x.asOf='2026-10-30T00:00:00Z';
 const r=evaluateProductQuality(x),m=row(r,'permission-rejection');
 assert.equal(r.criticalReview.state,'unverified');assert.equal(m.status,'unknown');assert.equal(m.value,null);assert.deepEqual(m.evidenceRefs,[]);
 x.asOf='2026-11-02T00:00:00Z';assert.equal(evaluateProductQuality(x).criticalReview.state,'blocked');
});
test('conflicting hashes for one evidence identity cannot certify a result',()=>{
 const x=add(base(),'task-completion',{evidenceRefs:[{id:'same',sha256:'b'.repeat(64)},{id:'same',sha256:'c'.repeat(64)}]});
 const m=row(evaluateProductQuality(x),'task-completion');assert.equal(m.status,'unknown');assert.equal(m.value,null);assert.match(m.reason,/哈希/);
 x.observations[0].evidenceRefs[1].sha256='b'.repeat(64);
 const r=row(evaluateProductQuality(x),'task-completion');assert.equal(r.status,'pass');assert.equal(r.evidenceRefs.length,1);
});
test('sparse sample arrays are invalid and incomplete distributions are explicitly labelled',()=>{
 const x=add(base(),'pipeline-latency',{samples:new Array(2),expectedCount:2});
 const m=row(evaluateProductQuality(x),'pipeline-latency');assert.equal(m.status,'unknown');assert.equal(m.distribution,null);
 x.observations[0].samples=[1];x.observations[0].expectedCount=2;
 const partial=row(evaluateProductQuality(x),'pipeline-latency');assert.equal(partial.status,'unknown');assert.equal(partial.valueBasis,'partial-sample-statistic');
});

test('cross-metric conflicting evidence identity cannot turn a critical gate green',()=>{
 const x=add(add(base(),'task-completion'),'permission-rejection',{evidenceRefs:[{id:'fixture',sha256:'c'.repeat(64)}]});
 const r=evaluateProductQuality(x);assert.equal(r.evidenceConflicts.length,1);
 assert.equal(row(r,'task-completion').status,'unknown');assert.equal(row(r,'permission-rejection').status,'unknown');
 assert.equal(r.criticalReview.state,'blocked');assert.deepEqual(r.criticalReview.conflicted,['permission-rejection']);
 assert.equal(r.evidenceGrades.engineeringReliability.grade,'D');assert.equal(r.evidenceGrades.aggregateGrade,null);
});
test('passing declared safety metrics are not independent A/S or current opportunity proof',()=>{
 const x=base();for(const m of METRICS.filter(m=>m.critical))add(x,m.id);
 const r=evaluateProductQuality(x);assert.equal(r.criticalReview.state,'eligible-for-independent-review');
 assert.equal(r.evidenceGrades.highestGradeFromDeclaredInputs,'C');assert.equal(r.evidenceGrades.independentHigherGradeVerified,false);
 assert.equal(r.evidenceGrades.currentOpportunity.grade,'D');assert.equal(r.evidenceGrades.probability,null);
});
