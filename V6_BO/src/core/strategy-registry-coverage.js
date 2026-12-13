'use strict';
/**
 * DTL 27/28/31/51 策略注册清单与覆盖合同（可审查实现，待 C/QS 裁定范围）。
 *
 * 背景：原 runner 只输出四体系（fourteen/bazi/gpt/python）聚合 verdict，
 * GPT 策略包内的 5 个子策略在 evaluateMultiStrategy 中逐个评估后被聚合
 * 丢弃，子策略级覆盖在 runner 处丢失。本模块把「源码中可无歧义枚举的
 * 策略身份」显式导出，并提供子策略覆盖汇总，使 31/51 的共同分母可核查。
 *
 * 边界（不造假分母）：
 * - 本清单只声明本仓库源码可枚举的原生四体系与 GPT 策略包子策略；
 *   它不声称是「全部正式/研究策略」的最终口径——该口径仍待 C/QS 裁定，
 *   故 registryScope 显式标注 'source-enumerable-native-only'，
 *   completeness 显式为 'pending-owner-ruling'。
 * - 未评估/缺输入一律 unknown，绝不补零、不把四体系当全部。
 * - 纯只读合同：不改变任何 verdict、评分、权重或正式策略行为。
 */
const pack = require('../../strategies/a-share-strategy-pack.json');
const research36 = require('../../strategies/research36.json');
const playbooks = require('../../strategies/research-playbooks.json');
const { strategyIdentity } = require('./strategy-engine');

const MARKET_FIELDS = ['breadthScore', 'indexTrendScore', 'marketVolumeScore', 'riskScore', 'volatilityScore', 'sentimentScore'];

// 与 native-strategy-daily-runner 的 evaluatorVersion 口径保持一致。
const SYSTEMS = [
  { system: 'fourteen', evaluatorVersion: 'v6-fourteen-native-2', source: 'myrules.js evaluateOne', requiredInputs: ['same-session OHLCV bars'] },
  { system: 'bazi', evaluatorVersion: 'v6-native-daily-2', source: 'bazi.js evaluate', requiredInputs: ['same-session OHLCV bars'] },
  { system: 'gpt', evaluatorVersion: 'v6-native-daily-2', source: 'multi-strategy-engine evaluateMultiStrategy + strategies/a-share-strategy-pack.json', requiredInputs: ['same-session GPT factor snapshot', 'same-session six-field market snapshot'] },
  { system: 'python', evaluatorVersion: null, source: 'python-three-round-evidence evaluatePythonEvidence', requiredInputs: ['independent three-round provenance evidence'] },
];

function gptSubStrategies() {
  return pack.strategies.map(s => ({
    system: 'gpt',
    name: s.name || s.family || 'unnamed',
    family: s.family || s.name || 'default',
    strategyId: typeof s.id === 'string' && s.id.trim() ? s.id : null,
    identity: strategyIdentity(s),
    minScore: s.minScore,
    strategyWeight: s.strategyWeight,
    requiredFields: [...new Set((s.rules || []).map(r => r.field))],
    ruleIds: (s.rules || []).map(r => r.id || null),
  }));
}

