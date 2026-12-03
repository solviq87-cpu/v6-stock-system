'use strict';
// A read-only projection of the original verified workspace chain. It neither
// follows external paths nor treats a locally intact chain as a complete backup.
const FLAGS=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionWeightsChanged:false});
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null;
const symbol=x=>typeof x==='string'&&/^\d{6}$/.test(x)?x:null;
const timestamp=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15?x:null;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x?x:null;
const count=x=>Array.isArray(x)?x.length:null;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const recordedDay=x=>new Date(x+28800000).toISOString().slice(0,10);
function classifyAnalysisReads(events){
 const classifications=new Map();
 for(const e of events){
  if(e.kind!=='analysis')continue;
  const d=object(e.data),reasons=[];
  if(d.schemaVersion!==1)reasons.push(d.schemaVersion==null?'schemaVersion-missing':'schemaVersion-unsupported');
  if(!timestamp(d.asOf)||d.asOf>e.recordedAt)reasons.push('asOf-missing-or-invalid');
  if(!symbol(d.symbol))reasons.push('symbol-missing-or-invalid');
  if(!day(d.tradeDate))reasons.push('tradeDate-missing-or-invalid');
  if(!['tencent','eastmoney','sina'].includes(d.provider))reasons.push('provider-missing-or-unsupported');
  if(!['unadjusted','qfq','hfq'].includes(d.priceBasis))reasons.push('priceBasis-missing-or-unsupported');
  if(!Array.isArray(d.systems)||d.systems.some(s=>!s||typeof s!=='object'||typeof s.id!=='string'||typeof s.version!=='string'||!['pass','fail','watch','coverage-only','unknown'].includes(s.verdict)))reasons.push('systems-missing-or-incompatible');
  if(!Array.isArray(d.conditions)||d.conditions.some(c=>!c||typeof c!=='object'||typeof c.id!=='string'||typeof c.system!=='string'||typeof c.field!=='string'||!['pass','fail','unknown'].includes(c.status)))reasons.push('conditions-missing-or-incompatible');
  if(!Array.isArray(d.evidence)||d.evidence.some(x=>!x||typeof x!=='object'))reasons.push('evidence-missing-or-incompatible');
  if(!Array.isArray(d.bars)||d.bars.some(b=>!b||typeof b!=='object'))reasons.push('bars-missing-or-incompatible');
  if(!Array.isArray(d.tradeDates)||d.tradeDates.some(x=>!day(x)))reasons.push('tradeDates-missing-or-incompatible');
  classifications.set(e.hash,{status:reasons.length?'legacy-or-incompatible':'supported-shape',numericalEvaluation:reasons.length?'unavailable':'available',
   reasons,originalRecordPreserved:true,evidenceCertified:false});
 }
 return classifications;
}
function groupedPhysical(records,key){
 const groups=new Map();for(const r of records){const id=key(r),g=groups.get(id)||{key:id,records:0,bytes:0};g.records++;g.bytes+=r.bytes;groups.set(id,g);}
 return [...groups.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
function compatibility(e){
 const d=object(e.data),counts={conditionCount:count(d.conditions),evidenceCount:count(d.evidence),sourceReferenceCount:count(d.sourceRefs)};
 const missing=e.kind==='analysis'?Object.entries({schemaVersion:d.schemaVersion===1?1:null,asOf:timestamp(d.asOf),symbol:symbol(d.symbol),tradeDate:day(d.tradeDate),...counts}).filter(([,v])=>v===null).map(([key])=>key):[];
 return {outerSchemaVersion:e.schemaVersion,innerSchemaVersion:Number.isSafeInteger(d.schemaVersion)?d.schemaVersion:null,
  status:e.kind==='analysis'?(missing.length?'legacy-partial':'recognized-shape'):'kind-specific',...counts,unknownFields:missing,
  canAssumePassed:false,innerShapeCertifiesEvidence:false,originalRecordPreserved:true};
}
function lineage(e,visible,asOf){
 const execution=require('./research-job-metadata').readExecutionReceipt(e.executionReceipt,{inputHash:e.inputHash,asOf}),receipt=execution.receipt;
 const d=object(e.data),refs=Array.isArray(d.sourceRefs)?d.sourceRefs:null;
 const inputEvidence={observation:{hash:hash(d.observationHash),status:hash(d.observationHash)?'declared-hash-only':'unknown'},
  bundle:{hash:hash(d.bundleHash),status:hash(d.bundleHash)?'declared-hash-only':'unknown'},externalObjectsVerified:false,
  sourceReferenceCount:refs?.length??null,enumerationLimit:100,sources:refs?.slice(0,100).map(ref=>({hash:hash(ref?.hash)||hash(ref?.sha256),receivedAt:timestamp(ref?.receivedAt),status:'declared-reference-only'}))??null,
  unenumeratedSourceReferences:refs?Math.max(0,refs.length-100):null};
 const parentHash=hash(d.runId),parent=parentHash?{runId:parentHash,status:visible.has(parentHash)?'resolved-in-visible-chain':'not-found-in-visible-chain'}:{runId:null,status:'unknown'};
 const code=object(d.codeVersion),stageCount=count(d.stages)??count(d.diagnostics);
 return {runId:e.hash,jobKind:e.kind,inputHash:hash(e.inputHash),parent,inputEvidence,
  code:{fingerprint:hash(code.fingerprint),commit:typeof code.commit==='string'&&/^[a-f0-9]{40}$/.test(code.commit)?code.commit:null},
  requestFingerprint:hash(d.requestFingerprint),parameters:receipt?.parameters??null,stageCount,workerIdentity:receipt?{...receipt.worker,jobId:receipt.job.id,action:receipt.job.action}:null,randomSeed:receipt?.randomness.seed??null,
  execution:{status:execution.status,job:receipt?.job??null,capturedAt:receipt?.capturedAt??null,fingerprint:receipt?.fingerprint??null,source:receipt?.source??null,randomness:receipt?.randomness??null},
  output:{dataHash:hash(e.inputHash),recordHash:hash(e.hash)},
  contract:'original-record-fields-only',sourceContentsRevalidated:false,causalOrReproducibilityCertification:false};
}
function buildStorageReview(receipt,{symbol:filterSymbol,offset=0,limit=20}={},classifications=classifyAnalysisReads(receipt?.rows??[])){
 if(!receipt||!Array.isArray(receipt.rows)||!Array.isArray(receipt.records)||!['verified','not-present'].includes(receipt.availability)||
  !Number.isSafeInteger(receipt.asOf)||!Number.isSafeInteger(receipt.observedAt)||!Number.isSafeInteger(receipt.bytes)||receipt.bytes<0||
  filterSymbol!==undefined&&!symbol(filterSymbol)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)
  throw Error('研究存储回执或查询无效');
 const events=receipt.rows,physical=receipt.records,visible=new Map(events.map(e=>[e.hash,e])),sizes=new Map(physical.map(r=>[r.hash,r.bytes]));
 const selected=events.filter(e=>!filterSymbol||symbol(e.data?.symbol)===filterSymbol||e.kind==='screen'&&Array.isArray(e.data?.rows)&&e.data.rows.some(row=>symbol(row?.symbol)===filterSymbol));
 const partitions=new Map();let unknownSymbolRecords=0,unknownTradeDateRecords=0,legacyPartialRecords=0;
 for(const e of selected){
  const security=symbol(e.data?.symbol),date=day(e.data?.tradeDate),securityScope=security?'single-security':e.kind==='screen'?'multi-security-screen':['preferences','preset','evolution-preferences'].includes(e.kind)?'research-settings':'unknown';
  if(!security&&securityScope==='unknown')unknownSymbolRecords++;if(!date)unknownTradeDateRecords++;
  if(compatibility(e).status==='legacy-partial')legacyPartialRecords++;
  const id=[security??'',date??'',e.kind].join('|'),p=partitions.get(id)||{symbol:security,securityScope,tradeDate:date,kind:e.kind,records:0,bytes:0};
  p.records++;p.bytes+=sizes.get(e.hash)??0;partitions.set(id,p);
 }
 const rows=selected.slice().reverse().slice(offset,offset+limit).map(e=>({runId:e.hash,sequence:e.sequence,kind:e.kind,recordedAt:e.recordedAt,
  evidenceAsOf:timestamp(e.data?.asOf),symbol:symbol(e.data?.symbol),tradeDate:day(e.data?.tradeDate),bytes:sizes.get(e.hash)??null,
  compatibility:{...compatibility(e),analysisRead:classifications.get(e.hash)??null},lineage:lineage(e,visible,receipt.asOf)}));
 const visibleBytes=events.reduce((sum,e)=>sum+(sizes.get(e.hash)??0),0);
 return {schemaVersion:1,mode:'research-storage-review',...FLAGS,availability:receipt.availability,asOf:receipt.asOf,observedAt:receipt.observedAt,
  counts:{physicalCommitted:physical.length,cutoffVisible:events.length,hiddenAfterCutoff:physical.length-events.length,selected:selected.length},
  coverage:{scope:'this-private-workspace-chain-only',expectedRecords:null,completeHistoryCertified:false,externalReferenceClosureCertified:false,
   damagedRecords:receipt.availability==='verified'?0:null,missingChainLinks:receipt.availability==='verified'?0:null,
   integrity:receipt.availability==='verified'?'verified-by-original-reader':'not-observed',integrityMeaning:'only a successful verified read; errors throw without repair',restorationManifestProvided:false},
  identity:{scope:'selected-cutoff-visible-records',unknownSymbolRecords,unknownTradeDateRecords,legacyPartialRecords},
  retention:{mode:'read-only-preview',protectedCommittedRecords:physical.length,deletableCommittedRecords:0,automaticDeletionAuthorized:false,
   reason:'Every committed record is part of the original immutable hash chain; references and original decisions must be preserved.',
   cacheRetentionDays:null,stageAndGuardCleanupAuthorized:false},
  readCost:{verifiedFiles:physical.length,committedJsonBytes:receipt.bytes,cutoffVisibleBytes:visibleBytes,selectionBytes:selected.reduce((sum,e)=>sum+(sizes.get(e.hash)??0),0),
   attempts:receipt.readCost?.attempts??null,completeBufferReads:receipt.readCost?.completeBufferReads??null,completeBufferBytes:receipt.readCost?.completeBufferBytes??null,
   retryPolicy:'at-most-two-additional-complete-reads-for-verified-name-prefix-extension-only',
   strategy:'verify-entire-chain-then-filter-in-memory',physicalPartitionRead:false,currentPhysicalObservation:true,historicalDiskUsageCertified:false,
   scope:'committed JSON bytes only; guard, stage, directory allocation, external objects and other archives are not measured'},
  partitions:[...partitions.values()].sort((a,b)=>(a.symbol??'').localeCompare(b.symbol??'')||(a.tradeDate??'').localeCompare(b.tradeDate??'')||a.kind.localeCompare(b.kind)),
  partitionScope:{physical:false,meaning:'logical groups of selected visible records; a multi-security screen remains one archive record',filterSymbol:filterSymbol??null},
  records:{total:selected.length,offset,limit,rows},
  growth:{scope:'currently-observed-committed-chain',physicalCommittedBytes:receipt.bytes,largestCommittedRecordBytes:physical.length?Math.max(...physical.map(r=>r.bytes)):0,
   byRecordedDay:groupedPhysical(physical,r=>recordedDay(r.recordedAt)).map(({key,...g})=>({recordedDay:key,...g})),
   byKind:groupedPhysical(physical,r=>r.kind).map(({key,...g})=>({kind:key,...g})),
   dayBasis:'Asia/Shanghai ingestion calendar day, not a certified trading day or daily market growth rate',historicalQueryDoesNotHideCurrentPhysicalCost:true,
   persistentPartitionIndex:false,indexBytes:null,allocatedDiskBytes:null,compressedBytes:null,otherArchiveBytes:null},
  limits:{events:2000,maxEventBytes:2*1024*1024,totalBytes:128*1024*1024},
  limitations:['No external backup manifest or original source objects are verified by this view.','Legacy missing fields remain unknown; recognized shape is not evidence acceptance.','No deletion, account restoration, migration, notification or trading operation is available.']};
}
module.exports={buildStorageReview,classifyAnalysisReads};
