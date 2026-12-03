'use strict';
// A04 固定宽度分数阶差分（离线研究，参考 R04 mlfinpy 公开方法独立实现）。
// 权重递推 w_k = -w_{k-1}·(d-k+1)/k，|w_k|<tau 时截断，保证所有成熟点
// 使用同一宽度（fixed-width window），不随时间漂移。截断前的早期点标记
// windowComplete=false（预热），不丢弃也不伪造完整窗口。参数 d/tau 只能
// 由调用方用训练期数据选定；本模块不替换原复权价格或账本价格，仅产出
// 研究用平行序列。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function fracDiffWeights(d,tau,{maxTerms=10000}={}){
 if(!finite(d)||d<0||d>1||!finite(tau)||tau<=0||tau>1)return null;
 const w=[1];
 while(w.length<maxTerms){
  const k=w.length,next=-w[k-1]*(d-k+1)/k;
  if(Math.abs(next)<tau)break;
  w.push(next);
 }
 return w;
}
function fracDiffSeries(values,{d=0.4,tau=1e-4}={}){
 const base={status:'unknown',reason:null,points:[]};
 if(!Array.isArray(values)||values.length>100000||!values.every(finite))return {...base,reason:'invalid-values'};
 const w=fracDiffWeights(d,tau);
 if(!w)return {...base,reason:'invalid-params'};
 const points=[];
 for(let t=0;t<values.length;t++){
  const terms=Math.min(t+1,w.length);
  let y=0;for(let k=0;k<terms;k++)y+=w[k]*values[t-k];
  points.push({index:t,value:y,terms,windowComplete:terms===w.length});
 }
 return {status:'ok',d,tau,width:w.length,weights:w,points,
  coverage:{available:values.length,warmup:Math.min(w.length-1,values.length),complete:Math.max(0,values.length-w.length+1)}};
}
module.exports={fracDiffWeights,fracDiffSeries};
