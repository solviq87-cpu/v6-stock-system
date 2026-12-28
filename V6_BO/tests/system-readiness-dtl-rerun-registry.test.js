'use strict';
// WB-84: the formal readiness read-only surface must expose how complete the
// original DTL rerun consumer registry actually is, without registering a
// consumer, claiming acceptance or introducing a second registry engine.
// Pure node:test/assert with built-ins only; no fixture, network, fs write,
// permission mode, symlink or lock dependency.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),Module=require('node:module');
const {execFileSync}=require('node:child_process');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const schedulePath=require.resolve('../src/core/dtl-rerun-schedule');
const {dtlRerunRegistryReport}=require(schedulePath);
const PROJECTED_KEYS=['schemaVersion','scope','registryValid','totalKeys',
 'registeredConsume','registeredWithdraw','fullyRegistered','gapCount',
 'acceptanceClaimed','canTrade','researchOnly','gaps'];
const READINESS={now:9000,version:'v1'};
const projected=()=>buildSystemReadiness(READINESS).dtlRerunConsumerRegistry;
// Stub only the already-cached original module export; the production code
// lazily requires that same module, so no fixture file or new engine is added.
function withReport(fake,fn){
 const cached=require.cache[schedulePath],original=cached.exports.dtlRerunRegistryReport;
 cached.exports.dtlRerunRegistryReport=fake;
 try{return fn();}finally{cached.exports.dtlRerunRegistryReport=original;}
}
// Load the WB-84 parent copy of the production module in memory (no file written),
// so pre-existing fields can be compared field by field against the baseline.
function headBuild(){
 const src=execFileSync('git',['show','b8a60166ff560810520333cf7e055472544fbb60:V6_BO/src/core/system-readiness.js'],
  {cwd:path.resolve(__dirname,'..'),encoding:'utf8'});
 const filename=path.join(__dirname,'../src/core/system-readiness.head-baseline.js');
 const m=new Module(filename,module);
 m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));
 m._compile(src,filename);
 return m.exports.buildSystemReadiness;
}

test('WB-84 readiness projects the very same dtlRerunRegistryReport values',()=>{
 const r=buildSystemReadiness(READINESS);
 assert.equal(Object.hasOwn(r,'dtlRerunConsumerRegistry'),true);
 const p=r.dtlRerunConsumerRegistry,source=dtlRerunRegistryReport();
 assert.notEqual(p,null);
 assert.equal(typeof p,'object');
 assert.equal(p.schemaVersion,source.schemaVersion);
 assert.equal(p.scope,source.scope);
 assert.equal(p.registryValid,source.registryValid);
 assert.equal(p.totalKeys,source.totalKeys);
 assert.equal(p.registeredConsume,source.registeredConsume);
 assert.equal(p.registeredWithdraw,source.registeredWithdraw);
 assert.equal(p.fullyRegistered,source.fullyRegistered);
 assert.equal(p.gapCount,source.gaps.length);
 assert.equal(p.acceptanceClaimed,source.acceptanceClaimed);
 assert.equal(p.canTrade,source.canTrade);
 assert.equal(p.researchOnly,source.researchOnly);
});

test('WB-84 projection is an exact allowlist with read-only flags only',()=>{
 const r=buildSystemReadiness(READINESS),p=r.dtlRerunConsumerRegistry;
 assert.deepEqual(Object.keys(p),PROJECTED_KEYS);
 assert.equal(p.schemaVersion,1);
 assert.equal(p.scope,'dtl-rerun-consumer-registry-report');
 assert.equal(p.registryValid,true);
 for(const key of ['totalKeys','registeredConsume','registeredWithdraw',
  'fullyRegistered','gapCount'])assert.equal(Number.isSafeInteger(p[key])&&p[key]>=0,true,key);
 assert.equal(p.gapCount,dtlRerunRegistryReport().gaps.length);
 assert.equal(p.acceptanceClaimed,false);
 assert.equal(p.canTrade,false);
 assert.equal(p.researchOnly,true);
 assert.equal(r.readOnly,true);
 assert.equal(r.canTrade,false);
 assert.equal(r.canNotify,false);
 assert.equal(r.writesAccount,false);
});

test('WB-84 forged or malformed registry fails closed to null',()=>{
 const base=dtlRerunRegistryReport();
 const forged=[
  ()=>null,()=>'not-an-object',()=>[],
  ()=>{throw Error('registry-unavailable');},
  ()=>({...base,registryValid:false}),
  ()=>({...base,schemaVersion:2}),
  ()=>({...base,scope:'some-other-scope'}),
  ()=>({...base,totalKeys:String(base.totalKeys)}),
  ()=>({...base,registeredConsume:-1}),
  ()=>({...base,registeredWithdraw:1.5}),
  ()=>({...base,fullyRegistered:99}),
  ()=>({...base,registeredConsume:99}),
  ()=>({...base,gaps:'none'}),
  ()=>({...base,gaps:[{key:'fake',missingActions:['withdraw']}]}),
  ()=>({...base,fullyRegistered:base.totalKeys-1,
   gaps:[{key:7,missingActions:['consume']}]}),
  ()=>({...base,fullyRegistered:base.totalKeys-1,
   gaps:[{key:'fake',missingActions:[]}]}),
  ()=>({...base,fullyRegistered:base.totalKeys-1,
   gaps:[{key:'fake',missingActions:['trade']}]}),
  ()=>({...base,acceptanceClaimed:true}),
  ()=>({...base,canTrade:true}),
  ()=>({...base,researchOnly:false})
 ];
 for(let i=0;i<forged.length;i++){
  const p=withReport(forged[i],projected);
  assert.equal(p,null,'forged case '+i);
 }
 // Restoring the original export restores the very same projection.
 assert.deepEqual(projected(),buildSystemReadiness(READINESS).dtlRerunConsumerRegistry);
 assert.deepEqual(Object.keys(projected()),PROJECTED_KEYS);
});

test('WB-84 pre-existing readiness fields equal the WB-84 parent baseline field by field',()=>{
 const head=headBuild();
 const inputs=[READINESS,
  {now:9000,version:'v1',dtlEvidence:{},dtlEvidenceStatus:'evidence-loaded'},
  {now:9000,version:'v1',dtlEvidence:[],dtlEvidenceStatus:'evidence-invalid'},
  {now:9000,replica:true,session:{trading:true},quoteRows:[],
   worker:{available:true,
    background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,
     declaredOldGenerationSizeMb:100},
    risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,
     declaredOldGenerationSizeMb:0}}}];
 for(const input of inputs){
  const fixed=buildSystemReadiness(input),baseline=head(input);
  assert.deepEqual(fixed.callbackDeadlines,[]);
  assert.deepEqual(Object.keys(fixed).filter(k=>k!=='dtlRerunConsumerRegistry'&&k!=='callbackDeadlines'),
   Object.keys(baseline));
  for(const key of Object.keys(baseline))
   assert.deepEqual(fixed[key],baseline[key],key);
 }
});
