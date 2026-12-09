'use strict';
// Independent read-only replay of preserved original inputs through the current
// original normalizer and the new descriptive consumers. No diagnostic is saved.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const crypto=require('node:crypto'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const repo=path.resolve(process.argv[2]||'.'),ref=process.argv[3];
if(!ref)throw Error('Pass the exact saved candidate commit');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:repo});
assert.equal(git('rev-parse','HEAD').toString().trim(),ref,'candidate HEAD changed');
const paths=['V6_BO/src/core/research-adaptive-moving-averages.js','V6_BO/src/core/research-causal-cycle.js',
 'V6_BO/src/core/research-moving-average-comparison.js','V6_BO/src/core/intelligence-evolution.js',
 'V6_BO/src/core/research-workspace-store.js'];
const sourceManifest=paths.map(relative=>{
 const bytes=fs.readFileSync(path.join(repo,relative));assert.deepEqual(bytes,git('show',ref+':'+relative));
 return {path:relative,sha256:sha(bytes),bytes:bytes.length};
});
const archivePath='docs/validation/fayo-intelligence-quality-20261130/live-intake',original=path.join(repo,archivePath);
const index=JSON.parse(fs.readFileSync(path.join(original,'ARCHIVE_INDEX.json'),'utf8'));
const originalReceipt=JSON.parse(fs.readFileSync(path.join(original,'consumer-receipt.json'),'utf8'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-d01-original-readonly-'));fs.chmodSync(temp,0o700);
const originalHashes=[];
function summarize(result){return {originalTaskId:result.originalTaskId,status:result.status,reason:result.reason,
 formulaVersion:result.formulaVersion,samplePurpose:result.samplePurpose,observationCount:result.observationCount,inputFingerprint:result.inputFingerprint,
 commonMatureObservations:result.comparison?.commonObservations??0,gaps:result.gaps||null,
 methodAvailability:result.methodAvailability||null,cycleEstimateObservations:result.cycleEstimateObservations??null,
 current:result.current?{date:result.current.date,status:result.current.status,reason:result.current.reason||result.current.issue||null,
  values:result.current.values,unavailable:result.current.unavailable||null,cycleStatus:result.current.cycleStatus||null,
  inputAvailableAt:result.current.inputAvailableAt??null,signalAvailableAt:result.current.signalAvailableAt??null}:null,
 independentContribution:result.independentContribution,canTrade:result.canTrade,canTrain:result.canTrain,
 autoPromotion:result.autoPromotion,pointInTimeCertified:result.pointInTimeCertified};}
try{
 for(const item of index.items){
  const file=path.join(original,item.path),bytes=fs.readFileSync(file),raw=item.path.endsWith('.gz')?zlib.gunzipSync(bytes):bytes;
  if(item.compressedSha256)assert.equal(sha(bytes),item.compressedSha256);
  assert.equal(sha(raw),item.sha256);assert.equal(raw.length,item.originalBytes);
  originalHashes.push({path:archivePath+'/'+item.path,sha256:sha(bytes),rawSha256:sha(raw),rawBytes:raw.length});
  if(item.path.startsWith('archive/'))fs.writeFileSync(path.join(temp,path.basename(item.path,'.gz')),raw,{mode:0o600});
 }
 const before=fs.readdirSync(temp).sort().map(name=>[name,sha(fs.readFileSync(path.join(temp,name)))]);
 const asOf=Date.now(),store=require(path.join(repo,'V6_BO/src/core/research-workspace-store'));
 const events=store.readEventReceipt(temp,{asOf}).rows;
 const originalNormalizer=require(path.join(repo,'V6_BO/src/core/intelligence-evolution')).evidenceBars;
 const bars=originalNormalizer({bars:[]},events,asOf),groups=new Map();
 for(const b of bars){
  if(b.code!==originalReceipt.symbol||b.role!=='stock'||b.period!=='日K')continue;
  const source=b.provider||b.source,identity=JSON.stringify([b.code,source,b.priceBasis,b.sampleSet]);
  if(!groups.has(identity))groups.set(identity,{symbol:b.code,source,priceBasis:b.priceBasis,sampleSet:b.sampleSet,bars:[]});
  groups.get(identity).bars.push(b);
 }
 const average=require(path.join(repo,'V6_BO/src/core/research-adaptive-moving-averages')).adaptiveMovingAverageComparison;
 const mesa=require(path.join(repo,'V6_BO/src/core/research-causal-cycle')).causalMesaComparison;
 const results=[...groups.values()].map(({bars,...identity})=>{
  const options={...identity,asOf,period:20,includePoints:false};
  return {...identity,inputObservations:bars.length,inputSha256:sha(JSON.stringify(bars)),
   first:bars[0].date,last:bars.at(-1).date,adaptive:summarize(average(bars,options)),mesa:summarize(mesa(bars,options))};
 });
 const after=fs.readdirSync(temp).sort().map(name=>[name,sha(fs.readFileSync(path.join(temp,name)))]);assert.deepEqual(after,before);
 for(const item of originalHashes)assert.equal(sha(fs.readFileSync(path.join(repo,item.path))),item.sha256);
 console.log(JSON.stringify({schemaVersion:1,scope:'exact-preserved-original-inputs-through-original-normalizer-and-new-descriptive-consumers',
  candidateCommit:ref,readAtUTC:new Date(asOf).toISOString(),readAtBeijing:new Date(asOf).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'}),
  originalSourceStatus:originalReceipt.sourceStatus,originalEventCount:events.length,originalEvents:events.map(e=>({kind:e.kind,hash:e.hash,recordedAt:e.recordedAt})),
  originalHashes,sourceManifest,inputNormalization:bars.evidenceDiagnostics,results,
  copiedJournalUnchanged:true,originalArchiveUnchanged:true,newOriginalRecords:0,newMarketRequests:0,productionWrites:0,
  qualification:'This verifies actual preserved input admission and descriptive computation. Synthetic private journal producer/readback is tested separately. No real diagnostic is persisted, no original protocol is replaced, and no mature financial outcome is created.'},null,2));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
