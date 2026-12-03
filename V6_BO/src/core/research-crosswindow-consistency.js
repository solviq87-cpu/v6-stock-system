'use strict';
// E06 跨窗口预测一致性（离线研究）：当日/次日/多日的预测目标定义、
// 标签终点与输入时间必须显式；对相同事件的嵌套概率做一致性验证——
// 若窗口 A 完全嵌套于窗口 B 且事件定义相同，则 P(A) ≤ P(B) 是逻辑
// 要求；不同事件之间不强行约束单调性，多窗口分数绝不直接平均。
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function checkNestedPredictions(predictions){
 // predictions: [{eventId, signalDay, labelEndDay, probability, definition}]
 // 同一 eventId 的预测共享事件定义；labelEndDay 更晚且定义相同 → 概率
 // 不得更小（在更长时间内发生的概率不低于更短窗口）。
 if(!Array.isArray(predictions)||predictions.length<2||predictions.length>10000)return {status:'unknown',reason:'invalid-predictions'};
 for(const p of predictions){
  if(!p||typeof p.eventId!=='string'||!p.eventId||!day(p.signalDay)||!day(p.labelEndDay)||p.labelEndDay<=p.signalDay||
     typeof p.probability!=='number'||!Number.isFinite(p.probability)||p.probability<0||p.probability>1||
     typeof p.definition!=='string'||!p.definition)return {status:'unknown',reason:'invalid-predictions'};
 }
 const byEvent=new Map();
 for(const p of predictions){if(!byEvent.has(p.eventId))byEvent.set(p.eventId,[]);byEvent.get(p.eventId).push(p);}
 const violations=[],checked=[];
 for(const [eventId,list] of byEvent){
  const defs=new Set(list.map(p=>p.definition));
  if(defs.size>1){violations.push({eventId,kind:'definition-drift',note:'同一事件的窗口间定义不一致，不可比'});continue;}
  const sorted=[...list].sort((a,b)=>a.labelEndDay<b.labelEndDay?-1:1);
  for(let i=1;i<sorted.length;i++){
   checked.push({eventId,shorter:sorted[i-1].labelEndDay,longer:sorted[i].labelEndDay});
   if(sorted[i].probability<sorted[i-1].probability-1e-12)violations.push({eventId,kind:'nested-monotonicity',shorter:{day:sorted[i-1].labelEndDay,p:sorted[i-1].probability},longer:{day:sorted[i].labelEndDay,p:sorted[i].probability}});
  }
 }
 return {status:'ok',events:byEvent.size,checkedPairs:checked.length,violations,
  note:'仅约束同一事件同一定义的嵌套窗口；不同事件/不同定义不做单调性强约束，多窗口分数不平均'};
}
module.exports={checkNestedPredictions};
