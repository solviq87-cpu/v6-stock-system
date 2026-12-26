'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createFixtureService,factorPayload,delay}=require('./helpers/worker-admission-fixture');
const native={skip:process.platform!=='linux'?'full-service kernel egress isolation requires Linux':false,timeout:60000};
const setting=(action,kinds,requestId,revision)=>({expectedRevision:revision,
 optionalResearchWorkers:{action,kinds,requestId,reasonCode:'operator'}});
async function readConfig(service,token){const response=await service.request('/api/config',{token});assert.equal(response.value.ok,true);return response.value;}
async function settledConfig(service,token){
 for(let i=0;i<100;i++){
  const value=await readConfig(service,token);if(!value.optionalResearchWorkers.inFlight)return value;await delay(10);
 }
 assert.fail('original configuration transaction remained in flight');
}

test('B13 actual full-service core reads and native risk remain available while every optional wrapper defers and the original scheduler retries',native,async t=>{
 const service=await createFixtureService();t.after(()=>service.close());const token=await service.login();
 for(const [handle,kind]of [['one','research'],['two','public-factor']])assert.equal((await service.command('hold',{handle,kind})).accepted,true);
 const before=(await service.command('stats')).budget;
 const refused=await service.command('optional-jobs');assert.equal(refused.length,6);assert.ok(refused.every(row=>row.ok===false));
 const after=(await service.command('stats')).budget;
 for(const kind of ['research','adaptive-research','research-workspace','public-factor','linked-intelligence','learning-runtime']){
  assert.equal(after.jobs.find(row=>row.type===kind).admitted,before.jobs.find(row=>row.type===kind).admitted,kind);
  assert.ok(after.jobs.find(row=>row.type===kind).rejected>before.jobs.find(row=>row.type===kind).rejected,kind);
 }
 for(const url of ['/','/m'])assert.equal((await service.request(url)).status,200);
 const risk=await service.request('/api/stock-news-risk?code=600001',{token});
 assert.equal(risk.value.status,'unknown');assert.equal(risk.value.canRecommend,false);assert.equal(risk.headers['cache-control'],'no-store');
 const nativeRisk=await service.command('risk');assert.equal(nativeRisk.admitted,1);
 assert.equal(nativeRisk.result.canTrade,false);assert.equal(nativeRisk.result.writesAccount,false);
 assert.notEqual(nativeRisk.result.status,'busy');
 const deferred=await service.command('demand');assert.deepEqual(deferred,{ok:false,coalesced:true,dispatches:1});
 await service.command('release',{handle:'one'});
 const recovered=await service.command('demand');assert.deepEqual(recovered,{ok:true,coalesced:true,dispatches:2});
 assert.deepEqual(await service.command('demand'),recovered,'unchanged original demand creates no additional job');
 await service.command('release',{handle:'two'});
 const final=(await service.command('stats')).budget;
 assert.equal(final.background.active,0);assert.equal(final.risk.active,0);
 t.diagnostic(JSON.stringify({scope:'original-B13-local-full-service',optionalWrappers:6,
  deferredDispatches:1,recoveredDispatches:1,duplicateDemandCoalesced:true,nativeRiskAdmitted:true,
  marketEvidence:'empty-private-fixture-unknown',newResidentTasks:0,productionCertified:false}));
});

