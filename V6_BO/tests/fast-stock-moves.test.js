'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createFastStockMoves,withNativeTicks}=require('../src/core/fast-stock-moves');
const at=time=>Date.parse('2026-11-20T'+time+'+08:00');
const row=(quoteAt,price,overrides={})=>({code:'600519',name:'样本股',price,quoteAt,receivedAt:quoteAt+200,
 quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,...overrides});
const base=at('10:00:00');
const codes=['600519','000858'];

test('native fields retain their exact focused quote and original clock without entering saved moves',()=>{
 const observe=createFastStockMoves();
 const original=row(base,10,{quoteSource:'eastmoney',priceBasis:'unadjusted',speed:0,volumeRatio:0,fiveMinuteChangePct:-1.2});
 const moves=observe(codes,[original],base+500);
 assert.equal(JSON.stringify(moves).includes('nativeTicks'),false);
 assert.equal(withNativeTicks({...moves},base+500,true).nativeTicks,undefined);
 assert.equal(withNativeTicks(moves,base+499,true).nativeTicks,undefined);
 assert.equal(withNativeTicks(moves,base+500,false).nativeTicks,undefined);
 assert.equal(withNativeTicks(moves,base+15001,true).nativeTicks,undefined);
 const [native]=withNativeTicks(moves,base+15000,true).nativeTicks;
 assert.deepEqual([native.price,native.quoteAt,native.receivedAt,native.quoteSource],[10,base,base+200,'eastmoney']);
 assert.match(native.quoteRecordId,/^[a-f0-9]{64}$/);
 assert.deepEqual(Object.values(native.sourceFields).map(f=>[f.field,f.value]),[['f22',0],['f11',-1.2],['f10',0]]);
 for(const field of Object.values(native.sourceFields)){
  assert.equal(field.priceRecordId,native.quoteRecordId);
  assert.equal(field.recordId,native.quoteRecordId);
  assert.equal(field.canTrade,false);assert.equal(field.canNotify,false);
 }
 assert.equal(native.canTrade,false);assert.equal(native.canNotify,false);
 native.sourceFields.speed.value=99;
 assert.equal(withNativeTicks(moves,base+1000,true).nativeTicks[0].sourceFields.speed.value,0);
 const close=at('11:30:00');
 const last=observe(codes,[{...original,quoteAt:close-1000,receivedAt:close-800}],close-600);
 assert.equal(withNativeTicks(last,close-1,true).nativeTicks.length,1);
 assert.equal(withNativeTicks(last,close,true).nativeTicks,undefined);
});

test('native fields reject stale, unauthorized, disputed, dropped or regressing focused quotes',()=>{
 const observe=createFastStockMoves();
 const q=(quoteAt,speed=3,extra={})=>row(quoteAt,10,{quoteSource:'eastmoney',priceBasis:'unadjusted',speed,...extra});
 const project=(symbols,rows,now,options)=>withNativeTicks(observe(symbols,rows,now,options),now,true).nativeTicks;
 const first=q(base);
 assert.equal(project(codes,[first],base+500)[0].sourceFields.speed.value,3);
 assert.equal(project(codes,[first],base+1000).length,1,'the identical original receipt may be read again');
 assert.equal(project(codes,[{...first,receivedAt:base+1100}],base+1200),undefined);
 assert.equal(project(codes,[first],base+1300),undefined,'a conflicting repeat cannot be restored');
 assert.equal(project(codes,[q(base+5000)],base+5500).length,1);
 assert.equal(project(codes,[q(base+3000)],base+5600),undefined);
 assert.equal(project([],[],base+5700),undefined);
 assert.equal(project(codes,[q(base+5000)],base+5800),undefined);
 assert.equal(project(codes,[q(base+6000,3,{canNotify:false})],base+6500),undefined);
 assert.equal(project(codes,[q(base+7000,3,{sourceConflict:true})],base+7500),undefined);
 assert.equal(project(codes,[q(base+7000)],base+7600),undefined);
 assert.equal(project(codes,[q(base+8000),q(base+8000,4)],base+8500),undefined);
 assert.equal(project(codes,[q(base+8000)],base+8600),undefined);
 assert.equal(project(codes,[q(base+9000)],base+24001),undefined);
 assert.equal(project(codes,[q(base+25000,3,{quoteSource:'tencent'})],base+25500),undefined);
 assert.equal(project(codes,[q(base+26000)],base+26500).length,1);
});

