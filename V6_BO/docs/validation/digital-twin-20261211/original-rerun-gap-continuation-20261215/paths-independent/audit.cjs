// Git object identity and one artificial workbench digest probe. No market study.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const root='/workspace/original-path-coverage/V6_BO',load=createRequire(path.join(root,'server.js'));
const h='750bd4f0110068a1a7b214d5282e02407d786b0a',base='e679f283742ad29217e9d859071502b79d498408',first='3aa83231e91f747cfb5d57521b18e229425cad90';
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,maxBuffer:16e6}),object=(rev,f)=>git('show',rev+':V6_BO/'+f);
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex'),digest=x=>hash(JSON.stringify(x));
const tree=git('rev-parse',h+'^{tree}').toString().trim();
assert.equal(tree,'f8d141036977abf0bc84191fbd58502b4c564c76');assert.equal(git('rev-parse',h+'^').toString().trim(),base);
const rootDoc='docs/validation/digital-twin-20261211/',docs=rootDoc+'original-research-paths-20261215/';
const wb='src/core/complete-workbench.js',reg='src/core/strategy-registry-coverage.js',spec='tests/dtl-final-evaluation-consumer.test.js';
const files=git('diff','--name-only',base,h).toString().trim().split('\n').map(x=>x.replace(/^V6_BO\//,''));
assert.deepEqual(files.sort(),[wb,reg,spec,...['README.md','before.txt','after.txt','baseline-digests.txt'].map(n=>docs+n)].sort());
assert(object(h,spec).toString().startsWith(object(base,spec).toString()));
const src=object(h,wb).toString(),f=src.slice(src.indexOf('function researchPathCoverage('),src.indexOf('function runCompleteWorkbench('));
assert(src.includes('researchPathCoverage(publicRuleForwardAudit,payload.publicRuleAuditOptions,native.dataFingerprint)'));
const earlier=object(first,rootDoc+'ACCEPTANCE_80.md').toString(),latest=object(h,rootDoc+'ACCEPTANCE_80.md').toString();
const ids=['27.a','31.b','51.a','51.b','51.c','51.d'];
for(const id of ids){
 const original=x=>x.split('\n').find(v=>v.startsWith('- `'+id+'`')).split('。')[0];assert.equal(original(earlier),original(latest));
}
const oldSources=['public-rule-forward-audit','open-source-research-signals','linked-factor-research','quality-volume-reversal-research','signal-confirmation-research','research36-family-comparison'].map(x=>'src/strategy/'+x+'.js').concat('src/core/adaptive-market-lab.js');
const evidence={head:h,base,tree,first,oldSources:{},fingerprints:{}};
for(const file of [...oldSources,wb,reg,spec,'src/core/research-explanation-projection.js','src/strategy/research36.js','src/core/native-strategy-daily-runner.js']){
 assert(fs.readFileSync(path.join(root,file)).equals(object(h,file)));
 if(oldSources.includes(file)){
  assert(object(first,file).equals(object(h,file)));assert(object(base,file).equals(object(h,file)));evidence.oldSources[file]=hash(object(h,file));
 }
}
const registry=load('./src/core/strategy-registry-coverage'),paths=registry.existingResearchRulePaths();
const native=registry.buildStrategyRegistry(),publicIds=paths.publicRules.map(r=>r.sourceId);
assert.equal(native.entries.length,54);assert.equal(native.systems.length,4);assert.equal(new Set(publicIds).size,10);
assert(publicIds.every(id=>!native.entries.some(e=>e.sourceId===id)));
assert.deepEqual(paths.adaptiveRules.map(x=>x.sourceId),native.unclassified.map(x=>x.sourceId));
assert.deepEqual(paths.publicRules.map(x=>x.option),[null,null,...Array(3).fill('includeLinkedRules'),...Array(3).fill('includeQualityRules'),...Array(2).fill('includeSignalConfirmation')]);
assert.equal(paths.publicRules.filter(x=>x.alias).length,8);
const ledger=paths.publicRules.filter(x=>x.ledgerRoute);assert.equal(ledger.length,1);
assert.equal(ledger[0].alias,load('./src/strategy/research36-family-comparison').NATIVE_REVERSAL);
assert.equal(ledger[0].sourceId,'rsv14_reversal_confirmation');assert.equal(ledger[0].ledgerRoute.status,'not-run');
let calls=0,adaptiveCalls=0,originalAudit;
const adaptive=load('./src/core/adaptive-market-lab'),forward=load('./src/strategy/public-rule-forward-audit');
const evaluate=forward.evaluatePublicRuleForwardAudit;
forward.evaluatePublicRuleForwardAudit=(...args)=>{calls++;return originalAudit=evaluate(...args);};
adaptive.runAdaptiveResearch=()=>{adaptiveCalls++;throw Error('workbench must not start adaptive research');};
const {runCompleteWorkbench}=load('./src/core/complete-workbench');
const history=new Function(object(h,spec).toString().split('\n').find(x=>x.startsWith('function history('))+';return history();')();
history.priceAdjustment={mode:'unadjusted',provider:'fixture'};
const options={windows:1,testDays:8,horizons:[1,3],includeLinkedRules:true,includeQualityRules:true,includeSignalConfirmation:true};
const forged={mode:'frozen-public-rule-forward-audit',datasetFingerprint:digest(history),rules:[{id:'invented'}]};
const r=runCompleteWorkbench({history,validatePublicRules:true,publicRuleAuditOptions:options,publicRuleForwardAudit:forged,adaptive:{status:'audited'}});
const final=r.finalEvaluation80,scope=final.existingResearchPaths,pub=scope.publicAudit;
assert.equal(calls,1);assert.equal(adaptiveCalls,0);assert.strictEqual(originalAudit,r.publicRuleForwardAudit);
assert.equal(pub.datasetFingerprint,digest(history));assert.equal(pub.datasetFingerprint,final.dataFingerprint);
assert.deepEqual(pub.rules.map(x=>x.sourceId),originalAudit.rules.map(x=>x.id));
assert.equal(pub.status,'audited');assert.equal(scope.adaptive.status,'not-run');
assert.equal(scope.fairComparisonVerified,false);assert.equal(scope.addedToLeafMatrices,false);
assert.equal(scope.canTrade,false);assert.deepEqual(scope.originalConditions,ids);
assert.strictEqual(pub.configuration,originalAudit.configuration);
for(const r of pub.rules){
 const original=originalAudit.rules.find(x=>x.id===r.sourceId);
 assert.equal(original.label,r.label);assert.strictEqual(r.byHorizon,original.byHorizon);
 assert.strictEqual(r.byMarketRegime,original.byMarketRegime);assert.strictEqual(r.inputDiagnostics,originalAudit.ruleInputDiagnostics?.[original.id]??null);
 assert.equal(r.outcomeStatus,Object.values(original.byHorizon).some(x=>x.modeled>0)?'modeled':'unknown');
}
for(const record of object(h,docs+'baseline-digests.txt').toString().trim().split('\n')){
 const [key,size,expected]=record.split(' '),item=key==='strategyRegistry'?r.strategies.strategyRegistry:key==='publicRuleForwardAudit'?originalAudit:final[key];
 const b=Buffer.from(JSON.stringify(item));assert.equal(b.length,Number(size));assert.equal(hash(b),expected);
 evidence.fingerprints[key]=[b.length,hash(b)];
}
// Original private projection with previously produced output. No extra audit call.
const project=new Function('existingResearchRulePaths',f+';return researchPathCoverage;')(registry.existingResearchRulePaths);
const count=(p,status)=>p.publicAudit.rules.filter(x=>x.status===status).length;
const disabled=project(undefined,options,digest(history));
assert.equal(count(disabled,'not-run'),10);
const mismatch=project(originalAudit,options,'f'.repeat(64));
assert.equal(count(mismatch,'unavailable'),10);
assert(mismatch.publicAudit.rules.every(r=>r.outcomeStatus==='unknown'&&r.byHorizon===null&&r.byMarketRegime===null));
const unavailable=project({mode:originalAudit.mode,status:'unavailable',datasetFingerprint:digest(history),rules:originalAudit.rules},{},digest(history));
assert.equal(count(unavailable,'unavailable'),2);assert.equal(count(unavailable,'not-run'),8);
const after=object(h,docs+'after.txt').toString();assert(after.includes('ℹ pass 17')&&after.includes('ℹ fail 0'));
Object.assign(evidence,{calls,adaptiveCalls,disabled:count(disabled,'not-run'),mismatched:count(mismatch,'unavailable'),unavailableDefault:count(unavailable,'unavailable'),publicIds,ledgerAlias:ledger[0].alias,adaptive:paths.adaptiveRules.map(r=>r.sourceId),inheritedTests:17});
console.log(JSON.stringify(evidence,null,2));
