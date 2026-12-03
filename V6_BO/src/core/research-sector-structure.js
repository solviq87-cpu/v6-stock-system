'use strict';
// D模块 市场结构深化（离线研究）。
// D01 decomposeSectorChange：把板块口径收益变化拆为"原成分价格变化"与
//   "成分增删造成的口径变化"。固定历史成员做对照；新增成分不回填过去。
// D02 herfindahl：市值/成交额权重的 HHI 与有效参与数 1/HHI；只使用真实
//   权重与一致分母，缺失覆盖如实上报。
// D03 indexContribution：真实权重下的成分贡献与未解释残差；等权口径
//   并列展示；指数权重变化不得被解释为实际资金流入（仅注释级约束，
//   任何下游文案须保留该提示）。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const code=x=>typeof x==='string'&&/^[A-Za-z0-9.]{1,16}$/.test(x);
function herfindahl(entries,{weightField='weight'}={}){
 // entries: [{code, weight, covered?}]；covered=false 计入缺失而不进入权重
 if(!Array.isArray(entries)||entries.length<1||entries.length>100000)return {status:'unknown',reason:'invalid-entries'};
 const covered=[],missing=[];
 for(const e of entries){
  if(!e||!code(e.code))return {status:'unknown',reason:'invalid-entries'};
  if(e.covered===false){missing.push(e.code);continue;}
  if(!finite(e[weightField])||e[weightField]<0)return {status:'unknown',reason:'invalid-weight',entry:e.code};
  covered.push(e[weightField]);
 }
 if(!covered.length)return {status:'unknown',reason:'no-covered-weight'};
 const sum=covered.reduce((s,w)=>s+w,0);
 if(sum<=0)return {status:'unknown',reason:'zero-total-weight'};
 const shares=covered.map(w=>w/sum),hhi=shares.reduce((s,x)=>s+x*x,0);
 return {status:'ok',hhi,effectiveN:1/hhi,coveredCount:covered.length,missingCount:missing.length,missing,
  coveragePct:covered.length/(covered.length+missing.length)*100,
  dominantShare:Math.max(...shares),
  note:missing.length?'存在缺失覆盖，HHI 仅代表已覆盖子集':'full-coverage'};
}
function decomposeSectorChange(prevMembers,currMembers,returns){
 // prevMembers/currMembers: [code]；returns: Map/对象 code→期间收益%
 if(!Array.isArray(prevMembers)||!prevMembers.length||!Array.isArray(currMembers)||!currMembers.length)return {status:'unknown',reason:'invalid-members'};
 const get=c=>returns instanceof Map?returns.get(c):returns?.[c];
 for(const c of [...prevMembers,...currMembers])if(!code(c))return {status:'unknown',reason:'invalid-members'};
 const stayed=prevMembers.filter(c=>currMembers.includes(c)),added=currMembers.filter(c=>!prevMembers.includes(c)),removed=prevMembers.filter(c=>!currMembers.includes(c));
 const avg=list=>{const v=list.map(c=>get(c));if(v.some(x=>!finite(x)))return null;return v.length?v.reduce((s,x)=>s+x,0)/v.length:null;};
 const stayedRet=avg(stayed),currRet=avg(currMembers),prevRet=avg(prevMembers);
 if(stayed&&stayed.length&&stayedRet===null)return {status:'unknown',reason:'missing-return-for-stayed-member'};
 return {
  status:stayedRet===null||currRet===null||prevRet===null?'unknown':'ok',
  reason:stayedRet===null?'missing-return':null,
  counts:{prev:prevMembers.length,curr:currMembers.length,stayed:stayed.length,added:added.length,removed:removed.length},
  added,removed,
  // 固定成员口径（可复盘）与当前口径（含增删）分开
  fixedMembershipReturnPct:stayedRet,currentBasketReturnPct:currRet,prevBasketReturnPct:prevRet,
  membershipEffectPct:stayedRet!==null&&currRet!==null?currRet-stayedRet:null,
  note:added.length?'新增成分不回填过去排名；板块历史缺原始成员时不得宣称完整复盘':'membership-stable'
 };
}
function indexContribution(constituents,indexReturnPct){
 // constituents: [{code, weight(占指数比例0-1), returnPct}]
 if(!Array.isArray(constituents)||!constituents.length||constituents.length>10000||!finite(indexReturnPct))return {status:'unknown',reason:'invalid-input'};
 for(const c of constituents)if(!c||!code(c.code)||!finite(c.weight)||c.weight<0||c.weight>1||!finite(c.returnPct))return {status:'unknown',reason:'invalid-input'};
 const totalWeight=constituents.reduce((s,c)=>s+c.weight,0);
 if(totalWeight>1.000001)return {status:'unknown',reason:'weights-exceed-index'};
 const contributions=constituents.map(c=>({code:c.code,contributionPct:c.weight*c.returnPct})).sort((a,b)=>Math.abs(b.contributionPct)-Math.abs(a.contributionPct));
 const explained=contributions.reduce((s,c)=>s+c.contributionPct,0);
 const equalWeighted=constituents.reduce((s,c)=>s+c.returnPct,0)/constituents.length;
 return {status:'ok',indexReturnPct,explainedPct:explained,residualPct:indexReturnPct-explained,
  weightCoveragePct:totalWeight*100,equalWeightedReturnPct:equalWeighted,top:contributions.slice(0,5),
  note:'指数权重变化不等于实际资金流入；等权口径与真实指数收益分列'};
}
module.exports={herfindahl,decomposeSectorChange,indexContribution};