test('a focused quote with a witnessed same-tick supplement keeps both original receipt identifiers',()=>{
 const {supplementQuoteFields,quoteRecordId}=require('../src/core/quote-observation-view');
 const price=row(base,10,{priceBasis:'unadjusted'});
 const supplement={...price,quoteSource:'eastmoney',receivedAt:base+300,speed:0,fiveMinuteChangePct:0};
 const now=base+500,merged=supplementQuoteFields(price,supplement,now);
 const read=row=>withNativeTicks(createFastStockMoves()(codes,[row],now),now,true).nativeTicks;
 const tick=read(merged)[0];
 assert.equal(tick.quoteSource,'tencent');
 assert.equal(tick.quoteRecordId,quoteRecordId(price));
 for(const field of Object.values(tick.sourceFields)){
  assert.equal(field.value,0);assert.equal(field.priceRecordId,quoteRecordId(price));
  assert.equal(field.recordId,quoteRecordId(supplement));assert.equal(field.supplemented,true);
 }
 assert.equal(read({...merged,receivedAt:base+400}),undefined,'receiving a different price row does not rebind proof');
});

test('重点股在完整一分钟之前可显示涨速线索和真实覆盖',()=>{
 const observe=createFastStockMoves();
 const first=observe(codes,[row(base,100)],base+500);
 assert.equal(first.comparable,0);
 const result=observe(codes,[row(base+8000,101.2)],base+8500);
 assert.equal(result.count,1);
 assert.equal(result.requested,2);
 assert.equal(result.observed,1);
 assert.equal(result.items[0].spanMs,8000);
 assert.equal(result.items[0].baseAt,base);
 assert.equal(result.items[0].risePct,1.2);
 assert.equal(result.items[0].canTrade,false);
 assert.equal(result.items[0].canNotify,false);
});

test('回落后再快涨可用窗口内低位作比较，并保留同源简称',()=>{
 const observe=createFastStockMoves();
 observe(codes,[row(base,100)],base+500);
 observe(codes,[row(base+5000,98)],base+5500);
 observe(codes,[row(base+8000,97,{name:''})],base+8500);
 const result=observe(codes,[row(base+10000,99.1,{name:'600519'})],base+10500);
 assert.equal(result.count,1);
 assert.equal(result.items[0].basePrice,98,'相距不足五秒的最低价不参比');
 assert.equal(result.items[0].spanMs,5000);
 assert.equal(result.items[0].risePct,1.122);
 assert.equal(result.items[0].name,'样本股');
});

test('来源、竞价阶段、缺行和过期改变时重新开始观察',()=>{
 const observe=createFastStockMoves();
 const run=(time,price,overrides)=>observe(codes,[row(time,price,overrides)],time+500);
 run(base,90);
 assert.equal(run(base+5000,91,{quoteSource:'eastmoney'}).comparable,0);
 observe(codes,[],base+10000);
 assert.equal(run(base+15000,99,{quoteSource:'eastmoney'}).comparable,0);
 assert.equal(observe(codes,[row(base+15000,99)],base+35000).observed,0);
 const auction=createFastStockMoves();
 const first=at('09:19:55'),next=at('09:20:00');
 auction(codes,[row(first,90)],first+500);
 assert.equal(auction(codes,[row(next,95)],next+500).comparable,0);
 assert.equal(auction(codes,[row(next+5000,96)],next+5500).count,1);
});

