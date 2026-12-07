
'use strict';
// Real private journals and original consumers; all market/model inputs here
// are explicit synthetic fixtures, never evidence of a deployed model or return.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace'),D=require('../src/core/research-workspace-decision'),I=require('../src/core/research-interaction-workbench');
const {fixture,at}=require('./helpers/research-workspace-fixtures');
const clock=(now,fn)=>{const real=Date.now;Date.now=()=>now;try{return fn();}finally{Date.now=real;}};
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-knowledge-consumer-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'workspace');}
function analysis(root,index,{symbol='600000',provider='tencent',recordedAt=at(index),requestId='knowledge_consumer_analysis_'+index+'_'+symbol+'_'+provider}={}){
 const data=D.buildWorkspaceDecision(fixture({index,symbol,provider}));return S.appendEvent(root,'analysis',data,{now:recordedAt,requestId});
}
function register(root,source,now,{validUntil=at(75),previousId=null,requestId='knowledge_consumer_record_'+source.hash.slice(0,20)}={}){
 return clock(now,()=>W.saveSettings(root,{action:'record-knowledge',requestId,expectedRevision:S.readEvents(root).filter(e=>e.kind==='diagnostic').length,value:{sourceId:source.hash,previousId,validUntil}},{beforeCommit:()=>true}));
}
function withdraw(root,record,now){return clock(now,()=>W.saveSettings(root,{action:'withdraw-knowledge',requestId:'knowledge_consumer_withdraw_'+record.hash.slice(0,20),expectedRevision:S.readEvents(root).filter(e=>e.kind==='diagnostic').length,value:{recordId:record.hash}},{beforeCommit:()=>true}));}
const input=(event,asOf=event.recordedAt)=>({action:'explain',symbol:event.data.symbol,runId:event.hash,asOf,question:'opposition'});
function model(fn){let calls=0;return {id:'synthetic-knowledge-adapter',calls:()=>calls,complete:async req=>{calls++;const facts=JSON.parse(req.prompt.split('条件：').at(-1));return {text:JSON.stringify(await fn(facts,req))};}};}

test('L35 original explanation consumes only same-security and same-provider knowledge known at the decision cutoff',async t=>{
 const root=setup(t),origin=analysis(root,70),same=register(root,origin,at(70)+1000),wrong=analysis(root,70,{symbol:'000001',recordedAt:at(70)+2000});register(root,wrong,at(70)+3000);
 const provider=analysis(root,70,{provider:'eastmoney',recordedAt:at(70)+4000});register(root,provider,at(70)+5000);
 const selected=analysis(root,72),late=register(root,selected,at(72)+1000,{previousId:same.hash}),before=S.readEvents(root);let seen;
 const adapter=model((facts,req)=>{seen={facts,prompt:req.prompt};const k=facts.find(f=>f.kind==='original-knowledge');assert.ok(k,'original knowledge must reach the actual model boundary');
  return {answer:'仅引用已封存研究反证',citations:[k.id],claims:[{field:'knowledge-opposition-count',citation:k.id,value:k.oppositionCount}]};});
 const result=await I.explain(root,input(selected),{authorize:()=>true,adapter});
 assert.equal(result.status,'completed');assert.equal(adapter.calls(),1);assert.equal(result.knowledgeContext.used,1);
 assert.equal(result.knowledgeContext.decisionAt,selected.data.asOf);assert.equal(result.citations[0].knowledge.recordId,same.hash);
 assert.equal(result.citations[0].refs[0].ref,'knowledge:'+same.hash);assert.equal(result.grounding.claims[0].kind,'archived-knowledge-counterevidence');
 assert.equal(result.grounding.claims[0].value,origin.data.conditions.filter(c=>c.status==='fail').length);
 assert.ok(!seen.prompt.includes('private-test-value'));assert.ok(!seen.prompt.includes('合成验证股票'));assert.ok(!seen.prompt.includes(late.hash));
 assert.deepEqual(S.readEvents(root),before);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
});

