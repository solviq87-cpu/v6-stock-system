// Run from repository root with node --test --test-reporter=tap <this file>.
// Fixed synthetic inputs exercise existing research consumers, no network or persisted state.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const base = '../../../V6_BO/src/';
const {expectationGapReplay} = require(base+'core/expectation-gap-replay');
const {assessNews} = require(base+'core/news-sentiment');
const {classifyObservedMarket} = require(base+'core/observed-market-regime');
const {evaluateLinkage} = require(base+'strategy/market-sector-pattern-linkage');
const {latestIndexObservations} = require(base+'core/closing-card-snapshot');

const days = ['2026-11-19','2026-11-20','2026-11-23','2026-11-24'];
const clock = (day, time='15:10:00') => Date.parse(day+'T'+time+'+08:00');
function priceVolumePath(closes, volumes, openingPct) {
  const pick = {code:'600000',source:'tencent'};
  const bars = days.map((date,i)=>({date,close:closes[i],volume:volumes[i],knownAt:clock(date)}));
  const history = bars.slice(1).map((bar,i)=>({
    kind:'analysis',recordedAt:bar.knownAt,hash:'synthetic-stage-'+i,
    data:{symbol:pick.code,provider:pick.source,priceBasis:'unadjusted',asOf:bar.knownAt,bars:bars.slice(0,i+2)},
  }));
  const opening = {fingerprint:'synthetic-opening',rows:[{code:pick.code,day:days[3],
    source:'腾讯逐笔成交与当日分时',quoteAt:clock(days[3],'09:25:00'),knownAt:clock(days[3],'09:25:01'),
    openPct:openingPct,price:closes[2]*(1+openingPct/100),lots:100,amountYuan:100000}]};
  return expectationGapReplay(pick,days[1],days.slice(2),history,clock(days[3]),opening);
}
test('大涨次日低开', () => {
  const r=priceVolumePath([9.8,10,10.99,10.3],[100,105,180,120],-6);
  assert.equal(r.stages[1].facts[0].close,10.99);
  assert.equal(r.stages[1].priceUp,true);
  assert.equal(r.stages[2].facts[0].openingGapPct,-6);
  assert.equal(r.cause,'unknown');
});
test('放量涨后缩量', () => {
  const r=priceVolumePath([9.8,10,10.5,10.4],[100,120,180,80],-2);
  assert.equal(r.stages[1].priceUp,true);
  assert.equal(r.stages[1].volumeUp,true);
  assert.equal(r.stages[3].volumeUp,false);
  assert.equal(r.stages[3].facts[0].volume,80);
  assert.equal(r.cause,'unknown');
});
for (const [scenario,headline,newsType,closes,afterUp] of [
  ['利好后跌','公司完成股份回购','good',[10,10.2,10.5,9.8],false],
  ['利空后涨','公司收到立案调查通知书','bad',[10,10.2,10.1,10.5],true],
]) test(scenario, () => {
  const news=assessNews(headline,'');
  const path=priceVolumePath(closes,[100,120,110,100],0);
  assert.equal(news.type,newsType);
  assert.equal(news.status,'heuristic');
  assert.equal(path.stages[3].priceUp,afterUp);
  assert.equal(path.cause,'unknown');
});

function divergentMarket(changePct,stockChanges,trend,sentiment) {
  const date = days[3], asOf=clock(date);
  const regime = classifyObservedMarket({date,source:'scenario-roster',universeSize:stockChanges.length,
    stocks:stockChanges.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange}))},
  {asOf,scoreSource:'scenario-inputs',scoreDate:date,
    scores:{indexTrendScore:trend,marketVolumeScore:50,riskScore:40,volatilityScore:35,sentimentScore:sentiment}});
  const [index]=latestIndexObservations([], [{code:'1.000001',quoteSource:'tencent-index',
    price:3000*(1+changePct/100),pct:changePct,quoteAt:asOf,receivedAt:asOf}], asOf);
  return {index,regime,asOf,date};
}
test('指数涨多数跌', () => {
  const {index,regime}=divergentMarket(1.8,[2,-3,-2,-1],80,30);
  assert.equal(index.pct,1.8);
  assert.equal(regime.inputs.breadth,25);
  assert.equal(index.canTrade,false);
});
test('指数跌部分板块强', () => {
  const {index,regime,asOf,date}=divergentMarket(-2,[2,-3,-2,-1],20,30);
  const sector=evaluateLinkage({symbol:'600000',bars:[{date}],patterns:{positiveCount:1,riskCount:0},
    quality:{usable:true},asOf,linkage:{market:{tradeDate:date,observedAt:asOf,source:'scenario-breadth',
      breadthScore:regime.inputs.breadth,coverage:1},
    sectors:{'600000':{name:'试验行业',tradeDate:date,observedAt:asOf,source:'scenario-sector',relativeStrengthScore:88}}}});
  assert.equal(index.pct,-2);
  assert.equal(sector.positiveContextCount,1);
  assert.equal(sector.weakContextCount,1);
});
test('指数情绪背离', () => {
  const {index,regime}=divergentMarket(2,[1,1,1,-2],85,10);
  assert.equal(index.pct,2);
  assert.equal(regime.inputs.trend,85);
  assert.equal(regime.inputs.sentiment,10);
});