test('覆盖之外、冲突重复和超过一分钟的基准不会生成异动',()=>{
 const observe=createFastStockMoves();
 observe(codes,[row(base,100)],base+300);
 assert.equal(observe(codes,[row(base+61000,110)],base+61500).comparable,0);
 assert.equal(observe(codes,[row(base+70000,111),row(base+70000,112)],base+70500).observed,0);
 assert.equal(observe(codes,[row(base+75000,110,{code:'600000'})],base+75500).observed,0);
});

test('近期异动留存三分钟并保留事件时点，采集诊断区分失败与有效覆盖',()=>{
 const observe=createFastStockMoves();
 observe(codes,[row(base,100)],base+500);
 const caught=observe(codes,[row(base+5000,102)],base+5500,{startedAt:base+5200});
 assert.deepEqual(caught.sources,[{source:'tencent',observed:1,medianAgeMs:500,p95AgeMs:500}]);
 assert.equal(caught.fetchMs,300);
 observe(codes,[row(base+5000,102)],base+6500); // same source time cannot extend the event
 const after=observe(codes,[],base+10500,{failed:true});
 assert.equal(after.items.length,0);
 assert.equal(after.recentItems[0].detectedAt,base+5500);
 assert.equal(after.recentItems[0].quoteAt,base+5000);
 assert.equal(after.sessionTotals[0].failedRounds,1);
 assert.equal(after.sessionTotals[0].requested,8);
 assert.equal(after.sessionTotals[0].observed,3);
 assert.equal(observe(codes,[],base+185500).recentItems.length,0);
 const afternoon=observe(codes,[],at('13:00:05'));
 assert.deepEqual(afternoon.sessionTotals.map(row=>row.phase),['morning','afternoon']);
 const nextOpen=Date.parse('2026-11-23T09:15:05+08:00');
 assert.deepEqual(observe(codes,[],nextOpen).sessionTotals.map(row=>row.phase),['auction-revocable']);
});

test('同源更正异动终点或比较基准时撤销旧线索并重建观察窗口',()=>{
 for(const correctedAt of [base,base+5000]){
  const observe=createFastStockMoves();
  observe(codes,[row(base,100)],base+500);
  assert.equal(observe(codes,[row(base+5000,102)],base+5500).count,1);
  const corrected=observe(codes,[row(correctedAt,101)],base+6500);
  assert.equal(corrected.count,0);
  assert.equal(corrected.recentItems.length,0);
  assert.equal(corrected.comparable,0);
  assert.equal(observe(codes,[row(base+12000,103)],base+12500).comparable,0);
  assert.equal(observe(codes,[row(base+17000,105)],base+17500).count,1);
 }
});

test('同源明确冲突和重复批次中的更正不能留下被推翻的异动',()=>{
 for(const rows of [[row(base+5000,102,{sourceConflict:true})],
                    [row(base+5000,102),row(base+5000,101)]]){
  const observe=createFastStockMoves();
  observe(codes,[row(base,100)],base+500);
  assert.equal(observe(codes,[row(base+5000,102)],base+5500).count,1);
  const result=observe(codes,rows,base+6500);
  assert.equal(result.observed,0);
  assert.equal(result.recentItems.length,0);
  assert.equal(observe(codes,[row(base+12000,104)],base+12500).comparable,0);
 }
});

test('独立来源变化和普通失败不撤销有效的历史线索',()=>{
 const observe=createFastStockMoves();
 observe(codes,[row(base,100)],base+500);
 observe(codes,[row(base+5000,102)],base+5500);
 const switched=observe(codes,[row(base+5000,101,{quoteSource:'eastmoney'})],base+6500);
 assert.equal(switched.recentItems[0].price,102);
 assert.equal(observe(codes,[],base+8500,{failed:true}).recentItems[0].detectedAt,base+5500);
});

