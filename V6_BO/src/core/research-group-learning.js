'use strict';
// E03 分组学习与层级收缩（离线研究）：各组历史频率与总体估计之间的
// 正态经验贝叶斯部分池化。raw 分子分母、收缩强度 lambda 与收缩后估计
// 一并公开；低样本组只被拉向总体均值，绝不输出虚假精确成功率。
// E07 样本权重：等权 / 按时间衰减（半衰期，仅训练假设）/ 显式权重
// 三种口径并列输出，固定参数后供不同时期分别评估。
// E08 分布外拒绝：以训练期特征范围（分位围栏）与类别集合识别超范围
// 样本，输出逐特征原因，供原规则回退；先验证覆盖率与误拒绝再谈启用。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
// ---- E03 ----
function hierarchicalShrinkage(groups){
 // groups: [{id, successes, trials}]
 if(!Array.isArray(groups)||groups.length<2||groups.length>10000)return {status:'unknown',reason:'invalid-groups'};
 for(const g of groups)if(!g||typeof g.id!=='string'||!Number.isSafeInteger(g.successes)||!Number.isSafeInteger(g.trials)||g.successes<0||g.trials<1||g.successes>g.trials)return {status:'unknown',reason:'invalid-groups'};
 if(new Set(groups.map(g=>g.id)).size!==groups.length)return {status:'unknown',reason:'duplicate-group'};
 const rawP=groups.map(g=>g.successes/g.trials);
 const totalS=groups.reduce((s,g)=>s+g.successes,0),totalT=groups.reduce((s,g)=>s+g.trials,0),grand=totalS/totalT;
 if(!Number.isSafeInteger(totalS)||!Number.isSafeInteger(totalT))return {status:'unknown',reason:'unsafe-total-count'};
 // 组间方差 tau² 的矩估计（超出二项抽样方差的部分），下限 0
 const binomVar=groups.map((g,i)=>grand*(1-grand)/g.trials);
 const observedVar=rawP.reduce((s,p)=>s+(p-grand)**2,0)/(groups.length-1);
 const tau2=Math.max(0,observedVar-binomVar.reduce((s,v)=>s+v,0)/groups.length);
 const results=groups.map((g,i)=>{
  const lambda=tau2+binomVar[i]>0?tau2/(tau2+binomVar[i]):0; // 全0/全1时共同经验频率仍有限
  return {id:g.id,trials:g.trials,successes:g.successes,rawRate:rawP[i],
   lambda,shrunkRate:lambda*rawP[i]+(1-lambda)*grand,
   note:g.trials<30?'低样本组：估计以总体信息为主，不得按 rawRate 精度解读':null};
 });
 return {status:'ok',grandRate:grand,tau2,groups:results};
}
// ---- E07 ----
function weightedEstimate(points,{mode='equal',halfLifeDays=null}={}){
 // points: [{day, value, weight?}]；day 用于 decay 模式（距样本末日天数）
 if(!Array.isArray(points)||!points.length||points.length>500000)return {status:'unknown',reason:'invalid-points'};
 for(const p of points)if(!p||!finite(p.value)||(mode==='decay'&&!validDay(p.day))||(mode==='explicit'&&!(finite(p.weight)&&p.weight>0)))return {status:'unknown',reason:'invalid-points'};
 if(!['equal','decay','explicit'].includes(mode))return {status:'unknown',reason:'invalid-mode'};
 if(mode==='decay'&&!(finite(halfLifeDays)&&halfLifeDays>0&&halfLifeDays<100000))return {status:'unknown',reason:'invalid-half-life'};
 let weights;
 if(mode==='equal')weights=points.map(()=>1);
 else if(mode==='explicit')weights=points.map(p=>p.weight);
 else{
  const end=points.reduce((last,p)=>Math.max(last,Date.parse(p.day)),-Infinity);
  weights=points.map(p=>Math.pow(0.5,(end-Date.parse(p.day))/86400000/halfLifeDays));
 }
 // Weight units must not change the result or overflow the sum of weights.
 const scale=weights.reduce((m,w)=>Math.max(m,w),0);
 weights=weights.map(w=>w/scale);
 const sumW=weights.reduce((s,w)=>s+w,0),est=points.reduce((s,p,i)=>s+p.value*(weights[i]/sumW),0);
 const effectiveN=sumW*sumW/weights.reduce((s,w)=>s+w*w,0);
 if(!finite(est)||!finite(effectiveN))return {status:'unknown',reason:'numerical-overflow'};
 return {status:'ok',mode,halfLifeDays:mode==='decay'?halfLifeDays:null,estimate:est,effectiveN,n:points.length,
  note:mode==='decay'?'时间衰减仅是训练假设，须固定参数后分时期评估':'ok'};
}
// ---- E08 ----
function fitOutOfDistributionBoundary(trainRows,features,{fenceQuantile=0.01}={}){
 if(!Array.isArray(trainRows)||trainRows.length<30||trainRows.length>500000||!Array.isArray(features)||!features.length||features.length>64)return {status:'unknown',reason:'invalid-training'};
 if(!finite(fenceQuantile)||fenceQuantile<=0||fenceQuantile>=0.25)return {status:'unknown',reason:'invalid-fence'};
 const fence={};
 for(const f of features){
  if(typeof f!=='string'||!f)return {status:'unknown',reason:'invalid-feature'};
  const numeric=trainRows.map(r=>r?.[f]).filter(finite).sort((a,b)=>a-b);
  const categorical=[...new Set(trainRows.map(r=>r?.[f]).filter(v=>typeof v==='string'&&v.length<=64))];
  if(numeric.length>=30&&categorical.length===0){
   const q=p=>numeric[Math.min(numeric.length-1,Math.max(0,Math.floor(p*(numeric.length-1))))];
   fence[f]={kind:'numeric',low:q(fenceQuantile),high:q(1-fenceQuantile),trainCoverage:numeric.length};
  }else if(categorical.length&&categorical.length<=100&&numeric.length===0){
   fence[f]={kind:'categorical',seen:new Set(categorical),trainCoverage:categorical.length};
  }else return {status:'unknown',reason:'mixed-or-sparse-feature',feature:f};
 }
 return {status:'ok',fence,fenceQuantile,trainRows:trainRows.length,
  check(sample){
   const out=[];
   for(const f of features){
    const b=fence[f],v=sample?.[f];
    if(b.kind==='numeric'){
     if(!finite(v))out.push({feature:f,reason:'missing-or-non-numeric'});
     else if(v<b.low||v>b.high)out.push({feature:f,reason:'outside-training-fence',value:v,low:b.low,high:b.high});
    }else if(!b.seen.has(v))out.push({feature:f,reason:'unseen-category',value:typeof v==='string'?v:null});
   }
   return {inDistribution:out.length===0,violations:out,fallback: out.length? 'original-rules':'none'};
  }};
}
module.exports={hierarchicalShrinkage,weightedEstimate,fitOutOfDistributionBoundary};
