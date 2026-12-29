'use strict';
// f70ee237 server.js scanDayReader, scanZtPre, scanTrendUniverse. Share
// one validated series between the two original ranking loops.
const A=require('../../analysis'),LA=require('../../learnall'),ZP=require('../../ztpre');
const {dailyProviderRowsValid,dailySecurityIdentity,createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {levelWindow}=require('../core/decision-market-input');
const {projectResearchSnapshot,reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');
const {sectorOfStock}=require('./auction-common');
const {tradeDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {conflictsWithObservation}=require('../server/personal-risk');
function settledSeries(k,code,day,now,settled){
 const rows=k?.rows,last=rows?.at(-1);
 if(!k||
    k.src!=null&&k.source!=null&&k.src!==k.source||
    k.sourceAt!=null&&(!Number.isSafeInteger(k.sourceAt)||k.sourceAt>k.receivedAt||aShareCalendarDate(k.sourceAt)!==day)||
    k.sourceTimestamp!=null&&k.sourceTimestamp!==k.sourceAt||
    !['shares','lots'].includes(k.volumeUnit)||k.volumeUnit==='lots'&&k.sharesPerLot!==100||
    k.amountUnit!=null&&k.amountUnit!=='CNY'||!Array.isArray(rows)||!Number.isFinite(last?.pct)||!last.volume||last.date!==day||!tradeDay(day)||
    dailySecurityIdentity(k,code)!=='matched'||rows.some(r=>r.code!=null&&r.code!==code||r.symbol!=null&&r.symbol!==code)||
    !dailyProviderRowsValid(rows,now)||settled(k).length!==rows.length||
    conflictsWithObservation(k)||conflictsWithObservation(last)||!Number.isSafeInteger(k.receivedAt)||k.receivedAt>now)return null;
 const w=levelWindow([k,...rows],code,k.receivedAt,now);
 if(!w||w.validUntil<=now)return null;
 const researchEvidence=projectResearchSnapshot(k,last,day,now);
 if(!reviewRecommendationEvidence({code,price:last.close,researchEvidence},{purpose:'dated-observation',now}).canObserve)return null;
 return {researchEvidence,validUntil:w.validUntil,sourceAt:k.sourceAt??null,priceBasis:k.priceBasis??k.adjust??null};
}
function trend(S,row,k,db){
 const {code,name,price}=row,{rows}=k;
 const cap=S.quotes?.get(code)?.floatCap??k.floatCap;
 if(!Number.isFinite(cap)||cap<=0)return null;
 const hg=A.trendHygiene(rows,price,cap);
 if(hg.capOk===false||A.trendVerdict(hg,'强势').jumpy)return false;
 const f=LA.extractFeatures(rows,rows.length-1,{limitPct:A.limitPctOf(code,name),code,name});
 if(!f)return null;
 const z=LA.predictML(f,db,'zt'),u=LA.predictML(f,db,'up3');
 const valid=p=>Number.isFinite(p?.p)&&p.p>=0&&p.p<=1&&Number.isFinite(p.base)&&p.base>0&&p.base<=1;
 if(!valid(z)&&!valid(u))return null;
 const zt=valid(z)?z.p*100:null,bz=valid(z)?z.base*100:null;
 const why=((valid(z)?z:u).rules||[]).slice(0,2).map(r=>'【'+r.txt+'】历史'+r.n+'例→'+r.rate+'%').join('、');
 return {...row,ztP:zt===null?null:+zt.toFixed(1),upP:valid(u)?+(u.p*100).toFixed(1):null,
   baseZt:bz===null?null:+bz.toFixed(1),capYi:hg.capYi,amp20:hg.amp20,
   lift:zt===null?null:+(zt-bz).toFixed(1),why,maBull:f.maBull,ma20slope:f.ma20slope,dd60:f.dd60,runUp:f.runUp,zt60:f.zt60};
}
function precursor(S,row,k,db,now){
 const f=ZP.extract(k.rows,k.rows.length-1);
 if(!f)return null;
 const p=ZP.predict(f,db);
 if(!p||![p.p,p.base,p.lift].every(Number.isFinite)||p.p<0||p.p>100||p.base<=0||p.base>100)return null;
 const sector=sectorOfStock(row,S,now);
 return {...row,sector,secZT:S.ztBySector?.[sector]?.length??null,ztP:p.p,base:p.base,lift:p.lift,
  why:ZP.whyText(p,f),feat:f.txt,run:f.run,sum5:+f.sum5.toFixed(1),volR:+f.volR.toFixed(2),
  dd20:+f.dd20.toFixed(1),cons:!!f.cons,brk:!!f.brk,amp:+f.amp.toFixed(1)};
}
function dailyModels(S,now){
 const settled=createSettledDailyResearchFilter(now),seen=new Map();
 function run(db,min,limit,score){
  if(!db?.n||!Number.isSafeInteger(db.updatedAt)||db.updatedAt>now||aShareCalendarDate(db.updatedAt)>S.day)
   return {items:[],status:'unavailable',missing:[min+' 根已结算日线和同期原模型库']};
  const items=[];let unjudged=0,validUntil=Infinity;
  for(const [code,k] of S.klines){
   if(!seen.has(code))seen.set(code,settledSeries(k,code,S.day,now,settled));
   const receipt=seen.get(code);
   if(!receipt||!k.name||k.rows.length<min){unjudged++;continue;}
   validUntil=Math.min(validUntil,receipt.validUntil??Infinity);
   const {rows,name}=k,t=rows.at(-1);
   if(A.isJunkName(name)||t.close<2||A.isNearLimitUp(code,name,t.pct,0.5))continue;
   const lb=A.limitUpStreak(rows,rows.length-1,code,name,0.5,1);
   if(lb>=4)continue;
   const r=score(S,{code,name,price:t.close,pct:+t.pct.toFixed(2),lb,...receipt},k,db,now);
   if(r===null)unjudged++;
   else if(r)items.push(r);
  }
  items.sort((a,b)=>a.lift==null?(b.lift==null?0:1):b.lift==null?-1:(b.lift-a.lift)||(b.ztP-a.ztP));
  const pending=unjudged||!S.klines.size||!S.dailyCoverageComplete;
  return {status:pending?items.length?'partial':'insufficient':'complete',items:items.slice(0,limit),total:items.length,
   unjudged,validUntil,missing:pending?['结算凭证、流通市值或全市场日线覆盖未核齐']:[]};
 }
 return {scan:run(S.model,25,30,trend),ztpre:run(S.ztModel,40,20,precursor)};
}
module.exports={dailyModels,settledSeries};
