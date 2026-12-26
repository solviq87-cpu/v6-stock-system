'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {executionCapacity:capacity}=require('../src/core/execution-risk');
const backend=require('../src/strategy/historical-session');
const browser=require('../../V6_WEB/src/vendor/historical-session');
const stock={market:'main',volumeUnit:'shares'},prior={close:10,volume:100000,amount:1000000};
const cap={maxParticipationPct:1};
const both=(bar,previous,security,side)=>{
 const a=backend.atLockedLimit(bar,previous,security,side),b=browser.atLockedLimit(bar,previous,security,side);
 assert.deepEqual(a,b);return a;
};

test('invalid requested shares and lot size cannot create a historical fill',()=>{
 for(const qty of [NaN,Infinity,-1,1.5,'100',Number.MAX_SAFE_INTEGER+1]){
  assert.equal(capacity(stock,prior,qty,100,cap).shares,0);
  assert.equal(capacity(stock,prior,qty,100).shares,0);
 }
 for(const lot of [0,-1,NaN,Infinity,1.5,'100'])assert.equal(capacity(stock,prior,100,lot,cap).shares,0);
});

test('an explicit unknown prior-bar share unit cannot borrow the stock default',()=>{
 for(const unit of [null,'unknown','lots',''])assert.equal(capacity(stock,{...prior,volumeUnit:unit},1000,100,cap).shares,0);
 assert.equal(capacity(stock,prior,1000,100,cap).shares,1000);
 assert.equal(capacity({}, {...prior,volumeUnit:'shares'},1000,100,cap).shares,1000);
});

test('fractional and unsafe share volumes are not executable liquidity evidence',()=>{
 for(const volume of [100000.5,Number.MAX_SAFE_INTEGER+1,Infinity,-1,'100000',null]){
  assert.equal(capacity(stock,{...prior,volume},1000,100,cap).shares,0);
 }
 assert.equal(capacity(stock,{...prior,volume:0},1000,100,cap).shares,0);
});

