'use strict';
// A03 因果局部趋势滤波（离线研究）。
// 局部水平+斜率模型的 Kalman 在线过滤：每个时点只用截至当日的观测做
// predict/update，绝不用全样本平滑值倒填早期趋势（本模块不实现任何
// 后向平滑器）。与 EMA 轻量基线并列输出，供滞后/误报/耗时对照研究。
// 观测缺失（suspended bar）只走 predict 步，状态不吸收伪造价格。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
function emaSeries(values,span){
 if(!Array.isArray(values)||!values.every(v=>v===null||finite(v))||!Number.isSafeInteger(span)||span<2||span>5000)return null;
 const a=2/(span+1),out=[];let s=null;
 for(const v of values){if(v===null){out.push(s);continue;}s=s===null?v:a*v+(1-a)*s;out.push(s);}
 return out;
}
function kalmanLocalTrend(bars,{qLevel=1e-4,qSlope=1e-6,obsVar=1e-2,field='close',emaSpan=20}={}){
 const base={status:'unknown',reason:null,points:[]};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){
  // 停牌/缺失观测允许以 field:null 表达，但交易日必须唯一升序
  if(!b||!day(b.day)||b.day<=prev||!(b[field]===null||finite(b[field])))return {...base,reason:'invalid-bars'};
  prev=b.day;
 }
 if(![qLevel,qSlope,obsVar].every(v=>finite(v)&&v>0)||!Number.isSafeInteger(emaSpan)||emaSpan<2||emaSpan>500)return {...base,reason:'invalid-params'};
 if(!bars.length)return {...base,reason:'insufficient-history',coverage:{available:0,required:1}};
 const first=bars.find(b=>b[field]!==null);
 if(!first)return {...base,reason:'no-observations'};
 let level=first[field],slope=0,p00=1,p01=0,p11=1,started=false;
 const points=[];
 for(const b of bars){
  if(!started){if(b[field]===null){points.push({day:b.day,status:'warmup',level:null,slope:null,ema:null,observed:false});continue;}started=true;}
  // predict：P = F·P·Fᵀ + Q，F=[[1,1],[0,1]] → p00 须含 2·p01 交叉项
  level+=slope;p00+=2*p01+p11+qLevel;p01+=p11;p11+=qSlope;
  let observed=false;
  if(b[field]!==null){
   observed=true;
   const innov=b[field]-level,s=p00+obsVar,k0=p00/s,k1=p01/s;
   level+=k0*innov;slope+=k1*innov;
   const t00=p00-k0*p00,t01=p01-k0*p01,t10=p01-k1*p00,t11=p11-k1*p01;
   p00=t00;p01=t01;p11=t11;void t10;
  }
  points.push({day:b.day,status:'ok',level,slope,observed});
 }
 const ema=emaSeries(bars.map(b=>b[field]),emaSpan);
 points.forEach((p,i)=>{p.ema=ema?ema[i]:null;});
 return {status:'ok',params:{qLevel,qSlope,obsVar,emaSpan},points};
}
module.exports={kalmanLocalTrend,emaSeries};
