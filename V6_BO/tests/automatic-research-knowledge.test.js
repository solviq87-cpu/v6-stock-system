'use strict';
// Original private stores and consumers; synthetic inputs do not attest a
// supplier, production service, model quality or investment return.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace'),D=require('../src/core/research-workspace-decision');
const K=require('../src/core/research-knowledge-index'),O=require('../src/core/stock-observation-store'),I=require('../src/core/research-interaction-workbench');
const {createAutomaticResearch}=require('../src/research/automatic-research'),{fixture,at,dates}=require('./helpers/research-workspace-fixtures');
const atTime=(now,fn)=>{const real=Date.now;Date.now=()=>now;try{return fn();}finally{Date.now=real;}};
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-auto-knowledge-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {workspaceRoot:path.join(dir,'workspace'),observationRoot:path.join(dir,'observations'),evidenceRoot:path.join(dir,'evidence')};}
function analysis(root,index,{symbol='600000',provider='tencent',priceBasis='unadjusted',recordedAt=at(index),requestId='auto_knowledge_analysis_'+index+'_'+symbol+'_'+provider}={}){
 const data=D.buildWorkspaceDecision(fixture({index,symbol,provider}));data.priceBasis=priceBasis;
 return S.appendEvent(root,'analysis',data,{now:recordedAt,requestId});
}
function register(root,event,now,{validUntil=at(75),previousId=null}={}){
 return atTime(now,()=>K.saveKnowledge(root,{action:'record-knowledge',requestId:'auto_knowledge_record_'+event.hash.slice(0,20),expectedRevision:S.readEvents(root).filter(e=>e.kind==='diagnostic').length,
  value:{sourceId:event.hash,previousId,validUntil}},{now,beforeCommit:()=>true}));
}
function withdraw(root,record,now){return atTime(now,()=>K.saveKnowledge(root,{action:'withdraw-knowledge',requestId:'auto_knowledge_withdraw_'+record.hash.slice(0,20),expectedRevision:S.readEvents(root).filter(e=>e.kind==='diagnostic').length,value:{recordId:record.hash}},{now,beforeCommit:()=>true}));}
function observe(paths,index=72){const f=fixture({index});f.stock.bars=f.stock.bars.map(row=>Object.fromEntries(['date','open','high','low','close','volume','amount'].map(k=>[k,row[k]])));return atTime(at(index),()=>O.retainStockObservation(paths.observationRoot,{stock:f.stock,observedAt:f.asOf}));}
function runner(paths,options={}){let now=at(72),calls=0;
 const run=createAutomaticResearch({paths:()=>paths,getDay:()=>dates[72],defaultSymbol:()=> '600000',clock:()=>now,canPersist:()=>false,
  calendar:()=>({tradeDates:dates}),fetchHistory:async()=>{calls++;throw Error('unexpected external history request');},...options});
 return {run,setNow:n=>now=n,historyCalls:()=>calls};
}

test('L35 original automatic research retains known same-security provider and price-basis knowledge without changing rule results',async t=>{
 const paths=setup(t),root=paths.workspaceRoot,origin=analysis(root,70),record=register(root,origin,at(70)+1000);
 register(root,analysis(root,70,{symbol:'000001',recordedAt:at(70)+2000}),at(70)+3000);
 register(root,analysis(root,70,{provider:'eastmoney',recordedAt:at(70)+4000}),at(70)+5000);
 const selected=analysis(root,72);observe(paths);const before=S.readEvents(root),{run,setNow,historyCalls}=runner(paths);
 const result=await run(),context=result.knowledgeContext;
 assert.equal(context.status,'available');assert.equal(context.available,1);assert.equal(context.runId,selected.hash);assert.equal(context.decisionAt,selected.data.asOf);
 assert.equal(context.priceBasis,'unadjusted');assert.equal(context.rows[0].recordId,record.hash);assert.equal(context.rows[0].sourceId,origin.hash);
 assert.equal(context.rows[0].version,1);assert.equal(context.rows[0].references[0].id,origin.hash);assert.equal(context.rows[0].oppositionCount,origin.data.conditions.filter(c=>c.status==='fail').length);
 assert.equal(context.canTrain,false);assert.equal(context.canTrade,false);assert.equal(context.canNotify,false);assert.equal(context.productionWeightsChanged,false);
 assert.ok(Object.isFrozen(context.rows[0]));assert.throws(()=>{context.rows[0].version=999;},TypeError);
 assert.ok(!JSON.stringify(context).includes('private-test-value'));assert.deepEqual(S.readEvents(root),before);assert.equal(historyCalls(),0);
 const legacy=await runner(paths,{readWorkspace:(...args)=>{const view=W.workspaceView(...args);delete view.knowledgeIndex;return view;}}).run();
 assert.deepEqual(result.systems,legacy.systems);assert.deepEqual(result.research36,legacy.research36);assert.deepEqual(result.patternReadout,legacy.patternReadout);
 setNow(at(72)+1);assert.equal(await run(),result);assert.equal(run.reuseStats().decisionComputations,1);
 const restarted=await runner(paths).run();assert.deepEqual(restarted.knowledgeContext,context);
});

