'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision'),W=require('../src/core/research-workspace'),F=require('../src/core/model-forward-evaluation');
const {fixture,at}=require('./helpers/research-workspace-fixtures');
const clock=(now,fn)=>{const real=Date.now;Date.now=()=>now;try{return fn();}finally{Date.now=real;}};
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-knowledge-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'workspace');}
function analysis(root,index,now=at(index),change){const data=D.buildWorkspaceDecision(fixture({index}));if(change)change(data);return clock(now,()=>S.appendEvent(root,'analysis',data,{requestId:'knowledge_analysis_'+index+'_'+now,now}));}
const read=(root,asOf)=>W.workspaceView(root,{asOf},{now:Date.now()});
function command(root,now,input,guard=()=>true){return clock(now,()=>W.saveSettings(root,input,{beforeCommit:guard}));}
function record(root,e,now,patch={}){return command(root,now,{action:'record-knowledge',requestId:'knowledge_record_'+now,expectedRevision:S.readEvents(root).filter(e=>e.kind==='diagnostic').length,value:{sourceId:e.hash,previousId:null,validUntil:now+86400000,...patch}});}
test('knowledge original archive writer feeds workspace and export with source identity, versions, expiry and counterevidence',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000,before=S.readEvents(root),saved=record(root,e,now),view=read(root,now);
 const k=view.knowledgeIndex;assert.equal(k.rows.length,1);assert.equal(k.current[0].recordId,saved.hash);assert.equal(k.rows[0].sourceId,e.hash);assert.equal(k.rows[0].sourceRevision,e.revision);assert.equal(k.rows[0].version,1);assert.equal(k.rows[0].validFrom,now);assert.equal(k.rows[0].validUntil,now+86400000);
 assert.equal(k.rows[0].summary.assessment,e.data.decisionAssessment.status);assert.deepEqual(k.rows[0].summary.opposition.map(x=>x.id),e.data.conditions.filter(x=>x.status==='fail').map(x=>x.id));
 assert.deepEqual(W.exportResearch(view).knowledgeIndex,k);assert.deepEqual(S.readEvents(root).slice(0,1),before);assert.equal(k.canTrain,false);assert.equal(k.canTrade,false);
 const expired=read(root,now+86400000).knowledgeIndex;assert.equal(expired.rows[0].status,'expired');assert.deepEqual(expired.current,[]);assert.equal(expired.rows[0].sourceId,e.hash);
});
test('knowledge withdrawal removes current consumption, survives process restart and preserves original-cutoff replay',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000,saved=record(root,e,now),before=S.readEvents(root),withdrawn=command(root,now+1,{action:'withdraw-knowledge',requestId:'knowledge_withdraw_001',expectedRevision:1,value:{recordId:saved.hash}});
 delete require.cache[require.resolve('../src/core/research-knowledge-index')];
 const current=read(root,now+1);assert.equal(current.knowledgeIndex.rows[0].status,'withdrawn');assert.equal(current.knowledgeIndex.rows[0].withdrawal.id,withdrawn.hash);assert.deepEqual(current.knowledgeIndex.current,[]);assert.deepEqual(W.exportResearch(current).knowledgeIndex.current,[]);
 assert.equal(read(root,now).knowledgeIndex.rows[0].status,'current-research');assert.equal(read(root,now-1).knowledgeIndex.total,0);assert.deepEqual(S.readEvents(root).slice(0,before.length),before);
 assert.throws(()=>record(root,e,now+2,{previousId:saved.hash}),{code:'KNOWLEDGE_CONFLICT'});
});
test('knowledge source correction invalidates current lookup without rewriting old version; next original source creates version two',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000,a=record(root,e,now),revised=analysis(root,70,now+1,d=>{d.bars.at(-1).close+=.01;});
 assert.equal(read(root,now+1).knowledgeIndex.rows[0].status,'source-unavailable');assert.deepEqual(read(root,now+1).knowledgeIndex.current,[]);
 const b=record(root,revised,now+2,{previousId:a.hash});const rows=read(root,now+2).knowledgeIndex.rows;
 assert.equal(rows[0].version,2);assert.equal(rows[0].previousId,a.hash);assert.equal(rows[0].recordId,b.hash);assert.equal(rows[1].status,'superseded');assert.equal(read(root,now).knowledgeIndex.rows[0].status,'current-research');
});
test('knowledge CAS, request identity and live publish authority cannot bypass the original append-only guard',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000,input={action:'record-knowledge',requestId:'knowledge_controlled_001',expectedRevision:0,value:{sourceId:e.hash,previousId:null,validUntil:now+86400000}};
 for(const guard of [undefined,()=>false,()=>{throw Error('private');}])assert.throws(()=>clock(now,()=>W.saveSettings(root,input,{beforeCommit:guard})),{code:'WORKSPACE_AUTHORIZATION'});
 let checks=0;assert.throws(()=>command(root,now,input,()=>++checks<4),{code:'WORKSPACE_AUTHORIZATION'});assert.equal(S.readEvents(root).length,1);
 assert.throws(()=>command(root,now,{...input,expectedRevision:1}));const saved=command(root,now,input);assert.equal(command(root,now,input).hash,saved.hash);assert.equal(command(root,now,input).reused,true);
 assert.throws(()=>command(root,now,{...input,value:{...input.value,validUntil:now+1000}}),{code:'KNOWLEDGE_CONFLICT'});
 assert.throws(()=>command(root,now,input,()=>false),{code:'WORKSPACE_AUTHORIZATION'});assert.equal(S.readEvents(root).length,2);
});
test('knowledge source intake rejects future expiry mistakes, unbound payloads, unsupported records and unknown source identities',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000;
 for(const patch of [{validUntil:now},{validUntil:null},{sourceId:'f'.repeat(64)},{previousId:'e'.repeat(64)},{summary:'caller claim'}]){
  assert.throws(()=>record(root,e,now,patch));assert.equal(S.readEvents(root).length,1);
 }
 const old=clock(now,()=>S.appendEvent(root,'analysis',{symbol:'600000',asOf:now},{requestId:'knowledge_partial_original',now}));
 assert.throws(()=>record(root,old,now+1),{code:'KNOWLEDGE_SOURCE'});assert.equal(read(root,now+1).knowledgeIndex.total,0);
});
test('knowledge source revision at the original publish guard cannot publish a stale citation',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000;let checks=0;
 assert.throws(()=>command(root,now,{action:'record-knowledge',requestId:'knowledge_racing_source',expectedRevision:0,value:{sourceId:e.hash,previousId:null,validUntil:now+86400000}},()=>{
  if(++checks===2)analysis(root,70,now,d=>{d.bars.at(-1).close+=.01;});return true;
 }),{code:'KNOWLEDGE_SOURCE'});
 assert.equal(S.readEvents(root).filter(e=>e.data?.mode==='research-knowledge-v1').length,0);assert.equal(fs.readdirSync(root).some(n=>n.startsWith('.stage-')),false);
});
test('knowledge consumer rejects a resealed summary that no longer matches its original immutable source',t=>{
 const root=setup(t),e=analysis(root,70),now=e.recordedAt+2000,saved=record(root,e,now),file=path.join(root,String(saved.sequence).padStart(6,'0')+'.json');
 const altered=JSON.parse(fs.readFileSync(file,'utf8'));altered.data.source.summary.assessment='caller-claimed-profit';altered.data.sourceFingerprint=S.digest(altered.data.source);altered.inputHash=S.digest({kind:altered.kind,data:altered.data});delete altered.hash;altered.hash=S.digest(altered);fs.writeFileSync(file,JSON.stringify(altered));
 assert.equal(S.readEvents(root).length,2,'original structural chain is readable');
 assert.throws(()=>read(root,now),{code:'KNOWLEDGE_ARCHIVE'});const {reused,...original}=e;assert.deepEqual(S.readEvents(root)[0],original);
});
test('knowledge real mature forecast failure source remains searchable after later outcome correction and original as-of replay stays intact',t=>{
 const root=setup(t),refs=[];
 for(const index of [70,72]){
  const e=analysis(root,index),input=F.prepareInput(e),now=e.recordedAt+2000;
  const forecast=clock(now,()=>W.saveModelForecast(root,{action:'freeze-forecast',runId:e.hash,requestId:'knowledge_forecast_'+index,prediction:{schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:e.recordedAt+1000,model:{id:'M05',revision:'knowledge-baseline-v1'},forecasts:[{horizon:1,targetDate:input.targets[0].targetDate,point:100,pointKind:'point',quantiles:[]}]}},{beforeCommit:()=>true}));
  analysis(root,index+1);refs.push(forecast.forecastId);
 }
 const now=at(73)+5000,evaluation=clock(now,()=>F.evaluationView(root,S.readEvents(root),{asOf:now})),evidence=evaluation.rows.filter(r=>refs.includes(r.id)).map(r=>({forecastId:r.id,horizon:r.horizon,outcomeRunId:r.outcomeRunId}));
 const problem=clock(now,()=>W.saveResearchProblem(root,{action:'register-research-problem',requestId:'knowledge_problem_001',expectedRevision:0,evidence,hypothesis:'核对成熟价格预测误差及原始反例',validUntil:now+86400000},{beforeCommit:()=>true}));
 const original=S.readEvents(root).find(e=>e.hash===problem.problemId),saved=record(root,original,now+1,{validUntil:now+86400000});
 const view=read(root,now+1),row=view.knowledgeIndex.rows[0];assert.equal(row.type,'counterexample');assert.equal(row.recordId,saved.hash);assert.equal(row.summary.errors.length,2);assert.equal(row.references.filter(r=>r.kind==='outcome-analysis').length,2);assert.equal(row.usableForResearch,true);
 analysis(root,73,now+2,d=>{d.bars.at(-1).close+=.1;});const current=read(root,now+2).knowledgeIndex;
 assert.equal(current.rows[0].status,'source-unavailable');assert.deepEqual(current.current,[]);assert.equal(current.rows[0].summary.errors.length,2);assert.equal(read(root,now+1).knowledgeIndex.rows[0].usableForResearch,true);
});
test('knowledge capacity reserves withdrawal of a current version after all 500 registrations while preserving historical replay',t=>{
 const root=setup(t),K=require('../src/core/research-knowledge-index'),original=D.buildWorkspaceDecision(fixture({index:0})),start=original.asOf+2000;
 // Keep the original decision's source identity and fields consumed by this
 // index; omit unrelated presentation detail from 500 real archive writes.
 const data=Object.fromEntries(['schemaVersion','asOf','symbol','provider','tradeDate','priceBasis','bars','tradeDates','sourceRefs','decisionAssessment'].map(k=>[k,original[k]]));
 data.systems=original.systems.map(({id,version,verdict})=>({id,version,verdict}));
 data.conditions=original.conditions.map(({id,system,field,status,name,reason,evidenceIds})=>({id,system,field,status,name,reason,evidenceIds}));
 data.evidence=[];let previousId=null,last;
 const register=i=>{
  const now=start+i;
  last=clock(now,()=>{
   const origin=S.appendEvent(root,'analysis',data,{requestId:'knowledge_capacity_source_'+i,now});
   return W.saveSettings(root,{action:'record-knowledge',requestId:'knowledge_capacity_record_'+i,expectedRevision:i,
    value:{sourceId:origin.hash,previousId,validUntil:start+86400000}},{beforeCommit:()=>true});
  });previousId=last.hash;
 };
 register(0);
 // Seed only historical fixtures, using the original writer's first record as
 // their template. The original reader validates every real private file. The
 // 500th registration and exhausted-capacity operations still use the actual
 // writer, lock, CAS and authority; no smaller limit or fake store is used.
 const template=last.data;let sequence=last.sequence,previousHash=last.hash;
 const seed=(kind,value,requestId,now,revision)=>{
  const body={schemaVersion:1,sequence:++sequence,previousHash,kind,requestId,inputHash:S.digest({kind,data:value}),recordedAt:now,revision,...S.FLAGS,data:value};
  const event={...body,hash:S.digest(body)};
  fs.writeFileSync(path.join(root,String(sequence).padStart(6,'0')+'.json'),JSON.stringify(S.canonical(event)),{flag:'wx',mode:0o600});previousHash=event.hash;return event;
 };
 for(let i=1;i<499;i++){
  const now=start+i,origin=seed('analysis',data,'knowledge_capacity_source_'+i,now,i+1),source={...template.source,sourceId:origin.hash,sourceRevision:origin.revision,sourceRecordedAt:now,sourceInputHash:origin.inputHash,
   references:template.source.references.map(r=>r.kind==='analysis'?{...r,id:origin.hash,inputHash:origin.inputHash}:r)};
  const value={sourceId:origin.hash,previousId,validUntil:start+86400000};
  last=seed('diagnostic',{...template,asOf:now,version:i+1,previousId,sourceId:origin.hash,source,sourceFingerprint:S.digest(source),requestFingerprint:S.digest({action:'record-knowledge',value})},'knowledge_capacity_record_'+i,now,i+1);
  previousId=last.hash;
 }
 register(499);
 const cutoff=last.recordedAt,before=S.readEvents(root),prior=K.readKnowledgeIndex(root,{asOf:cutoff});
 assert.equal(before.length,1000);assert.equal(prior.total,500);assert.equal(prior.rows[0].version,500);assert.equal(prior.current.length,1);assert.equal(prior.current[0].recordId,last.hash);
 const now=cutoff+1,withdrawn=command(root,now,{action:'withdraw-knowledge',requestId:'knowledge_capacity_withdraw',expectedRevision:500,value:{recordId:last.hash}});
 const current=K.readKnowledgeIndex(root,{asOf:now});assert.deepEqual(current.current,[]);assert.equal(current.rows[0].status,'withdrawn');assert.equal(current.rows[0].withdrawal.id,withdrawn.hash);assert.equal(current.total,500);
 assert.equal(current.maxRecords,500);assert.equal(current.maxWithdrawals,500);assert.equal(current.maxEvents,1000);
 assert.deepEqual(K.readKnowledgeIndex(root,{asOf:cutoff}),prior);assert.deepEqual(S.readEvents(root).slice(0,before.length),before);
 const next=clock(now+1,()=>S.appendEvent(root,'analysis',data,{requestId:'knowledge_capacity_next_source',now:now+1}));
 assert.throws(()=>command(root,now+2,{action:'record-knowledge',requestId:'knowledge_capacity_exhausted',expectedRevision:501,
  value:{sourceId:next.hash,previousId:last.hash,validUntil:start+86400000}}),{code:'KNOWLEDGE_INPUT'});
 assert.equal(S.readEvents(root).filter(e=>e.data?.mode==='research-knowledge-v1').length,501);
});
