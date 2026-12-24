'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {stockMeasurements,latestQuote,tradingMinutes,chartSeries,quoteNumbers}=require('../src/core/stock-measurements');
const {quoteMeasureFields}=require('../src/core/quote-observation-view');
const {computeLevels}=require('../analysis');
const {dashboardView}=require('../src/core/dashboard-view');
const day='2026-11-16',at=time=>Date.parse(day+'T'+time+'+08:00'),now=at('14:00:00');
const session=d=>![0,6].includes(new Date(d).getUTCDay());
function dates(first,last){
 const dates=[];
 for(let t=Date.parse(first);t<=Date.parse(last);t+=86400000){
  const day=new Date(t).toISOString().slice(0,10);
  if(session(day))dates.push(day);
 }
 return dates;
}
function series(first='2026-06-01',last=day){
 return {code:'600000',adjust:'qfq',frequency:'1d',receivedAt:now-100,src:'em',volumeUnit:'lots',
  sharesPerLot:100,amountUnit:'CNY',amountMethod:'reported',
  rows:dates(first,last).map((date,i)=>({date,open:10,high:i%7===2?12:i%4===2?11:10.5,low:i%9===1?8:i%4===1?9:9.5,close:10,
   volume:date===day?800:100,turnover:1,amount:100000}))};
}
const stock={code:'600000',price:10.2,preClose:10,quoteAt:now,receivedAt:now,tradeDate:day,
 quoteSource:'tencent',priceBasis:'unadjusted',volume:150,volumeUnit:'lots',amount:153000,amountMethod:'reported',
 amountUnit:'CNY',turnover:1.3,canTrade:true,canNotify:true};
