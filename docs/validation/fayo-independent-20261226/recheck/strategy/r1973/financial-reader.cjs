'use strict';
// Temporary local archives. Source transport injects exact bytes at the archived reception instant.
// Bundle times are real new local archive times. Nothing is added to the candidate or a live registry.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os'),{spawnSync}=require('node:child_process');
const req=require('node:module').createRequire(path.resolve('server.js'));
const F=req('./src/core/public-stock-financials'),D=req('./src/core/decision-evidence'),A=req('./src/core/research-evidence-bundle'),S=req('./src/core/stock-observation-research');
const O=__dirname,P=path.join(process.env.FAYO_PRIVATE,'fields'),original=require('./fundamentals.json'),code='000837';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f)),hash=v=>sha(JSON.stringify(v));
const src=Object.fromEntries(['decision-evidence','public-stock-financials','research-evidence-bundle','stock-observation-research','evolution-market-evidence'].map(k=>[k,H('src/core/'+k+'.js')]));
const report={pin:original.pin,script:H(__filename),sourceHashes:src,crossCheck:H(path.join(O,'fundamentals.json')),measurements:{},timing:{},faults:{}};
const raw={},metadata={},started=Date.now();
for(const k of ['period','quarter']){const f=code+'-'+k+'.json';metadata[k]=original.raw[f];raw[k]=fs.readFileSync(path.join(P,f));assert.equal(sha(raw[k]),metadata[k].sha256);assert.equal(F.targetFor(code,k),metadata[k].url);assert.ok(metadata[k].receivedAt<started);}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-financial-'));
process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
const day=t=>new Date(t+28800000).toISOString().slice(0,10),same=metadata.quarter.receivedAt;
const evalData=(x,now=same,d=day(now),id=code)=>{const r=D.fundamentalEvidence(x,{code:id,day:d,now});assert(!r.calibrationCertified&&!r.canTrade&&!r.canNotify);return {score:r.score,knownAt:r.knownAt,nInputs:r.inputs.length,nRules:r.rules.length,missing:r.missing};};
function cold(roots){
 const prog=`const r=require('./src/core/decision-evidence'),o=JSON.parse(process.argv[1]),now=Date.now(),day=new Date(now+28800000).toISOString().slice(0,10);
 const x=r.createDecisionFinancialReader(o).read(['000837'],{now});const y=r.fundamentalEvidence(x.byCode['000837'],{code:'000837',day,now});
 console.log(JSON.stringify({score:y.score,has:!!x.byCode['000837'],why:x.missingByCode['000837']??null,knownAt:y.knownAt}));`;
 const r=spawnSync(process.execPath,['-e',prog,JSON.stringify(roots)],{encoding:'utf8',timeout:10000});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}