test('B15 original authenticated config HTTP persists pause drain and restart recovery without changing startup or risk gates',native,async t=>{
 const service=await createFixtureService({startupPause:'research'});t.after(()=>service.close());
 const editor=await service.login(),viewer=await service.login('view',editor);let config=await readConfig(service,editor);
 const initialRevision=config.revision;
 for(const token of [undefined,viewer]){
  const denied=await service.request('/api/config',{method:'POST',token,body:setting('pause',['public-factor'],'unauthorized-stop',initialRevision)});
  assert.notEqual(denied.value.ok,true);
 }
 const foreign=await service.request('/api/config',{method:'POST',token:editor,origin:'https://fixture.invalid',
  body:setting('pause',['public-factor'],'foreign-origin-stop',initialRevision)});assert.notEqual(foreign.value.ok,true);
 const protectedWorker=await service.request('/api/config',{method:'POST',token:editor,
  body:setting('pause',['advanced-account-risk'],'cannot-pause-core',initialRevision)});
 assert.equal(protectedWorker.status,400);assert.equal((await readConfig(service,editor)).revision,initialRevision);
 assert.equal((await service.command('hold',{kind:'public-factor',handle:'drain'})).accepted,true);
 const paused=await service.request('/api/config',{method:'POST',token:editor,
  body:setting('pause',['public-factor'],'http-pause-factor',config.revision)});
 assert.equal(paused.value.ok,true);assert.equal(paused.value.optionalResearchWorkers.status,'draining');
 assert.equal((await service.command('try',{kind:'public-factor'})).accepted,false);
 const deniedJob=await service.request('/api/research/public-factors',{method:'POST',token:editor,body:factorPayload(2)});
 assert.equal(deniedJob.value.ok,false);
 assert.equal((await service.command('risk')).admitted,1);
 const independent=await service.request('/api/config',{method:'POST',token:editor,
  body:{expectedRevision:paused.value.revision,favoriteWorkspaces:['risk','ops']}});
 assert.equal(independent.value.ok,true,'the original unrelated settings edit can advance the global revision during drain');
 await service.command('release',{handle:'drain'});config=await settledConfig(service,editor);
 assert.equal(config.optionalResearchWorkers.status,'paused');assert.equal(config.optionalResearchWorkers.history[0].status,'paused');
 assert.deepEqual(config.favoriteWorkspaces,['risk','ops'],'drain completion preserves the newer original settings');
 const retained=JSON.parse(fs.readFileSync(path.join(service.root,'config.json'))).optionalResearchWorkers;
 assert.equal(retained.pending,null);assert.equal(retained.history[0].requestId,'http-pause-factor');
 const stale=await service.request('/api/config',{method:'POST',token:editor,
  body:setting('resume',['public-factor'],'stale-http-resume',initialRevision)});assert.equal(stale.status,409);
 await service.restart();const freshEditor=await service.login();config=await readConfig(service,freshEditor);
 assert.equal(config.optionalResearchWorkers.status,'paused');assert.equal((await service.command('try',{kind:'public-factor'})).accepted,false);
 const resumed=await service.request('/api/config',{method:'POST',token:freshEditor,
  body:setting('resume',['public-factor'],'http-resume-factor',config.revision)});
 assert.equal(resumed.value.ok,true);assert.equal(resumed.value.optionalResearchWorkers.status,'active');
 assert.deepEqual(resumed.value.optionalResearchWorkers.effectivePausedKinds,['research']);
 assert.equal((await service.command('try',{kind:'research'})).accepted,false,'HTTP recovery cannot override the original startup restriction');
 const result=await service.request('/api/research/public-factors',{method:'POST',token:freshEditor,body:factorPayload(2)});
 assert.equal(result.value.ok,true);assert.ok(result.value.result.observations.every(row=>row.status==='available'));
 assert.equal(result.value.result.canTrade,false);assert.equal(result.value.result.productionWeightsChanged,false);
 const readiness=await service.request('/api/system/readiness',{token:freshEditor});
 const worker=readiness.value.result.components.find(row=>row.id==='worker-budget');
 assert.deepEqual(worker.optionalAdmission.pausedKinds,['research']);assert.deepEqual(worker.runtimeOptionalAdmission.pausedKinds,[]);
 t.diagnostic(JSON.stringify({scope:'original-B15-local-config-http',actualNativeWorkers:true,privateConfigRestart:true,
  anonymousAndViewerDenied:true,originAndRevisionChecked:true,originalFactorConsumerRecovered:true,
  riskReservationChanged:false,startupOverride:false,realNotificationsSent:false,productionCertified:false}));
});
