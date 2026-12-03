'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./helpers/v6-studio-fixture');
const store=require('../src/core/research-workspace-store');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
test('actual private worker archives descriptive late-receipt OHLC separately from causal training and invalidates on new evidence',{timeout:120000},async()=>{
 const f=await createFixture({count:3});
 try{
  await f.request('/api/paper');const accounts=['pool','pre'].map(x=>path.join(f.tmp,'data/order-accounts',x+'.json')),before=accounts.map(x=>digest(fs.readFileSync(x)));
  const now=Date.now(),workspace=path.join(f.tmp,'data/research-workspace');
  const bars=[100,99,101,100].map((close,i)=>({date:'2025-01-0'+(i+1),open:close,high:close+1,low:close-1,close,volume:100,knownAt:now,complete:true}));
  const data={symbol:'600001',name:'隔离算术样本',asOf:now,provider:'tencent',priceBasis:'unadjusted',sampleSet:'test',bars};
  store.appendEvent(workspace,'analysis',data,{requestId:'ohlc_http_test_input',now});
  const denied=await f.request('/api/research/evolution?symbol=600001','GET',null,f.viewerToken);assert.equal(denied.status,403);
  const r=await f.request('/api/research/evolution','POST',{action:'diagnostics',requestId:'ohlc_http_test_diagnostic',symbol:'600001'});
  assert.equal(r.status,200,r.raw);assert.equal(r.body.result.status,'not-evaluated','test/late-received history does not become a historical causal dataset');
  const value=r.body.result.volatilityResearch[0];assert.equal(value.status,'descriptive-only');assert.equal(value.samplePurpose,'synthetic-arithmetic');assert.equal(value.sample.returnObservations,3);assert.equal(value.canTrade,false);assert.equal(value.pointInTimeCertified,false);
  const stage4=r.body.result.stage4Indicators;assert.equal(stage4.series[0].items.length,9);assert.equal(stage4.series[0].sampleSet,'test');
  assert.ok(stage4.series[0].items.every(x=>x.canTrain===false&&x.canTrade===false&&x.canNotify===false));
  assert.equal(stage4.series[0].items.find(x=>x.taskId==='A06').reason,'insufficient-history');
  const restored=await f.request('/api/research/evolution?symbol=600001');assert.equal(restored.status,200,restored.raw);assert.equal(restored.body.result.sources.diagnosticRecord,r.body.recordId);assert.deepEqual(restored.body.result.statistics.diagnostics.volatilityResearch[0],value);
  assert.deepEqual(restored.body.result.statistics.diagnostics.stage4Indicators,stage4,'original worker result survives journal and private HTTP readback');
  const after=Date.now();store.appendEvent(workspace,'analysis',{...data,asOf:after,bars:bars.map((b,i)=>i===3?{...b,close:100.5,knownAt:after}:b)},{requestId:'ohlc_http_test_revision',now:after});
  const changed=await f.request('/api/research/evolution?symbol=600001');assert.equal(changed.status,200,changed.raw);assert.equal(changed.body.result.sources.diagnosticRecord,null,'changed raw descriptive evidence invalidates the old receipt even when causal history is still unavailable');
  const again=await f.request('/api/research/evolution','POST',{action:'diagnostics',requestId:'ohlc_stage4_new_source_diagnostic',symbol:'600001'});
  assert.equal(again.status,200,again.raw);assert.equal(again.body.result.stage4CrossAsset.items.length,7);
  const beforeImport=(await f.request('/api/research/evolution?symbol=600001')).body.result;
  assert.equal(beforeImport.sources.diagnosticRecord,again.body.recordId);
  const received=Date.now();
  require('../src/core/research-stage4-crossasset').importCrossAssetEvidence({workspaceRoot:workspace,
   input:{asOf:received,source:'isolated-empty-contract-no-financial-observations'},requestId:'ohlc_crossasset_empty_contract',now:received,beforeCommit:()=>true});
  const afterImport=(await f.request('/api/research/evolution?symbol=600001')).body.result;
  assert.equal(afterImport.sources.diagnosticRecord,null,'new original cross-asset journal input invalidates its diagnostic even when all price/model data are unchanged');
  assert.notEqual(afterImport.sources.stage4InputsFingerprint,beforeImport.sources.stage4InputsFingerprint);
  assert.equal(afterImport.sources.modelInputsFingerprint,beforeImport.sources.modelInputsFingerprint);
  const oldCutoff=(await f.request('/api/research/evolution?symbol=600001&asOf='+again.body.recordedAt)).body.result;
  assert.equal(oldCutoff.sources.diagnosticRecord,again.body.recordId,'future import cannot invalidate an earlier immutable view');
  assert.deepEqual(accounts.map(x=>digest(fs.readFileSync(x))),before);
 }finally{await f.close();}
});
