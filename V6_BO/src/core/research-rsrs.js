'use strict';
// A01 RSRS（阻力支撑相对强度）离线研究指标。
// 用同一口径完整日K的高价对低价做滚动 OLS 回归，输出斜率、拟合质量(R²)
// 与斜率相对自身历史的标准化值。仅使用截止当日的历史（无未来数据）。
// 常量低价序列方差为零，返回 unknown，不输出伪斜率；历史不足时不伪造
// 标准化分母。本模块不做选股结论：对 A 股的独立贡献须经由原冻结折
// compareFrozenRankModels 在同一股票池上与简单趋势/突破基线对照，
// 网络流传阈值不直接采用。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
function validBars(bars,maxBars=100000){
 if(!Array.isArray(bars)||bars.length>maxBars)return false;
 let prev='';
 for(const b of bars){
  if(!b||!day(b.day)||b.day<=prev||!finite(b.high)||!finite(b.low)||!(b.high>=b.low)||b.low<=0)return false;
  prev=b.day;
 }
 return true;
}
function ols(xs,ys){
 const n=xs.length,mean=xs=>xs.reduce((s,v)=>s+v,0)/n,mx=mean(xs),my=mean(ys);
 let sxy=0,sxx=0,syy=0;
 for(let i=0;i<n;i++){const dx=xs[i]-mx,dy=ys[i]-my;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy;}
 if(sxx<=0)return null; // 常量自变量：斜率无定义
 const slope=sxy/sxx,r2=syy>0?(sxy*sxy)/(sxx*syy):null;
 return {slope,r2:r2===null?null:Math.min(1,Math.max(0,r2))};
}
function rsrsSeries(bars,{window=18,stdWindow=600,minStdHistory=30}={}){
 const base={status:'unknown',reason:null,points:[]};
 if(!validBars(bars))return {...base,reason:'invalid-bars'};
 if(!Number.isSafeInteger(window)||window<5||window>250||!Number.isSafeInteger(stdWindow)||stdWindow<10||stdWindow>5000||!Number.isSafeInteger(minStdHistory)||minStdHistory<5||minStdHistory>stdWindow)return {...base,reason:'invalid-window'};
 if(bars.length<window)return {...base,reason:'insufficient-history',coverage:{available:bars.length,required:window}};
 const points=[];
 for(let end=window-1;end<bars.length;end++){
  const slice=bars.slice(end-window+1,end+1),xs=slice.map(b=>b.low),ys=slice.map(b=>b.high),fit=ols(xs,ys);
  if(!fit){points.push({day:bars[end].day,status:'unknown',reason:'constant-low-series',slope:null,r2:null,zscore:null});continue;}
  const history=points.filter(p=>p.status==='ok').slice(-stdWindow).map(p=>p.slope);
  let zscore=null;
  if(history.length>=minStdHistory){
   const m=history.reduce((s,v)=>s+v,0)/history.length,sd=Math.sqrt(history.reduce((s,v)=>s+(v-m)*(v-m),0)/history.length);
   // 历史斜率无真实波动（含浮点噪声级波动）时分母为零，保持 null，不输出伪 z 值
   zscore=sd>1e-12*(1+Math.abs(m))?(fit.slope-m)/sd:null;
  }
  points.push({day:bars[end].day,status:'ok',slope:fit.slope,r2:fit.r2,zscore,zscoreHistory:history.length});
 }
 return {status:'ok',window,stdWindow,minStdHistory,points};
}
module.exports={rsrsSeries};
