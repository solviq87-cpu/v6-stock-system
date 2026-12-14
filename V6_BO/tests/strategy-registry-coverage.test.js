'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildStrategyRegistry,summarizeSubStrategyCoverage,gptSubStrategies}=require('../src/core/strategy-registry-coverage');
const {runNativeDaily}=require('../src/core/native-strategy-daily-runner');
const pack=require('../strategies/a-share-strategy-pack.json');

test('registry enumerates source-derivable systems and GPT sub-strategies, scope pending owner ruling',()=>{
 const r=buildStrategyRegistry();
 assert.deepEqual(r.systems.map(s=>s.system),['fourteen','bazi','gpt','python']);
 assert.equal(r.gptSubStrategies.length,pack.strategies.length);
 assert.deepEqual(r.gptSubStrategies.map(s=>s.name),pack.strategies.map(s=>s.name));
 assert.equal(r.registryScope,'source-enumerable-native-only');
 assert.equal(r.completeness,'pending-owner-ruling');
 assert.deepEqual(r.duplicateIdentities,[]);
 for(const s of r.gptSubStrategies){assert.ok(s.identity);assert.ok(s.requiredFields.length);}
});

test('coverage summary: missing rows are unknown, unregistered rows counted separately',()=>{
 const subs=gptSubStrategies();
 const c=summarizeSubStrategyCoverage([{identity:subs[0].identity,verdict:'pass'},{identity:'nope',verdict:'pass'}]);
 assert.equal(c.registered,subs.length);assert.equal(c.unregisteredRows,1);
 assert.equal(c.byIdentity[subs[0].identity].pass,1);
 assert.equal(c.byIdentity[subs[1].identity].evaluated,0);
});

test('runner retains sub-strategy coverage without fabricating GPT results',()=>{
 const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const history={source:'fixture',asOf:dates.at(-1),splitDay:32,stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
 const r=runNativeDaily(history,{splitDay:32});
 assert.equal(r.coverage.gpt.unknown,40);
 assert.equal(r.subStrategyCoverage.registered,pack.strategies.length);
 for(const slot of Object.values(r.subStrategyCoverage.byIdentity)){
   assert.equal(slot.unknown,40);assert.equal(slot.pass,0);assert.equal(slot.evaluated,0);
 }
 assert.equal(r.subStrategyDetails[0].subStrategies.length,pack.strategies.length);
 assert.equal(r.strategyRegistry.completeness,'pending-owner-ruling');
});

test('complete same-session GPT snapshot evaluates every registered sub-strategy',()=>{
 const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const history={source:'fixture',asOf:dates.at(-1),splitDay:32,stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10,high:11,low:9,close:10,volume:10000}))}]};
 const fields=[...new Set(pack.strategies.flatMap(s=>s.rules.map(r=>r.field)))];
 const gptSnapshot=Object.fromEntries(fields.map(f=>[f,f==='riskScore'?10:90]));
 const market={breadthScore:80,indexTrendScore:80,marketVolumeScore:80,riskScore:10,volatilityScore:20,sentimentScore:80};
 const snapshots={[`000001/${dates[39]}`]:{symbol:'000001',observedThrough:dates[39],gptSnapshotObservedThrough:dates[39],marketObservedThrough:dates[39],gptSnapshot,market}};
 const r=runNativeDaily(history,{splitDay:32,snapshots});
 const subs=r.subStrategyDetails[39].subStrategies;
 assert.equal(subs.length,pack.strategies.length);
 assert.ok(subs.every(s=>s.verdict==='pass'||s.verdict==='fail'));
 for(const slot of Object.values(r.subStrategyCoverage.byIdentity))assert.equal(slot.evaluated,1);
});

test('declared leaves: 8 wired native + 3 engine-wired bars-only playbooks + 43 not-wired, completeness never complete',()=>{
 const r=buildStrategyRegistry();
 assert.equal(r.declaredLeafCount,54);assert.equal(r.wiredLeafCount,8);assert.equal(r.engineWiredLeafCount,3);assert.equal(r.notWiredLeafCount,43);
 assert.equal(new Set(r.entries.map(e=>e.declaredKey)).size,54);
 // Declared keys are not formal strategy numbers: no entry mints a strategyId,
 // sourceId is verbatim-or-null, GPT pack subs keep the original identity.
 assert.ok(r.entries.every(e=>!Object.hasOwn(e,'strategyId')&&e.identityBasis==='declared-key-not-formal-strategy-id'));
 assert.ok(r.entries.filter(e=>e.declaredKey.startsWith('gpt:')).every(e=>e.sourceId===null&&typeof e.identity==='string'));
 assert.ok(r.entries.filter(e=>e.tier==='research36').every(e=>e.declaredKey==='research36:'+e.sourceId));
 assert.ok(r.unclassified.every(e=>e.identityBasis==='declared-key-not-formal-strategy-id'&&e.sourceId));
 assert.ok(r.entries.filter(e=>e.supportStatus==='not-wired').every(e=>e.classification==='research'));
 assert.equal(r.commonDenominator.benchmarkStatus,'unknown-pending-qs');
 assert.ok(r.pendingRatification.length>=5);
 const c=summarizeSubStrategyCoverage([]);
 assert.equal(c.notWired.length,43);assert.equal(c.engineWiredLeafCount,3);assert.ok(c.notWired.every(x=>x.verdict==='unknown'));
});

