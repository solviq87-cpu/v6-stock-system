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
const average=values=>{
 if(!values.length||values.some(x=>!finite(x)))return null;
 const value=values.reduce((sum,x)=>sum+x/values.length,0);
 return finite(value)?value:null;
};
function herfindahl(entries,{weightField='weight'}={}){
 // entries: [{code, weight, covered?}]；covered=false 计入缺失而不进入权重
 if(!Array.isArray(entries)||entries.length<1||entries.length>100000)return {status:'unknown',reason:'invalid-entries'};
 const covered=[],missing=[],seen=new Set();let scale=0;
 for(const e of entries){
  if(!e||!code(e.code))return {status:'unknown',reason:'invalid-entries'};
  if(seen.has(e.code))return {status:'unknown',reason:'duplicate-identity'};
  seen.add(e.code);
  if(e.covered===false){missing.push(e.code);continue;}
  if(!finite(e[weightField])||e[weightField]<0)return {status:'unknown',reason:'invalid-weight',entry:e.code};
  covered.push(e[weightField]);scale=Math.max(scale,e[weightField]);
 }
 if(!covered.length)return {status:'unknown',reason:'no-covered-weight'};
 if(scale<=0)return {status:'unknown',reason:'zero-total-weight'};
 // Scaling cancels in relative weights while preventing MAX+MAX overflow.
 const sum=covered.reduce((s,w)=>s+w/scale,0);
 let hhi=0,dominantShare=0;
 for(const weight of covered){const share=(weight/scale)/sum;hhi+=share*share;dominantShare=Math.max(dominantShare,share);}
 if(!finite(hhi)||hhi<=0||!finite(1/hhi))return {status:'unknown',reason:'numeric-overflow'};
 return {status:'ok',hhi,effectiveN:1/hhi,coveredCount:covered.length,missingCount:missing.length,missing,
  coveragePct:covered.length/(covered.length+missing.length)*100,
  dominantShare,
  note:missing.length?'存在缺失覆盖，HHI 仅代表已覆盖子集':'full-coverage'};
}
function decomposeSectorChange(prevMembers,currMembers,returns){
 // prevMembers/currMembers: [code]；returns: Map/对象 code→期间收益%
 if(!Array.isArray(prevMembers)||!prevMembers.length||prevMembers.length>100000||!Array.isArray(currMembers)||!currMembers.length||currMembers.length>100000)return {status:'unknown',reason:'invalid-members'};
 const get=c=>returns instanceof Map?returns.get(c):returns?.[c];
 for(const c of [...prevMembers,...currMembers])if(!code(c))return {status:'unknown',reason:'invalid-members'};
 const previous=new Set(prevMembers),current=new Set(currMembers);
 if(previous.size!==prevMembers.length||current.size!==currMembers.length)return {status:'unknown',reason:'duplicate-member-identity'};
 const stayed=prevMembers.filter(c=>current.has(c)),added=currMembers.filter(c=>!previous.has(c)),removed=prevMembers.filter(c=>!current.has(c));
 const avg=list=>average(list.map(get));
 const stayedRet=avg(stayed),currRet=avg(currMembers),prevRet=avg(prevMembers);
 const missingOriginalMembers=prevMembers.filter(c=>!finite(get(c))),missingCurrentMembers=currMembers.filter(c=>!finite(get(c)));
 const delta=prevRet!==null&&currRet!==null?currRet-prevRet:null;
 const overflow=delta!==null&&!finite(delta),valid=prevRet!==null&&currRet!==null&&!overflow;
 return {
  status:valid?'ok':'unknown',
  reason:missingOriginalMembers.length?(stayed.some(c=>!finite(get(c)))?'missing-return-for-stayed-member':'missing-return-for-original-member'):missingCurrentMembers.length?'missing-return-for-current-member':overflow||prevRet===null||currRet===null?'numeric-overflow':null,
  counts:{prev:prevMembers.length,curr:currMembers.length,stayed:stayed.length,added:added.length,removed:removed.length},
  added,removed,missingOriginalMembers,missingCurrentMembers,
  // 固定成员口径（可复盘）与当前口径（含增删）分开
  fixedMembershipReturnPct:prevRet,stayedMembershipReturnPct:stayedRet,currentBasketReturnPct:currRet,prevBasketReturnPct:prevRet,
  membershipEffectPct:valid?delta:null,
  decomposition:'current basket = full original basket return + composition difference over the SAME return window',
  note:added.length||removed.length?'新增成分不回填过去排名；固定原成分包含退出成员，缺其同期收益则口径变化未知':'membership-stable'
 };
}
function indexContribution(constituents,indexReturnPct){
 // constituents: [{code, weight(占指数比例0-1), returnPct}]
 if(!Array.isArray(constituents)||!constituents.length||constituents.length>10000||!finite(indexReturnPct))return {status:'unknown',reason:'invalid-input'};
 for(const c of constituents)if(!c||!code(c.code)||!finite(c.weight)||c.weight<0||c.weight>1||!finite(c.returnPct))return {status:'unknown',reason:'invalid-input'};
 if(new Set(constituents.map(c=>c.code)).size!==constituents.length)return {status:'unknown',reason:'duplicate-identity'};
 const totalWeight=constituents.reduce((s,c)=>s+c.weight,0);
 if(totalWeight<=0)return {status:'unknown',reason:'zero-total-weight'};
 if(totalWeight>1.000001)return {status:'unknown',reason:'weights-exceed-index'};
 const contributions=constituents.map(c=>({code:c.code,contributionPct:c.weight*c.returnPct})).sort((a,b)=>Math.abs(b.contributionPct)-Math.abs(a.contributionPct));
 const explained=contributions.reduce((s,c)=>s+c.contributionPct,0);
 const equalWeighted=average(constituents.map(c=>c.returnPct));
 if(!finite(explained)||!finite(indexReturnPct-explained)||equalWeighted===null)return {status:'unknown',reason:'numeric-overflow'};
 return {status:'ok',indexReturnPct,explainedPct:explained,residualPct:indexReturnPct-explained,
  weightCoveragePct:totalWeight*100,equalWeightedReturnPct:equalWeighted,top:contributions.slice(0,5),
  note:'指数权重变化不等于实际资金流入；等权口径与真实指数收益分列'};
}
module.exports={herfindahl,decomposeSectorChange,indexContribution};
