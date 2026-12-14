'use strict';
// DTL 36.h engineering controls. Synthetic prices exercise the repository's
// pending baseline table, never an official rule audit or real fill evidence.
const test=require('node:test');
const assert=require('node:assert/strict');
const session=require('../src/strategy/historical-session');
const browser=require('../../V6_WEB/src/vendor/historical-session');
const {replayStrategyPortfolios,describeStrategyComparison}=require('../src/core/strategy-portfolio-lab');
const {classifyLimitLadder}=require('../src/strategy/research-v2-limit-ladder-engine');
const {replayPaperAccount}=require('../src/core/paper-replay');

function history(symbol,market,date,index=28) {
 const days=[date];
 for (const step of [-1,1]) {
  const cursor=new Date(date+'T00:00:00Z');
  for (let remaining=step<0?index:43-index;remaining;) {
   cursor.setUTCDate(cursor.getUTCDate()+step);
   if ([0,6].includes(cursor.getUTCDay())) continue;
   days[step<0?'unshift':'push'](cursor.toISOString().slice(0,10));remaining--;
  }
 }
 return {symbol,market,bars:days.map(date=>({date,open:10,high:10.2,low:9.9,close:10,
  volume:1000000,isST:false,suspended:false,tradable:true}))};
}
function opening(stock,day,open,extra={}) {
 Object.assign(stock.bars[day],{open,high:Math.max(10,open),low:Math.min(10,open)},extra);
 return stock;
}
function scannerHistory(stock) {
 const pack=require('../strategies/a-share-strategy-pack.json');
 for (const bar of stock.bars)
  bar.factors={...Object.fromEntries(pack.strategies.flatMap(s=>s.rules.map(r=>[r.field,90]))),riskScore:0,amount:1e8};
 return {source:'simulated',asOf:stock.bars.at(-1).date,stocks:[stock]};
}
function ledgerReport(ledger,stock){
 const frozen=structuredClone(stock);
 const r=ledger({stocks:[stock],start:27,end:31,topN:1,holdDays:1,source:'simulated',
  selectCandidates:(_,day)=>day===27?[stock.symbol]:[],slippageBps:0,feeBps:0,sellTaxBps:0});
 assert.deepEqual(stock,frozen);
 return r;
}
for (const engine of ['position-ledger-backtest','research-v2-position-ledger-backtest']){
 const {ledgerBacktest}=require('../src/strategy/'+engine);
 test(engine+' applies the opening day rule and retains supplied boundaries',()=>{
  const buy=(date,extra={})=>ledgerReport(ledgerBacktest,opening(history('300001','chinext',date),28,11,extra))
   .orders.find(o=>o.day===28&&o.side==='buy');
  assert.equal(buy('2020-08-21').status,'blocked');
  assert.equal(buy('2020-08-24').status,'filled');
  assert.equal(buy('2020-08-24',{limitPct:10}).status,'blocked');
  assert.equal(buy('2020-08-21',{limitPct:20}).status,'filled');
  assert.equal(buy('2020-08-24',{upperLimit:11}).status,'blocked');
  assert.equal(buy('2020-08-24',{limitPct:null}).status,'blocked');
  assert.equal(buy('2020-08-24',{ipoNoLimit:true}).status,'blocked');
 });
 test(engine+' applies the exit-day ST regime without relaxing entry rules',()=>{
  for(const [symbol,market,date,status] of [
   ['600000','main','2026-07-03','blocked'],['600000','main','2026-07-06','filled'],
   ['300001','chinext','2020-08-21','blocked'],['300001','chinext','2020-08-24','filled'],
   ['688001','star','2026-07-06','filled'],['830799','bse','2026-07-06','filled']]){
   const stock=opening(history(symbol,market,date,29),29,9.5,{isST:true});
   const r=ledgerReport(ledgerBacktest,stock);
   assert.equal(r.orders.find(o=>o.side==='buy'&&o.day===28).status,'filled');
   assert.equal(r.orders.find(o=>o.side==='sell'&&o.day===29).status,status,symbol+' '+date);
   assert.equal(r.trades[0].sellDay,status==='blocked'?30:29);
   stock.bars[28].isST=true;
   assert.equal(ledgerReport(ledgerBacktest,stock).orders.find(o=>o.side==='buy'&&o.day===28).status,'blocked');
  }
 });
 test(engine+' rejects unsupported dates, board conflicts and non-stock defaults',()=>{
  for(const stock of [
   history('830799','bse','2021-11-12'),history('688001','star','2019-07-19'),
   history('300001','main','2020-08-24'),history('123456','main','2026-07-06'),
   {...history('600000','main','2026-07-06'),securityType:'ETF'},
   {...history('600000','main','2026-07-06'),code:'000001'},
   opening(history('600000','main','2026-07-06'),28,10,{market:'star'}),
   opening(history('600000','main','2026-07-06'),28,10,{noPriceLimit:null}),
   opening(history('600000','main','2026-07-06'),28,10,{limitKnownAt:Date.parse('2026-07-06T09:30:01+08:00')})]){
   const buy=ledgerReport(ledgerBacktest,stock).orders.find(o=>o.day===28&&o.side==='buy');
   assert.equal(buy.status,'blocked',stock.symbol+' '+stock.bars[28].date);
  }
 });
 test(engine+' consumes only timely opening evidence from the correct security',()=>{
  const open=Date.parse('2020-08-24T09:30:00+08:00'),late=open+1000;
  const variants=[
   ['late previous close',s=>{s.bars[27].knownAt=late}],
   ['unknown previous receipt',s=>{s.bars[27].knownAt=null}],
   ['wrong prior symbol',s=>{s.bars[27].symbol='600000'}],
   ['conflicting prior aliases',s=>{Object.assign(s.bars[27],{symbol:s.symbol,code:'600000'})}],
   ['wrong current identity with explicit limit',s=>{Object.assign(s.bars[28],{symbol:'600000',upperLimit:12})}],
   ['conflicting current aliases with explicit rate',s=>{Object.assign(s.bars[28],{symbol:s.symbol,code:'600000',limitPct:20})}],
   ['late inherited limit',s=>{s.limitPct=20;s.limitKnownAt=late}],
   ['late inherited exemption',s=>{s.noLimit=false;s.limitKnownAt=late}],
   ...['isST','suspended','tradable'].map(key=>['late inherited '+key,s=>{
    s[key]=s.bars[28][key];delete s.bars[28][key];s.statusKnownAt=late;
   }]),
   ['known prior and current daily bar finalized later',s=>{
    Object.assign(s.bars[27],{knownAt:open,symbol:s.symbol,code:s.symbol});
    Object.assign(s.bars[28],{knownAt:late+36000000,statusKnownAt:open});
   },'filled'],
   ['daily over later stock status and rate',s=>{
    Object.assign(s,{isST:true,statusKnownAt:late,limitPct:10,limitKnownAt:late});
    Object.assign(s.bars[28],{statusKnownAt:open,limitPct:20,limitKnownAt:open});
   },'filled'],
   ['explicit limit consumes neither stale prior nor late stock rate',s=>{
    Object.assign(s,{limitPct:10,limitKnownAt:late});s.bars[27].knownAt=late;
    Object.assign(s.bars[28],{upperLimit:12,limitKnownAt:open});
   },'filled'],
  ];
  for(const [name,change,expected='blocked'] of variants){
   const stock=opening(history('300001','chinext','2020-08-24'),28,11);
   change(stock);
   const buy=ledgerReport(ledgerBacktest,stock).orders.find(o=>o.day===28&&o.side==='buy');
   assert.equal(buy.status,expected,name+' '+buy.reason);
  }
  const sell=history('300001','chinext','2020-08-24');
  sell.bars[28].knownAt='2020-08-25T09:30:01+08:00';
  const r=ledgerReport(ledgerBacktest,sell);
  assert.equal(r.orders.find(o=>o.day===28&&o.side==='buy').status,'filled');
  assert.equal(r.orders.find(o=>o.day===29&&o.side==='sell').status,'blocked');
  assert.equal(r.trades[0].sellDay,30);
 });
}

