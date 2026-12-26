'use strict';
// Post-hoc price arithmetic only. An anchor is not a frozen strategy signal.
// The ingestion clock is today's actual read time, never a backdated receipt.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const {appendEvent,readEvents,digest}=require('../src/core/research-workspace-store');
const {reviewOriginalPriceWindow}=require('../src/core/daily-pick-review');
const {horizons}=require('../src/core/pick-review-horizons');
const bytes=fs.readFileSync(process.argv[2]),history=JSON.parse(bytes).history;
const inputHash=createHash('sha256').update(bytes).digest('hex');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'review-price-'));
try{
 const receivedAt=Date.now(),provider=history.provider;
 assert.equal(history.source,'imported');
 for(const {symbol,bars} of history.stocks){
  assert(bars.every(b=>b.priceBasis==='unadjusted'&&b.knownAt==null&&b.corporateAction==null));
  appendEvent(root,'analysis',{symbol,provider,asOf:receivedAt,observationHash:digest(bars),priceBasis:'unadjusted',
   bars:bars.map(b=>({...b,knownAt:receivedAt}))},{requestId:'price-window-'+symbol,now:receivedAt});
 }
 const events=readEvents(root),samples=[];
 assert.equal(events.length,history.stocks.length);
 for(const {symbol,bars} of history.stocks){
  const dates=bars.map(b=>b.date);
  const calendar=readResearchCalendar({symbol,asOf:receivedAt});
  assert.equal(calendar.status,'available');
  assert.deepEqual(dates,calendar.tradeDates.filter(d=>d>=dates[0]&&d<=dates.at(-1)));
  const samplesByDays={},archive=events.find(e=>e.data.symbol===symbol);
  for(const days of horizons){
   const checks=[];
   for(let i=0;i+days<bars.length;i++){
    const anchor=bars[i],last=bars[i+days];
    const pick={code:symbol,price:anchor.close,source:provider,priceBasis:'unadjusted'};
    const w=reviewOriginalPriceWindow(pick,dates.slice(i+1),days,[archive],receivedAt,true);
    assert.equal(w.target,last.date);
    assert.equal(w.status,'corporate-action-unknown');
    assert.equal(w.changePct,null);assert.equal(w.netReturn,null);
    assert.equal(w.ohlc.close,last.close);
    assert.equal(w.corporateActionUnknownDates.length,days);
    assert(Math.abs(w.rawChangePct-100*(last.close-anchor.close)/anchor.close)<1e-9);
    checks.push([anchor.date,anchor.close,last.date,last.close,w.rawChangePct]);
   }
   samplesByDays[days]={rows:checks.length,flat:checks.filter(x=>x[4]===0).length,
    last:checks.at(-1),digest:digest(checks)};
  }
  samples.push({symbol,bars:bars.length,from:dates[0],to:dates.at(-1),historyHash:archive.data.observationHash,samplesByDays});
 }
 const report={inputHash,provider,receivedAt,samples,attributedReturns:0,
  scope:'Unadjusted price windows, no contemporary signal or corporate action proof. Offline temporary research journal only.'};
 fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
}finally{fs.rmSync(root,{recursive:true,force:true});}
