'use strict';
// I01 事实/计算/推断三层输出契约（离线验证器）。
// 每条重大判断必须绑定证据 ID 与可知时间；facts 需 evidenceId 且
// knownAt<=asOf；computations 需可复现的输入引用；inferences 必须显式
// 标注假设；unknowns 如实列出缺口。缺证时允许整体拒答（status=refused），
// 绝不生成不存在的股票价格或公告。语言流畅不构成数值准确的证据（I02
// 的逐字段程序认证在消费侧另行执行）。
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const dense=x=>Array.isArray(x)&&Array.from({length:x.length},(_,i)=>Object.hasOwn(x,i)).every(Boolean);
function validateResearchOutput(output,{asOf}={}){
 const fail=reason=>({status:'refused',reason});
 if(!output||typeof output!=='object'||Array.isArray(output)||!time(asOf))return fail('invalid-output');
 const {facts=[],computations=[],inferences=[],unknowns=[]}=output;
 if(![facts,computations,inferences,unknowns].every(Array.isArray))return fail('invalid-sections');
 if(facts.length+computations.length+inferences.length+unknowns.length>10000)return fail('budget');
 if(![facts,computations,inferences,unknowns].every(dense))return fail('invalid-sections');
 for(const f of facts){
  if(!f||typeof f.statement!=='string'||!f.statement.trim()||f.statement.length>2000)return fail('fact-statement-invalid');
  if(!id(f.evidenceId))return fail('fact-missing-evidence');
  if(!time(f.knownAt))return fail('fact-missing-knowntime');
  if(f.knownAt>asOf)return fail('fact-from-future'); // 未来证据
 }
 for(const c of computations){
  if(!c||typeof c.statement!=='string'||!c.statement.trim()||c.statement.length>2000)return fail('computation-statement-invalid');
  if(!Array.isArray(c.inputEvidenceIds)||!c.inputEvidenceIds.length||c.inputEvidenceIds.length>10000||!dense(c.inputEvidenceIds)||!c.inputEvidenceIds.every(id))return fail('computation-missing-inputs');
  if(typeof c.method!=='string'||!/^[A-Za-z0-9_.:-]{1,64}$/.test(c.method))return fail('computation-method-invalid'); // 版本化方法代号
 }
 for(const i of inferences){
  if(!i||typeof i.statement!=='string'||!i.statement.trim()||i.statement.length>2000)return fail('inference-statement-invalid');
  if(!Array.isArray(i.assumptions)||!i.assumptions.length||i.assumptions.length>10000||!dense(i.assumptions)||!i.assumptions.every(a=>typeof a==='string'&&a.trim()&&a.length<=500))return fail('inference-missing-assumptions');
  if(!Array.isArray(i.basedOnEvidenceIds)||!i.basedOnEvidenceIds.length||i.basedOnEvidenceIds.length>10000||!dense(i.basedOnEvidenceIds)||!i.basedOnEvidenceIds.every(id))return fail('inference-basis-invalid');
 }
 for(const u of unknowns)if(typeof u!=='string'||!u.trim()||u.length>500)return fail('unknown-entry-invalid');
 return {status:'ok',counts:{facts:facts.length,computations:computations.length,inferences:inferences.length,unknowns:unknowns.length},
  refused:false};
}
module.exports={validateResearchOutput};
