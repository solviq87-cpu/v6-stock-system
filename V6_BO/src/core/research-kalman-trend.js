'use strict';
// A03: online local-level/slope filtering. Missing observations only predict;
// each missing prefix row already exists before a future observation arrives.
// No backward smoother or production strategy permission is provided.
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false});
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function emaSeries(values,span){
 if(!Array.isArray(values)||!values.every(v=>v===null||finite(v))||!Number.isSafeInteger(span)||span<2||span>5000)return null;
 const a=2/(span+1),out=[];let s=null;
 for(const v of values){if(v===null){out.push(s);continue;}s=s===null?v:a*v+(1-a)*s;if(!finite(s))return null;out.push(s);}
 return out;
}
function kalmanLocalTrend(bars,{qLevel=1e-4,qSlope=1e-6,obsVar=1e-2,field='close',emaSpan=20}={}){
 const base={status:'unknown',reason:null,points:[],...flags};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){
  if(!b||!day(b.day)||b.day<=prev||!(b[field]===null||finite(b[field]))||
   b[field]!==null&&['open','high','low','close'].includes(field)&&b[field]<=0)return {...base,reason:'invalid-bars'};
  prev=b.day;
 }
 if(![qLevel,qSlope,obsVar].every(v=>finite(v)&&v>0)||!Number.isSafeInteger(emaSpan)||emaSpan<2||emaSpan>500)return {...base,reason:'invalid-params'};
 if(!bars.length)return {...base,reason:'insufficient-history',coverage:{available:0,required:1}};
 let level=null,slope=0,p00=1,p01=0,p11=1,ema=null;
 const a=2/(emaSpan+1),points=[];
 for(const b of bars){
  if(level===null){
   if(b[field]===null){points.push({day:b.day,status:'warmup',level:null,slope:null,ema:null,observed:false});continue;}
   level=b[field];
  }
  level+=slope;p00+=2*p01+p11+qLevel;p01+=p11;p11+=qSlope;
  if(![level,slope,p00,p01,p11].every(finite))return {...base,reason:'numerical-instability',failedAt:b.day,points};
  let observed=false;
  if(b[field]!==null){
   observed=true;
   const innov=b[field]-level,s=p00+obsVar;
   if(!finite(innov)||!finite(s)||s<=0)return {...base,reason:'numerical-instability',failedAt:b.day,points};
   const k0=p00/s,k1=p01/s;
   level+=k0*innov;slope+=k1*innov;
   const t00=p00-k0*p00,t01=p01-k0*p01,t11=p11-k1*p01;
   p00=t00;p01=t01;p11=t11;
   ema=ema===null?b[field]:a*b[field]+(1-a)*ema;
   if(![level,slope,p00,p01,p11,ema].every(finite))return {...base,reason:'numerical-instability',failedAt:b.day,points};
  }
  points.push({day:b.day,status:'ok',level,slope,observed,ema});
 }
 if(level===null)return {...base,reason:'no-observations',points};
 return {status:'ok',params:{qLevel,qSlope,obsVar,emaSpan},points,...flags};
}
module.exports={kalmanLocalTrend,emaSeries};
