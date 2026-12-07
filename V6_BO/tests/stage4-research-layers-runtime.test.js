'use strict';
// Declared synthetic original journal/decision inputs; no actual model or market.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision'),W=require('../src/core/research-interaction-workbench');
const {fixture,at}=require('./helpers/research-workspace-fixtures');
function data(index=70){
 const d=D.buildWorkspaceDecision(fixture({index}));d.regime='index-up';d.evidence=[];d.conditions=[];
 for(const [id,system,field,value,op,threshold] of [['strength','research36','strength',80,'>=',70],['gpt:3:risk','gpt','riskScore',0,'<=',45],['fourteen:11','fourteen','11',2,'<',4]]){
  const n={symbol:d.symbol,source:d.provider,availableAt:d.asOf-1,receivedAt:d.asOf-1,sourceTimestamp:d.asOf-2,periodEnd:d.asOf-2,status:'observed-unverified',value,unit:'score-points',field,evidenceRef:d.observationHash};n.id=S.digest(n);d.evidence.push(n);
  d.conditions.push({id,system,version:'original-v1',field,value,op,threshold,status:'pass',evidenceIds:[n.id]});
 }
 d.systems=[{id:'fourteen',version:'original-v1',verdict:'pass'}];
 const start=Date.parse(d.tradeDate+'T09:30:00+08:00'),end=Date.parse(d.tradeDate+'T15:00:00+08:00');
 d.context.marketLinkageEvidence={provider:d.provider,symbol:d.symbol,tradeDate:d.tradeDate,knownAt:d.asOf,window:{start,end},returnBasis:'unadjusted',
  benchmark:{provider:d.provider,code:'000001',name:'明确基准',return:0,knownAt:d.asOf},classification:{provider:d.provider,version:'frozen-v1',knownAt:start-1000,effectiveAt:start-1000},
  methodology:{},boards:[{category:'industry',code:'bank',name:'原板块',members:[d.symbol],membersKnownAt:start-1000,membersEffectiveAt:start-1000,return:-.03,knownAt:d.asOf}],stocks:[{symbol:d.symbol,return:.01,knownAt:d.asOf}]};
 return d;
}
function setup(t,index=70){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-research-layers-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const d=data(index),event=S.appendEvent(root,'analysis',d,{now:d.asOf,requestId:'layers-original-'+index});return {root,d,event,input:{action:'explain',symbol:d.symbol,runId:event.hash,asOf:d.asOf,question:'support'}};}
test('I01/I05 original unconfigured explain exposes source-bound layers and all four direction scopes without a model call',async t=>{
 const x=setup(t),before=S.readEvents(x.root),r=await W.explain(x.root,x.input,{authorize:()=>true,adapter:null});
 assert.equal(r.status,'unconfigured');assert.equal(r.modelCalled,false);assert.equal(r.researchLayers.protocol,'sealed-research-layers-v1');
 assert.equal(r.researchLayers.facts.length,3);assert.equal(r.researchLayers.computations.length,3);
 const c=r.researchLayers.computations.find(c=>c.conditionId==='strength');assert.equal(c.output.value,true);assert.equal(c.output.unit,'boolean');assert.equal(c.inputs[0].value,80);assert.equal(c.inputs[1].value,70);assert.equal(c.method.operator,'>=');
 assert.equal(r.researchLayers.inferences[0].statement,null);assert.equal(r.counterEvidence.expectedDirections,4);
 const directions=Object.fromEntries(r.counterEvidence.directions.map(d=>[d.id,d]));assert.equal(directions.riskGate.checked,1);assert.equal(directions.sectorDecline.found,1);assert.equal(directions.sectorDecline.observations[0].unit,'fraction');assert.equal(directions.counterExamples.status,'unknown');
 assert.equal(r.counterEvidence.allRisksRuledOut,false);assert.deepEqual(S.readEvents(x.root),before);
});
test('I05 uses original same-condition matured paper estimates as failures, preserving missing and truncated scopes',async t=>{
 const x=setup(t);for(const i of [71,90]){const d=data(i);x.event=S.appendEvent(x.root,'analysis',d,{now:d.asOf,requestId:'layers-original-'+i});x.d=d;}
 const r=await W.run({root:x.root},{mode:'evidence-gaps',symbol:x.d.symbol,runId:x.event.hash,asOf:x.d.asOf},null);
 const c=r.counterEvidence.directions.find(d=>d.id==='counterExamples');assert.ok(c.checked>0);assert.ok(c.found>0,'original one-day net cost estimate supplies an actual failed conditional sample');
 assert.ok(c.observations.every(o=>o.evidenceIds.length===3&&o.knownAt<=x.d.asOf));assert.equal(r.counterEvidence.confidence,'not-certified');
});
test('I01 keeps qualitative inference separate from program-checked numeric fields without any new model call',async t=>{
 const x=setup(t);let calls=0;
 const r=await W.explain(x.root,x.input,{authorize:()=>true,adapter:{id:'declared-synthetic-adapter',complete:async()=>{calls++;return {text:JSON.stringify({answer:'仅解释原封存条件',citations:['R1'],claims:[{field:'condition-value',citation:'R1',value:80}]})};}}});
 assert.equal(calls,1);assert.equal(r.status,'completed');assert.match(r.answer,/80/);
 const i=r.researchLayers.inferences[0];assert.equal(i.statement,'仅解释原封存条件');assert.doesNotMatch(i.statement,/80/);assert.equal(i.verified,false);assert.ok(i.assumptions.length>=2);assert.ok(i.basedOn.every(e=>e.knownAt<=x.d.asOf));
 assert.equal(r.grounding.claims[0].value,80);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
});