test('L35 withdrawal, expiry and source revision invalidate model reuse while historical cutoff and original evidence survive',async t=>{
 for(const variant of ['withdraw','expiry','source-revised']){
  const root=setup(t),origin=analysis(root,70),record=register(root,origin,at(70)+1000,{validUntil:at(73)}),selected=analysis(root,72),original=S.readEvents(root);
  const adapter=model(facts=>{const k=facts.find(f=>f.kind==='original-knowledge');return {answer:'仅核对原封存依据',citations:[k?.id||facts[0].id]};});
  const first=await I.explain(root,input(selected),{authorize:()=>true,adapter});assert.equal(first.status,'completed');assert.equal(first.knowledgeContext.used,1);
  assert.equal((await I.explain(root,input(selected),{authorize:()=>true,adapter})).comparison.modelCalls,0);assert.equal(adapter.calls(),1);
  const later=variant==='expiry'?at(73):at(72)+1000;
  if(variant==='withdraw')withdraw(root,record,later);
  if(variant==='source-revised')analysis(root,70,{recordedAt:later,requestId:'knowledge_consumer_corrected_source'});
  const current=await I.explain(root,input(selected,later),{authorize:()=>true,adapter});assert.equal(current.knowledgeContext.used,0,variant);assert.equal(current.status,'completed');assert.equal(adapter.calls(),2);
  assert.notEqual(current.comparison.inputFingerprint,first.comparison.inputFingerprint);
  const old=await I.explain(root,input(selected),{authorize:()=>true,adapter});assert.equal(old.knowledgeContext.used,1);
  assert.deepEqual(S.readEvents(root).slice(0,original.length),original);
 }
});

test('L35 a withdrawal during the original async adapter response cannot return or cache stale knowledge commentary',async t=>{
 const root=setup(t),origin=analysis(root,70),record=register(root,origin,at(70)+1000),selected=analysis(root,72);
 const adapter=model(facts=>{const k=facts.find(f=>f.kind==='original-knowledge');assert.ok(k);withdraw(root,record,at(72));return {answer:'原知识支持结论',citations:[k.id]};});
 const result=await I.explain(root,input(selected),{authorize:()=>true,adapter});assert.equal(result.status,'failed');assert.equal(result.validationReason,'knowledge-source-changed');assert.equal(result.answer,undefined);
 assert.equal(result.knowledgeContext.used,0);assert.equal(result.canTrade,false);
});

test('L35 unconfigured or revoked original consumers never dispatch knowledge to an adapter or mutate its journal',async t=>{
 const root=setup(t),origin=analysis(root,70);register(root,origin,at(70)+1000);const selected=analysis(root,72),before=S.readEvents(root);
 const off=await I.explain(root,input(selected),{authorize:()=>true,adapter:null});assert.equal(off.status,'unconfigured');assert.equal(off.modelCalled,false);assert.equal(off.knowledgeContext.available,1);
 const adapter=model(()=>{throw Error('must not call');});const denied=await I.explain(root,input(selected),{authorize:()=>false,adapter});assert.equal(denied.status,'denied');assert.equal(adapter.calls(),0);assert.equal(denied.knowledgeContext,undefined);assert.deepEqual(S.readEvents(root),before);
});

