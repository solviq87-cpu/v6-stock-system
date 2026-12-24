'use strict';
/**
 * 统一风险/可交易性过滤。默认“保守拒绝”：明确命中任一硬风险即不通过。
 * 未知、伪造或非有限的成交额与风险评分不得通过 Number() 补成中性 0：
 * 风险否决高于收益评分，样本/证据不足不是中性证据。
 */
function normalizeCode(v){return String(v||'').trim();}
const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const score=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const threshold=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function filterCandidate(c={}, options={}) {
  const reasons=[];
  if (c.isST || c.isDelisting) reasons.push('ST/退市风险');
  if (c.suspended) reasons.push('停牌');
  if (c.limitUpLocked && !options.allowLimitUpLocked) reasons.push('涨停封死，无法按常规策略成交');
  const minTurnover=options.minTurnover??0, maxRiskScore=options.maxRiskScore??75;
  const turnover=amount(c.avgTurnover)?c.avgTurnover:null;
  const riskScore=score(c.riskScore)?c.riskScore:null;
  if(!threshold(minTurnover))reasons.push('流动性门槛未知或无效');
  else if(minTurnover>0&&(turnover===null||turnover<minTurnover))reasons.push('流动性不足或证据未知');
  if(!threshold(maxRiskScore)||maxRiskScore>100)reasons.push('风险评分门槛未知或无效');
  else if(riskScore===null)reasons.push('综合风险评分未知或无效');
  else if(riskScore>maxRiskScore)reasons.push('综合风险过高');
  return {pass:reasons.length===0, code:normalizeCode(c.code), reasons};
}
module.exports={filterCandidate};
