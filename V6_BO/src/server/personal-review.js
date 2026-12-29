'use strict';
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {nextDay}=require('./personal-daily-store');
const integrity=require('../core/learning-outcome-integrity');
const audit=require('../core/learning-sample-audit');
const relative=(a,b)=>b>0&&Number.isFinite(a)?Math.round((a/b-1)*1e6)/1e4:null;

// A change in the next session is a review, never a reason for inclusion.
// Only compare the adjacent, independently evaluated, dated snapshot.
function nextReview(book,scan,following){
 const next=nextDay(scan.day);
 const signals=new Map(scan.market.map(r=>[r.code,r]));
 const after=new Map((following?.day===next?following.market:[]).map(r=>[r.code,r]));
 const comparisons=scan.signalCodes.map(code=>{
  const s=signals.get(code),bar=next&&book.stocks.get(code)?.find(b=>b.date===next);
  const later=bar&&after.get(code);
  const updated=later&&later.price===bar.close&&later.name===s.name?later.signal:null;
  return {code,name:s.name,day:scan.day,price:s.price,next,stage:s.signal.stage,
   signalId:s.signal.signalId,category:s.signal.category,learningEligible:false,
   reasons:s.signal.reasons.map(x=>x.label),risks:s.signal.risks,
   score:s.signal.score,strategyVersion:s.signal.strategyVersion,invalidation:s.signal.invalidation,
   nextStage:updated?.stage??null,nextSignalId:updated?.signalId??null,
   newRisks:updated?.risks.filter(x=>!s.signal.risks.includes(x))??[],
   close:bar?.close??null,open:bar?.open??null,changePct:bar?relative(bar.close,s.price):null,
   openGapPct:bar?relative(bar.open,s.price):null};
 });
 return {day:scan.day,next,comparisons,count:scan.count,assessed:scan.assessed,status:scan.status,
  observed:comparisons.filter(x=>x.close!=null).length};
}

// Preserve old evidence verbatim. Never publish legacy aggregate hits as
// verified outcomes, never insert a historical replay into stats.json.
function learningView(file,now=Date.now()){
 let learn;
 try{
  learn=readBoundedJson(file,{maxBytes:64*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});
 }catch(error){
  if(error.code==='ENOENT')return {ok:true,availability:'missing',status:null};
  throw error;
 }
 if(!Array.isArray(learn?.signals))throw Error('学习档案不完整');
 const status=integrity.status(learn.signals,{state:'idle'},now);
 status.quality=audit.summary(learn,now);
 return {ok:true,availability:learn.signals.length?'available':'empty',status};
}
module.exports={nextReview,relative,learningView};