test('portfolio and original scanner use the same historical limit, including code-only portfolios',()=>{
 for(const [date,status] of [['2020-08-21','blocked'],['2020-08-24','filled']]){
  const stock=opening(history('300001','chinext',date,32),32,11);
  const h=scannerHistory(stock);
  const d=stock.bars[31].date;
  const signals=[{system:'fourteen',symbol:stock.symbol,date:d,observedThrough:d,verdict:'pass',
   provenance:'fixture',evaluatorVersion:'control'}];
  const paper=replayPaperAccount(h,{startDay:32});
  assert.equal(paper.canTrade,false);
  assert.equal(paper.orders.find(o=>o.side==='buy'&&o.day===date)?.status,status,date+' scanner');
  for(const market of ['chinext',undefined]){
   stock.market=market;
   const r=replayStrategyPortfolios(h,signals);
   assert.equal(r.canTrade,false);
   assert.equal(r.systems.fourteen.orders.find(o=>o.side==='buy'&&o.date===date)?.status,status,date+' '+market);
   assert.throws(()=>describeStrategyComparison(h,{signals},{...r,executionModelVersion:'native-paper-prior-liquidity-daily-state-v3'}),/回放输入指纹/);
  }
 }
});

test('paper account checks new ST status at the entry open without preventing lawful exits',()=>{
 for(const [symbol,market,date] of [['600000','main','2026-07-03'],['600000','main','2026-07-06'],
  ['300001','chinext','2020-08-24'],['688001','star','2026-07-06']]){
  const s=opening(history(symbol,market,date,32),32,10.5,{isST:true});
  const r=replayPaperAccount(scannerHistory(s),{startDay:32});
  assert.equal(r.canTrade,false);
  assert.deepEqual(r.signals[0].picks,[symbol]);
  const buy=r.orders.find(o=>o.day===date&&o.side==='buy');
  assert.equal(buy.status,'blocked',symbol+' '+date);
  assert.match(buy.reason,/ST/);
 }
 for(const [date,status] of [['2026-07-03','blocked'],['2026-07-06','filled']]){
  const s=opening(history('600000','main',date,34),34,9.5,{isST:true});
  s.bars[33].isST=true;
  const r=replayPaperAccount(scannerHistory(s),{startDay:32});
  assert.equal(r.orders.find(o=>o.day===s.bars[32].date&&o.side==='buy').status,'filled');
  assert.equal(r.orders.find(o=>o.day===date&&o.side==='sell').status,status,date);
  if(status==='blocked')assert.equal(r.orders.find(o=>o.day===s.bars[35].date&&o.side==='sell').status,'filled');
 }
});

