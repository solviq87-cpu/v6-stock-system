'use strict';
// E05 非线性与交互贡献研究（离线）：单因子与双因子乘积项在同一训练/
// 测试划分上的增量对照。交互项只能由训练期增益选择，选中后才能在
// 最终测试集评估一次；禁止对测试集做事后筛选（选中集合与评估指纹
// 一并输出供审计）。F03 事件前趋势反证附于本模块下方。
const {spearman}=require('./factor-redundancy');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function interactionGainStudy(rows,{factorA,factorB,targetKey='returnPct',trainRatio=0.6,minTrain=30}={}){
 // rows: [{[factorA]:n,[factorB]:n,[targetKey]:n, day}] 升序
 const fail=reason=>({status:'unknown',reason});
 if(!Array.isArray(rows)||rows.length<50||rows.length>500000)return fail('invalid-rows');
 if(typeof factorA!=='string'||typeof factorB!=='string'||factorA===factorB)return fail('invalid-factors');
 for(const r of rows)if(!r||!finite(r[factorA])||!finite(r[factorB])||!finite(r[targetKey]))return fail('invalid-rows');
 if(!finite(trainRatio)||trainRatio<0.3||trainRatio>0.8)return fail('invalid-train-ratio');
 const split=Math.floor(rows.length*trainRatio);
 if(split<minTrain||rows.length-split<minTrain)return fail('insufficient-split');
 const train=rows.slice(0,split),test=rows.slice(split);
 const ic=(rs,score)=>{const s=rs.map(score),t=rs.map(r=>r[targetKey]);const v=spearman(s,t);return finite(v)?v:null;};
 const singleA=ic(train,r=>r[factorA]),singleB=ic(train,r=>r[factorB]);
 if(singleA===null||singleB===null)return fail('constant-feature-in-train');
 const interTrain=ic(train,r=>r[factorA]*r[factorB]);
 if(interTrain===null)return fail('constant-interaction-in-train');
 // 选择只看训练期：交互须以 >0.01 |IC| 同时优于两个单因子才入选
 const selected=Math.abs(interTrain)>Math.max(Math.abs(singleA),Math.abs(singleB))+0.01;
 // 测试期只评估一次（选中与否都如实报告，但仅选中项声称增量）
 const result={status:'ok',split:{train:train.length,test:test.length},
  train:{singleA,singleB,interaction:interTrain},selected,
  test:{singleA:ic(test,r=>r[factorA]),singleB:ic(test,r=>r[factorB]),interaction:ic(test,r=>r[factorA]*r[factorB])},
  selectionRule:'train-only: interaction must beat both singles by >0.01 |IC| on training window',
  note:selected?'训练期入选，测试期一次性评估':'训练期未入选，测试值仅供记录不构成事后筛选证据'};
 return result;
}
// F03 事件前趋势反证：事件前窗口均值收益的 t 统计量；有显著前趋势时
// 只能描述相关表现，不能给确定因果结论。提供匹配市场序列时输出超额口径。
function preEventTrendCheck(returnsBeforeEvent,{marketReturns=null}={}){
 if(!Array.isArray(returnsBeforeEvent)||returnsBeforeEvent.length<8||returnsBeforeEvent.length>100000||!returnsBeforeEvent.every(finite))return {status:'unknown',reason:'invalid-series'};
 const n=returnsBeforeEvent.length,m=returnsBeforeEvent.reduce((s,v)=>s+v,0)/n;
 const sd=Math.sqrt(returnsBeforeEvent.reduce((s,v)=>s+(v-m)**2,0)/(n-1)),se=sd/Math.sqrt(n);
 const t=se>0?m/se:null;
 let excess=null;
 if(marketReturns!==null){
  if(!Array.isArray(marketReturns)||marketReturns.length!==n||!marketReturns.every(finite))return {status:'unknown',reason:'invalid-market'};
  const diff=returnsBeforeEvent.map((r,i)=>r-marketReturns[i]),dm=diff.reduce((s,v)=>s+v,0)/n;
  const dsd=Math.sqrt(diff.reduce((s,v)=>s+(v-dm)**2,0)/(n-1)),dse=dsd/Math.sqrt(n);
  excess={meanExcess:dm,t:dse>0?dm/dse:null};
 }
 const significant=t!==null&&Math.abs(t)>2;
 const excessSignificant=excess&&excess.t!==null&&Math.abs(excess.t)>2;
 return {status:'ok',n,meanReturn:m,tStat:t,excess,
  verdict:significant||excessSignificant?'pre-existing-trend':'no-evidence-of-pre-trend',
  conclusionLimit:significant||excessSignificant
   ?'事件前已存在显著走势/超额：只能描述相关表现，无法排除提前泄露或预期反映，不给确定因果结论'
   :'未发现事件前显著趋势；这只是必要条件而非因果证明'};
}
module.exports={interactionGainStudy,preEventTrendCheck};
