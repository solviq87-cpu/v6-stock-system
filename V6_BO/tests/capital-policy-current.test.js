'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {createFixture}=require('./helpers/v6-studio-fixture');
const journal=require('../src/core/news-evidence-journal');
const base='/api/research/deep',endpoint=base+'/capital-policy';
function disclosure(eventId,code,at){
 return {schemaVersion:1,source:'isolated-policy',eventId,sourceRevisionId:'r1',kind:'original',
  supersedes:null,publishedAt:at-5000,receivedAt:at-100,revisedAt:null,securities:[code],
  title:'隔离样本政策公告',body:'仅验证声明与原文撤回，禁止用于判断真实市场。',url:'https://example.test/archive/'+eventId};
}
function declaration(id,newsRef){
 return {id,policyId:id,kind:'stage',stage:'announced',effectiveDate:null,revision:1,source:'isolated-policy',newsRef};
}
test('C19 EV15 original policy HTTP checks withdrawals during a cached report without losing the independent policy',{timeout:70000},async t=>{
 const server=await createFixture({count:1});
 t.after(()=>server.close());
 const newsRoot=path.join(server.tmp,'data/news-evidence'),start=Date.now();
 const first=disclosure('a','600000',start),other=disclosure('b','600001',start);
 const {results}=journal.appendBatch(newsRoot,[first,other],{now:start});
 const records=results.map((r,i)=>declaration(i?'policyB':'policyA',r.eventHash));
 const write=await server.request(base+'/evidence','POST',{type:'policyEvidence',requestId:'policy_evidence_1',revision:0,records});
 assert.equal(write.status,200,write.body?.error);
 const report=await server.request(base);
 assert.equal(report.status,200,report.body?.error);
 const reportAt=report.body.result.generatedAt;
 const view=async()=>{
  const reply=await server.request(endpoint);
  assert.equal(reply.status,200,reply.body?.error);
  assert.match(reply.headers['cache-control'],/private.*no-store/);
  const out=reply.body.result;
  assert.equal(out.reportAt,reportAt);
  assert.equal(out.canTrade,false);assert.equal(out.canNotify,false);
  return out;
 };
 const status=(v,id)=>v.stages.find(x=>x.policyId===id)?.status;
 const before=await view();
 assert.equal(status(before,'policyA'),'current-declaration');
 assert.equal(status(before,'policyB'),'current-declaration');
 const now=Date.now();
 const revoke={...first,kind:'retracted',supersedes:results[0].eventHash,sourceRevisionId:'r2',securities:[],
  title:'已撤回',body:'撤回原文',revisedAt:now,receivedAt:now};
 journal.appendBatch(newsRoot,[revoke],{now});
 const after=await view();
 assert.equal(status(after,'policyA'),'superseded-or-withdrawn-source');
 assert.equal(status(after,'policyB'),'current-declaration');
 assert.equal(status(before,'policyA'),'current-declaration');
 const reply=await server.request(endpoint,'GET',null,server.viewerToken);
 assert.equal(reply.status,403);assert.equal(reply.body.result,undefined);
 const leaf=path.join(newsRoot,'000003.json'),holding=path.join(server.tmp,'removed-withdrawal.json');
 fs.renameSync(leaf,holding);
 const missing=await view();
 assert.equal(missing.policyTimelineInvalid,true);
 assert.equal(missing.stages.length,0);
 fs.renameSync(holding,leaf);
 const restored=await view();
 assert.equal(status(restored,'policyA'),'superseded-or-withdrawn-source');
 assert.equal(status(restored,'policyB'),'current-declaration');
 assert.equal(journal.readJournal(newsRoot).length,3);
});

const os=require('node:os');
const {deepResearchHttp}=require('../src/server/deep-research-http');
const {readDeepEvidence,importDeepEvidence}=require('../src/core/deep-research-workspace');
const {policyStudy}=require('../src/core/fayo-policy-macro-study');
const capital=require('../src/core/capital-policy-readout');

