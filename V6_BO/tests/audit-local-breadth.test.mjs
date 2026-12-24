import test from 'node:test';
import assert from 'node:assert/strict';
import {auditClose} from '../scripts/audit-local-breadth.mjs';
const day = '2025-03-03';
const quoteAt = Date.parse(day+'T15:05:00+08:00');
const entries = Array.from({length:5},(_,i)=>({code:'00000'+(i+1)}));
const roster = {entries,rosterComplete:true,coverage:{expectedTotal:5}};
const quotes = entries.map(({code},i)=>({code,quoteSource:'tencent',quoteAt,
  receivedAt:quoteAt+60000,tradeDate:day,price:100+i-1,preClose:100,pct:i-1,volume:500}));
test('coverage counts only observed closes, preserves the roster denominator and unknown limit counts',()=>{
  const {summary,omitted} = auditClose(roster,quotes.slice(0,4),day);
  assert.equal(summary.observed,4);
  assert.equal(summary.universeSize,5);
  assert.deepEqual([summary.up,summary.flat,summary.down],[2,1,1]);
  assert.equal(summary.limitUp,null);
  assert.equal(summary.canTrade,false);
  assert.equal(omitted['000005'],'no-quote');
});
test('duplicates, wrong dates, missing prices, suspension and return conflicts fail closed',()=>{
  assert.throws(()=>auditClose({...roster,rosterComplete:false},quotes,day));
  assert.throws(()=>auditClose(roster,[...quotes,quotes[0]],day));
  const changes = [{tradeDate:'2025-02-28'},{volume:0},{price:null},{pct:9},{quoteAt:quoteAt-3600000}];
  const {summary} = auditClose(roster,quotes.map((q,i)=>({...q,...changes[i]})),day);
  assert.equal(summary.usable,false);
  assert.equal(summary.omittedCount,5);
});

import {localCloseBreadth} from '../src/core/local-close-breadth.js';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('read-only archive verifies reported totals and never supplies live or other-day views',t=>{
  const dir = mkdtempSync(join(tmpdir(),'fayo-breadth-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file = join(dir,day+'.json');
  const state = {closeSession:{day,archiveOnlyRead:true},marketClock:{trading:false}};
  const members = Array.from({length:4000},(_,i)=>({code:String(600000+i)}));
  const membership = {entries:members,rosterComplete:true,source:'sina-hs_a',
    fetchedAt:quoteAt+90000,coverage:{expectedTotal:members.length}};
  const records = members.map(({code})=>({...quotes[0],code,priceBasis:'unadjusted',amountUnit:'CNY'}));
  const report = {...auditClose(membership,records,day),roster:membership};
  writeFileSync(file,JSON.stringify(report));
  const result = localCloseBreadth(state,dir);
  assert.equal(result.dec,4000);
  assert.equal(result.upLimit,null);
  assert.equal(result.canTrade,false);
  assert.equal(result.stocks,undefined);
  assert.equal(localCloseBreadth({...state,trading:true},dir),null);
  assert.equal(localCloseBreadth({...state,marketClock:{trading:true}},dir),null);
  assert.equal(localCloseBreadth(state,''),null);
  writeFileSync(file,JSON.stringify({...report,summary:{...report.summary,up:4000}}));
  assert.equal(localCloseBreadth(state,dir),null);
  writeFileSync(file,JSON.stringify({...report,snapshot:{...report.snapshot,date:'2025-03-04'}}));
  assert.equal(localCloseBreadth(state,dir),null);
});

test('late exclusions are derived from bounded original rows and never backdated into the market inputs',async t=>{
  const {scanOmissionFacts}=await import('../public/nova/close-scan-panel.mjs');
  const dir=mkdtempSync(join(tmpdir(),'fayo-late-exclusions-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const members=Array.from({length:4001},(_,i)=>({code:String(600000+i)}));
  const membership={entries:members,rosterComplete:true,source:'sina-hs_a',
    fetchedAt:quoteAt+90000,coverage:{expectedTotal:members.length}};
  const records=members.map(({code})=>({...quotes[0],code,priceBasis:'unadjusted',amountUnit:'CNY'}));
  const late={...records.pop(),volume:0,receivedAt:quoteAt+180000};
  const report={...auditClose(membership,[...records,late],day),roster:membership,excludedQuotes:[late]};
  report.omitted[late.code]='no-quote';
  writeFileSync(join(dir,day+'.json'),JSON.stringify(report));
  const state={closeSession:{day,archiveOnlyRead:true},marketClock:{trading:false}};
  const m=localCloseBreadth(state,dir);
  assert.equal(m.knownAt,quoteAt+90000);
  assert.equal(m.omissionReview.knownAt,late.receivedAt);
  assert.deepEqual(m.omissionReview.reasons,{'no-volume':1});
  state.closeScan={market:m,day,knownAt:m.knownAt,counts:{observed:4000,roster:4001,unobserved:1},
    historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false};
  const display=changes=>scanOmissionFacts({...state,localCloseBreadth:{...m,omissionReview:{...m.omissionReview,...changes}}});
  assert.match(display({}),/缺有效成交量 1 只/);
  for(const change of [{knownAt:Date.now()+60000},{day:'2025-03-02'},{total:2},{reasons:{'no-volume':0}},{canTrade:true}])
    assert.match(display(change),/原因待核验/);
});
