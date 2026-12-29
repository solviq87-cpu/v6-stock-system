'use strict';
// Isolated contract fixtures. Do not persist or publish the output.
const test=require('node:test'),assert=require('node:assert/strict');
const {plans}=require('../src/selection/plans');
const {nextPlanUniverse}=require('../src/selection/conditions');
const {tradeDay}=require('../src/core/settled-calendar');
const day='2026-12-25',close=Date.parse(day+'T15:00:00+08:00'),now=close+3600000;
const dates=[];
for(let at=now;dates.length<35&&at>=now-70*86400000;at-=86400000){
  const date=new Date(at).toISOString().slice(0,10);
  if(tradeDay(date))dates.unshift(date);
}
function sample(main=1,relay=3){
  const stocks=[],klines=new Map(),industry={};
  const sector='行业甲',ztPool=[],trendPool=[];
  for(let i=0;i<main+relay;i++){
    const limit=i>=main,code=String(600000+i),name='隔离样本'+i;
    const price=limit?11:10.4,pct=limit?10:4;
    const rows=dates.map((date,index)=>{
      const current=date===day;
      const open=current?10.1:(1001+index-dates.length)/100;
      const last=current?price:+(open+.01).toFixed(2);
      return {date,open,high:last,low:open,close:last,pct:current?pct:.1,
        volume:current?3500:1000,turnover:current?9:3};
    });
    const stock={code,name,price,pct,preClose:10,turnover:9,floatCap:90e8,tradeDate:day,sector,
      priceBasis:'unadjusted',quoteAt:close,receivedAt:close+1000,quoteSource:'tencent',
      volume:3500,volumeUnit:'lots',sharesPerLot:100,amount:3600000,amountUnit:'CNY',
      ...(limit?{limitUpCount:1,sealAmount:10e6}:{})};
    klines.set(code,{code,name,src:'em',priceBasis:'unadjusted',frequency:'1d',tradeDate:day,volumeUnit:'lots',
      sharesPerLot:100,rows,receivedAt:now-2000});
    stocks.push(stock);industry[code]=sector;
    (limit?ztPool:trendPool).push(stock);
  }
  return {day,stocks,stocksAt:close+2000,klines,trendPool,ztPool,industry,
    ztDay:'20261225',ztDayProbed:true,ztBySector:{[sector]:ztPool},sectors:[{name:sector,pct:3}],
    sectorsDay:day,fourPoolsComplete:true};
}

test('a single four-pool union yields up to six main picks and four separate relay observations',()=>{
  const state=sample(8,6),before=structuredClone(state),cands=nextPlanUniverse(state,now);
  const plan=plans(state,now,cands);
  assert.equal(plan.day,day);assert.equal(plan.applyDate,'2026-12-28');
  assert.equal(plan.candidateCount,14);assert.equal(plan.evaluated,14);
  assert.deepEqual(plan.main.map(i=>i.code),['600000','600001','600002','600003','600004','600005']);
  assert.deepEqual(plan.relay.map(i=>i.code),['600008','600009','600010','600011']);
  assert.ok(plan.main.every(i=>i.from==='趋势'&&i.score===76));
  assert.ok(plan.relay.every(i=>i.from==='涨停'&&i.score===52&&i.limitUpCount===1&&i.highRisk));
  assert.ok(plan.relay.every(i=>i.risks.some(r=>r.includes('接力需谨慎'))));
  assert.ok(plan.missing.some(reason=>reason.includes('资金')));
  for(const row of [...plan.main,...plan.relay]){
    assert.equal(row.category,'dated-stock-observation');
    assert.equal(row.canRecommend,false);assert.equal(row.canNotify,false);assert.equal(row.canTrade,false);
    assert.equal(row.researchEvidence.tradeDate,day);
    assert.equal(row.quoteAt,close);assert.equal(row.receivedAt,close+1000);
    assert.equal(row.historyReceivedAt,now-2000);
    assert.ok(row.reasons.length&&row.invalid.length&&row.confirm.length&&row.risks.length);
    assert.equal(row.dims.资金,0);assert.equal(row.mainNetIn,null);
  }
  assert.deepEqual(state,before);
});

test('original 55 and 45 gates stay independent, lower threshold restricted to verified limit-ups',()=>{
  const primary=sample(1,0),relay=sample(0,2);
  primary.industry={};primary.sectors=[];primary.ztBySector={};
  assert.equal(plans(primary,now).main[0].score,56);
  primary.klines.get('600000').rows.at(-1).volume=2000;
  primary.stocks[0].volume=2000;
  const rejected=plans(primary,now);
  assert.equal(rejected.evaluated,1);assert.equal(rejected.main.length,0);assert.equal(rejected.relay.length,0);
  relay.klines.get('600000').rows.at(-1).volume=2000;
  relay.klines.get('600001').rows.at(-1).volume=1000;
  relay.stocks[0].volume=2000;relay.stocks[1].volume=1000;
  const high=plans(relay,now);
  assert.deepEqual(high.main,[]);assert.equal(high.relay.length,1);
  assert.equal(high.relay[0].score,45);
  assert.equal(high.relay[0].code,'600000');
});

