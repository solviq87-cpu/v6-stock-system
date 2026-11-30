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
  return lines;
}
module.exports={buildStrategyReport};
