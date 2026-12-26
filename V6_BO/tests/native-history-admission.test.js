'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runNativeDaily}=require('../src/core/native-strategy-daily-runner');
// Reuse the already frozen DTL audit fixture and independent-channel receipts.
// Its original nine-case experiment is not executed again.
const old=require('../docs/validation/digital-twin-20261211/native-clock-audit-baseline-result.json').parsed;
const rejected=/收盘K线在决策时点不可用/;
function run(fields,remove=[]){
 const history=structuredClone(old.fixture),bar=history.stocks[0].bars[old.targetIndex];
 for(const key of remove)delete bar[key];Object.assign(bar,fields);
 return runNativeDaily(history,structuredClone(old.independentChannelFixture));
}
function unavailable(result){
 const row=result.details[old.targetIndex].results;
 for(const system of ['fourteen','bazi'])assert.match(row[system].reason,rejected);
 for(const system of ['gpt','python'])assert.deepEqual(row[system],old.records[0].target.results[system]);
 assert.equal(result.canTrade,false);assert.equal(result.verifiedLive,false);
}
for(const id of ['complete-false','final-false','quality-usable-false','quality-fresh-false','unreceived-revision-old-receipts']){
 test('original confirmed native price-admission counterexample is now rejected: '+id,()=>{
  const protocol=old.protocolCases.find(x=>x.id===id),proof=old.records.find(x=>x.id===id);
  assert.equal(proof.counterexample,true,'inherit the original frozen failure rather than rerun it');
  if(id==='complete-false'||id==='final-false'){
   // The shared admission gate now precedes all native verdicts.
   assert.throws(()=>run(protocol.fields),{message:'历史行情冲突、失效或未闭合证据: 000001/'+old.targetDate});
  }else unavailable(run(protocol.fields));
 });
}
test('a revised payload still needs a local receipt; publication and quote clocks cannot replace it',()=>{
 const at=Date.parse(old.targetDate+'T21:00:00+08:00');
 unavailable(run({revisedAt:at,publishedAt:at,quoteAt:at},['knownAt','firstKnownAt','availableAt','receivedAt','recordedAt','retrievedAt']));
});
test('an explicit invalid revision does not become an undeclared legacy clock',()=>{
 for(const revisedAt of [null,undefined,'invalid',Date.parse(old.targetDate+'T23:59:59.999+08:00')+1])unavailable(run({revisedAt}));
});
test('native still accepts the original legal evening revision at its own end-of-day cutoff',()=>{
 const id='received-revision-legal-evening',protocol=old.protocolCases.find(x=>x.id===id);
 const result=run(protocol.fields),expected=old.records.find(x=>x.id===id).target.results;
 assert.deepEqual(result.details[old.targetIndex].results,expected);
});
test('prior-version first-known time stays compatible when revised content is actually received',()=>{
 const at=hour=>Date.parse(old.targetDate+'T'+hour+':00:00+08:00');
 const result=run({firstKnownAt:at('12'),revisedAt:at('21'),receivedAt:at('22'),recordedAt:at('22')});
 assert.doesNotMatch(result.details[old.targetIndex].results.fourteen.reason||'',rejected);
 assert.equal(result.details[old.targetIndex].results.fourteen.known,old.records[0].target.results.fourteen.known);
});
test('legacy omitted clocks remain compatible while the original published/generated aliases still reject late data',()=>{
 const result=run({},['knownAt','receivedAt','recordedAt']);
 assert.deepEqual(result.details[old.targetIndex].results,old.records[0].target.results);
 for(const key of ['publishedAt','generatedAt'])unavailable(run({[key]:Date.parse(old.targetCutoff)+1}));
});
test('explicit completion declarations keep the shared true-only contract instead of accepting wrong types',()=>{
 for(const fields of [{complete:null},{final:1}])
  assert.throws(()=>run(fields),{message:'历史行情冲突、失效或未闭合证据: 000001/'+old.targetDate});
 unavailable(run({quality:{fresh:'true'}}));
});
