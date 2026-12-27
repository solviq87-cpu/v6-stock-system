'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteIdentity,auditQuoteCoverage,createQuoteEvidenceContext}=require('../src/core/source-coverage-audit');
const {validateRegistry}=require('../src/core/data-source-lineage');

// Registered publisher routes only; no SDK alias is treated as independent.
const base={symbol:'000001',sourceId:'eastmoney',
 originClock:'2026-12-23T09:30:00+08:00',receivedAt:'2026-12-23T09:30:01+08:00',
 firstKnownAt:'2026-12-23T09:30:01+08:00',tradingDay:'2026-12-23',batchId:'b1',
 unit:'CNY',adjust:'none',state:'observed',price:10.5};
const dispatched=[{sourceId:'eastmoney',status:'ok'}];

test('catalogue stays valid and the extension never enables a source or trading',()=>{
 const r=validateRegistry();
 assert.equal(r.canTrade,false);
 assert.equal(r.autoEnableNewProviders,false);
 assert.equal(r.underlyingProvidersVerified,0);
});

test('per-stock identity retains original clock, received clock, first-known, batch, unit and adjust',()=>{
 const id=quoteIdentity(base);
 assert.equal(id.originClock,base.originClock);
 assert.equal(id.receivedAt,base.receivedAt);
 assert.equal(id.firstKnownAt,base.firstKnownAt);
 assert.equal(id.batchId,'b1');
 assert.equal(id.unit,'CNY');
 assert.equal(id.adjust,'none');
 assert.equal(id.upstreamGroup,'eastmoney');
 assert.equal(id.upstreamKnown,true);
 assert.equal(id.imputed,false);
 assert.equal(id.verifiedIndependent,false);
 assert.equal(id.canTrade,false);
});

