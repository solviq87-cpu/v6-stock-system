'use strict';
// Existing pinned archival bytes; synthetic import lifecycle only.
// No predicates, prices, labels, strategies, providers or models are run.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const S=require('../src/core/research-workspace-store'),K=require('../src/core/research-knowledge-index');
const A=require('../src/core/dtl-experiment-failure');
const dtl=path.resolve(__dirname,'../docs/validation/digital-twin-20261211');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-failure-source-')),evidence=path.join(dir,'evidence');
 fs.mkdirSync(evidence,{mode:0o700});
 let now=Date.parse('2026-12-12T13:00:00Z');t.mock.method(Date,'now',()=>now);
 const publicResult=JSON.parse(fs.readFileSync(path.join(dtl,'ablation500-20261212.json')));
 const keys=['schemaVersion','mode','sourceCommit','firstKnownAt','bars','securities','from','to','rows','summaries',
  'newPriceLabelsComputed','reusedAvailableLabels','reusedBeyondWindowLabels','oldFiveTargetCalls','formalStrategyCalls',
  'pointInTimeCertified','canTrade','canNotify','canTrain','rankingAuthorized','causalGainVerified'];
 // Reconstruct the already-published original JSON serialization; no math.
 const result=Buffer.from(JSON.stringify(Object.fromEntries(keys.map(k=>[k,publicResult[k]])),null,2)+'\n');
 const files={plan:fs.readFileSync(path.join(dtl,'experiment-failure-source-20261212/plan.json')),
  result,independent:fs.readFileSync(path.join(dtl,'ablation500-20261212-independent.json')),
  receipt:fs.readFileSync(path.join(dtl,'experiment-failure-source-20261212/receipt.json'))};
 const manifest={schemaVersion:1,mode:A.MODE,caseId:A.CASE.id,...Object.fromEntries(
  ['sourceCommit','symbol','provider','priceBasis','from','to'].map(k=>[k,A.CASE[k]])),
  active:true,independentCompletedAt:null,marketEnvironment:'unknown',requestId:'synthetic_import_001',
  files:Object.entries(files).map(([role,bytes])=>{
   const file=path.join(evidence,role+'.json');fs.writeFileSync(file,bytes,{mode:0o600});
   return {role,path:file,...A.CASE.files[role]};
  })};
 const manifestFile=path.join(dir,'manifest.json'),workspaceRoot=path.join(dir,'workspace'),diagnosticsRoot=path.join(dir,'diagnostics');
 const write=()=>fs.writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n',{mode:0o600});write();
 const options={workspaceRoot,diagnosticsRoot,manifestFile,beforeCommit:()=>true,sourceGuard:()=>{}};
 const create=patch=>A.createFailureImporter({...options,...patch});
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {dir,evidence,files,manifest,manifestFile,workspaceRoot,diagnosticsRoot,options,write,create,
  advance:n=>now+=n};
}
test('pinned failed experiment is current searchable engineering knowledge, coexists with conclusions, and never enters decisions',t=>{
 const x=setup(t),D=require('../src/core/research-workspace-decision');
 const normal=D.buildWorkspaceDecision(require('./helpers/research-workspace-fixtures').fixture());
 const origin=S.appendEvent(x.workspaceRoot,'analysis',normal,{requestId:'normal_conclusion_001'});
 const conclusion=K.saveKnowledge(x.workspaceRoot,{action:'record-knowledge',requestId:'normal_knowledge_001',expectedRevision:0,
  value:{sourceId:origin.hash,previousId:null,validUntil:Date.now()+86400000}},{beforeCommit:()=>true});
 const saved=x.create().runOnce();assert.equal(saved.status,'saved');
 const view=K.readKnowledgeIndex(x.workspaceRoot,{symbol:'600000'}),row=view.rows.find(r=>r.type==='experiment-failure');
 assert.equal(row.status,'current-research');assert.equal(row.usableForResearch,true);assert.equal(row.priceBasis,'unadjusted');
 assert.equal(row.engineeringOnly,true);assert.equal(row.decisionEligible,false);assert.equal(row.canPredict,false);
 assert.equal(row.canTrain,false);assert.equal(row.canTrade,false);
 assert.equal(row.summary.independentCompletedAt,null);assert.equal(row.summary.marketEnvironment,'unknown');
 assert.equal(row.summary.assessment,'独立核验未通过');assert.match(row.summary.meaning,/不表示亏损/);
 assert.equal(row.summary.differences,65);assert.equal(row.summary.predicateDifferences,1);assert.equal(row.summary.propagatedDifferences,64);
 const decision=K.readKnowledgeForDecision(x.workspaceRoot,{symbol:'600000',provider:'tencent',priceBasis:'unadjusted',
  decisionAt:Date.now(),asOf:Date.now()});
 assert.deepEqual(decision.rows.map(r=>r.recordId),[conclusion.hash]);
 assert.ok(!decision.rows.some(r=>r.type==='experiment-failure'));
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot,{symbol:'600519'}).rows.length,0);
 const W=require('../src/core/research-workspace');
 assert.ok(W.exportResearch(W.workspaceView(x.workspaceRoot)).knowledgeIndex.rows.some(r=>r.recordId===row.recordId));
 const cutoff=Date.now();x.advance(1);
 const changed=JSON.parse(x.files.independent);changed.differences=0;
 fs.writeFileSync(path.join(x.evidence,'independent.json'),JSON.stringify(changed),{mode:0o600});
 assert.equal(x.create().runOnce().status,'blocked');
 const mixed=K.readKnowledgeIndex(x.workspaceRoot);
 assert.equal(mixed.rows.find(r=>r.recordId===conclusion.hash).status,'current-research');
 assert.equal(mixed.rows.find(r=>r.recordId===saved.recordId).status,'source-unavailable');
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot,{asOf:cutoff}).rows.find(r=>r.recordId===saved.recordId).status,'current-research');
 assert.deepEqual(K.readKnowledgeForDecision(x.workspaceRoot,{symbol:'600000',provider:'tencent',priceBasis:'unadjusted',
  decisionAt:Date.now(),asOf:Date.now()}).rows.map(r=>r.recordId),[conclusion.hash]);
});
test('same evidence with another manifest path, request ID and role order creates zero new source or knowledge records',t=>{
 const x=setup(t),first=x.create().runOnce();const prior=S.readEvents(x.workspaceRoot),other=path.join(x.dir,'another.json');
 x.manifest.requestId='another_explicit_request';x.manifest.files.reverse();
 fs.writeFileSync(other,JSON.stringify(x.manifest),{mode:0o600});
 const again=x.create({manifestFile:other}).runOnce();assert.equal(again.status,'reused');assert.equal(again.newRecords,0);
 assert.equal(again.recordId,first.recordId);assert.deepEqual(S.readEvents(x.workspaceRoot),prior);
});
test('changed independent bytes invalidate current source without changing the earlier verified cutoff',t=>{
 const x=setup(t),importer=x.create(),saved=importer.runOnce(),cutoff=Date.now();
 const old=K.readKnowledgeIndex(x.workspaceRoot,{asOf:cutoff});x.advance(1);
 const file=path.join(x.evidence,'independent.json'),changed=JSON.parse(x.files.independent);changed.differences=0;
 fs.writeFileSync(file,JSON.stringify(changed),{mode:0o600});
 assert.equal(importer.runOnce().status,'blocked');
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot).rows.find(r=>r.recordId===saved.recordId).status,'source-unavailable');
 assert.deepEqual(K.readKnowledgeIndex(x.workspaceRoot,{asOf:cutoff}),old);
 const count=S.readEvents(x.workspaceRoot).length;importer.runOnce();assert.equal(S.readEvents(x.workspaceRoot).length,count);
});
test('first-read to beforeCommit replacement never publishes a false source or new knowledge',t=>{
 const x=setup(t);let calls=0;
 const importer=x.create({beforeCommit:()=>{
  if(++calls===2)fs.writeFileSync(path.join(x.evidence,'receipt.json'),'{}',{mode:0o600});return true;
 }});
 assert.equal(importer.runOnce().status,'blocked');
 assert.equal(S.readEvents(x.workspaceRoot).filter(e=>e.data.mode===A.MODE).length,0);
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot).total,0);
});
test('a replacement after the initial read cannot be falsely returned as an existing K reuse',t=>{
 const x=setup(t);assert.equal(x.create().runOnce().status,'saved');let calls=0;
 const importer=x.create({beforeCommit:()=>{
  if(++calls===2)fs.writeFileSync(path.join(x.evidence,'independent.json'),'{}',{mode:0o600});return true;
 }});
 assert.equal(importer.runOnce().status,'blocked');
 const rows=K.readKnowledgeIndex(x.workspaceRoot).rows;
 assert.equal(rows.length,1);assert.equal(rows[0].status,'source-unavailable');
});
test('unknown scope, invented verification time, changed result hash and future registration evidence are rejected',t=>{
 const x=setup(t);
 for(const change of [{symbol:'600519'},{priceBasis:'qfq'},{independentCompletedAt:Date.now()+86400000},{marketEnvironment:'bull'},
  {asOf:Date.now()-86400000}]){
  const original=structuredClone(x.manifest);Object.assign(x.manifest,change);x.write();
  assert.equal(x.create().runOnce().status,'blocked');Object.assign(x.manifest,original);
  for(const k of Object.keys(x.manifest))if(!(k in original))delete x.manifest[k];
 }
 x.write();const bad=JSON.parse(x.files.result);bad.sourceCommit='f'.repeat(40);
 fs.writeFileSync(path.join(x.evidence,'result.json'),JSON.stringify(bad),{mode:0o600});
 assert.equal(x.create().runOnce().status,'blocked');assert.equal(K.readKnowledgeIndex(x.workspaceRoot).total,0);
});
test('an invented receipt exit claim cannot create engineering knowledge',t=>{
 const x=setup(t),receipt=JSON.parse(x.files.receipt);receipt.exitCode=0;
 fs.writeFileSync(path.join(x.evidence,'receipt.json'),JSON.stringify(receipt),{mode:0o600});
 assert.equal(x.create().runOnce().status,'blocked');assert.equal(K.readKnowledgeIndex(x.workspaceRoot).total,0);
});
test('a local registration clock before original completion cannot create engineering knowledge',t=>{
 const y=setup(t);y.advance(-86400000);
 assert.equal(y.create().runOnce().status,'blocked');
 assert.equal(S.readEvents(y.workspaceRoot).filter(e=>e.data.mode===A.MODE).length,0);
});
test('registration is now; missing independent completion stays null, expiry and withdrawal cannot be silently renewed',t=>{
 const x=setup(t),importer=x.create(),saved=importer.runOnce(),registered=Date.now();
 const source=S.readEvents(x.workspaceRoot).find(e=>e.hash===saved.sourceId);
 assert.equal(source.data.asOf,registered);assert.equal(source.data.registeredAt,registered);
 assert.equal(source.data.independentCompletedAt,null);assert.ok(source.data.experimentCompletedAt<registered);
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot,{asOf:registered-1}).total,0);
 x.advance(1);x.manifest.active=false;x.write();
 assert.equal(importer.runOnce().status,'withdrawn');
 const withdrawn=K.readKnowledgeIndex(x.workspaceRoot).rows[0];assert.equal(withdrawn.status,'withdrawn');
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot,{asOf:registered}).rows[0].status,'current-research');
 const count=S.readEvents(x.workspaceRoot).length;x.manifest.active=true;x.write();
 assert.equal(importer.runOnce().knowledgeStatus,'withdrawn');assert.equal(S.readEvents(x.workspaceRoot).length,count);
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot).rows[0].validUntil,withdrawn.validUntil);
 x.advance(86400000);assert.equal(importer.runOnce().knowledgeStatus,'withdrawn');
});
test('a committed source prefix resumes only K and reuses the original exact source bytes',t=>{
 const x=setup(t),saved=x.create().runOnce(),source=S.readEvents(x.workspaceRoot).find(e=>e.hash===saved.sourceId);
 const recovery=path.join(x.dir,'recovery');fs.mkdirSync(recovery,{mode:0o700});
 fs.writeFileSync(path.join(recovery,'000001.json'),fs.readFileSync(path.join(x.workspaceRoot,'000001.json')),{mode:0o600});
 let sourceAppends=0;
 const importer=x.create({workspaceRoot:recovery,dependencies:{appendEvent:(...args)=>{
  if(args[2]?.mode===A.MODE){sourceAppends++;assert.equal(args[3].now,source.recordedAt);assert.ok(args[3].beforeCommitLocked);}
  return S.appendEvent(...args);
 }}});
 assert.equal(importer.runOnce().status,'saved');assert.equal(sourceAppends,1);
 assert.equal(S.readEvents(recovery)[0].hash,source.hash);assert.equal(S.readEvents(recovery).length,2);
});
test('an existing K fsync failure is not success; exact committed replay recovers without new K or expiry',t=>{
 const x=setup(t),importer=x.create(),saved=importer.runOnce(),old=K.readKnowledgeIndex(x.workspaceRoot).rows[0];
 const kFile=path.join(x.workspaceRoot,'000002.json'),sync=fs.fsyncSync;let armed=true,hits=0;
 t.mock.method(fs,'fsyncSync',fd=>{
  if(armed&&fs.readlinkSync('/proc/self/fd/'+fd)===kFile){hits++;throw Object.assign(Error('synthetic K sync failure'),{code:'EIO'});}
  return sync(fd);
 });
 assert.equal(importer.runOnce().status,'blocked');armed=false;assert.ok(hits>0);
 const before=S.readEvents(x.workspaceRoot).length,again=importer.runOnce();
 assert.equal(again.status,'reused');assert.equal(again.recordId,saved.recordId);assert.equal(S.readEvents(x.workspaceRoot).length,before);
 assert.equal(K.readKnowledgeIndex(x.workspaceRoot).rows[0].validUntil,old.validUntil);
});
test('explicit save failure is durable; failure that cannot be stored stops this optional importer across instances',t=>{
 const x=setup(t);let calls=0;
 const importer=x.create({dependencies:{saveKnowledge:()=>{calls++;throw Error('synthetic K rejection');}}});
 assert.equal(importer.runOnce().status,'blocked');const before=S.readEvents(x.workspaceRoot).length;
 assert.equal(importer.runOnce().status,'blocked');assert.equal(calls,1);assert.equal(S.readEvents(x.workspaceRoot).length,before);
 const stopped=x.create({workspaceRoot:path.join(x.dir,'broken'),dependencies:{appendEvent:()=>{throw Error('synthetic storage failure');}}});
 assert.equal(stopped.runOnce().status,'stopped');assert.equal(stopped.runOnce().status,'stopped');
 assert.equal(x.create({workspaceRoot:path.join(x.dir,'broken')}).runOnce().status,'stopped');
});
test('original workspace physical capacity backpressures before source/K and does not add or delete records',t=>{
 const x=setup(t);fs.mkdirSync(x.workspaceRoot,{mode:0o700});let previousHash=null;
 for(let i=1;i<=1998;i++){
  const data={mode:'synthetic-original-capacity',asOf:Date.now(),i},kind='diagnostic';
  const body={schemaVersion:1,sequence:i,previousHash,kind,requestId:'failure_capacity_'+i,
   inputHash:S.digest({kind,data}),recordedAt:Date.now(),revision:i,...S.FLAGS,data};
  const event={...body,hash:S.digest(body)};previousHash=event.hash;
  fs.writeFileSync(path.join(x.workspaceRoot,String(i).padStart(6,'0')+'.json'),JSON.stringify(event),{mode:0o600});
 }
 const importer=x.create();assert.equal(importer.runOnce().status,'capacity-backpressure');
 assert.equal(importer.runOnce().status,'capacity-backpressure');assert.equal(S.readEventReceipt(x.workspaceRoot).records.length,1998);
});
test('the existing monitor timer can import the explicit manifest while prices wait, without invoking an ops calculation',async t=>{
 const x=setup(t),archiveRoot=path.join(x.dir,'archive'),monitorRoot=path.join(x.dir,'monitor');
 fs.mkdirSync(archiveRoot,{mode:0o700});
 fs.writeFileSync(path.join(archiveRoot,'plan.json'),JSON.stringify({schemaVersion:1,provider:'tencent',paused:false,dailyLimit:1,
  from:'2024-11-21',to:'last-closed',tasks:[{symbol:'600519',receiptHash:'a'.repeat(64)}]}),{mode:0o600});
 const {createArchiveMonitor}=require('../docs/validation/digital-twin-20261211/archive-monitor.cjs');
 const monitor=createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit:'e'.repeat(40),sourceGuard:()=>{},
  failureManifestFile:x.manifestFile,dependencies:{runHistoryTick:async()=>({status:'idle'}),
   readHistoryStatus:()=>({asOf:Date.now(),rows:[{symbol:'600519',status:'pending',resultHash:null,seriesHead:null}]}),
   makeOperations:()=>({status:()=>({}),runOnce:()=>{throw Error('no strategy calculation while waiting');}})}});
 try{
  monitor.runOnce();const first=await monitor.drain();assert.equal(first.experimentFailure.status,'saved');
  monitor.runOnce();assert.equal((await monitor.drain()).experimentFailure.status,'reused');
 }finally{await monitor.close();}
});
