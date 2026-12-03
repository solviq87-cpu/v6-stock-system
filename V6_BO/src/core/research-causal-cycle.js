'use strict';
// A05: single-sided bandpass values are causal. Per-point availability uses a
// parameter-fixed initialization-error budget, never a fitted future window.
// This budget assumes a bound on the two initial filter states; it does not
// certify market stability, forecasting skill or an unknown prehistory.
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false});
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function coefficients(period,bandwidth){
 if(!finite(period)||period<4||period>500||!finite(bandwidth)||bandwidth<=0||bandwidth>=1)return null;
 const beta=Math.cos(2*Math.PI/period),gamma=1/Math.cos(2*Math.PI*bandwidth/period);
 const alpha=gamma-Math.sqrt(gamma*gamma-1),k=(1+alpha)/2;
 return finite(alpha)&&alpha>0&&alpha<1?{alpha,beta,k}:null;
}
function causalBandpass(values,{period=20,bandwidth=0.3}={}){
 if(!Array.isArray(values)||values.length>100000||!values.every(finite))return null;
 const params=coefficients(period,bandwidth);if(!params)return null;
 const {alpha,beta,k}=params,out=[];let y1=0,y2=0;
 for(let t=0;t<values.length;t++){
  const x0=values[t],x2=t>=2?values[t-2]:values[t];
  const val=k*(x0-x2)+2*alpha*beta*y1-alpha*alpha*y2;
  if(!finite(val))return null;
  out.push(val);y2=y1;y1=val;
 }
 return out;
}
// Retrospective sensitivity diagnostic only: comparing truncated restarts to
// the supplied full history cannot determine earlier real-time availability.
function assessWarmup(values,compute,{tolerance=1e-6,maxChecks=2500}={}){
 const result=(status,details)=>({status,...details,retrospective:true,independentValidation:false,...flags});
 if(!Array.isArray(values)||!values.length||values.length>100000||typeof compute!=='function')return result('unknown',{reason:'invalid-input'});
 if(!finite(tolerance)||tolerance<=0)return result('unknown',{reason:'invalid-tolerance'});
 if(!Number.isSafeInteger(maxChecks)||maxChecks<1||maxChecks>5000)return result('unknown',{reason:'invalid-check-budget'});
 const full=compute(values);
 if(!Array.isArray(full)||full.length!==values.length||!full.every(finite))return result('unknown',{reason:'invalid-compute-output'});
 const n=values.length;let budget=maxChecks;
 for(let W=1;W<=n;W++){
  let stable=true;
  const samples=Math.min(20,n-W+1),step=Math.max(1,Math.floor((n-W+1)/samples));
  for(let s=W-1;s<n;s+=step){
   if(budget--<=0)return result('unknown',{reason:'warmup-check-budget',total:n});
   const p=compute(values.slice(s-W+1,s+1));
   if(!Array.isArray(p)||p.length!==W||!finite(p[W-1])||Math.abs(p[W-1]-full[s])>=tolerance){stable=false;break;}
  }
  if(stable)return result('ok',{warmupEnd:W,total:n,stable:true,scope:'within-supplied-history-only'});
 }
 return result('unknown',{reason:'never-stabilised',warmupEnd:n,total:n,stable:false});
}
function initializationBudget(period,bandwidth,tolerance,initialStateBound){
 const params=coefficients(period,bandwidth);
 if(!params||!finite(tolerance)||tolerance<=0||!finite(initialStateBound)||initialStateBound<=0)return null;
 // Homogeneous poles are alpha*exp(±i*theta). If both initial-state
 // errors are <= B, after n observations their output effect is bounded by
 // B*alpha^n*(1+alpha)/|sin(theta)|. Logs avoid overflowing B or tiny tolerances.
 const {alpha}=params,sin=Math.abs(Math.sin(2*Math.PI/period));
 const n=Math.max(3,Math.ceil((Math.log(tolerance)+Math.log(sin)-Math.log(initialStateBound)-Math.log1p(alpha))/Math.log(alpha)));
 return {required:Number.isSafeInteger(n)?n:null,alpha,initialStateBound,tolerance,
  method:'pole-decay-initial-state-error-bound',errorUnit:'same-as-input-field',certificate:'initial-state-assumption-only',sampleFitted:false,
  assumptions:'两项未知初始滤波状态误差各不超过initialStateBound；不是市场稳定性或预测有效性认证。'};
}
function causalCycleSeries(bars,{period=20,bandwidth=0.3,tolerance=1e-6,field='close',initialStateBound=1}={}){
 const base={status:'unknown',reason:null,points:[],...flags};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 const budget=initializationBudget(period,bandwidth,tolerance,initialStateBound);
 if(!budget)return {...base,reason:'invalid-params'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b[field])||['open','high','low','close'].includes(field)&&b[field]<=0)return {...base,reason:'invalid-bars'};prev=b.day;}
 if(!bars.length)return {...base,reason:'insufficient-history'};
 const series=causalBandpass(bars.map(b=>b[field]),{period,bandwidth});
 if(!series)return {...base,reason:'numerical-instability'};
 const points=series.map((value,i)=>({day:bars[i].day,status:budget.required!==null&&i+1>=budget.required?'ok':'warmup',value}));
 const stable=budget.required!==null&&bars.length>=budget.required;
 return {status:'ok',period,bandwidth,tolerance,initialStateBound,
  warmup:{...budget,status:budget.required===null?'unknown':'ok',warmupEnd:budget.required,total:bars.length,
   stable,marked:points.filter(p=>p.status==='warmup').length},points,...flags};
}
module.exports={causalBandpass,assessWarmup,causalCycleSeries};
