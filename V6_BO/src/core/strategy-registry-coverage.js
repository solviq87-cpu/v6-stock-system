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
const crypto = require('node:crypto');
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

// Identity discipline: entries carry a DECLARED key for local reference only.
// It is not a formal strategy number and must never be consumed as one.
// sourceId is copied verbatim from the original source where one exists
// (research36/playbook ids, original system names); GPT pack strategies have
// no source id, so sourceId stays null and identity is the original
// strategyIdentity() value. No new formal strategy id is minted here.
const IDENTITY_BASIS = 'declared-key-not-formal-strategy-id';
function declaredLeaves() {
  const leaves = [
    { declaredKey: 'native:fourteen', sourceId: 'fourteen', tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/myrules.js' },
    { declaredKey: 'native:bazi', sourceId: 'bazi', tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/bazi.js' },
    ...gptSubStrategies().map(x => ({ declaredKey: 'gpt:' + x.name, sourceId: x.strategyId, identity: x.identity, tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/strategies/a-share-strategy-pack.json', sourceVersion: pack.version || null, requiredFields: x.requiredFields })),
    { declaredKey: 'native:python', sourceId: 'python', tier: 'native-leaf', classification: 'native', supportStatus: 'wired', sourceRef: 'V6_BO/src/core/python-three-round-evidence.js' },
    ...research36.strategies.map(x => ({ declaredKey: 'research36:' + x.id, sourceId: x.id, tier: 'research36', classification: 'research', supportStatus: 'not-wired', sourceRef: 'V6_BO/strategies/research36.json', sourceVersion: research36.version, family: x.family, requiredFields: [...new Set((x.rules || []).map(r => r.field))] })),
    // Bars-only playbooks have a real original engine (evaluatePlaybooks,
    // consumed by strategy-service/dashboard-view and final-evaluation
    // evidence) needing no score inputs, so they are observable in the
    // environment matrix. 'engine-wired' is deliberately distinct from
    // native-runner 'wired': they are not in runNativeDaily and must not
    // inflate the native wired count. Score-dependent playbooks stay
    // not-wired until their score inputs have a historical contract.
    ...playbooks.playbooks.map(x => {
      const barsOnly = Array.isArray(x.inputs) && x.inputs.length > 0 && x.inputs.every(i => i === 'bars');
      return { declaredKey: 'playbook:' + x.id, sourceId: x.id, tier: 'playbook', classification: 'research',
        supportStatus: barsOnly ? 'engine-wired' : 'not-wired',
        ...(barsOnly ? { engineRef: 'V6_BO/src/strategy/research-playbook-engine.js evaluatePlaybooks',
          wiringBasis: 'original-engine-outside-native-runner' } : {}),
        sourceRef: 'V6_BO/strategies/research-playbooks.json', sourceVersion: playbooks.version, requiredInputs: x.inputs || [] };
    }),
  ];
  const keys = leaves.map(x => x.declaredKey);
  if (new Set(keys).size !== keys.length) throw Error('策略注册清单存在重复 declaredKey');
  return leaves.map(x => ({ ...x, identityBasis: IDENTITY_BASIS, classificationBasis: 'source-derived' }));
}

// These original research entry points have different decisions and clocks.
// Keep their identities outside the archived native registry and its 54 leaves.
function existingResearchRulePaths() {
  const { NATIVE_REVERSAL } = require('../strategy/research36-family-comparison');
  const groups = [
    [require('../strategy/open-source-research-signals').catalog, 'open-source-research-signals', 'opensource', null],
    [require('../strategy/linked-factor-research').catalog, 'linked-factor-research', 'linked', 'includeLinkedRules'],
    [require('../strategy/quality-volume-reversal-research').catalog, 'quality-volume-reversal-research', 'quality', 'includeQualityRules'],
    [require('../strategy/signal-confirmation-research').catalog, 'signal-confirmation-research', null, 'includeSignalConfirmation'],
  ];
  const publicRules = groups.flatMap(([catalog, moduleName, prefix, option]) => catalog.map(({id, label}) => {
    const alias = prefix ? prefix + ':' + id : null;
    return {sourceId:id, label, alias, sourceRef:'V6_BO/src/strategy/' + moduleName + '.js', option,
      // The standalone ledger reuses this rule under its existing alias.
      ...(alias === NATIVE_REVERSAL ? {ledgerRoute:{
        entry:'V6_BO/scripts/research36.js backtest / compare', status:'not-run',
        enable:'strategyId or strategyIds includes this alias',
        window:'北京时间15时，同源未复权已完结日线前缀，按 start/end/holdDays 运行',
        execution:'position-ledger', benchmark:'同池等额定期持有基准'
      }} : {})};
  }));
  const adaptiveRules = require('./adaptive-market-lab').RULES
    .filter(rule => !SYSTEMS.some(s => s.system === rule.id))
    .map(({id, label}) => ({sourceId:id, label, declaredKey:'adaptive:' + id}));
  return {publicRules, adaptiveRules};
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
    engineWiredLeafCount: declaredLeaves().filter(x => x.supportStatus === 'engine-wired').length,
    notWiredLeafCount: declaredLeaves().filter(x => x.supportStatus === 'not-wired').length,
    unclassified: ['ma_cross', 'donchian_breakout', 'bollinger_reentry'].map(id => ({ declaredKey: 'adaptive:' + id, sourceId: id, identityBasis: IDENTITY_BASIS, classification: 'unclassified', sourceRef: 'V6_BO/src/core/adaptive-market-lab.js' })),
    excluded: [
      { kind: 'factor-pack', sourceRef: 'V6_BO/strategies/extended-factor-pack.json', reason: '因子层，不是策略' },
      { kind: 'factor-pack', sourceRef: 'V6_BO/strategies/public-research-factors.json', reason: '因子层，不是策略' },
      { kind: 'fusion-variant', sourceRef: 'V6_BO/src/core/evolution-research-statistics.js', reason: '融合变体，非注册策略' },
    ],
    commonDenominator: {
      basis: 'same symbol-date cells, same history/split/costs as four-system replay',
      benchmarkStatus: 'unknown-pending-qs',
      rankingStatus: 'descriptive-only-fair-basis-gated',
    },
    pendingRatification: [
      '正式 vs 研究边界（31.a/31.b）：native 四体系与 GPT 子策略是否属正式策略，待 C 裁定',
      'adaptive 三规则与 playbooks 是否计入全部策略，待 C/QS 裁定',
      'fourteen 14条/bazi 维度/python 三轮是否拆叶子，待 C 裁定',
      '51.c 同基准口径（指数/等权/现金）待 QS 裁定；现金0对照不冒充市场基准',
      '27 环境分箱、28 极端/统计优势判据、51 排名估计量待 QS 裁定',
      'research36 与需评分输入的 playbook 接入 runner 的历史时点输入合同待 DAT/C 接线；接线前保持 not-wired/unknown。仅需 bars 的 playbook 已由原 evaluatePlaybooks 引擎评价（engine-wired，非 native runner wired）',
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
    engineWiredLeafCount: leaves.filter(x => x.supportStatus === 'engine-wired').length,
    notWired: leaves.filter(x => x.supportStatus === 'not-wired').map(x => ({ declaredKey: x.declaredKey, sourceId: x.sourceId, identityBasis: IDENTITY_BASIS, supportStatus: 'not-wired', verdict: 'unknown', reason: '未接入原生逐日 runner' })),
    unregisteredRows: unregistered,
    byIdentity,
    completeness: 'pending-owner-ruling',
  };
}


const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
const nonNegInt = x => Number.isSafeInteger(x) && x >= 0;
const finiteOrNull = x => x === null || (typeof x === 'number' && Number.isFinite(x));

/**
 * Extract the per-cell sub-strategy evidence rows from runner details.
 * Throws on malformed rows or a duplicated identity inside one cell, so a
 * projection/archive write can never silently drop or double-count evidence.
 */
function extractSubStrategyRows(subStrategyDetails) {
  if (!Array.isArray(subStrategyDetails)) throw Error('子策略证据缺少逐日 subStrategyDetails');
  const rows = [];
  for (const detail of subStrategyDetails) {
    const subs = detail && detail.subStrategies;
    if (!plain(detail) || typeof detail.symbol !== 'string' || typeof detail.date !== 'string' || !Array.isArray(subs))
      throw Error('子策略证据逐日行身份或结构无效');
    const seen = new Set();
    for (const sub of subs) {
      if (!plain(sub) || typeof sub.identity !== 'string' || !sub.identity ||
          !['pass', 'fail', 'unknown'].includes(sub.verdict) ||
          !finiteOrNull(sub.score ?? null) || !finiteOrNull(sub.adjusted ?? null) ||
          typeof sub.configurationValid !== 'boolean' ||
          (sub.verdict !== 'unknown' && sub.configurationValid === false))
        throw Error('子策略证据行身份、结论或数值无效');
      if (seen.has(sub.identity)) throw Error('同一股票日期子策略身份重复，拒绝投影或归档');
      seen.add(sub.identity);
      rows.push({ symbol: detail.symbol, date: detail.date, name: sub.name ?? null, family: sub.family ?? null,
        strategyId: sub.strategyId ?? null, identity: sub.identity, verdict: sub.verdict,
        score: sub.score ?? null, adjusted: sub.adjusted ?? null, configurationValid: sub.configurationValid });
    }
  }
  return rows;
}

const subStrategyEvidenceFingerprint = rows =>
  crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');

/**
 * Internal-consistency check for a persisted/projected evidence bundle.
 * Deliberately does NOT compare against current source files: an archived
 * report must stay readable after the pack changes. It verifies that the
 * registry, coverage summary, counts and fingerprint agree with each other
 * (and, when details are supplied, with the per-cell evidence rows).
 * Returns false instead of throwing so archive readers can reject tampered
 * or partial bundles without crashing; writers use the throwing projection.
 */
function strategyRegistryEvidenceConsistent(evidence, subStrategyDetails) {
  try {
    if (!plain(evidence)) return false;
    const { strategyRegistry: registry, subStrategyCoverage: coverage,
      subStrategyEvidenceFingerprint: fingerprint, subStrategyCellCount: cellCount,
      subStrategyRowCount: rowCount } = evidence;
    if (!plain(registry) || !plain(coverage)) return false;
    if (registry.schemaVersion !== 1 || registry.kind !== 'dtl-strategy-registry-coverage-contract' ||
        registry.registryScope !== 'source-enumerable-native-only' ||
        registry.completeness !== 'pending-owner-ruling' || registry.canTrade !== false) return false;
    const subs = registry.gptSubStrategies, entries = registry.entries;
    if (!Array.isArray(subs) || !subs.length || !Array.isArray(entries) || !entries.length) return false;
    const identities = subs.map(s => s && s.identity);
    if (identities.some(id => typeof id !== 'string' || !id) ||
        new Set(identities).size !== identities.length) return false;
    if (subs.some(s => !plain(s) || typeof s.name !== 'string' || !s.name ||
        !(s.strategyId === null || typeof s.strategyId === 'string'))) return false;
    if (!Array.isArray(registry.duplicateIdentities) || registry.duplicateIdentities.length) return false;
    // A minted formal strategyId on a declared entry is an identity conflict.
    if (entries.some(e => !plain(e) || typeof e.declaredKey !== 'string' || !e.declaredKey ||
        e.identityBasis !== IDENTITY_BASIS || Object.hasOwn(e, 'strategyId') ||
        !['wired', 'engine-wired', 'not-wired'].includes(e.supportStatus))) return false;
    const declaredKeys = entries.map(e => e.declaredKey);
    if (new Set(declaredKeys).size !== declaredKeys.length) return false;
    if (registry.declaredLeafCount !== entries.length ||
        registry.wiredLeafCount !== entries.filter(e => e.supportStatus === 'wired').length ||
        registry.notWiredLeafCount !== entries.filter(e => e.supportStatus === 'not-wired').length) return false;
    // Legacy archives predate engine-wired and carry no such count; when the
    // count is present it must agree and the three statuses must partition
    // the declared leaves (no leaf silently dropped or double-counted).
    const engineCount = entries.filter(e => e.supportStatus === 'engine-wired').length;
    if (engineCount || registry.engineWiredLeafCount !== undefined || coverage.engineWiredLeafCount !== undefined) {
      if (registry.engineWiredLeafCount !== engineCount || coverage.engineWiredLeafCount !== engineCount ||
          registry.wiredLeafCount + engineCount + registry.notWiredLeafCount !== entries.length) return false;
    }
    if (coverage.registered !== subs.length || coverage.completeness !== 'pending-owner-ruling' ||
        coverage.declaredLeafCount !== entries.length ||
        coverage.wiredLeafCount !== registry.wiredLeafCount ||
        !nonNegInt(coverage.unregisteredRows) || !plain(coverage.byIdentity)) return false;
    const slotKeys = Object.keys(coverage.byIdentity);
    if (slotKeys.length !== identities.length || identities.some(id => !Object.hasOwn(coverage.byIdentity, id))) return false;
    if (!Array.isArray(coverage.notWired)) return false;
    const notWiredKeys = entries.filter(e => e.supportStatus === 'not-wired').map(e => e.declaredKey).sort();
    const coverageNotWiredKeys = coverage.notWired.map(x => x && x.declaredKey).sort();
    if (JSON.stringify(notWiredKeys) !== JSON.stringify(coverageNotWiredKeys) ||
        coverage.notWired.some(x => !plain(x) || x.verdict !== 'unknown' || x.supportStatus !== 'not-wired')) return false;
    if (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint) ||
        !nonNegInt(cellCount) || !nonNegInt(rowCount) || rowCount !== cellCount * subs.length) return false;
    for (const sub of subs) {
      const slot = coverage.byIdentity[sub.identity];
      if (!plain(slot) || slot.identity !== sub.identity || slot.name !== sub.name ||
          !['evaluated', 'unknown', 'pass', 'fail'].every(k => nonNegInt(slot[k])) ||
          slot.evaluated !== slot.pass + slot.fail ||
          slot.evaluated + slot.unknown !== cellCount) return false;
    }
    if (subStrategyDetails !== undefined) {
      if (!Array.isArray(subStrategyDetails) || subStrategyDetails.length !== cellCount) return false;
      const rows = extractSubStrategyRows(subStrategyDetails);
      if (rows.length !== rowCount || coverage.unregisteredRows !== 0) return false;
      if (subStrategyEvidenceFingerprint(rows) !== fingerprint) return false;
      // Every cell must carry exactly the registered identity set: a missing
      // or foreign sub-strategy is an identity conflict, not a smaller sample.
      const registered = new Set(identities);
      for (const detail of subStrategyDetails) {
        const cell = detail.subStrategies;
        if (cell.length !== subs.length || cell.some(s => !registered.has(s.identity))) return false;
      }
      const recomputed = Object.fromEntries(subs.map(s => [s.identity, { evaluated: 0, unknown: 0, pass: 0, fail: 0 }]));
      for (const row of rows) {
        const slot = recomputed[row.identity];
        if (row.verdict === 'unknown') slot.unknown++;
        else { slot.evaluated++; slot[row.verdict]++; }
      }
      for (const sub of subs) {
        const slot = coverage.byIdentity[sub.identity], again = recomputed[sub.identity];
        if (['evaluated', 'unknown', 'pass', 'fail'].some(k => slot[k] !== again[k])) return false;
      }
    }
    return true;
  } catch { return false; }
}

/**
 * The one projection every consumer (unified project, workbench, adaptive
 * audit, causal diagnostics, registered-experiment journal) must use, so
 * whitelist projections cannot drop the registry/coverage again. Validates
 * against the runner's own per-cell details and throws on identity conflict
 * instead of persisting a partial or contradictory bundle.
 */
function projectStrategyRegistryEvidence(native) {
  if (!plain(native)) throw Error('子策略证据投影缺少原生 runner 结果');
  if (!Array.isArray(native.details) || !Array.isArray(native.subStrategyDetails) ||
      native.details.length !== native.subStrategyDetails.length ||
      native.details.some((d, i) => d.symbol !== native.subStrategyDetails[i].symbol || d.date !== native.subStrategyDetails[i].date))
    throw Error('子策略证据与逐日 details 身份不对齐，拒绝投影或归档');
  const rows = extractSubStrategyRows(native.subStrategyDetails);
  const evidence = {
    strategyRegistry: native.strategyRegistry,
    subStrategyCoverage: native.subStrategyCoverage,
    subStrategyEvidenceFingerprint: subStrategyEvidenceFingerprint(rows),
    subStrategyCellCount: native.subStrategyDetails.length,
    subStrategyRowCount: rows.length,
  };
  if (!strategyRegistryEvidenceConsistent(evidence, native.subStrategyDetails))
    throw Error('子策略注册清单、覆盖汇总与逐日证据身份冲突，拒绝投影或归档');
  return evidence;
}

const STRATEGY_REGISTRY_EVIDENCE_KEYS = ['strategyRegistry', 'subStrategyCoverage',
  'subStrategyEvidenceFingerprint', 'subStrategyCellCount', 'subStrategyRowCount'];


// DTL 27.a/b,28.a,31.a/b,51.a-d environment matrix + fair-ranking gate.
// Cells join declared leaves x declared environments; a missing cell is
// unknown-not-supplied (never zero), a not-wired leaf can never be observed,
// and ranking inside an environment is allowed only for leaves sharing the
// identical window/benchmark/execution-basis/data fingerprint (51 a-d).
// Scope stays source-enumerable-only until C/QS rule on completeness.
// JSON tuple, not a '|'-join: crafted field values containing the separator
// must not collide into a fake identical fair basis.
const fairKey = c => JSON.stringify([c.windowStart, c.windowEnd, c.benchmarkId, c.executionBasis, c.dataFingerprint]);
const OBSERVABLE = ['wired', 'engine-wired'];
// A missing benchmark/execution original must stay honest unknown; writing
// the same placeholder token on every leaf must not manufacture a shared
// fair basis for the 51 ranking gate.
const PLACEHOLDER = /^(unknown|pending|tbd|todo|none|null|n\/?a|placeholder|missing|not-supplied|unspecified|待定|未知|缺失|无|-+|x+)([-_ ].*)?$/i;
const validDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x + 'T00:00:00Z')) &&
  new Date(Date.parse(x + 'T00:00:00Z')).toISOString().slice(0, 10) === x;
function buildEnvironmentMatrix({ environments, cells, leaves, historyAsOf } = {}) {
  const base = { status: 'unknown', method: 'strategy-environment-matrix-v1',
    registryScope: 'source-enumerable-native-only', completeness: 'pending-owner-ruling', canTrade: false };
  const leafList = Array.isArray(leaves) ? leaves : declaredLeaves();
  if (!Array.isArray(environments) || !environments.length || environments.length > 32 ||
      environments.some(e => typeof e !== 'string' || !e.trim()) ||
      new Set(environments).size !== environments.length ||
      !Array.isArray(cells) || cells.length > 5000 ||
      !leafList.length || leafList.some(l => !l || typeof l.declaredKey !== 'string'))
    return { ...base, reason: 'invalid-matrix-scope', rows: [], rankingGate: {} };
  const byKey = new Map(leafList.map(l => [l.declaredKey, l]));
  if (byKey.size !== leafList.length) return { ...base, reason: 'duplicate-declared-leaf', rows: [], rankingGate: {} };
  // Reject the entire duplicate identity, including an invalid or missing
  // second observation. Input order must never choose a winning row.
  const cellMap = new Map(), rejected = [], counts = new Map();
  const keyOf = (leaf, env) => JSON.stringify([leaf, env]);
  for (const c of cells) {
    const key = keyOf(c?.declaredKey, c?.environment);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const c of cells) {
    const leaf = c && byKey.get(c.declaredKey), reasons = [];
    if (!leaf) reasons.push('undeclared-leaf');
    if (!c || !environments.includes(c.environment)) reasons.push('undeclared-environment');
    if (!c || !['observed', 'unknown', 'unsupported'].includes(c.status)) reasons.push('invalid-cell-status');
    if (c && counts.get(keyOf(c.declaredKey, c.environment)) > 1) reasons.push('duplicate-cell');
    if (c?.status === 'observed') {
      if (historyAsOf !== undefined && (!validDay(historyAsOf) || !validDay(c.windowStart) ||
          !validDay(c.windowEnd) || c.windowStart > c.windowEnd || c.windowEnd > historyAsOf))
        reasons.push('observed-window-not-bound-to-history-asof');
      if (leaf && !OBSERVABLE.includes(leaf.supportStatus)) reasons.push('not-wired-leaf-cannot-be-observed');
      if (!Number.isSafeInteger(c.sampleCount) || c.sampleCount <= 0) reasons.push('observed-requires-positive-sample');
      for (const f of ['windowStart', 'windowEnd', 'benchmarkId', 'executionBasis', 'dataFingerprint'])
        if (typeof c[f] !== 'string' || !c[f].trim()) reasons.push('observed-requires-' + f);
      for (const f of ['benchmarkId', 'executionBasis', 'dataFingerprint'])
        if (typeof c[f] === 'string' && PLACEHOLDER.test(c[f].trim()))
          reasons.push('observed-placeholder-' + f + '-not-original');
      for (const f of ['windowStart', 'windowEnd'])
        if (typeof c[f] === 'string' && c[f].trim() && !validDay(c[f])) reasons.push('window-date-invalid-' + f);
      if (typeof c.windowStart === 'string' && typeof c.windowEnd === 'string' && c.windowStart > c.windowEnd)
        reasons.push('window-inverted');
      if (c.metric !== null && c.metric !== undefined && (typeof c.metric !== 'number' || !Number.isFinite(c.metric)))
        reasons.push('metric-nonfinite');
    }
    if (reasons.length) { rejected.push({ declaredKey: c?.declaredKey ?? null, environment: c?.environment ?? null, reasons }); continue; }
    cellMap.set(keyOf(c.declaredKey, c.environment), c);
  }
  const rows = leafList.map(leaf => ({
    declaredKey: leaf.declaredKey, classification: leaf.classification || null, supportStatus: leaf.supportStatus || null,
    cells: Object.fromEntries(environments.map(env => {
      const c = cellMap.get(keyOf(leaf.declaredKey, env));
      if (!c) return [env, { status: OBSERVABLE.includes(leaf.supportStatus) ? 'unknown-not-supplied' : 'unsupported-not-wired', sampleCount: null, metric: null }];
      return [env, { status: c.status, sampleCount: c.status === 'observed' ? c.sampleCount : null,
        metric: c.status === 'observed' ? (c.metric ?? null) : null,
        windowStart: c.windowStart || null, windowEnd: c.windowEnd || null, benchmarkId: c.benchmarkId || null,
        executionBasis: c.executionBasis || null, dataFingerprint: c.dataFingerprint || null }];
    })),
  }));
  const rankingGate = Object.create(null);
  for (const env of environments) {
    const observed = rows.filter(r => r.cells[env].status === 'observed');
    const groups = new Map();
    for (const r of observed) {
      if (!Number.isFinite(r.cells[env].metric)) continue;
      const k = fairKey(r.cells[env]);
      groups.set(k, [...(groups.get(k) || []), r.declaredKey]);
    }
    const comparable = [...groups.values()].filter(g => g.length >= 2).sort((a, b) => b.length - a.length);
    rankingGate[env] = {
      observedLeaves: observed.map(r => r.declaredKey),
      unknownLeaves: rows.filter(r => r.cells[env].status.startsWith('unknown')).map(r => r.declaredKey),
      unsupportedLeaves: rows.filter(r => r.cells[env].status.startsWith('unsupported')).map(r => r.declaredKey),
      rankingAllowed: comparable.length > 0,
      comparableGroups: comparable,
      missingMetricLeaves: observed.filter(r => !Number.isFinite(r.cells[env].metric)).map(r => r.declaredKey),
      basisGroups: [...groups].map(([key, leaves]) => {
        const [windowStart, windowEnd, benchmarkId, executionBasis, dataFingerprint] = JSON.parse(key);
        return {windowStart, windowEnd, benchmarkId, executionBasis, dataFingerprint, leaves};
      }),
      allDeclaredLeavesComparable: comparable.some(group => group.length === leafList.length),
      allStrategiesCertified: false,
      reason: comparable.length ? null : 'fewer-than-two-observed-leaves-share-identical-window-benchmark-execution-data',
      scopeNote: 'ranking covers source-enumerable leaves only; not all formal/research strategies until C/QS ruling',
    };
  }
  const observedCells = rows.reduce((n, r) => n + environments.filter(e => r.cells[e].status === 'observed').length, 0);
  return { ...base, status: observedCells ? 'observed-descriptive' : 'unknown',
    reason: observedCells ? null : 'no-observed-cell', environments: [...environments],
    leafCount: rows.length, cellCount: rows.length * environments.length, observedCells, rows, rankingGate, rejected };
}

module.exports = { existingResearchRulePaths, buildEnvironmentMatrix, buildStrategyRegistry, summarizeSubStrategyCoverage, gptSubStrategies, declaredLeaves, MARKET_FIELDS, extractSubStrategyRows, subStrategyEvidenceFingerprint, strategyRegistryEvidenceConsistent, projectStrategyRegistryEvidence, STRATEGY_REGISTRY_EVIDENCE_KEYS, IDENTITY_BASIS };

// DTL 80.d/80.e preparation assemblies over the ORIGINAL declared-leaf
// registry. Forming the matrix/evaluation never claims every strategy is
// evaluated: missing cells stay unknown-not-supplied, not-wired leaves stay
// pending-owner-ruling, and registry completeness remains pending C/QS.
const nb4Hash64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const nb4Text=(x,max=160)=>typeof x==='string'&&x.trim()?x.trim().slice(0,max):null;

function projectEnvironmentStrategyMatrix({environments=[],cells=[]}={}){
 const leaves=declaredLeaves();
 const envs=[...new Set((Array.isArray(environments)?environments:[])
  .map(e=>nb4Text(e,80)).filter(Boolean))].slice(0,50);
 const base={schemaVersion:1,kind:'dtl-environment-strategy-matrix',
  originalConditions:['80.d'],formed:true,contentMature:false,
  allStrategiesEvaluated:false,acceptanceRegistered:false,canTrade:false,
  registryScope:'source-enumerable-native-only',completeness:'pending-owner-ruling'};
 if(!envs.length)return {...base,status:'unknown',reason:'environments-not-declared',
  environments:[],strategies:leaves.length,matrix:[],suppliedCells:0,
  unknownCells:leaves.length*0};
 const known=new Set(leaves.map(l=>l.declaredKey));
 const byCell=new Map();let invalidCells=0,unregisteredCells=0;const dupCells=new Set();
 for(const c of Array.isArray(cells)?cells.slice(0,100000):[]){
  const k=JSON.stringify([c?.declaredKey,c?.environment]);
  if(!c||!known.has(c.declaredKey)||!envs.includes(c.environment)){unregisteredCells++;continue;}
  if(byCell.has(k)){dupCells.add(k);continue;}
  if(!nb4Hash64(c.evidenceHash)||!nb4Text(c.scope)
   ||(c.meanNetReturnPct!=null&&!(typeof c.meanNetReturnPct==='number'&&Number.isFinite(c.meanNetReturnPct)))
   ||(c.samples!=null&&!(Number.isSafeInteger(c.samples)&&c.samples>=0))){invalidCells++;continue;}
  byCell.set(k,c);}
 let supplied=0;
 const matrix=leaves.map(leaf=>({declaredKey:leaf.declaredKey,sourceId:leaf.sourceId,
  supportStatus:leaf.supportStatus,identityBasis:IDENTITY_BASIS,
  cells:Object.fromEntries(envs.map(env=>{
   const k=JSON.stringify([leaf.declaredKey,env]);const c=byCell.get(k);
   if(!c||dupCells.has(k))return [env,{status:dupCells.has(k)?'unknown-duplicate-cell':'unknown-not-supplied'}];
   supplied++;
   return [env,{status:'supplied-descriptive',evidenceHash:c.evidenceHash,
    scope:nb4Text(c.scope),samples:c.samples??null,
    meanNetReturnPct:c.meanNetReturnPct??null}];}))}));
 const totalCells=leaves.length*envs.length;
 return {...base,status:supplied?'descriptive-only':'unknown',environments:envs,
  strategies:leaves.length,totalCells,suppliedCells:supplied,
  unknownCells:totalCells-supplied,invalidCells,unregisteredCells,
  duplicateCells:dupCells.size,matrix,
  matrixFingerprint:crypto.createHash('sha256').update(JSON.stringify(
   matrix.map(m=>[m.declaredKey,Object.values(m.cells).map(c=>c.evidenceHash||c.status)]))).digest('hex'),
  limitations:['形成矩阵不等于矩阵内容成熟或全部策略已评价；缺格为unknown-not-supplied',
   '环境分箱口径待QS裁定，cell证据hash/scope由上游产物供给、本层不认证来源']};
}

function projectAllStrategyEvaluation({evaluations=[]}={}){
 const leaves=declaredLeaves();
 const known=new Map(leaves.map(l=>[l.declaredKey,l]));
 const byKey=new Map();let invalid=0,unregistered=0;const dup=new Set();
 for(const e of Array.isArray(evaluations)?evaluations.slice(0,100000):[]){
  if(!e||!known.has(e.declaredKey)){unregistered++;continue;}
  if(byKey.has(e.declaredKey)){dup.add(e.declaredKey);continue;}
  if(e.status==='evaluated'&&(!nb4Hash64(e.evidenceHash)||!nb4Text(e.scope))){invalid++;continue;}
  byKey.set(e.declaredKey,e);}
 const rows=leaves.map(leaf=>{
  const e=byKey.get(leaf.declaredKey);
  if(dup.has(leaf.declaredKey))return {declaredKey:leaf.declaredKey,sourceId:leaf.sourceId,
   supportStatus:leaf.supportStatus,status:'unknown-duplicate-evaluation'};
  if(e?.status==='evaluated')return {declaredKey:leaf.declaredKey,sourceId:leaf.sourceId,
   supportStatus:leaf.supportStatus,status:'evaluated-descriptive',
   evidenceHash:e.evidenceHash,scope:nb4Text(e.scope),
   samples:Number.isSafeInteger(e.samples)&&e.samples>=0?e.samples:null};
  return {declaredKey:leaf.declaredKey,sourceId:leaf.sourceId,
   supportStatus:leaf.supportStatus,
   status:leaf.supportStatus==='not-wired'?'pending-owner-ruling':'unknown-not-supplied'};});
 const evaluated=rows.filter(r=>r.status==='evaluated-descriptive').length;
 return {schemaVersion:1,kind:'dtl-all-strategy-evaluation',
  originalConditions:['80.e'],formed:true,
  status:evaluated?'descriptive-only':'unknown',
  registryScope:'source-enumerable-native-only',completeness:'pending-owner-ruling',
  declaredLeaves:leaves.length,evaluated,
  pendingOwnerRuling:rows.filter(r=>r.status==='pending-owner-ruling').length,
  unknownNotSupplied:rows.filter(r=>r.status.startsWith('unknown')).length,
  invalidEvaluations:invalid,unregisteredEvaluations:unregistered,
  allStrategiesIndependentlyVerified:false,acceptanceRegistered:false,canTrade:false,
  rows,
  limitations:['形成全策略评价汇编不等于全部策略已独立验证；未覆盖明列pending/unknown',
   '正式/研究策略最终分母待C/QS裁定，declaredKey不是正式策略编号']};
}
module.exports.projectEnvironmentStrategyMatrix=projectEnvironmentStrategyMatrix;
module.exports.projectAllStrategyEvaluation=projectAllStrategyEvaluation;
