'use strict';

const { symbolExchange } = require('../core/research-calendar-source');
const { isAShareCalendarDate } = require('../core/a-share-calendar');
const DEFINITIONS = Object.freeze({
  rule14: ['十四条选股', '十四条', 'rule14', 'myrules'],
  bazi: ['八字口诀', '八字', 'bazi'],
  gpt: ['GPT五策略', 'GPT 五策略', 'GPT策略', 'gpt'],
  python: ['Python三轮筛选', 'Python三轮', 'python']
});

function normalize(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
}
const strategyByAlias = new Map(Object.entries(DEFINITIONS).flatMap(([key, aliases]) =>
  aliases.map(alias => [normalize(alias), key])));

function attributedStrategy(row) {
  const match = value => strategyByAlias.get(normalize(value));
  const declarations = [row.strategy, row.strategyName, row.strategyKey].filter(value =>
    value != null && (typeof value !== 'string' || value.trim() !== ''));
  if (!declarations.length) return match(row.source);
  const keys = declarations.map(match);
  return keys[0] && keys.every(key => key === keys[0]) ? keys[0] : undefined;
}

function stockCode(identity) {
  if (typeof identity !== 'string') return null;
  const input = identity.trim().toUpperCase();
  try { symbolExchange(input); } catch { return null; }
  const code = input.match(/\d{6}/)?.[0];
  return code && /^(?:60\d{4}|688\d{3}|00[0-3]\d{3}|30[01]\d{3}|(?:43|83|87|88|92)\d{4})$/.test(code) ? code : null;
}

function buildReferenceStrategyStats(rows, asOf = Date.now(), {scan, sourceRows} = {}) {
  const source = Array.isArray(rows) ? rows : [];
  const items = {}, union=new Set();
  let knownRows=0;
  const declarations = source.map(row => row && typeof row === 'object' && !Array.isArray(row) ? attributedStrategy(row) : undefined);
  for (const key of Object.keys(DEFINITIONS)) {
    const codes = new Set();
    let attributedRows = 0;
    for (const [index, row] of source.entries()) {
      if (declarations[index] !== key) continue;
      attributedRows++;
      const code=stockCode(row.code??row.symbol);
      if(!code||row.code!=null&&row.symbol!=null&&stockCode(row.symbol)!==code)continue;
      codes.add(code);union.add(code);knownRows++;
    }
    items[key] = {
      count: codes.size || null,
      attributedRows,
      status: codes.size ? 'attributed' : 'unavailable'
    };
  }
  const readAt = Number.isFinite(Number(asOf)) ? Number(asOf) : Date.now();
  const completeScan = scan?.published === sourceRows && sourceRows === source.length &&
    isAShareCalendarDate(scan.day) &&
    Number.isSafeInteger(scan.finishedAt) && scan.finishedAt > 0 && scan.finishedAt <= readAt &&
    typeof scan.snapshotVersion === 'string' && /^[a-f0-9]{64}$/.test(scan.snapshotVersion);
  return {
    ok: true,
    source: 'candidatePool-explicit-strategy-attribution',
    asOf: readAt,
    ...(completeScan ? {day:scan.day,snapshotVersion:scan.snapshotVersion,scanFinishedAt:scan.finishedAt} : {}),
    candidatePoolSize: source.length,
    explicitUnique:knownRows?union.size:null,unresolvedRows:source.length-knownRows,
    items,
    note: '仅统计候选记录中明确标注的策略来源；未标注不推断归属。该数量不是策略绩效或收益统计。'
  };
}

module.exports = { buildReferenceStrategyStats, DEFINITIONS };