test('dated ladder, backend and browser classify the same observed close against the opening regime',()=>{
 for (const [date,upper] of [['2020-08-21',11],['2020-08-24',12]]) {
  const s=opening(history('300001','chinext',date,43),43,11,{close:11});
  for (const engine of [session,browser]){
   const lock=engine.atLockedLimit(s.bars[43],s.bars[42],s,'buy');
   assert.equal(lock.boundary,upper);
   assert.equal(lock.blocked,upper===11);
   assert.equal(engine.limitPct(s,date),upper===11?10:20);
   for(const bad of [null,'2020-02-30',undefined])
    assert.equal(engine.atLockedLimit({...s.bars[43],date:bad},s.bars[42],s,'buy').blocked,true);
  }
  assert.equal(classifyLimitLadder(s).streak,upper===11?1:0);
 }
});

test('standalone Web research queues actual next-open orders across the reform',async()=>{
 const {runStrategyResearch}=await import('../../V6_WEB/src/strategy-research.mjs');
 for(const [date,status] of [['2020-08-21','blocked'],['2020-08-24','filled']]){
  const stock=history('300001','chinext',date,21);
  Object.assign(stock.bars[20],{open:10.5,close:10.5,high:10.7,low:10.3});
  opening(stock,21,11.55,{close:10.5,low:10.2});
  const inputs={source:'simulated',asOf:stock.bars.at(-1).date+'T15:10:00+08:00',stocks:[stock]};
  const run=()=>runStrategyResearch(inputs,{strategyId:'donchian20_atr',initialCash:100000});
  const report=run();
  assert.equal(report.autoTrade,false);
  assert.equal(report.liveVerified,false);
  assert.equal(report.orders.find(o=>o.side==='buy'&&o.date===date)?.status,status,date);
  stock.bars[21].isST=null;
  assert.equal(run().orders.find(o=>o.side==='buy'&&o.date===date)?.status,'blocked');
 }
});

