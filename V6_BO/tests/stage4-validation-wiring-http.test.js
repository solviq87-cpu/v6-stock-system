'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const S=require('../src/core/research-workspace-store');
test('actual private diagnostic worker stores the eleven reviews and independently invalidates a global paired denominator', {timeout:45000}, async()=>{
 const f=await createFixture({count:0});try{
  const posted=await f.request('/api/research/evolution','POST',{action:'diagnostics',requestId:'stage4_validation_http_original',symbol:'600001'});
  assert.equal(posted.status,200,posted.raw);assert.equal(posted.body.ok,true,posted.raw);
  const original=posted.body.result.stage4Validation;assert.equal(original.items.length,11);
  assert.deepEqual(original.items.map(x=>x.taskId),['E03','E04','E05','E06','E07','E08','F01','F02','F04','F05','F08']);
  assert.ok(original.items.every(x=>x.canTrain===false&&x.canTrade===false&&x.canNotify===false&&x.independentEffectVerified===false));
  const first=await f.request('/api/research/evolution?symbol=600001');assert.equal(first.status,200,first.raw);
  assert.equal(first.body.result.sources.diagnosticRecord,posted.body.recordId);assert.deepEqual(first.body.result.statistics.diagnostics.stage4Validation,original);
  const fingerprint=first.body.result.sources.stage4ValidationInputsFingerprint;assert.match(fingerprint,/^[a-f0-9]{64}$/);
  const again=await f.request('/api/research/evolution?symbol=600001');assert.equal(again.body.result.sources.diagnosticRecord,posted.body.recordId,'own saved receipt and time passage must not invalidate unchanged inputs');
  const at=Date.now();S.appendEvent(path.join(f.tmp,'data/research-workspace'),'analysis',{symbol:'000001',asOf:at,provider:'tencent',priceBasis:'unadjusted',sampleSet:'test',bars:[],systems:[]},{requestId:'stage4_validation_other_security',now:at});
  const changed=await f.request('/api/research/evolution?symbol=600001');assert.equal(changed.status,200,changed.raw);
  assert.equal(changed.body.result.sources.diagnosticRecord,null,'another security changes the global denominator; no old paired review is current');
  assert.notEqual(changed.body.result.sources.stage4ValidationInputsFingerprint,fingerprint);
  assert.equal(changed.body.result.sources.stage4InputsFingerprint,first.body.result.sources.stage4InputsFingerprint,'selected-stock indicator and cross-asset inputs did not change');
  assert.equal(changed.body.result.sources.modelInputsFingerprint,first.body.result.sources.modelInputsFingerprint,'original numeric model evidence did not change');
  for(const token of ['',f.viewerToken]){const denied=await f.request('/api/research/evolution?symbol=600001','GET',null,token);assert.notEqual(denied.body.ok,true);assert.equal(denied.body.result,undefined);}
 }finally{await f.close();}
});
