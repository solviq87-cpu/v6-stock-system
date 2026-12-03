'use strict';
// A05 周期特征的因果边界（离线研究，参考 R05 TA-Lib 周期指标预热说明）。
// 只实现单边（因果）双极点带通滤波：每个时点仅依赖当前与历史观测，
// 不从中心化滤波或未来频谱生成任何历史信号。附带 prefixStability
// 预热评估：逐点比较"用截至该点数据计算的值"与"用全样本在该点的值"
// 的偏差，首个之后偏差恒低于 tolerance 的下标记为 warmup 结束点；
// 预热期内点 status='warmup'，不进入任何下游研究。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
// 双极点因果带通（Ehlers 风格的公开递推形式，独立实现）：
// y_t = a1·x_t + a2·x_{t-1} + a3·x_{t-2} - b1·y_{t-1} - b2·y_{t-2}
function causalBandpass(values,{period=20,bandwidth=0.3}={}){
 if(!Array.isArray(values)||values.length>100000||!values.every(finite))return null;
 if(!finite(period)||period<4||period>500||!finite(bandwidth)||bandwidth<=0||bandwidth>=1)return null;
 const beta=Math.cos(2*Math.PI/period),gamma=1/Math.cos(2*Math.PI*bandwidth/period);
 const alpha=gamma-Math.sqrt(gamma*gamma-1),k=(1+alpha)/2;
 const out=[];let y1=0,y2=0;
 for(let t=0;t<values.length;t++){
  const x0=values[t],x2=t>=2?values[t-2]:values[t];
  const val=k*(x0-x2)+2*alpha*beta*y1-alpha*alpha*y2;
  out.push(val);y2=y1;y1=val;
 }
 return out;
}
// 预热评估（记忆衰减口径）：对候选窗口 W，抽样检查"仅用最近 W 个观测、
// 全新初始状态"算出的末值与全历史值之差；首个抽样点全部低于 tolerance
// 的 W 即为预热长度。下标 < W-1 的点缺乏足够历史，属预热期。
// 注意：不能用"前缀 vs 全样本同下标"比较——因果滤波在该口径下恒等，
// 会得到虚假的零预热结论。
function assessWarmup(values,compute,{tolerance=1e-6,maxChecks=2500}={}){
 if(!Array.isArray(values)||!values.length||values.length>100000||typeof compute!=='function')return {status:'unknown',reason:'invalid-input'};
 if(!finite(tolerance)||tolerance<=0)return {status:'unknown',reason:'invalid-tolerance'};
 const full=compute(values);
 if(!Array.isArray(full)||full.length!==values.length||!full.every(finite))return {status:'unknown',reason:'invalid-compute-output'};
 const n=values.length;let budget=maxChecks;
 for(let W=1;W<=n;W++){
  let stable=true;
  const samples=Math.min(20,n-W+1),step=Math.max(1,Math.floor((n-W+1)/samples));
  for(let s=W-1;s<n;s+=step){
   if(budget--<=0)return {status:'unknown',reason:'warmup-check-budget',total:n};
   const p=compute(values.slice(s-W+1,s+1));
   if(!Array.isArray(p)||p.length!==W||!finite(p[W-1])||Math.abs(p[W-1]-full[s])>=tolerance){stable=false;break;}
  }
  if(stable)return {status:'ok',warmupEnd:W,total:n,stable:true};
 }
 return {status:'unknown',reason:'never-stabilised',warmupEnd:n,total:n,stable:false};
}
function causalCycleSeries(bars,{period=20,bandwidth=0.3,tolerance=1e-6,field='close'}={}){
 const base={status:'unknown',reason:null,points:[]};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b[field]))return {...base,reason:'invalid-bars'};prev=b.day;}
 const values=bars.map(b=>b[field]),series=causalBandpass(values,{period,bandwidth});
 if(!series)return {...base,reason:'invalid-params'};
 if(!bars.length)return {...base,reason:'insufficient-history'};
 const warm=assessWarmup(values,v=>causalBandpass(v,{period,bandwidth}),{tolerance});
 const warmupEnd=warm.status==='ok'?warm.warmupEnd:bars.length;
 const points=series.map((v,i)=>({day:bars[i].day,status:i+1<warmupEnd?'warmup':'ok',value:v}));
 return {status:'ok',period,bandwidth,tolerance,warmup:{...warm,marked:points.filter(p=>p.status==='warmup').length},points};
}
module.exports={causalBandpass,assessWarmup,causalCycleSeries};
