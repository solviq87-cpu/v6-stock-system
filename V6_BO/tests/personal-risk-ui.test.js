'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {directory}=require('../src/selection/directory');
const {assessRisk}=require('../src/selection/monitor-risk');
const day='2026-12-25',now=Date.parse(day+'T10:00:00+08:00');
const row={code:'600007',name:'中国国贸',score:100,signalId:'owner-watch',day};
const stock={code:row.code,name:row.name,preClose:10,price:10,pct:0,quoteAt:now-500,
 receivedAt:now-100,tradeDate:day,priceBasis:'unadjusted',quoteSource:'tencent',canNotify:true,amount:1e6,amountUnit:'CNY'};
const watch={...row,condition:{direction:'below',price:10,expiresAt:now+5000,approachDistance:0}};
const monitor={...assessRisk({row,stock,watch,now}),poolId:'watch',label:'本人重点跟踪',
 selectedAt:null,originalReasons:['本人跟踪'],expiresAt:now+10000};
const marketRisk={day,checkedAt:now,sourceAt:now-1000,expiresAt:now+1000,blocked:true,level:'high',
 impact:'拦截机会提醒',coverage:'名册覆盖 2/2 只',missing:[],reasons:['市场偏冷']};
test('所有池均无可用数据时仍显示本人跟踪和大盘预警，不计为入选',async()=>{
 const {checkedPools,stockRiskView}=await import('../public/nova/selection-pools.js');
 const data={ok:true,day,status:'unavailable',completedAt:now,version:'isolated',canNotify:false,
  pools:directory.map(d=>({...d,count:null,status:'unavailable',items:[],missing:['待核']})),
  riskMonitors:[monitor,{...monitor,canNotify:true}],marketRisk};
 const s=checkedPools(data,now);
 assert.equal(s.active,false);
 assert.equal(s.marketRisk.blocked,true);
 assert.equal(s.monitors.length,1);
 assert.equal(s.monitors[0].selectedAt,null);
 assert.equal(stockRiskView(row,s.monitors[0],now).label,'已拦截 · 高风险');
});
test('同股高分不掩盖流动性风险，错股错信号与过期价位不能串用',async()=>{
 const {stockRiskView}=await import('../public/nova/selection-pools.js');
 const v=stockRiskView(row,monitor,now);
 assert.deepEqual(v.prices,['本人跟踪下限 10 元']);
 assert.match(v.reasons.join(),/流动性/);
 assert.equal(v.at,stock.quoteAt);
 assert.equal(v.checkedAt,now);
 assert.ok(v.missing.includes('即时行情资格'));
 for(const patch of [{name:'另一家公司'},{code:'600000'},{signalId:'unrelated'},{checkedAt:now+1},{canTrade:true}]){
  const other=stockRiskView(row,{...monitor,...patch},now);
  assert.equal(other.level,'unknown');
  assert.deepEqual(other.prices,[]);
 }
 assert.deepEqual(stockRiskView(row,monitor,watch.condition.expiresAt).prices,[]);
 assert.match(stockRiskView(row,monitor,monitor.expiresAt).label,/过期/);
});
test('大盘风险到期及缺时钟后仅待核，复盘拒绝未来或可自动学习的记录',async()=>{
 const {marketRiskView,riskHistory}=await import('../public/nova/selection-reports.js');
 assert.equal(marketRiskView(marketRisk,now).level,'high');
 for(const m of [undefined,{...marketRisk,sourceAt:null},{...marketRisk,expiresAt:now}])
  assert.equal(marketRiskView(m,now).level,'unknown');
 const c={...row,scope:'stock',level:'high',label:'本人重点跟踪',reason:'风险',originalReasons:[],
  day,recordedAt:now,at:now-10,learningEligible:false};
 assert.deepEqual(riskHistory([c,{...c,recordedAt:now+1},{...c,at:now+10},{...c,learningEligible:true},
  {...c,signalId:null},{...c,day:'2026-12-24'}],day,now),[c]);
});
