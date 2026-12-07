'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {rsrsSeries}=require('../src/core/research-rsrs');
const {theilSenSeries,theilSenWindow}=require('../src/core/research-theil-sen');
const {momentumSplit}=require('../src/core/research-momentum-split');
const {fip}=require('../src/core/research-fip');
const {riskAdjustedStrength}=require('../src/core/research-risk-adjusted-strength');
const dates=[];for(let t=Date.parse('2024-01-01T00:00:00Z');dates.length<800;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
// 由日收益序列构造完整日K；high/low 围绕 close 给固定对称波幅。
function barsFromReturns(rets,start=100,spread=0.01){
 let c=start;return rets.map((r,i)=>{const prev=c;c=prev*(1+r);return {day:dates[i],open:prev,high:c*(1+spread),low:c*(1-spread),close:c,volume:1000};});
}
test('A01 RSRS 数学口径正确且常量低价返回 unknown，不伪造斜率',()=>{
 const bars=barsFromReturns(Array(60).fill(0.002));
 const r=rsrsSeries(bars,{window:18,stdWindow:100,minStdHistory:10});
 assert.equal(r.status,'ok');
 const last=r.points.at(-1);
 // high=low*(1+spread)/(1-spread) 严格线性 → R²=1，斜率等于该比值
 assert.ok(Math.abs(last.r2-1)<1e-9);
 assert.ok(Math.abs(last.slope-(1.01/0.99))<1e-9);
 // 斜率历史无波动 → 标准化分母为零 → zscore 保持 null
 assert.equal(last.zscore,null);
 const constLow=bars.map(b=>({...b,low:50}));
 const r2=rsrsSeries(constLow,{window:18});
 assert.equal(r2.status,'ok');
 assert.ok(r2.points.every(p=>p.status==='unknown'&&p.reason==='constant-low-series'&&p.slope===null));
});
test('A01 RSRS 因果性：修改未来 bar 不影响已产出时点；历史不足与非法输入显式拒绝',()=>{
 const rets=Array.from({length:80},(_,i)=>0.001*Math.sin(i/3));
 const bars=barsFromReturns(rets),before=JSON.stringify(bars);
 const a=rsrsSeries(bars,{window:18,stdWindow:100,minStdHistory:10});
 const mutated=bars.map((b,i)=>i<60?b:{...b,high:b.high*5,low:b.low*0.2});
 const b=rsrsSeries(mutated,{window:18,stdWindow:100,minStdHistory:10});
 assert.deepEqual(a.points.slice(0,42),b.points.slice(0,42),'early points must not change when later bars change');
 assert.notDeepEqual(a.points.at(-1),b.points.at(-1));
 assert.equal(rsrsSeries(bars.slice(0,10),{window:18}).reason,'insufficient-history');
 assert.equal(rsrsSeries([{day:'2026-01-02',high:1,low:2,close:1}]).reason,'invalid-bars','high<low rejected');
 const rev=[...bars].reverse();assert.equal(rsrsSeries(rev).reason,'invalid-bars','unsorted rejected');
 assert.equal(JSON.stringify(bars),before,'inputs not mutated');
});
test('A02 Theil–Sen 对单个极端价格稳健，OLS 被显著拉动；divergence 如实报告',()=>{
 const rets=Array(40).fill(0.001);
 const clean=barsFromReturns(rets);
 const dirty=clean.map((b,i)=>i===35?{...b,close:b.close*1.5}:b); // 窗口后半段单日 +50% 毛刺
 const a=theilSenSeries(clean,{window:30}),d=theilSenSeries(dirty,{window:30});
 const pc=a.points.at(-1),pd=d.points.at(-1);
 assert.ok(Math.abs(pd.theilSen-pc.theilSen)/Math.abs(pc.theilSen)<0.05,'Theil–Sen barely moves');
 assert.ok(pd.ols>pc.ols*3,'OLS pulled by the spike');
 assert.ok(pd.divergence<-0.1,'divergence exposes the disagreement (TS minus OLS)');
 assert.equal(theilSenSeries(clean,{window:201}).reason,'invalid-window');
 assert.equal(theilSenSeries(clean.slice(0,10),{window:30}).reason,'insufficient-history');
 const w=theilSenWindow([1,2,4,8]);assert.equal(w.status,'ok');assert.ok(Math.abs(w.slope-13/6)<1e-12,'median of pairwise slopes {1,1.5,2,7/3,3,4} = 13/6');
});
test('A06 中期动量剔除近月且与近月反转分列；次新股历史不足不补造长窗口',()=>{
 // 前 231 日每日 +0.2%，近 21 日每日 -0.5%
 const rets=[...Array(232).fill(0.002),...Array(21).fill(-0.005)]; // 253 根 bar，恰满 252+1 口径
 const bars=barsFromReturns(rets);
 const r=momentumSplit(bars);
 assert.equal(r.status,'ok');
 assert.ok(r.midMomentumPct>0,'mid window captures the earlier rise');
 assert.ok(r.nearReversalPct<0,'near month is separated as independent reversal');
 const expectMid=(bars[231].close/bars[0].close-1)*100;
 assert.ok(Math.abs(r.midMomentumPct-expectMid)<1e-9);
 const short=barsFromReturns(Array(100).fill(0.001));
 const s=momentumSplit(short);
 assert.equal(s.status,'unknown');assert.equal(s.reason,'insufficient-history');
 assert.equal(s.midMomentumPct,null);
 assert.deepEqual(s.coverage,{available:100,required:253},'honest coverage, no fabricated window');
});
test('A07 相同总收益下：渐进上涨 FIP 更负，跳跃上涨集中度更高；零收益日单列',()=>{
 // 情景一：60 日每日 +0.5%（渐进）；情景二：59 日平盘 + 1 日大涨使总收益相同
 const gradual=Array(61).fill(0.005); // 61 根 bar → 窗口内 60 个收益
 const totalGrad=Math.pow(1.005,60)-1;
 const jump=[...Array(60).fill(0),totalGrad];
 const g=fip(barsFromReturns(gradual),{window:60});
 const j=fip(barsFromReturns(jump),{window:60});
 assert.equal(g.status,'ok');assert.equal(j.status,'ok');
 assert.ok(Math.abs(g.totalReturnPct-j.totalReturnPct)<1e-6,'same total return');
 assert.ok(g.fip<j.fip,'gradual advance has more negative FIP');
 assert.ok(j.topDecileShare>0.9,'jump is concentrated');
 assert.ok(g.topDecileShare<0.2,'gradual advance is diffuse');
 assert.equal(j.counts.flat,59,'zero-return days counted separately');
 const bad=fip(barsFromReturns(gradual),{window:60,limitTruncatedDays:61});
 assert.equal(bad.reason,'invalid-limit-days');
});
test('A08 分母近零不产生无限分；平价格显式 flat-price；分母随结果公开',()=>{
 const normal=riskAdjustedStrength(barsFromReturns(Array.from({length:61},(_,i)=>0.003*Math.sin(i))));
 assert.equal(normal.status,'ok');
 assert.ok(normal.downsideDeviation>0&&normal.robustVol>0);
 assert.ok(Number.isFinite(normal.scores.byDownside));
 // 完全平价格：分子分母均近零 → unknown，无分数
 const flat=riskAdjustedStrength(barsFromReturns(Array(61).fill(0)));
 assert.equal(flat.status,'unknown');assert.equal(flat.reason,'flat-price');assert.equal(flat.scores,null);
 // 只涨不跌：下行偏差为零 → byDownside 为 null 而非 Infinity
 const onlyUp=riskAdjustedStrength(barsFromReturns(Array.from({length:61},(_,i)=>0.004*(1+0.5*Math.sin(i))))); // 全为正且波动非零
 assert.equal(onlyUp.status,'ok');
 assert.equal(onlyUp.scores.byDownside,null);
 assert.ok(Number.isFinite(onlyUp.scores.byRobustVol));
 assert.ok(!Object.values(onlyUp.scores).some(v=>v===Infinity));
 // 市场残差口径：长度不匹配显式拒绝
 const badMarket=riskAdjustedStrength(barsFromReturns(Array(61).fill(0.001)),{marketReturns:[0.01,0.02]});
 assert.equal(badMarket.reason,'invalid-market-returns');
 const withMarket=riskAdjustedStrength(barsFromReturns(Array.from({length:61},(_,i)=>0.002+0.001*Math.sin(i))),{marketReturns:Array.from({length:60},(_,i)=>0.001*Math.sin(i))});
 assert.equal(withMarket.status,'ok');assert.ok(withMarket.residualRisk>0);
});

// Pairwise differences are an independent OLS/covariance identity. The oracle
// never reads the production slopes when building historical standardization.
function d01PairwiseRegression(rows){
 let xx=0,xy=0,yy=0;
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  const x=rows[j].low-rows[i].low,y=rows[j].high-rows[i].high;
  xx+=x*x;xy+=x*y;yy+=y*y;
 }
 return xx===0?null:{slope:xy/xx,r2:yy===0?null:xy*xy/(xx*yy)};
}
function d01PopulationMoments(values){
 const count=values.length,mean=values.reduce((sum,value)=>sum+value,0)/count;
 let pairwise=0;
 for(let i=0;i<count;i++)for(let j=i+1;j<count;j++)pairwise+=(values[j]-values[i])**2;
 // sum_{i<j}(x_i-x_j)^2 / m^2 is POPULATION variance, not /m/(m-1).
 return {mean,sd:Math.sqrt(pairwise/(count*count))};
}
function d01ArithmeticNear(actual,expected,label){
 assert.ok(Number.isFinite(actual)&&Number.isFinite(expected)&&
  Math.abs(actual-expected)<=1e-10+1e-10*Math.abs(expected),`${label}: ${actual} != ${expected}`);
}
test('D01 A01 nondegenerate RSRS slope, fit and prior-only population z-score match independent pairwise arithmetic',t=>{
 const simple=[6,9,8,11,11].map((high,i)=>({day:dates[i],low:i+1,high}));
 const manual=rsrsSeries(simple,{window:5,stdWindow:10,minStdHistory:5}).points[0];
 d01ArithmeticNear(manual.slope,6/5,'hand slope');d01ArithmeticNear(manual.r2,4/5,'hand R squared');
 const input=Array.from({length:96},(_,i)=>{
  const low=i>=25&&i<43?25:20+i*.04+[0,.2,-.1,.15,-.05][i%5];
  const high=i>=60&&i<71?40:low+1+i*.01+[.1,.4,.05,.35,.2,.07][i%6]+(i===12?12:0);
  return {day:dates[i],low,high};
 });
 const measured={windows:0,nonzeroZ:0,constantLow:0,constantHighIncluded:0,
  historyCapped:0,currentExclusionDistinguished:0,populationDenominatorDistinguished:0};
 for(const params of [{window:5,stdWindow:10,minStdHistory:5},{window:11,stdWindow:12,minStdHistory:7},{window:18,stdWindow:25,minStdHistory:10}]){
  const references=Array.from({length:input.length-params.window+1},(_,i)=>d01PairwiseRegression(input.slice(i,i+params.window)));
  const actual=rsrsSeries(input,params);assert.equal(actual.status,'ok');assert.equal(actual.points.length,references.length);
  for(let i=0;i<references.length;i++){
   const fit=references[i],point=actual.points[i];measured.windows++;
   if(fit===null){
    measured.constantLow++;assert.equal(point.status,'unknown');assert.equal(point.reason,'constant-low-series');
    assert.equal(point.slope,null);assert.equal(point.r2,null);assert.equal(point.zscore,null);continue;
   }
   assert.equal(point.status,'ok');d01ArithmeticNear(point.slope,fit.slope,'rolling slope');
   if(fit.r2===null){measured.constantHighIncluded++;assert.equal(point.r2,null);}
   else d01ArithmeticNear(point.r2,fit.r2,'rolling R squared');
   // A constant-high fit has slope 0 and remains a valid historical fit.
   // Unknown constant-low windows are omitted BEFORE taking the latest m fits.
   const earlier=references.slice(0,i).filter(value=>value!==null).map(value=>value.slope);
   const history=earlier.slice(-params.stdWindow);assert.equal(point.zscoreHistory,history.length);
   if(earlier.length>params.stdWindow)measured.historyCapped++;
   if(history.length<params.minStdHistory){assert.equal(point.zscore,null);continue;}
   const {mean,sd}=d01PopulationMoments(history);
   assert.ok(sd>1e-6,'these fixtures deliberately stay away from the near-zero denominator contract');
   const expected=(fit.slope-mean)/sd;d01ArithmeticNear(point.zscore,expected,'prior population z-score');
   if(Math.abs(expected)>1e-6){
    measured.nonzeroZ++;
    const sampleZ=expected*Math.sqrt((history.length-1)/history.length);
    if(Math.abs(expected-sampleZ)>1e-6)measured.populationDenominatorDistinguished++;
   }
   const includingCurrent=[...earlier,fit.slope].slice(-params.stdWindow),wrong=d01PopulationMoments(includingCurrent);
   if(wrong.sd>1e-6&&Math.abs(expected-(fit.slope-wrong.mean)/wrong.sd)>1e-6)measured.currentExclusionDistinguished++;
  }
 }
 assert.ok(measured.nonzeroZ>30);assert.ok(measured.constantLow>0);assert.ok(measured.constantHighIncluded>0);
 assert.ok(measured.historyCapped>0);assert.ok(measured.currentExclusionDistinguished>0);
 assert.ok(measured.populationDenominatorDistinguished>0);
 t.diagnostic('D01_RSRS_INDEPENDENT '+JSON.stringify(measured));
});