test('explicit incompatible turnover units and estimated amount cannot satisfy a CNY threshold',()=>{
 const cfg={minPriorTurnover:500000};
 for(const amountUnit of [null,'unknown','USD','lots',''])assert.equal(capacity(stock,{...prior,amountUnit},100,100,cfg).shares,0);
 for(const amountBasis of [null,'estimated','adjusted-turnover'])assert.equal(capacity(stock,{...prior,amountBasis},100,100,cfg).shares,0);
 assert.equal(capacity({...stock,amountUnit:'USD'},prior,100,100,cfg).shares,0);
 assert.equal(capacity(stock,{...prior,amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover'},100,100,cfg).shares,100);
 // Historical research without explicit amount metadata keeps the existing legacy calculation.
 assert.equal(capacity(stock,prior,100,100,cfg).shares,100);
});

test('valid capacity stays bounded and retains odd-lot exit and optional-gate semantics',()=>{
 assert.equal(capacity(stock,prior,2000,100,cap).shares,1000);
 assert.equal(capacity(stock,prior,137,100,cap).shares,137);
 assert.equal(capacity(stock,{...prior,volume:9999},100,100,cap).shares,0);
 assert.deepEqual(capacity({},null,137,100),{shares:137,reason:null});
 assert.equal(capacity(stock,prior,0,100,cap).shares,0);
});

test('unknown or invalid opposite-side limit and contradictory pairs fail closed in both engines',()=>{
 for(const lowerLimit of [null,0,-1,NaN,'9',11,12])assert.equal(both({open:10,upperLimit:11,lowerLimit},prior,stock,'buy').blocked,true);
 for(const upperLimit of [null,0,-1,NaN,'11',9,8])assert.equal(both({open:10,upperLimit,lowerLimit:9},prior,stock,'sell').blocked,true);
 assert.equal(both({open:10,lowerLimit:12},prior,stock,'buy').blocked,true);
 assert.equal(both({open:10,upperLimit:8},prior,stock,'sell').blocked,true);
});

test('opening prices outside the explicitly observed opposite limit cannot be filled',()=>{
 const pair={upperLimit:11,lowerLimit:9};
 assert.equal(both({...pair,open:8.99},prior,stock,'buy').blocked,true);
 assert.equal(both({...pair,open:11.01},prior,stock,'sell').blocked,true);
 assert.equal(both({...pair,open:9},prior,stock,'buy').blocked,false);
 assert.equal(both({...pair,open:11},prior,stock,'sell').blocked,false);
});

test('invalid order direction cannot be interpreted as a sell',()=>{
 for(const side of [undefined,null,'hold','BUY',''])assert.equal(both({open:10,upperLimit:11,lowerLimit:9},prior,stock,side).blocked,true);
});

test('original one-sided limits, inferred board rules, ex-rights reference and opening causality remain',()=>{
 assert.deepEqual(both({open:10,upperLimit:11},null,{},'buy'),{blocked:false,boundary:11,reason:null});
 assert.equal(both({open:10,lowerLimit:9},null,{},'sell').blocked,false);
 assert.equal(both({open:11,low:10,high:11,close:10},prior,stock,'buy').blocked,true);
 assert.equal(both({open:9,high:10,low:9,close:10},prior,stock,'sell').blocked,true);
 assert.equal(both({open:10.99},prior,stock,'buy').blocked,false);
 assert.equal(both({open:9.01},prior,stock,'sell').blocked,false);
 assert.equal(both({open:5.5,corporateAction:{referenceClose:5}},prior,stock,'buy').boundary,5.5);
 assert.equal(both({open:10,upperLimit:null},prior,stock,'buy').blocked,true);
 assert.equal(both({open:10},prior,{market:'unknown'},'buy').blocked,true);
});

test('stage4 B02 known 2026 SSE/SZSE opening gates use the certified minimum tick instead of locking a flat two-cent stock',()=>{
 for(const security of [{market:'main',symbol:'600000'},{market:'main',code:'000001'},
   {market:'chinext',symbol:'300750'},{market:'star',symbol:'688981'}]){
  for(const date of ['2026-07-06','2026-12-03']){
   const buy=both({date,open:.02},{close:.02},security,'buy');
   const sell=both({date,open:.02},{close:.02},security,'sell');
   assert.deepEqual(buy,{blocked:false,boundary:.03,reason:null});
   assert.deepEqual(sell,{blocked:false,boundary:.01,reason:null});
   assert.equal(both({date,open:.03},{close:.02},security,'buy').blocked,true);
   assert.equal(both({date,open:.01},{close:.02},security,'sell').blocked,true);
  }
 }
 assert.equal(both({date:'2026-12-03',open:.01},{close:.01},{market:'main',code:'600000'},'sell').blocked,true,
  'the one-cent absolute floor still blocks an opening exactly at its lower bound');
});

test('stage4 B02 original ledger backtest actually fills the flat dated opening after the corrected bound',()=>{
 const {ledgerBacktest}=require('../src/strategy/research-v2-position-ledger-backtest');
 const dates=require('../config/research-calendar-2026.json').sessions.filter(row=>row.open&&row.date<='2026-12-04').slice(-31).map(row=>row.date);
 assert.equal(dates.length,31);
 const security={market:'main',symbol:'600000',bars:dates.map(date=>({date,open:.02,close:.02,high:.02,low:.02,
  volume:100000,amount:2000}))};
 const input={stocks:[security],start:27,end:30,initialCash:10,feeBps:0,slippageBps:0,sellTaxBps:0,
  holdDays:1,selectCandidates:()=>[security.symbol]};
 const frozen=structuredClone(input.stocks),result=ledgerBacktest(input);
 const buy=result.orders.find(order=>order.side==='buy'&&order.status==='filled');
 assert.ok(buy,'the real queued buy must reach the original fill consumer');
 assert.equal(buy.day,28);assert.equal(buy.price,.02);assert.equal(buy.shares,500);assert.equal(buy.fees,0);
 const sold=result.trades.find(trade=>trade.buyDay===28);
 assert.ok(sold);assert.equal(sold.sellDay,29);assert.equal(sold.shares,500);assert.equal(sold.netPnl,0);
 assert.equal(result.equity.at(-1).value,10);assert.deepEqual(input.stocks,frozen);
});

test('stage4 B02 exact rounding preserves supplied percentages and does not certify old, unknown or BSE minimum displacement',()=>{
 for(const security of [{market:'main',code:'600000'},{market:'main',symbol:'000001'}])
  for(const date of ['2026-07-03',undefined,'2026-02-30'])
   for(const side of ['buy','sell']){
    const lock=both({date,open:.02},{close:.02},security,side);
    if(date==='2026-02-30'){
     assert.equal(lock.blocked,true);assert.equal(lock.boundary,undefined);assert.match(lock.reason,/日期/);
    }else assert.deepEqual(lock,{blocked:true,boundary:.02,reason:'开盘触及涨跌停，无法确认排队成交'});
   }
 const unsupported=both({date:'2026-12-03',open:.02},{close:.02},{market:'main',code:'123456'},'buy');
 assert.equal(unsupported.blocked,true);assert.equal(unsupported.boundary,undefined);assert.match(unsupported.reason,/制度/);
 for(const security of [{market:'main'},{market:'unknown',code:'600000',limitPct:10}])
  assert.equal(both({date:'2026-12-03',open:.02},{close:.02},security,'buy').boundary,.02);
 assert.equal(both({date:'2026-12-03',open:.01},{close:.01},{market:'bse',code:'830799'},'buy').boundary,.01);
 // Preserve the 5% inference before the B02 baseline switch and the
 // original caller's explicit exception, separately from the dated fallback.
 for(const code of ['600000','000001']){
  const st={market:'main',code,isST:true};
  for(const date of [undefined,'2026-07-03'])
   assert.equal(both({date,open:10},{close:10},st,'buy').boundary,10.5);
  for(const date of ['2026-07-06','2026-12-03']){
   assert.equal(both({date,open:10},{close:10},st,'buy').boundary,11);
   assert.equal(both({date,open:10},{close:10},{...st,limitPct:5},'buy').boundary,10.5);
  }
 }
 assert.equal(both({date:'2026-12-03',open:10},{close:10},{market:'chinext',symbol:'300750',limitPct:10},'buy').boundary,11);
 assert.equal(both({date:'2026-12-03',open:.02,upperLimit:.02},{close:.02},{market:'main',code:'600000'},'buy').blocked,true,
  'an explicit observed boundary remains authoritative rather than being silently recomputed');
 assert.equal(both({date:'2026-12-03',open:.02,corporateAction:{referenceClose:.02}},prior,{market:'main',code:'600000'},'buy').boundary,.03);
 for(const close of [.025,Number.MAX_SAFE_INTEGER/10])
  assert.equal(both({date:'2026-12-03',open:.02},{close},{market:'main',code:'600000',priceBasis:'unadjusted'},'buy').blocked,true);
});

test('browser applies exchange opening-limit aliases, conflicts and receipt-clock gates',()=>{
 const observed={date:'2026-12-03',open:10,limitUpPrice:11,limitDownPrice:9,limitKnownAt:'2026-12-03T09:25:00+08:00'};
 assert.equal(backend.openingLimitError(observed),null);assert.equal(browser.openingLimitError(observed),null);
 assert.equal(both(observed,prior,stock,'buy').blocked,false);
 const missing={...observed};delete missing.limitKnownAt;
 assert.deepEqual(both(missing,prior,stock,'buy'),{blocked:true,reason:'涨跌停价格或参考价缺少开盘时点'});
 assert.deepEqual(both({...observed,upperLimit:10.99},prior,stock,'buy'),{blocked:true,reason:'涨跌停价格或参考价冲突'});
 assert.deepEqual(both({...observed,limitDownPrice:9.001},prior,stock,'buy'),{blocked:true,reason:'涨跌停价格或参考价无效'});
 assert.equal(browser.historicalCloseClock(observed.date,3),backend.historicalCloseClock(observed.date,3));
});

test('browser retains the exact existing shared historical-session implementation',()=>{
 const root=path.resolve(__dirname,'../..');
 assert.deepEqual(fs.readFileSync(path.join(root,'V6_BO/src/strategy/historical-session.js')),fs.readFileSync(path.join(root,'V6_WEB/src/vendor/historical-session.js')));
 assert.deepEqual(fs.readFileSync(path.join(root,'V6_BO/src/core/a-share-price-limit.js')),fs.readFileSync(path.join(root,'V6_WEB/src/core/a-share-price-limit.js')));
 assert.deepEqual(fs.readFileSync(path.join(root,'V6_BO/src/core/historical-execution-price-basis.js')),fs.readFileSync(path.join(root,'V6_WEB/src/core/historical-execution-price-basis.js')));
});

test('historical snapshots use the signal-day limit and exemption flags with future rows isolated',()=>{
 const s={symbol:'600000',market:'main',limitPct:5,isST:true,noPriceLimit:true,ipoNoLimit:true,bars:[
  {date:'2026-11-13',close:10},
  {date:'2026-11-16',close:10,isST:false,limitPct:10,noPriceLimit:false,ipoNoLimit:false},
  {date:'2026-11-17',close:11,isST:false,limitPct:20,noPriceLimit:true,ipoNoLimit:true}
 ]};
 for(const model of [backend,browser]){
  const earlier=model.historicalStock(s,1,'imported',1);
  assert.equal(earlier.limitPct,10);assert.equal(earlier.isST,false);assert.equal(earlier.noPriceLimit,false);assert.equal(earlier.ipoNoLimit,false);
  const later=model.historicalStock(s,2,'imported',2);
  assert.equal(later.limitPct,20);assert.equal(later.noPriceLimit,true);assert.equal(later.ipoNoLimit,true);
  s.bars[2].limitPct=30;assert.equal(model.historicalStock(s,1,'imported',1).limitPct,10);s.bars[2].limitPct=20;
 }
});

test('explicit unknown daily limits cannot borrow a current board default',()=>{
 for(const limitPct of [null,0,-1,NaN,Infinity,'10',101])for(const side of ['buy','sell']){
  const result=both({open:10,limitPct},prior,stock,side);assert.equal(result.blocked,true);assert.match(result.reason,/制度/);
 }
 assert.equal(both({open:10},prior,stock,'buy').blocked,false,'the existing no-field legacy baseline remains usable');
 assert.equal(both({open:10.5,limitPct:5},prior,{...stock,limitPct:20},'buy').blocked,true);
 assert.equal(both({open:10.5,limitPct:20},prior,{...stock,limitPct:5},'buy').blocked,false);
});

test('explicit no-limit sessions return an unsupported execution state without inventing a board cap',()=>{
 for(const flag of ['noPriceLimit','ipoNoLimit'])for(const side of ['buy','sell']){
  const result=both({open:10,[flag]:true},prior,stock,side);
  assert.equal(result.blocked,true);assert.match(result.reason,/无涨跌幅限制/);assert.equal(result.boundary,undefined);
  assert.equal(both({open:10,[flag]:false},prior,{...stock,[flag]:true},side).blocked,false);
 }
});

test('the original historical explanation uses dated security state in its actual rule evidence',()=>{
 const bars=Array.from({length:40},(_,i)=>({date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),
  open:10,close:10,high:10.2,low:9.8,volume:1000000,amount:120000000,isST:false,suspended:false,tradable:true,
  limitPct:10,noPriceLimit:false,ipoNoLimit:false}));
 Object.assign(bars.at(-2),{open:10.9,close:11,high:11,low:10.9});
 Object.assign(bars.at(-1),{open:11.3,close:11.1,high:11.4,low:11,volume:3000000});
 const history={source:'imported',asOf:bars.at(-1).date,priceBasis:'unadjusted',stocks:[{
  symbol:'600000',market:'main',isST:true,limitPct:5,noPriceLimit:true,ipoNoLimit:true,bars}]};
 const {historicalExplanations}=require('../src/core/research-explanation-projection');
 const result=historicalExplanations(history),row=result.candidates[0];
 assert.ok(row.rationale.selection.rules.some(rule=>rule.id==='pattern:limit_up_shakeout_main'));
 assert.equal(row.historicalOnly,true);assert.equal(result.canTrade,false);assert.equal(result.officialCandidates,0);
 const unknown=structuredClone(history);unknown.stocks[0].bars.at(-1).limitPct=null;
 assert.equal(historicalExplanations(unknown).candidates[0].rationale.selection.rules.some(rule=>rule.id==='pattern:limit_up_shakeout_main'),false);
});
