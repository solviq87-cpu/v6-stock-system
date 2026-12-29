// Fixed source clocks. The display may retain an independent sample while
// the original instantaneous environment assessment returns no decision.
import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardView} from '../src/core/dashboard-view.js';
import {currentMarketRows,displayBreadth} from '../src/core/market-breadth.js';
import {baseBreadthSample,pulseBreadth} from '../public/nova/market-evidence.js';
import {homeCommandReadout} from '../public/nova/market.js';
const day='2026-12-29',stamp=s=>Date.parse(day+'T'+s+'+08:00'),at=stamp('10:17:00');
const session=d=>d===day;
const stock=(code,age=1000,pct=1)=>({tradeDate:day,code,name:'受控样本',price:10+pct/10,pct,preClose:10,
 volume:2000,amount:2000000,volumeUnit:'lots',priceBasis:'unadjusted',quoteSource:'tencent',
 quoteAt:at-age,receivedAt:at-100,canTrade:true,canNotify:true,priceStatus:'reported'});
const pipe=(stocks,stocksAt=at)=>({stocksAt,stocksVersion:'a'.repeat(64),candidatePool:[],stocks});
const receipt=(s,now)=>({now,trading:true,marketClock:{day,trading:true,openDay:true},
 dashboard:dashboardView(s,null,now,{measureSession:session})});
test('C02 MD36 10-minute display never restores the 15-second judgment, zero is measured and expiry inclusive',()=>{
 const s=pipe([stock('600000',15000),stock('000001',15001,-1),stock('600002',600000,0)]);
 assert.deepEqual(currentMarketRows(s.stocks,at).rows.map(x=>x.code),['600000']);
 const raw=receipt(s,at),b=baseBreadthSample(raw,at);
 assert.deepEqual([b.count,b.adv,b.dec,b.flat,b.until,b.decisionEligible],[3,1,1,1,at,false]);
 assert.equal(pulseBreadth(raw,null,at).risk,'未判定');
 assert.equal(pulseBreadth(raw,null,at+1),null);
 const home=homeCommandReadout(raw,{now:at});
 assert.deepEqual(home.cells.map(c=>c[1]),['1 家','1 家','1 家','未判定','未判定','未判定']);
 assert.match(home.marketBasis,/10 分钟.*非全市场/);
 const next=receipt(s,at+1);
 assert.equal(baseBreadthSample(next,at+1).count,2);
 assert.equal(currentMarketRows(s.stocks,at+1).rows.length,0);
 const later=receipt(s,at+300000);
 assert.equal(pulseBreadth(later,null,at+300000).pct,50);
 assert.equal(pulseBreadth(later,null,at+600000),null);
});
test('C02 date, basis, withdrawals, conflicts, duplicate aliases, invalid price and volume are not zero returns',()=>{
 const a=stock('600000'),read=rows=>displayBreadth(pipe(rows),at,session);
 for(const bad of [{price:null},{price:0},{volume:0},{pct:undefined},{pctStatus:'invalid'},{symbol:'000001'},
  {sourceConflict:true},{revoked:true},{suspended:true},{tradeDate:'2026-12-28'},{quoteAt:null},
  {receivedAt:at+1},{priceBasis:'qfq'},{quoteSource:'fixture'},{validUntil:at-1},{pctChange:0}]){
  assert.equal(read([{...a,...bad}]),null,JSON.stringify(bad));
 }
 assert.equal(read([a,a]),null);
 const s=pipe([a]);s.lastPx=new Map([[a.code,{priceConflict:true,quoteAt:a.quoteAt}]]);
 assert.equal(displayBreadth(s,at,session),null);
 assert.equal(displayBreadth(pipe([a]),at,()=>false),null);
 const raw=receipt(pipe([a]),at);
 for(const bad of [{validUntil:at+600001},{decisionEligible:true},{observed:2},{completeForScope:true},
  {snapshotVersion:'b'.repeat(64)},{day:'2026-12-28'},{publishedAt:at-1},{canTrade:true},{conflict:true}]){
  const f=structuredClone(raw);Object.assign(f.dashboard.baseBreadth,bad);
  assert.equal(baseBreadthSample(f,at),null);
 }
 for(const bad of [{now:at+1},{marketFrozen:true},{snapshotRetained:true},{trading:false},{denied:true}]){
  assert.equal(baseBreadthSample({...raw,...bad},at),null);
 }
});
test('C02 a new session, same-array corrections and supplier deadlines invalidate a previous aggregate',()=>{
 const rows=Array.from({length:260},(_,i)=>stock(String(600000+i)));
 const s=pipe(rows);
 assert.equal(displayBreadth(s,at,session).adv,260);
 rows[0].pct=-1;rows[0].price=9.9;rows[1].withdrawn=true;rows[2].validUntil=at;
 const b=displayBreadth(s,at,session);
 assert.deepEqual([b.adv,b.dec,b.observed,b.validUntil],[258,1,259,at]);
 assert.equal(displayBreadth(s,at+1,session).observed,258);
 for(const before of [stamp('11:29:58'),stamp('14:56:58')]){
  const row={...rows[0],receivedAt:before-1,quoteAt:before-100};
  const close=before+2000,f=receipt(pipe([row],before),before);
  assert.equal(baseBreadthSample(f,before).until,close-1);
  assert.equal(pulseBreadth(f,null,close),null);
  assert.equal(displayBreadth(pipe([row],before),close,session),null);
 }
});
test('C02 an independent exchange distribution keeps its own scope and quote time',()=>{
 const s=receipt(pipe([stock('600000',17000)]),at);
 s.marketDistribution={kind:'market-distribution-intraday',day,scope:'沪深京 A 股',source:'独立分布',
  quoteAt:at-4000,knownAt:at-10,adv:3,dec:1,flat:2,upLimit:1,downLimit:0,observed:6,total:9};
 const view=pulseBreadth(s,null,at);
 assert.deepEqual([view.up,view.down,view.flat,view.scope.sample,view.scope.source],[3,1,2,6,'独立分布']);
 assert.equal(homeCommandReadout(s,{now:at}).cells[0][1],'3 家');
});
