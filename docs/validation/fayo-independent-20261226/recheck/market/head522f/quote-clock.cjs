'use strict';
// Clocks only. The historical-only flags are retained. Neither route grants trading or notification authority.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const root=p.resolve(process.argv[2]),core=root+'/V6_BO/src/core',digests={};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function bytes(file){
 const b=fs.readFileSync(p.join(root,file));digests[file]=hash(b);return b;
}
const read=name=>JSON.parse(bytes('docs/validation/fayo-1149-'+name+'.json'));
for(const k of ['quote-observation-view','refresh-cadence','market-snapshot-quote-time'])bytes('V6_BO/src/core/'+k+'.js');
const q=require(core+'/quote-observation-view.js'),{REFRESH_LAYERS}=require(core+'/refresh-cadence.js');
a.deepEqual([REFRESH_LAYERS.allMarket.producerMs,REFRESH_LAYERS.focus.producerMs,REFRESH_LAYERS.focus.maxGapMs,q.QUOTE_NOTIFY_MAX_AGE_MS],[600000,5000,10000,15000]);
const f=read('followup201'),momentum=read('momentum200'),m=read('focus-order');
const examples=[],rows=[],batches=[];
const bounds=x=>({n:x.length,min:Math.min(...x),max:Math.max(...x)});
for(const b of f.batches){
 const records=Object.values(b.points),times=[];
 a(b.live===false&&b.pushCalls===0&&b.verifiedOutcome===false);
 for(const v of records){
  a(v.quoteAt<=v.receivedAt&&v.receivedAt<=v.publishedAt&&v.publishedAt===b.at&&v.snapshotVersion===b.version);
  a(v.researchOnly&&!v.canTrade&&!v.canNotify);
  a.equal(v.availableAt,Math.max(v.publishedAt,v.matchedPrint?.knownAt||0));
  const original={...v,tradeDate:v.day,quoteSource:v.source};
  const at=t=>q.quoteObservationView(original,t),base=t=>q.baseQuoteEligibility(original,t);
  const baseCheck=base(b.at),known=base(v.availableAt);
  a(!baseCheck.canTrade&&!baseCheck.canNotify&&!known.canTrade&&!known.canNotify);
  const entry={code:v.code,version:b.version,quoteAt:v.quoteAt,receivedAt:v.receivedAt,publishedAt:b.at,knownAt:v.availableAt,
   toReceive:v.receivedAt-v.quoteAt,toPublish:b.at-v.quoteAt,toAvailability:v.availableAt-v.quoteAt,priorPrintKnownAt:v.matchedPrint?.knownAt||null,
   publishedAfter15:b.at-v.quoteAt>15000,baseObservation:baseCheck.eligible,baseScreening:baseCheck.screeningEligible,originalStatus:at(b.at).quoteStatus};
  // Clock-only control preserves quote, source, date and reception, without asking for any decision.
  const schedule={code:v.code,quoteAt:v.quoteAt,receivedAt:v.receivedAt,price:v.price,quoteSource:v.source,tradeDate:v.day,priceBasis:v.priceBasis};
  const instant=t=>q.quoteObservationView(schedule,t),initial=t=>q.baseQuoteEligibility(schedule,t);
  a(v.receivedAt-v.quoteAt<=15000);
  a.equal(instant(v.receivedAt).quoteStatus,'recent-unverified');
  a.equal(instant(v.quoteAt+15000).quoteStatus,'recent-unverified');a.equal(instant(v.quoteAt+15001).quoteStatus,'stale');
  a.equal(instant(b.at).quoteStatus,entry.publishedAfter15?'stale':'recent-unverified');
  a(initial(b.at).eligible&&initial(v.availableAt).eligible);
  const cut=Date.parse(v.day+'T11:30:00+08:00'),until=Math.min(v.quoteAt+600000,cut-1);
  const reason=until===cut-1?'outside-base-session':'base-window-expired';
  a(initial(until).eligible);a.equal(initial(until+1).missingReason,reason);entry.expiresFor=reason;
  a.equal(initial(v.receivedAt-1).missingReason,'invalid-original-clock');
  if(v.availableAt>b.at)examples.push(entry);
  rows.push(entry);times.push(entry);
 }
 batches.push({version:b.version,records:times.length,firstReceiptMs:bounds(times.map(r=>r.toReceive)),sourceToPublicationMs:bounds(times.map(r=>r.toPublish)),publishedAfter15:times.filter(r=>r.publishedAfter15).length,matchBecameAvailableAfterPublication:times.filter(r=>r.knownAt>r.publishedAt).length});
}
a.equal(rows.length,108);a.equal(examples.length,4);a.equal(rows.filter(x=>x.publishedAfter15).length,65);
const obs=momentum.pendingInputs;
a.equal(momentum.live,false);a.equal(momentum.pushCalls,0);
for(const v of obs)a(v.quoteAt<=v.receivedAt&&v.receivedAt<=momentum.replayAt&&v.missing.length===1&&v.missing[0]==='speed');
const t=m.order.example;
const pairs=t.received.slice(1).map(([start,sent,at,rx,checked,price],i)=>{
 const prior=t.received[i];a(start<=sent&&sent<=rx&&at<=rx&&rx<=checked);
 const record={code:t.code,quoteSource:t.source,quoteAt:at,receivedAt:rx,price};
 a.equal(q.quoteObservationView(record,checked).quoteStatus,'recent-unverified');
 const receiptGap=rx-prior[3],sourceGap=at-prior[2];
 return {from:i+1,to:i+2,scheduleGapMs:start-prior[0],dispatchGapMs:sent-prior[1],receiptGapMs:receiptGap,sourceGapMs:sourceGap,waitFromSourceMs:rx-at,ageAtCheckMs:checked-at,between5And10:receiptGap>=5000&&receiptGap<=10000};
});
console.log(JSON.stringify({candidate:'522f98cebfd7adff52c422fb73255dfe01823e55',ids:'MD13 MD30 MD36',digests,
 archived21:{batches,rows:rows.length,allReceivedIn15s:rows.every(r=>r.toReceive<=15000),publishedWithin15s:rows.filter(r=>!r.publishedAfter15).length,observedAtHistoricalPublication:rows.filter(r=>r.baseObservation).length,screeningFromArchive:rows.filter(r=>r.baseScreening).length,joinedLate:examples,
  pendingOnly:{n:obs.length,replayAt:momentum.replayAt,delayedAtRead:obs.filter(r=>momentum.replayAt-r.quoteAt>15000).length,missingSpeed:obs.length}},
 controlledClockChecks:{rows:rows.length,within15AtReceipt:rows.length,staleAtPublication:65,at15sPlus1Stale:rows.length,expired1msAfter10min:rows.filter(r=>r.expiresFor==='base-window-expired').length,expiredAtSessionEnd:rows.filter(r=>r.expiresFor==='outside-base-session').length,beforeReceiptRejected:rows.length},
 ticker22:{code:t.code,source:t.source,pairs},scope:'Dec 21 three selected unadjusted original snapshots at historical publication times. The 108 entries are security/point observations, not full-market loops. Clock-only controls never restore archived authority. A late print cannot make an earlier snapshot known. 164 pending entries have no price in this evidence, so only raw timing and missing speed are counted. Four actual Dec 22 observations provide three adjacent checks, not the full list.'},null,2));