test('D04 native local-model timeout retains original evidence and never produces a consensus or changes the archive',{timeout:20000},async t=>{
 const x=setup(t),http=require('node:http'),before=S.readEvents(x.root);let calls=0,signal;
 const server=http.createServer((req,_res)=>{calls++;req.resume();});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.closeAllConnections();server.close();});
 const adapter=W.localAdapter({id:'declared-local-timeout-fixture',fetchImpl:(url,options)=>{
  assert.equal(url,'http://127.0.0.1:11434/api/generate');signal=options.signal;
  // Preserve the original adapter's native 12-second AbortSignal and HTTP body;
  // only direct this declared synthetic protocol endpoint to an ephemeral port.
  return fetch('http://127.0.0.1:'+server.address().port+'/api/generate',options);
 }});
 const result=await W.explain(x.root,x.input,{authorize:()=>true,adapter});
 assert.equal(calls,1);assert.equal(signal.aborted,true);assert.equal(result.status,'failed');
 assert.equal(result.answer,undefined);assert.equal(result.citations,undefined);
 assert.equal(result.researchLayers.facts.length,3);assert.equal(result.researchLayers.computations.length,3);
 assert.equal(result.researchLayers.inferences[0].statement,null);assert.equal(result.counterEvidence.allRisksRuledOut,false);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);assert.deepEqual(S.readEvents(x.root),before);
});
test('I01/I05 future evidence, explicit unit conflict and inconsistent archived verdict cannot become checked risk directions',t=>{
 const x=setup(t),d=data(71);d.conditions[0].op='constructor';
 d.conditions[1].unit='CNY';d.conditions[2].status='fail';
 const e=S.appendEvent(x.root,'analysis',d,{now:d.asOf,requestId:'layers-boundaries'}),r=W.readEvidenceGaps({root:x.root},{symbol:d.symbol,runId:e.hash,asOf:d.asOf});
 assert.ok(r.researchLayers.unknowns.some(x=>x.conditionId==='strength'&&x.reason==='original-rule-not-a-single-source-scalar-comparison'));
 assert.ok(r.researchLayers.unknowns.some(x=>x.reason==='explicit-input-and-threshold-unit-conflict'));
 assert.equal(r.counterEvidence.directions.find(x=>x.id==='riskGate').checked,0);
 assert.equal(r.counterEvidence.directions.find(x=>x.id==='knownRisks').checked,3,'conflicting unit does not certify the fourth risk observation');
 const future=data(72);future.evidence[0].availableAt=future.asOf+1;const n=future.evidence[0];delete n.id;n.id=S.digest(n);future.conditions[0].evidenceIds=[n.id];
 const f=S.appendEvent(x.root,'analysis',future,{now:future.asOf,requestId:'layers-future'}),out=W.readEvidenceGaps({root:x.root},{symbol:future.symbol,runId:f.hash,asOf:future.asOf});
 assert.ok(out.researchLayers.facts.every(f=>f.field!=='strength'));assert.ok(out.researchLayers.unknowns.some(x=>x.conditionId==='strength'));
});
test('I05 legacy missing state clocks and invalid sector evidence stay partial or unknown, never no-risk',t=>{
 const x=setup(t),d=data(71);delete d.bars.at(-1).statusKnownAt;d.context.marketLinkageEvidence.classification.knownAt=d.asOf+1;
 const e=S.appendEvent(x.root,'analysis',d,{now:d.asOf,requestId:'layers-legacy'}),r=W.readEvidenceGaps({root:x.root},{symbol:d.symbol,runId:e.hash,asOf:d.asOf});
 const ds=Object.fromEntries(r.counterEvidence.directions.map(x=>[x.id,x]));assert.equal(ds.knownRisks.status,'partial');assert.equal(ds.knownRisks.checked,1);assert.equal(ds.sectorDecline.status,'unknown');assert.equal(ds.counterExamples.status,'unknown');assert.equal(r.counterEvidence.allRisksRuledOut,false);
});
test('I01 refuses a model claim based on an original archived verdict contradicted by its explicit arithmetic',async t=>{
 const x=setup(t),d=data(71);d.conditions[1].status='fail';const e=S.appendEvent(x.root,'analysis',d,{now:d.asOf,requestId:'layers-arithmetic-conflict'});let prompt;
 const r=await W.explain(x.root,{...x.input,runId:e.hash,asOf:d.asOf,question:'opposition'},{authorize:()=>true,adapter:{id:'synthetic-conflict',complete:async input=>{prompt=input.prompt;return {text:JSON.stringify({answer:'仅解释原条件',citations:['R1'],claims:[{field:'condition-status',citation:'R1',value:'fail'}]})};}}});
 assert.equal(r.status,'failed');assert.ok(prompt.includes('"status":"unknown"'));assert.ok(r.researchLayers.unknowns.some(x=>x.reason==='recomputed-comparison-disagrees-with-archived-verdict'));
 assert.equal(S.readEvents(x.root).at(-1).data.conditions[1].status,'fail','original archived error is retained, not rewritten');
});
test('I01/I05 original projections retain retraction time without erasing historical layers',async t=>{
 const x=setup(t),J=require('../src/core/news-evidence-journal'),newsRoot=x.root+'-news',now=x.d.asOf,raw={schemaVersion:1,source:'declared-source',eventId:'original',sourceRevisionId:'first',kind:'original',supersedes:null,url:'https://example.test/report',title:'合成原始报告',body:'不代表真实披露',securities:[x.d.symbol],publishedAt:now-4000,receivedAt:now-3000,revisedAt:null};
 t.after(()=>fs.rmSync(newsRoot,{recursive:true,force:true}));
 const original=J.appendBatch(newsRoot,[raw],{now:now-2000}).results[0].eventHash,d=data(71),n=d.evidence[1];
 n.source=raw.source;n.evidenceRef='news:'+original;delete n.id;n.id=S.digest(n);d.conditions[1].evidenceIds=[n.id];
 const e=S.appendEvent(x.root,'analysis',d,{now:d.asOf,requestId:'layers-retract-origin'}),later=d.asOf+100;
 J.appendBatch(newsRoot,[{...raw,sourceRevisionId:'withdrawn',kind:'retracted',supersedes:original,receivedAt:later,revisedAt:later}],{now:later});
 const input={...x.input,runId:e.hash,asOf:d.asOf},before=await W.explain(x.root,input,{authorize:()=>true,adapter:null,newsRoot}),after=await W.explain(x.root,{...input,asOf:later},{authorize:()=>true,adapter:null,newsRoot});
 assert.equal(before.researchLayers.facts.length,3);assert.equal(after.researchLayers.facts.length,2);assert.ok(after.researchLayers.unknowns.some(x=>x.reason==='original-source-requires-revalidation'));
 assert.equal(after.counterEvidence.directions.find(x=>x.id==='knownRisks').checked,3);assert.equal(before.researchLayers.runId,after.researchLayers.runId);
 assert.notEqual(before.evidenceContext.sourceFingerprint,after.evidenceContext.sourceFingerprint,'real withdrawal changes source identity');
});
test('I01 source-context identity excludes a fresh read clock but includes actual original outcome receipts',async t=>{
 const x=setup(t);for(const i of [71,90]){const d=data(i);x.event=S.appendEvent(x.root,'analysis',d,{now:d.asOf,requestId:'layers-source-context-'+i});x.d=d;}
 const query={mode:'evidence-gaps',symbol:x.d.symbol,runId:x.event.hash,asOf:x.d.asOf};
 const first=await W.run({root:x.root},query,null),clockOnly=await W.run({root:x.root},{...query,asOf:x.d.asOf+100},null);
 assert.notEqual(first.evidenceContext.asOf,clockOnly.evidenceContext.asOf);assert.equal(first.evidenceContext.sourceFingerprint,clockOnly.evidenceContext.sourceFingerprint);
 const later=data(91);S.appendEvent(x.root,'analysis',later,{now:later.asOf,requestId:'layers-source-context-later'});
 const changed=await W.run({root:x.root},{...query,asOf:later.asOf},null);assert.notEqual(first.evidenceContext.sourceFingerprint,changed.evidenceContext.sourceFingerprint,'original source outcome receipt changed even for the same selected run');
});
test('I01/I05 actual original HTTP and worker return the same immutable layers, default cutoff and editor-only scope',{timeout:20000},async t=>{
 const x=setup(t),{createFixture}=require('./helpers/v6-studio-fixture'),before=process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;let app;
 try{process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL='0';app=await createFixture({count:0});}
 finally{if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;}
 t.after(()=>app.close());const target=path.join(app.tmp,'data/research-workspace');fs.mkdirSync(target,{recursive:true,mode:0o700});fs.cpSync(x.root,target,{recursive:true});const archived=S.readEvents(target);
 const endpoint='/api/research/evidence-workbench',q='?mode=evidence-gaps&symbol='+x.d.symbol+'&runId='+x.event.hash+'&asOf='+x.d.asOf;
 const get=await app.request(endpoint+q),post=await app.request(endpoint,'POST',x.input);
 assert.equal(get.status,200);assert.equal(post.status,200);assert.equal(post.body.result.modelCalled,false);
 assert.equal(get.headers['cache-control'],'private, no-store');assert.equal(get.body.result.researchLayers.runId,x.event.hash);
 assert.deepEqual(get.body.result.researchLayers,post.body.result.researchLayers);assert.deepEqual(get.body.result.counterEvidence,post.body.result.counterEvidence);
 const implicit=await app.request(endpoint+'?mode=evidence-gaps&symbol='+x.d.symbol);assert.equal(implicit.status,200);assert.equal(implicit.body.result.researchLayers.runId,x.event.hash);
 const unknown=await app.request(endpoint,'POST',{...x.input,counterEvidence:{allRisksRuledOut:true}});assert.equal(unknown.status,422,'caller cannot supply its own research classification');
 for(const token of ['',app.viewerToken]){const denied=await app.request(endpoint+q,'GET',null,token);assert.ok(denied.status===403||denied.body.locked===true);assert.equal(denied.body.result,undefined);}
 assert.deepEqual(S.readEvents(target),archived);
});
module.exports={data,setup};
