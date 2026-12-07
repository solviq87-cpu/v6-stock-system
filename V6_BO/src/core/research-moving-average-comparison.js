'use strict';
// Original S2-A01 / original41 D01, deliberately separate from S4-A01 RSRS.
// Compose the existing first-observation EMA; never replace approved indicators.
const {ema,sma}=require('../strategy/historical-indicators');
const {createHash}=require('node:crypto');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const names=['sma','ema','dema','tema'];
const flags={researchOnly:true,canTrade:false,canNotify:false,canTrain:false,autoPromotion:false,rankingAuthorized:false};
const formulaVersion='fayo-s2-a01-first-observation-v1';
const formulas={sma:'mean of the last period observations',ema:'alpha*x+(1-alpha)*previous; alpha=2/(period+1)',
 dema:'2*EMA1-EMA2',tema:'3*EMA1-3*EMA2+EMA3'};
const warmupFor=period=>({sma:period,ema:period,dema:2*period-1,tema:3*period-2});
function movingAverageSeries(values,{period=20}={}){
 const invalid=reason=>({status:'unknown',reason,points:[],...flags});
 if(!Number.isSafeInteger(period)||period<1||period>500)return invalid('invalid-period');
 if(!Array.isArray(values)||values.length>6000)return invalid('invalid-values');
 for(let i=0;i<values.length;i++)if(!Object.hasOwn(values,i)||!(values[i]===null||finite(values[i])))return invalid('invalid-values');
 const warmup=warmupFor(period),counts=[];let count=0;
 for(const value of values)counts.push(count=value===null?0:count+1);
 // A masked stage cannot seed the next one before its own contiguous warmup.
 // Period 1 is the exact identity, avoiding needless 2*x or 3*x overflow.
 const first=period===1?values.slice():ema(values,period);
 const firstReady=first.map((v,i)=>counts[i]>=period&&finite(v)?v:null);
 const second=period===1?values.slice():ema(firstReady,period);
 const secondReady=second.map((v,i)=>counts[i]>=warmup.dema&&finite(v)?v:null);
 const third=period===1?values.slice():ema(secondReady,period);
 const simple=period===1?values.slice():sma(values,period);
 const points=values.map((value,i)=>{
  const a=first[i],b=second[i],c=third[i];
  // Algebraically identical differences avoid gratuitous multiplication of a
  // large shared level. Unrepresentable native stages/results remain unknown.
  const raw={sma:simple[i],ema:a,
   dema:period===1?value:finite(a)&&finite(b)?a+(a-b):null,
   tema:period===1?value:[a,b,c].every(finite)?a+2*(a-b)+(c-b):null};
  const result={},unavailable={};
  for(const name of names){
   const reason=value===null?'missing-observation':counts[i]<warmup[name]?'contiguous-warmup':!finite(raw[name])?'numerical-instability':null;
   result[name]=reason?null:raw[name];if(reason)unavailable[name]=reason;
  }
  const reasons=Object.values(unavailable);
  return {index:i,consecutiveObservations:counts[i],status:reasons.some(r=>r!=='contiguous-warmup')?'unknown':reasons.length?'warmup':'ok',values:result,unavailable};
 });
 return {status:points.at(-1)?.status||'unknown',reason:points.length?null:'no-observations',period,warmup,points,...flags};
}
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
// The existing research archive also carries separate clocks for the price,
// trading state and company action; evidenceBars preserves those source fields.
const clocks=['availableAt','knownAt','receivedAt','recordedAt','firstKnownAt','revisedAt',
 'priceKnownAt','statusKnownAt','corporateActionKnownAt'];