test('L34 original mature failure intake reaches knowledge through the real private HTTP worker, withdrawal and restart', {timeout:30000},async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),F=require('../src/core/model-forward-evaluation'),{runWorkspaceJob}=require('../src/server/research-workspace-job');
 const app=await createFixture({count:0});t.after(()=>app.close());const root=path.join(app.tmp,'data/research-workspace'),forecastIds=[];
 for(const index of [70,72]){
  const source=analysis(root,index),prepared=F.prepareInput(source),now=source.recordedAt+2000;
  const frozen=clock(now,()=>W.saveModelForecast(root,{action:'freeze-forecast',runId:source.hash,requestId:'knowledge_http_forecast_'+index,
   prediction:{schemaVersion:1,inputFingerprint:prepared.inputFingerprint,symbol:prepared.symbol,provider:prepared.provider,originDate:prepared.originDate,
    generatedAt:source.recordedAt+1000,model:{id:'M05',revision:'knowledge-http-baseline-v1'},forecasts:[{horizon:1,targetDate:prepared.targets[0].targetDate,point:100,pointKind:'point',quantiles:[]}]}},{beforeCommit:()=>true}));
  analysis(root,index+1);forecastIds.push(frozen.forecastId);
 }
 const now=Date.now(),evaluation=F.evaluationView(root,S.readEvents(root),{asOf:now}),evidence=evaluation.rows.filter(r=>forecastIds.includes(r.id)).map(r=>({forecastId:r.id,horizon:r.horizon,outcomeRunId:r.outcomeRunId}));
 const deadline=now+86400000,endpoint='/api/research/workspace',body={action:'register-research-problem',requestId:'knowledge_http_problem',expectedRevision:0,evidence,hypothesis:'核对原成熟预测反例',validUntil:deadline};
 const problem=await app.request(endpoint,'POST',body);assert.equal(problem.status,200,JSON.stringify(problem.body));assert.equal(problem.body.ok,true);
 const before=S.readEvents(root),command={action:'record-knowledge',requestId:'knowledge_http_record',expectedRevision:1,value:{sourceId:problem.body.problemId,previousId:null,validUntil:deadline}};
 for(const token of ['',app.viewerToken]){const denied=await app.request(endpoint,'POST',command,token);assert.ok(denied.status===403||denied.body.locked);assert.equal(denied.body.recordId,undefined);}
 const saved=await app.request(endpoint,'POST',command);assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal(saved.body.ok,true);assert.match(saved.body.recordId,/^[a-f0-9]{64}$/);
 assert.equal((await app.request(endpoint,'POST',command)).body.recordId,saved.body.recordId);
 const snapshot=await app.request(endpoint+'?symbol=600000');assert.equal(snapshot.status,200);assert.equal(snapshot.headers['cache-control'],'no-store');
 const row=snapshot.body.result.knowledgeIndex.rows[0];assert.equal(row.type,'counterexample');assert.equal(row.summary.errors.length,2);assert.equal(row.usableForResearch,true);
 assert.equal(row.sourceId,problem.body.problemId);assert.equal(row.recordId,saved.body.recordId);
 const persisted=S.readEvents(root),asOf=persisted.at(-1).recordedAt,K=require('../src/core/research-knowledge-index');
 assert.equal(row.priceBasis,'unadjusted');
 for(const priceBasis of ['unadjusted','qfq','hfq']){
  const context=K.readKnowledgeForDecision(root,{symbol:'600000',provider:'tencent',priceBasis,decisionAt:asOf,asOf});
  assert.equal(context.available,priceBasis==='unadjusted'?1:0);
 }
 const restarted=await runWorkspaceJob({action:'view',root,query:{symbol:'600000',asOf},now:Date.now()});assert.equal(restarted.ok,true);assert.deepEqual(restarted.result.knowledgeIndex.rows,snapshot.body.result.knowledgeIndex.rows);
 const withdrawn=await app.request(endpoint,'POST',{action:'withdraw-knowledge',requestId:'knowledge_http_withdraw',expectedRevision:2,value:{recordId:row.recordId}});
 assert.equal(withdrawn.status,200,JSON.stringify(withdrawn.body));
 const current=await app.request(endpoint+'?symbol=600000&export=1');assert.equal(current.body.result.knowledgeIndex.rows[0].status,'withdrawn');assert.deepEqual(current.body.result.knowledgeIndex.current,[]);
 const history=await runWorkspaceJob({action:'view',root,query:{symbol:'600000',asOf},now:Date.now()});assert.equal(history.result.knowledgeIndex.rows[0].usableForResearch,true);
 assert.deepEqual(S.readEvents(root).slice(0,before.length),before);assert.equal(fs.existsSync(path.join(root,'knowledge')),false);
});

