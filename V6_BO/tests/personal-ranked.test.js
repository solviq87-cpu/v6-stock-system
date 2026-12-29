'use strict';
// Entirely isolated synthetic observations. Never ingested as production evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateRanked}=require('../src/selection/ranked');
const {tradeDay}=require('../src/core/settled-calendar');
const day='2026-12-25',now=Date.parse(day+'T10:01:00+08:00');
const dates=[];
for(let at=now;dates.length<95&&at>now-170*86400000;at-=86400000){
  const date=new Date(at).toISOString().slice(0,10);
  if(tradeDay(date))dates.unshift(date);
}
function sample(code='600007'){
  const rows=dates.map(date=>({date,open:10,high:10.1,low:9.9,close:10,volume:1000,turnover:4,pct:0}));
  Object.assign(rows.at(-1),{open:10.1,high:10.5,low:10,close:10.4,volume:980,turnover:6,pct:4});
  const name='隔离样本';
  const k={code,name,src:'em',adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,receivedAt:now-3000,rows};
  const s={code,name,price:10.4,preClose:10,turnover:6,pct:4,volume:980,volumeUnit:'lots',sharesPerLot:100,
    amount:1000000,amountUnit:'CNY',floatCap:100e8,quoteAt:now-2000,receivedAt:now-1000,quoteSource:'tencent',
    priceBasis:'unadjusted',tradeDate:day};
  return {day,stocks:[s],stocksAt:now-500,stocksVersion:'a'.repeat(64),klines:new Map([[code,k]])};
}

function rising(){
  const state=sample(),stock=state.stocks[0],rows=state.klines.get(stock.code).rows;
  rows.slice(-8).forEach((row,i)=>{
    const open=(1000+i*5)/100,close=(1005+i*5)/100;
    Object.assign(row,{open,high:close+.01,low:open-.01,close,amount:Math.round(close*100000),
      volume:1000,pct:+((close/open-1)*100).toFixed(2)});
  });
  Object.assign(stock,{preClose:10.35,pct:rows.at(-1).pct,volume:1000,amount:1040000});
  return state;
}
function breakout(){
  const state=sample(),stock=state.stocks[0],rows=state.klines.get(stock.code).rows;
  Object.assign(state,{industry:{[stock.code]:'行业甲'},ztDay:'20261225',ztDayProbed:true,
    mainline:{sourceDay:'20261225',items:[{sector:'行业甲'}]},
    ztBySector:{行业甲:[{code:'600008',sector:'行业甲',pct:10}]}});
  rows.slice(-26,-1).forEach((row,i)=>{
    const open=(875+i*5)/100,close=(880+i*5)/100;
    Object.assign(row,{open,high:close+.01,low:open-.01,close,pct:+((close/open-1)*100).toFixed(2)});
  });
  rows.slice(0,8).forEach(row=>Object.assign(row,{open:7.5,high:7.6,low:7.4,close:7.5}));
  [8.25,9.08].forEach((close,i)=>Object.assign(rows[8+i],{open:close-.3,high:close,low:close-.4,close,pct:10}));
  rows.at(-1).volume=1400;
  Object.assign(stock,{volume:1400,amount:1450000});
  return state;
}

test('original six rules, score and row identity in the two projections',()=>{
  const {quantAdjustment,quantRawScore}=require('../src/core/quant-history-conditions');
  const A=require('../analysis');
  for(const [state,ids] of [[sample(),[2,3,4]],[breakout(),[1,3,4,5,6]]]){
    const before=structuredClone(state),stock=state.stocks[0],k=state.klines.get(stock.code);
    const {quant,matches}=evaluateRanked(state,now),row=quant.items[0];
    assert.deepEqual(row.hitIds,ids);
    assert.equal(row.hit.length,ids.length);
    assert.strictEqual(row,matches.items[0]);
    assert.equal(row.rawScore,quantRawScore(ids.length,stock.pct,quantAdjustment(A,k.rows,stock.price,k.adjust).adjustment));
    assert.equal(quant.status,'partial');
    assert.ok(quant.missing.some(reason=>reason.includes('名册')));
    assert.equal(quant.scanCoverage.fullMarketCertified,false);
    assert.equal(quant.scanCoverage.zeroHitsVerified,false);
    assert.equal(row.canNotify,false);
    assert.equal(row.canTrade,false);
    assert.deepEqual(state,before);
  }
});

test('rule 5 requires the same-day top five and a limit-up in the industry',()=>{
  for(const change of [s=>s.mainline.sourceDay='20261224',s=>s.ztDayProbed=false,s=>s.ztBySector={}]){
    const state=breakout();
    change(state);
    assert.deepEqual(evaluateRanked(state,now).quant.items[0].hitIds,[1,3,4,6]);
  }
});

