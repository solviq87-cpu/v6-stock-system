'use strict';
// This audit injects controls directly into the research API. It is not proof that production supplied a bad notice.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const P=p.join(process.env.FAYO_PRIVATE,'relay'),R=p.resolve(process.argv[2]),T=p.resolve(process.argv[3]),O=__dirname;
const get=f=>JSON.parse(fs.readFileSync(f)),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f));
const load=root=>{const req=require('node:module').createRequire(p.join(root,'V6_BO/server.js'));return [req('./src/core/overnight-gap-risk-evaluation'),req('./src/core/auction-source-rows')]};
const [A,U]=load(R),[B,V]=load(T),index=get(p.join(O,'inputs.json'));
const orig=get(p.join(O,'stages.json')),updated=get(p.join(O,'stages-patched.json'));
a.deepEqual(orig.receipts,updated.receipts);a.deepEqual(orig.tapeStatus,updated.tapeStatus);
for(const name of ['summary','exact','post'])a.deepEqual(orig.controls[name],updated.controls[name]);
const fixes=orig.controls.source.filter((r,i)=>r.level!==updated.controls.source[i].level).map(r=>r.name);
a.deepEqual(fixes,['wrongObservationDay','differentMarket','futureSourceAt']);
const directory=p.join(P,'603360-directory.raw'),pdf=p.join(P,'603360-1225737099.pdf');
a.equal(H(directory),index.receipts.issuerDirectory.sha256);a.equal(H(pdf),index.receipts.issuerNotice.sha256);
const d=get(directory).announcements.find(a=>a.announcementId==='1225737099'),actual=Date.parse(index.receipts.issuerNotice.receivedAt);
const evidence={secCode:d.secCode,id:d.announcementId,source:'cninfo',publishedAt:d.announcementTime,receivedAt:actual,knownAt:actual};a.equal(d.secCode,'603360');
const day='2026-12-23',now=Date.parse(day+'T09:25:13+08:00');
const rec=get(p.join(P,'bars.json'))[d.secCode][day],preClose=rec.p/100,open=rec.o/100;
const input={code:d.secCode,phase:'auction-0925',tradeDate:day,prevClose:preClose,openGapUnit:'percent',openGapPct:100*(open/preClose-1),asOf:now,knownAt:now};
const quote={code:d.secCode,tradeDate:day,priceBasis:'unadjusted',quoteSource:'tencent',open,price:open,preClose,amount:open*10000,volume:10000,quoteAt:now-5000,receivedAt:now-1200};
const [accepted]=U.auctionSourceRows([quote],3,now);a.deepEqual(V.auctionSourceRows([quote],3,now),[accepted]);
const valid={...evidence,receivedAt:now-100000,knownAt:now-99000};
function observe(engine,z,params=input,row=accepted){
 const res=engine.evaluateOvernightGapRisk({...params,auctionEvidence:row,announcements:z?[z]:[]});
 a.equal(res.canTrade,false);a.equal(res.canNotify,false);a.equal(res.probability,null);
 return {status:res.status,level:res.level,notices:res.evidence?.announcements?.length??0,why:res.reason,upgrade:engine.gateOpportunity(92,res).allowOpportunityUpgrade};
}
const cases=[];
function trial(name,row,want,params,source){
 const before=observe(A,row,params,source),after=observe(B,row,params,source);
 a.equal(after.status==='evaluated',want,name);
 if(want)a.deepEqual(before,after);
 cases.push({name,before,after});
}
trial('noNotice',null,true);
trial('realLaterReceipt',evidence,false);
trial('onlyMoveClaimedKnownTime',{...evidence,knownAt:d.announcementTime},false);
trial('hypotheticalTimelySameIssuer',valid,true);
trial('hypotheticalGeneralNotice',{...valid,secCode:undefined},true);
trial('futureWithdrawal',{...valid,withdrawnAt:now+100},true);
for(const [tag,change] of Object.entries({anotherCode:{code:'600000'},anotherSymbol:{symbol:'000837'},anotherIssuer:{secCode:'600719'},wrongList:{securities:['600000']},filedLate:{recordedAt:actual},receivedLate:{receivedAt:actual},knownSinceLater:{firstKnownAt:actual},availableLater:{availableAt:actual},noIdentifier:{id:' '},voided:{withdrawn:true},retracted:{retractedAt:now-1},superseded:{status:'superseded'}}))
 trial(tag,{...valid,...change},false);
const a1=get(p.join(R,'docs/validation/fayo-1149-opening180.json')).before;
const src=U.auctionSourceRows(a1.results,3,a1.end).find(r=>r.code==='600719');
const p1={...input,code:src.code,tradeDate:a1.day,asOf:a1.end,knownAt:a1.end,openGapPct:(src.open/src.preClose-1)*100,prevClose:src.preClose};
trial('realOtherIssuerAfterClock',evidence,false,p1,src);
trial('otherIssuerSameClockControl',{...evidence,publishedAt:a1.end-1e5,knownAt:a1.end-1e4,receivedAt:a1.end-1e4},false,p1,src);
const report={pin:index.pin,patch:H(p.join(O,'risk-clock.patch')),stageBefore:H(p.join(O,'stages.json')),stageAfter:H(p.join(O,'stages-patched.json')),quoteCasesChanged:fixes,noticeControls:cases,changed:cases.filter(x=>x.before.status!==x.after.status).length,legacyClockRejectedBoth:cases.filter(x=>x.before.status===x.after.status&&x.before.status==='insufficient-data').length,actualNotice:{id:evidence.id,sourceHash:H(pdf),metadataDay:'2026-12-22',actualSeen:index.receipts.issuerNotice.receivedAt},manualClaimScope:'Real notice, real opening/previous prices. The 12/23 auction clock and turnover are controls, not an original observation. Actual receipt always too late. Wrong identifiers, tampered times, withdrawals and market-wide notices are separate controls. 600719 uses a real 12/21 09:25 receipt. The direct announcement path does not assert that production supplied any notice.'};
fs.writeFileSync(p.join(O,'notice.json'),JSON.stringify(report,null,2)+'\n');console.log(cases.length,report.changed,report.legacyClockRejectedBoth,fixes);
