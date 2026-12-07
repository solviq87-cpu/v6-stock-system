'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const Release=require('../src/core/release-provenance'),Evidence=require('../src/core/signal-evidence-chain'),Journal=require('../src/core/production-signal-journal');
const appRoot=path.resolve(__dirname,'..'),server=fs.readFileSync(path.join(appRoot,'server.js'),'utf8');
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function take(name){const start=server.indexOf('function '+name+'('),end=server.indexOf('\n}',start);assert.ok(start>=0&&end>start,name);return server.slice(start,end+2);}
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'b48-version-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function context(){
 const sourceManifest=require('../src/core/signal-rule-manifest').buildSignalRuleSourceManifest(appRoot),running=Release.captureRunningRelease({appRoot,appVersion:Release.sourceVersions(appRoot).appVersion});
 return {sourceManifest,running,version:Release.captureSignalVersionContext({appRoot,running,sourceManifest})};
}
function completeInput(c,at=Date.now()+100){return {code:'600000',type:'trendsig',triggerAt:at,capturedAt:at,strategyVersion:'original-rule-version',strategyDependencies:c.sourceManifest,versionContext:c.version,
 quote:{price:10,pct:1,quoteAt:at-1000,receivedAt:at-500,quoteSource:'isolated-provider',quoteFreshness:'fresh'},
 conditions:[{id:'original:threshold',label:'原业务阈值',value:60,threshold:50,operator:'>=',source:'server.js#original',updatedAt:at}],
 conditionCoverage:{status:'complete',scope:'isolated-complete-conditions',producers:['original'],covered:['original:threshold'],missing:[]},
 model:{value:60,kind:'model-estimate',target:'up3Next'},inputs:{bars:[{date:'2026-11-12',close:10}],news:{originalEvidence:[]},qualityEvidence:{canNotify:true}},risk:{invalidWhen:'原失效条件'}};}