test('本地时钟回拨不展示未来异动或继承未来比较和计数',()=>{
 const observe=createFastStockMoves();
 observe(codes,[row(base,100)],base+500);
 assert.equal(observe(codes,[row(base+5000,102)],base+5500).count,1);
 const result=observe(codes,[row(base,100)],base+700);
 assert.equal(result.count,0);
 assert.equal(result.recentItems.length,0);
 assert.equal(result.comparable,0);
 assert.equal(result.sessionTotals[0].rounds,1);
 const resumed=observe(codes,[row(base+5000,101.2)],base+5700);
 assert.equal(resumed.count,1);
 assert.equal(resumed.items[0].baseAt,base);
});

test('缺少来源的行不能形成异动，也不撤销已留存的同源线索',()=>{
 const observe=createFastStockMoves();
 assert.equal(observe(codes,[row(base,100,{quoteSource:undefined})],base+500).observed,0);
 observe(codes,[row(base,100)],base+1000);
 assert.equal(observe(codes,[row(base+5000,102)],base+5500).count,1);
 const result=observe(codes,[row(base+5000,99,{quoteSource:undefined})],base+6500);
 assert.equal(result.observed,0);
 assert.equal(result.recentItems[0].price,102);
});

test('重点股5秒观察区分新报价、重复时点和采集空档，不影响15秒门槛',()=>{
 const observe=createFastStockMoves();
 const first=observe(codes,[row(base,100)],base+300);
 assert.equal(first.cadence.intervalMs,null);
 assert.equal(first.cadence.noRow,1);
 const next=observe(codes,[row(base+5000,101)],base+5300);
 assert.equal(next.cadence.intervalMs,5000);
 assert.equal(next.cadence.withinTarget,1);
 const repeated=observe(codes,[row(base+5000,101)],base+10300);
 assert.equal(repeated.cadence.withinTarget,0);
 assert.equal(repeated.cadence.unchanged,1);
 const late=observe(codes,[row(base+21000,102)],base+21300);
 assert.equal(late.cadence.intervalMs,11000);
 assert.equal(late.cadence.withinTarget,0);
 assert.equal(late.cadence.longInterval,1);
 assert.equal(late.sessionTotals[0].overTargetRounds,1);
 assert.equal(late.sessionTotals[0].withinTarget,1);
 assert.equal(observe(codes,[],at('13:00:05')).cadence.intervalMs,null);
 assert.equal(observe(codes,[],base).cadence.intervalMs,null);
});
test('重点股拒绝重复、冲突和无时钟，分列到达过期与等待过期',()=>{
 const observe=createFastStockMoves(),now=base+20000;
 const batch=['600519','000858','600000','601398','000001','000002','000003'];
 const result=observe(batch,[
  row(base,100,{receivedAt:base+15001}),
  row(base,100,{code:'000858',receivedAt:base+15000}),
  row(base+5000,100,{code:'600000'}),
  row(base,100,{code:'601398',receivedAt:null}),
  row(now-1000,100,{code:'000001',sourceConflict:true}),
  row(now-1000,100,{code:'000002'}),row(now-1000,100,{code:'000002'}),
  row(now-1000,100,{code:'999999'})],now);
 const c=result.cadence;
 assert.deepEqual([c.staleAtReceipt,c.expiredWaiting,c.invalid,c.conflict,c.duplicate,c.noRow,result.observed],[1,1,1,1,1,1,1]);
 assert.equal(c.overAge,1);
 assert.equal(c.intervalMs,null);
 assert.equal(JSON.stringify(c).includes('600519'),false);
});

