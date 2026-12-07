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
// Original S2-A05, kept separate from the inherited S4-A05 bandpass above.
// Frozen one-sided Ehlers/Lean formulation: 13 input observations before the
// first update, zero internal states, and 33-observation output masking. The
// reference readiness count is not a convergence or cycle-accuracy guarantee.
const mesaVersion='fayo-s2-a05-causal-mesa-v1';
function causalMesaSeries(values,{fastLimit=.5,slowLimit=.05,includeTrace=false}={}){
 const unknown=reason=>({status:'unknown',reason,points:[],...flags});
 if(!finite(fastLimit)||!finite(slowLimit)||slowLimit<=0||fastLimit<slowLimit||fastLimit>1)return unknown('invalid-mesa-limits');
 if(!Array.isArray(values)||values.length>6000)return unknown('invalid-values');
 for(let i=0;i<values.length;i++)if(!Object.hasOwn(values,i)||values[i]!==null&&(!finite(values[i])||values[i]<=0))return unknown('invalid-values');
 let count=0,poisoned=false,prices=[],smooth=[],detrend=[],inPhase=[],quadrature=[];
 const initial=()=>({period:0,smoothPeriod:0,i2:0,q2:0,re:0,im:0,phase:0,mama:0,fama:0});
 let state=initial();
 const lag=(xs,n)=>xs.at(-n)??0;
 const push=(xs,value,max)=>{xs.push(value);if(xs.length>max)xs.shift();};
 const points=values.map((price,index)=>{
  const empty=(status,reason)=>({index,consecutiveObservations:count,status,reason,cycleStatus:status,cycleReason:reason,
   values:{mama:null,fama:null,dominantCycle:null}});
  if(price===null){count=0;poisoned=false;prices=[];smooth=[];detrend=[];inPhase=[];quadrature=[];state=initial();return empty('unknown','missing-observation');}
  count++;push(prices,price,33);
  if(poisoned)return empty('unknown','numerical-instability');
  if(count<13)return empty('warmup','initial-price-buffer');
  const smoothPrice=.4*price+.3*lag(prices,2)+.2*lag(prices,3)+.1*lag(prices,4);
  const scale=.075*state.period+.54;
  const fir=(now,past)=>(.0962*(now-lag(past,6))+.5769*(lag(past,2)-lag(past,4)))*scale;
  const d=fir(smoothPrice,smooth),q1=fir(d,detrend),i1=lag(detrend,3),ji=fir(i1,inPhase),jq=fir(q1,quadrature);
  const i2=.2*(i1-jq)+.8*state.i2,q2=.2*(q1+ji)+.8*state.q2;
  const rawRe=i2*state.i2+q2*state.q2,rawIm=i2*state.q2-q2*state.i2;
  const re=.2*rawRe+.8*state.re,im=.2*rawIm+.8*state.im;
  const angle=im!==0&&re!==0?Math.atan(im/re)*180/Math.PI:0;
  const rawPeriod=angle>0?360/angle:0;
  const boundedPeriod=Math.max(6,Math.min(50,Math.max(.67*state.period,Math.min(1.5*state.period,rawPeriod))));
  const period=.2*boundedPeriod+.8*state.period,smoothPeriod=.33*period+.67*state.smoothPeriod;
  const phase=i1!==0?Math.atan(q1/i1)*180/Math.PI:0,deltaPhase=Math.max(1,state.phase-phase),alpha=Math.max(slowLimit,fastLimit/deltaPhase);
  const mama=alpha*price+(1-alpha)*state.mama,fama=.5*alpha*mama+(1-.5*alpha)*state.fama;
  const trace={smooth:smoothPrice,scale,detrender:d,q1,i1,ji,jq,i2,q2,rawRe,rawIm,re,im,angle,rawPeriod,boundedPeriod,period,smoothPeriod,phase,deltaPhase,alpha,mama,fama};
  if(!Object.values(trace).every(finite)||mama<=0||fama<=0){poisoned=true;return empty('unknown','numerical-instability');}
  state={period,smoothPeriod,i2,q2,re,im,phase,mama,fama};
  push(smooth,smoothPrice,6);push(detrend,d,6);push(inPhase,i1,6);push(quadrature,q1,6);
  const ready=count>=33,constant=prices.length===33&&prices.every(x=>x===price);
  const cycleReason=!ready?'contiguous-warmup':constant?'constant-window':re===0||im===0?'insufficient-phase-energy':null;
  return {index,consecutiveObservations:count,status:ready?'ok':'warmup',reason:ready?null:'contiguous-warmup',
   cycleStatus:cycleReason?(ready?'unknown':'warmup'):'estimator-only',cycleReason,
   values:{mama:ready?mama:null,fama:ready?fama:null,dominantCycle:cycleReason?null:smoothPeriod},...(includeTrace?{trace}:{})};
 });
 return {status:points.at(-1)?.status||'unknown',reason:points.at(-1)?.reason||(!points.length?'no-observations':null),
  formulaVersion:mesaVersion,parameters:{fastLimit,slowLimit},warmup:33,initialPriceBuffer:13,
  seed:'Zero filter/MAMA/FAMA states; first arithmetic update on contiguous observation13, output from33. No seed convergence certificate.',
  cycleConvention:'Lagged7-tap quadrature approximation; principal atan phase and source zero-denominator branch; relative period bounds0.67..1.5 then6..50 before causal smoothing.',
  convergenceCertified:false,cycleAccuracyCertified:false,points,...flags};
}
function causalMesaComparison(bars,options={}){
 const includePoints=options?.includePoints!==false,fastLimit=options?.fastLimit??.5,slowLimit=options?.slowLimit??.05;
 const base={schemaVersion:1,originalTaskId:'S2-A05',original41Id:'D01',formulaVersion:mesaVersion,mode:'causal-mesa-descriptive-research',inputPrice:'hl2',
  candidateDisposition:'research-not-promoted',independentContribution:'not-established',pointInTimeCertified:false,historicalSignalTimeCertified:false,
  autoPromotion:false,rankingAuthorized:false,seriesDetail:includePoints?'full-series':'summary-only',...flags};
 const unknown=reason=>({...base,status:'unknown',reason,...(includePoints?{points:[]}:{}),current:null,comparison:null});
 if(!finite(fastLimit)||!finite(slowLimit)||slowLimit<=0||fastLimit<slowLimit||fastLimit>1)return unknown('invalid-mesa-limits');
 const {inherited,observed}=require('./research-adaptive-moving-averages').admitResearchHL2(bars,{...options,period:20});
 if(observed===null)return unknown(inherited.reason);
 const input=observed.map(r=>r.price),series=causalMesaSeries(input,{fastLimit,slowLimit});
 const baseline=require('./research-moving-average-comparison').movingAverageSeries(input,{period:20});
 const points=observed.map(({signalAvailableAt,...row},i)=>({...row,inputAvailableAt:signalAvailableAt,...series.points[i],
  baselineValues:{sma:baseline.points[i].values.sma,ema:baseline.points[i].values.ema}}));
 const names=['sma','ema','mama','fama'],value=(row,name)=>row.values[name]??row.baselineValues[name];
 const common=points.filter(row=>row.status==='ok'&&names.every(name=>finite(value(row,name)))),adjacent=common.filter(row=>row.index>0&&points[row.index-1].status==='ok'&&names.every(name=>finite(value(points[row.index-1],name))));
 const average=xs=>{if(!xs.length||!xs.every(finite))return null;const result=xs.reduce((v,x,i)=>v*(i/(i+1))+x/(i+1),0);return finite(result)?result:null;};
 const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
 const current=points.at(-1)||null;
 return {...base,asOf:inherited.asOf,symbol:inherited.symbol,source:inherited.source,priceBasis:inherited.priceBasis,samplePurpose:inherited.samplePurpose,
  status:current?.status==='ok'?'descriptive-only':current?.status||'unknown',reason:current?.issue||current?.reason||(!current?'no-closed-observations-by-cutoff':null),
  parameters:series.parameters,warmup:series.warmup,seed:series.seed,cycleConvention:series.cycleConvention,
  observationCount:observed.length,inputFingerprint:digest({input:inherited.inputFingerprint,observed,parameters:series.parameters}),
  gaps:Object.fromEntries([...new Set(observed.map(r=>r.issue).filter(Boolean))].map(issue=>[issue,observed.filter(r=>r.issue===issue).length])),
  ...(includePoints?{points}:{}),current,cycleEstimateObservations:points.filter(r=>finite(r.values.dominantCycle)).length,
  comparison:{status:common.length?'descriptive-only':'unknown',reason:common.length?null:'no-common-mature-observations',commonObservations:common.length,adjacentPairs:adjacent.length,
   from:common[0]?.date??null,to:common.at(-1)?.date??null,commonDateFingerprint:digest(common.map(r=>r.date)),
   metrics:Object.fromEntries(names.map(name=>[name,{observations:common.length,meanAbsoluteTrackingError:average(common.map(r=>Math.abs(value(r,name)-r.price))),
    meanAbsoluteStep:average(adjacent.map(r=>Math.abs(value(r,name)-value(points[r.index-1],name))))}]))},
  limitations:['Causal approximate Hilbert period is an estimator, not a detected financial cycle; constant windows remain unknown.',
   'Source warmup33 does not certify convergence, frequency accuracy or independent contribution.',
   'Input availability and current diagnostic asOf are recorded; phase/response delay never shifts a value backwards in time.',
   'Existing S4-A05 bandpass is a distinct inherited filter, not renamed as Hilbert or MAMA.']};
}
module.exports={causalBandpass,assessWarmup,causalCycleSeries,causalMesaSeries,causalMesaComparison};
