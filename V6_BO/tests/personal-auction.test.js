'use strict';
// Offline fixtures, never passed to the scheduler, learning or delivery.
// Rule anchors: f70ee23781e88556096b0f6855b3511302681466, V6_BO/server.js
// 7052–7293, 7374–7624, 16727–17045, 17093–17257 and 17319–17642.
const test=require('node:test');
const assert=require('node:assert/strict');
const {auctionPhase,captureAuction}=require('../src/selection/auction-capture');
const {evaluateAuction}=require('../src/selection/auction');
const {scoreSmoothOf,previousDay}=require('../src/selection/auction-common');
const day='2026-11-26',code='600007';
const clock=t=>Date.parse(day+'T'+t+'+08:00');
function sample(t='09:25:45'){
 const now=clock(t),close=t>'15:00:00',price=close?12.1:10.4;
 const row={code,name:'测试证券',price,preClose:close?11.2:10,open:price,pct:close?8.04:4,
  turnover:3,volume:38461538,amount:4e8,floatCap:1e10,tradeDate:day,priceBasis:'unadjusted',
  quoteAt:close?clock('15:00:30'):now-1500,receivedAt:now-1000,quoteSource:'eastmoney',
  speed:0.345,speedStatus:'reported',listedDate:'2000-01-01',sector:'半导体'};
 const state={day,stocks:[row],stocksAt:now-500,stocksVersion:'d'.repeat(64),klines:new Map(),
  sectors:[{name:'半导体',leaderCode:code}],sectorHistory:{},ztBySector:{},ztPool:[]};
 if(close)state.klines.set(code,{code,adjust:'qfq',frequency:'1d',src:'em',receivedAt:now-30000,
  rows:[10,10.6,11.2,12.1].map((close,i)=>({date:'2026-11-'+(23+i),open:close,high:close,low:close,close,volume:1e6}))});
 return {state,now,row};
}
function denied(row){
 for(const k of ['canTrade','canNotify','canRecommend','learningEligible'])assert.equal(row[k],false);
}
test('北京时间竞价阶段，节假日及错误批次不补造结果',()=>{
 const times=['09:14:59','09:15:00','09:19:59','09:20:00','09:24:59','09:25:00','09:29:59','09:30:00'];
 assert.deepEqual(times.map(t=>auctionPhase(clock(t))),[0,1,1,2,2,3,3,0]);
 assert.equal(auctionPhase(Date.parse('2026-10-01T09:25:01+08:00')),0);
 for(const override of [{day:'2026-11-25'},{stocksVersion:'bad'},{stocksAt:clock('09:29:00')},
   {imported:true},{stocks:[]},{sourceConflict:true}]){
  const {state,now}=sample();
  for(const pool of Object.values(evaluateAuction({...state,...override},now))){
   assert.equal(pool.status,'unavailable');
   assert.equal(pool.count,null);
   assert.ok(pool.missing.length);
   assert.deepEqual(pool.items,[]);
  }
 }
});
test('9:15–9:25 只用同期指示价，不把未撮合或缺分时当作零命中',()=>{
 for(const t of ['09:16:15','09:21:15']){
  const {state,now,row}=sample(t);
  assert.equal(evaluateAuction(state,now).auction.status,'unavailable');
  state.auctionTape={day,indicativeObserved:[{...row,day,source:'东方财富竞价分时',
   knownAt:row.receivedAt,openPct:row.pct}]};
  const result=evaluateAuction(state,now).auction;
  assert.equal(result.status,'partial');
  assert.equal(result.count,null);
  assert.ok(result.missing.includes('竞价未完成撮合'));
  const hit=result.items[0];
  assert.equal(hit.auctionScore,16);
  assert.equal(hit.openingEvidence,null);
  assert.ok(hit.risk.includes('竞价额排名未知'));
  denied(hit);
  state.auctionTape.indicativeObserved[0].knownAt=now+100;
  assert.equal(evaluateAuction(state,now).auction.items.length,0);
 }
});
test('开盘字段和共振原始分值、可复核的理由及禁发状态，不写回原件',()=>{
 const {state,now,row}=sample();
 const original=structuredClone(state);
 const result=evaluateAuction(state,now).auction;
 assert.deepEqual(state,original);
 assert.deepEqual(evaluateAuction(state,now).auction,result);
 assert.equal(result.status,'partial');
 assert.equal(result.count,null);
 assert.equal(result.auctionEvidence.phase,3);
 const hit=result.items[0];
 // +10 (2–5.5%), +25 (top percentile), +6 (float). Composite 41×.9+18+8.
 assert.equal(hit.auctionScore,41);
 assert.equal(hit.rawScore,63);
 assert.equal(hit.score,63);
 assert.equal(hit.openingEvidence.quoteAt,row.quoteAt);
 assert.equal(hit.openingEvidence.amount,row.amount);
 assert.equal(hit.auctionInputStatus,'provider-opening-field');
 assert.ok(hit.factors.includes('竞价涨幅黄金区'));
 assert.ok(hit.reasons.includes('竞价得分 41'));
 assert.ok(hit.risk.includes('竞价资金证据待核验'));
 assert.equal(hit.probTodayMeta.calibrationCertified,false);
 assert.equal(hit.probNd,null);
 denied(hit);
});
test('撤单陷阱按原规则减 22 分，拒用未来分时',()=>{
 const {state,now,row}=sample();
 const ticks={code,tradeDate:day,quoteSource:'eastmoney-auction',preClose:10,receivedAt:row.receivedAt,
  bars:[{t:'09:18',price:10.59},{t:'09:19',price:10.7},{t:'09:20',price:10.45},{t:'09:21',price:10.4}]};
 for(const b of ticks.bars)b.quoteAt=clock(b.t+':00');
 state.auctionTicks={[code]:{data:ticks}};
 const hit=evaluateAuction(state,now).auction.items[0];
 assert.equal(hit.auctionScore,19);
 assert.equal(hit.score,43);
 assert.ok(hit.factors.includes('竞价指示价冲高回落'));
 assert.match(hit.risk.join(' '),/9:20后回落/);
 ticks.bars.at(-1).t='09:29';
 assert.equal(evaluateAuction(state,now).auction.items[0].auctionScore,41);
});
test('冲突、撤销、错日、重复、次新和缺上市日期不得给出竞价强势证据',()=>{
 for(const override of [{revoked:true},{mock:true},{quoteAt:null},{tradeDate:'2026-11-25'},
   {name:'*ST测试'},{amount:null},{price:10.5},{floatCap:30e8},{listedDate:null},{listedDate:'2026-11-21'}]){
  const {state,row,now}=sample();
  Object.assign(row,override);
  const result=evaluateAuction(state,now).auction;
  assert.equal(result.count,null);
  assert.ok(!result.items.some(x=>x.auctionScore!=null));
 }
 const {state,row,now}=sample();
 state.stocks.push({...row});
 assert.equal(evaluateAuction(state,now).auction.items.length,0);
});
test('不拿盘中累计成交额补算竞价，原件只供同日比对，副本不能证明覆盖',()=>{
 const opening=sample(),later=sample('10:00:00');
 const {state,now}=later;
 assert.equal(captureAuction(state,state.stocksAt,now),null);
 assert.equal(evaluateAuction(state,now).auction.items[0].auctionInputStatus,'sector-only');
 const original=captureAuction(opening.state,opening.state.stocksAt,opening.now);
 state.auction=structuredClone(original);
 later.row.amount=9e8;
 const result=evaluateAuction(state,now).auction;
 assert.equal(result.items[0].openingEvidence.amount,4e8);
 assert.equal(result.count,null);
 assert.ok(result.missing.some(x=>x.includes('开盘凭证')));
 state.auction.date='20261125';
 assert.equal(evaluateAuction(state,now).auction.items[0].auctionScore,null);
});
test('盘中动量维持原量价、涨速和流通盘门槛，保留基础行情时效',()=>{
 const {state,now}=sample('10:00:00');
 const result=evaluateAuction(state,now+60000).intraday;
 const hit=result.items[0];
 assert.equal(result.status,'partial');
 assert.equal(hit.quoteUse,'base-research-only');
 assert.equal(hit.score,25);
 assert.equal(hit.mainInflow,null);
 assert.equal(hit.mainPct,null);
 assert.equal(hit.speedObservation.value,0.345);
 denied(hit);
 assert.equal(evaluateAuction(state,now+610000).intraday.items.length,0);
 assert.equal(evaluateAuction(state,clock('11:45:00')).intraday.status,'unavailable');
 for(const override of [{pct:8},{speed:-0.01},{speed:null},{turnover:1.99},{turnover:15.1},
   {amount:199999999},{floatCap:34.99e8},{imported:true},{revoked:true}]){
  const f=sample('10:00:00');
  Object.assign(f.row,override);
  const rejected=evaluateAuction(f.state,f.now).intraday;
  assert.equal(rejected.items.length,0);
  assert.equal(rejected.count,null);
 }
});
test('三日异动按四根收盘价计算，跨日、错股、撤销、复权冲突或未来数据不可用',()=>{
 const {state,now}=sample('15:45:00');
 const hit=evaluateAuction(state,now).movement.items[0];
 assert.equal(hit.gain,21);
 assert.equal(hit.threshold,20);
 assert.equal(hit.status,'top');
 assert.equal(hit.historyEvidence.startDay,'2026-11-23');
 assert.equal(hit.historyEvidence.endDay,day);
 denied(hit);
 for(const mutate of [k=>k.code='600008',k=>k.rows[0].date='2026-11-20',k=>k.receivedAt=now+1,
   k=>k.adjust='hfq',k=>k.rows[2].revoked=true,k=>k.rows[0].knownAt=now+1,k=>k.imported=true]){
  const copy=structuredClone(state);
  mutate(copy.klines.get(code));
  const result=evaluateAuction(copy,now).movement;
  assert.equal(result.items.length,0);
  assert.equal(result.count,null);
 }
});
test('平滑仅读取已提交历史，不原地更新，不读取未来值',()=>{
 const at=clock('10:00:00');
 const point=Object.freeze({at,ema:40,hist:Object.freeze([36,40])});
 const state={scoreSmooth:new Map([[code,point]])};
 assert.equal(scoreSmoothOf(code,60,state,at+1000).score,51);
 assert.equal(scoreSmoothOf(code,60,state,at-1000).score,60);
 assert.equal(previousDay('2026-11-23'),'2026-11-20');
});