test('L35 knowledge citations cannot become a security price, probability, invented count or unrelated forecast fact',async t=>{
 const root=setup(t),origin=analysis(root,70);register(root,origin,at(70)+1000);const selected=analysis(root,72),expected=origin.data.conditions.filter(c=>c.status==='fail').length;
 for(const [field,value] of [['knowledge-opposition-count',expected+1],['knowledge-counterexample-count',2],['price',10],['code','600000'],['probability',.9]]){
  const adapter=model(facts=>{const k=facts.find(f=>f.kind==='original-knowledge');assert.ok(k);return {answer:'仅核对原知识',citations:[k.id],claims:[{field,citation:k.id,value}]};});
  const result=await I.explain(root,input(selected),{authorize:()=>true,adapter});assert.equal(result.status,'failed',field);assert.equal(result.answer,undefined);assert.equal(result.canTrade,false);
 }
});

test('L35 a forecast source failing after its historical read leaves unrelated knowledge readable and its derived price basis unknown',t=>{
 const root=setup(t),F=require('../src/core/model-forward-evaluation'),K=require('../src/core/research-knowledge-index'),P=require('../src/core/research-problem-intake'),ids=[];
 for(const index of [70,72]){
  const source=analysis(root,index),prepared=F.prepareInput(source);
  const saved=clock(source.recordedAt+2000,()=>W.saveModelForecast(root,{action:'freeze-forecast',runId:source.hash,requestId:'knowledge_read_failure_forecast_'+index,
   prediction:{schemaVersion:1,inputFingerprint:prepared.inputFingerprint,symbol:prepared.symbol,provider:prepared.provider,originDate:prepared.originDate,
    generatedAt:source.recordedAt+1000,model:{id:'M05',revision:'knowledge-read-failure-v1'},forecasts:[{horizon:1,targetDate:prepared.targets[0].targetDate,point:100,pointKind:'point',quantiles:[]}]}},{beforeCommit:()=>true}));
  analysis(root,index+1);ids.push(saved.forecastId);
 }
 const conclusion=register(root,analysis(root,74),at(74)+1000),now=at(74)+2000;
 const evidence=F.evaluationView(root,S.readEvents(root),{asOf:now}).rows.filter(r=>ids.includes(r.id)).map(r=>({forecastId:r.id,horizon:r.horizon,outcomeRunId:r.outcomeRunId}));
 const problem=clock(now,()=>P.registerResearchProblem(root,{action:'register-research-problem',requestId:'knowledge_read_failure_problem',expectedRevision:1,
  evidence,hypothesis:'核对原成熟预测反例',validUntil:at(75)},{now,beforeCommit:()=>true}));
 const counterexample=register(root,{hash:problem.problemId},now+1000),before=S.readEvents(root),forecastRoot=F.rootFor(root),file=path.join(forecastRoot,'000001.json'),original=fs.readFileSync(file),read=S.readEvents;
 let sourceReads=0;t.after(()=>{if(fs.existsSync(forecastRoot))fs.writeFileSync(file,original);});
 t.mock.method(S,'readEvents',(directory,options)=>{
  const rows=read(directory,options);
  // Corrupt the actual private source only after the original historical
  // receipt was read, so current-source revalidation takes its existing path.
  if(directory===forecastRoot&&++sourceReads===1)fs.writeFileSync(file,'{}');
  return rows;
 });
 const view=K.readKnowledgeIndex(root,{asOf:now+1000}),failed=view.rows.find(r=>r.recordId===counterexample.hash),other=view.rows.find(r=>r.recordId===conclusion.hash);
 assert.equal(failed.status,'source-unavailable');assert.equal(failed.priceBasis,null);assert.equal(failed.usableForResearch,false);assert.equal(failed.summary.errors.length,2);
 assert.equal(other.status,'current-research');assert.equal(other.priceBasis,'unadjusted');assert.equal(other.usableForResearch,true);
 assert.deepEqual(S.readEvents(root),before);
});