const observe=(patch={},history=series(),clock=now)=>stockMeasurements({...stock,...patch},history,{session,now:clock});
test('volume conversion follows the explicit unit, never ticker size or a missing-unit guess',()=>{
 for(const [volumeUnit,volume] of [['shares',1230000],['股',1230000],['手',12300],['lots',12300],
  ['万股',123],['万手',1.23],['亿股',0.0123]])assert.equal(quoteMeasureFields({volume,volumeUnit}).volumeShares,1230000);
 for(const row of [{volume:10},{volume:1,volumeUnit:'lots',sharesPerLot:10},
  {volume:1,volumeUnit:'lots',volumeShares:1},{volume:-1,volumeUnit:'shares'}])assert.equal(quoteMeasureFields(row).volumeShares,null);
});
test('quote amplitude rounds from the supplied decimals without losing a half or overflowing intermediate arithmetic',()=>{
 const quote={price:5.12,preClose:5.12,open:5.12,low:5.12,high:5.13,priceBasis:'unadjusted'};
 const read=patch=>quoteNumbers({...quote,...patch}).amplitudePct;
 assert.equal(read({}),0.195313);
 assert.equal(read({high:5.12}),0);
 assert.equal(read({low:0}),null);
 assert.equal(read({preClose:null}),null);
 assert.equal(read({open:5.14}),null);
 assert.equal(read({price:1e-8,preClose:1e-8,open:1e-8,low:1e-8,high:1.125e-8}),12.5);
 assert.equal(read({price:1e307,preClose:1e307,open:1e307,low:1e307,high:1e308}),900);
 assert.equal(read({price:1,preClose:1,open:1,low:1,high:1e306}),1e308);
 assert.equal(read({price:1,preClose:Number.MIN_VALUE,open:1,low:1,high:1e308}),null);
});
test('two active sessions, fractional minutes, lunch and close depend on original tick time',()=>{
 for(const [time,want] of [['09:25:00',0],['09:30:00',0],['09:30:30',0.5],['10:00:00',30],['11:30:00',120],
  ['12:45:00',120],['13:00:00',120],['14:00:00',180],['15:00:00',240],['16:01:00',240]]){
  const t=at(time),v=observe({quoteAt:t,receivedAt:t},{...series(),receivedAt:t},t);
  assert.equal(tradingMinutes(t),want);
  assert.equal(v.volRatio,want?+(1.5*240/want).toFixed(6):null);
  assert.equal(v.volumeStats.dayVolumeMultiple,want===240?1.5:null);
  assert.equal(v.volumeStats.liveVolumeRatio,want&&want<240?v.volRatio:null);
 }
});
test('five complete sessions exclude today and distinguish amount, turnover, daily and intraday volume',()=>{
 const r=observe(),v=r.volumeStats;
 assert.deepEqual([r.volumeShares,r.volumeLots,r.change,r.volRatio,v.avgVolume5,v.avgVolume10,v.avgVolume20,
  v.averageVolume5To20,v.turnoverMultiple,v.amountMultiple,v.dayVolumeMultiple],[15000,150,0.2,2,10000,10000,10000,1,1.3,1.53,null]);
 assert.equal(v.historyThrough,'2026-11-13');
 assert.equal(observe({amountMethod:'close-times-volume-estimate'}).volumeStats.amountMultiple,null);
 const bars=series();bars.rows.at(-3).volume=null;
 assert.equal(observe({},bars).volRatio,null);
 assert.equal(observe({volume:0}).volRatio,0);
 assert.equal(observe({volume:null}).volRatio,null);
 assert.equal(observe({volume:0,suspended:true}).volRatio,null);
 assert.equal(observe({volume:0,halt:true}).volRatio,null);
});
test('stale, future, missing, duplicate and cross-stock evidence cannot become a live ratio',()=>{
 const stale=observe({},series(),now+15001);
 assert.equal(stale.volRatio,null);assert.equal(stale.volumeStats.observedRatio,2);
 for(const change of [h=>h.rows.splice(-4,1),h=>h.rows.push({...h.rows.at(-1)}),h=>h.code='000001',
  h=>h.receivedAt=now+1,h=>h.rows.at(-3).priceBasis='hfq',h=>h.rows.at(-2).knownAt=now+1,
  h=>h.rows.at(-2).code='000001',h=>h.rows.splice(-1,0,{...h.rows.at(-2)})]){
  const h=series();change(h);assert.equal(observe({},h).volRatio,null);
 }
 const absent=observe({quoteAt:null});assert.equal(absent.volRatio,null);assert.equal(absent.levels,null);
 assert.equal(observe({receivedAt:now-1}).volRatio,null);
 for(const patch of [{quoteMode:'demo'},{quoteSource:'fixture'},{withdrawn:true},{sourceConflict:true}]){
  assert.equal(observe(patch).volumeStats.observedRatio,null);
  assert.equal(latestQuote([{...stock,...patch}],stock.code,now),null);
 }
});
test('observational levels use confirmed swings, respect crossing and never synthesize a target',()=>{
 const result=observe().levels;
 assert.deepEqual([result.s1,result.s2,result.r1,result.r2],[9,8,11,12]);
 assert.ok(result.resistances[1].reasons.some(r=>r.kind==='swing-high'&&r.confirmed>r.date&&r.volumeVsPrior5===1));
 for(const [price,side,want] of [[9.01,'supports','接近支撑'],[8.9,'supports','跌破支撑'],
  [10.98,'resistances','接近压力'],[11.2,'resistances','突破压力']]){
  const p=observe({price}).levels[side][0];
  assert.equal(p.status,want);assert.equal(p.distancePct,+((p.price/price-1)*100).toFixed(3));
 }
 const bars=series();for(const r of bars.rows)r.open=r.high=r.low=r.close=10;
 const flat=observe({},bars).levels;
 assert.deepEqual([flat.s1,flat.s2,flat.r1,flat.r2],[null,null,null,null]);
 assert.equal(computeLevels(bars.rows,10).r2,null);
 assert.equal(observe({preClose:11}).levels,null);
 assert.equal(observe({},series('2026-11-01')).levels,null);
 assert.ok(!('stop' in result)&&!('t1' in result));
});
test('same-time conflicts, older arrivals, price-only ticks and separate frozen evidence',()=>{
 const newer={...stock,quoteAt:now+100,receivedAt:now+100,volume:null,amount:null};
 for(const rows of [[stock,newer],[newer,stock]]){
  assert.equal(latestQuote(rows,stock.code,now+100).volume,null);
  const state={stocks:rows,stocksAt:now+100,candidatePool:[stock],klines:new Map([[stock.code,series()]])};
  const current=dashboardView(state,null,now+101,{measureSession:session}).rows[0];
  assert.equal(current.currentQuote.quoteAt,newer.quoteAt);
  assert.equal(current.currentQuote.volRatio,null);
  assert.equal(current.currentQuote.volumeShares,null);
  assert.equal(current.volume,150);
 }
 for(const patch of [{volume:12},{turnover:0.1},{price:10.1},{amount:5555}]){
  const rows=[stock,{...stock,...patch}];
  assert.equal(latestQuote(rows,stock.code,now),null);
  assert.equal(dashboardView({stocks:rows,stocksAt:now,candidatePool:[stock]},null,now).rows[0].currentQuote,null);
 }
});
test('day, month and year series keep missing volume distinct from zero and clip future history',()=>{
 const h=series('2024-01-01'),view=period=>chartSeries(h,{period,code:stock.code,session,now});
 const daily=view('day');assert.equal(daily.rows.at(-1).volumeMA5,24000);
 assert.equal(daily.rows.at(-1).volumeMA10,17000);
 const january=view('month').rows[0];
 assert.equal(january.volumeShares,dates('2024-01-01','2024-01-31').length*10000);
 assert.equal(view('year').rows[0].volumeShares,dates('2024-01-01','2024-12-31').length*10000);
 assert.equal(view('year').rows.at(-1).periodComplete,false);
 h.rows[1].volume=null;
 for(const period of ['month','year'])assert.equal(view(period).rows[0].volume,null);
 h.rows[1].volume=0;
 assert.equal(view('month').rows[0].volume,january.volumeShares-10000);
 h.rows.splice(1,1);assert.equal(view('month').rows[0].volume,null);
 const old=chartSeries(h,{code:stock.code,session,now,end:'20261001'});
 assert.ok(old.rows.every(r=>r.date<'2026-10-01'));assert.equal(old.levels,null);
 assert.throws(()=>view('other'));
});
test('six HTTP contracts agree, reuse daily and funds requests, separate archived quotes and reject absent focus days',async t=>{
 const {createOpenFixture}=require('./helpers/v6-studio-fixture');
 const fs=require('node:fs'),path=require('node:path');
 const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const k=series();
 for(const bar of k.rows){
  bar.volume=bar.date===day?100000:200000;bar.high=10.6;bar.low=9.9;bar.pct=4;bar.turnover=6;
 }
 k.rows.at(-1).close=10.4;
 const fresh={...stock,price:10.4,turnover:0,pct:4,volume:150000,
  amount:156000000,floatCap:100e8,name:'隔离行情',profitRatio:.8};
 const serverSource=src.replace(anchor,()=>anchor+`
   S.stocks=[${JSON.stringify(fresh)}];S.stocksAt=Date.now();S.stocksVersion='a'.repeat(64);
   S.candidatePool=S.stocks.map(r=>({...r,price:8,quoteAt:r.quoteAt-60000,volume:6000}));
   klineSet('600000',${JSON.stringify(k)});
   em.fetchBatchFlowEM=async()=>{fs.appendFileSync(path.join(__dirname,'flow-attempts'),'1');await new Promise(r=>setTimeout(r,120));return []};
   em.fetchKline=async()=>{throw Error('unexpected history refill')};
 `);
 const app=await createOpenFixture({serverSource,count:0});t.after(()=>app.close());
 const get=async url=>(await app.request('/api/'+url)).body;
 const [a,b,m]=await Promise.all(['analyze','kline','kline-marks'].map(x=>get(x+'?code=600000')));
 for(const x of [a,b,m])assert.equal(x.ok,true,x.error);
 assert.equal(fs.readFileSync(path.join(app.tmp,'flow-attempts'),'utf8'),'1');
 const state=await get('state'),picks=await get('quant-picks?max=50'),matches=await get('v6/matches');
 const card=state.dashboard.rows.find(r=>r.code==='600000'),pick=picks.items[0];
 assert.equal(card.volume,6000);assert.equal(card.price,8);
 assert.equal(a.volRatio,1,JSON.stringify([a.volumeStats,a.missingReason,a.tradeDate,a.quoteStatus,a.historyThrough,a.price]));assert.equal(a.ma.ma60,10.0067);
 assert.equal(pick.turnoverRatio,0);
 for(const view of [card.currentQuote,a.currentQuote,b.currentQuote,m.currentQuote,pick,matches.items[0]]){
  assert.equal(view.price,10.4);
  assert.equal(view.quoteAt,fresh.quoteAt);
  assert.equal(view.volumeShares,15000000);
  assert.equal(view.amountYuan,156000000);assert.equal(view.turnover,0);
  assert.equal(view.volRatio,1);
  assert.deepEqual(view.volumeStats,a.volumeStats);
 }
 assert.equal(a.volumeStats.historyThrough,'2026-11-13');
 assert.equal(b.rows.at(-1).volumeShares,10000000);
 assert.equal(b.rows.at(-1).volumeMA5,18000000);
 assert.deepEqual(b.levels,m.levels);
 assert.deepEqual(b.levels,a.levels);
 assert.equal(m.focusBar.volumeShares,b.rows.at(-1).volumeShares);
 assert.ok((await get('kline?period=month&code=600000')).rows.every(x=>x.period==='month'));
 assert.equal((await get('kline?period=year&code=600000')).rows[0].volume,null);
 const prior=await get('kline-marks?code=600000&date=20261113');
 assert.equal(prior.currentQuote,undefined);assert.equal(prior.asOf,'2026-11-13');assert.equal(prior.levels,null);assert.equal(prior.flow,null);
 assert.equal((await get('kline-marks?code=600000&date=20261115')).ok,false);
});
test('provider adapters preserve reported shares and reject blank volume, amount and turnover',async()=>{
 const source=require('node:fs').readFileSync(require.resolve('../em'),'utf8');
 const provider=(name,bindings)=>{
  const start=source.indexOf('async function '+name+'('),end=source.indexOf('\n}\n',start)+2;
  const args={require:id=>require('../'+id),Date:{now:()=>now},...bindings};
  return new Function(...Object.keys(args),source.slice(start,end)+';return '+name)(...Object.values(args));
 };
 const tx=provider('fetchKlineTx',{txMarket:()=> 'sh',txRaw:()=> '688981',
  txJSON:async()=>({data:{sh688981:{qfqday:[[day,'10','10','11','9','25792318']]}}})});
 const ths=provider('fetchKlineThs',{thsKlineDown:()=>false,THS_LINE:'',_thsKFail:0,
  thsGet:async()=> 'quotebridge_v6_line_hs_688981_01_last({"data":"20261116,10,11,9,10,25792318,,,0"})'});
 const em=volume=>provider('fetchKlineEM',{EMH:'',get:async()=>({data:{klines:[
  [day,10,10,11,9,volume,'',0,0,0,''].join(',')]}})})('688981');
 assert.equal(await em(''),null);
 const zero=(await em('0')).rows[0];
 assert.deepEqual([zero.volume,zero.turnover,zero.amount],[0,null,null]);
 for(const h of [await ths('688981'),await tx('688981')]){
  const chart=()=>chartSeries(h,{code:'688981',session,now}).rows[0];
  const bar=chart();
  assert.equal(bar.volumeShares,25792318);assert.equal(bar.volume,257923.18);
  assert.equal(h.rows[0].volume,257923);assert.equal(bar.amountYuan,null);assert.equal(bar.turnover,null);
  h.rows[0].reportedVolumeShares*=100;
  assert.equal(chart().volumeShares,null);
 }
});
test('cached quant, sector and matches reads expire a live ratio without changing the frozen observation',()=>{
 const {quantVolumeAtRead}=require('../src/core/quote-observation-view');
 const row={...stock,...observe()},scan={items:[row],sectorView:[{picks:[row]}]};
 const read=(t,archived)=>quantVolumeAtRead(scan,t,archived);
 assert.equal(read(now+15000).items[0].volumeRatio,2);
 const store=require('../src/core/v6-matches-snapshot').createV6MatchesSnapshotStore();
 assert.ok(store.publish({items:[{...row,hit:[{id:2,text:'隔离量比样本'}],quoteAt:1,receivedAt:1,volumeStats:{...row.volumeStats,quoteAt:1}}],
  board:'all',totalScanned:1,asOf:now}).ok);
 for(const view of [read(now+15001).items[0],read(now+15001).sectorView[0].picks[0],
  read(now,true).items[0],store.page().items[0]]){
  assert.equal(view.volumeStats.observedRatio,2);
  assert.equal(view.volumeStats.liveVolumeRatio,null);
  assert.equal(view.volumeRatio,null);assert.equal(view.volRatio,null);
 }
 assert.equal(row.volumeStats.liveVolumeRatio,2);
 assert.equal(row.volRatio,2);
 const old=quantVolumeAtRead({items:[{volRatio:1.6}]},now,true).items[0];
 assert.equal(old.turnoverRatio,1.6);assert.equal(old.volRatio,null);
});
test('a dated analysis bar retains its own price without creating a current tick or an intraday ratio',()=>{
 const {analysisBarPrice}=require('../src/core/stock-measurements');
 const h=series();h.rows.at(-1).close=10.4;
 const read=()=>analysisBarPrice(stock.code,h,now);
 const x=read();
 assert.equal(x.price,10.4);assert.equal(x.priceAsOf,day);assert.equal(x.mode,'historical-bars');
 assert.equal(x.quoteAt,null);assert.equal(x.volRatio,null);assert.equal(x.verifiedLive,false);
 assert.equal(x.canNotify,false);assert.equal(x.canTrade,false);
 for(const bad of [{code:'000001'},{adjust:'hfq'},{receivedAt:now+1},{receivedAt:null},{mock:true}]){
  assert.equal(analysisBarPrice(stock.code,{...h,...bad},now).price,null);
 }
 h.rows.at(-1).date='2026-11-17';assert.equal(read().price,null);
});