test('切源、跨日、缺轮及零分母不产生5秒连续达标记录',()=>{
 const observe=createFastStockMoves();
 observe(codes,[row(base,100)],base+500);
 const changed=observe(codes,[row(base+5000,101,{quoteSource:'sina'})],base+5500);
 assert.equal(changed.cadence.unpaired,1);
 const none=observe([],[],base+10500);
 assert.equal(none.requested,0);
 assert.equal(none.cadence.withinTarget,0);
 const back=observe(codes,[row(base+15000,102,{quoteSource:'sina'})],base+15500);
 assert.equal(back.cadence.unpaired,1);
 const next=Date.parse('2026-11-23T10:00:00+08:00');
 const after=observe(codes,[row(next,99)],next+300);
 assert.equal(after.cadence.intervalMs,null);
 assert.equal(after.sessionTotals[0].overTargetRounds,0);
 assert.equal(after.sessionTotals[0].withinTarget,0);
});

test('采集层丢弃的时效证据按公私名册投影且不覆盖成功报价',()=>{
 const observe=createFastStockMoves();
 const r=observe(codes,[row(base,100)],base+200,{rejected:new Map([['600519','conflict'],['000858','expiredWaiting'],['600000','staleAtReceipt']])});
 assert.equal(r.observed,1);
 assert.equal(r.cadence.expiredWaiting,1);
 assert.equal(r.cadence.noRow+r.cadence.conflict+r.cadence.staleAtReceipt,0);
 assert.equal(JSON.stringify(r).includes('600000'),false);
});

test('撤回旧源线索只计一次且不重置另一来源的新窗口',()=>{
 const observe=createFastStockMoves(),code=codes[0];
 observe(codes,[row(base,100)],base+500);
 observe(codes,[row(base+5000,102)],base+5500);
 observe(codes,[row(base+6000,100,{quoteSource:'eastmoney'})],base+6500);
 const conflictTicks=[base,base+5000].map(quoteAt=>({code,quoteSource:'tencent',quoteAt}));
 const updated=observe(codes,[row(base+11000,102,{quoteSource:'eastmoney'})],base+11500,{conflictTicks});
 assert.equal(updated.comparable,1);
 assert.equal(updated.items[0].quoteSource,'eastmoney');
 assert.equal(updated.cadence.retractedClues,1);
 assert.equal(updated.cadence.conflict,0);
 assert.equal(observe(codes,[],base+12500,{conflictTicks}).cadence.retractedClues,0);
});

test('a separate exact minute uses the true source endpoints rather than the low, including zero and negative returns',()=>{
 for(const price of [98,100,101]){
  const observe=createFastStockMoves();
  const run=(delta,value,extra={})=>observe(codes,[row(base+delta,value,{priceBasis:'unadjusted',...extra})],base+delta+500);
  assert.deepEqual(run(0,100).minuteSpeeds,[]);
  assert.deepEqual(run(40000,92).minuteSpeeds,[]);
  const result=run(60000,price);
  assert.equal(result.items[0].basePrice,92);
  const [r]=result.minuteSpeeds;
  assert.ok(Math.abs(r.value-(price-100))<1e-10);
  assert.equal(r.kind,'computed-60s');assert.equal(r.basePrice,100);
  assert.equal(r.baseReceivedAt,base+200);assert.equal(r.quoteAt-r.baseAt,60000);
  assert.match(r.recordId,/^[a-f0-9]{64}$/);assert.notEqual(r.recordId,r.baseRecordId);
  assert.equal(r.canNotify,false);assert.equal(r.canTrade,false);
 }
});

test('minute change cannot stretch seconds or switch source, identity, basis, day, missing, or conflicted endpoint',()=>{
 for(const [delta,extra] of [[59999,{}],[60001,{}],[60000,{quoteSource:'eastmoney'}],[60000,{priceBasis:'qfq'}],
   [60000,{sourceConflict:true}],[60000,{code:codes[1]}],[60000,{canNotify:false}],[86460000,{}]]){
  const observe=createFastStockMoves();
  observe(codes,[row(base,100,{priceBasis:'unadjusted'})],base+500);
  const q=row(base+delta,103,{priceBasis:'unadjusted',...extra});
  assert.deepEqual(observe(codes,[q],base+delta+500).minuteSpeeds,[]);
 }
 for(const stale of [true,false]){
  const observe=createFastStockMoves();
  observe(codes,[row(base,100,{priceBasis:'unadjusted'})],base+(stale?15001:500));
  if(!stale)observe(codes,[],base+20000);
  assert.deepEqual(observe(codes,[row(base+60000,101,{priceBasis:'unadjusted'})],base+60200).minuteSpeeds,[]);
 }
});

