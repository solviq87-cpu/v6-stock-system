'use strict';
// Isolated contract examples. No provider, clock alteration, private
// authority, production signal, or gateway is involved.
const test=require('node:test'),assert=require('node:assert/strict');
const {assessRisk}=require('../src/selection/monitor-risk');
const {day,now:close,stamp}=require('./fixtures/personal-relay.cjs');
const {createParticipationPlan}=require('../src/core/participation-plan');
const {evaluateOvernightGapRisk}=require('../src/core/overnight-gap-risk-evaluation');
const now=stamp('10:01');
const row={code:'600007',name:'中国国贸',score:100,signalId:'original',invalidation:['原条件撤回']};
const quote={code:row.code,name:row.name,price:10,pct:0,preClose:10,amount:5e6,amountUnit:'CNY',
 tradeDate:day,quoteSource:'tencent',quoteAt:now-1500,receivedAt:now-1000,priceBasis:'unadjusted',canNotify:true};
const see=(patch={},extra={})=>assessRisk({row,stock:{...quote,...patch},now,...extra});
const event=(r,id)=>r.events.some(e=>e.id===id);
test('原硬风险优先于机会分，成交额与风险评分沿用原边界，未知不可当作安全',()=>{
 for(const [patch,reason] of [[{st:true},/ST/],[{suspended:true},/停牌/],[{amount:4999999},/流动性/],
   [{amount:0},/成交额为零/],[{riskScore:85},/综合风险过高/],[{limitUpCount:4},/连续涨停/]]){
  const r=see(patch);
  assert.equal(r.level,'high',JSON.stringify(patch));
  assert.equal(r.blocked,true);
  assert.match(r.reasons.join(),reason);
  assert.equal(r.canNotify,false);
 }
 assert.equal(see({riskScore:84,limitUpCount:3}).blocked,false);
 for(const patch of [{amount:null},{amountUnit:'USD'},{amount:1,amountStatus:'estimated'},{riskScore:'bad'},
    {st:'unknown'},{isSuspended:'unknown'}]){
  const r=see(patch);
  assert.equal(r.blocked,true);
  assert.equal(r.level,'unknown');
  assert.equal(r.triggered,false);
  assert.ok(r.missing.length>0);
 }
});
test('旧追高提示不升格成硬拦截，15 秒外基础行情、未验证来源均不能触发即时告警',()=>{
 for(const [pct,id] of [[5,'chase'],[8,'chase-high'],[9.5,'near-limit']]){
  const r=see({pct,price:10+pct/10,verifiedLive:true});
  assert.equal(event(r,id),true);
  assert.equal(r.blocked,false);
  assert.equal(r.triggered,false);
  assert.ok(r.missing.includes('即时行情资格'));
 }
 assert.equal(see({price:11,pct:8}).level,'unknown');
 assert.equal(see({price:10.8,pct:8,quoteAt:now-15001}).level,'elevated');
 for(const patch of [{quoteAt:now-600001},{code:'600000'},{name:'另一个证券'},{receivedAt:now+1},
   {priceBasis:'qfq'},{source:'WB122'},{provenance:{revoked:true}},{tradeDate:'2026-12-24'}]){
  const r=see({price:10.8,pct:8,...patch});
  assert.equal(r.quoteAt,null,JSON.stringify(patch));
  assert.equal(r.triggered,false);
 }
 assert.equal(see({price:10.8,pct:8},{previous:see()}).quoteAt,null);
});
test('仅原已冻结计划和本人有效跟踪条件能给出价位，不能套用入选价或文本点位',()=>{
 const x=require('./helpers/participation-plan-fixture').fixture(),p=createParticipationPlan(x);
 const read=(plan,price=10)=>assessRisk({row:{...x.signal,participationPlan:plan},now:x.now,
   stock:{...x.quote,name:x.signal.name,price,preClose:10,pct:(price-10)*10,priceBasis:'unadjusted',amountUnit:'CNY',amount:6e6}});
 assert.match(read(p,p.risk.initialStop).reasons.join(),/触及风险线/);
 assert.match(read(p,p.entry.noChase+.01).reasons.join(),/不追高/);
 assert.deepEqual(read(p).levels.map(r=>r.price),[p.risk.initialStop,p.risk.warningLine,p.entry.noChase]);
 assert.deepEqual(read({...p,risk:{...p.risk,initialStop:11}}).levels,[]);
 assert.deepEqual(assessRisk({row:{...x.signal,signalId:'other',participationPlan:p},now:x.now}).levels,[]);
 const condition={price:10,direction:'below',expiresAt:now+1,approachDistance:.02};
 const watched=c=>see({}, {watch:{...row,condition:c}});
 assert.match(watched(condition).reasons.join(),/自选条件成立/);
 assert.equal(watched({...condition,expiresAt:now}).levels.length,0);
 assert.deepEqual(see({}, {row:{...row,initialStop:11,entry:{price:11},invalidation:['跌破 12 元']}}).levels,[]);
});
test('公告文字线索、错股与未来信息不可冒充已核实利空；真实审核格式独立拦截',()=>{
 const hit={source:'eastmoney-fast-news',eventHash:'a'.repeat(64),publishedAt:now-300,
  receivedAt:now-200,knownAt:now-100,association:'direct-security'};
 const news={schemaVersion:1,status:'blocked',code:row.code,checkedAt:now,canRecommend:false,matches:[hit]};
 assert.equal(see({},{news}).blocked,true);
 for(const patch of [{code:'600000'},{checkedAt:now-1},{matches:[{...hit,knownAt:now+1}]},{matches:[]}]){
  assert.equal(see({},{news:{...news,...patch}}).level,'unknown');
 }
 const clue=see({},{news:{...news,status:'available',canRecommend:true,matches:[],
  issuerDisclosureReview:{status:'context-review-required',documents:[{...hit,events:[{}]}]}}});
 assert.equal(clue.level,'unknown');
 assert.match(clue.missing.join(),/文字线索/);
});
test('原低开风险否决机会升级，保留研究性质和时点',()=>{
 const {auction}=require('./overnight-gap-evidence');
 const g=evaluateOvernightGapRisk(auction(9.4,-6));
 const read=at=>assessRisk({row:{...row,code:g.code,overnightRisk:g},now:at});
 assert.equal(read(g.asOf).blocked,true);
 assert.equal(read(g.asOf).triggered,false);
 assert.equal(read(g.asOf-1).level,'unknown');
});
test('收盘复用原派发与突破失守规则，缺交易日或撤证不能借用历史结构',()=>{
 const dates=require('../src/server/personal-daily-store').archiveBook(close).dates.slice(-30);
 const rows=dates.map(date=>({date,open:10,close:10,high:10.05,low:9.95,pct:0,volume:1e6}));
 Object.assign(rows.at(-2),{close:10.4,high:10.4,volume:2e6,pct:4});
 Object.assign(rows.at(-1),{open:10.4,high:10.4,low:9.4,close:9.4,volume:8e6,pct:-9.62});
 const kline={code:row.code,name:row.name,source:'offline-contract',priceBasis:'unadjusted',
  receivedAt:stamp('15:14'),sourceAt:stamp('15:00'),volumeUnit:'shares',rows};
 const read=patch=>assessRisk({row,now:close,kline:{...kline,...patch}});
 const r=read({});
 assert.match(r.reasons.join(),/放量下跌/);
 assert.match(r.reasons.join(),/跌破 20 日线/);
 assert.equal(event(r,'false_breakout'),true);
 assert.equal(r.levels.find(l=>l.basis==='false_breakout').price,10.05);
 assert.equal(r.triggered,false);
 for(const patch of [{source:'WB122'},{receivedAt:close+1},{rows:rows.filter((_,i)=>i!==2)},{priceBasis:'qfq'}])
  assert.equal(read(patch).levels.length,0);
});
test('原板块热度由热转冷须有同一板块前后凭证，切板块和缺资金时未知',()=>{
 function inputs(t,n){
  const sectors=Array.from({length:26},(_,i)=>({code:'BK00'+i,name:'行业'+i,price:10,pct:0,preClose:10,
   quoteSource:'eastmoney',quoteAt:t-1000,receivedAt:t,tradeDate:day,mainInflow:i===0?n:i,mainPct:1,
   fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:t-1000,fundsRetrievedAt:t}));
  return {row,now:t,state:{day,ztGroupingSource:{},ztBySector:{},industry:{[row.code]:'行业0'},sectors,sectorsDay:day,sectorsAt:t}};
 }
 const previous=assessRisk(inputs(now-3000,150));
 assert.equal(previous.sector.hot,true);
 const next=inputs(now,0);
 assert.match(assessRisk({...next,previous}).reasons.join(),/板块退潮/);
 assert.equal(assessRisk({...next,previous:{...previous,signalId:'new'}}).sector.retreat,false);
 next.state.sectors[0].fundsSourceTimestamp=null;
 assert.equal(assessRisk({...next,previous}).sector,null);
});
test('同批复用原件不串用计划、跟踪条件、新闻、身份或旧批次',()=>{
 const state={day};
 const reader=require('../src/selection/monitor-risk').createRiskReader(state,now);
 const watch={...row,condition:{direction:'below',price:10,approachDistance:0,expiresAt:now+1}};
 const one=reader({row,stock:quote,watch});
 assert.equal(one.levels.length,1);
 assert.equal(one.level,'elevated');
 const other={...row,signalId:'other'};
 const two=reader({row:other,stock:quote});
 assert.deepEqual(two,assessRisk({row:other,stock:quote,state,now}));
 assert.equal(two.levels.length,0);
 assert.equal(two.level,'unknown');
 assert.equal(reader({row:{...other,name:'其他'},stock:quote}).quoteAt,null);
 assert.equal(reader({row:other,stock:{...quote,st:true}}).blocked,true);
 assert.equal(reader({row,stock:quote}).blocked,false);
 assert.equal(reader({row,stock:quote,previous:{...one,price:11}}).quoteAt,null);
});
