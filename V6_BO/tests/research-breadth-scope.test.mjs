import test from 'node:test';
import assert from 'node:assert/strict';
import {researchBreadthScope} from '../public/nova/close-scan-panel.mjs';

const day='2026-12-21',quoteAt=Date.parse(day+'T15:00:00+08:00');
const market={kind:'local-close-breadth',day,quoteAt,knownAt:quoteAt+1000,source:'腾讯收盘行情 · 新浪名册',
 scope:'沪深北 A 股有量样本',observed:5574,total:5582,adv:4713,dec:776,flat:85,
 fullMarketVerified:false,canTrade:false,canNotify:false};
const state={sessionRole:'edit',marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true},localCloseBreadth:market};
const scan={snapshotId:'a'.repeat(24),day,knownAt:market.knownAt,market,counts:{observed:5574,roster:5582},
 historicalOnly:true,liveCertified:false,decisionUsable:false,canNotify:false,canTrade:false};
test('an independent archive survives an absent strategy scan without inventing a batch',()=>{
 const initial=researchBreadthScope(state);
 assert.equal(initial.snapshotId,null);
 assert.equal(initial.close,market);
 const paired=researchBreadthScope({...state,closeScan:scan});
 assert.equal(paired.snapshotId,scan.snapshotId);
 assert.notEqual(paired.key,initial.key);
 const revised={...state,localCloseBreadth:{...market,adv:4712,dec:777}};
 assert.notEqual(researchBreadthScope(revised).key,initial.key);
 assert.equal(researchBreadthScope({...revised,closeScan:scan}),null);
 assert.equal(researchBreadthScope({...revised,closeInputGap:scan}),null);
});
test('no fallback after opening, role change, mismatched session or invalid source clock and counts',()=>{
 for(const patch of [{sessionRole:'view'},{trading:true},{marketClock:{trading:true}},
  {marketClock:{trading:false,nextOpenAt:1}},{closeSession:{day:'2026-12-18',archiveOnlyRead:true}},
  {closeSession:{day,archiveOnlyRead:false}}])assert.equal(researchBreadthScope({...state,...patch}),null);
 for(const patch of [{adv:4712},{total:0},{flat:-1},{knownAt:quoteAt-1},{quoteAt:quoteAt-1},
  {knownAt:Date.now()+60000},{canTrade:true},{canNotify:true},{fullMarketVerified:true}]){
  assert.equal(researchBreadthScope({...state,localCloseBreadth:{...market,...patch}}),null);
 }
});