test('a repeated endpoint cannot create another minute pair, and the closing minute cannot bridge lunch',()=>{
 const observe=createFastStockMoves();
 const q=t=>row(t,100,{priceBasis:'unadjusted'});
 observe(codes,[q(base)],base+500);
 const end=q(base+60000);
 assert.equal(observe(codes,[end],base+60500).minuteSpeeds.length,1);
 assert.equal(observe(codes,[end],base+62000).minuteSpeeds.length,0);
 const last=at('11:29:05');
 observe(codes,[q(last)],last+500);
 assert.equal(observe(codes,[q(last+60000)],last+60500).minuteSpeeds.length,0);
});

test('five-minute returns use both exact endpoints, without extending the 60s low or replacing a native field',()=>{
 for(const price of [98,100,102]){
  const observe=createFastStockMoves();
  const run=(ms,p)=>observe(codes,[row(base+ms,p,{priceBasis:'unadjusted',speed:7,fiveMinuteChangePct:9})],base+ms+500);
  run(0,100);run(10000,70);run(240000,price);
  const r=run(300000,price);
  assert.equal(r.count,0);assert.equal(r.windowSeconds,60);
  assert.equal(r.minuteSpeeds[0].value,0);
  const [v]=r.fiveMinuteReturns;assert.equal(v.kind,'computed-300s');
  assert.equal(v.baseAt,base);assert.equal(v.quoteAt,base+300000);assert.equal(v.windowMs,300000);
  assert(Math.abs(v.value-(price-100))<1e-10);assert.equal(v.recordId,r.minuteSpeeds[0].recordId);
  assert.notEqual(v.baseRecordId,r.minuteSpeeds[0].baseRecordId);assert.equal(v.canTrade,false);assert.equal(v.canNotify,false);
  assert.deepEqual(run(300000,price).fiveMinuteReturns,[]);
 }
});

test('no synthetic five-minute pair on source/phase gaps, missed endpoints, conflicts or stale data',()=>{
 const q=(ms,extra)=>row(base+ms,100,{priceBasis:'unadjusted',...extra});
 for(const value of ['conflict','missing','source','stale','short','long','wrongBasis']){
  const observe=createFastStockMoves();
  observe(codes,[q(0)],base+500);
  if(value==='missing')observe(codes,[],base+15000);
  const end=value==='short'?299999:value==='long'?300001:300000;
  const next=q(end,value==='source'?{quoteSource:'eastmoney'}:value==='wrongBasis'?{priceBasis:'qfq'}:{});
  const conflictTicks=value==='conflict'?[{code:next.code,quoteAt:base,quoteSource:next.quoteSource}]:[];
  const r=observe(codes,[next],base+end+(value==='stale'?15001:500),{conflictTicks});
  assert.deepEqual(r.fiveMinuteReturns,[],value);
 }
 const observe=createFastStockMoves();
 for(const t of [at('11:25:05'),at('11:30:05')])assert.deepEqual(observe(codes,[row(t,100,{priceBasis:'unadjusted'})],t+500).fiveMinuteReturns,[]);
});

test('a late packet can only challenge a retained quote in its original identity, session and basis',()=>{
 const observe=createFastStockMoves(),priceBasis='unadjusted';
 observe(codes,[row(base,100,{priceBasis})],base+500);
 const old=row(base,105,{priceBasis,receivedAt:base+300000,quoteFreshness:'stale',canTrade:false});
 for(const changes of [{code:'000858'},{quoteSource:'eastmoney'},{priceBasis:'qfq'},{tradeDate:'2026-11-19'},
   {receivedAt:base+86400000},{mock:true},{price:100},{price:0},{quoteAt:base+1}]){
  assert.equal(observe.disputesEndpoint({...old,...changes}),false);
 }
 assert.equal(observe.disputesEndpoint(old),true);
});