function isolated(t,{both=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'policy-receipt-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'workspace'),newsRoot=path.join(dir,'news'),start=Date.now()-10000;
 const doc=disclosure('policy','600001',start);
 const newsRef=journal.appendBatch(newsRoot,[doc],{now:start}).results[0].eventHash;
 const first=declaration('policyA',newsRef),second={...first,revision:2,stage:'delayed'};
 const save=(records,revision=0)=>importDeepEvidence(root,{type:'policyEvidence',requestId:'policy_batch_'+revision,records,revision},
  {now:Date.now(),authorize:()=>true});
 save(both?[first,second]:[first]);
 const now=Date.now(),stored=readDeepEvidence(root,{asOf:now}),news=journal.readJournal(newsRoot,{now});
 const study=policyStudy(stored.materials.policyEvidence,news,null,{asOf:now});
 const flags={researchOnly:true,canTrade:false,canNotify:false};
 const report={mode:'fayo-deep-research',replica:false,generatedAt:now,revision:stored.revision,sources:{newsRevisions:news.length},...flags,
  research:{modules:{67:{policyStudy:study},69:{assetTransmission:{mode:'existing-private-asset-transmission-v1',...flags,
    reports:{F172:{status:'observed-research',rows:[{source:'snapshot',startAt:now-300000,endAt:now,
     broadFunds:2,industryFunds:3,broadAmountCny:0,industryAmountCny:34}]}}}}}}};
 const background={mode:'official-background-archive-overview',canTrade:false,pointInTimeBacktestReady:false,asOf:now,status:'partial',
  rows:[{provider:'szse-fund',status:'verified-latest-receipt',availableAt:now,sourcePublishedAt:null,sourceRevisedAt:null,
   scope:{month:'2025-05'},records:[{symbol:'159901',monthlyTurnoverWanCny:0}]}]};
 const invoke=async({afterRead=()=>{},failure=false,replace=false}={})=>{
  let status,body,active=true,reads=0,replica=false,current=report;
  await deepResearchHttp({method:'GET',headers:{}},{writeHead(n){status=n;},end(s){body=JSON.parse(s);}},
   {body:'',url:new URL('http://localhost'+endpoint),authenticate:()=>active,isReplica:()=>replica,root,newsRoot,
    readCapitalPolicy:async at=>capital.capitalPolicyReadout(current,background,at),
    readSnapshot:()=>assert.fail('policy read must not open accounts'),job:async p=>{
     reads++;assert.equal(p.action,'policy-source-read');
     if(failure)throw Error('private path '+root);
     const result=capital.readPolicySources(p);
     if(replace)current=structuredClone(report);
     afterRead({revoke:()=>{active=false;},demote:()=>{replica=true;}});
     return {ok:true,result};
    }});
  assert.equal(reads,1);
  assert.doesNotMatch(JSON.stringify(body),/archiveHash.*[a-f0-9]{64}|newsRef|private path|policy-receipt-|eventHash/);
  return {status,body};
 };
 return {report,invoke,study,root,newsRoot,save:()=>save([second],1),withdraw:()=>{
  const at=Date.now();
  journal.appendBatch(newsRoot,[{...doc,kind:'retracted',supersedes:newsRef,sourceRevisionId:'r2',securities:[],
   title:'撤回',body:'隔离撤回样本',revisedAt:at,receivedAt:at}],{now:at});
 }};
}
test('C19 distinct revisions in one original import cannot both be current',t=>{
 const {study}=isolated(t,{both:true});
 assert.deepEqual(study.stages.map(x=>[x.stage,x.status]),[
  ['announced','superseded-or-withdrawn-source'],['delayed','current-declaration']]);
});
test('C19 in-flight editor revocation and role change deny all cached policy projections',async t=>{
 const {invoke}=isolated(t);
 for(const change of ['revoke','demote']){
  const reply=await invoke({afterRead:role=>role[change]()});
  assert.equal(reply.status,403);assert.equal(reply.body.result,undefined);
 }
});
test('C19 stale receipt, report exchange or worker failure invalidates only the policy view',async t=>{
 for(const mutation of ['withdraw','save','replace','failure']){
  const setup=isolated(t);
  const reply=await setup.invoke({afterRead:setup[mutation],replace:mutation==='replace',failure:mutation==='failure'});
  const result=reply.body.result;
  assert.equal(reply.status,200);
  assert.equal(result.policyTimelineInvalid,true,mutation);
  assert.equal(result.stages.length,0,mutation);
  assert.equal(result.rejectedStageCount,1);
  assert.equal(result.windows[0].broadAmountCny,0);
  assert.equal(result.monthly[0].records[0].turnoverWan,0);
  assert.equal(setup.study.stages[0].status,'current-declaration');
 }
});
test('C19 updated declaration cannot silently rewrite the retired report or reappear on truncation',async t=>{
 const {invoke,study,save,root}=isolated(t);
 const view=async()=>(await invoke()).body.result;
 assert.equal((await view()).stages[0].status,'current-declaration');
 save();
 const archived=await view();
 assert.equal(archived.stages[0].stage,'announced');
 assert.equal(archived.stages[0].status,'superseded-or-withdrawn-source');
 assert.equal(study.stages[0].status,'current-declaration');
 const file=path.join(root,'000002.json'),hold=path.join(root,'..','revision.json');
 fs.renameSync(file,hold);
 assert.equal((await view()).policyTimelineInvalid,true);
 fs.renameSync(hold,file);
 assert.equal((await view()).stages[0].status,'superseded-or-withdrawn-source');
});

test('EV15 replay rejects a contradictory first-known receipt while keeping an independent policy',t=>{
 const {root,newsRoot}=isolated(t);
 const asOf=Date.now(),{materials}=readDeepEvidence(root,{asOf}),raw=materials.policyEvidence[0];
 const news=journal.readJournal(newsRoot,{now:asOf});
 for(const firstKnownAt of [null,raw.recordedAt+1,'unknown']){
  const result=policyStudy([{...raw,firstKnownAt},{...raw,id:'B',policyId:'policyB'}],news,null,{asOf});
  assert.deepEqual(result.stages.filter(x=>x.status==='current-declaration').map(x=>x.policyId),['policyB']);
 }
});

test('C19 an in-place change to an original while the worker result travels cannot authorize its old label',async t=>{
 const {invoke,newsRoot}=isolated(t);
 const original=path.join(newsRoot,'000001.json'),reply=await invoke({afterRead:()=>fs.appendFileSync(original,' ')});
 assert.equal(reply.status,200);
 assert.equal(reply.body.result.policyTimelineInvalid,true);
 assert.equal(reply.body.result.stages.length,0);
 assert.equal(reply.body.result.windows.length,1);
});
