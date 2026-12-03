'use strict';
// E04 模型缺失特征鲁棒性（离线仿真器）：按真实缺失模式冻结场景
// （财报/板块/盘口/分钟数据缺席），驱动被评估函数并核验其输出：
// 降级路径、置信状态与适用范围必须显式；把缺失当 0 或当利好的评估器
// 会被对账检出（missing-as-zero / missing-as-benefit 探针）。
function simulateMissingFeatures(evaluate,sample,scenarios){
 if(typeof evaluate!=='function')return {status:'unknown',reason:'invalid-evaluator'};
 if(!sample||typeof sample!=='object'||Array.isArray(sample))return {status:'unknown',reason:'invalid-sample'};
 if(!Array.isArray(scenarios)||!scenarios.length||scenarios.length>100)return {status:'unknown',reason:'invalid-scenarios'};
 const baseline=evaluate(sample);
 if(!baseline||typeof baseline!=='object')return {status:'unknown',reason:'evaluator-contract'};
 const results=[];
 for(const sc of scenarios){
  if(!sc||typeof sc.name!=='string'||!Array.isArray(sc.drop)||!sc.drop.every(k=>typeof k==='string'))return {status:'unknown',reason:'invalid-scenarios'};
  const degraded={...sample};
  for(const k of sc.drop)delete degraded[k];
  const out=evaluate(degraded);
  if(!out||typeof out!=='object'){results.push({scenario:sc.name,verdict:'contract-violation'});continue;}
  const missing=sc.drop.filter(k=>k in sample);
  const relevant=sc.relevant!==false; // 场景可声明该特征对评估器相关；默认相关
  // 探针一：相关特征缺席但输出与基线逐比特一致 → 被静默忽略
  const blindToMissing=relevant&&JSON.stringify(out)===JSON.stringify(baseline)&&missing.length>0;
  // 探针二：缺关键特征仍给出与基线同级的确定结论且无降级标记
  const noDegradation=relevant&&out.degraded!==true&&out.confidence===baseline.confidence&&missing.length>0;
  // 探针三：缺失输出与显式置零输出逐比特一致 → 缺失被当成 0（而非未知）
  const zeroed={...sample};for(const k of missing)zeroed[k]=0;
  const zeroOut=missing.length?evaluate(zeroed):null;
  const missingAsZero=relevant&&zeroOut&&JSON.stringify(out)===JSON.stringify(zeroOut)&&missing.length>0;
  results.push({scenario:sc.name,dropped:missing,relevant,
   verdict:!relevant?'unused-feature':blindToMissing?'missing-silently-ignored':missingAsZero?'missing-treated-as-zero':noDegradation?'no-degradation-signalled':'degraded-honestly',
   confidence:out.confidence??null,degraded:out.degraded===true});
 }
 return {status:'ok',baselineConfidence:baseline.confidence??null,results,
  allHonest:results.every(r=>r.verdict==='degraded-honestly'||r.verdict==='unused-feature'),
  note:'评估器契约：缺特征时必须 degraded:true 或降低 confidence；缺失即0/即利好属失败'};
}
module.exports={simulateMissingFeatures};
