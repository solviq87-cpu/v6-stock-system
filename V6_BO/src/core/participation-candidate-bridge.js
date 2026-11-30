'use strict';

// A shared adapter for existing candidate producers. Incomplete old rows stay
// visible as observations; the adapter cannot fabricate a research contract.
const {digest} = require('./research-workspace-store');
const {createParticipationPlan,verifyPlanIntegrity,evaluateParticipationPlan} = require('./participation-plan');
const list=x=>Array.isArray(x)?x:[];
function candidatePlanFromRow(row,{now=Date.now(),settings={},previousPlan=null,revisionReason=null}={}) {
  if(!row||!/^\d{6}$/.test(row.code||''))throw Error('候选缺少证券代码');
  if(row.participationPlan) {
    if(!verifyPlanIntegrity(row.participationPlan)||row.participationPlan.code!==row.code)throw Error('候选参与计划身份或内容冲突');
    return row.participationPlan;
  }
  const raw=row.researchSignal||(row.signal&&typeof row.signal==='object'?row.signal:null)||row.researchContext||{};
  const strategyId=raw.strategyId||row.strategyId||row.type||row.from||'legacy-candidate-observation';
  const sourceAt=raw.dataAt??raw.sourceAsOf??row.quoteAt??null;
  const signal={...raw,code:row.code,name:row.name||row.code,
    signalId:raw.signalId||row.signalId||digest([strategyId,row.code,sourceAt]),
    strategyId,strategyName:raw.strategyName||row.strategyName||String(strategyId),
    strategyVersion:raw.strategyVersion||row.strategyVersion||null,
    signalVersion:raw.signalVersion||row.signalVersion||null,dataAt:sourceAt,
    stage:raw.stage||'observation',evidence:list(raw.evidence||raw.evidenceReferences),
    counterEvidence:list(raw.counterEvidence),risks:list(raw.risks||row.risks),
    confirmation:raw.confirmation||null,invalidation:list(raw.invalidation)};
  return createParticipationPlan({signal,quote:row,history:row.historyEvidence||{},market:row.marketEvidence||{},settings,now,previousPlan,revisionReason});
}
function reviewCandidateParticipation(rows,{now=Date.now(),readQuote=()=>null,readSignal=()=>null}={}) {
  if(!Array.isArray(rows)||!rows.length)return {canParticipate:false,items:[],reason:'没有完整候选'};
  const items=rows.map(row=>{
    const plan=candidatePlanFromRow(row,{now}),signal=readSignal(plan.signalId);
    const quote=readQuote(row.code)||row;
    const evaluated=evaluateParticipationPlan(plan,{quote,now,signal:signal||plan.signal,confirmations:signal?.confirmations||null});
    return {code:row.code,name:row.name||row.code,plan:evaluated};
  });
  const canParticipate=items.every(item=>item.plan.canParticipate===true);
  return {canParticipate,items,
    text:['═══ '+(canParticipate?'参与条件确认':'候选计划观察')+' ═══',...items.map(({code,name,plan})=>{
      const lines=[`${name}(${code}) · ${plan.stateLabel}`,plan.stateReason,
        `策略 ${plan.strategyName||plan.strategyId} · 计划 ${plan.planId} 第${plan.planVersion}版`];
      if(plan.entry)lines.push(`冻结参考区间 ${plan.entry.low}–${plan.entry.high} · 不追高上限 ${plan.entry.noChase}`,
        `初始风险线 ${plan.risk.initialStop} · 阶段目标 ${plan.targets.map(t=>`${t.stage}: ${t.low}–${t.high}`).join('；')}`);
      if(Number.isSafeInteger(plan.dataAt))lines.push('原数据时点 '+new Date(plan.dataAt).toISOString());
      if(Number.isSafeInteger(plan.expiresAt))lines.push('计划有效至 '+new Date(plan.expiresAt).toISOString());
      return lines.join('\n');
    }),
      '条件进入或确认不代表可以买或已买；费用、滑点、T+1和成交约束仍须核对。不保证收益，实际成交须由用户确认。'].join('\n')};
}
module.exports={candidatePlanFromRow,reviewCandidateParticipation};
