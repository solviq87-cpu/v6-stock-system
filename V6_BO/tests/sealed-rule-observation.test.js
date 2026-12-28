'use strict';
// C29 and SYS42 retain the rule conclusion that actually ran. Old condition
// lists cannot recover activation, family or original parameter versions.
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const W=require('../src/core/research-workspace'),D=require('../src/core/research-workspace-decision');
const S=require('../src/core/research-workspace-store'),{compileObservation}=require('../src/strategy/research36-observation');
const {fixture,dates,at}=require('./helpers/research-workspace-fixtures');
const make=({config={},calendar=dates}={})=>{
 const f=fixture();
 f.research36=compileObservation(f,{tradingDates:calendar,config}).result;
 return f;
};
const build=f=>D.buildWorkspaceDecision(f);
const candidates=r=>r.evaluations.filter(e=>e.status==='research_candidate');
test('only the original 36 evaluations, identities, versions and proof references are sealed for cross-day reads',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sealed-rules-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const f=make(),source=structuredClone(f),run=build(f),r=run.research36;
 assert.equal(r?.scope,'sealed-rule-observation');
 assert.deepEqual(f,source);assert.equal(D.verifiedRuleObservation(run),r);
 assert.equal(r.matched,1);assert.equal(r.evaluations.length,36);assert.equal(r.code,run.symbol);
 for(const key of ['observationHash','asOf','tradeDate','provider','priceBasis'])assert.equal(r[key],run[key]);
 for(const key of ['catalogVersion','configHash','inputHash','matched'])assert.equal(r[key],f.research36[key]);
 assert.deepEqual(candidates(r).map(e=>e.id),candidates(f.research36).map(e=>e.id));
 for(const [i,rule] of r.evaluations.entries()){
  const source=f.research36.evaluations[i];
  for(const key of ['id','name','version','family','configHash','weight','status','score','productionEnabled','canTrade'])
   assert.equal(rule[key],source[key],key);
  assert.deepEqual(rule.conditionIds,source.checks.map(c=>rule.id+':'+c.field));
  for(const [j,id] of rule.conditionIds.entries()){
   const c=run.conditions.find(x=>x.id===id);
   assert.equal(c.ruleId,rule.id);assert.equal(c.version,rule.version);assert.equal(c.unit,source.checks[j].unit);
   assert.equal(c.evidenceIds[0],rule.evidenceIds[j]);
   const n=run.evidence.find(n=>n.id===rule.evidenceIds[j]);assert.ok(n);assert.equal(n.field,c.field);
   if(c.status!=='unknown')assert.equal(n.evidenceRef,source.checks[j].evidence.evidenceId);
  }
 }
 assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.productionWeightsChanged,false);
 const old=build(fixture());
 assert.equal(old.research36,undefined);assert.equal(D.verifiedRuleObservation(old),null);
 assert.deepEqual(old.systems,run.systems);assert.deepEqual(old.decisionAssessment,run.decisionAssessment);
 const first=S.appendEvent(root,'analysis',{...run,codeVersion:W.codeVersion()},{now:at(70)+1,requestId:'sealed_rule_earlier'});
 S.appendEvent(root,'analysis',{...old,codeVersion:W.codeVersion()},{now:at(70)+2,requestId:'sealed_rule_legacy'});
 const before=JSON.stringify(S.readEvents(root));
 const pinned=W.workspaceView(root,{symbol:run.symbol,runId:first.hash,asOf:at(70)+2});
 assert.deepEqual(D.verifiedRuleObservation(pinned.selectedRun),r);
 assert.equal(D.verifiedRuleObservation(W.workspaceView(root,{symbol:run.symbol,asOf:at(70)+2}).selectedRun),null);
 assert.equal(JSON.stringify(S.readEvents(root)),before);
});
test('a disabled rule, a zero-hit run, all evidence missing and no run are distinct originals',()=>{
 const prior=make(),hit=candidates(prior.research36)[0].id;
 for(const config of [{[hit]:{enabled:false}},{[hit]:{weight:0}}]){
  const f=make({config}),r=D.verifiedRuleObservation(build(f));
  assert.equal(r.evaluations.find(e=>e.id===hit).status,'disabled');assert.equal(r.matched,0);
  assert.ok(r.evaluations.some(e=>e.status==='not_matched'));
 }
 const missing=D.verifiedRuleObservation(build(make({calendar:[]})));
 assert.equal(missing.matched,0);assert.ok(missing.evaluations.every(e=>e.status==='insufficient_data'));
 delete prior.research36;assert.equal(D.verifiedRuleObservation(build(prior)),null);
});
test('a stale parent, modified result or contradictory child proof cannot be issued as an original match',()=>{
 const wrong=[x=>x.asOf++,x=>x.code='000001',x=>x.pipeline.observationHash='c'.repeat(64),x=>x.canTrade=true,
  x=>x.withdrawn=true,x=>x.quality={revoked:true},x=>x.firstKnownAt=at(70)+1,x=>x.matched++,
  x=>x.evaluations[2].id=x.evaluations[0].id,x=>candidates(x)[0].version='missing',
  x=>candidates(x)[0].checks[0].evidence.availableAt=at(70)+1,
  x=>candidates(x)[0].checks[0].evidence.firstKnownAt=at(70)+1,x=>candidates(x)[0].checks[0].evidence.revoked=true,
  x=>candidates(x)[0].checks[0].pass=false,x=>candidates(x)[0].checks[0].threshold=10000,x=>candidates(x)[0].checks[0].threshold=null];
 for(const change of wrong){
  const f=make();change(f.research36);const run=build(f);
  assert.equal(run.research36,undefined,String(change));assert.equal(D.verifiedRuleObservation(run),null);
  assert.equal(run.systems.length,4);
 }
});
test('a pinned rule receipt fails closed if the selected stock, version, condition or evidence changes',()=>{
 const run=build(make());
 for(const change of [x=>x.symbol='000001',x=>x.provider='eastmoney',x=>x.recordedAt=x.asOf-1,x=>x.withdrawn=true,x=>x.asOf--,x=>x.tradeDate=dates[69],x=>x.observationHash='d'.repeat(64),
  x=>x.research36.configHash='f'.repeat(64),x=>x.research36.matched++,x=>x.research36.canNotify=true,
  x=>x.research36.evaluations[0].version='2.0.0',x=>x.research36.evaluations[0].conditionIds.reverse(),
  x=>x.conditions.find(r=>r.system==='research36').status='unknown',
  x=>x.evidence.find(e=>e.id===candidates(x.research36)[0].evidenceIds[0]).receivedAt++,
  x=>x.evidence.push({...x.evidence.find(e=>e.id===candidates(x.research36)[0].evidenceIds[0])})]){
  const v=structuredClone(run);change(v);assert.equal(D.verifiedRuleObservation(v),null,String(change));
 }
});
test('the original HTTP archive reads a pinned hit and a later no-evidence edition without touching the stored journal',{timeout:45000},async t=>{
 const app=await require('./helpers/v6-studio-fixture').createFixture({count:1});
 t.after(()=>app.close());
 const workspaceRoot=path.join(app.tmp,'data','research-workspace');
 const first=W.saveObservation(make(),{workspaceRoot},{requestId:'original_36_observation'});
 const next=W.saveObservation(make({calendar:[]}),{workspaceRoot},{requestId:'no_proof_36_observation'});
 const before=JSON.stringify(S.readEvents(workspaceRoot));
 for(const [run,expected] of [[first,1],[next,0]]){
  const url='/api/research/workspace?symbol=600000&runId='+run.runId;
  const r=await app.request(url);
  assert.equal(r.status,200);const chosen=r.body.result.selectedRun;
  assert.equal(chosen.id,run.runId);assert.equal(D.verifiedRuleObservation(chosen).matched,expected);
  assert.equal(chosen.canTrade,false);
  const denied=await app.request(url,'GET',null,app.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body.result,undefined);
 }
 assert.equal(JSON.stringify(S.readEvents(workspaceRoot)),before);
});