test('standalone dated quotes use the same board and opening clock, never a stale or unsupported rule',()=>{
 const prior={close:10};
 for (const engine of [session,browser]) {
  const s={code:'300001',market:'chinext'};
  const bar={date:'2020-08-21',open:11};
  assert.equal(engine.atLockedLimit(bar,prior,s,'buy').blocked,true);
  const date='2020-08-24',open=Date.parse(date+'T09:30:00+08:00');
  const after={...bar,date,limitKnownAt:open,statusKnownAt:date+'T09:30:00+08:00'};
  assert.equal(engine.atLockedLimit(after,prior,s,'buy').blocked,false);
  for(const extra of [{limitKnownAt:open+1},{statusKnownAt:open+1},{statusKnownAt:null},{securityType:'bond'},
   {noLimit:true},{noPriceLimit:'false'},{symbol:'000001'},{board:'main'},{isST:null},{date:null}])
   assert.equal(engine.atLockedLimit({...after,...extra},prior,s,'buy').blocked,true,JSON.stringify(extra));
  assert.equal(engine.atLockedLimit(after,prior,{code:'300001'},'buy').blocked,true,'no board declaration');
  assert.equal(engine.atLockedLimit({...after,noLimit:false},prior,{...s,noLimit:true},'buy').blocked,false);
  assert.equal(engine.atLockedLimit(after,{...prior,date},s,'buy').blocked,true,'same-day prior');
  assert.equal(engine.limitPct({...s,limitPct:20},'2020-02-30'),null);
  assert.equal(engine.limitPct({...s,limitPct:20},date,{symbol:'600000'}),null);
  assert.equal(engine.atLockedLimit({...after,corporateAction:{referenceClose:10}},
   {close:8,knownAt:open+1},s,'buy').boundary,12,'a valid separate reference supersedes the closing quote');
  assert.equal(engine.atLockedLimit({...after,open:12},prior,{market:'chinext'},'buy').boundary,12);
  assert.equal(engine.atLockedLimit(bar,prior,{market:'chinext'},'buy').boundary,11);
 }
});

test('undeclared mathematical portfolios still bind dated board rules and never use a later unlock',()=>{
 for(const [date,status] of [['2020-08-21','blocked'],['2020-08-24','filled']]){
  const s=opening(history('300001',undefined,date,32),32,11);
  for(const bar of s.bars)delete bar.isST;
  const day=s.bars[31].date;
  const h={source:'simulated',asOf:s.bars.at(-1).date,stocks:[s]};
  const r=replayStrategyPortfolios(h,[{system:'fourteen',symbol:s.symbol,date:day,observedThrough:day,
   verdict:'pass',provenance:'fixture',evaluatorVersion:'control'}]);
  const first=r.systems.fourteen.orders[0];
  assert.equal(first.side,'buy');assert.equal(first.status,status);
  assert.equal(r.canTrade,false);
 }
});

test('a code-only portfolio cannot ignore an explicit wrong or late closing reference',()=>{
 const s=opening(history('300001',undefined,'2020-08-24',32),32,11);
 for(const bar of s.bars)delete bar.isST;
 const day=s.bars[31].date,open=Date.parse('2020-08-24T09:30:00+08:00');
 const h={source:'simulated',asOf:s.bars.at(-1).date,stocks:[s]};
 const order=()=>replayStrategyPortfolios(h,[{system:'fourteen',symbol:s.symbol,date:day,observedThrough:day,
  verdict:'pass',provenance:'fixture',evaluatorVersion:'control'}]).systems.fourteen.orders[0];
 s.bars[31].knownAt=open+1;
 assert.equal(order().status,'blocked');
 s.bars[31].knownAt=open;
 assert.equal(order().status,'filled');
 delete s.bars[31].knownAt;s.bars[31].code='600000';
 assert.equal(order().status,'blocked');
 s.bars[31].code=s.symbol;
 assert.equal(order().status,'filled');
});
