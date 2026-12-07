'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createQuoteAnomalyIntake}=require('../src/core/quote-anomaly-intake');
const at=Date.parse('2026-11-20T10:00:00+08:00'), version='a'.repeat(64);
const scope={authority:1,enabled:true};
const row=(code='600001',extra={})=>({code,quoteSource:'tencent',quoteMode:'public-live-unverified',
 priceBasis:'unadjusted',price:10,quoteAt:at-1000,receivedAt:at,tradeDate:'2026-11-20',
 sourceConflict:true,quoteFreshness:'unknown',canTrade:false,canNotify:false,...extra});
const observe=(q,rows,options={})=>q.observe(rows,{publishedAt:at,version,...scope,...options});
const take=(q,now=at,routine=[],options={})=>q.take({now,routine,...scope,...options});
const result=(code,when)=>({code,mode:'multi-source-price-consensus-research',checkedAt:new Date(when).toISOString(),status:'sources-agree-unverified',referencePrice:11});
const settle=(q,s,r,now=at,options={})=>q.settle(s,r,{now,...scope,...options});
test('L02 only a fresh explicit conflict from an original public publication nominates a symbol',()=>{
 const q=createQuoteAnomalyIntake();
 assert.equal(observe(q,[row('600001',{sourceConflict:false}),row('600002')]),1);
 const s=take(q);assert.equal(s.code,'600002');assert.equal(s.trigger.price,10);
 assert.equal(s.trigger.quoteAt,at-1000);assert.equal(s.trigger.receivedAt,at);
 assert.equal(s.trigger.snapshotVersion,version);assert.equal(s.trigger.canTrade,false);
});
test('L02 rejects wrong source, basis, symbol, future or stale original time and pseudo evidence',()=>{
 const q=createQuoteAnomalyIntake();
 const bad=[{quoteSource:'demo'},{quoteMode:'paper'},{mode:'historical'},{priceBasis:'qfq'},
 {adjustment:'hfq'},{symbol:'600099'},{quoteAt:at+1},{receivedAt:at+1},{quoteAt:at-15001},
 {tradeDate:'2026-11-19'},{fixture:true},{retracted:true},{quoteStatus:'stale'},{sourceConflict:'true'},
 {quoteSource:'tencent',quoteProvider:'eastmoney'},{quoteTimestamp:at},{sourceConflict:false,quoteFreshness:'unknown'}];
 for(const extra of bad)assert.equal(observe(q,[row('600001',extra)]),0,JSON.stringify(extra));
 assert.equal(take(q),null);assert.equal(observe(q,[row()],{version:'wrong'}),0);
});
test('L02 retained intent is detached, deduplicated and shares the existing routine rotation',()=>{
 const q=createQuoteAnomalyIntake(),r=row();assert.equal(observe(q,[r,{...r},row('600002')]),2);
 r.price=99;assert.equal(observe(q,[row()],{publishedAt:at+1}),0);
 const first=take(q,at+1,['600099']);assert.equal(first.code,'600001');assert.equal(first.trigger.price,10);
 const receipt=settle(q,first,result(first.code,at+1),at+1);assert.equal(receipt.originalPriceReplaced,false);
 assert.equal(receipt.confirmsOriginalQuote,false);assert.equal(receipt.canNotify,false);
 assert.equal(take(q,at+30001,['600099']).code,'600099');
 assert.equal(take(q,at+60001,['600099']).code,'600002');
});
test('L02 rate limit, old cache and mismatched code do not fabricate a comparison receipt',()=>{
 const q=createQuoteAnomalyIntake();observe(q,[row()]);
 const s=take(q);
 assert.equal(settle(q,s,{code:s.code,status:'rate-limited'}),null);
 assert.equal(settle(q,s,result(s.code,at-1)),null);
 assert.equal(settle(q,s,result('600002',at)),null);
 assert.equal(take(q,at+30000).code,s.code);
 assert.equal(settle(q,s,result(s.code,at+30000),at+30000).comparisonCheckedAt,at+30000);
 assert.equal(take(q,at+30001),null);
});
test('L02 expiry, replica or disabled scope, authority replacement and rollback cannot revive an intent',()=>{
 for(const cause of ['expired','disabled','epoch','rollback']){
  const q=createQuoteAnomalyIntake();observe(q,[row()]);const s=take(q);
  if(cause==='expired')assert.equal(take(q,at+90001),null);
  if(cause==='disabled'){assert.equal(take(q,at+1,[],{enabled:false}),null);assert.equal(take(q,at+2),null);}
  if(cause==='epoch'){assert.equal(take(q,at+1,[],{authority:2}),null);assert.equal(settle(q,s,result(s.code,at+1),at+1,{authority:2}),null);}
  if(cause==='rollback'){assert.equal(take(q,at-1),null);assert.equal(take(q,at),null);}
 }
});
test('L02 backlog is bounded and no intent or fallback is selected outside the existing enabled scope',()=>{
 const q=createQuoteAnomalyIntake();
 const many=Array.from({length:80},(_,i)=>row('600'+String(i).padStart(3,'0')));
 assert.equal(observe(q,many),32);
 let n=0,s;while((s=take(q))&&n<81){assert.ok(settle(q,s,result(s.code,at)));n++;}
 assert.equal(n,32);assert.equal(take(q,at,['600001'],{enabled:false}),null);
 assert.equal(observe(q,Array(6001).fill(row())),0);
});
test('L02 original server has one publication intake and one existing cross-check timer',()=>{
 const fs=require('node:fs'),server=fs.readFileSync(require.resolve('../server.js'),'utf8');
 assert.ok(server.includes("if(changed)try{observeQuoteAnomalies(rows,at,version);}"));
 assert.ok(server.includes("await checkStockQuote(selection.code,{selection,authority:scope.authority})"));
 assert.equal((server.match(/tracedInterval\('decision-cross-check',/g)||[]).length,1);
 assert.ok(server.includes("scope.authority===automatic.authority"));
});

test('L02 rejects offline and conflicting price aliases and quote-prefixed invalidation clocks before intake',()=>{
 for(const patch of [{source:'tencent-demo'},{source:'tencent-paper'},{source:'tencent-backtest'},{source:'eastmoney'},{source:'ths'},
  ...['quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].map(k=>({[k]:at-500}))]){
  const q=createQuoteAnomalyIntake();assert.equal(observe(q,[row('600001',patch)]),0,JSON.stringify(patch));assert.equal(take(q),null);
 }
 for(const patch of [{},{source:'tencent-batch'},{source:'eastmoney',fundsSource:'eastmoney'}]){
  const q=createQuoteAnomalyIntake();assert.equal(observe(q,[row('600001',patch)]),1);assert.equal(take(q).code,'600001');
 }
});
