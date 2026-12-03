'use strict';
// G06 组合风险估计质量（离线研究，参考 R10 PyPortfolioOpt 公开方法独立实现）。
// 小样本协方差：成对完整观测估计（缺失不填零），Ledoit–Wolf 风格向
// 缩放单位阵收缩；Cholesky 检验正定性；原始矩阵病态/奇异如实报告。
// 输出仅供原私密研究区，不改变正式仓位或执行订单。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function choleskyPSD(m){
 const n=m.length,L=Array.from({length:n},()=>Array(n).fill(0));
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
  let s=m[i][j];for(let k=0;k<j;k++)s-=L[i][k]*L[j][k];
  if(i===j){if(s<=1e-14)return false;L[i][j]=Math.sqrt(s);}
  else L[i][j]=s/L[j][j];
 }
 return true;
}
function sampleCovariance(returns,{minOverlap=10}={}){
 // returns: assets × days 矩阵，元素可为 null（缺失）；成对完整估计
 if(!Array.isArray(returns)||!returns.length||returns.length>500)return {status:'unknown',reason:'invalid-returns'};
 const n=returns.length,days=returns[0]?.length;
 if(!Number.isSafeInteger(days)||days<5||days>100000)return {status:'unknown',reason:'invalid-returns'};
 for(const row of returns)if(!Array.isArray(row)||row.length!==days||!row.every(v=>v===null||finite(v)))return {status:'unknown',reason:'invalid-returns'};
 if(!Number.isSafeInteger(minOverlap)||minOverlap<5||minOverlap>days)return {status:'unknown',reason:'invalid-overlap'};
 const cov=Array.from({length:n},()=>Array(n).fill(null)),overlaps=Array.from({length:n},()=>Array(n).fill(0));
 for(let i=0;i<n;i++)for(let j=i;j<n;j++){
  const pairs=[];
  for(let t=0;t<days;t++)if(returns[i][t]!==null&&returns[j][t]!==null)pairs.push([returns[i][t],returns[j][t]]);
  overlaps[i][j]=overlaps[j][i]=pairs.length;
  if(pairs.length<minOverlap)continue; // 覆盖不足 → 保持 null，不填零
  const mi=pairs.reduce((s,p)=>s+p[0],0)/pairs.length,mj=pairs.reduce((s,p)=>s+p[1],0)/pairs.length;
  const c=pairs.reduce((s,p)=>s+(p[0]-mi)*(p[1]-mj),0)/(pairs.length-1);
  cov[i][j]=cov[j][i]=c;
 }
 if(cov.some(row=>row.some(v=>v===null)))return {status:'unknown',reason:'insufficient-pairwise-overlap',overlaps};
 return {status:'ok',cov,overlaps,assets:n,days};
}
function shrinkCovariance(cov,{target='scaled-identity'}={}){
 const n=cov.length,meanVar=cov.reduce((s,row,i)=>s+row[i],0)/n;
 // Ledoit–Wolf 风格的强度估计：样本协方差元素的离散度归一化
 const m2=cov.flatMap((row,i)=>row.map((v,j)=>i===j?0:v*v)).reduce((s,v)=>s+v,0)/(n*n-n||1);
 const d2=cov.flatMap((row,i)=>row.map((v,j)=>(v-(i===j?meanVar:0))**2)).reduce((s,v)=>s+v,0)/(n*n);
 const intensity=Math.min(1,Math.max(0,d2>0?m2/d2:0));
 const shrunk=cov.map((row,i)=>row.map((v,j)=>i===j?(1-intensity)*v+intensity*meanVar:(1-intensity)*v));
 return {shrunk,intensity,target};
}
function researchCovariance(returns,{minOverlap=10}={}){
 const base={status:'unknown',reason:null};
 const est=sampleCovariance(returns,{minOverlap});
 if(est.status!=='ok')return {...base,reason:est.reason,overlaps:est.overlaps??null};
 const {cov}=est,n=est.assets;
 const rawPSD=choleskyPSD(cov);
 const {shrunk,intensity}=shrinkCovariance(cov);
 const shrunkPSD=choleskyPSD(shrunk);
 const meanVar=cov.reduce((s,row,i)=>s+row[i],0)/n;
 return {status:'ok',assets:n,days:est.days,covariance:cov,shrunk,shrinkageIntensity:intensity,
  rawPSD,shrunkPSD,
  smallSample:est.days<n*5,
  note:!rawPSD&&shrunkPSD?'原始样本协方差非正定，收缩后可分解；两者并列，风险结论以保守口径为准':
   est.days<n*5?'小样本（交易日<5×资产数），协方差不稳定，仅供研究对照':'ok'};
}
module.exports={sampleCovariance,shrinkCovariance,researchCovariance,choleskyPSD};
