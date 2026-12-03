'use strict';
// A06 中期动量与近月反转分离（离线研究）。
// 中期动量 = 约 12 个月前至约 1 个月前的历史收益（剔除最近一个月）；
// 近月反转 = 最近约 1 个月收益，作为独立特征输出。按实际可得交易日数量
// 计算：历史长度不足时返回 unknown，绝不为次新股补造长窗口，也不用
// 较短窗口冒充 12 个月口径。与原多周期 RPS 的增量去重须经由原冻结折
// 比较（compareFrozenRankModels）在同一股票池上验证，本模块只出特征值。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
function momentumSplit(bars,{longWindow=252,skipWindow=21}={}){
 const base={status:'unknown',reason:null,midMomentumPct:null,nearReversalPct:null};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b.close)||b.close<=0)return {...base,reason:'invalid-bars'};prev=b.day;}
 if(!Number.isSafeInteger(longWindow)||longWindow<60||longWindow>1500||!Number.isSafeInteger(skipWindow)||skipWindow<5||skipWindow>=longWindow)return {...base,reason:'invalid-window'};
 const n=bars.length,coverage={available:n,required:longWindow+1};
 if(n<longWindow+1)return {...base,reason:'insufficient-history',coverage};
 const last=bars[n-1].close,skipRef=bars[n-1-skipWindow].close,longRef=bars[n-1-longWindow].close;
 return {
  status:'ok',window:{longWindow,skipWindow},coverage,
  midMomentumPct:(skipRef/longRef-1)*100,   // t-longWindow → t-skipWindow
  nearReversalPct:(last/skipRef-1)*100,      // t-skipWindow → t
  asOf:bars[n-1].day
 };
}
module.exports={momentumSplit};
