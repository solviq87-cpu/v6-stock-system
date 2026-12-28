'use strict';
// Closed synthetic clock. The raw journal writer reproduces schema 2 bytes
// created before source validation. It is never invoked on a user directory.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const crypto=require('node:crypto');
const Evidence=require('../src/core/signal-evidence-chain');
const Journal=require('../src/core/production-signal-journal');
const Source=require('../src/core/probability-reliability-sources');
const date='2026-01-08', code='000001', at=Date.parse(date+'T10:00:00+08:00'), modelFingerprint='a'.repeat(64);
function original(){
 return {
  code,type:'大单快速流入',triggerAt:at,capturedAt:at+1,strategyVersion:'rules-v1',recordKind:'trigger',
  strategyDependencies:{status:'complete',files:[{path:'server.js',status:'known',sha256:'c'.repeat(64)}],fingerprint:modelFingerprint},
  quote:{price:10,pct:1,quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',canTrade:false},
  conditions:[{id:'flow',label:'资金',value:5e7,threshold:3e6,operator:'>',source:'rules-v1',updatedAt:at}],
  conditionCoverage:{status:'complete',scope:'single-rule',producers:['rule'],covered:['flow'],missing:[]},
  inputs:{bars:[{date:'2026-01-07',close:10}],news:{originalEvidence:[{id:'announcement'}]},
   qualityEvidence:{canNotify:true,canTrade:false},metrics:{originalRecord:{code,quoteAt:at-1000,receivedAt:at,price:10}},
   funds:{source:'eastmoney',data:{records:[{code}]}}},
  model:{value:0,kind:'model-estimate',target:'upNext'},
  riseModel:{value:58,kind:'model-estimate',target:'upNext',source:'other-channel'},risk:{invalidWhen:'原条件失效'}
 };
}
const create=Evidence.createProductionSignalEvidence, review=Evidence.reviewProductionSignalEvidence;
const sha=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function isolated(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'prediction-proof-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return path.join(dir,'signals');
}
function predict(signalRoot,e,predictionChannel='model'){
 const plan={sourcePolicy:{predictionChannel},modelVersion:'rules-v1',modelFingerprint,target:'upNext'};
 return Source.archivedPrediction(plan,{date,code,signalId:e.signalId},{signalRoot,now:at+20});
}
function previous(signalRoot,edit){
 const {signalId,evidenceFingerprint,...payload}=structuredClone(create(original()));
 edit(payload);
 const id=sha(payload),evidence={...payload,signalId:id,evidenceFingerprint:id};
 const entry={schemaVersion:1,recordedAt:at+2,evidence},raw=JSON.stringify({...entry,archiveHash:sha(entry)});
 const dir=path.join(signalRoot,date,code), file=path.join(dir,id+'.json');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 fs.writeFileSync(file,raw,{mode:0o600});
 assert.equal(Evidence.validateProductionSignalEvidence(evidence).ok,true);
 return {evidence,unchanged(){
  const loaded=Journal.readEvidence(signalRoot,{date,code,id}).records[0];
  assert.deepEqual(loaded.evidence,evidence);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
 }};
}
test('STR08 accepts omitted legacy declarations and exact cutoffs, keeping research and order permissions separate',t=>{
 const root=isolated(t);
 for(const edit of [e=>{delete e.capturedAt},e=>{
  e.quote.validUntil=at;
  Object.assign(e.inputs.qualityEvidence,{quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',tradeDate:'20260108'});
  e.inputs.bars[0].date='20260107';
  e.inputs.funds.data.records[0].sourceReceipt={quality:{publishedAt:at}};
  e.inputs.news.binding={versions:[{current:false,kind:'retracted'}],chainMetadataCheckedAt:at+1};
  Object.assign(e.inputs.news.originalEvidence[0],{securities:[code],firstKnownAt:at,knownAt:new Date(at).toISOString(),
   current:true,eligibleForResearchSupport:true,canTrade:false,canNotify:false,canTrain:false});
 }]){
  const {evidence,unchanged}=previous(root,edit);
  assert.equal(review(evidence).status,'recorded');
  assert.equal(predict(root,evidence).value,0);
  assert.equal(predict(root,evidence,'riseModel').value,.58);
  unchanged();
 }
});
const targets={
 quote:e=>e.quote,quality:e=>e.inputs.qualityEvidence,producer:e=>e.inputs.metrics.originalRecord,
 bar:e=>e.inputs.bars[0],funds:e=>e.inputs.funds.data.records[0],news:e=>e.inputs.news.originalEvidence[0],
 condition:e=>e.conditions[0],dependency:e=>e.strategyDependencies.files[0]
};
const invalid=[
 e=>e.authorized=false,e=>e.inputs.bars[0].tradeDate=date,e=>e.inputs.news.originalEvidence[0].securities=['600001'],
 e=>e.inputs.metrics.originalRecord.price=9,e=>e.inputs.qualityEvidence.feed={quoteSource:'tencent'},
 e=>e.inputs.qualityEvidence.sourceReceipt={quoteAt:at-1},e=>e.quote.validUntil=at-1,
 e=>e.capturedAt=at-1,e=>e.strategyDependencies.files[0].status='unknown',
 e=>e.inputs.regimeEvidence={sourceReceipt:{quality:{revoked:true}}}
];
for(const target of Object.values(targets)){
 invalid.push(e=>target(e).feed={quality:{firstKnownAt:at+1}},e=>target(e).sourceReceipt={quality:{withdrawn:true}},
  e=>target(e).provenance={quality:{authorized:false}},e=>target(e).publishedAt=at+1);
}
test('STR08 records the objection before projection and cannot recover it by re-freezing',()=>{
 for(const [i,edit] of invalid.entries()){
  const input=original();edit(input);
  const frozen=create(input);
  assert.equal(frozen.status,'partial',String(i));
  assert.equal(review(frozen).status,'partial',String(i));
  assert.equal(create(frozen).status,'partial',String(i));
 }
});
test('STR08 intact earlier receipts remain readable but contradictory input cannot enter either formal cohort',t=>{
 const root=isolated(t);
 for(const [i,edit] of invalid.entries()){
  const {evidence,unchanged}=previous(root,edit);
  assert.equal(review(evidence).status,'contradiction',String(i));
  const reason=evidence.capturedAt<at?/事前归档/:/内容复核/;
  assert.throws(()=>predict(root,evidence),reason);
  assert.throws(()=>predict(root,evidence,'riseModel'),reason);
  unchanged();
 }
 const {evidence,unchanged}=previous(root,e=>e.capturedAt=at+3);
 assert.throws(()=>predict(root,evidence),/事前归档/);
 unchanged();
});
test('STR08 original and projected channel-specific vetoes never block the independent admissible channel',t=>{
 const root=isolated(t);
 for(const channel of ['model','riseModel']){
  const edit=e=>e[channel].feed={quality:{firstKnownAt:at+1}};
  const old=previous(root,edit),raw=original();edit(raw);
  const frozen=create(raw);
  Journal.appendEvidence(root,frozen,{clock:()=>at+2});
  for(const e of [old.evidence,frozen]){
   assert.deepEqual(review(e).predictionVetoes,[channel]);
   assert.throws(()=>predict(root,e,channel),/内容复核/);
   const valid=channel==='model'?'riseModel':'model';
   assert.equal(predict(root,e,valid).value,valid==='model'?0:.58);
  }
  old.unchanged();
 }
});
