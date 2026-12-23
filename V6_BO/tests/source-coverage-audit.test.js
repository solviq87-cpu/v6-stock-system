'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteIdentity,auditQuoteCoverage}=require('../src/core/source-coverage-audit');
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

test('same stock and batch from a different upstream is a source conflict, not a silent override',()=>{
 const r=auditQuoteCoverage({denominator:1,rows:[base,{...base,sourceId:'sina'}],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.complete,false);
 assert.equal(r.reason,'SOURCE_CONFLICT');
 assert.equal(r.conflicts[0].reason,'UPSTREAM_CONFLICT');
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

test('complete coverage requires a known denominator and clean evidence',()=>{
 const r=auditQuoteCoverage({denominator:1,rows:[base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(r.complete,true);
 assert.equal(r.reason,null);
 assert.equal(r.covered,1);
 assert.equal(r.missing,0);
 assert.equal(r.canTrade,false);
 const partial=auditQuoteCoverage({denominator:2,rows:[base],
  dispatchLog:dispatched,primarySourceId:'eastmoney'});
 assert.equal(partial.complete,false);
 assert.equal(partial.reason,'INCOMPLETE_COVERAGE');
 assert.equal(partial.missing,1);
});