test('repair-only observations and duplicate securities are not added to the main and relay boards',()=>{
  const state=sample();
  state.bigMoney={items:[state.trendPool[0]]};
  state.buzhang={items:[state.ztPool[0]]};
  const cands=nextPlanUniverse(state,now);
  assert.equal(cands.length,4);
  assert.equal(cands.at(-1).from,'大单');
  cands.at(-1).repairResearchOnly=true;
  const plan=plans(state,now,cands);
  assert.equal(plan.main.length,0);
  assert.equal(plan.relay.length,3);
});

test('wrong day, intraday, future, missing or conflicting evidence cannot masquerade as a settled plan',()=>{
  assert.equal(plans(sample(),close),null);
  assert.equal(plans({...sample(),ztDay:'20261224'},now),null);
  assert.equal(plans(sample(),now+86400000),null);
  for(const mutation of [
    (s,k)=>{k.rows=k.rows.slice(-24);},(s,k)=>k.rows.at(-1).close=10.3,
    (s,k)=>k.rows.at(-1).complete=false,(s,k)=>k.receivedAt=close+1000,(s,k)=>k.readOnlyBackup=true,
    (s,k)=>k.imported=true,(s,k)=>k.receivedAt=now+1,(s,k)=>k.code='600099',
    s=>s.retracted=true,s=>s.imported=true,s=>s.mock=true,s=>s.sourceConflict=true,
    s=>s.tradeDate='2026-12-24',s=>s.symbol='000001',s=>s.riskWarning=true,s=>s.receivedAt=now+1,
    s=>s.pct=null,s=>s.priceBasis=null,s=>s.turnover=null,s=>s.floatCap=null]){
    const state=sample(1,0);
    mutation(state.stocks[0],state.klines.get('600000'));
    const result=plans(state,now);
    assert.equal(result.evaluated,0,mutation.toString());
    assert.ok(result.missing.length,mutation.toString());
    assert.deepEqual(result.main,[]);assert.deepEqual(result.relay,[]);
  }
});

test('incomplete four-pool coverage never certifies an empty plan',()=>{
  const state=sample(0,0);
  state.fourPoolsComplete=false;
  const result=plans(state,now);
  assert.equal(result.evaluated,0);assert.ok(result.missing.length);
});

function paired(){
  const state=sample(0,3),receivedAt=close+60000;
  const receipt={source:'em',requestedDay:'20261225',tradeDate:'20261225',receivedAt,
    scope:'eastmoney-limit-up-pool',reportedCount:3,returnedCount:3,uniqueCount:3};
  state.ztPool=state.stocks.map(q=>({
    src:'em',code:q.code,name:q.name,price:q.price,pct:q.pct,sector:q.sector,turnover:q.turnover,
    limitUpCount:q.limitUpCount,sealAmount:q.sealAmount,floatCap:q.floatCap,firstSeal:'095000',
    tradeDate:day,sourceTradeDate:day,sourceDateStatus:'matched',receivedAt,
    researchEvidence:{tradeDate:day,receivedAt,source:'em'},
    factEvidence:{tradeDate:day,source:'em',kind:'provider-limit-up-pool-record',observedAt:receivedAt},
    poolEvidence:receipt
  }));
  state.ztBySector={行业甲:state.ztPool};
  Object.assign(state,{ztPoolSourceStatus:{status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt},
    ztPoolFetchOk:true,ztPoolFetchedAt:receivedAt});
  return state;
}

test('dated pool facts and exact closing quotes remain separate and require a unique one-to-one match',()=>{
  const state=paired(),before=structuredClone(state);
  const plan=plans(state,now);
  assert.equal(plan.relay.length,3);assert.deepEqual(plan.main,[]);
  const first=plan.relay[0];
  assert.equal(first.quoteAt,close);
  assert.equal(first.receivedAt,close+1000);
  assert.equal(first.researchEvidence.source,'tencent');
  assert.equal(first.poolResearchEvidence.receivedAt,close+60000);
  assert.equal(first.factEvidence.observedAt,close+60000);
  assert.equal(first.canNotify,false);assert.equal(first.canRecommend,false);
  assert.deepEqual(state,before);
  for(const change of [
    (s,q)=>s.stocks.push({...q}),(s,q)=>q.symbol='000001',(s,q)=>q.name='别的证券',
    (s,q)=>q.quoteAt--,(s,q)=>q.receivedAt=now,(s,q)=>q.price+=.01,(s,q)=>q.pct-=.5,
    (s,q)=>q.turnover-=1,(s,q)=>q.floatCap+=1,(s,q)=>q.riskBlocked=true,(s,q)=>q.retracted=true,
    s=>s.ztPoolSourceStatus.receivedAt++,s=>s.ztPool[0].poolEvidence.reportedCount++
  ]){
    const s=paired();
    change(s,s.stocks[0]);
    const result=plans(s,now);
    assert.ok(result.missing.length,change.toString());
    assert.ok(!result.relay.some(x=>x.code==='600000'),change.toString());
  }
});
