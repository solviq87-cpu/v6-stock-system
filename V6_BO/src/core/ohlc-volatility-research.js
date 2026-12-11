'use strict';
// Independent implementations of published mathematical definitions. No
// upstream implementation, model weights, orders or notification code.
const {validateHistoricalBars}=require('../strategy/feed-quality');
const {createHash}=require('node:crypto');
const {closeSequenceResearch}=require('./close-sequence-research');
const {highLowSpreadReview,logRatio}=require('./high-low-spread-review');
const {dailyModelClock,receiptFields}=require('../strategy/model-evidence-clock');
const formulas={
 parkinson:'mean(log(H/L)^2)/(4*log(2))',
 garmanKlass:'mean(0.5*log(H/L)^2-(2*log(2)-1)*log(C/O)^2)',
 rogersSatchell:'mean(log(H/O)*log(H/C)+log(L/O)*log(L/C))',
 yangZhang:'sampleVariance(log(O/Cprev))+k*sampleVariance(log(C/O))+(1-k)*RS; k=0.34/(1.34+(n+1)/(n-1))',
 closeToClose:'sampleVariance(log(C/Cprev)), ddof=1',
 realizedClosePath:'sum(log(C/Cprev)^2); aggregate squared daily log returns, NOT tick-realized volatility',
 highLowSpread:'Corwin-Schultz (2012), raw two-day adjacent ranges; exclude price-limit/flat and prior close outside next range. Bps=20000*tanh(max(alpha,0)/2); split unknown limit coverage.',
 decomposition:'r=o+c; sum(r^2)=sum(o^2)+sum(c^2)+2*sum(o*c)',
 ulcer:'sqrt(mean((100*(C/runningPeak-1))^2)), includes initial close',
 empiricalES5:'negative mean simple return over lowest 5% empirical mass, fractional boundary; >=5 tail-equivalent observations required'
};
const assumptions={parkinson:'日内连续价格、零漂移近似；不计隔夜跳空',garmanKlass:'日内连续价格、零漂移近似；不计隔夜跳空',rogersSatchell:'允许日内漂移；不计隔夜跳空，仍依赖连续价格假设',yangZhang:'结合隔夜、开收及RS窗口估计；有限样本、价格限制和微观结构仍有偏差',closeToClose:'日收盘对数收益的样本方差，不是逐笔实现波动'};
const formulaFingerprint=createHash('sha256').update(JSON.stringify({formulas,assumptions})).digest('hex');
const finite=Number.isFinite;
function sum(xs){let total=0,correction=0;for(const x of xs){const next=total+x;correction+=Math.abs(total)>=Math.abs(x)?total-next+x:x-next+total;total=next;}return total+correction;}
function variance(xs){let count=0,mean=0,m2=0;for(const x of xs){const delta=x-mean;mean+=delta/++count;m2+=delta*(x-mean);}return count>1?Math.max(0,m2/(count-1)):null;}
function ohlcVolatilityResearch(bars,{asOf,priceBasis,source='unknown',symbol,sampleSet='unknown',periodsPerYear=252}={}){
 source=typeof source==='string'&&source.length<=160?source:'unknown';
 const base={schemaVersion:1,mode:'ohlc-descriptive-research',status:'not-evaluated',canTrade:false,canNotify:false,autoPromotion:false,
  formulaVersion:'fayo-ohlc-volatility-v1',formulaFingerprint,formulas:{...formulas},source,priceBasis:priceBasis??null,
  samplePurpose:sampleSet==='test'||/synthetic|fixture|simulated|mock|demo/i.test(source)?'synthetic-arithmetic':'source-observation-unverified',
  pointInTimeCertified:false,unit:'daily log-return variance (decimal squared)',
  limitations:['OHLC estimators assume a price process; price limits, jumps and microstructure can bias them',
   'range estimates do not reconstruct tick-level volatility, depth, liquidity or institutional flow',
   'annualization multiplies daily variance by declared periods/year; no independence or forecast guarantee',
   'observed bar counts do not prove complete exchange-calendar coverage; later adjusted history is not original decision evidence']};
 const unavailable=reason=>({...base,reason,estimates:null,pathRisk:null});
 if(!Array.isArray(bars)||bars.length<4||bars.length>5001)return unavailable('需要4至5001根同口径已收盘日K（首根仅作前收参考）');
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>8e15||!Number.isSafeInteger(periodsPerYear)||periodsPerYear<1||periodsPerYear>366||!['unadjusted','qfq','hfq'].includes(priceBasis))return unavailable('缺少明确查询时点、复权口径或有效年化日数');
 if(!validateHistoricalBars(bars,{requireDates:true}).usable||bars.some(b=>b.complete===false))return unavailable('日K缺失、异常、日期不完整或未完成');
 if(bars.some(b=>b.suspended===true||b.volume===0))return unavailable('停牌或零成交窗口不能认证连续价格过程');
 if(bars.some(b=>b.adjustmentEvent===true||b.corporateAction===true||b.priceBasis!==undefined&&b.priceBasis!==priceBasis))return unavailable('公司行为或混合复权窗口须先独立核对');
 const clocks=['availableAt','knownAt','receivedAt','recordedAt'];
 // Preserve unclocked legacy descriptive history, but consume every declared
 // clock and version state through the original shared model evidence gate.
 // A prior version's receipt cannot make a later revision available early.
 if(bars.some(b=>dailyModelClock(b,Date.parse(b.date+'T15:00:00+08:00'),base.samplePurpose==='synthetic-arithmetic')>asOf||clocks.some(k=>Object.hasOwn(b,k)&&(!Number.isSafeInteger(b[k])||b[k]<=0||b[k]>asOf))))return unavailable('日K未完成、证据版本或时点不可用；须取得截至时点已收到的完整价格版本');
 const n=bars.length-1,overnight=[],intraday=[],close=[],range=[],gk=[],rs=[];
 for(let i=1;i<bars.length;i++){
  const b=bars[i],o=logRatio(b.open,bars[i-1].close),c=logRatio(b.close,b.open),u=logRatio(b.high,b.open),d=logRatio(b.low,b.open),hl=logRatio(b.high,b.low);
  overnight.push(o);intraday.push(c);close.push(logRatio(b.close,bars[i-1].close));range.push(hl*hl/(4*Math.LN2));
  gk.push(.5*hl*hl-(2*Math.LN2-1)*c*c);rs.push(u*logRatio(b.high,b.close)+d*logRatio(b.low,b.close));
 }
 const mean=xs=>sum(xs)/xs.length,ov=variance(overnight),iv=variance(intraday),rv=mean(rs),k=.34/(1.34+(n+1)/(n-1));
 const values={parkinson:mean(range),garmanKlass:mean(gk),rogersSatchell:rv,yangZhang:ov+k*iv+(1-k)*rv,closeToClose:variance(close)};
 if(Object.values(values).some(v=>!finite(v)||v<0))return unavailable('估计数值异常，拒绝将非法值修剪成有效波动');
 const estimates=Object.fromEntries(Object.entries(values).map(([id,value])=>[id,{id:'fayo.volatility.'+id+'.v1',formula:formulas[id],assumptions:assumptions[id],dailyVariance:value,annualizedVolatilityPct:Math.sqrt(value*periodsPerYear)*100}]));
 const overnightSquared=sum(overnight.map(x=>x*x)),intradaySquared=sum(intraday.map(x=>x*x)),crossTerm=2*sum(overnight.map((x,i)=>x*intraday[i])),totalSquared=sum(close.map(x=>x*x));
 let peak=bars[0].close,underwater=0,maxUnderwater=0,maxDrawdown=0;const squaredDrawdowns=[],completedDurations=[];
 for(const b of bars){
  if(b.close>=peak){if(underwater)completedDurations.push(underwater);underwater=0;peak=b.close;}else{underwater++;maxUnderwater=Math.max(maxUnderwater,underwater);}
  const drawdown=100*(1-b.close/peak);squaredDrawdowns.push(drawdown*drawdown);maxDrawdown=Math.max(maxDrawdown,drawdown);
 }
 const tailMass=n*.05;
 let es=null;
 if(tailMass>=5){
  // expm1 preserves ordering; a gain outside the loss tail need not be representable.
  const sorted=[...close].sort((a,b)=>a-b),whole=Math.floor(tailMass),fraction=tailMass-whole;
  const tail=sorted.slice(0,whole).map(Math.expm1);
  const boundary=fraction?fraction*Math.expm1(sorted[whole]):0;
  if(tail.every(finite)&&finite(boundary)){
   const estimate=-100*((sum(tail)+boundary)/tailMass);
   if(finite(estimate))es=estimate;
  }
 }
 return {...base,status:'descriptive-only',sample:{referenceDate:bars[0].date,from:bars[1].date,to:bars.at(-1).date,returnObservations:n,rangeObservations:n,periodsPerYear,calendarCoverageCertified:false,
  availabilityClocksProvidedForEveryBar:bars.every(b=>receiptFields.some(k=>Object.hasOwn(b,k)))},estimates,
  estimatedSpread:highLowSpreadReview(bars,priceBasis),
  decomposition:{overnightVariance:ov,intradayVariance:iv,overnightSquared,intradaySquared,crossTerm,realizedClosePath:totalSquared,reconciliationError:totalSquared-overnightSquared-intradaySquared-crossTerm},
  sequenceResearch:closeSequenceResearch(bars,close,{symbol,source,asOf}),
  pathRisk:{ulcerIndexPct:Math.sqrt(mean(squaredDrawdowns)),maxDrawdownPct:maxDrawdown,maxUnderwaterObservedBars:maxUnderwater,ongoingUnderwaterObservedBars:underwater,completedUnderwaterObservedBars:completedDurations,
   empiricalES5LossPct:es,tailEquivalentObservations:tailMass,tailStatus:es===null?'insufficient-tail-or-numeric-evidence':'descriptive-only',
   note:'ES为损失符号，所有尾部仍上涨时可以为负；无成交/净费用认证，不是账户净值或交易建议'}};
}
module.exports={ohlcVolatilityResearch};