test('quant shows the first 20 and matches keeps every hit from the same scan',()=>{
  const state=sample('600000');
  for(let i=1;i<=21;i++){
    const next=sample(String(600000+i)),[stock]=next.stocks;
    state.stocks.push(stock);state.klines.set(stock.code,next.klines.get(stock.code));
  }
  const {quant,matches}=evaluateRanked(state,now);
  assert.equal(quant.items.length,20);
  assert.equal(matches.items.length,22);
  assert.equal(quant.scanCoverage.reportedHits,22);
  assert.equal(new Set(matches.items.map(i=>i.code)).size,22);
  quant.items.forEach((item,i)=>assert.strictEqual(matches.items[i],item));
});

test('the original technical score, BAZI evidence and both trend views share a read-only generation',()=>{
  const state=rising(),before=structuredClone(state);
  const {ranked,trend,smallyang}=evaluateRanked(state,now);
  const pick=ranked.items[0],item=trend.items[0],sy=smallyang.items[0];
  assert.equal(pick.score,58);
  assert.deepEqual(pick.paths,['温和连阳','高换手','碎阳向上']);
  assert.match(pick.pathWhy['碎阳向上'],/近8日8根小阳/);
  assert.equal(pick.poolFunds.status,'missing');
  assert.equal(pick.selectionEvidenceStatus,'incomplete');
  assert.equal(pick.bazi.evidenceComplete,false);
  assert.equal(ranked.status,'partial');
  assert.equal(item.code,pick.code);
  assert.equal(item.trendScore,100);
  assert.equal(item.trendEvidence.proxy,true);
  assert.match(item.why,/量价代理/);
  assert.equal(sy.runMax,8);assert.equal(sy.trendScore,item.trendScore);
  assert.equal(sy.inTrend,true);
  assert.deepEqual(state,before);
});

test('29, 200, 500 亿 total value do not change membership, separate float-cap rules do',()=>{
  for(const total of [29,200,500]){
    const state=rising();
    Object.assign(state.stocks[0],{totalCap:total*1e8});
    const result=evaluateRanked(state,now);
    assert.equal(result.ranked.items[0].score,58);
    assert.equal(result.trend.items[0].trendScore,100);
    assert.equal(result.smallyang.items[0].runMax,8);
    const q=sample();
    q.stocks[0].totalCap=total*1e8;
    assert.deepEqual(evaluateRanked(q,now).quant.items[0].hitIds,[2,3,4]);
  }
  const state=rising();
  Object.assign(state.stocks[0],{totalCap:500e8,floatCap:49e8});
  const {trend,ranked}=evaluateRanked(state,now);
  assert.equal(ranked.scored,1);
  assert.equal(trend.items.length,0);
  assert.equal(trend.rejected.cap,1);
  state.stocks[0].floatCap=39e8;
  assert.equal(evaluateRanked(state,now).ranked.scored,0);
});

test('withdrawn and unauthorised history cannot displace a current valid candidate',()=>{
  for(const changes of [{code:'000001'},{src:'WB122'},{receivedAt:now+1},{synthetic:true},{imported:true},
    {readOnlyBackup:true},{adjust:'hfq'},{adjust:null},{volumeUnit:'shares'},{retracted:true},{frequency:'1m'}]){
    const state=sample();
    Object.assign(state.klines.get('600007'),changes);
    for(const pool of Object.values(evaluateRanked(state,now))){
      assert.equal(pool.items.length,0,JSON.stringify(changes));
      assert.notEqual(pool.status,'complete');assert.ok(pool.missing.length);
    }
  }
});

test('missing data, quoted risk, conflicts and invalid clocks never become a verified zero or a pick',()=>{
  const empty=evaluateRanked({},now);
  for(const result of Object.values(empty))assert.equal(result.status,'unavailable');
  for(const changes of [{riskWarning:true},{suspended:true},{riskBlocked:true},{name:'*ST样本'},{imported:true},
    {quoteAt:now+1},{receivedAt:now},{sourceConflict:true},{retracted:true},
    {floatCap:null},{floatCapUnit:'USD'},{floatCapConflict:true},{pct:null}]){
    const state=sample();
    Object.assign(state.stocks[0],changes);
    for(const [key,pool] of Object.entries(evaluateRanked(state,now))){
      assert.equal(pool.items.length,0,key+JSON.stringify(changes));
      assert.notEqual(pool.status,'complete');assert.ok(pool.missing.length);
    }
  }
  const state=sample();
  state.stocks.push({...state.stocks[0]});
  const {quant,ranked}=evaluateRanked(state,now);
  assert.equal(quant.scanCoverage.ambiguousSymbols,1);
  assert.equal(quant.scanCoverage.zeroHitsVerified,false);
  assert.equal(ranked.prescreenExclusions['duplicate-source-security'],2);
});