test('chart change and range across providers use only consecutive settled qfq bars, preserving the Eastmoney report',()=>{
 for(const src of ['em','tx','ths']){
  const h=series('2026-11-09','2026-11-13');h.src=src;
  h.rows.forEach(r=>Object.assign(r,{amp:0,chg:0,pct:0,close:10,open:10,high:11,low:9}));
  h.rows[1].close=10.25;
  h.rows[3].pct=null;
  h.rows.splice(2,1);
  const rows=chartSeries(h,{session,now,code:h.code}).rows;
  assert.deepEqual(rows.map(r=>[r.adjustedPreviousClose,r.chg,r.pct,r.amp]),
   [[null,null,null,null],[10,0.25,2.5,20],[null,null,null,null],[10,0,0,20]]);
  assert.deepEqual(rows[1].reportedDailyChange,src==='em'?{chg:0,pct:0,amp:0}:undefined);
  assert.deepEqual(rows[2].reportedDailyChange,src==='em'?{chg:0,pct:null,amp:0}:undefined);
  assert.deepEqual([h.rows[1].chg,h.rows[1].pct,h.rows[1].amp],[0,0,0]);
 }
});
test('provisional Eastmoney bars retain their report without a settled comparison',()=>{
 const h=series('2026-11-13',day);
 Object.assign(h.rows.at(-1),{chg:.1,pct:1,amp:2});
 const view=chartSeries(h,{session,now,code:h.code}).rows.at(-1);
 assert.deepEqual([view.periodComplete,view.adjustedPreviousClose,view.chg,view.pct,view.amp],[false,null,null,null,null]);
 assert.deepEqual(view.reportedDailyChange,{chg:.1,pct:1,amp:2});
});
test('2026-10-26 000001 range at the exact half basis point rounds to 1.88%',()=>{
 const h=series('2026-10-23','2026-10-26');h.src='tx';h.code='000001';
 Object.assign(h.rows[0],{open:11.27,high:11.35,low:11.17,close:11.2});
 Object.assign(h.rows[1],{open:11.15,high:11.34,low:11.13,close:11.3});
 const bar=chartSeries(h,{session,now,code:h.code}).rows[1];
 assert.equal(bar.amp,1.88);assert.equal(bar.pct,0.89);
});

