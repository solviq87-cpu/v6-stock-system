'use strict';
// All paired forecasts are controlled inputs using the repository fixture's 80/50.
// No measured predictor uplift is inferred. Real prices, original provenance and the controls remain separate.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),cr=require('node:module').createRequire;
const here=cr(path.resolve('server.js')),there=cr(path.resolve(process.argv[2],'server.js')),core='./src/core/';
const consumer='factor-shadow-evolution.js',helper='data-kind-paired-evidence.js',H=here(core+helper);
const a=here(core+consumer).projectDataKindContribution,b=there(core+consumer).projectDataKindContribution;
const get=f=>JSON.parse(fs.readFileSync(f)),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=f=>hash(fs.readFileSync(f)),sig=o=>hash(JSON.stringify(o)),at=(d,t='16:00:00')=>Date.parse(d+'T'+t+'+08:00');
const S=require('./source-window.json'),asOf=Date.parse(S.asOf),k=S.knowledge.anchor;
const origTest='tests/dtl-original-data-kind-pairs.test.js',prefix=path.resolve(process.env.FAYO_PRIVATE,'fields'),web=process.env.BUSINESS_WEB;
const report={pin:S.pin,runAt:new Date().toISOString(),review:S.asOf,testSource:sha(origTest),pairedProbabilities:'ALL CONTROL ONLY: 80% with, 50% without. Unknown QS. No frozen forecasts. No cost evidence.',code:{},synthetic:[],anchored:[],earnedPairs:0};
for(const f of [core+helper,core+consumer,core+'research-calendar-source.js','config/research-calendar-2026.json','config/research-calendar-2027.json']){
 const original=sha(f),proposal=sha(path.resolve(process.argv[2],f));report.code[f]={original,proposal};
 if(![core+consumer,core+helper].includes(f))assert.equal(original,proposal);
}
function arm(dataKind,signalDate,targetDate,horizonDays,custom={}){
 const known=at(signalDate),symbol=custom.symbol??'600000';
 const e={funds:{unit:'CNY',scope:'stock',net:0},
  sector:{classificationVersion:'v1',members:[symbol],membersKnownAt:known,membersEffectiveAt:known,sectorId:'group',count:1},
  news:{publishedAt:known,eventId:'ID',contentHash:sig('text')},
  fundamental:{publishedAt:known,reportPeriod:'2026-06-30',filingId:'ID',contentHash:sig('report')},
  knowledge:{recordId:sig('record'),validUntil:known+86400000,snapshotHash:sig('snapshot')}};
 const basis={dataKind,scope:'with-vs-without-data-kind',source:custom.source??'provider',cohortFingerprint:sig(['controlled',symbol]),costFingerprint:sig('event-only'),windowFingerprint:sig([signalDate,targetDate]),horizonDays};
 const quality={withPct:80,withoutPct:50,observed:custom.observed??true,targetHash:custom.targetHash??sig('control-target'),modelHash:sig('control-model'),commonInputHash:sig('control-inputs')};
 const p={pairId:'s1',symbol,signalDate,targetDate,cutoff:custom.cutoff??(known+500),outcomeKnownAt:custom.outcomeKnownAt??at(targetDate),withValuePct:H.qualityPct(80,quality.observed),withoutValuePct:H.qualityPct(50,quality.observed),quality};
 if(e[dataKind])p.evidence={...e[dataKind],source:basis.source,symbol,tradeDate:signalDate,knownAt:known,recordedAt:known,revision:1,sourceHash:sig('receipt'),...custom.evidence};
 if(custom.change)custom.change(p);
 p.receiptHash=H.pairedReceipt(basis,p);
 if(custom.tamper)p.withValuePct--;
 return {...basis,pairs:[p]};
}
function project(consumer,x){
 const out=consumer({arms:[x],asOf});
 for(const k of ['productionWeightsChanged','autoPromotion','contributionVerified','canTrade'])assert.equal(out[k],false);
 const y=out.results[0];assert.equal(y.verdict,'unknown');return y;
}
const wb='../docs/validation/fayo-wb122-real-market-input-20261225.json',dates=get(wb).tradeDates;
assert.equal(sha(wb),require('./action-decay.json').wb122);
function control(label,x,old,now,bucket=report.synthetic){
 const bef=project(a,x),aft=project(b,x),p=x.pairs[0];
 assert.equal(bef.pairedSamples,old,label+' original '+x.dataKind);assert.equal(aft.pairedSamples,now,label+' proposal '+x.dataKind);
 if(old===now)assert.deepEqual(aft,bef);
 const result={label,id:bef.originalCondition,days:x.horizonDays,signal:p.signalDate,target:p.targetDate,before:bef.pairedSamples,after:aft.pairedSamples};
 if(bucket===report.anchored)Object.assign(result,{cutoff:p.cutoff,recordedAt:p.evidence.recordedAt,observed:p.quality.observed,outcomeKnownAt:p.outcomeKnownAt,beforeQualityDelta:bef.meanPairedDifferencePct,afterQualityDelta:aft.meanPairedDifferencePct,packetHash:p.receiptHash});
 bucket.push(result);
}
for(const kind of ['market-quote','technical-pattern','funds','sector','news','fundamental','knowledge']){
 for(const h of [1,3,5,10,20,60]){
  const target='2026-12-24',signal=dates[dates.indexOf(target)-h];
  control('correct',arm(kind,signal,target,h),1,1);
  if(h!==1)control('nextSessionClaimedLonger',arm(kind,'2026-12-23',target,h),1,0);
 }
 for(const [name,s,t,h,want] of [['weekendCross','12-18','12-21',1,1],['lateTarget','12-14','12-21',1,0],['saturdayTarget','12-18','12-19',1,0],['sundaySignal','12-13','12-14',1,0],['nationalHolidayTarget','09-30','10-01',1,0],['nationalHolidayCross','09-30','10-08',1,1]])
  control(name,arm(kind,'2026-'+s,'2026-'+t,h),1,want);
 for(const [name,opts] of [['unsealedValue',{tamper:true}],['futureOutcome',{outcomeKnownAt:asOf+1}],['badScore',{change:p=>p.withValuePct++}]])
  control(name,arm(kind,'2026-12-22','2026-12-23',1,opts),0,0);
 if(Object.hasOwn(H.sourceIds,kind))for(const [name,change] of [['withdrawn',p=>p.evidence.withdrawnAt=p.cutoff],['firstKnownLate',p=>p.evidence.firstKnownAt=p.cutoff+1]])
  control(name,arm(kind,'2026-12-22','2026-12-23',1,{change}),0,0);
}
const src=path.resolve(web,'review-600000.raw'),receipt=get(src+'.json'),late=get(src).result.data;
assert.equal(sha(src),receipt.sha256);assert.equal(receipt.status,200);
const start='2026-12-11',target='2026-12-14',stock=get(wb).stocks.find(x=>x.symbol===k.symbol);
const exact=[start,target].map(d=>{
 const x=stock.bars.find(r=>r.date===d),y=late.find(r=>r.day===d);
 for(const f of ['open','high','low','close','volume'])assert.equal(x[f],+y[f]);return x;
});
const anchored={symbol:k.symbol,source:'knowledge-original',cutoff:k.registered,outcomeKnownAt:Date.parse(receipt.receivedAt),observed:exact[1].close>exact[0].close,targetHash:sig([receipt.sha256,exact]),
 evidence:{knownAt:k.registered,recordedAt:k.registered,validUntil:k.expires,withdrawnAt:k.withdrawn,recordId:k.recordId,sourceHash:k.originalHash,snapshotHash:k.snapshotHash,revision:k.version}};