const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {projectStrategyRegistryEvidence,strategyRegistryEvidenceConsistent,STRATEGY_REGISTRY_EVIDENCE_KEYS}=require('../src/core/strategy-registry-coverage');
const {runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const E=require('../src/core/native-strategy-experiment'),S=require('../src/core/research-workspace-store');
const {readNativeExperiment}=require('../src/core/native-strategy-experiment-view');
const {validateDataset}=require('../src/core/historical-validation');
const chainDates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const chainHistory=()=>({source:'fixture',asOf:chainDates.at(-1),stocks:[{code:'600001',bars:chainDates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}]});
const evidenceOf=o=>Object.fromEntries(STRATEGY_REGISTRY_EVIDENCE_KEYS.map(k=>[k,o[k]]));

test('whitelist projections retain registry/coverage evidence identical to runner',()=>{
 const native=runNativeDaily(chainHistory());
 const expected=projectStrategyRegistryEvidence(native);
 const unified=runUnifiedStrategyProject(chainHistory());
 assert.deepEqual(evidenceOf(unified),expected);
 assert.equal(unified.native.subStrategyDetails[0].subStrategies.length,pack.strategies.length);
 const workbench=runCompleteWorkbench({history:chainHistory()});
 assert.deepEqual(evidenceOf(workbench.strategies),expected);
 const {fixture}=require('./helpers/adaptive-fixture');
 const {adaptNativeStrategies}=require('../src/core/native-adaptive-adapter');
 const x=fixture(40);for(const s of x.stocks)for(const b of s.bars)delete b.originalRuleSignals;
 x.nativeEvidence={schemaVersion:1};
 const adapted=adaptNativeStrategies(x,x.stocks);
 const adaptiveNative=runNativeDaily({source:x.source,provider:x.provider,asOf:x.asOf,stocks:x.stocks},{generatedAt:x.decisionAt});
 assert.deepEqual(evidenceOf(adapted.audit),projectStrategyRegistryEvidence(adaptiveNative));
 const {nativePointInTime}=require('../src/core/research-causal-diagnostics');
 const causal=nativePointInTime({history:chainHistory()},chainDates[39]);
 assert.equal(causal.subStrategyCellCount,40);
 assert.ok(strategyRegistryEvidenceConsistent(evidenceOf(causal),causal.subStrategyDetails));
});

test('registered experiment journal archives sub-strategy evidence; readback and retry are lossless and idempotent',t=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-registry-evidence-'));fs.chmodSync(parent,0o700);
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const root=path.join(parent,'research'),options={experiment:{root,experimentId:'registry-evidence',seed:7}};
 const result=runUnifiedStrategyProject(chainHistory(),options);
 const expected=evidenceOf(runUnifiedStrategyProject(chainHistory()));
 assert.deepEqual(evidenceOf(result.report),expected);
 const bytes=()=>fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).sort()
  .map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]);
 const before=bytes();
 const read=readNativeExperiment(root,{experimentId:'registry-evidence',includeReport:true});
 assert.equal(read.reportStatus,'original-stored-report-not-recomputed');
 assert.deepEqual(evidenceOf(read.report),expected);
 assert.ok(strategyRegistryEvidenceConsistent(evidenceOf(read.report)));
 // Identical retry reuses the archived result without replay or journal writes.
 const again=runUnifiedStrategyProject(chainHistory(),options);
 assert.equal(again.experiment.reused,true);
 assert.equal(again.experiment.resultId,result.experiment.resultId);
 assert.deepEqual(evidenceOf(again.report),expected);
 assert.deepEqual(bytes(),before);
 // Legacy archive without the evidence keys stays readable; partial or
 // tampered bundles are rejected rather than repaired.
 const events=S.readEvents(root),reg=events[0],report=events[1].data.report;
 const legacy=structuredClone(report);
 for(const k of STRATEGY_REGISTRY_EVIDENCE_KEYS)delete legacy[k];
 assert.equal(E.archiveReportReadable(legacy,reg.data),true);
 const partial=structuredClone(report);delete partial.subStrategyCoverage;
 assert.equal(E.archiveReportReadable(partial,reg.data),false);
 const tampered=structuredClone(report);
 Object.values(tampered.subStrategyCoverage.byIdentity)[0].unknown++;
 assert.equal(E.archiveReportReadable(tampered,reg.data),false);
 for(const side of ['strategyRegistry','subStrategyCoverage']){
  const forged=structuredClone(report);
  forged[side].engineWiredLeafCount=9999;
  assert.equal(E.archiveReportReadable(forged,reg.data),false);
  delete forged[side].engineWiredLeafCount;
  assert.equal(E.archiveReportReadable(forged,reg.data),false);
 }
 const minted=structuredClone(report);
 minted.strategyRegistry.entries[0].strategyId='invented-formal-id';
 assert.equal(E.archiveReportReadable(minted,reg.data),false);
});

