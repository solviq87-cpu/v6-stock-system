'use strict';
function buildStrategyReport(result) {
  const lines=[];
  const market=result.regime;
  lines.push(market.observationStatus&&market.observationStatus!=='complete'
    ?`市场状态：未判定（市场证据 ${market.coverage.observed}/${market.coverage.required}；缺少 ${market.coverage.missingFields.join('、')}）`
    :`市场状态：${market.regime}（进攻 ${market.attackScore} / 防守 ${market.defensiveScore}）`);
  lines.push(`最终评分：${result.finalScore}；风险扣分：${result.riskPenalty}`);
  for (const driver of result.topDrivers||[]) {
    lines.push(`${driver.strategy}：${driver.score}；命中 ${driver.hits.map(h=>h.label).join('、')||'无'}`);
  }
  for(const strategy of result.strategies||[]){
    const label=strategy.strategyId?`${strategy.name} [${strategy.strategyId}]`:strategy.name;
    if(strategy.configurationValid===false){lines.push(`${label}：配置无效，未参与有效策略支持`);continue;}
    const counter=(strategy.counterEvidence||[]).map(e=>`${e.label}（${e.status==='input-unavailable'?'输入缺失':e.status==='negative-weight-match'?'负权重条件命中':'条件未满足'}）`);
    if(counter.length)lines.push(`${label}：反面或待核验条件 ${counter.join('、')}`);
  }
  return lines;
}
module.exports={buildStrategyReport};
