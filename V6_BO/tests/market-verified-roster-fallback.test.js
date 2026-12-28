'use strict';
// Original scanner, with provider transports replaced by local controls only.
// An optional captured listing supplies membership only. No captured prices.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {readRoster}=require('../src/server/exchange-roster');
const {baseQuoteEligibility,quoteUseEligibility}=require('../src/core/quote-observation-view');
const em=require.resolve('../em');
const when=Date.parse('2026-12-28T13:35:00+08:00');
const assetDir=process.env.FAYO_TEST_LISTING_ROOT;
const listed=assetDir?readRoster(path.resolve(assetDir),'2026-12-28'):{
 identity:{verifiedMembership:true},codes:new Set(Array.from({length:4100},(_,i)=>String(600000+i))),
 day:'2026-12-28',receivedAt:when-610000
};
assert.ok(listed?.identity?.verifiedMembership&&listed.receivedAt<=when);
const codes=[...listed.codes];
const native=(code,age,source='eastmoney')=>({code,price:10,pct:0,quoteSource:source,quoteAt:when-age,
 receivedAt:when,quoteMode:'public-live-unverified',baseAnalysisAllowed:true,canTrade:age<=15000,
 priceBasis:'unadjusted',quoteFreshness:age<=15000?'recent-unverified':'stale'});
class Clock extends Date{static now(){return when;}}
function exercise({primary=[],spare=[],limited=false}={}){
 const trace={main:0,spare:0,undated:0,requested:[],admitted:0};
 const ctx=vm.createContext({Set,Map,URL,Date:Clock,Buffer,console:{warn(){},error(){},log(){}},process,
  setTimeout,clearTimeout,module:{exports:{}},__dirname:path.dirname(em),require:require('node:module').createRequire(em),
  main:async()=>{trace.main++;return primary;},
  fill:async list=>{trace.spare++;trace.requested.push(...list);if(limited)throw Object.assign(Error('rate limit'),{code:'MARKET_RESTRICTED'});return spare;},
  undated:async()=>{trace.undated++;return Buffer.from('[]');}});
 vm.runInContext(fs.readFileSync(em,'utf8')+'\nfetchAllStocksEM=main;fetchBatchSnapshotTx=fill;txGet=undated;',ctx);
 const scan=()=>ctx.module.exports.fetchAllStocks({incremental:true,roster:listed,onBatch(){},onPrimary(){trace.admitted++;}});
 return {trace,scan};
}
test('MD13 MD15 verified roster needs no duplicate undated universe after a sparse recovery',async t=>{
 const h=exercise({primary:[native(codes[0],600000),native(codes[1],90000),native(codes[2],600001)],
  spare:[native(codes[2],3000,'tencent')]});
 const [rows,same]=await Promise.all([h.scan(),h.scan()]);
 const q=h.trace;
 t.diagnostic(JSON.stringify({capturedMembershipOnly:!!assetDir,controlledPrices:true,listed:codes.length,
  primary:q.main,backup:q.spare,requested:q.requested.length,undatedListRequests:q.undated,received:rows.length}));
 assert.equal(rows,same);assert.equal(q.main,1);assert.equal(q.admitted,1);assert.equal(q.spare,1);
 assert.deepEqual(q.requested,codes.slice(2));
 assert.equal(rows.length,3);
 for(const r of rows.slice(0,2)){
  assert.equal(baseQuoteEligibility(r,when).screeningEligible,true);
  assert.equal(quoteUseEligibility(r,when).canNotify,false);
 }
 assert.equal(rows[2].quoteSource,'tencent');
 assert.equal(q.undated,0);
});
test('MD13 verified scope is not a receipt and a restricted request cannot re-open a list source',async()=>{
 for(const limited of [true,false]){
  const h=exercise({limited});
  if(limited)await assert.rejects(h.scan(),{code:'MARKET_RESTRICTED'});
  else assert.equal((await h.scan()).length,0);
  assert.equal(h.trace.undated,0);
 }
});
test('MD13 a complete base round older than 15s does not spend any backup budget',async()=>{
 const h=exercise({primary:codes.map(code=>native(code,300000))});
 const rows=await h.scan();
 assert.equal(rows.length,codes.length);
 assert.ok(rows.every(q=>q.canTrade===false&&q.canNotify===false&&q.quoteAt===when-300000));
 assert.equal(h.trace.spare,0);assert.equal(h.trace.undated,0);
});