test('identity conflicts are rejected before archiving, never silently dropped or repaired',t=>{
 for(const change of ['foreign-identity','coverage-mismatch','duplicate-cell-identity']){
  const parent=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-registry-conflict-'));fs.chmodSync(parent,0o700);
  t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
  const root=path.join(parent,'research'),h=chainHistory();
  const options={experiment:{root,experimentId:'conflict-'+change,seed:3}};
  const resolved=E.experimentOptions(h,options,validateDataset(h));
  const native=runNativeDaily(h,{snapshots:{},pythonEvidence:{}});
  const value=runUnifiedStrategyProject(h,{...resolved,experiment:undefined});
  if(change==='foreign-identity')native.subStrategyDetails[0].subStrategies[0].identity='["id","foreign"]';
  if(change==='duplicate-cell-identity')native.subStrategyDetails[0].subStrategies[1].identity=
   native.subStrategyDetails[0].subStrategies[0].identity;
  if(change==='coverage-mismatch')Object.values(value.subStrategyCoverage.byIdentity)[0].unknown++;
  assert.throws(()=>E.runRegisteredExperiment({history:h,options:resolved},()=>({value,native})),undefined,change);
  assert.deepEqual(S.readEvents(root).map(e=>e.data.type),[E.REGISTER,E.FAILED],change);
 }
 // Projection itself refuses a native result whose coverage disagrees with details.
 const native=runNativeDaily(chainHistory());
 Object.values(native.subStrategyCoverage.byIdentity)[0].pass++;
 assert.throws(()=>projectStrategyRegistryEvidence(native),/身份冲突/);
});

test('GPT evaluator exception emits unknown sub-strategy rows; consumers do not throw',()=>{
 // Inject the failure at the engine boundary: the runner destructures
 // evaluateMultiStrategy at load, so stub then re-require the runner.
 const enginePath=require.resolve('../src/core/multi-strategy-engine');
 const runnerPath=require.resolve('../src/core/native-strategy-daily-runner');
 const engine=require(enginePath),original=engine.evaluateMultiStrategy;
 engine.evaluateMultiStrategy=()=>{throw Error('injected GPT failure');};
 delete require.cache[runnerPath];
 try{
  const {runNativeDaily:run}=require(runnerPath);
  const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
  const history={source:'fixture',asOf:dates.at(-1),splitDay:32,stocks:[{code:'000001',bars:dates.map(date=>({date,open:10,high:11,low:9,close:10,volume:10000}))}]};
  const fields=[...new Set(pack.strategies.flatMap(s=>s.rules.map(r=>r.field)))];
  const gptSnapshot=Object.fromEntries(fields.map(f=>[f,f==='riskScore'?10:90]));
  const market={breadthScore:80,indexTrendScore:80,marketVolumeScore:80,riskScore:10,volatilityScore:20,sentimentScore:80};
  const snapshots={[`000001/${dates[39]}`]:{symbol:'000001',observedThrough:dates[39],gptSnapshotObservedThrough:dates[39],marketObservedThrough:dates[39],gptSnapshot,market}};
  const r=run(history,{splitDay:32,snapshots});
  const cell=r.details[39].results.gpt;
  assert.equal(cell.verdict,'unknown');assert.match(cell.reason,/GPT评估异常: injected GPT failure/);
  // Same unknown rows as the missing-snapshot branch, counted in coverage.
  assert.deepEqual(r.subStrategyDetails[39].subStrategies,r.subStrategyDetails[0].subStrategies);
  assert.equal(r.subStrategyDetails[39].subStrategies.length,pack.strategies.length);
  assert.ok(r.subStrategyDetails[39].subStrategies.every(s=>s.verdict==='unknown'&&s.score===null&&s.adjusted===null));
  for(const slot of Object.values(r.subStrategyCoverage.byIdentity)){
   assert.equal(slot.unknown,40);assert.equal(slot.evaluated,0);
  }
  // The shared projection behind unified/workbench/adaptive/causal consumers.
  const evidence=projectStrategyRegistryEvidence(r);
  assert.equal(evidence.subStrategyRowCount,40*pack.strategies.length);
  assert.ok(strategyRegistryEvidenceConsistent(evidence,r.subStrategyDetails));
 }finally{
  engine.evaluateMultiStrategy=original;
  delete require.cache[runnerPath];
 }
});
