'use strict';
// Original local journal, authenticated server route and real bounded worker.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {fixture,at}=require('./helpers/research-workspace-fixtures');
const S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision');
function seed(root){
 const runs=[70,71,90].map(index=>{
  const d=D.buildWorkspaceDecision(fixture({index}));
  d.regime='回暖';d.systems=[{id:'fourteen',version:'history-isolated-v1',verdict:'pass'}];
  d.evidence=[{id:'history-fixture-evidence',symbol:d.symbol,source:d.provider,availableAt:d.asOf-1,receivedAt:d.asOf-1,
   sourceTimestamp:d.asOf-2,periodEnd:d.asOf-2,status:'observed-unverified',evidenceRef:'synthetic-not-market',field:'score',value:80}];
  d.conditions=[{id:'synthetic-condition',system:'fourteen',version:'history-isolated-v1',status:'pass',field:'score',op:'>=',threshold:70,value:80,
   evidenceIds:['history-fixture-evidence'],invalidation:'原字段降至冻结门槛以下时复查'}];
  return S.appendEvent(root,'analysis',d,{now:d.asOf,requestId:'history-evidence-'+index});
 });
 return {run:runs.at(-1),cutoff:at(90),archived:JSON.stringify(S.readEvents(root))};
}
module.exports={seed};
if(require.main===module)test('same-cutoff workbench history reuses exact original cohorts, without disclosing them on ordinary or denied reads',async t=>{
 const app=await createFixture({count:0});t.after(()=>app.close());
 const root=path.join(app.tmp,'data/research-workspace'),{run,cutoff,archived}=seed(root);
 const pathFor=(mode,extra={})=>'/api/research/evidence-workbench?'+new URLSearchParams({mode,symbol:run.data.symbol,runId:run.hash,asOf:cutoff,...extra});
 async function allowed(url){
  const response=await app.request(url);
  assert.equal(response.status,200,JSON.stringify(response.body));
  assert.match(response.headers['cache-control'],/private, no-store/);
  return response.body.result;
 }
 const original=await allowed(pathFor('similar'));
 const rollover=await allowed(pathFor('evidence-gaps',{include:'similar'}));
 const other=await allowed(pathFor('evidence-gaps'));
 assert.deepEqual(rollover.comparableSamples,original);
 assert.deepEqual(rollover.evidenceContext,other.evidenceContext);
 assert.equal(rollover.evidenceContext.runId,run.hash);
 assert.equal(rollover.evidenceContext.decisionAt,run.data.asOf);
 assert.equal(Object.hasOwn(other,'comparableSamples'),false);
 assert.equal(rollover.comparableSamples.groups.find(g=>g.horizon===5).modeled,2,'nonzero original archived cohort through real worker');
 assert.equal(rollover.comparableSamples.similarCases.status,'pending-integration');
 for(const invalid of [pathFor('evidence-gaps',{include:'bad'}),pathFor('similar',{include:'similar'}),
  pathFor('evidence-gaps',{include:'similar',symbol:'600001'}),pathFor('evidence-gaps',{include:'similar',asOf:cutoff-1}),
  pathFor('evidence-gaps',{include:'similar'})+'&include=similar']){
  const response=await app.request(invalid);assert.equal(response.status,422);assert.equal(response.body.result,undefined);
 }
 const readonly=await app.request(pathFor('evidence-gaps',{include:'similar'}),'GET',null,app.viewerToken);
 assert.equal(readonly.status,403);assert.equal(readonly.body.result,undefined);
 assert.equal(JSON.stringify(S.readEvents(root)),archived);
});
