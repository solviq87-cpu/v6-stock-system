'use strict';
// Offline projection checks only. No registration, feed, model or message.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {context}=require('../src/selection/context');
const {groupLimits}=require('../src/selection/relay-theme');
const {runProducers}=require('../src/selection/engine');
const {fixture,day,stamp,now}=require('./fixtures/personal-relay.cjs');
const {security}=require('../src/server/personal-daily-store');
function stock(code){return {code,name:security(code).name};}
function observed(){
 const t=stamp('09:26'),at=stamp('09:31');
 const row={...stock('600000'),date:day,auctionSignalEvidence:{
  status:'observed-unverified',phase:3,kind:'provider-opening-field-before-continuous',
  quoteAt:t,receivedAt:t+1000,observedAt:t+2000,recordedAt:t+3000,source:'tencent',price:10}};
 const q={...stock(row.code),tradeDate:day,quoteSource:'tencent',priceBasis:'unadjusted',
  quoteAt:at-5000,receivedAt:at-3000,price:9.8,open:10,preClose:9.9};
 return {day,stocks:[q],stocksAt:at,stocksVersion:'a'.repeat(64),auctionLog:[row]};
}
test('post-open context preserves separate timestamps, same day and price basis without changing any signal',()=>{
 const S=observed(),before=structuredClone(S);
 const {auction,market}=context(S,{},now);
 assert.deepEqual(S,before);
 assert.deepEqual(market,[]);
 assert.match(auction.join(' '),/开盘价 1 条.*600000 浦发银行.*09:30:55 较开盘 -2%/);
 for(const patch of [{tradeDate:'2026-12-24'},{name:'错误身份'},{open:11},{revoked:true},
   {quoteAt:S.stocksAt+100},{priceBasis:'qfq'}]){
  const bad={...S,stocks:[{...S.stocks[0],...patch}]};
  assert.doesNotMatch(context(bad,{},now).auction.join(' '),/较开盘/);
 }
 const [r]=S.auctionLog;
 assert.deepEqual(context({...S,auctionLog:[r,r]}, {},now).auction,[]);
 assert.deepEqual(context({...S,auctionLog:[{...r,withdrawn:true}]},{},now).auction,[]);
 assert.deepEqual(context(S,{},stamp('09:25')).auction,[]);
});
test('a private matched print is required to bridge an indicative price to an opening comparison',t=>{
 const S=observed(),r=S.auctionLog[0],q=S.stocks[0];
 const when=stamp('09:21');
 r.auctionSignalEvidence={status:'observed-unverified',phase:2,kind:'indicative-reference',
  source:'tencent-auction',price:9.5,quoteAt:when,receivedAt:when+1000,observedAt:when+2000,recordedAt:when+3000};
 r.ticks={bars:[{t:'09:21',price:9.5,high:9.5,low:9.5}]};
 const result=()=>context(S,{},now).auction.join(' ');
 assert.match(result(),/撮合前指示价 1 条.*分钟记录/);
 assert.doesNotMatch(result(),/较开盘/);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-print-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const print={code:r.code,day,quoteAt:stamp('09:25'),knownAt:stamp('09:26'),price:q.open,
  source:'腾讯逐笔成交与当日分时',amountYuan:100000,lots:100,
  openPct:Math.round((q.open/q.preClose-1)*10000)/100};
 S.auctionObservationRoot=root;
 const file=path.join(root,'data','auction-observations',day+'.json');
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 fs.writeFileSync(file,JSON.stringify([print]),{mode:0o600});
 assert.match(result(),/较开盘 -2%/);
 fs.chmodSync(file,0o644);
 assert.doesNotMatch(result(),/较开盘/);
});
test('market summary reuses original sector ladder, preserves missing/tied roles and rejects cross-batch comparisons',()=>{
 function inspect(S){
  const {results,context:published}=runProducers(S,now);
  const grouped=groupLimits(S,now);
  const market=context(grouped,results,now).market;
  assert.deepEqual(published.market,market);
  assert.deepEqual(context({...grouped,ztGroupingSource:{...S.ztPoolSourceStatus}},results,now).market,[]);
  assert.deepEqual(context(grouped,results,stamp('15:00')).market,[]);
  return market.join(' ');
 }
 assert.match(inspect(fixture()),/电池·储能.*龙头 招商银行 7 板.*龙二 首创环保 3 板.*中军 中国联通 2 板/);
 const tied=fixture([2,2]);
 tied.ztPool[1].amount=tied.ztPool[0].amount;
 assert.match(inspect(tied),/龙头待核实/);
 const incomplete=fixture();
 incomplete.ztPool[0].streakCont=false;
 assert.match(inspect(incomplete),/梯队待核实/);
});
test('a missing, conflicting or partial breadth denominator cannot supply a market percentage',()=>{
 const at=stamp('14:50'),version='a'.repeat(64);
 const quality={scope:'roster-bound-A-share-publication',snapshotVersion:version,stockSnapshotAt:at,
  status:'observed-unverified',observed:200,universeSize:220,decisionEligible:true,
  oldestQuoteAt:at-1000,byDirection:{up:100,down:50,flat:50}};
 const S={day,stocksAt:at,stocksVersion:version,breadth:{
  up:100,down:50,n:200,avg:.5,day,at:at-1000,breadthQuality:quality}};
 assert.match(context(S,{},now).market.join(' '),/200 只样本，上涨 100 只，下跌 50 只，平盘 50 只/);
 for(const patch of [{n:201},{day:'2026-12-24'},{up:101},{breadthQuality:null}]){
  assert.deepEqual(context({...S,breadth:{...S.breadth,...patch}}, {},now).market,[]);
 }
 assert.deepEqual(context({...S,imported:true},{},now),{auction:[],market:[]});
});
