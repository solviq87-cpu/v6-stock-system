'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {preEventComparison,eventRegimeOverlay}=require('../src/core/event-prewindow-research');
function fixture(){
 const dates=[];for(let t=Date.parse('2026-07-01');dates.length<65;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 const close=d=>Date.parse(d+'T15:00:00+08:00');
 const publishedAt=Date.parse(dates[60]+'T08:00:00+08:00');
 const event={symbol:'600001',source:'issuer',publishedAt,firstKnownAt:publishedAt+1000,recordedAt:publishedAt+2000};
 const stock=new Map(dates.map((date,i)=>[date,{code:event.symbol,date,source:'historical-stock',open:100,close:100+i/10,knownAt:close(date)+1000,priceBasis:'unadjusted',corporateAction:false}]));
 const index=new Map(dates.map((date,i)=>[date,{date,source:'historical-index',open:100,close:100+i/20,knownAt:close(date)+1000,receivedAt:close(date)+2000}]));
 const args={event,dates,horizon:5,stockSource:'historical-stock',indexSource:'historical-index',calendarHash:'a'.repeat(64),calendarKnownAt:Date.parse('2026-06-01'),asOf:close(dates.at(-1))+5000,readStock:d=>stock.get(d),readIndex:d=>index.get(d)};
 return {args,stock,index,prior:dates[59],post:dates[60]};
}
const noPre=x=>{const r=preEventComparison(x.args);assert.equal(r.status,'unknown');assert.equal(r.placeboGrossExcessPct,null);assert.equal(r.canTrade,false);};
const noLong=x=>{const r=eventRegimeOverlay(x.args);assert.equal(r.longContext.status,'unknown');assert.equal(r.longContext.returnPct,null);assert.equal(r.canNotify,false);};
test('valid original windows remain descriptive and non-executable',()=>{const {args}=fixture();const r=preEventComparison(args),q=eventRegimeOverlay(args);assert.equal(r.status,'descriptive-unverified');assert.equal(r.estimationDates.length,20);assert.equal(r.placeboDates.length,5);assert.equal(q.status,'observed-unverified');assert.equal(q.longContext.status,'observed-unverified');assert.equal(q.shortReaction.status,'two-sessions-observed');assert.equal(r.causalInferenceVerified,false);assert.equal(q.productionRegimeChanged,false);});
test('explicitly retracted or conflicting event cannot support either research path',()=>{for(const flags of [{retracted:true},{sourceConflict:true},{evidenceStatus:'conflict'},{synthetic:true},{status:'withdrawn'}]){const x=fixture();Object.assign(x.args.event,flags);noPre(x);noLong(x);}});
test('suspended, conflicted, or synthetic stock cannot be admitted into pre-event comparison',()=>{for(const flags of [{suspended:true},{tradable:false},{sourceConflict:true},{sampleSet:'synthetic'},{evidenceStatus:'conflict'}]){const x=fixture();Object.assign(x.stock.get(x.prior),flags);noPre(x);}});
test('index conflict invalidates the pre-event study and long index context',()=>{const x=fixture();x.index.get(x.prior).sourceConflict=true;noPre(x);noLong(x);});
test('post-event conflicting index is not described as a matured reaction',()=>{const x=fixture();x.index.get(x.post).retracted=true;assert.equal(eventRegimeOverlay(x.args).shortReaction.status,'unknown');});
test('explicitly late stock receipt cannot be hidden by earlier knownAt',()=>{const x=fixture();x.stock.get(x.prior).receivedAt=x.args.event.publishedAt;noPre(x);});
test('declared receipt before stock knownAt is invalid',()=>{const x=fixture();const b=x.stock.get(x.prior);b.receivedAt=b.knownAt-1;noPre(x);});
test('a sparse calendar cannot silently omit a required observation date',()=>{const x=fixture();delete x.args.dates[0];noPre(x);noLong(x);});
test('untrusted synthetic source names cannot substitute for historical observations',()=>{const x=fixture();x.args.stockSource='fixture-stock';for(const b of x.stock.values())b.source=x.args.stockSource;noPre(x);const y=fixture();y.args.indexSource='mock-index';for(const b of y.index.values())b.source=y.args.indexSource;noPre(y);noLong(y);});
