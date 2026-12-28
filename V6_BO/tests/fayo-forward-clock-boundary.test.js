'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {makeScenario,fingerprintDir}=require('./helpers/fayo-forward-fixture.cjs');
const {readAgentStatus,readResearchCycleStatus}=require('../src/core/factor-research-agent');
const {inspectLearningRuntime}=require('../src/core/learning-runtime-preflight');
const path=require('node:path');
test('SYS46 研究回放使用本周期时钟，实际状态读取不能以回放时钟绕过未来和回拨拒绝',async t=>{
 const s=makeScenario({root:path.resolve(__dirname,'..')});t.after(s.cleanup);
 const {now}=s.prepare(0),dir=s.config.outputDir;
 t.mock.method(Date,'now',()=>now-1);
 const run=await s.apply(now);
 const before=fingerprintDir(s.dir);
 assert.equal(run.forward60.status,'recorded');
 for(const field of ['verifiedLive','eligibleForPromotion','prospectiveCertified','canTrade','canNotify'])
  assert.equal(run.forward60[field],false);
 for(const options of [undefined,{asOf:now},{asOf:now-1},{now}])
  assert.equal(readAgentStatus(dir,options).status,'blocked-invalid-agent-journal');
 assert.equal(readResearchCycleStatus(dir,now-1).status,'blocked-invalid-agent-journal');
 assert.equal(readResearchCycleStatus(dir,now).eventFingerprint,run.eventFingerprint);
 const env={V6_FACTOR_AGENT_CONFIG_FILE:s.file,V6_FACTOR_AGENT_DIR:dir};
 const replay=await inspectLearningRuntime({now,env});
 assert.equal(replay.clockMode,'research-replay');
 assert.equal(replay.forward60.verifiedLive,false);
 const remembered=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 try{
  Object.assign(process.env,env);
  const copy=await inspectLearningRuntime({now,env:{...env}});
  assert.equal(copy.lastRun,null);assert.equal(copy.forward60,undefined);assert.equal(copy.overall,'blocked');
  const current=await inspectLearningRuntime({now});
  assert.equal(current.lastRun,null);assert.equal(current.forward60,undefined);assert.equal(current.overall,'blocked');
 }finally{
  for(const [k,v]of Object.entries(remembered))if(v===undefined)delete process.env[k];else process.env[k]=v;
 }
 assert.deepEqual(fingerprintDir(s.dir),before);
});
