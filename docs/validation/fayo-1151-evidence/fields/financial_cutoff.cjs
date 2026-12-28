#!/usr/bin/env node
'use strict';
// #168 STR08. Isolated, entirely invented issuer inputs. Run with Node 22 from V6_BO.
// Keep supplier date and raw bytes internally consistent. Alter a single explicit
// first-available timestamp, withdrawal, or error condition per trial.
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const fs=require('node:fs'),crypto=require('node:crypto');
const core=name=>require(path.resolve('src/core',name));
const {parseFinancials}=core('public-stock-financials');
const {archiveRawEvidence}=core('stock-observation-research');
const {freezeResearchEvidenceBundle}=core('research-evidence-bundle');
const {createDecisionFinancialReader,fundamentalEvidence}=core('decision-evidence');
const {commandConditionContext}=core('command-selection-view');
const symbol='600000',receivedAt=Date.now()-10,future=receivedAt+86400000;
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function record(date,roe) {
  return {SECURITY_CODE:symbol,SECUCODE:symbol+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
    NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',
    ROEJQ:roe,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10};
}
function trial(target,extra) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-str08-'));
  const evidenceRoot=path.join(root,'evidence'),observationRoot=path.join(root,'archive');
  const datasets={},sourceRefs=[];
  try {
    for(const kind of ['period','quarter']) {
      const rows=[record('2026-09-30',12)];
      if(kind==='period')rows.unshift(record('2025-09-30',10));
      const response={success:true,result:{data:rows}};
      const slots={envelope:response,result:response.result,record:rows.at(-1)};
      if(target.startsWith(kind+'.')&&Object.hasOwn(slots,target.split('.')[1]))Object.assign(slots[target.split('.')[1]],extra);
      const raw=Buffer.from(JSON.stringify(response));
      try{datasets[kind]=parseFinancials(raw,{symbol,kind,receivedAt,period:datasets.period});}
      catch(err){return {rejectedAt:'parser'};}
      const ref=archiveRawEvidence(observationRoot,{encoding:'base64',data:raw.toString('base64'),
        sha256:digest(raw),byteLength:raw.length});
      sourceRefs.push({...ref,source:'eastmoney-financials',url:null,receivedAt});
    }
    const financials={symbol,source:'eastmoney-financials',datasets};
    const inputs={financials,period:datasets.period,'period.row':datasets.period.records.at(-1),
      quarter:datasets.quarter,'quarter.row':datasets.quarter.records.at(-1),ref:sourceRefs[0]};
    if(Object.hasOwn(inputs,target))Object.assign(inputs[target],extra);
    try{freezeResearchEvidenceBundle(evidenceRoot,{symbol,provider:'eastmoney',priceBasis:'unadjusted',decisionAt:receivedAt,
      observationHash:'c'.repeat(64),history:null,marketContext:{financials},stockStatus:null,sectorContext:null,
      sourceRefs,trigger:'isolated-first-known-time-check'});}
    catch(err){return {rejectedAt:'freeze'};}
    const now=Date.now(),day=new Date(now+28800000).toISOString().slice(0,10);
    const {read}=createDecisionFinancialReader({evidenceRoot,observationRoot,clock:()=>now});
    const data=read([symbol],{now}).byCode[symbol];
    if(!data)return {rejectedAt:'read'};
    const evidence=fundamentalEvidence(data,{code:symbol,day,now});
    const command=commandConditionContext({candidatePool:[{code:symbol}]},{now,day,
      financials:(codes,cutoff)=>read(codes,{now:cutoff})});
    const roe=command.byCode[symbol]?.roePct;
    return {score:evidence.value,knownAt:evidence.knownAt,roe:roe?.value,roeAt:roe?.knownAt};
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
const raw=['period.envelope','period.result','period.record','quarter.envelope','quarter.result','quarter.record'];
const controls=[['period.record',{}],...raw.map(target=>[target,{firstKnownAt:receivedAt,revoked:false}])];
for(const [target,extra] of controls)assert.deepEqual(trial(target,extra),
  {score:100,knownAt:receivedAt,roe:12,roeAt:receivedAt},target);
const mutations={firstKnownAt:{firstKnownAt:future},knownAt:{knownAt:future},publishedAt:{publishedAt:future},
  receivedAt:{receivedAt:future},capturedAt:{capturedAt:future},revisedAt:{revisedAt:future},
  withdrawn:{withdrawn:true},revoked:{revoked:true},partial:{partial:true},
  status:{status:'withdrawn'},quality:{quality:{revoked:true}},feed:{feed:{status:'withdrawn'}},
  feedClock:{feed:{firstKnownAt:future}},qualityClock:{quality:{revisedAt:future}}};
const results=[],leaks=[];
function denied(target,label,extra){
  const got=trial(target,extra),failed=!got.rejectedAt&&[got.score,got.roe].some(v=>v!=null);
  results.push({target,label,rejectedAt:got.rejectedAt||'consumption'});
  if(failed)leaks.push({target,label,score:got.score,roe:got.roe,
    datedAtReceipt:got.knownAt===receivedAt&&got.roeAt===receivedAt});
}
for(const target of raw)for(const [key,extra] of Object.entries(mutations))denied(target,key,extra);
for(const target of ['financials','period','period.row','quarter','quarter.row','ref'])denied(target,'firstKnownAt',{firstKnownAt:future});
denied('period.record','noticeDate',{NOTICE_DATE:'2099-12-31'});
denied('period.record','updateDate',{UPDATE_DATE:'2099-12-31'});
denied('quarter.record','noticeDate',{NOTICE_DATE:'2099-12-31'});
denied('quarter.record','updateDate',{UPDATE_DATE:'2099-12-31'});
console.log(JSON.stringify({simulatedInput:true,positive:controls.length,negative:results.length,
  rejectedAt:Object.fromEntries(['parser','freeze','read','consumption'].map(k=>[k,results.filter(r=>r.rejectedAt===k).length])),
  propagated:leaks.length,leaks},null,2));
if(leaks.length)process.exitCode=1;