function producer(t){
 const dir=root(t),modelRoot=path.join(dir,'learning');fs.mkdirSync(modelRoot);const sourceFile=path.join(appRoot,'learnall.js'),module={exports:{}};
 vm.runInNewContext(fs.readFileSync(sourceFile,'utf8'),{require:createRequire(sourceFile),module,exports:module.exports,__dirname:modelRoot,console:{log(){},warn(){},error(){}},Date,Map,Set,Symbol,Buffer},{filename:sourceFile});
 const learn=module.exports,rows=Array.from({length:240},(_,i)=>{const close=10+i*.03+(i%7===0?1:0);return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:close-.02,close,high:close+.1,low:close-.1,volume:100000+i*1000,amount:1000000+i*10000,pct:0};});
 for(let i=1;i<rows.length;i++)rows[i].pct=(rows[i].close/rows[i-1].close-1)*100;
 const train=n=>learn.ingestAll({'600000':{rows:rows.slice(0,n),limitPct:10,name:'isolated-original-learning'}});
 train(220);let db=learn.load(),now=Date.now()+1000;const c=context();now=Math.max(now,c.running.capturedAt+1);
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const env=vm.createContext({Date:Clock,Map,Symbol,Buffer,require:id=>id.startsWith('./')?require(path.join(appRoot,id)):require(id),path,fs,__dirname:appRoot,
  process:{env:{V6_SIGNAL_EVIDENCE_DIR:path.join(dir,'signals'),V6_NEWS_EVIDENCE_DIR:path.join(dir,'news')}},console:{log(){},warn(){},error(){}},
  LEARNALL:learn,A:require('../analysis'),laDb:()=>db,_laCache:new Map(),LA_CACHE_TTL:600000,LA_DELTA_CAP:12,
  S:{learn:{signals:[],buckets:{}}},todayStr:()=>new Date(now+8*3600000).toISOString().slice(0,10).replaceAll('-',''),
  krowsOf:()=>rows.slice(0,220),probKindOf:()=> 'prob',isTradeDay:()=>true,pruneSignals(){},saveLearn(){},
  probabilityContract:require('../src/core/probability-contract'),empInfo:()=>null,SignalEvidence:Evidence,SignalJournal:Journal,
  SIGNAL_RULE_SOURCE_MANIFEST:c.sourceManifest,SIGNAL_RULE_SOURCE_HASH:c.sourceManifest.fingerprint,SIGNAL_VERSION_CONTEXT:c.version});
 vm.runInContext(['laProb','laWhy','laProbCached','fusedProb','signalCondition','annotateSignalConditions'].map(take).join('\n')+'\nfunction signalGovernanceEvidence(){return undefined;}\n'+['captureProductionSignal','learningSignalExtra','logSignal'].map(take).join('\n'),env);
 const evaluate=(threshold=50)=>{
  const inputRows=rows.slice(0,220),prediction=env.fusedProb('600000','isolated-original-learning',inputRows,'trendsig',60);
  const record={ts:now,code:'600000',type:'trendsig',strategyVersion:'original-rule-version',prob:60,probKind:'model-estimate',eventTarget:'up3Next',_fz:prediction,invalidWhen:'original invalidation'};
  env.annotateSignalConditions(record,'original-fusion',[['ranking','原排序门槛',prediction.prob,threshold,'>=']]);
  const receipt=env.captureProductionSignal(record,{price:10,pct:1,quoteAt:now-1000,receivedAt:now-500,quoteSource:'isolated-provider',quoteFreshness:'fresh'},inputRows,{});
  assert.equal(receipt.evidenceArchiveStatus,'archived');
  const date=new Date(now+8*3600000).toISOString().slice(0,10),saved=Journal.readEvidence(path.join(dir,'signals'),{date,code:'600000',id:receipt.signalId}).records[0].evidence;
  return {receipt,saved,prediction,at:now};
 };
 return {evaluate,learn,rows,context:c,env,advance(){now+=1000;},current:()=>learn.modelFingerprint(db),update(){train(221);db=learn.load();now+=1000;},dir};
}
test('B48 real learnall producer cache fusion capture and private journal retain the same original model source config and contract identities',t=>{
 const f=producer(t),first=f.evaluate(),v=first.saved.versionEvidence;
 assert.equal(first.prediction.learnedModelIdentity.status,'used');assert.equal(v.model.learned.status,'used');assert.equal(v.model.learned.modelFingerprint,f.current());
 assert.equal(v.model.learned.modelFingerprint,crypto.createHash('sha256').update(fs.readFileSync(f.learn.FILE)).digest('hex'));
 assert.equal(v.model.learned.inputFingerprint,hash(f.rows.slice(0,220)));assert.equal(v.model.learned.code,'600000');assert.equal(v.model.learned.target,'up3');
 assert.equal(v.context.source.declaredSourceFingerprint,f.context.sourceManifest.fingerprint);assert.equal(v.context.source.serverSha256,f.context.running.serverSha256);
 assert.ok(v.context.source.declaredFiles.some(file=>file.path==='src/core/release-provenance.js'));
 assert.equal(v.configuration.ruleCount,1);assert.equal(v.configuration.status,'captured-business-parameters');assert.equal(v.configuration.strategyConfigHash,null);
 assert.ok(v.context.contracts.every(c=>c.status==='captured-file'));assert.equal(v.dataContract.originalInputsFingerprint,hash({quote:first.saved.quote,inputs:first.saved.inputs}));
 assert.equal(first.receipt.versionIdentityFingerprint,v.fingerprint);assert.equal(Release.validateSignalVersionIdentity(v,first.saved),true);
 assert.deepEqual(Evidence.createProductionSignalEvidence(first.saved),first.saved,'actual archived version metadata survives original replay unchanged');
 assert.equal(v.model.primaryArtifactStatus,'unknown');assert.equal(v.model.primaryArtifactFingerprint,null);assert.equal(v.signatureVerified,false);assert.equal(v.ciVerified,false);assert.equal(v.canTrade,false);
 assert.equal(v.context.source.sourceSha,null,'development HEAD is never substituted for loaded installed identity');
 const cached=f.env.laProbCached('600000','isolated-original-learning',f.rows.slice(0,220),'up3');
 assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(cached)),'modelFingerprint'),false,'original probability payload remains unchanged');
 t.diagnostic(JSON.stringify({task:'B48',scope:'actual-isolated-learning-and-signal-journal',signalId:first.receipt.signalId,versionIdentityFingerprint:v.fingerprint,
  sourceInventoryFingerprint:v.context.source.declaredSourceFingerprint,serverSha256:v.context.source.serverSha256,
  appliedRulesFingerprint:v.configuration.rulesFingerprint,learnedModelFingerprint:v.model.learned.modelFingerprint,
  modelInputFingerprint:v.model.learned.inputFingerprint,dataContractFingerprint:v.dataContract.contractFingerprint,originalInputsFingerprint:v.dataContract.originalInputsFingerprint,
  primaryArtifactStatus:v.model.primaryArtifactStatus,sourceSha:v.context.source.sourceSha,signatureVerified:false,ciVerified:false,canTrade:false}));
});
test('B48 actual model updates and changed business thresholds produce distinct receipts while old journal bytes and cached model identities stay immutable',t=>{
 const f=producer(t),first=f.evaluate(),oldModel=f.current(),oldJSON=JSON.stringify(first.saved),oldId=first.receipt.signalId;
 f.advance();const changedThreshold=f.evaluate(51);assert.notEqual(changedThreshold.saved.versionEvidence.configuration.rulesFingerprint,first.saved.versionEvidence.configuration.rulesFingerprint);
 assert.equal(changedThreshold.saved.versionEvidence.model.learned.modelFingerprint,oldModel);
 assert.equal(changedThreshold.saved.versionEvidence.model.learned.evaluatedAt,first.saved.versionEvidence.model.learned.evaluatedAt,'same cache preserves original evaluation time');
 f.update();assert.notEqual(f.current(),oldModel);const updated=f.evaluate();assert.equal(updated.saved.versionEvidence.model.learned.modelFingerprint,f.current());
 assert.notEqual(updated.receipt.versionIdentityFingerprint,first.receipt.versionIdentityFingerprint);assert.notEqual(updated.receipt.signalId,oldId);
 const date=new Date(first.at+8*3600000).toISOString().slice(0,10),again=Journal.readEvidence(path.join(f.dir,'signals'),{date,code:'600000',id:oldId}).records[0].evidence;
 assert.equal(JSON.stringify(again),oldJSON);assert.equal(again.versionEvidence.model.learned.modelFingerprint,oldModel);
});
test('B48 absent or unbound learned artifacts stay unknown and a later different bar snapshot cannot borrow the old model input identity',()=>{
 const c=context(),input=completeInput(c),legacy=Evidence.createProductionSignalEvidence(input);
 assert.equal(legacy.versionEvidence.model.learned.status,'unknown');assert.equal(legacy.versionEvidence.model.learned.modelFingerprint,null);
 const model={source:'learnall-predictML',status:'used',code:input.code,target:'up3',modelFingerprint:'a'.repeat(64),inputFingerprint:hash(input.inputs.bars),evaluatedAt:input.triggerAt};
 const bound=Evidence.createProductionSignalEvidence({...input,learnedModelIdentity:model});assert.equal(bound.versionEvidence.model.learned.status,'used');
 input.inputs.bars[0].close=11;const mismatch=Evidence.createProductionSignalEvidence({...input,learnedModelIdentity:model});
 assert.equal(mismatch.versionEvidence.model.learned.status,'unknown');assert.equal(mismatch.versionEvidence.model.learned.modelFingerprint,null);
 assert.equal(Evidence.createProductionSignalEvidence({...input,learnedModelIdentity:{...model,modelFingerprint:'probability:60'}}).versionEvidence.model.learned.status,'unknown');
});
test('B48 original business parameter binding never reads or serializes complete private settings or credentials',()=>{
 const c=context(),input=completeInput(c);input.config={password:'PRIVATE_PASSWORD_NOT_FOR_RECEIPTS',apiKey:'PRIVATE_API_KEY_NOT_FOR_RECEIPTS'};
 input.strategyConfigHash='d'.repeat(64);const e=Evidence.createProductionSignalEvidence(input);
 assert.equal(e.versionEvidence.configuration.strategyConfigHash,'d'.repeat(64));assert.doesNotMatch(JSON.stringify(e),/PRIVATE_PASSWORD|PRIVATE_API_KEY|apiKey|password/);
 assert.ok(e.versionEvidence.context.source.declaredFiles.every(f=>f.path!=='config.json'));
});
test('B48 replay detects transplanted source configuration contract and model bindings even when outer archive hashes are recomputed',t=>{
 const c=context(),input=completeInput(c),e=Evidence.createProductionSignalEvidence(input);assert.equal(e.status,'recorded');
 const rebuild=value=>{const {signalId,evidenceFingerprint,...payload}=value;const digest=hash(payload);return {...payload,signalId:digest,evidenceFingerprint:digest};};
 for(const change of [v=>v.signal.code='000001',v=>v.configuration.rulesFingerprint='b'.repeat(64),v=>v.model.evaluatorSourceFingerprint='c'.repeat(64),v=>v.dataContract.contractFingerprint='d'.repeat(64)]){
  const altered=structuredClone(e);change(altered.versionEvidence);const {fingerprint,...payload}=altered.versionEvidence;altered.versionEvidence.fingerprint=hash(payload);
  const forged=rebuild(altered);assert.equal(Evidence.validateProductionSignalEvidence(forged).ok,true,'outer hash alone is only integrity');
  assert.equal(Evidence.reviewProductionSignalEvidence(forged).status,'contradiction');
  assert.throws(()=>Journal.appendEvidence(path.join(root(t),'signals'),forged,{clock:()=>input.triggerAt}),/声明与原始内容/);
 }
});
test('B48 startup source mismatch missing contract files and future source clocks remain explicit without retroactively changing legacy hashes',t=>{
 const c=context(),dir=root(t),running={...c.running,capturedAt:Date.now()+100000},version=Release.captureSignalVersionContext({appRoot:dir,running,sourceManifest:c.sourceManifest});
 assert.ok(version.contracts.every(f=>f.status==='unknown'&&f.sha256===null));
 const input=completeInput(c),old={...input};delete old.versionContext;const legacy=Evidence.createProductionSignalEvidence(old);
 assert.equal(Object.hasOwn(legacy,'versionEvidence'),false);assert.deepEqual(Evidence.createProductionSignalEvidence(legacy),legacy);
 const bad=Evidence.createProductionSignalEvidence({...input,versionContext:version});assert.equal(bad.versionEvidence.status,'unavailable');assert.ok(bad.missingReasons.includes('INVALID_VERSION_IDENTITY_BINDING'));
 const different=Evidence.createProductionSignalEvidence({...input,strategyDependencies:{...input.strategyDependencies,fingerprint:'f'.repeat(64)}});
 assert.equal(different.versionEvidence.status,'unavailable');assert.equal(different.canTrade,false);
 assert.equal(JSON.stringify(Evidence.createProductionSignalEvidence(legacy)),JSON.stringify(legacy));
});
test('B48 actual strategy consumer learningSignalExtra and logSignal retain the original configuration hash in the archived version binding',t=>{
 const f=producer(t),candidate=require('../src/strategy/strategy-service').evaluateCandidate({stock:{code:'600000',name:'isolated-original-learning',price:10,bars:f.rows.slice(0,220)}});
 assert.match(candidate.strategyConfigHash,/^[a-f0-9]{64}$/);assert.ok(candidate.strategyVersion);
 const source={...candidate,code:'600000',price:10,quoteAt:f.env.Date.now()-1000,receivedAt:f.env.Date.now()-500,quoteSource:'isolated-provider',quoteFreshness:'fresh',invalidWhen:'original invalidation'};
 const logged=f.env.logSignal('trendsig','600000','isolated-original-learning',10,60,f.env.learningSignalExtra(source));
 assert.equal(logged.evidenceArchiveStatus,'archived');
 const date=new Date(f.env.Date.now()+8*3600000).toISOString().slice(0,10),file=path.join(f.dir,'signals',date,'600000',logged.signalId+'.json'),bytes=fs.readFileSync(file);
 const saved=Journal.readEvidence(path.join(f.dir,'signals'),{date,code:'600000',id:logged.signalId}).records[0].evidence;
 assert.equal(saved.inputs.metrics.originalRecord.strategyConfigHash,candidate.strategyConfigHash);
 assert.equal(saved.versionEvidence.configuration.strategyConfigHash,candidate.strategyConfigHash);
 assert.equal(saved.strategyVersion,candidate.strategyVersion);assert.equal(saved.versionEvidence.model.learned.status,'used');
 assert.deepEqual(Evidence.createProductionSignalEvidence(saved),saved);
 f.advance();const absent={...source};delete absent.strategyConfigHash;
 const later=f.env.logSignal('trendsig','600000','isolated-original-learning',10,60,f.env.learningSignalExtra(absent));
 const unknown=Journal.readEvidence(path.join(f.dir,'signals'),{date,code:'600000',id:later.signalId}).records[0].evidence;
 assert.equal(unknown.versionEvidence.configuration.strategyConfigHash,null);assert.deepEqual(fs.readFileSync(file),bytes);
});
test('B48 learned model target must match the original event contract and a rehashed wrong-target binding is rejected',()=>{
 const c=context(),input=completeInput(c),model={source:'learnall-predictML',status:'used',code:input.code,target:'up3',modelFingerprint:'a'.repeat(64),inputFingerprint:hash(input.inputs.bars),evaluatedAt:input.triggerAt};
 const valid=Evidence.createProductionSignalEvidence({...input,learnedModelIdentity:model});assert.equal(valid.versionEvidence.model.learned.status,'used');
 for(const [type,target,learnedTarget] of [['trendsig','up3Next','zt'],['yier','ztNext','up3'],['auczt','ztToday','zt'],['trendsig',null,'up3'],['trendsig','unknown','up3'],['trendsig','ztNext','zt']]){
  const e=Evidence.createProductionSignalEvidence({...input,type,model:{...input.model,target},learnedModelIdentity:{...model,target:learnedTarget}});
  assert.equal(e.versionEvidence.model.learned.status,'unknown',JSON.stringify([type,target,learnedTarget]));assert.equal(e.versionEvidence.model.learned.modelFingerprint,null);
 }
 const same=Evidence.createProductionSignalEvidence({...input,type:'yier',model:{...input.model,target:'ztNext'},learnedModelIdentity:{...model,target:'zt'}});assert.equal(same.versionEvidence.model.learned.status,'used');
 const altered=structuredClone(valid);altered.versionEvidence.model.learned.target='zt';
 const {fingerprint,...versionPayload}=altered.versionEvidence;altered.versionEvidence.fingerprint=hash(versionPayload);
 const {signalId,evidenceFingerprint,...payload}=altered;const digest=hash(payload),forged={...payload,signalId:digest,evidenceFingerprint:digest};
 assert.equal(Evidence.validateProductionSignalEvidence(forged).ok,true);assert.equal(Release.validateSignalVersionIdentity(forged.versionEvidence,forged),false);
 assert.equal(Evidence.reviewProductionSignalEvidence(forged).status,'contradiction');assert.deepEqual(Evidence.createProductionSignalEvidence(valid),valid);
});
