'use strict';
// Bounded comparison for the original private archive's aligned return windows.
// Fixed scaled-identity shrinkage follows the public method reviewed at
// PyPortfolioOpt a6638d2e06dae6f444fd022cfd4b3c528902a85b/risk_models.py,
// shrunk_covariance (MIT, Copyright 2018 Robert Andrew Martin). No Python/package
// dependency or optimal Ledoit-Wolf parameter estimation is introduced.
const crypto=require('node:crypto');
const FLAGS={researchOnly:true,canTrade:false,canNotify:false,weightsChanged:false,actualExecutionClaim:false};
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const time=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Symmetric Jacobi decomposition, normalized to the matrix's own scale. Zero
// eigenvalues are legal PSD; they must not be called positive definite.
function matrixDiagnostics(matrix){
 const n=matrix?.length,tolerance=1e-10;
 if(!Array.isArray(matrix)||n<1||n>12||matrix.some(row=>!Array.isArray(row)||row.length!==n||row.some(x=>!finite(x))))return null;
 const scale=Math.max(...matrix.flat().map(Math.abs));
 if(scale===0)return {psd:true,positiveDefinite:false,numericalRank:0,minimumEigenvalue:0,conditionNumber:null,relativeTolerance:tolerance};
 if(matrix.some((row,i)=>row.some((v,j)=>Math.abs(v-matrix[j][i])/scale>tolerance)))return null;
 const a=matrix.map(row=>row.map(v=>v/scale));let converged=false;
 for(let iteration=0;iteration<100*n*n;iteration++){
  let p=0,q=0,largest=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(a[i][j])>largest){largest=Math.abs(a[i][j]);p=i;q=j;}
  if(largest<=tolerance){converged=true;break;}
  const tau=(a[q][q]-a[p][p])/(2*a[p][q]),t=tau===0?1:Math.sign(tau)/(Math.abs(tau)+Math.hypot(1,tau));
  const c=1/Math.sqrt(1+t*t),s=t*c,off=a[p][q];a[p][p]-=t*off;a[q][q]+=t*off;a[p][q]=a[q][p]=0;
  for(let k=0;k<n;k++)if(k!==p&&k!==q){const x=a[k][p],y=a[k][q];a[k][p]=a[p][k]=c*x-s*y;a[k][q]=a[q][k]=s*x+c*y;}
 }
 if(!converged)return null;
 const eigen=a.map((row,i)=>row[i]),minimum=Math.min(...eigen),maximum=Math.max(...eigen),rank=eigen.filter(v=>v>tolerance).length;
 return {psd:minimum>=-tolerance,positiveDefinite:minimum>tolerance,numericalRank:rank,minimumEigenvalue:minimum*scale,
  conditionNumber:minimum>tolerance?maximum/minimum:null,relativeTolerance:tolerance};
}
function fromAlignedArchiveWindows(input={}){
 const base={status:'unknown',reason:null,covariance:null,downsideSemicovariance:null,comparisons:[],...FLAGS};
 const fail=reason=>({...base,reason});
 const {symbols,windows,knownAt,asOf,source,priceBasis,horizonDays}=input;
 if(!Array.isArray(symbols)||!symbols.length||symbols.length>12||new Set(symbols).size!==symbols.length||symbols.some(s=>typeof s!=='string'||!/^\d{6}$/.test(s)))return fail('invalid-symbol-scope');
 if(!Array.isArray(windows)||windows.length<20||windows.length>60||!Number.isSafeInteger(horizonDays)||horizonDays<1||horizonDays>60)return fail('insufficient-or-over-budget-aligned-windows');
 if(!time(asOf)||!time(knownAt)||knownAt>asOf||typeof source!=='string'||!source.trim()||source.length>160||priceBasis!=='unadjusted-with-explicit-entitlements')return fail('source-time-or-price-basis-unverified');
 let previous=null;
 for(const window of windows){
  if(!window||!date(window.start)||!date(window.end)||window.end<=window.start||previous!==null&&window.start!==previous||
   Date.parse(window.end+'T15:00:00+08:00')>knownAt||!Array.isArray(window.values)||window.values.length!==symbols.length||window.values.some(v=>!finite(v)||v < -1))return fail('missing-misaligned-or-unmatured-window');
  previous=window.end;
 }
 const n=symbols.length,count=windows.length,means=Array(n).fill(0),moments=Array.from({length:n},()=>Array(n).fill(0)),downside=Array.from({length:n},()=>Array(n).fill(0));
 for(let t=0;t<count;t++){
  const values=windows[t].values,delta=values.map((v,i)=>v-means[i]);for(let i=0;i<n;i++)means[i]+=delta[i]/(t+1);
  for(let i=0;i<n;i++)for(let j=i;j<n;j++){moments[i][j]+=delta[i]*(values[j]-means[j]);downside[i][j]+=Math.min(0,values[i])*Math.min(0,values[j]);}
 }
 const covariance=moments.map((row,i)=>row.map((_,j)=>(i<=j?moments[i][j]:moments[j][i])/(count-1)));
 const semicovariance=downside.map((row,i)=>row.map((_,j)=>(i<=j?downside[i][j]:downside[j][i])/count));
 if(covariance.some(row=>row.some(v=>!finite(v)))||semicovariance.some(row=>row.some(v=>!finite(v))))return fail('nonfinite-statistical-arithmetic');
 const targetVariance=covariance.reduce((sum,row,i)=>sum+row[i],0)/n;
 if(!finite(targetVariance)||targetVariance<0)return fail('invalid-target-variance');
 const comparisons=[0,.25,.5,1].map(intensity=>{
  const matrix=covariance.map((row,i)=>row.map((v,j)=>(1-intensity)*v+(i===j?intensity*targetVariance:0)));
  return {intensity,parameterPolicy:'fixed-before-comparison',matrix,diagnostics:matrixDiagnostics(matrix)};
 });
 const diagnostics=matrixDiagnostics(covariance),downsideDiagnostics=matrixDiagnostics(semicovariance);
 if(!diagnostics||!downsideDiagnostics||comparisons.some(row=>!row.diagnostics))return fail('matrix-diagnostics-unavailable');
 return {...base,status:'descriptive-aligned-history',reason:null,symbols:[...symbols],sampleCount:count,horizonDays,source,knownAt,asOf,priceBasis,
  firstDate:windows[0].start,lastDate:windows.at(-1).end,sampleFingerprint:digest({symbols,windows,horizonDays,source,knownAt,priceBasis}),
  covariance,diagnostics,downsideSemicovariance:semicovariance,downsideDiagnostics,downsideBenchmark:0,
  comparisons,smallSample:count<5*n,units:'squared-fractional-return-per-fixed-horizon',annualized:false,
  missingPolicy:'reject-incomplete-common-windows',shrinkageEstimator:'fixed-scaled-identity-comparison-not-Ledoit-Wolf',
  limitations:['同一成熟窗口与所有标的共同样本，不补零或成对拼成不同分母','零/奇异矩阵可为合法半正定，不能因此认证权重或执行','固定收缩强度不是最优估计，不改变原相关性、预测、组合权重或交易权限']};
}
module.exports={fromAlignedArchiveWindows,matrixDiagnostics};