test('L35 automatic knowledge withdrawal expiry replacement and source revision invalidate original cached results and preserve replay',async t=>{
 for(const variant of ['withdraw','expiry','replacement','source-revised']){
  const paths=setup(t),root=paths.workspaceRoot,origin=analysis(root,70),record=register(root,origin,at(70)+1000,{validUntil:at(73)}),selected=analysis(root,72);observe(paths);
  const before=S.readEvents(root),{run,setNow}=runner(paths),first=await run();assert.equal(first.knowledgeContext.available,1);assert.equal(await run(),first);
  const later=variant==='expiry'?at(73):at(72)+1000;
  if(variant==='withdraw')withdraw(root,record,later);
  if(variant==='replacement')register(root,selected,later,{previousId:record.hash});
  if(variant==='source-revised')analysis(root,70,{recordedAt:later,requestId:'auto_knowledge_revised_origin'});
  setNow(later);const changed=await run();assert.notEqual(changed,first,variant);assert.equal(changed.knowledgeContext.available,0,variant);
  assert.notEqual(changed.knowledgeContext.fingerprint,first.knowledgeContext.fingerprint,variant);
  assert.equal(await run(),changed);
  const verdicts=result=>result.systems.map(({id,verdict,known,total,coverageOnly})=>({id,verdict,known,total,coverageOnly}));
  assert.deepEqual(verdicts(changed),verdicts(first));assert.equal(run.reuseStats().historyAdapterCalls,0);
  if(variant==='replacement')assert.equal(changed.knowledgeContext.excludedAfterDecision,1);
  setNow(at(72));const historical=await run();assert.equal(historical.knowledgeContext.available,1);assert.equal(historical.knowledgeContext.rows[0].recordId,record.hash);
  assert.deepEqual(S.readEvents(root).slice(0,before.length),before);
 }
});

test('L35 a knowledge revision cannot join an old automatic flight or survive unreadable original private evidence',async t=>{
 const paths=setup(t),root=paths.workspaceRoot,origin=analysis(root,70),record=register(root,origin,at(70)+1000);analysis(root,72);observe(paths);
 const {run}=runner(paths),first=run('600000');withdraw(root,record,at(72));const after=run('600000');
 const [historical,current]=await Promise.all([first,after]);assert.notEqual(historical,current);assert.equal(current.knowledgeContext.available,0);
 assert.equal(run.reuseStats().inFlightJoins,0);assert.equal((await run()).knowledgeContext.available,0);
 const file=path.join(root,'000001.json'),bytes=fs.readFileSync(file);fs.writeFileSync(file,'{}');
 await assert.rejects(run(),/完整性/);fs.writeFileSync(file,bytes);
 assert.equal((await run()).knowledgeContext.available,0);assert.equal(run.reuseStats().historyAdapterCalls,0);
});

test('L35 original adjusted knowledge cannot enter an unadjusted explanation or automatic analysis and price basis is explicit',async t=>{
 for(const priceBasis of ['qfq','hfq']){
  const paths=setup(t),root=paths.workspaceRoot,origin=analysis(root,70,{priceBasis}),record=register(root,origin,at(70)+1000),selected=analysis(root,72);observe(paths);
  const snapshot=S.readEvents(root),query={symbol:'600000',provider:'tencent',decisionAt:at(72),asOf:at(72)};
  const row=K.readKnowledgeIndex(root,{asOf:at(72)}).rows[0];assert.equal(row.priceBasis,priceBasis);assert.equal(row.sourceFingerprint,record.data.sourceFingerprint);
  for(const invalid of [undefined,null,'','unknown','forward-adjusted'])assert.throws(()=>K.readKnowledgeForDecision(root,{...query,priceBasis:invalid}),/知识登记/);
  assert.equal(K.readKnowledgeForDecision(root,{...query,priceBasis:'unadjusted'}).available,0);
  assert.equal(K.readKnowledgeForDecision(root,{...query,priceBasis}).rows[0].recordId,record.hash);
  const reply=await I.explain(root,{action:'explain',symbol:'600000',runId:selected.hash,asOf:at(72),question:'opposition'},{authorize:()=>true,adapter:null});
  assert.equal(reply.knowledgeContext.available,0);
  // The original workspace already refuses numerical comparison across mixed
  // price bases, before automatic research can receive any knowledge.
  await assert.rejects(runner(paths).run(),/不同身份不能直接比较/);
  assert.deepEqual(S.readEvents(root),snapshot);
 }
});

test('L35 original automatic HTTP exposes knowledge only through the existing editor read gate', {timeout:30000},async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-auto-knowledge-http-')),clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(at(72)));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const app=await createFixture({count:0,clockFile});t.after(()=>app.close());
 const paths={workspaceRoot:path.join(app.tmp,'data/research-workspace'),observationRoot:path.join(app.tmp,'data/stock-observations')},root=paths.workspaceRoot;
 const source=analysis(root,70),record=register(root,source,at(70)+1000);analysis(root,72);observe(paths);
 const url='/api/research/automatic-evidence?symbol=600000',first=await app.request(url);
 assert.equal(first.status,200,JSON.stringify(first.body));assert.equal(first.headers['cache-control'],'private, no-store');
 assert.equal(first.body.result.knowledgeContext.rows[0].recordId,record.hash);assert.equal(first.body.reuse.historyAdapterCalls,0);
 for(const token of ['',app.viewerToken]){const denied=await app.request(url,'GET',null,token);assert.ok(denied.status===403||denied.body.locked);assert.equal(denied.body.result,undefined);assert.equal(denied.body.reuse,undefined);}
 const before=S.readEvents(root);fs.writeFileSync(clockFile,String(at(72)+1000));withdraw(root,record,at(72)+1000);
 const current=await app.request(url);assert.equal(current.body.result.knowledgeContext.available,0);assert.equal(current.body.reuse.decisionComputations,2);
 assert.deepEqual(S.readEvents(root).slice(0,before.length),before);assert.equal(current.body.result.canTrade,false);
});