assert.equal(new Date(k.registered+28800000).toISOString().slice(0,10),start);
for(const h of [1,3,5,10,20,60])control('knowledgeAtRegistration',arm('knowledge',start,target,h,anchored),1,h===1?1:0,report.anchored);
for(const [label,cutoff] of [['close11',at(start,'15:10:00')],['expired',k.expires],['withdrawn',k.withdrawn]])control(label,arm('knowledge',start,target,1,{...anchored,cutoff}),0,0,report.anchored);
const pathbars=path.join(prefix,'bars.json');assert.equal(sha(pathbars),require('../increment-input.json').privateBarsSha256);
const sym='000837',d0='2026-12-22',d1='2026-12-23',bars=get(pathbars)[sym];
const actual={symbol:sym,outcomeKnownAt:bars[d1].knownAt,observed:bars[d1].close>bars[d0].close,targetHash:sig([sha(pathbars),d0,d1,sym])};
const read=(name,src,parse=true)=>{
 const f=path.resolve(prefix,name),m=src.raw[name];assert.equal(sha(f),m.sha256);assert(Date.parse(m.knownAt)<=asOf);return {...m,rows:parse?get(f):null};
};
const fund=read('flow000837.json',require('../r1973/flow-source.json')),row=fund.rows.find(v=>v.opendate===d0);
assert.equal(+row.trade,bars[d0].close);assert(Number.isFinite(+row.r0_net));
const fin=require('../r1973/fundamentals.json'),q3=read('000837-q3.pdf',fin,false),directory=read('000837-directory.json',fin),ann=directory.rows.announcements[fin.notices['q3.pdf'].index];
assert.equal(ann.announcementId,fin.notices['q3.pdf'].notice);
const lateFlow=Date.parse(fund.knownAt),lateFiling=Date.parse(q3.knownAt);assert(lateFlow>at(d0)&&lateFiling>at(d0));
control('lateUnconfirmedStockFlow',arm('funds',d0,d1,1,{...actual,source:'sina-r0-query',evidence:{net:+row.r0_net,sourceHash:fund.sha256,knownAt:lateFlow,recordedAt:lateFlow}}),0,0,report.anchored);
control('lateQ3Filing',arm('fundamental',d0,d1,1,{...actual,source:'cninfo',evidence:{publishedAt:ann.announcementTime,reportPeriod:'2026-09-30',filingId:ann.announcementId,contentHash:q3.sha256,sourceHash:directory.sha256,knownAt:lateFiling,recordedAt:lateFiling}}),0,0,report.anchored);
report.inputs={wb122:sha(wb),sourceWindow:sha(path.join(__dirname,'source-window.json')),latePrice:{symbol:k.symbol,sha256:receipt.sha256,receivedAt:receipt.receivedAt,verifiedOHLCV:2},otherStock:sym,bars:sha(pathbars),lateFlow:fund.sha256,latePDF:q3.sha256,directory:directory.sha256};
report.totals=Object.fromEntries(['synthetic','anchored'].map(n=>{const rows=report[n];return [n,{total:rows.length,acceptedBoth:rows.filter(x=>x.after&&x.before).length,correctedHorizon:rows.filter(x=>x.before&&!x.after).length,rejectedBoth:rows.filter(x=>!x.before&&!x.after).length}]}));
report.boundary=['Native knowledge journal uses 2026-11-30 analysis. A hypothetical packet at registration uses Dec 11 as knowledge-signal day. Expiry/withdrawal are later than registration and the working reader invalidates it for a later replay. The packet exercise alone does not certify source eligibility.','Late fund data are tied only to the requested stock, not a per-row issuer assertion. CNInfo publication day metadata do not prove first publication time. Both genuine receipt times miss the decision cutoff.','Former 49.a/f raw protocol unchanged. Patched comparisons use the post-outcome as-of calendar solely to validate actual session counts. No calendar or unsupported exchange stays unknown. No predictor or outcome clocks were moved.'];
fs.writeFileSync(path.resolve(__dirname,'pair-horizon.json'),JSON.stringify(report,null,2)+'\n');console.log(report.totals);
