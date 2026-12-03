'use strict';
// A08 风险调整后的个股强度（离线研究）。
// 分子 = 窗口总收益；分母并列三种口径：下行偏差（负收益半方差开根）、
// 稳健波动（MAD×1.4826）、市场残差风险（提供同源 marketReturns 时）。
// 分母过小或样本不足一律返回 unknown，绝不输出 Infinity/超大伪分；
// 原始收益与各风险分母随结果一并返回，防止把低流动性、价格不变的
// 股票排为高质量候选（分子分母同时近零时显式报 flat-price）。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const EPS=1e-12;
function median(xs){const s=[...xs].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;}
function riskAdjustedStrength(bars,{window=60,minSamples=20,marketReturns=null}={}){
 const base={status:'unknown',reason:null,totalReturnPct:null,downsideDeviation:null,robustVol:null,residualRisk:null,scores:null};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b.close)||b.close<=0)return {...base,reason:'invalid-bars'};prev=b.day;}
 if(!Number.isSafeInteger(window)||window<10||window>756||!Number.isSafeInteger(minSamples)||minSamples<5||minSamples>window)return {...base,reason:'invalid-window'};
 const n=bars.length,coverage={available:n,required:window+1};
 if(n<window+1)return {...base,reason:'insufficient-history',coverage};
 const slice=bars.slice(n-1-window),rets=[];
 for(let i=1;i<slice.length;i++)rets.push(slice[i].close/slice[i-1].close-1);
 if(rets.length<minSamples)return {...base,reason:'insufficient-samples',coverage:{...coverage,samples:rets.length,minSamples}};
 const total=slice[slice.length-1].close/slice[0].close-1;
 const downside=Math.sqrt(rets.reduce((s,r)=>s+Math.min(r,0)**2,0)/rets.length);
 const med=median(rets),mad=median(rets.map(r=>Math.abs(r-med))),robust=1.4826*mad;
 let residual=null;
 if(marketReturns!==null){
  if(!Array.isArray(marketReturns)||marketReturns.length!==rets.length||!marketReturns.every(finite))return {...base,reason:'invalid-market-returns'};
  const mm=marketReturns.reduce((s,v)=>s+v,0)/marketReturns.length,rm=rets.reduce((s,v)=>s+v,0)/rets.length;
  let sxy=0,sxx=0;for(let i=0;i<rets.length;i++){sxy+=(marketReturns[i]-mm)*(rets[i]-rm);sxx+=(marketReturns[i]-mm)**2;}
  if(sxx>EPS){const beta=sxy/sxx,alpha=rm-beta*mm,resid=rets.map((r,i)=>r-alpha-beta*marketReturns[i]);residual=Math.sqrt(resid.reduce((s,v)=>s+v*v,0)/resid.length);}
 }
 // 价格不变（低流动性假象）：分子与全部分母均近零 → 显式标记，不产出分数。
 const flat=Math.abs(total)<EPS&&downside<EPS&&robust<EPS;
 const score=(ret,d)=>d!==null&&d>EPS?ret/d:null;
 return {
  status:flat?'unknown':'ok',reason:flat?'flat-price':null,window,coverage,
  totalReturnPct:total*100,downsideDeviation:downside,robustVol:robust,residualRisk:residual,
  scores:flat?null:{
   byDownside:score(total,downside),
   byRobustVol:score(total,robust),
   byResidual:score(total,residual)
  },
  asOf:bars[n-1].day
 };
}
module.exports={riskAdjustedStrength};
