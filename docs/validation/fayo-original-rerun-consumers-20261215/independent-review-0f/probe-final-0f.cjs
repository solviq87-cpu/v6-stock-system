'use strict';
// Independent, read-only audit. Uses only synthetic local originals.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const root='/workspace/rerun-consumers';
const {auditQuoteSsot,normalizeQuoteAtMs}=require(root+'/V6_BO/src/core/quote-ssot-audit');
const {createOriginalMarketConsumers:factory}=require(root+'/V6_BO/src/core/dtl-original-market-consumers');
const {assessDtlDataReceiptReadiness:assess}=require(root+'/V6_BO/src/core/dtl-data-receipt-readiness');
const results=[],at=Date.parse('2026-12-15T10:30:00+08:00');
const add=(name,actual,expected)=>results.push({name,actual,expected,pass:JSON.stringify(actual)===JSON.stringify(expected)});
const row=(patch={})=>({code:'600000',price:10,quoteAt:at,quoteSource:'declared-source',priceBasis:'unadjusted',...patch});
const status=(a,b)=>auditQuoteSsot([{view:'card',rows:[a]},{view:'detail',rows:[b]}]).rows[0].status;
add('same basis/price/clock positive control',status(row(),row()),'consistent');
add('same instant price conflict positive control',status(row(),row({price:11})),'conflict');
add('different instant same basis positive control',status(row(),row({quoteAt:at+1})),'time-skew');
add('known basis mismatch with price difference existing negative control',status(row(),row({price:11,priceBasis:'qfq'})),'unknown');
add('qfq differs even when price equal',status(row(),row({priceBasis:'qfq'})),'unknown');
add('hfq differs even when price equal',status(row(),row({priceBasis:'hfq'})),'unknown');
add('explicit invalid basis cannot be consistent',status(row(),row({priceBasis:'not-a-basis'})),'unknown');
add('impossible ISO date cannot normalize to another actual day',normalizeQuoteAtMs('2026-02-30T10:30:00+08:00'),null);
const asOf=Date.parse('2026-12-13T16:00:00+08:00'),days=['2026-12-01','2026-12-02','2026-12-03'];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audit-extreme-original-'));
try{
 const data={schemaVersion:1,mode:'v6-dtl-close-market-research-evidence',researchOnly:true,canTrade:false,calendar:days,
  qs:{extremeThresholds:{broadDeclineMaxAdvShare:.2,panicMinLimitDownShare:.1,limitDownCrowdingMinShare:.1,broadRallyMinAdvShare:.8,limitUpCrowdingMinShare:.1}},
  snapshots:days.map(tradeDate=>({tradeDate,source:'declared-source',licenseScope:'research',snapshotScope:'close',receiptHash:'a'.repeat(64),universeBasis:'same',indexId:'index',knownAt:Date.parse(tradeDate+'T16:00:00+08:00'),recordedAt:Date.parse(tradeDate+'T16:05:00+08:00'),advancers:50,decliners:50,flat:0,universeCount:100,limitUp:0,limitDown:0,turnoverAmount:100,turnoverUnit:'CNY',turnoverScope:'same'}))};
 function consume(d){
  const file=path.join(dir,'original.json'),bytes=Buffer.from(JSON.stringify(d));fs.writeFileSync(file,bytes,{mode:0o600});
  const original={source:'DAT',datasetId:'dataset',receiptHash:'b'.repeat(64),knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:days[0],coverageEnd:days[2],denominator:3,observedCount:3,originalEvidenceFile:file,originalFileSha256:crypto.createHash('sha256').update(bytes).digest('hex'),rows:days.map(date=>({date,limitUp:0,limitDown:0,advancers:50,decliners:50,turnover:100}))};
  const evidence={'extreme-session-coverage':original},r=assess({evidence,asOf}).rows.find(r=>r.key==='extreme-session-coverage');
  if(r.status!=='ready-to-consume')throw Error('audit fixture is not ready');
  return factory({evidence,asOf})['extreme-session-coverage'].consume({row:r,researchOnly:true,canTrade:false}).ok;
 }
 add('matching extreme raw original positive control',consume(data),true);
 const absent=structuredClone(data);for(const r of absent.snapshots){delete r.turnoverAmount;delete r.turnoverUnit;delete r.turnoverScope;}
 add('raw missing turnover cannot support ready receipt declaring turnover',consume(absent),false);
 const conflict=structuredClone(data);for(const r of conflict.snapshots){r.advancers=70;r.decliners=30;r.turnoverAmount=200;}
 add('different raw extreme facts cannot support old receipt rows',consume(conflict),false);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
const out={head:require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),scope:'Original74.d/51.a and 11.a/12.a/13.a/80.p prerequisites; synthetic local read-only probes',results,pass:results.filter(r=>r.pass).length,fail:results.filter(r=>!r.pass).length,sourceModified:false,productionOperations:0,formalAcceptanceRegistered:false};
fs.writeFileSync('/workspace/recovery-evidence/a-final-review/probe-final-0f-result.json',JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(out,null,2));process.exitCode=out.fail?1:0;
