'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {parseFinancials,financialFeatures,latestCashRatioCheck,periodOperatingReview,issuerPeriodSummary,
 fetchPublicStockFinancials}=require('../src/core/public-stock-financials');
const {archiveRawEvidence}=require('../src/core/stock-observation-research');
const {freezeResearchEvidenceBundle,readResearchFinancialEvidenceBundle}=require('../src/core/research-evidence-bundle');
const {createDecisionFinancialReader}=require('../src/core/decision-evidence');
const symbol='600000',at=Date.parse('2026-11-16T10:00:00.123+08:00');
function envelope(kind='period'){
 const row={SECURITY_CODE:symbol,SECUCODE:symbol+'.SH',REPORT_DATE:'2025-09-30',ORG_TYPE:'通用',
  ROEJQ:0,PARENTNETPROFITTZ:11,TOTALOPERATEREVETZ:10};
 if(kind==='period')Object.assign(row,{CURRENCY:'CNY',NOTICE_DATE:'2025-10-28',UPDATE_DATE:'2025-11-01'});
 return {success:true,result:{data:[row]}};
}
const bytes=value=>Buffer.from(JSON.stringify(value));
const parse=(input,kind='period',period)=>parseFinancials(bytes(input),{symbol,kind,period,receivedAt:at});
const layers=payload=>[payload,payload.result,payload.result.data[0]];
const financials=datasets=>({symbol,source:'eastmoney-financials',datasets});

test('STR08 both F10 responses keep legitimate earlier and exact clocks, date labels and zero-valued observations',()=>{
 const datasets={};
 for(const kind of ['period','quarter']){
  const raw=envelope(kind);
  for(const source of layers(raw))Object.assign(source,{
   firstKnownAt:'2026-11-16T10:00:00.123000+08:00',knownAt:at-86400000,asOf:'2026-11-16',
   capturedAt:null,scheduledAt:at+200,expiresAt:at+1,partial:false,withdrawn:false,
   feed:{quality:{status:'observed',revisedAt:'2026-11-16T02:00:00.122999999Z',revoked:false}}
  });
  const data=datasets[kind]=parse(raw,kind,datasets.period);
  assert.equal(data.rawHash,crypto.createHash('sha256').update(bytes(raw)).digest('hex'));
 }
 const features=financialFeatures(financials(datasets),{code:symbol,asOf:at});
 assert.equal(features.roePct.value,0);
 assert.equal(features.earningsGrowthPct.value,11);
 assert.equal(features.earningsGrowthPct.availableAt,at);
 assert.equal(features.roePct.availableAt,at);
 assert.deepEqual(financialFeatures(financials(datasets),{code:symbol,asOf:at-1}),{});
});

test('STR08 check both endpoint envelopes, result metadata and financial rows before projection',()=>{
 const period=parse(envelope());
 const changes=[
  {firstKnownAt:at+1},{knownAt:at+1},{receivedAt:at+1},{recordedAt:at+1},{publishedAt:at+1},
  {retrievedAt:at+1},{updatedAt:at+1},{capturedAt:at+1},{observedAt:at+1},{availableAt:at+1},
  {revisedAt:'2026-11-16T10:00:00.123000001+08:00'},{firstKnownAt:'2026-02-30T10:00:00Z'},
  {asOf:'2026-11-17'},{quality:{feed:{firstKnownAt:at+1}}},{feed:{quality:{revoked:true}}},
  {quality:{status:' withdrawn '}},{status:'partial'},{partial:true},{feed:{complete:false}},
  {metadata:{sourceTimestamp:at+1}},{provenance:{receipt:{knownAt:at+1}}},{expiresAt:at-1}
 ];
 for(const kind of ['period','quarter'])for(const slot of [0,1,2])for(const change of changes){
  const raw=envelope(kind);
  Object.assign(layers(raw)[slot],change);
  assert.throws(()=>parse(raw,kind,period),kind+' '+slot+' '+JSON.stringify(change));
 }
});

test('STR08 later research cannot backdate a receipt or a saved financial row',()=>{
 const options={code:symbol,asOf:at+60000};
 for(const slot of ['dataset','row'])for(const edit of [{firstKnownAt:at+1},{quality:{revoked:true}}]){
  const period=parse(envelope()),quarter=parse(envelope('quarter'),'quarter',period);
  const data=financials({period,quarter});
  Object.assign(slot==='row'?quarter.records[0]:quarter,edit);
  const features=financialFeatures(data,options);
  assert.equal(features.earningsGrowthPct,undefined);
  assert.equal(features.roePct.value,0);
  Object.assign(slot==='row'?period.records[0]:period,edit);
  assert.deepEqual(financialFeatures(data,options),{});
  assert.equal(latestCashRatioCheck(data,options),null);
  assert.equal(periodOperatingReview([data],options),null);
  assert.equal(issuerPeriodSummary(period,symbol,at,at+60000),null);
  assert.throws(()=>parse(envelope('quarter'),'quarter',period));
 }
});

test('STR08 collecting an unavailable quarter preserves valid cumulative evidence and both byte receipts',async()=>{
 const bad=envelope('quarter');bad.result.feed={firstKnownAt:at+1};
 const rows=[envelope(),bad];
 const data=await fetchPublicStockFinancials({symbol},{now:()=>at,requestJson:async()=>({status:200,raw:bytes(rows.shift())})});
 assert.equal(data.rawEvidence.length,2);
 assert.deepEqual(Object.keys(data.datasets),['period']);
 assert.equal(data.errors[0].kind,'quarter');
 assert.equal(financialFeatures(data,{code:symbol,asOf:at}).roePct.value,0);
});

test('STR08 old archives remain readable by hash while decisions recheck original bytes at their own receipt',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-str08-cutoff-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const decisionAt=Date.now()-100,receivedAt=decisionAt-1000;
 for(const location of ['control','bytes','dataset','row']){
  const evidenceRoot=path.join(root,location,'evidence'),observationRoot=path.join(root,location,'archive');
  const source=envelope(),period=parseFinancials(bytes(source),{symbol,kind:'period',receivedAt});
  // Reconstruct an old receipt whose supplier metadata had been dropped by
  // an earlier parser. Hash the actual supplier bytes, without changing them later.
  if(location==='bytes')source.result.quality={firstKnownAt:receivedAt+1};
  if(location==='row')period.records[0].feed={revisedAt:receivedAt+1};
  if(location==='dataset')period.firstKnownAt=receivedAt+1;
  const raw=bytes(source);
  period.rawHash=crypto.createHash('sha256').update(raw).digest('hex');
  const ref=archiveRawEvidence(observationRoot,{encoding:'base64',data:raw.toString('base64'),sha256:period.rawHash,byteLength:raw.length});
  const provider='eastmoney',bundle=freezeResearchEvidenceBundle(evidenceRoot,{symbol,provider,decisionAt,
   observationHash:'c'.repeat(64),priceBasis:'unadjusted',trigger:'isolated-financial-cutoff-regression',
   marketContext:{financials:financials({period})},sourceRefs:[{...ref,source:period.source,url:null,receivedAt}]});
  const saved=()=>readResearchFinancialEvidenceBundle(evidenceRoot,{symbol,provider,hash:bundle.hash});
  assert.equal(saved().hash,bundle.hash);
  const result=createDecisionFinancialReader({evidenceRoot,observationRoot}).read([symbol]);
  if(location==='control')assert.equal(result.byCode[symbol].datasets.period.rawHash,period.rawHash);
  else assert.equal(result.byCode[symbol],undefined,location);
  assert.equal(saved().hash,bundle.hash);
 }
});