test('no reported shares cannot establish flat trading or support an incompatible amount',()=>{
 for(const patch of [{volume:0,amount:0},{volume:0,amount:1},{volume:null},{suspended:true},{tradable:false}]){
  const result=observe({...patch,pct:0});
  assert.equal(result.volumeStats.priceChange,null);
 }
 assert.equal(observe({volume:0,amount:1}).amountYuan,null);
 assert.equal(observe({volume:0,amount:0}).amountYuan,0);
 assert.equal(observe({volume:0,amount:0}).volumeStats.volumeChange,null);
 assert.equal(observe({pct:0}).volumeStats.priceChange,'平盘');
 const bars=series();bars.rows.at(-2).volume=0;
 assert.equal(chartSeries(bars,{code:stock.code,session}).rows.at(-2).amountYuan,null);
});

test('daily adapters never manufacture zero changes, and use the prior reported close for amplitude',async()=>{
 const source=require('node:fs').readFileSync(require.resolve('../em'),'utf8');
 const provider=(name,bindings)=>{
  const start=source.indexOf('async function '+name+'('),end=source.indexOf('\n}\n',start)+2;
  const args={require:id=>require('../'+id),Date:{now:()=>now},...bindings};
  return new Function(...Object.keys(args),source.slice(start,end)+';return '+name)(...Object.values(args));
 };
 const tx=provider('fetchKlineTx',{txMarket:()=> 'sh',txRaw:()=> '688981',
  txJSON:async()=>({data:{sh688981:{qfqday:[['2026-11-12','8','8','8','8','12345'],['2026-11-13','8','8.15','8.2','7.8','12345']]}}})});
 const ths=provider('fetchKlineThs',{thsKlineDown:()=>false,THS_LINE:'',_thsKFail:0,
  thsGet:async()=> 'quotebridge_v6_line_hs_688981_01_last({"data":"20261112,8,8,8,8,12345,,,0;20261113,8,8.2,7.8,8.15,12345,,,0"})'});
 for(const h of [await tx('688981'),await ths('688981')]){
  const [first,last]=h.rows;
  assert.deepEqual([first.pct,first.chg,first.amp],[null,null,null]);
  assert.deepEqual([last.pct,last.chg,last.amp],[1.88,0.15,5]);
  if(h.src==='tx')assert.equal(first.amount,98760);
 }
 const em=provider('fetchKlineEM',{EMH:'',get:async()=>({data:{klines:[
  '2026-11-12,8,8,8,8,100,80000,,,-,','2026-11-13,8,8,8,8,100,80000,0,0,0,0']}})});
 const [a,b]=(await em('688981')).rows;
 assert.deepEqual([a.amp,a.pct,a.chg],[null,null,null]);
 assert.deepEqual([b.amp,b.pct,b.chg],[0,0,0]);
});

test('latest conflicting ticks remain inspectable without a selected current price',()=>{
 const second={...stock,quoteSource:'eastmoney',price:10.22,receivedAt:now+1};
 const review={};
 assert.equal(latestQuote([stock,second],stock.code,now+1,review),null);
 assert.equal(review.status,'conflict');
 assert.deepEqual(review.observations.map(o=>o.price),[10.2,10.22]);
 assert.equal(new Set(review.observations.map(o=>o.quoteRecordId)).size,2);
 const folded={...stock,sourceConflict:true,quoteConflictEvidence:[stock,second]};
 const again={};assert.equal(latestQuote([folded],stock.code,now+1,again),null);
 assert.deepEqual(again,review);
});

test('a later cache read cannot finalize rejected daily evidence for chart, volume or research',()=>{
 const {klineObservation}=require('../src/core/quote-observation-view');
 const end='2026-11-13',early=Date.parse(end+'T11:00:00+08:00');
 const valid=series('2026-09-01',end);
 assert.equal(klineObservation(valid,valid.rows,{now}).learningEligible,true);
 assert.equal(observe({},valid).volRatio,2);
 for(const patch of [{complete:false},{finalized:false},{observedAt:early},{receivedAt:early}]){
  const h=structuredClone(valid);Object.assign(h.rows.at(-1),patch);
  const last=chartSeries(h,{session,now,code:stock.code}).rows.at(-1);
  assert.equal(last.periodComplete,false,JSON.stringify(patch));
  assert.equal(klineObservation(h,h.rows,{now}).learningEligible,false);
  assert.equal(observe({},h).volRatio,null);
  assert.equal(observe({},h).levels,null);
 }
 const partial={...valid,complete:false};
 assert.equal(observe({},partial).volRatio,null);
 assert.equal(chartSeries(partial,{session,code:stock.code,now}).rows.at(-1).periodComplete,false);
 const today={...series(),complete:false};
 assert.equal(observe({},today).volRatio,2,'today’s unfinished tail must not invalidate earlier completed days');
});
test('same-day history received after a market decision cannot form its prior-volume evidence',()=>{
 const h=series();h.receivedAt=now+250;
 const activity=observe({},h,now+500);
 assert.equal(activity.volRatio,null);assert.equal(activity.levels,null);
 assert.equal(activity.volumeStats.historyThrough,null);
});
test('later same-day close research stays outside tick-time indicators and cannot authorize usage',()=>{
 const t=at('16:00:00'),h=series();h.receivedAt=t+60000;
 const read=()=>observe({quoteAt:t,receivedAt:t},h,h.receivedAt+1);
 const x=read();
 assert.equal(x.volRatio,null);assert.equal(x.levels,null);assert.equal(x.volumeStats.dayVolumeMultiple,null);
 assert.equal(x.closeReview.volumeStats.dayVolumeMultiple,1.5);
 assert.equal(x.closeReview.quoteRecordId,x.quoteRecordId);assert.equal(x.closeReview.canTrade,false);assert.equal(x.closeReview.canNotify,false);
 assert.equal(x.closeReview.volumeStats.historyReceivedAt,h.receivedAt);
 assert.equal(observe({},h,h.receivedAt+1).closeReview,undefined);
 h.rows.at(-2).complete=false;assert.equal(read().closeReview,undefined);
 h.rows.at(-2).complete=true;h.receivedAt+=86400000;assert.equal(read().closeReview,undefined);
});
test('daily evidence declared unavailable at receipt cannot feed signals or historical learning',()=>{
 const {klineObservation}=require('../src/core/quote-observation-view');
 const {createSettledDailyResearchFilter}=require('../src/core/kline-source-continuity');
 const settled=createSettledDailyResearchFilter(now+1000);
 for(const patch of [{knownAt:now+1},{availableAt:now+1},{withdrawn:true},{knownAt:'bad'},{sourceConflict:true}]){
  for(const scope of ['snapshot','row']){
   const h=series('2026-09-01','2026-11-13');
   Object.assign(scope==='snapshot'?h:h.rows.at(-1),patch);
   const label=scope+JSON.stringify(patch);
   assert.equal(require('../src/core/stock-measurements').analysisBarPrice(stock.code,h,now+1000).price,null,label);
   if(!patch.sourceConflict&&patch.knownAt!=='bad'){
    const chart=chartSeries(h,{session,code:stock.code,now:now+1000});
    assert.equal(chart.rows.at(-1).volumeMA5,null,label);
    assert.equal(chart.rows.at(-1).periodComplete,false,label);
   }
   const result=observe({},h,now+1000);
   assert.equal(result.volRatio,null,label);
   assert.equal(result.levels,null,label);
   assert.equal(klineObservation(h,h.rows,{now:now+1000}).learningEligible,false,label);
   assert.equal(settled(h).length,scope==='snapshot'?0:h.rows.length-1,label);
  }
 }
 const intact=series('2026-09-01','2026-11-13');
 intact.knownAt=intact.receivedAt;
 assert.equal(observe({},intact).volRatio,2);
 assert.equal(settled(intact).length,intact.rows.length);
 const today=series();
 today.availableAt=now+1;
 assert.equal(observe({},today,now+1000).volRatio,null);
});

