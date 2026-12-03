'use strict';
// A02 Theil–Sen 稳健趋势：成对斜率中位数与 OLS 斜率对照。
// 研究少量异常价格（毛刺、复权断点）对趋势判断的影响；两种口径并列输出，
// 不互相替代。窗口与候选数量受限（成对比较为 O(n²)，窗口硬上限 200）。
// 极端价格、复权断点与重复时点（由调用方保证 bar 唯一且升序）建立反例。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
function median(xs){
 if(!xs.length)return null;
 const s=[...xs].sort((a,b)=>a-b),m=s.length>>1;
 return s.length%2?s[m]:(s[m-1]+s[m])/2;
}
function olsSlope(ys){
 const n=ys.length,mx=(n-1)/2,my=ys.reduce((s,v)=>s+v,0)/n;
 let sxy=0,sxx=0;
 for(let i=0;i<n;i++){sxy+=(i-mx)*(ys[i]-my);sxx+=(i-mx)*(i-mx);}
 return sxx>0?sxy/sxx:null;
}
function theilSenWindow(ys,{maxPairs=19900}={}){
 const n=ys.length,pairs=n*(n-1)/2;
 if(pairs>maxPairs)return {status:'unknown',reason:'pair-budget-exceeded',pairs};
 const slopes=[];
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)slopes.push((ys[j]-ys[i])/(j-i));
 return {status:'ok',slope:median(slopes),pairs};
}
function theilSenSeries(bars,{window=30,field='close'}={}){
 const base={status:'unknown',reason:null,points:[]};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b[field]))return {...base,reason:'invalid-bars'};prev=b.day;}
 if(!Number.isSafeInteger(window)||window<3||window>200)return {...base,reason:'invalid-window'};
 if(!['open','high','low','close'].includes(field))return {...base,reason:'invalid-field'};
 if(bars.length<window)return {...base,reason:'insufficient-history',coverage:{available:bars.length,required:window}};
 const points=[];
 for(let end=window-1;end<bars.length;end++){
  const ys=bars.slice(end-window+1,end+1).map(b=>b[field]),ts=theilSenWindow(ys),ols=olsSlope(ys);
  points.push(ts.status==='ok'
   ?{day:bars[end].day,status:'ok',theilSen:ts.slope,ols,divergence:ols===null?null:ts.slope-ols,pairs:ts.pairs}
   :{day:bars[end].day,status:'unknown',reason:ts.reason,theilSen:null,ols,divergence:null});
 }
 return {status:'ok',window,field,points};
}
module.exports={theilSenSeries,theilSenWindow};
