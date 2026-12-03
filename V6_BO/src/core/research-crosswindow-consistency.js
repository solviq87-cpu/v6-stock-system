'use strict';
// E06: only explicitly identical cumulative-touch events are nested. Terminal
// returns/states at different horizons are different events, even under one ID.
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false});
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const text=x=>typeof x==='string'&&x.length>0&&x.length<=240&&!/[\x00-\x1f]/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const semantics=new Set(['cumulative-touch','terminal-return','terminal-state']);
const threshold=x=>x===null||typeof x==='number'&&Number.isFinite(x)||text(x);
function checkNestedPredictions(predictions){
 const unknown=reason=>({status:'unknown',reason,checkedPairs:0,violations:[],unassessed:[],...flags});
 if(!Array.isArray(predictions)||predictions.length<2||predictions.length>10000)return unknown('invalid-predictions');
 for(const p of predictions){
  if(!p||!text(p.eventId)||!day(p.signalDay)||!day(p.labelEndDay)||p.labelEndDay<p.signalDay||
   typeof p.probability!=='number'||!Number.isFinite(p.probability)||p.probability<0||p.probability>1||!text(p.definition))return unknown('invalid-predictions');
 }
 const groups=new Map(),batches=new Map(),unassessed=[],violations=[];let checkedPairs=0;
 for(let index=0;index<predictions.length;index++){
  const p=predictions[index];
  if(!semantics.has(p.eventSemantics)){unassessed.push({index,eventId:p.eventId,reason:'event-semantics-unconfirmed'});continue;}
  if(!/^\d{6}$/.test(p.symbol||'')||!time(p.inputKnownAt)||!day(p.observationStartDay)||
   p.observationStartDay<p.signalDay||p.observationStartDay>p.labelEndDay||
   !Object.hasOwn(p,'threshold')||!threshold(p.threshold)){
   unassessed.push({index,eventId:p.eventId,reason:'comparison-context-unconfirmed'});continue;
  }
  if(new Date(p.inputKnownAt+28800000).toISOString().slice(0,10)>p.signalDay)return unknown('input-known-after-signal-day');
  const batchKey=JSON.stringify([p.eventId,p.symbol,p.signalDay,p.inputKnownAt,p.eventSemantics]);
  if(!batches.has(batchKey))batches.set(batchKey,{eventId:p.eventId,definitions:new Set()});
  batches.get(batchKey).definitions.add(p.definition);
  const key=JSON.stringify([batchKey,p.definition,p.threshold,p.observationStartDay]);
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);
 }
 for(const {eventId,definitions} of batches.values())if(definitions.size>1)
  violations.push({eventId,kind:'definition-drift',note:'同一预测批次的事件ID定义不一致；不据此计算概率单调性。'});
 for(const list of groups.values()){
  const first=list[0],byEnd=new Map();
  for(const p of list){
   if(!byEnd.has(p.labelEndDay))byEnd.set(p.labelEndDay,{probability:p.probability,conflict:false});
   else if(byEnd.get(p.labelEndDay).probability!==p.probability)byEnd.get(p.labelEndDay).conflict=true;
  }
  for(const [end,entry] of byEnd)if(entry.conflict)violations.push({eventId:first.eventId,symbol:first.symbol,kind:'duplicate-horizon-conflict',day:end});
  if(first.eventSemantics!=='cumulative-touch'){
   unassessed.push({eventId:first.eventId,symbol:first.symbol,reason:'terminal-events-are-not-nested',horizons:byEnd.size});continue;
  }
  const sorted=[...byEnd].filter(([,v])=>!v.conflict).sort((a,b)=>a[0].localeCompare(b[0]));
  for(let i=1;i<sorted.length;i++){
   checkedPairs++;
   if(sorted[i][1].probability<sorted[i-1][1].probability-1e-12)
    violations.push({eventId:first.eventId,symbol:first.symbol,kind:'nested-monotonicity',
     shorter:{day:sorted[i-1][0],p:sorted[i-1][1].probability},longer:{day:sorted[i][0],p:sorted[i][1].probability}});
  }
 }
 return {status:groups.size?'ok':'unknown',...(groups.size?{}:{reason:'comparison-not-certified'}),
  events:new Set(predictions.map(p=>p.eventId)).size,groups:groups.size,checkedPairs,violations,unassessed,
  contextFields:['eventId','symbol','signalDay','inputKnownAt','eventSemantics','definition','threshold','observationStartDay'],
  note:'只有明确相同累计触达事件比较嵌套概率；终点事件不强约束，缺语义不猜测，分数不平均。',...flags};
}
module.exports={checkNestedPredictions};
