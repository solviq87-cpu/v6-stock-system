'use strict';

const DEFINITIONS = Object.freeze({
  rule14: ['十四条选股', '十四条', 'rule14', 'myrules'],
  bazi: ['八字口诀', '八字', 'bazi'],
  gpt: ['GPT五策略', 'GPT 五策略', 'GPT策略', 'gpt'],
  python: ['Python三轮筛选', 'Python三轮', 'python']
});

function normalize(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function buildReferenceStrategyStats(rows, asOf = Date.now()) {
  const source = Array.isArray(rows) ? rows : [];
  const items = {}, union=new Set();
  let knownRows=0;
  for (const [key, aliases] of Object.entries(DEFINITIONS)) {
    const accepted = new Set(aliases.map(normalize));
    const codes = new Set();
    let attributedRows = 0;
    for (const row of source) {
      if (!row || typeof row !== 'object') continue;
      const raw = row.strategy ?? row.strategyName ?? row.strategyKey ?? row.source;
      if (!accepted.has(normalize(raw))) continue;
      attributedRows++;
      const identity=row.code??row.symbol;
      if(typeof identity!=='string')continue;
      const input=identity.trim().toUpperCase();
      try{require('../core/research-calendar-source').symbolExchange(input);}catch{continue;}
      const code=input.match(/\d{6}/)?.[0];
      if(!code||!/^(?:60\d{4}|68[89]\d{3}|00[0-3]\d{3}|30[01]\d{3}|(?:43|83|87|88|92)\d{4})$/.test(code)||code.startsWith('689'))continue;
      codes.add(code);union.add(code);knownRows++;
    }
    items[key] = {
      count: codes.size || null,
      attributedRows,
      status: codes.size ? 'attributed' : 'unavailable'
    };
  }
  return {
    ok: true,
    source: 'candidatePool-explicit-strategy-attribution',
    asOf: Number.isFinite(Number(asOf)) ? Number(asOf) : Date.now(),
    candidatePoolSize: source.length,
    explicitUnique:knownRows?union.size:null,unresolvedRows:source.length-knownRows,
    items,
    note: '仅统计候选记录中明确标注的策略来源；未标注不推断归属。该数量不是策略绩效或收益统计。'
  };
}

module.exports = { buildReferenceStrategyStats, DEFINITIONS };