test('a legacy daily cache without a security binding stays readable but cannot qualify research or stock-specific calculations',()=>{
 const {klineObservation}=require('../src/core/quote-observation-view');
 const {analysisBarPrice}=require('../src/core/stock-measurements');
 const valid=series('2026-09-01','2026-11-13'),code=valid.code;
 const quality=h=>klineObservation(h,h.rows,{now,expectedCode:code});
 for(const h of [valid,{...valid,code:null,symbol:code}]){
  const q=quality(h);assert.equal(q.securityIdentity,'matched');assert.equal(q.learningEligible,true);
  assert.equal(observe({},h).volRatio,2);
 }
 const {code:discard,...legacy}=valid;
 const pending=quality(legacy);
 assert.equal(pending.securityIdentity,'missing');assert.equal(pending.learningEligible,false);
 assert.equal(pending.tradeDate,'2026-11-13');assert.equal(pending.quoteAt,null);
 assert.equal(analysisBarPrice(code,legacy,now).price,null);
 assert.equal(observe({},legacy).volRatio,null);
 const chart=chartSeries(legacy,{session,code,now});
 assert.equal(chart.rows.at(-1).close,10);assert.equal(chart.levels,null);
 assert.equal(chart.rows.at(-1).volumeMA5,null);
 for(const h of [{...valid,symbol:'000001'},{...valid,code:'000001'},{...valid,code:600000},
      {...valid,rows:valid.rows.map((r,i)=>i===1?{...r,symbol:'000001'}:r)}]){
  const q=quality(h);assert.equal(q.securityIdentity,'conflict');assert.equal(q.learningEligible,false);
  assert.equal(analysisBarPrice(code,h,now).price,null);
  assert.equal(observe({},h).volRatio,null);
 }
 assert.equal(quality(valid).learningEligible,true);
});

test('daily units and reported amounts retain contradictory evidence across projection and cannot qualify learning',()=>{
 const {dailyBar}=require('../src/core/stock-measurements');
 const {klineObservation}=require('../src/core/quote-observation-view');
 const h=series('2026-09-01','2026-11-13');
 const original={...h.rows.at(-1),volume:3262762,reportedVolumeShares:326276240,amount:1119813250};
 const first=dailyBar(original,h);
 assert.equal(first.volumeShares,326276240);assert.equal(first.volume,3262762.4);
 assert.equal(dailyBar(first,h).volumeShares,326276240,'do not truncate or reject already normalized provider shares');
 assert.equal(first.amountYuan,1119813250);
 assert.equal(original.volume,3262762);
 const read=patch=>dailyBar({...h.rows.at(-1),...patch},h);
 for(const patch of [{volumeUnit:'shares'},{sharesPerLot:1000},{volumeShares:0},{reportedVolumeShares:1090}]){
  const bar=read(patch);assert.equal(bar.volumeStatus,'conflict');assert.equal(bar.volumeShares,null);
  assert.equal(dailyBar(bar,h).volumeStatus,'conflict');
 }
 for(const patch of [{amountMethod:'close-times-volume-estimate'},{amountUnit:'USD'},{amountYuan:1},{volume:0},{amount:0}]){
  const bar=read(patch);assert.equal(bar.amountStatus,'conflict');assert.equal(bar.amountYuan,null);
  const damaged={...h,rows:[...h.rows.slice(0,-1),{...h.rows.at(-1),...patch}]};
  assert.equal(klineObservation(damaged,damaged.rows,{now}).learningEligible,false,JSON.stringify(patch));
 }
 assert.equal(read({volumeUnit:'手'}).volumeShares,10000);
 assert.equal(read({volume:0,amount:0}).amountYuan,0);
 assert.equal(read({amount:null}).amountStatus,'missing');
 assert.equal(read({amount:-1}).amountStatus,'invalid');
 assert.equal(read({volume:null,amount:0}).amountYuan,null);
 const tx={...h,amountMethod:'close-times-volume-estimate'};
 const estimate=dailyBar({...h.rows.at(-1),volume:82939,close:11.26,amount:93389314},tx);
 for(const patch of [{amount:93389315},{amount:0},{volume:82938},{volume:null},{close:11.25}]){
  const mismatch=dailyBar({...estimate,volumeShares:null,...patch},tx);
  assert.equal(mismatch.amountStatus,'conflict');assert.equal(mismatch.amountYuan,null);
 }
 assert.equal(estimate.amountStatus,'estimate');assert.equal(estimate.amountYuan,null);
 assert.equal(estimate.amount,93389314);
});
test('a tick cannot turn an unknown share count into verified zero CNY or a positive amount multiple',()=>{
 for(const patch of [{volume:null},{volumeUnit:null},{volumeShares:1},{volume:-1}]){
  const view=observe({...patch,amount:0});
  assert.equal(view.amountStatus,'unverified-zero');assert.equal(view.amountYuan,null);assert.equal(view.volumeStats.amountMultiple,null);
 }
 assert.equal(observe({volume:0,amount:0}).amountStatus,'reported');
 assert.equal(observe({amountYuan:10}).amountStatus,'conflict');
 assert.equal(observe({amountMethod:'market-cap-times-turnover-estimate'}).amountStatus,'estimate');
 assert.equal(observe({amountMethod:'market-cap-times-turnover-estimate'}).amountYuan,null);
});

