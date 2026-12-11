'use strict';
// One exact archived source, the original knowledge API, private journal only.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../../../..'),S=require(path.join(ROOT,'V6_BO/src/core/research-workspace-store'));
const K=require(path.join(ROOT,'V6_BO/src/core/research-knowledge-index'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const SOURCE='docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz';
const RAW_SHA='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67';
const COMPRESSED_SHA='5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8';
const root=process.env.DTL55_PRIVATE_ROOT,runId=process.env.DTL55_RUN_ID;
assert(root&&path.isAbsolute(root)&&!root.split(path.sep).some(x=>x.toLowerCase()==='public'));
assert(runId&&/^[a-z0-9-]{1,40}$/.test(runId));
function loaded(){return Object.keys(require.cache).filter(p=>p.startsWith(ROOT+path.sep)&&p!==__filename).sort().map(p=>({path:path.relative(ROOT,p),sha256:sha(fs.readFileSync(p)),bytes:fs.statSync(p).size}));}
function origin(){const b=fs.readFileSync(path.join(root,'000001.json'));assert.equal(sha(b),RAW_SHA);return {bytes:b.length,sha256:sha(b)};}
function outcome(e){return {recordId:e.hash,sequence:e.sequence,revision:e.revision,recordedAt:e.recordedAt,reused:e.reused};}
function derived(view){return {total:view.total,current:view.current.length,diagnosticRevision:view.diagnosticRevision,rows:view.rows.map(r=>({recordId:r.recordId,sourceId:r.sourceId,status:r.status,type:r.type,sourceAsOf:r.sourceAsOf,sourceRecordedAt:r.sourceRecordedAt,recordedAt:r.recordedAt,validUntil:r.validUntil,usableForResearch:r.usableForResearch,priceBasis:r.priceBasis,assessment:r.summary.assessment,systems:r.summary.systems,oppositionCount:r.summary.opposition?.length??null,canTrain:r.canTrain,canTrade:r.canTrade,canNotify:r.canNotify,autoPromotion:r.autoPromotion,sourceAuthenticityVerified:r.sourceAuthenticityVerified}))};}
function decision(args){const v=K.readKnowledgeForDecision(root,args);return {available:v.available,excludedAfterDecision:v.excludedAfterDecision,invalidatedSinceDecision:v.invalidatedSinceDecision,fingerprint:v.fingerprint};}
if(process.argv[2]==='--reread'){
 const view=K.readKnowledgeIndex(root,{asOf:Date.now()}),source=origin();
 console.log(JSON.stringify({mode:'new-process-read-only',pid:process.pid,source,knowledge:derived(view),eventCount:S.readEvents(root).length,loadedSources:loaded()}));
}else{
 const result={schemaVersion:1,runId,classification:'real-archived-analysis-plus-synthetic-editorial-lifecycle-not-model-training',sourceArchive:SOURCE,steps:[],startedAt:Date.now(),clockChanged:false,marketCalls:0,modelCalls:0,trainingRuns:0,matureIndependentEffectSamples:0,canTrade:false,canNotify:false,sourceAuthenticityCertified:false};
 const step=(id,fn)=>{try{const actual=fn();result.steps.push({id,state:'observed',actual});return actual;}catch(e){result.steps.push({id,state:'rejected-or-failed',error:{name:e.name,code:e.code??null,message:e.message}});throw e;}};
 const guard=()=>path.resolve(root)===root&&!fs.lstatSync(root).isSymbolicLink()&&(fs.statSync(root).mode&0o777)===0o700&&origin().sha256===RAW_SHA;
 async function main(){
  step('import-exact-original-bytes',()=>{
   const b=fs.readFileSync(path.join(ROOT,SOURCE));assert.equal(sha(b),COMPRESSED_SHA);const raw=zlib.gunzipSync(b);assert.equal(sha(raw),RAW_SHA);assert.equal(raw.length,220957);
   fs.mkdirSync(root,{mode:0o700});fs.writeFileSync(path.join(root,'000001.json'),raw,{flag:'wx',mode:0o600});const receipt=S.readEventReceipt(root,{asOf:Date.now()});assert.equal(receipt.rows.length,1);
   const e=receipt.rows[0];assert.equal(e.hash,'67bcb3e42d79e372e96e42b6cd6b143f9bc868e74d06de529baff2e65757a3ed');assert.equal(e.sequence,1);assert.equal(e.revision,1);assert.equal(e.recordedAt,1796043950980);assert.equal(e.data.asOf,1796043950783);
   result.original={eventHash:e.hash,inputHash:e.inputHash,sequence:e.sequence,revision:e.revision,recordedAt:e.recordedAt,asOf:e.data.asOf,symbol:e.data.symbol,provider:e.data.provider,priceBasis:e.data.priceBasis};return {...origin(),eventCount:1,chainAvailability:receipt.availability,mode:fs.statSync(root).mode&0o777};
  });
  const now=Date.now(),validUntil=now+3000;result.editorialDeadline={registeredAt:now,validUntil,ttlMs:3000,meaning:'this isolated editorial control only; not market freshness or production default'};
  const input={action:'record-knowledge',requestId:'dtl55-record-'+runId,expectedRevision:0,value:{sourceId:result.original.eventHash,previousId:null,validUntil}};
  let saved;
  step('register-original-unknown',()=>{saved=K.saveKnowledge(root,input,{now,beforeCommit:guard});assert.equal(saved.reused,false);assert.equal(saved.data.source.summary.assessment,'insufficient-evidence');assert.equal(saved.data.source.summary.systems.length,4);assert(saved.data.source.summary.systems.every(x=>x.verdict==='unknown'));assert.equal(saved.data.source.sourceRecordedAt,result.original.recordedAt);assert.equal(saved.data.source.sourceAsOf,result.original.asOf);return outcome(saved);});
  step('same-request-idempotency',()=>{const again=K.saveKnowledge(root,input,{now:Date.now(),beforeCommit:guard});assert.equal(again.hash,saved.hash);assert.equal(again.reused,true);assert.equal(S.readEvents(root).length,2);return {...outcome(again),eventCount:2};});
  step('index-current-retains-unknown',()=>{const v=K.readKnowledgeIndex(root,{asOf:Date.now()});assert.equal(v.total,1);assert.equal(v.current.length,1);assert.equal(v.rows[0].status,'current-research');assert.equal(v.canTrain,false);assert.equal(v.rows[0].sourceAuthenticityVerified,false);return derived(v);});
  const match={symbol:'600000',provider:'tencent',priceBasis:'unadjusted',decisionAt:saved.recordedAt};
  step('decision-cutoff-and-current-scope',()=>{
   const asOf=Date.now(),historical=decision({...match,decisionAt:result.original.recordedAt,asOf}),current=decision({...match,asOf});assert.equal(historical.available,0);assert.equal(historical.excludedAfterDecision,1);assert.equal(current.available,1);
   const wrongSymbol=decision({...match,symbol:'600001',asOf}),wrongProvider=decision({...match,provider:'eastmoney',asOf}),wrongBasis=decision({...match,priceBasis:'qfq',asOf});for(const x of [wrongSymbol,wrongProvider,wrongBasis])assert.equal(x.available,0);
   return {historical,current,wrongSymbol,wrongProvider,wrongBasis,historicalOriginalIndexTotal:K.readKnowledgeIndex(root,{asOf:result.original.recordedAt}).total};
  });
  step('second-process-persistence',()=>{
   const t=process.hrtime.bigint(),p=spawnSync(process.execPath,['--max-old-space-size=256',__filename,'--reread'],{cwd:ROOT,env:process.env,encoding:'utf8',timeout:2000,maxBuffer:1024*1024});
   const observed={exitCode:p.status,signal:p.signal,error:p.error?{name:p.error.name,code:p.error.code,message:p.error.message}:null,elapsedMs:Number(process.hrtime.bigint()-t)/1e6,stdout:p.stdout??'',stderr:p.stderr??''};result.secondProcess=observed;
   assert.equal(p.error,undefined);assert.equal(p.status,0);assert.equal(p.stderr,'');const v=JSON.parse(p.stdout);assert.notEqual(v.pid,process.pid);assert.equal(v.eventCount,2);assert.equal(v.knowledge.current,1);assert.equal(v.knowledge.rows[0].recordId,saved.hash);assert.equal(v.source.sha256,RAW_SHA);observed.parsed=v;return {exitCode:p.status,sourcePreserved:true,current:1,eventCount:2};
  });
  const waitStart=Date.now();await new Promise(resolve=>setTimeout(resolve,Math.max(0,validUntil-Date.now())+5));result.naturalWait={startedAt:waitStart,endedAt:Date.now(),waitedMs:Date.now()-waitStart,changedClock:false};
  step('natural-expiry-current-and-historical',()=>{
   const at=Date.now();assert(at>=validUntil);const current=K.readKnowledgeIndex(root,{asOf:at}),old=K.readKnowledgeIndex(root,{asOf:saved.recordedAt}),context=decision({...match,asOf:at});assert.equal(current.rows[0].status,'expired');assert.equal(current.current.length,0);assert.equal(old.rows[0].status,'current-research');assert.equal(context.available,0);assert.equal(context.invalidatedSinceDecision,1);return {current:derived(current),historicalAtRegistration:derived(old),decision:context};
  });
  let withdrawal;
  step('withdraw-retains-archive',()=>{withdrawal=K.saveKnowledge(root,{action:'withdraw-knowledge',requestId:'dtl55-withdraw-'+runId,expectedRevision:1,value:{recordId:saved.hash}},{now:Date.now(),beforeCommit:guard});assert.equal(withdrawal.reused,false);const current=K.readKnowledgeIndex(root,{asOf:Date.now()}),old=K.readKnowledgeIndex(root,{asOf:saved.recordedAt});assert.equal(current.rows[0].status,'withdrawn');assert.equal(current.total,1);assert.equal(current.current.length,0);assert.equal(old.rows[0].status,'current-research');assert.equal(S.readEvents(root).length,3);return {withdrawal:outcome(withdrawal),current:derived(current),historicalAtRegistration:derived(old),eventCount:3};});
  result.state='observed-all-declared-controls';
 }
 main().catch(e=>{result.state=['KNOWLEDGE_SOURCE','KNOWLEDGE_ARCHIVE'].includes(e.code)?'original-source-or-archive-gate-rejected':'unexpected-error-or-control-difference';result.error={name:e.name,code:e.code??null,message:e.message};process.exitCode=1;}).finally(()=>{
  try{result.sourceBytesAfter=origin();result.originalSourcePreserved=result.sourceBytesAfter.sha256===RAW_SHA;}catch(e){result.sourceBytesAfterError={name:e.name,code:e.code??null,message:e.message};result.originalSourcePreserved=false;process.exitCode=1;}
  result.finishedAt=Date.now();result.loadedSources=loaded();result.environment={node:process.version,platform:process.platform,arch:process.arch,timezone:process.env.TZ??null};
  console.log(JSON.stringify(result));
 });
}
