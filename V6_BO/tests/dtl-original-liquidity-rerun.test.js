'use strict';
// Artificial wiring controls only. No historical sample or production receipt.
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {captureFactorEpisode}=require('../src/core/factor-evidence-capture');
const {capacityScenarios}=require('../src/core/advanced-portfolio-evidence');
const {projectLiquidityRerun}=require('../src/core/dtl-original-liquidity-rerun');
const sha=text=>createHash('sha256').update(text).digest('hex');
const file=data=>{const text=JSON.stringify(data)+'\n';return {text,sha256:sha(text)};};
const day='2026-11-09',previous='2026-11-06';
const at=(d,time)=>Date.parse(d+'T'+time+':00+08:00');
const now=at(day,'16:04'),knownAt=at(previous,'16:00');
function fixture(){
 const provider='test-only-source',datasetId='test-only-window',feed={source:'imported',provider,datasetId};
 const symbols=Array.from({length:6},(_,i)=>String(600001+i));
 const candidates={asOf:at(day,'16:03'),board:'all',totalScanned:6,count:6,
  items:symbols.map(code=>({code,name:code,price:10,hit:[{id:1,text:'接线控制'}],hitIds:[1]}))};
 const market={schemaVersion:1,feed:{...feed,priceBasis:'unadjusted'},asOf:day,observedAt:at(day,'16:03'),
  calendar:[previous,day],stocks:symbols.map((symbol,i)=>({symbol,corporateActions:[],
   bars:[previous,day].map(date=>({date,close:10+i,volume:100000,suspended:false}))}))};
 const timestamp=at(day,'15:00');
 const factorSnapshot={schemaVersion:1,feed,asOf:at(day,'16:02'),
  rows:symbols.map((code,i)=>({code,feed:{source:provider,timestamp},sectorHeatScore:20+10*i,leaderStrengthScore:80-10*i,
   factorEvidence:{sectorHeatScore:{source:provider,timestamp,code},leaderStrengthScore:{source:provider,timestamp,symbol:code}},
   sizeEvidence:{symbol:code,tradeDate:day,source:provider,datasetId,evidenceId:'size-'+code,
    basis:'total-market-cap',unit:'CNY',valueYuan:1e9*(i+1),observedAt:timestamp,knownAt:timestamp}}))};
 const {cohort,features}=captureFactorEpisode({candidates,market,factorSnapshot,now});
 const body={schemaVersion:1,mode:'causal-factor-eod-capture-receipt',signalDay:day,createdAt:now,
  inputFingerprint:sha(JSON.stringify({picks:candidates,market,factorSnapshot})),
  cohortFingerprint:cohort.fingerprint,featureFingerprint:features.fingerprint,canTrade:false};
 const liquidity={schemaVersion:1,mode:'dtl-capacity-point-in-time-input',featureFingerprint:features.fingerprint,signalDay:day,feed,
  calendar:{source:provider,days:[previous,day],conflictingDays:[],nextEvidenceByDay:{[previous]:{nextTradingDay:day,source:provider,knownAt}}},
  rows:features.features.map(({symbol,signalId},i)=>({symbol,signalId,prior:{symbol,date:previous,source:provider,datasetId,
   dataVersion:'test-v1',evidenceId:'prior-'+symbol,evidenceKind:'historical',volume:100000,amount:100000*(10+i),
   volumeUnit:'shares',amountUnit:'CNY',priceBasis:'unadjusted',availableAt:knownAt,knownAt,firstKnownAt:knownAt}}))};
 const inputs={cohort:file(cohort),features:file(features),receipt:file({...body,integrity:sha(JSON.stringify(body))}),liquidity:file(liquidity)};
 const receipt={source:provider,datasetId,receiptHash:inputs.liquidity.sha256,knownAt:now,recordedAt:now,
  coverageStart:previous,coverageEnd:day,unit:'CNY',scope:datasetId,observedCount:6,denominator:6};
 return {payload:{inputs,settings:{capitalLevels:[100000,1000000]}},receipt};
}
const project=({payload,receipt})=>projectLiquidityRerun(payload,receipt,now);
test('40.a original frozen episode, complete size partition and prior amount reach the original capacity model',()=>{
 const sample=fixture(),before=JSON.stringify(sample);
 const {projection,count}=project(sample);
 assert.equal(count,6);
 assert.deepEqual(projection.partition.groups.map(g=>g.members.length),[3,3]);
 assert.equal(projection.capacityModelCalls,6);
 assert.equal(projection.canTrade,false);
 assert.equal(projection.canNotify,false);
 for(const row of projection.rows){
  assert.deepEqual(row.output,capacityScenarios(row.originalInput));
  assert.equal(row.output.rows.length,2);
  assert.ok(row.output.rows.every(x=>Number.isFinite(x.cashBufferRequired)&&x.estimatedNetReturn===null));
 }
 assert.equal(JSON.stringify(sample),before);
});
test('40.a missing, rehashed substitutions, adverse originals and receipt mismatches fail closed',()=>{
 const sample=fixture();
 for(const key of Object.keys(sample.payload.inputs)){
  const missing=structuredClone(sample);delete missing.payload.inputs[key];assert.equal(project(missing),null);
  const changed=structuredClone(sample);changed.payload.inputs[key].text+=' ';assert.equal(project(changed),null);
  const swap=structuredClone(sample);swap.payload.inputs[key]=sample.payload.inputs[key==='features'?'cohort':'features'];
  assert.equal(project(swap),null);
 }
 for(const change of [{source:'elsewhere'},{unit:'shares'},{datasetId:'other'},{scope:'all'},{receiptHash:'0'.repeat(64)},
   {coverageStart:day},{coverageEnd:previous},{observedCount:5},{denominator:7},{knownAt:now-1},{recordedAt:now+1}]){
  assert.equal(project({...sample,receipt:{...sample.receipt,...change}}),null);
 }
 for(const mutate of [x=>x.rows.pop(),x=>x.rows[0]=x.rows[1],x=>x.rows[0].prior.knownAt=now+1,
   x=>x.rows[0].prior.volumeUnit='lots',x=>x.rows[0].prior.amountUnit='wan',x=>x.synthetic=true,
   x=>x.rows[0].prior.conflict=true,x=>x.featureFingerprint='0'.repeat(64),x=>x.calendar.conflictingDays.push(previous)]){
  const bad=structuredClone(sample),raw=JSON.parse(bad.payload.inputs.liquidity.text);mutate(raw);
  bad.payload.inputs.liquidity=file(raw);bad.receipt.receiptHash=bad.payload.inputs.liquidity.sha256;
  assert.equal(project(bad),null);
 }
 assert.equal(projectLiquidityRerun({volume:999,amount:999},sample.receipt,now),null);
});
test('40.a preserves the configuration and original result reservation limits',()=>{
 const intake=require('../src/core/dtl40-capacity-intake');
 const archived=require('../docs/validation/digital-twin-20261211/cap-size-consumer-20261212/consumer.cjs');
 for(const name of ['qualified','settingsFor','reservation'])assert.equal(intake[name].toString(),archived[name].toString());
 for(const name of ['STORE_LIMITS','METHOD','TYPE'])assert.deepEqual(intake[name],archived[name]);
 assert.deepEqual(intake.settingsFor(),archived.settingsFor());
 const sample=fixture();
 sample.payload.settings.capitalLevels=Array(51).fill(100);
 assert.equal(project(sample),null);
 sample.payload.settings.capitalLevels=[100];
 const liquidity=JSON.parse(sample.payload.inputs.liquidity.text);
 liquidity.rows[0].prior.turnoverBasis='x'.repeat(1100000);
 sample.payload.inputs.liquidity=file(liquidity);sample.receipt.receiptHash=sample.payload.inputs.liquidity.sha256;
 assert.equal(project(sample),null);
});
test('40.a dispatcher in a flat runtime binds the original and seals only the capacity projection proof',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl40-rerun-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const app=path.join(dir,'app');
 for(const name of ['src','scripts','strategies'])fs.cpSync(path.resolve(__dirname,'..',name),path.join(app,name),{recursive:true});
 const {prepareDtlRerun}=require(path.join(app,'src/core/dtl-rerun-schedule'));
 const {executeDtlIncrementalRerun}=require(path.join(app,'src/core/dtl-data-receipt-readiness'));
 const key='liquidity-original-receipt',sample=fixture(),input=path.join(dir,'original.json');
 const section={evidenceFile:path.join(dir,'evidence.json'),journalDir:path.join(dir,'journal')};
 const raw=JSON.stringify({schemaVersion:1,mode:'v6-dtl-original-research-rerun-input',originalKey:key,
  researchOnly:true,canTrade:false,originalReceipt:sample.receipt,payload:sample.payload});
 fs.writeFileSync(input,raw,{mode:0o600});
 const evidence={[key]:{...sample.receipt,originalEvidenceFile:input,originalFileSha256:sha(raw)}};
 fs.writeFileSync(section.evidenceFile,JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence}),{mode:0o600});
 const prepared=prepareDtlRerun(section,{now});
 assert.equal(prepared.current.rows.find(x=>x.key===key).status,'ready-to-consume');
 const original=prepared.arg.consumers[key];
 let projection;
 prepared.arg.consumers={...prepared.arg.consumers,[key]:{...original,consume(args){
  const result=original.consume(args);projection=result.projection;return result;
 }}};
 const dispatch=await executeDtlIncrementalRerun(prepared.arg);
 assert.equal(dispatch.status,'completed');
 assert.equal(dispatch.results.length,1);
 assert.equal(dispatch.results[0].key,key);
 assert.equal(projection.capacityModelCalls,6);
 assert.deepEqual(dispatch.results[0].originalProjection,{
  originalFileSha256:sha(raw),projectionSha256:sha(JSON.stringify(projection)),observations:6});
 const seal=fs.readFileSync(path.join(section.journalDir,'dtl-rerun-result-'+dispatch.planFingerprint+'.json'),'utf8');
 assert.deepEqual(JSON.parse(seal).results,dispatch.results);
 assert.ok(!seal.includes('originalInput')&&!seal.includes('prior-600001'));
 assert.equal(fs.readFileSync(input,'utf8'),raw);
});