test('source ratio and speed remain separate from the elapsed-volume formula and linked to the tick',()=>{
 const a=observe({quoteSource:'eastmoney',high:10.3,low:9.8,open:10,speed:0,volumeRatio:9,fiveMinuteChangePct:-0.4});
 assert.equal(a.amplitudePct,5);assert.equal(a.change,0.2);
 assert.equal(a.sourceFields.volumeRatio.value,9);assert.notEqual(a.volumeRatio,9);
 assert.equal(a.sourceFields.speed.field,'f22');assert.equal(a.sourceFields.speed.value,0);
 assert.equal(a.sourceFields.fiveMinuteChangePct.field,'f11');
 assert.equal(a.sourceFields.speed.priceRecordId,a.quoteRecordId);
 assert.equal(a.sourceFields.speed.canNotify,false);
 assert.equal(observe({low:10,high:10.1}).amplitudePct,null);
 assert.equal(observe({low:10.2,high:10.2}).amplitudePct,0);
 assert.deepEqual(observe({volumeRatio:3,speed:2,fiveMinuteChangePct:-1}).sourceFields,{});
});

test('stock detail isolates same-instant native speed, volume ratio and five-minute disagreements in either order',()=>{
 const a={...stock,quoteSource:'eastmoney',speed:1,volumeRatio:3,fiveMinuteChangePct:0};
 const b={...a,receivedAt:now+10,speed:-1,volumeRatio:4,fiveMinuteChangePct:1};
 for(const pair of [[a,b],[b,a]]){
  const review={};
  assert.equal(latestQuote(pair,a.code,now+20,review),null);
  assert.deepEqual(review.conflictFields,['speed','volumeRatio','fiveMinuteChangePct']);
 }
});

test('reported turnover range review keeps source evidence, quarantines ratios and never reconstructs a replacement',()=>{
 const band={high:10.2,low:10.2};
 const exact=observe(band);
 assert.equal(exact.amountRangeStatus,'within');
 for(const amount of [152999.99,153000.01]){
  const x=observe({...band,amount});
  assert.equal(x.amountRangeStatus,'review');assert.equal(x.amountYuan,amount);
  assert.equal(x.volumeStats.amountMultiple,null);
 }
 for(const patch of [{volumeUnit:null},{amountMethod:null},{priceBasis:'qfq'},{amount:null},{volume:0,amount:0},{high:10.1}])
  assert.equal(observe({...band,...patch}).amountRangeStatus,'unknown');
});

test('dated detail uses the chart denominator, withholds across gaps and never promotes daily data to a quote',()=>{
 const {analysisBarPrice}=require('../src/core/stock-measurements');
 const h=series(),end=at('16:00:00');h.receivedAt=end;
 const read=()=>analysisBarPrice(stock.code,h,end,session);
 const r=h.rows.at(-1);r.pct=99;
 assert.equal(read().pct,0);assert.equal(read().adjustedPreviousClose,10);
 r.close=10.2;assert.equal(read().pct,2);assert.equal(read().pctBasis,'qfq-adjacent-session');
 assert.equal(read().quoteAt,null);assert.equal(read().verifiedLive,false);
 h.rows.splice(-2,1);assert.equal(read().pct,null);assert.equal(read().price,10.2);
 assert.equal(analysisBarPrice(stock.code,h,end,()=>false).price,null);
});

test('same-tick comparison binds each supplemental witness to its price, supplier and observation cutoff',()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const {providerWitness,comparisonWitnesses}=require('../src/core/stock-measurements');
 const donor={...stock,quoteSource:'eastmoney',receivedAt:now+100,speed:0,volumeRatio:0,fiveMinuteChangePct:0};
 const combined=supplementQuoteFields(stock,donor,now+100);
 for(const key of ['speed','volumeRatio','fiveMinuteChangePct']){
  const link=key==='speed'?combined.speedEvidence:combined.fieldEvidence[key];
  assert.equal(link.value,0);
  const packet={...donor,[key]:1,receivedAt:now};
  const alter=patch=>key==='speed'?{...combined,speedEvidence:{...link,...patch}}:
   {...combined,fieldEvidence:{...combined.fieldEvidence,[key]:{...link,...patch}}};
  for(const invalid of [{code:'600001'},{quoteAt:now-1},{price:11},{value:1},{recordId:'wrong'},{priceRecordId:'wrong'},{supplemented:false}]){
   const bad=alter(invalid);
   assert.equal(providerWitness(bad,now+100)[key],null);
   for(const rows of [[bad,packet],[packet,bad]])assert.ok(latestQuote(rows,stock.code,now+100,{}));
  }
  assert.ok(latestQuote([combined,packet],stock.code,now+99,{}));
  const stored={...stock,...providerWitness(alter({privatePayload:'excluded'}),now+100)};
  assert.equal(JSON.stringify(stored).includes('privatePayload'),false);
  for(const rows of [[stored,stock,packet],[packet,stock,stored]]){
   const review={};
   assert.equal(latestQuote(rows,stock.code,now+100,review),null);
   assert.deepEqual(review.conflictFields,[key]);
  }
  let clock=now;
  const compare=comparisonWitnesses(packet,()=>clock);
  assert.equal(compare(combined),null);
  clock+=100;
  assert.ok(compare(combined));
 }
});

