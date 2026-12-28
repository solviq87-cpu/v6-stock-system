'use strict';
// Original private factor journal with no source files. This exercises
// "needs data" only, without running a live model, collecting or trading.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runAgent,readAgentStatus}=require('../src/core/factor-research-agent');
const {inspectLearningRuntime}=require('../src/core/learning-runtime-preflight');
const {readResearchRiskCenter}=require('../src/core/research-risk-center');
const {createFixture}=require('./helpers/v6-studio-fixture');
const first=Date.parse('2026-11-23T16:15:00+08:00'),second=first+86400000;
function journal(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'research-agent-cutoff-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cycle={schemaVersion:1,mode:'v6-factor-daily-research-cycle',researchOnly:true,canTrade:false};
 for(const k of ['historyFile','picksFile','factorsFile','marketFile','captureDir','trackingDir','manifestFile','neutralDir','modelDir'])
  cycle[k]=path.join(dir,k);
 const outputDir=path.join(dir,'agent'),file=path.join(dir,'agent.json'),newsRoot=path.join(dir,'missing-news');
 const config={schemaVersion:1,mode:'v6-factor-research-agent',researchOnly:true,canTrade:false,cycle,outputDir};
 fs.writeFileSync(file,JSON.stringify(config),{mode:0o600});
 const record=now=>{
  const result=runAgent(config,{apply:true,now});
  assert.equal(result.status,'needs-data');
  return result;
 };
 const before=record(first),after=record(second);
 assert.notEqual(before.eventFingerprint,after.eventFingerprint);
 const originals=()=>fs.readdirSync(outputDir).sort().map(name=>[name,fs.readFileSync(path.join(outputDir,name))]);
 const env={V6_FACTOR_AGENT_CONFIG_FILE:file,V6_FACTOR_AGENT_DIR:outputDir};
 return {dir,newsRoot,outputDir,env,before,after,originals};
}
test('C21 FN092 private agent status projects only the last visible check without rewriting the journal',t=>{
 const j=journal(t),original=j.originals();
 for(const [asOf,expected] of [[first-1,null],[first,j.before],[second-1,j.before],[second,j.after]]){
  const status=readAgentStatus(j.outputDir,{asOf});
  assert.equal(status.eventFingerprint,expected?.eventFingerprint??null);
  assert.equal(status.checkTime,expected?.checkTime??null);
  assert.equal(status.canNotify,false);assert.equal(status.canTrade,false);
 }
 assert.equal(readAgentStatus(j.outputDir).eventFingerprint,j.after.eventFingerprint);
 assert.deepEqual(j.originals(),original);
});
test('C21 FN100 preflight and risk share the original observation cutoff without moving the live execution guard',async t=>{
 const j=journal(t),original=j.originals();
 for(const [now,expected] of [[first-1,null],[first,j.before],[second-1,j.before],[second,j.after]]){
  const preflight=await inspectLearningRuntime({now,env:j.env}),risk=readResearchRiskCenter({now,agentDir:j.outputDir,newsRoot:j.newsRoot});
  assert.equal(preflight.lastRun?.eventFingerprint??null,expected?.eventFingerprint??null);
  assert.equal(risk.researchAgent.eventFingerprint,expected?.eventFingerprint??null);
  if(now<second)assert.equal(preflight.current.status,'blocked');
  assert.equal(preflight.model.inferenceVerified,false);assert.equal(risk.riskScore,null);
  assert.doesNotMatch(JSON.stringify([preflight,risk]),/research-agent-cutoff-/);
 }
 assert.deepEqual(j.originals(),original);
});
test('C21 a real clock rollback isolates agent status and the recorded model until the clock recovers',t=>{
 const j=journal(t),original=j.originals();
 t.mock.method(Date,'now',()=>second-1);
 const status=readAgentStatus(j.outputDir);
 assert.equal(status.status,'blocked-invalid-agent-journal');
 assert.equal(status.eventFingerprint,null);assert.equal(status.checkTime,null);
 assert.equal(status.modelName,undefined);assert.equal(status.productionWeightsChanged,false);
 t.mock.restoreAll();
 assert.equal(readAgentStatus(j.outputDir).eventFingerprint,j.after.eventFingerprint);
 assert.deepEqual(j.originals(),original);
});
test('C21 FN092 owner status HTTP rejects future journal evidence, then reads the unchanged original',{timeout:60000},async t=>{
 const j=journal(t),original=j.originals(),clockFile=path.join(j.dir,'clock');
 fs.writeFileSync(clockFile,String(second-1));
 const previous=process.env.V6_FACTOR_AGENT_DIR;
 let server;
 try{
  process.env.V6_FACTOR_AGENT_DIR=j.outputDir;
  server=await createFixture({count:1,clockFile});
 }finally{
  if(previous===undefined)delete process.env.V6_FACTOR_AGENT_DIR;else process.env.V6_FACTOR_AGENT_DIR=previous;
 }
 t.after(()=>server.close());
 const route='/api/research/agent-status',blocked=await server.request(route);
 assert.equal(blocked.status,200);assert.equal(blocked.body.agent.status,'blocked-invalid-agent-journal');
 assert.equal(blocked.body.agent.checkTime,null);assert.equal(blocked.body.agent.eventFingerprint,null);
 fs.writeFileSync(clockFile,String(second));
 const restored=await server.request(route);
 assert.equal(restored.status,200);assert.equal(restored.body.agent.eventFingerprint,j.after.eventFingerprint);
 assert.equal(restored.body.agent.status,'needs-data');assert.equal(restored.body.catalog.length,4);
 const denied=await server.request(route,'GET',null,server.viewerToken);
 assert.equal(denied.status,403);assert.equal(denied.body.agent,undefined);
 assert.deepEqual(j.originals(),original);
});
