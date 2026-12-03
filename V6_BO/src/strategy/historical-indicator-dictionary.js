'use strict';
// Describes the existing calculator, including its non-Wilder RSI. No new
// indicator votes or vendor equivalence is implied by this registry.
const {createHash}=require('node:crypto');
const common={input:'oldest-to-newest daily OHLCV',unit:'price',
 adjustment:'caller-declared; never mix adjusted and unadjusted bars',
 availability:'after the input bar closes and all source inputs become available; no intrabar certification',
 missing:'invalid OHLCV or explicit incomplete bar rejects the series; absent warmup returns null',
 datePolicy:'all dates absent: legacy positional research only; otherwise valid strictly increasing YYYY-MM-DD',
 rounding:'public values rounded to 4 decimals; recurrences use unrounded values',
 source:'src/strategy/historical-indicators.js',formulaVersion:'fayo-historical-v1',
 license:'repository-local implementation; no third-party code copied',
 tradingAuthority:false};
const entries=[
 ...[5,10,20].map(n=>({id:'fayo.sma.close.'+n+'.v1',field:'ma'+n,label:'收盘均线 '+n,
  aliases:['MA'+n,'SMA'+n],parameters:{period:n},warmupBars:n,
  formula:'sum(C[t-'+(n-1)+':t])/'+n,seed:'first full window',family:'trend'})),
 {id:'fayo.macd.first-close.12-26-9.v1',field:'macd',label:'MACD（首收盘种子）',aliases:['MACD'],
  parameters:{fast:12,slow:26,signal:9,histogramMultiplier:2},warmupBars:1,strategyReadyBars:26,family:'momentum',
  formula:'EMA_p[0]=C[0]; EMA_p[t]=2*C[t]/(p+1)+(1-2/(p+1))*EMA_p[t-1]; DIF=EMA12-EMA26; DEA=EMA9(DIF), seeded DIF[0]; HIST=2*(DIF-DEA)',
  seed:'first close, DEA starts at first DIF=0',
  caveat:'early numeric output is not convergence; differs from SMA-seeded EMA and single-height histograms'},
 {id:'fayo.rsi.rolling-sums.14.v1',field:'rsi14',label:'RSI14（窗口涨跌和）',aliases:['RSI14'],
  parameters:{period:14},unit:'percent',warmupBars:15,family:'momentum',seed:'14 price changes',
  formula:'G=sum(max(C[i]-C[i-1],0), i=t-13..t); L=sum(max(C[i-1]-C[i],0)); RSI=100-100/(1+G/L); L=0,G>0:100; G=L=0:50',
  caveat:'rolling sums, NOT Wilder smoothing; overbought/oversold alone confers no trading action'},
 {id:'fayo.kdj.expanding9.seed50.v1',field:'kdj',label:'KDJ（前段扩展窗口）',aliases:['KDJ'],
  parameters:{lookback:9,kSmoothing:3,dSmoothing:3},unit:'index-points',warmupBars:1,family:'momentum',
  formula:'H=max(high[max(0,t-8):t]); L=min(low[max(0,t-8):t]); RSV=100*(C-L)/(H-L), H=L:50; K=(2*Kprev+RSV)/3; D=(2*Dprev+K)/3; J=3*K-2*D',
  seed:'Kprev=Dprev=50 before first bar',caveat:'J is unbounded; first 8 bars use expanding windows'},
 {id:'fayo.volume-ratio.prior5.v1',field:'volumeRatio',label:'量比（此前五根日线）',aliases:['volumeRatio'],
  parameters:{period:5},unit:'ratio',warmupBars:6,family:'volume',seed:'five preceding bars',
  formula:'V[t] / mean(V[t-5:t-1]); previous mean=0: null',
  caveat:'daily volume statistic, not precise same-time intraday volume ratio or institutional flow'},
 {id:'fayo.breakout.close-prior20.v1',field:'breakout20',label:'此前20根收盘突破',aliases:['breakout20'],
  parameters:{period:20},unit:'boolean',warmupBars:21,family:'structure',seed:'20 preceding closes',
  formula:'C[t]>max(C[t-20:t-1]); before 21 bars: false (legacy output)',
  caveat:'strictly prior CLOSE maximum, not Donchian HIGH; false before warmup does not prove a failed condition'}
];
function historicalIndicatorDictionary(){
 const indicators=entries.map(row=>({...common,...structuredClone(row)}));
 const payload={schemaVersion:1,mode:'existing-calculator-contract',strategyReadyBars:26,indicators,
  limitations:['no provider-formula equivalence certified','legacy undated bars have no point-in-time certification','source SHA belongs to the release manifest; formula fingerprint is not a source SHA']};
 return {...payload,fingerprint:createHash('sha256').update(JSON.stringify(payload)).digest('hex')};
}
module.exports={historicalIndicatorDictionary};