function declaredLeaves() {
  const leaves = [
    { strategyId: 'fourteen', tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/myrules.js' },
    { strategyId: 'bazi', tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/bazi.js' },
    ...gptSubStrategies().map(x => ({ strategyId: 'gpt/' + x.name, tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/strategies/a-share-strategy-pack.json', sourceVersion: pack.version || null, requiredFields: x.requiredFields })),
    { strategyId: 'python', tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/src/core/python-three-round-evidence.js' },
    ...research36.strategies.map(x => ({ strategyId: 'research36/' + x.id, tier: 'research36', classification: 'research', supportStatus: 'not-wired', sourceRef: 'V6_BO/strategies/research36.json', sourceVersion: research36.version, family: x.family, requiredFields: [...new Set((x.rules || []).map(r => r.field))] })),
    ...playbooks.playbooks.map(x => ({ strategyId: 'playbook/' + x.id, tier: 'playbook', classification: 'research', supportStatus: 'not-wired', sourceRef: 'V6_BO/strategies/research-playbooks.json', sourceVersion: playbooks.version, requiredInputs: x.inputs || [] })),
  ];
  const ids = leaves.map(x => x.strategyId);
  if (new Set(ids).size !== ids.length) throw Error('策略注册清单存在重复 strategyId');
  return leaves.map(x => ({ ...x, classificationBasis: 'source-derived' }));
}

function buildStrategyRegistry() {
  const subs = gptSubStrategies();
  const identities = subs.map(s => s.identity);
  return {
    schemaVersion: 1,
    kind: 'dtl-strategy-registry-coverage-contract',
    originalConditions: ['27.a', '27.b', '28.a', '31.a', '31.b', '51.a', '51.b', '51.c', '51.d'],
    registryScope: 'source-enumerable-native-only',
    completeness: 'pending-owner-ruling',
    completenessNote: '本清单仅枚举源码可无歧义导出的原生四体系与 GPT 策略包子策略；「全部正式/研究策略」最终口径待 C/QS 裁定，未裁定前不得把本清单当全部策略分母验收。',
    packVersion: pack.version || null,
    systems: SYSTEMS.map(s => ({ ...s })),
    gptSubStrategies: subs,
    gptRequiredFields: [...new Set(subs.flatMap(s => s.requiredFields))],
    marketFields: [...MARKET_FIELDS],
    duplicateIdentities: identities.filter((id, i) => identities.indexOf(id) !== i),
    entries: declaredLeaves(),
    declaredLeafCount: declaredLeaves().length,
    wiredLeafCount: declaredLeaves().filter(x => x.supportStatus === 'wired').length,
    notWiredLeafCount: declaredLeaves().filter(x => x.supportStatus === 'not-wired').length,
    unclassified: ['adaptive/ma_cross', 'adaptive/donchian_breakout', 'adaptive/bollinger_reentry'],
    excluded: [
      { kind: 'factor-pack', sourceRef: 'V6_BO/strategies/extended-factor-pack.json', reason: '因子层，不是策略' },
      { kind: 'factor-pack', sourceRef: 'V6_BO/strategies/public-research-factors.json', reason: '因子层，不是策略' },
      { kind: 'fusion-variant', sourceRef: 'V6_BO/src/core/evolution-research-statistics.js', reason: '融合变体，非注册策略' },
    ],
    commonDenominator: {
      basis: 'same symbol-date cells, same history/split/costs as four-system replay',
      benchmarkStatus: 'unknown-pending-qs',
      rankingStatus: 'descriptive-only-not-ranked-until-wired',
    },
    pendingRatification: [
      '正式 vs 研究边界（31.a/31.b）：native 四体系与 GPT 子策略是否属正式策略，待 C 裁定',
      'adaptive 三规则与 playbooks 是否计入全部策略，待 C/QS 裁定',
      'fourteen 14条/bazi 维度/python 三轮是否拆叶子，待 C 裁定',
      '51.c 同基准口径（指数/等权/现金）待 QS 裁定；现金0对照不冒充市场基准',
      '27 环境分箱、28 极端/统计优势判据、51 排名估计量待 QS 裁定',
      'research36/playbook 接入 runner 的历史时点输入合同待 DAT/C 接线；接线前保持 not-wired/unknown',
    ],
    subVerdictBasis: 'own-minScore; not ensemble pass',
    canTrade: false,
  };
}

/**
 * 汇总子策略覆盖。rows: [{identity, verdict}]，verdict ∈ pass/fail/unknown。
 * 未出现在 rows 中的注册子策略计 unknown（缺失不等于通过或失败）。
 */
function summarizeSubStrategyCoverage(rows = []) {
  const subs = gptSubStrategies();
  const byIdentity = Object.fromEntries(subs.map(s => [s.identity, { name: s.name, identity: s.identity, evaluated: 0, unknown: 0, pass: 0, fail: 0 }]));
  let unregistered = 0;
  for (const row of rows) {
    const slot = row && byIdentity[row.identity];
    if (!slot) { unregistered++; continue; }
    if (row.verdict === 'pass' || row.verdict === 'fail') { slot.evaluated++; slot[row.verdict]++; }
    else slot.unknown++;
  }
  const leaves = declaredLeaves();
  return {
    registered: subs.length,
    declaredLeafCount: leaves.length,
    wiredLeafCount: leaves.filter(x => x.supportStatus === 'wired').length,
    notWired: leaves.filter(x => x.supportStatus === 'not-wired').map(x => ({ strategyId: x.strategyId, supportStatus: 'not-wired', verdict: 'unknown', reason: '未接入原生逐日 runner' })),
    unregisteredRows: unregistered,
    byIdentity,
    completeness: 'pending-owner-ruling',
  };
}

module.exports = { buildStrategyRegistry, summarizeSubStrategyCoverage, gptSubStrategies, declaredLeaves, MARKET_FIELDS };