test('unknown denominator refuses a false-complete coverage claim',()=>{
 const r=auditQuoteCoverage({rows:[base],dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.denominatorKnown,false);
 assert.equal(r.complete,false);
 assert.equal(r.missing,null);
 assert.equal(r.reason,'UNKNOWN_DENOMINATOR');
 assert.equal(r.imputed,false);
});

test('unknown / stale / legal-close / true-zero stay explicit and are never filled with a price',()=>{
 for(const state of ['unknown','stale','legal-close','true-zero']){
  const row={...base,state};
  delete row.price;
  const id=quoteIdentity(row);
  assert.equal(id.state,state);
  assert.equal(id.price,null);
  assert.equal(id.imputed,false);
 }
 assert.equal(quoteIdentity({...base,state:'unknown',price:0}),null);
 assert.equal(quoteIdentity({...base,state:'observed',price:null}),null);
 const r=auditQuoteCoverage({denominator:1,rows:[{...base,state:'unknown',price:undefined}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.covered,0);
 assert.equal(r.missing,1);
 assert.equal(r.complete,false);
 assert.equal(r.states.unknown,1);
});

test('same-price legal dual sources corroborate instead of becoming a conflict',()=>{
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[base,{...base,sourceId:'sina'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.complete,true);
 assert.equal(r.reason,null);
 assert.equal(r.conflicts.length,0);
 assert.equal(r.crossSourceAgreements,1);
 assert.equal(r.duplicates,0);
 assert.equal(r.verifiedIndependent,undefined);
});

test('same stock and batch with a different price is a price conflict',()=>{
 const r=auditQuoteCoverage({denominator:1,rows:[base,{...base,price:11}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.reason,'SOURCE_CONFLICT');
 assert.equal(r.conflicts[0].reason,'PRICE_CONFLICT');
});

test('a real primary failure is distinguished from a primary that was never dispatched',()=>{
 const failed=auditQuoteCoverage({denominator:1,rows:[base],
  dispatchLog:[{sourceId:'eastmoney',status:'failed'}],primarySourceId:'eastmoney'});
 assert.equal(failed.primaryFailure,true);
 assert.equal(failed.undispatched,false);
 assert.equal(failed.reason,'PRIMARY_SOURCE_FAILURE');
 const absent=auditQuoteCoverage({denominator:1,rows:[base],
  dispatchLog:[],primarySourceId:'eastmoney'});
 assert.equal(absent.primaryFailure,false);
 assert.equal(absent.undispatched,true);
 assert.equal(absent.reason,'PRIMARY_NOT_DISPATCHED');
});

test('invalid identity rows are counted, not dropped or repaired',()=>{
 const r=auditQuoteCoverage({denominator:1,rows:[base,{...base,receivedAt:''}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.invalid,1);
 assert.equal(r.reason,'INVALID_IDENTITY');
 assert.equal(r.imputed,false);
});

test('complete coverage requires a bound roster, known denominator and clean evidence',()=>{
 const withoutRoster=auditQuoteCoverage({denominator:1,rows:[base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(withoutRoster.complete,false);
 assert.equal(withoutRoster.reason,'ROSTER_REQUIRED');
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.complete,true);
 assert.equal(r.reason,null);
 assert.equal(r.covered,1);
 assert.equal(r.missing,0);
 assert.equal(r.rosterBound,true);
 assert.equal(r.canTrade,false);
 const partial=auditQuoteCoverage({denominator:2,roster:['000001','000002'],rows:[base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(partial.complete,false);
 assert.equal(partial.reason,'INCOMPLETE_COVERAGE');
 assert.equal(partial.missing,1);
});

test('identity rejects invalid securities, zero prices, bad clocks and cross-day original quotes',()=>{
 for(const row of [
  {...base,symbol:'not-a-security'},
  {...base,price:0},
  {...base,originClock:'not-a-clock'},
  {...base,receivedAt:'2026-12-23T09:29:59+08:00'},
  {...base,firstKnownAt:'2026-12-23T09:29:58+08:00'},
  {...base,originClock:'2026-12-23',receivedAt:'2026-12-23',firstKnownAt:'2026-12-23'},
  {...base,receivedAt:'2026-02-30T10:00:00+08:00',firstKnownAt:'2026-02-30T10:00:01+08:00'},
  {...base,tradingDay:'2026-12-22'}
 ])assert.equal(quoteIdentity(row),null);
});

test('unknown sources, outside-roster rows and over-denominator coverage cannot claim completeness',()=>{
 const unknown=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[{...base,sourceId:'unknown-feed'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(unknown.reason,'UNKNOWN_SOURCE');assert.equal(unknown.covered,0);assert.equal(unknown.complete,false);
 const outside=auditQuoteCoverage({denominator:1,roster:['000002'],rows:[base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(outside.reason,'OUTSIDE_ROSTER');assert.equal(outside.outsideRoster,1);assert.equal(outside.complete,false);
 const excess=auditQuoteCoverage({denominator:1,rows:[base,{...base,symbol:'000002'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(excess.covered,2);assert.equal(excess.reason,'COVERAGE_EXCEEDS_DENOMINATOR');assert.equal(excess.complete,false);
});

test('distinct unknown sources stay unknown instead of becoming a same-upstream duplicate',()=>{
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[
  {...base,sourceId:'unknown-a'},{...base,sourceId:'unknown-b'}
 ],dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.reason,'UNKNOWN_SOURCE');
 assert.equal(r.unknownSources,2);
 assert.equal(r.duplicates,0);
 assert.equal(r.crossSourceAgreements,0);
 assert.equal(r.complete,false);
});

test('MD08 registered ambiguous-upstream routes are isolated as unresolved, never unknown or independent',()=>{
 const id=quoteIdentity({...base,sourceId:'ashare'});
 assert.equal(id.sourceKnown,true);
 assert.equal(id.upstreamKnown,false);
 assert.equal(id.upstreamGroup,null);
 assert.equal(id.verifiedIndependent,false);
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[base,{...base,sourceId:'ashare'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.unresolvedUpstreams,1);
 assert.equal(r.unknownSources,0);
 assert.equal(r.crossSourceAgreements,0);
 assert.equal(r.duplicates,0);
 assert.equal(r.covered,1);
 assert.equal(r.complete,false);
 assert.equal(r.reason,'UNRESOLVED_UPSTREAM');
});

test('MD08 two registered multi-upstream wrappers neither corroborate nor duplicate each other',()=>{
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[
  {...base,sourceId:'ashare'},{...base,sourceId:'openbb'}
 ],dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.unresolvedUpstreams,2);
 assert.equal(r.unknownSources,0);
 assert.equal(r.crossSourceAgreements,0);
 assert.equal(r.duplicates,0);
 assert.equal(r.covered,0);
 assert.equal(r.complete,false);
 assert.equal(r.reason,'UNRESOLVED_UPSTREAM');
});

test('MD08 distinct registered routes on one upstream are duplicates, not independent agreement',()=>{
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[base,{...base,sourceId:'efinance'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.duplicates,1);
 assert.equal(r.crossSourceAgreements,0);
 assert.equal(r.complete,false);
 assert.equal(r.reason,'DUPLICATE_SOURCE_ROW');
});

test('WB07 unit and adjust are closed enums; invented labels become invalid evidence',()=>{
 assert.equal(quoteIdentity({...base,unit:'banana'}),null);
 assert.equal(quoteIdentity({...base,adjust:'forward'}),null);
 for(const adjust of ['none','unadjusted','qfq','hfq'])assert.equal(quoteIdentity({...base,adjust}).adjust,adjust);
 for(const unit of ['CNY','HKD','CNY/share/ratio'])assert.equal(quoteIdentity({...base,unit}).unit,unit);
 const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[{...base,unit:'banana'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.invalid,1);assert.equal(r.complete,false);assert.equal(r.reason,'INVALID_IDENTITY');
});

test('expected batch/day and per-batch uniqueness reject cross-batch or cross-day aggregation',()=>{
 const mixed=auditQuoteCoverage({denominator:1,roster:['000001'],batchId:'b1',tradingDay:'2026-12-23',
  rows:[base,{...base,batchId:'b2'}],dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(mixed.reason,'BATCH_OR_DAY_MISMATCH');assert.equal(mixed.complete,false);
 const nextDay={...base,tradingDay:'2026-12-24',originClock:'2026-12-24T09:30:00+08:00',
  receivedAt:'2026-12-24T09:30:01+08:00',firstKnownAt:'2026-12-24T09:30:01+08:00'};
 const days=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[base,nextDay],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(days.reason,'TRADING_DAY_MIX');assert.equal(days.complete,false);
 const duplicate=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[base,base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(duplicate.reason,'DUPLICATE_SOURCE_ROW');assert.equal(duplicate.complete,false);
});

test('WB08 non-A-share, unsupported-exchange and closed-session identities cannot claim valid trading evidence',()=>{
 assert.equal(quoteIdentity({...base,symbol:'900001'}),null); // Shanghai B share, not an A-share stock
 assert.equal(quoteIdentity({...base,symbol:'920001'}),null); // BSE calendar evidence is not bundled as complete
 const holiday={...base,tradingDay:'2026-10-01',originClock:'2026-10-01T10:00:00+08:00',
  receivedAt:'2026-12-23T10:00:00+08:00',firstKnownAt:'2026-12-23T10:00:00+08:00'};
 assert.equal(quoteIdentity(holiday),null);
 const roster=auditQuoteCoverage({denominator:1,roster:['900001'],rows:[{...base,symbol:'900001'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(roster.reason,'INVALID_ROSTER');assert.equal(roster.complete,false);
});

test('WB08 calendar evidence is cached per operation and bounded without crossing request contexts',()=>{
 const context=createQuoteEvidenceContext();
 const first=quoteIdentity(base,context);
 assert.equal(first.exchange,'SZSE');assert.match(first.calendarSha256,/^[a-f0-9]{64}$/);
 assert.ok(quoteIdentity({...base,symbol:'000002'},context));
 assert.equal(context.calendars.size,1,'same exchange and first-known clock share one calendar read');
 assert.ok(quoteIdentity({...base,firstKnownAt:'2026-12-23T09:30:01.001+08:00'},context));
 assert.equal(context.calendars.size,2,'a different knowledge cutoff cannot reuse the earlier calendar result');
 for(let i=0;i<40;i++){
  const firstKnownAt=`2026-12-23T09:30:01.${String(i).padStart(3,'0')}+08:00`;
  assert.ok(quoteIdentity({...base,firstKnownAt},context));
 }
 assert.equal(context.calendars.size,32);
 const nextOperation=createQuoteEvidenceContext();assert.equal(nextOperation.calendars.size,0);
 assert.ok(quoteIdentity(base,nextOperation));assert.equal(nextOperation.calendars.size,1);
});

test('MD08 matching absences never corroborate a price',()=>{
 for(const state of ['unknown','stale','legal-close','true-zero']){
  const a={...base,price:undefined,state};
  const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows:[a,{...a,sourceId:'sina'}]});
  assert.equal(r.covered,0);assert.equal(r.crossSourceAgreements,0);
  assert.equal(r.missing,1);assert.equal(r.complete,false);
 }
});

test('MD08 repeated aliases cannot multiply upstream pairs or outvote a conflict',()=>{
 const count=rows=>auditQuoteCoverage({denominator:1,roster:['000001'],rows});
 const a={...base,sourceId:'tencent'},alias={...a,sourceId:'easyquotation-tencent'},b={...base,sourceId:'sina'};
 for(const rows of [[a,alias,b],[b,alias,a],[a,b,alias]]){
  const r=count(rows);
  assert.equal(r.duplicates,1);assert.equal(r.crossSourceAgreements,1);
  assert.equal(r.complete,false);assert.equal(r.reason,'DUPLICATE_SOURCE_ROW');
 }
 const conflict=count([a,b,{...alias,price:11}]);
 assert.equal(conflict.reason,'SOURCE_CONFLICT');assert.equal(conflict.crossSourceAgreements,0);
 assert.equal(count([a,b,base]).crossSourceAgreements,3);
});

test('MD08 conflicting aliases invalidate only their own upstream even if repeated last',()=>{
 const tencent={...base,sourceId:'tencent'},sina={...base,sourceId:'sina'};
 for(const change of [{price:10.51},{originClock:'2026-12-23T09:30:01+08:00'},{unit:'HKD'},
    {adjust:'qfq'},{state:'stale',price:null}]){
  const alias={...tencent,sourceId:'easyquotation-tencent',...change};
  for(const rows of [[tencent,base,alias,sina,tencent],[alias,tencent,tencent,sina,base]]){
   const r=auditQuoteCoverage({denominator:1,roster:['000001'],rows});
   assert.equal(r.reason,'SOURCE_CONFLICT');assert.equal(r.complete,false);
   assert.equal(r.crossSourceAgreements,1); // eastmoney and sina still match
   assert.equal(r.canTrade,false);
  }
 }
});

test('MD02/MD08 retained 302132 does not invalidate the denominator or erase its peer',()=>{
 const both=['000001','302132'];
 const peer={...base,sourceId:'sina'};
 const vacant=auditQuoteCoverage({roster:both,denominator:2,rows:[base,peer]});
 assert.equal(vacant.rosterBound,true);
 assert.equal(vacant.reason,'INCOMPLETE_COVERAGE');
 assert.equal(vacant.covered,1);
 assert.equal(vacant.missing,1);
 assert.equal(vacant.crossSourceAgreements,1);
 const actual=auditQuoteCoverage({roster:both,denominator:2,rows:[base,peer,{...base,symbol:'302132'}]});
 assert.equal(actual.covered,2);assert.equal(actual.missing,0);
 assert.equal(actual.canTrade,false);
 for(const symbol of ['302133','3021321','399106','689009']){
  const invalid=auditQuoteCoverage({roster:['000001',symbol],denominator:2,rows:[base,peer]});
  assert.equal(invalid.reason,'INVALID_ROSTER');
  assert.equal(invalid.crossSourceAgreements,0);
 }
});
