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
 assert.equal(r.details[0].results.gpt.subStrategies.length,pack.strategies.length);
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
 const subs=r.details[39].results.gpt.subStrategies;
 assert.equal(subs.length,pack.strategies.length);
 assert.ok(subs.every(s=>s.verdict==='pass'||s.verdict==='fail'));
 for(const slot of Object.values(r.subStrategyCoverage.byIdentity))assert.equal(slot.evaluated,1);
});

test('declared leaves: 8 wired native + 36 research36 + 10 playbooks, completeness never complete',()=>{
 const r=buildStrategyRegistry();
 assert.equal(r.declaredLeafCount,54);assert.equal(r.wiredLeafCount,8);assert.equal(r.notWiredLeafCount,46);
 assert.equal(new Set(r.entries.map(e=>e.strategyId)).size,54);
 assert.ok(r.entries.filter(e=>e.supportStatus==='not-wired').every(e=>e.classification==='research'));
 assert.equal(r.commonDenominator.benchmarkStatus,'unknown-pending-qs');
 assert.ok(r.pendingRatification.length>=5);
 const c=summarizeSubStrategyCoverage([]);
 assert.equal(c.notWired.length,46);assert.ok(c.notWired.every(x=>x.verdict==='unknown'));
});