function declarationIssue(bar){
 // Honor explicit rejection formats used by the existing archive consumers.
 // Synthetic fixtures are allowed for arithmetic, never real-source admission.
 if(['quality','feed','provenance'].some(k=>Object.hasOwn(bar,k)&&
  (!bar[k]||typeof bar[k]!=='object'||Array.isArray(bar[k]))))return 'invalid-source-metadata';
 const rejected=['retracted','withdrawn','revoked','invalidated','superseded','sourceConflict','quoteSourceConflict','conflict','expired'];
 const negative=x=>typeof x==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|conflict(?:ing)?|expired|unavailable|unknown)$/i.test(x.trim());
 for(const entry of [bar,bar.quality,bar.feed,bar.provenance]){
  if(!entry||typeof entry!=='object'||Array.isArray(entry))continue;
  const finality=['complete','final','closed','isClosed'].filter(k=>Object.hasOwn(entry,k));
  if(finality.some(k=>entry[k]===false))return 'incomplete-bar';
  if(finality.some(k=>entry[k]!==true))return 'invalid-complete-state';
  if(rejected.some(k=>Object.hasOwn(entry,k)&&entry[k]!==false)||
   ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt'].some(k=>entry[k]!=null)||
   ['status','evidenceStatus','quoteStatus','mode'].some(k=>negative(entry[k]))||
   Object.hasOwn(entry,'usable')&&entry.usable!==true)return 'source-declared-unavailable';
 }
 return null;
}
function meanFinite(values){
 if(!values.length||!values.every(finite))return null;
 let mean=0;for(let i=0;i<values.length;i++)mean=mean*(i/(i+1))+values[i]/(i+1);
 return finite(mean)?mean:null;
}
function movingAverageComparison(bars,{period=20,asOf,priceBasis,source='unknown',symbol=null,sampleSet='unknown',includePoints=true}={}){
 source=typeof source==='string'&&source.length<=160?source:'unknown';
 const base={schemaVersion:1,originalTaskId:'S2-A01',original41Id:'D01',mode:'moving-average-descriptive-research',formulaVersion,
  formulas:{...formulas},asOf:Number.isSafeInteger(asOf)?asOf:null,period:Number.isSafeInteger(period)?period:null,source,symbol,priceBasis:priceBasis??null,
  samplePurpose:sampleSet==='test'||/synthetic|fixture|simulated|mock|demo/i.test(source)?'synthetic-arithmetic':'source-observation-unverified',
  pointInTimeCertified:false,calendarCoverageCertified:false,candidateDisposition:'research-not-promoted',independentContribution:'not-established',...flags,
  convention:{seed:'Each EMA starts at its own first available observation; later stages start after the preceding stage warmup.',
   warmup:'Minimum contiguous observations only; not seed convergence or a statistical adequacy guarantee.',
   missing:'A missing, suspended, incomplete, mixed-basis or unavailable observation resets every stage; no forward fill.',
   upstream:'TA-Lib S02 pinned source documents the formulas, SMA-seed default and first-bar variant. No library equivalence is claimed or tested.'},
  limitations:['同一可用日期交集仅比较价格跟踪误差、相邻变化与局部超调，不是收益、预测或噪声真值。',
   '输入日期不证明完整交易日历；没有记录的停牌或公司行为不能由本模块识别。',
   '只保留所给序列的描述性结果；真实独立样本外贡献未证，不替换现有均线或四策略。']};
 const detail=includePoints===false?'summary-only':'full-series';
 const unknown=reason=>({...base,status:'unknown',reason,seriesDetail:detail,...(includePoints===false?{}:{points:[]}),current:null,comparison:null});
 if(!Number.isSafeInteger(period)||period<1||period>500)return unknown('invalid-period');
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>8e15||!['unadjusted','qfq','hfq'].includes(priceBasis))return unknown('missing-cutoff-or-price-basis');
 if(!Array.isArray(bars)||bars.length>6000)return unknown('invalid-bars');
 const observed=[];let previous='';
 for(let i=0;i<bars.length;i++){
  const bar=bars[i];
  if(!Object.hasOwn(bars,i)||!bar||!validDay(bar.date)||bar.date<=previous)return unknown('invalid-ordered-dates');
  previous=bar.date;
  if(Date.parse(bar.date+'T15:00:00+08:00')>asOf)continue;
  const supplied=clocks.filter(key=>Object.hasOwn(bar,key)).map(key=>bar[key]);
  const validClocks=supplied.every(t=>Number.isSafeInteger(t)&&t>0&&t<=8e15);
  const knownAt=supplied.length&&validClocks?Math.max(...supplied):null;
  const declaredIssue=declarationIssue(bar);
  let issue=null;
  if(!validClocks)issue='invalid-availability-time';
  else if(knownAt!==null&&knownAt>asOf)issue='not-known-by-cutoff';
  else if(declaredIssue)issue=declaredIssue;
  else if(Object.hasOwn(bar,'volume')&&(!finite(bar.volume)||bar.volume<0))issue='invalid-volume';
  else if(['suspended','tradable'].some(k=>Object.hasOwn(bar,k)&&typeof bar[k]!=='boolean'))issue='unknown-trading-state';
  else if(bar.suspended===true||bar.tradable===false||bar.volume===0||bar.tradingStatus==='停牌')issue='suspended-or-no-trading';
  // The original ledger uses a cash-and-shares object, not a boolean. Any
  // explicitly supplied state other than false is a reset, never an inferred
  // entitlement or adjusted-price continuation (including unknown metadata).
  else if(['adjustmentEvent','corporateAction'].some(k=>Object.hasOwn(bar,k)&&bar[k]!==false)||
   bar.priceBasis!==undefined&&bar.priceBasis!==priceBasis)issue='price-basis-or-corporate-action';
  else if(bar.close===null||bar.close===undefined)issue='missing-close';
  else if(!finite(bar.close)||bar.close<=0)issue='invalid-close';
  observed.push({date:bar.date,knownAt,close:issue?null:bar.close,issue});
 }
 const values=observed.map(b=>b.close),series=movingAverageSeries(values,{period});
 const points=observed.map((row,i)=>({...row,...series.points[i]}));
 const common=points.filter(p=>p.status==='ok');
 const adjacent=common.filter(p=>p.index>0&&points[p.index-1].status==='ok');
 const metrics=Object.fromEntries(names.map(name=>{
  const errors=common.map(p=>Math.abs(p.values[name]-p.close));
  const steps=adjacent.map(p=>Math.abs(p.values[name]-points[p.index-1].values[name]));
  const excess=common.map(p=>{
   const window=values.slice(p.index-period+1,p.index+1),low=Math.min(...window),high=Math.max(...window);
   return Math.max(0,p.values[name]-high,low-p.values[name]);
  });
  return [name,{meanAbsoluteTrackingError:meanFinite(errors),meanAbsoluteStep:meanFinite(steps),
   maximumTrailingEnvelopeExcess:excess.length&&excess.every(finite)?Math.max(...excess):null}];
 }));
 const current=points.at(-1)||null;
 const comparison={status:common.length?'descriptive-only':'unknown',reason:common.length?null:'no-common-mature-observations',
  commonObservations:common.length,adjacentPairs:adjacent.length,from:common[0]?.date??null,to:common.at(-1)?.date??null,
  unit:'same input price units',commonDateFingerprint:createHash('sha256').update(JSON.stringify(common.map(p=>p.date))).digest('hex'),
  inputMeanAbsoluteStep:meanFinite(adjacent.map(p=>Math.abs(p.close-points[p.index-1].close))),metrics,
  metricPolicy:'All four methods use the identical mature-date intersection; differences never bridge gaps. A null metric is unavailable, not zero.'};
 return {...base,status:current?.status==='ok'?'descriptive-only':current?.status||'unknown',
  reason:current?current.issue||Object.values(current.unavailable)[0]||null:'no-closed-observations-by-cutoff',
  warmup:series.warmup,inputFingerprint:createHash('sha256').update(JSON.stringify({period,priceBasis,source,symbol,observed})).digest('hex'),
  observationCount:observed.length,availabilityClocksProvidedForEveryBar:observed.length>0&&observed.every(p=>p.knownAt!==null),
  gaps:Object.fromEntries([...new Set(observed.map(p=>p.issue).filter(Boolean))].map(issue=>[issue,observed.filter(p=>p.issue===issue).length])),
  seriesDetail:detail,...(includePoints===false?{}:{points}),current,comparison};
}
module.exports={movingAverageSeries,movingAverageComparison};