(async()=>{
 let t=metadata.period.started;const visited=[];
 const x=await F.fetchPublicStockFinancials({symbol:code},{now:()=>t,requestJson:async url=>{
  const k=visited.length?'quarter':'period';visited.push(k);assert.equal(url,metadata[k].url);t=metadata[k].receivedAt;return {status:200,raw:raw[k]};
 }});
 assert.deepEqual(visited,['period','quarter']);assert.deepEqual(x.errors,[]);assert.equal(x.rawEvidence.length,2);
 const {rawEvidence,...financials}=x;
 for(const k of visited){assert.equal(x.datasets[k].records.length,12);assert.equal(x.datasets[k].rawHash,metadata[k].sha256);}
 const obs={day:day(t),code,now:t},score=D.fundamentalEvidence(financials,obs),selection=D.financialSelectionEvidence(financials,obs).financialReview;
 assert.equal(score.score,100);assert.equal(score.knownAt,t);assert.equal(score.rules.length,4);assert(score.rules.every(r=>r.pass));
 assert(!selection.canTrade&&!selection.canNotify&&!selection.changesOriginalGates&&!selection.changesSelectionScore&&!selection.productionWeightsChanged&&selection.requiresReview);
 const expected={'roePct':1.4,'roePriorYearPct':.98,'earningsGrowthPct':593.55,'revenueGrowthPct':8.43};
 for(const i of score.inputs){
  assert.equal(Math.round(i.value*100),Math.round(expected[i.field]*100));
  const src=metadata[i.periodKind];
  assert(i.evidenceId.startsWith(src.sha256));assert.equal(i.recordedAt,src.receivedAt);
 }
 report.measurements={reportDate:score.reportDate,day:obs.day,knownAt:t,nPeriod:x.datasets.period.records.length,nQuarter:x.datasets.quarter.records.length,
  sourceInputs:score.inputs.map(v=>({field:v.field,kind:v.periodKind,period:v.reportDate,date:v.publicationDate,update:v.updatedDate,value:v.value,unit:v.unit,knownAt:v.availableAt})),
  score:score.score,tests:score.rules,certified:score.calibrationCertified,health:{status:selection.status,requiresReview:selection.requiresReview,coverage:selection.coverage,
    disclosures:selection.disclosureCoverage,valuation:selection.valuationCoverage,risks:selection.risks.map(r=>r.id??r.label),missingCount:selection.missing.length,canTrade:selection.canTrade,canNotify:selection.canNotify}};
 const periodAt=metadata.period.receivedAt;
 for(const [id,now]of Object.entries({eventDayClose:Date.parse('2026-12-22T15:00:01+08:00'),day25Close:Date.parse('2026-12-25T15:00:01+08:00'),prePeriod:periodAt-1,period:periodAt,preQuarter:t-1,both:t,stalePeriod:Date.parse('2027-05-10T12:00:00+08:00')})){
  const a=evalData(financials,now);assert.equal(a.score,id==='both'?100:null);
  report.timing[id]={now,...a};
 }
 for(const [id,make]of Object.entries({quarterAnchor:x=>x.datasets.quarter.periodRawHash='1'.repeat(64),missingQuarter:x=>delete x.datasets.quarter,sourceConflict:x=>x.sourceConflict=true,withdrawn:x=>x.withdrawn=true,foreign:x=>x.symbol='000586',staleAnchor:x=>x.datasets.quarter.records.at(-1).publicationDate='2026-10-31',missingRoe:x=>x.datasets.period.records.at(-1).values.ROEJQ=null})){
  const copy=structuredClone(financials);make(copy);const a=evalData(copy);assert.equal(a.score,null);report.faults[id]=a;
 }
 const badRaw={};for(const [id,fn]of Object.entries({wrongCode:r=>r.SECURITY_CODE='000586',currency:r=>r.CURRENCY='USD',publication:r=>r.NOTICE_DATE='2026-10-29',future:r=>r.UPDATE_DATE='2027-01-02',conflict:r=>r.sourceConflict=true})){
  const rows=JSON.parse(raw.quarter);fn(rows.result.data[0]);let failure;
  try{F.parseFinancials(JSON.stringify(rows),{symbol:code,kind:'quarter',receivedAt:t,period:x.datasets.period});}catch(e){failure=e.message;}
  assert(failure);badRaw[id]=failure;
 }
 report.invalidRaw=badRaw;
 const observationRoot=path.join(tmp,'observations'),evidenceRoot=path.join(tmp,'evidence'),roots={observationRoot,evidenceRoot};
 const refs=rawEvidence.map(e=>{const ref=S.archiveRawEvidence(observationRoot,e),again=S.archiveRawEvidence(observationRoot,e);assert.equal(again.reused,true);return{...ref,source:e.source,receivedAt:e.receivedAt,url:e.url};});
 const decisionAt=Date.now(),bundle={symbol:code,provider:'eastmoney',priceBasis:'unadjusted',decisionAt,observationHash:hash(financials),marketContext:{financials},sourceRefs:refs,trigger:'offline-financial-verification'};
 const a=A.freezeResearchEvidenceBundle(evidenceRoot,bundle),repeat=A.freezeResearchEvidenceBundle(evidenceRoot,bundle);
 assert(!a.reused&&repeat.reused&&a.hash===repeat.hash&&a.recordedAt>=decisionAt);
 const reader=D.createDecisionFinancialReader({...roots,ttlMs:0});
 const get=at=>reader.read([code],{now:at}).byCode[code];
 assert.equal(get(a.recordedAt-1),undefined);assert.equal(evalData(get(a.recordedAt),a.recordedAt).score,100);
 const first=cold(roots);assert.equal(first.score,100);assert.equal(first.knownAt,t);
 const priceOnly=A.freezeResearchEvidenceBundle(evidenceRoot,{...bundle,decisionAt:Date.now(),marketContext:null,trigger:'offline-control-no-new-financials'});
 assert.equal(A.readResearchFinancialEvidenceBundle(evidenceRoot,{symbol:code,provider:'eastmoney'}).hash,a.hash);
 const second=cold(roots);assert.deepEqual(first,second);
 const rawFile=path.join(observationRoot,'source-responses',metadata.quarter.sha256+'.json'),corrupt=Buffer.from(raw.quarter);corrupt[2]^=1;
 fs.writeFileSync(rawFile,corrupt);const third=cold(roots);assert(!third.has&&third.score===null);assert.equal(H(rawFile),sha(corrupt));
 fs.writeFileSync(rawFile,raw.quarter);const restored=cold(roots);assert.deepEqual(restored,first);
 const conflict=structuredClone(bundle);conflict.decisionAt=Date.now();conflict.marketContext.financials.datasets.period.records.at(-1).values.ROEJQ=-1;
 const conflictReceipt=A.freezeResearchEvidenceBundle(evidenceRoot,conflict);const refuse=cold(roots);assert(!refuse.has&&refuse.score===null);
 report.offlineArchive={start:started,actualDecisionAt:decisionAt,recordedAt:a.recordedAt,hash:a.hash,firstRevision:a.revision,repeatReused:repeat.reused,laterBundleWithoutFinancials:priceOnly.revision,
  original:first,noFinancialOverride:second,corruptFile:third,restored,fieldMutation:refuse,mutationRevision:conflictReceipt.revision,preReceiptVisible:false};
 report.limits='Real receipts from 27 Dec, new temporary archive only. No backfill, no live knowledge and no qualifying paired model output. Directory dates were never treated as local observation times.';
 fs.writeFileSync(path.join(O,'financial-reader.json'),JSON.stringify(report,null,2)+'\n');console.log(report.measurements.health,report.offlineArchive);
})().catch(e=>{console.error(e);process.exitCode=1;});