test('a disputed original tick cannot seed a new window when either price is replayed',()=>{
 const observe=createFastStockMoves(),priceBasis='unadjusted';
 const q=(t,p,receivedAt,quoteSource='tencent')=>row(t,p,{priceBasis,receivedAt,quoteSource});
 observe(codes,[q(base,100,base+100)],base+100);
 const correction=observe(codes,[q(base,101,base+5000)],base+5000);
 assert.equal(correction.observed,0);
 assert.equal(correction.cadence.conflict,1);
 observe([],[],base+8000);
 for(const [p,delay] of [[100,10000],[101,15000]]){
  const repeated=q(base,p,base+delay);
  assert.equal(observe.disputesEndpoint(repeated),true);
  assert.equal(observe(codes,[repeated],base+delay).observed,0);
 }
 const independent=q(base,100,base+15000,'eastmoney');
 assert.equal(observe.disputesEndpoint(independent),false);
 assert.equal(observe(codes,[independent],base+15000).observed,1);
 const next=observe(codes,[q(base+60000,102,base+60100,'eastmoney')],base+60100);
 assert.equal(next.minuteSpeeds[0]?.baseAt,base);
 assert.equal(observe.disputesEndpoint(q(base,100,base+10000)),false);
});

test('contradictory prices inside the first batch block only that original supplier instant',()=>{
 const observe=createFastStockMoves(),priceBasis='unadjusted';
 const tick=row(base,100,{priceBasis});
 const result=observe(codes,[tick,{...tick,price:101}],base+500);
 assert.equal(result.cadence.duplicate,1);
 const repeated={...tick,receivedAt:base+5000};
 assert.equal(observe.disputesEndpoint(repeated),true);
 assert.equal(observe.disputesEndpoint({...repeated,code:codes[1]}),false);
 assert.equal(createFastStockMoves().disputesEndpoint(repeated),false);
 const next=row(base+5000,102,{priceBasis});
 assert.equal(observe(codes,[next],base+5500).observed,1);
});

test('morning close accepts only the exact final source clock in its own second for retrospective intervals',()=>{
 const close=at('11:30:00'),priceBasis='unadjusted';
 for(const [source,delay,valid] of [[0,999,true],[1,400,false],[0,1000,false],[-500,600,false],[-800,500,true]]){
  const observe=createFastStockMoves(),end=close+source;
  observe(codes,[row(end-300000,100,{priceBasis})],end-300000+500);
  const [pair]=observe(codes,[row(end,110,{priceBasis})],end+delay).fiveMinuteReturns;
  assert.equal(!!pair,valid);
  if(pair)assert.equal(pair.canNotify||pair.canTrade,false);
 }
});

test('a late older low cannot seed a false rebound in observation-only focus seats',()=>{
 for(const first of ['eastmoney','tencent']){
  const observe=createFastStockMoves();
  const run=(quoteAt,price,receivedAt,quoteSource='tencent')=>
   observe(['600519'],[row(base+quoteAt,price,{quoteSource,receivedAt:base+receivedAt,priceBasis:'unadjusted'})],base+receivedAt+100);
  assert.equal(run(5000,100,5500,first).observed,1);
  const late=run(2000,95,8000);
  const next=run(10000,100,10500);
  assert.equal(next.count,0,'an earlier low must not replace the last observed time');
  assert.equal(next.comparable,0);
  assert.equal(late.observed,0);
  assert.equal(late.cadence.invalid,1);
  assert.equal(run(15000,103,15500).count,1,'fresh comparisons resume on the following pair');
 }
});
