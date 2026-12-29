'use strict';
// Synthetic arithmetic for producer regression only. The archived calendar
// supplies dates. Nothing is added to a learning library or public dataset.
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateBoards}=require('../src/selection/boards');
const {evaluateWash}=require('../src/selection/wash');
const {dailyModels}=require('../src/selection/daily-models');
const {shortlineResult}=require('../src/selection/shortline');
const {preseal}=require('../src/selection/preseal');
const {conditions,nextPlanUniverse}=require('../src/selection/conditions');
const {fixture,day,compact,now,stamp}=require('./fixtures/personal-relay.cjs');
const {archiveBook}=require('../src/server/personal-daily-store');
const LA=require('../learnall'),ZP=require('../ztpre');
const dates=archiveBook(now).dates.slice(-95),code='600007',name='隔离样本',tick=stamp('10:01');
const bars=()=>dates.map((date,i)=>{
 const close=i===94?10.4:10;
 return {date,open:10,high:close+.1,low:9.9,close,volume:1e6,turnover:4,pct:i===94?4:0,amount:close*1e6};
});
function series(){
 return {code,name,rows:bars(),source:'offline-contract',sourceAt:stamp('15:00'),
   receivedAt:stamp('15:18'),priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:'CNY',floatCap:50e8};
}
function dailyState(){
 const k=series(),f=LA.extractFeatures(k.rows,k.rows.length-1,{limitPct:10,code,name});
 const model={...LA.freshDb(),n:200,hits:40,hitsZt:20,updatedAt:tick,rules:{zt:{},up3:{}}};
 model.stat['S:0:'+LA.binIdx(0,f[LA.DIMS[0].key])]=[100,30,15];
 const ztModel={...ZP.newDb(),n:200,zt:20,hit:40,baseZt:0.1,baseHit:0.2,updatedAt:tick};
 return {day,model,ztModel,dailyCoverageComplete:false,klines:new Map([[code,k]])};
}
function market(){
 const sec='行业甲',bk='BK0001',source=tick-3000,at=tick-1000;
 const q={code,name,quoteAt:source,receivedAt:at,quoteSource:'tencent',tradeDate:day,priceBasis:'unadjusted',
   volume:1e6,volumeUnit:'shares',price:10.4,pct:4,turnover:5,amount:3e8,amountUnit:'CNY',floatCap:60e8,preClose:10};
 const leader={code:'600000',name:'样本甲',amount:5e8,sector:sec,limitUpCount:3,tradeDate:day,
   src:'em',sourceTradeDate:day,receivedAt:at};
 const ztPool=[leader,{...leader,code:'600008',name:'样本乙',limitUpCount:1}];
 const receipt={status:'ready',sourceTradeDate:day,requestedTradeDate:day,receivedAt:at};
 const members=[leader.code,code].map(code=>({code,boardCode:bk,membershipStatus:'observed',
  source:'eastmoney',membershipQuoteAt:source,receivedAt:at}));
 const k={...series(),sourceAt:source,receivedAt:at};
 return {day,ztDay:compact,ztPool,ztBySector:{[sec]:ztPool},ztDayProbed:true,ztPoolFetchOk:true,
  ztGroupingSource:receipt,ztPoolSourceStatus:receipt,ztPoolFetchedAt:at,
  stocks:[q],stocksAt:at,stocksVersion:'a'.repeat(64),sectors:[{name:sec,code:bk,pct:4}],
  boardMembers:new Map([[bk,members]]),klines:new Map([[code,k]]),industry:{[code]:sec}};
}
function shortline(){
 const scope='同花顺沪深主板、创业板和科创板池',source='同花顺涨停聚焦';
 const records=[{symbol:code,firstSealTime:'09:40:00',lastSealTime:'09:58:00'}];
 const sealed={tradeDate:day,totalCount:1,records,scope,source,complete:true};
 const prior={scope,source,day:dates.at(-2),knownAt:stamp('15:30')-86400000,sha256:'a'.repeat(64),codes:[code,'600008']};
 const packet={pool:{receivedAt:tick-1000,value:{sealed,down:4}},errors:[],
  index:{source:'sina-index',receivedAt:tick-1000,value:bars().slice(-21)}};
 return {prior,packet};
}
function conditionsState(){
 const state=fixture([1]),row=state.ztPool[0];
 Object.assign(row,{code,name,floatCap:50e8});
 state.klines=new Map([[code,series()]]);
 return state;
}
function washState(){
 const s=market();
 const rows=dates.slice(-60).map((date,i)=>{
  const close=i===59?12.1:+(10+i*.04).toFixed(2),open=i===59?12.11:close-.03;
  return {date,open,high:close+.03,low:close-.15,close,volume:i>54?1e7:15e6,
   pct:i===59?-1.79:.35,amount:close*(i>54?1e7:15e6)};
 });
 const k={...series(),rows,source:'eastmoney',amountMethod:'reported'};
 s.klines.set(code,k);
 s.stocksAt=now-500;
 Object.assign(s.stocks[0],{quoteAt:stamp('15:00'),receivedAt:stamp('15:00')+500,
  price:12.1,preClose:12.32,pct:-1.79,amount:121e6,volume:1e7});
 const data={tradeDate:day,source:'eastmoney',sourceTimestamp:now-5000,retrievedAt:now-1000,
  today:4e6,mainPct:3.31,fundsUnit:'CNY'};
 return {...s,newsRisk:new Map([[code,{code,status:'available',matches:[],canRecommend:true,checkedAt:now-400}]]),
  flowByCode:new Map([[code,{data}]]),coverageComplete:true};
}
test('board membership, leadership, spread points and intraday breakout remain independent',()=>{
 const s=market(),before=structuredClone(s);
 const {pre,buzhang}=evaluateBoards(s,tick);
 assert.deepEqual(s,before);
 for(const [pool,score] of [[pre,59],[buzhang,63]]){
  assert.equal(pool.status,'partial'); // leader is not in the quote scope
  assert.equal(pool.quoteCoverage.missing,1);
  assert.equal(pool.items.length,1);
  const [r]=pool.items;
  assert.equal(r.code,code);
  assert.equal(r.prob,score);
  assert.equal(r.leaderLb,3);
  assert.equal(r.boardLink.status,'observed');
  assert.equal(r.boardLink.canNotify,false);
  assert.equal(r.boardLink.leaderCode,'600000');
  assert.ok(r.conditionEvidence.every(c=>c.updatedAt===tick));
 }
 assert.match(buzhang.items[0].reason,/龙头样本甲3板扩散/);
 assert.equal(buzhang.items[0].mainInflow,null);
});
test('missing seal groups, invalid member receipts or future bars cannot become results or a verified zero',()=>{
 for(const change of [s=>s.ztPool=[],s=>s.ztBySector={},s=>s.boardMembers.clear(),
   s=>s.boardMembers.get('BK0001')[1].receivedAt=tick+1,
   s=>s.stocks[0].quoteAt=tick+1,s=>s.stocks[0].riskWarning=true,s=>s.stocks[0].withdrawn=true]){
  const s=market();change(s);
  for(const pool of Object.values(evaluateBoards(s,tick))){
   assert.notEqual(pool.status,'complete');assert.equal(pool.items.length,0);assert.ok(pool.missing.length);
  }
 }
 for(const change of [k=>k.rows.at(-1).date='2026-12-28',k=>k.imported=true,k=>k.sourceAt=tick+1]){
  const s=market();change(s.klines.get(code));const r=evaluateBoards(s,tick);
  assert.equal(r.pre.items.length,0);
  assert.equal(r.buzhang.items.length,1); // diffusion uses quotes and members
 }
});
test('daily model outputs match original predictors and remain partial without full coverage',()=>{
 const s=dailyState(),rows=s.klines.get(code).rows;
 const {scan,ztpre}=dailyModels(s,now);
 const raw=LA.predictML(LA.extractFeatures(rows,rows.length-1,{code,name,limitPct:10}),s.model,'zt');
 const other=ZP.predict(ZP.extract(rows,rows.length-1),s.ztModel);
 assert.ok(raw.p>raw.base);
 assert.equal(scan.items[0].ztP,+(raw.p*100).toFixed(1));
 assert.equal(scan.items[0].baseZt,10);
 assert.equal(ztpre.items[0].ztP,other.p);
 assert.equal(ztpre.items[0].lift,other.lift);
 for(const p of [scan,ztpre])assert.equal(p.status,'partial');
 s.model.updatedAt=now+1;delete s.ztModel;
 for(const p of Object.values(dailyModels(s,now)))assert.equal(p.status,'unavailable');
 for(const change of [k=>k.imported=true,k=>k.source='WB122',k=>k.withdrawn=true,k=>k.sourceAt=now+1,
   k=>k.volumeUnit='unverified',k=>k.rows.at(-1).symbol='600008']){
  const x=dailyState();change(x.klines.get(code));
  for(const r of Object.values(dailyModels(x,now))){
   assert.equal(r.items.length,0);assert.notEqual(r.status,'complete');assert.ok(r.missing.length);
  }
 }
});
test('shortline compares adjacent pools and the original 21-session index independently',()=>{
 const read=s=>shortlineResult({},day,s.prior,s.packet,tick);
 const r=read(shortline());
 assert.equal(r.strongPositiveRate,.5);assert.equal(r.cycle.stage,'亢奋期');
 assert.equal(r.timing.pass,true);assert.equal(r.timing.ma20,10.02);
 assert.equal(r.completeForScope,false);assert.equal(r.canNotify,false);
 for(const change of [s=>s.packet.index.withdrawn=true,s=>s.packet.index.value.at(-1).mock=true,
   s=>s.packet.index.value.at(-1).receivedAt=tick+1,s=>s.packet.index.value.shift()]){
  const s=shortline();change(s);const bad=read(s);
  assert.equal(bad.timing.pass,null);assert.equal(bad.strongPositiveRate,.5);
 }
 for(const change of [s=>s.packet.pool.value.sealed.withdrawn=true,s=>s.prior.scope='其他范围',
   s=>s.prior.day=dates.at(-3),s=>s.prior.knownAt=tick+1,s=>s.packet.pool.value.sealed.totalCount=2]){
  const s=shortline();change(s);const bad=read(s);
  assert.equal(bad.strongPositiveRate,null);assert.equal(bad.timing.pass,true);
 }
});
test('preseal keeps the original event clock and never backfills a late or withdrawn discovery',()=>{
 const s=fixture([1]),z=s.ztPool[0];
 assert.equal(preseal(s,now).status,'unavailable');
 s.auctionLog=[];s.ztSentLog=[{code:z.code,name:z.name,type:'rush',at:stamp('09:35')}];
 const r=preseal(s,now);
 assert.equal(r.status,'partial');assert.equal(r.items[0].priorAt,stamp('09:35'));
 assert.equal(r.items[0].firstSealAt,stamp('09:50'));
 s.ztSentLog[0].at=stamp('09:50');assert.equal(preseal(s,now).items[0].priorAt,null);
 Object.assign(s.ztSentLog[0],{at:stamp('09:35'),withdrawn:true});
 assert.equal(preseal(s,now).items.length,0);
 z.factEvidence.observedAt++;assert.equal(preseal(s,now).status,'insufficient');
});
test('four-pool union preserves priority and never treats unknown criteria as a failed match',()=>{
 const s=conditionsState(),z=s.ztPool[0];
 s.buzhang={items:[z,{...z,code:'600009'}]};
 s.bigMoney={items:[z,{...z,code:'600010'}]};
 s.trendPool=[z,{...z,code:'600028'}];
 const rows=nextPlanUniverse(s,now);
 assert.deepEqual(rows.map(x=>x.from),['涨停','补涨','大单','趋势']);
 assert.equal(rows[0].floatCap,50e8);assert.equal(rows[0].planFunds,null);
 const result=conditions(s,now,rows);
 assert.equal(result.status,'partial');assert.equal(result.evaluated,1);assert.equal(result.undecided,1);
 assert.equal(result.items.length,0);
 for(const flags of [{repairResearchOnly:true},{withdrawn:true},{symbol:'600008'},
   {sourceTradeDate:dates.at(-2)},{riskWarning:true},{floatCap:39e8}]){
  const input=conditionsState();Object.assign(input.ztPool[0],flags);
  assert.equal(nextPlanUniverse(input,now).length,0);
  assert.equal(conditions(input,now).status,'unavailable');
 }
});
test('wash uses independent repair, dated news and main flow checks',()=>{
 const result=evaluateWash(washState(),now);
 assert.equal(result.judged,1);assert.equal(result.items.length,1);
 const row=result.items[0];
 assert.equal(row.signal,'洗盘');assert.equal(row.score,6);
 assert.equal(row.repairSignal.state,'repair_candidate');
 assert.equal(row.washInputs.flowAt,now-5000);
 assert.equal(row.repairSignal.eligibleForPlanReview,false);
 for(const change of [s=>s.flowByCode.clear(),s=>s.newsRisk.clear(),s=>s.stocks[0].quoteAt=now+1,
   s=>s.stocks[0].tradeDate=dates.at(-2),s=>s.klines.get(code).sourceAt=now+1,
   s=>delete s.newsRisk.get(code).checkedAt,s=>s.newsRisk.get(code).withdrawn=true,
   s=>s.flowByCode.get(code).data.withdrawn=true,s=>s.flowByCode.get(code).data.sourceTimestamp=now-15001]){
  const s=washState();change(s);const evaluated=evaluateWash(s,now);
  assert.equal(evaluated.items.length,0);assert.notEqual(evaluated.status,'complete');
 }
 const blocked=washState();blocked.newsRisk.get(code).matches.push({type:'negative'});
 assert.equal(evaluateWash(blocked,now).items.length,0);
});