test('settled reference comparison separates later adjusted evidence from signal time and rejects half-cent differences',()=>{
 const {closingBasisReview}=require('../src/core/stock-measurements');
 const {sameQuotedPrice}=require('../src/core/kline-source-continuity');
 for(const [x,y] of [[10,10.005],[9.995,10],[1512,1512.005]]){
  assert.equal(sameQuotedPrice(x,y),false);assert.equal(sameQuotedPrice(y,x),false);
 }
 assert.equal(sameQuotedPrice(10.004999,10),true);
 assert.equal(sameQuotedPrice(null,10),false);
 const close=at('15:01:00'),after=at('16:00:00');
 const q={...stock,name:'XD样本',quoteAt:close,receivedAt:close,pct:2};
 const k={...series('2026-11-13'),src:'tx',receivedAt:after};
 k.rows.at(-1).close=10.2;
 const read=(quote={},history={},clock=after)=>closingBasisReview({...q,...quote},{...k,...history},clock,session);
 const compared=read();
 assert.equal(compared.status,'aligned');assert.equal(compared.label,'XD');
 for(const key of ['canTrade','canNotify','canTrain'])assert.equal(compared[key],false);
 assert.equal(read({pct:1}).status,'conflict');
 assert.equal(read({}, {rows:[{...k.rows[0],close:10.005},k.rows[1]]}).status,'conflict');
 assert.equal(read({}, {},close),null);
 for(const patch of [{sourceConflict:true},{tradeDate:'2026-11-13'},{quoteAt:now},{retracted:true}])assert.equal(read(patch),null);
 for(const patch of [{src:'em'},{code:'600001'},{adjust:'unadjusted'},{mock:true},{complete:false},
  {rows:[{...k.rows[0],date:'2026-11-12'},k.rows[1]]},{rows:[k.rows[0],{...k.rows[1],volume:null}]}])assert.equal(read({},patch),null);
});
test('closed position omits partial, future and nonconsecutive bars and excludes focus from box',()=>{
 const read=require('../src/core/stock-measurements').closedPosition;
 const history=series(),after=at('17:00:00'),get=()=>read(history,'600000',after,session);
 assert.equal(get(),null);
 history.receivedAt=after+1;
 assert.equal(get(),null);
 history.receivedAt=after-1;
 Object.assign(history.rows.at(-1),{high:14,close:13});
 const result=get();
 assert.equal(result.box.upper,12);
 assert.equal(result.periods[3].changePct,30);
 assert.match(result.box.stage,/待确认/);
 assert.equal(result.volumes.at(-1).shares,80000);
 history.rows.splice(-7,1);
 assert.equal(get().periods[1].changePct,null);
 assert.equal(get().box,null);
 history.mock=true;
 assert.equal(get(),null);
});
test('scan intake never promotes an early receipt on a later read, or retains another identity',()=>{
 const {completedHistory}=require('../scripts/prepare-scan-history');
 const k=series(),later=at('15:30:00');
 const check=()=>completedHistory(k,'600000','em',day,later);
 k.receivedAt=at('15:09:59');
 assert.equal(check(),false);
 assert.equal(completedHistory(k,'600000','em',day,later+86400000),false);
 k.receivedAt=at('15:10:00');
 assert.equal(check(),true);
 assert.equal(completedHistory(k,'000001','em',day,later),false);
 k.rows.at(-1).sourceConflict=true;
 assert.equal(check(),false);
});
test('scan intake validates the whole archive before dispatch and reports bounded failure classes',async t=>{
 const {prepare}=require('../scripts/prepare-scan-history');
 const fs=require('node:fs'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'history-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stocks=Array.from({length:20},(_,i)=>({...stock,name:'证券',code:String(600000+i)}));
 t.mock.method(require('../src/core/local-close-breadth'),'localReviewContext',()=>({observations:()=>stocks}));
 let calls=0;
 const em={fetchKlineEM:async()=>{calls++;if(calls===1)throw Error('market HTTP 503');throw Object.assign(Error('private'),{statusCode:429});}};
 const run=inspect=>prepare(dir,day,dir,'em','all',em,inspect);
 const file=path.join(dir,'600019.json');
 const save=k=>fs.writeFileSync(file,JSON.stringify(k),{mode:0o600});
 save({...series(),receivedAt:at('15:11:00')});
 await assert.rejects(run(false),/600019/);
 save({...series(),code:'600019',receivedAt:at('15:11:00')});
 assert.equal((await run(true)).remaining,19);
 assert.equal(calls,0);
 const batch=limit=>prepare(dir,day,dir,'em','all',em,false,limit);
 for(const limit of [0,-1,1.5,257,NaN])await assert.rejects(batch(limit),/单批上限/);
 assert.equal(calls,0);
 const r=await run(false);
 assert.equal(r.retained,1);
 assert.equal(r.pauseReason,'restricted');
 assert.equal(r.failures['upstream-5xx'],1);
 assert.equal(r.failures.restricted,calls-1);
 assert.ok(calls<=4);
 assert.equal(r.missing+r.retained+r.remaining,20);
 assert.ok(!JSON.stringify(r).includes('private'));
 em.fetchKlineEM=async code=>({...series(),code,rows:series().rows.slice(0,-1)});
 const stale=await run(false);
 assert.equal(stale.pauseReason,'consecutive-failures');
 assert.equal(stale.failures['wrong-day'],stale.missing);
 const seen=[];
 em.fetchKlineEM=async code=>{
  seen.push(code);
  if(code==='600001')throw Object.assign(Error('private'),{status:429});
  return {...series(),code,receivedAt:at('15:11:00')};
 };
 const first=await batch(1);
 assert.deepEqual([first.retained,first.received,first.remaining,first.deferred],[1,1,18,18]);
 const next=await batch(3);
 assert.deepEqual(seen,['600000','600001']);
 assert.deepEqual([next.retained,next.missing,next.remaining,next.deferred,next.pauseReason],[2,1,17,15,'restricted']);
 assert.equal((await run(true)).remaining,18);
 assert.ok(stale.missing>=8&&stale.missing<=11&&stale.examples.length<=12);
});

test('closing scanners can archive only exact unadjusted original quotes known by publication',()=>{
 const {withClosingReceipts}=require('../src/core/pick-producer-freeze');
 const scannedAt=at('16:00:00'),receivedAt=at('15:12:00');
 const q={...stock,quoteAt:at('15:00:01'),receivedAt:at('15:00:20'),pct:2};
 const k={...series('2026-11-13'),src:'tx',receivedAt};
 k.rows.at(-1).close=q.price;
 const row={code:q.code,price:q.price,trendScannedAt:scannedAt,researchEvidence:{tradeDate:day,source:'tx',receivedAt}};
 const basis={day,stale:false,publication:{scannedAt,codes:[q.code]}};
 const read=(quotes=[q],history=k,raw=row)=>withClosingReceipts([raw],basis,quotes,new Map([[q.code,history]]),session);
 const proof=read().originalCloses[0];
 assert.equal(proof.price,q.price);assert.equal(proof.source,'tencent');
 assert.equal(proof.canTrade,false);assert.equal(proof.canTrain,false);
 assert.equal(basis.originalCloses,undefined);assert.equal(row.priceBasis,undefined);
 for(const patch of [{code:'000001'},{name:'XD样本'},{priceBasis:'qfq'},{quoteSource:'eastmoney'},
  {price:10.201},{partial:true},{receivedAt:scannedAt+1},{quoteAt:at('14:59:59')},{sourceConflict:true}]){
  assert.equal(read([{...q,...patch}]),basis);
 }
 assert.equal(read([q,q]),basis);
 assert.equal(read([q],{...k,receivedAt:scannedAt+1}),basis);
 assert.equal(read([q],k,{...row,price:10.201}),basis);
});

test('selected stock keeps the five-session turnover denominator distinct and expires the live ratio',async()=>{
 const {stockVolumeText}=await import('../public/nova/stock-close-binding.mjs');
 const q={...stock,...observe(),quoteStatus:'recent-unverified'};
 const selected={...stock,measurement:q};
 assert.equal(q.volumeStats.avgTurnover5,1);
 assert.match(stockVolumeText(selected,now+15000),/盘中量比 2 倍.*换手率倍数 1.3 倍.*前五日均换手率 1%/);
 assert.doesNotMatch(stockVolumeText(selected,now+15001),/ 倍/);
 assert.equal(stockVolumeText({...selected,quoteAt:now+1},now+1),'');
 assert.equal(stockVolumeText({...selected,quoteConflict:true},now),'');
 const partial=series();
 partial.rows.at(-3).turnover=null;
 const measured=observe({},partial);
 assert.equal(measured.volumeStats.avgTurnover5,null);
 assert.equal(measured.volumeStats.turnoverMultiple,null);
 assert.equal(measured.volumeStats.liveVolumeRatio,2);
});

test('scan intake reuses a receipt published while another symbol was loading',async t=>{
 const {prepare}=require('../scripts/prepare-scan-history');
 const fs=require('node:fs'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'queued-history-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stocks=['600000','600001'].map(code=>({...stock,name:'证券',code}));
 t.mock.method(require('../src/core/local-close-breadth'),'localReviewContext',()=>({observations:()=>stocks}));
 const calls=[];
 const receipt=code=>({...series(),code,receivedAt:at('15:11:00')});
 const em={fetchKlineEM:async code=>{
  calls.push(code);
  if(calls.length===1){
   const next=stocks.find(x=>x.code!==code).code;
   fs.writeFileSync(path.join(dir,next+'.json'),JSON.stringify(receipt(next)),{mode:0o600});
  }
  return receipt(code);
 }};
 const result=await prepare(dir,day,dir,'em','all',em,false,2);
 assert.equal(calls.length,1);
 assert.deepEqual([result.received,result.retained,result.remaining],[1,1,0]);
});

test('scan intake validates the first writer after an in-flight publication',async t=>{
 const {prepare}=require('../scripts/prepare-scan-history');
 const fs=require('node:fs'),path=require('node:path');
 t.mock.method(require('../src/core/local-close-breadth'),'localReviewContext',()=>({observations:()=>[{...stock,name:'证券',code:'600000'}]}));
 for(const code of ['600000','600999']){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'concurrent-history-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'600000.json');
  const raw=JSON.stringify({...series(),code,receivedAt:at('15:11:00')});
  const em={fetchKlineEM:async requested=>{
   fs.writeFileSync(file,raw,{mode:0o600});
   return {...series(),code:requested,receivedAt:at('15:12:00')};
  }};
  const pending=prepare(dir,day,dir,'em','all',em,false,1);
  if(code==='600000'){
   const result=await pending;
   assert.deepEqual([result.received,result.retained,result.remaining],[0,1,0]);
  }else await assert.rejects(pending,/600000/);
  assert.deepEqual(fs.readdirSync(dir),['600000.json']);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
 }
});

test('bounded daily backfill skips attempted gaps without counting them as retained',async t=>{
 const {prepare}=require('../scripts/prepare-scan-history');
 const fs=require('node:fs'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'history-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stocks=['600000','600001','600002'].map(code=>({...stock,name:'证券',code}));
 t.mock.method(require('../src/core/local-close-breadth'),'localReviewContext',()=>({observations:()=>stocks}));
 const pass=new Set(),calls=[],em={fetchKlineEM:async code=>{
  calls.push(code);
  return code==='600000'?null:{...series(),code,receivedAt:at('15:11:00')};
 }};
 const batch=()=>prepare(dir,day,dir,'em','all',em,false,2,[],pass);
 const a=await batch(),b=await batch(),c=await batch();
 assert.deepEqual(calls,stocks.map(x=>x.code));
 assert.deepEqual([a.missing,a.received,a.remaining],[1,1,1]);
 assert.deepEqual([b.held,b.received,b.retained,b.remaining],[1,1,1,1]);
 assert.deepEqual([c.held,c.received,c.retained,c.remaining],[1,0,2,1]);
 const inspect=await prepare(dir,day,dir,'em','all',{},'codes');
 assert.deepEqual(inspect.missingCodes,['600000']);
 assert.equal(inspect.remaining,1);
});

test('eligible backfill preserves too-short listings as gaps without spending a provider slot',async t=>{
 const {prepare}=require('../scripts/prepare-scan-history');
 const fs=require('node:fs'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'listed-history-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stocks=['600000','600001','600002'].map(code=>({...stock,code,name:'证券',floatCap:100e8}));
 t.mock.method(require('../src/core/local-close-breadth'),'localReviewContext',()=>({
  observations:()=>stocks,rosterCodes:stocks.map(q=>q.code)}));
 const sessions=require('../src/core/research-calendar-source').readResearchCalendar({symbol:'600000'}).tradeDates.filter(d=>d<=day);
 const listedDates=new Map([['600000',sessions.at(-20)],['600001',sessions.at(-21)]]);
 const roster=t.mock.method(require('../src/server/exchange-roster'),'readRoster',()=>({listedDates,receivedAt:now,sha256:'f'.repeat(64)}));
 const calls=[],pass=new Set(),em={fetchKlineEM:async code=>{calls.push(code);return null;}};
 const run=inspect=>prepare(dir,day,dir,'em','eligible',em,inspect,inspect?null:1,[dir],inspect?null:pass,dir);
 const inventory=await run('codes');
 assert.deepEqual(inventory.missingCodes,stocks.map(x=>x.code));
 assert.deepEqual(inventory.shortListings,[{code:'600000',listedDate:sessions.at(-20),maxBars:20}]);
 assert.equal(inventory.remaining,3);
 const a=await run(false),b=await run(false);
 assert.deepEqual(calls,['600001','600002']);
 assert.equal(a.received+b.received,0);
 assert.equal(a.remaining,2);
 assert.equal(b.remaining,2);
 assert.equal(pass.has('600000'),false);
 roster.mock.mockImplementation(()=>null);
 await assert.rejects(run(false),/名册/);
 assert.equal(calls.length,2);
});

test('reported close half-step requires the same trend result, aligned prices and rounded volume',()=>{
 const {reportedCloseMatches}=require('../src/core/close-market-scan');
 const k={...series(),src:'ths',receivedAt:at('15:12:00')};
 for(const r of k.rows)Object.assign(r,{pct:0,reportedVolumeShares:r.volume*100});
 const b=k.rows.at(-1);
 Object.assign(b,{amount:10005000,volume:10005,reportedVolumeShares:1000490});
 const q={...stock,name:'证券',canTrade:false,canNotify:false,quoteAt:at('15:00:01'),receivedAt:at('15:09:00'),
   open:b.open,high:b.high,low:b.low,price:b.close,pct:0,volume:b.volume,amount:10000000,floatCap:100e8};
 const check=(change={})=>reportedCloseMatches({...q,...change},k,day,at('15:13:00'));
 const original=JSON.stringify([q,k]);
 assert.equal(check(),true);
 assert.equal(JSON.stringify([q,k]),original);
 assert.equal(check({volume:q.volume-1}),false);
 assert.equal(check({high:q.high+0.01}),false);
 assert.equal(check({amountConflict:true}),false);
 b.amount+=.01;
 assert.equal(check(),false);
 b.amount=10005000;
 k.rows.at(-2).amount=10002000/.98;
 assert.equal(check(),false);
});
