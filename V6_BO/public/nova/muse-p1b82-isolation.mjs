// 181 内部 · P1-B 82 样本/后端契约隔离层（2026-12-19，#1149 本地隔离
// 新建，未推送/未合并/未部署/不签收）。
// 范围：224 重分中 P1-B 内部 92 条里除「后台集成/入口 10」外的 82 条
// = 研究样本 38 + research 后台 handler 16 + 账本写链/路由契约 28
// （docs/validation/fayo-224-reclassify-20261219.md §P1-B）。
// 本层只补隔离可自解部分，不冒充真实完成：
//  1) 样本 38：逐行管线（身份/窗口/来源绑定、去重冲突、防未来函数、
//     排除须给理由、原生/计算/估算/缺失分层、逐编号必填字段与命中
//     字段、跨行一致性如公平排名同口径指纹）；最小样本门槛只认调用
//     方可信注入，载荷自报 minSamples 剥离不用；样本不足恒
//     insufficient-samples 且比率停显，不冒充研究结论。
//  2) 后端 44：隔离内存 handler/账本状态机（路由+方法+权限字母、
//     幂等键同键同载荷重放不重复执行/异载荷冲突、expectedRevision
//     乐观并发、按可信 ctx 的 accountId 隔离、持仓/模拟盘/权威账本
//     写入→回读、预检令牌绑定证据批次、巡检只出告警不发通知）。
//     权限只认调用方 ctx.permissions，载荷自报 actor/permissions
//     剥离；RT 五条字母取标题明示（M/V/E），不发明字母语义。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0、
// acceptance 恒 not-formally-accepted；不操作真实账户、不发真实通知、
// 不回显 sampleId/敏感值；真实全集样本、真实回包、正式入口、主工程
// 签收仍属外部/验收层。未知编号（含集成 10 与外部 12）一律
// out-of-scope，不在本层冒充覆盖。
// 中央集成判定真源：样本包整包经 payloadRejection 核查（拒绝
// 信封不算样本）；后端写载荷只核 ok/success/error 信封键，
// locked/status 等业务字段不误杀（同 p3a ack 闸门口径分工）。
import { isolatedOwnerPermissions } from './muse-wiring-permissions.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  externalRemainder: '真实全集样本/真实回包/正式入口集成/主工程签收' });
const SECRET_KEY = /pass(word)?|token|secret|credential|private|api[-_]?key/i;

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
function hash53(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
    ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
    ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0))
    .toString(16).padStart(14, '0');
}
const fpOf = v => `${hash53(canon(v), 1)}-${hash53(canon(v), 2)}`;
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));
function stripSecrets(v, stripped = []) {
  if (Array.isArray(v)) return v.map(x => stripSecrets(x, stripped));
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    // previewToken 是本层签发的批次指纹（非凭据），不剥离。
    if (k !== 'previewToken' && SECRET_KEY.test(k)) {
      stripped.push(k); continue; }
    out[k] = stripSecrets(x, stripped);
  }
  return out;
}

// ================= 样本 38：逐编号规格 =================
// [必填字段（逐行）, 命中布尔字段]；公共行字段另见 COMMON_ROW。
const RESEARCH_SPECS = {
  '09.a': [['stageId', 'windowFrom', 'windowTo', 'legalData'], 'included'],
  '09.o': [['rejectionReason', 'outcomePct'], 'correctRejection'],
  '09.p': [['strategyId', 'baselinePct', 'recentPct'], 'degraded'],
  '09.r': [['anomalyType', 'quoteAgeSec'], 'missedDueAnomaly'],
  '41.c': [['selected', 'outcomePct'], 'outstandingMissed'],
  '41.d': [['excludedFromPool', 'exclusionReason', 'outcomePct'],
    'poorAfterExclusion'],
  '42.b': [['benchmarkPct', 'outcomePct', 'excessPct'], 'excessPositive'],
  '44.a': [['risePct', 'selected', 'missReason'], 'explained'],
  '45.a': [['filterId', 'outcomePct'], 'avoidedLoss'],
  '45.b': [['filterId', 'withFilterPct', 'withoutFilterPct'],
    'filterAddsValue'],
  '48.c': [['factorId', 'withPct', 'withoutPct'], 'effectiveFactor'],
  '48.e': [['factorId', 'withPct', 'withoutPct'], 'ineffectiveFactor'],
  '49.b': [['dataKind', 'withPct', 'withoutPct'], 'independentContribution'],
  '49.e': [['dataKind', 'withPct', 'withoutPct'], 'independentContribution'],
  '49.g': [['dataKind', 'withPct', 'withoutPct'], 'independentContribution'],
  '51.a': [['strategyId', 'dataFingerprint', 'score'], 'comparable'],
  '51.b': [['strategyId', 'windowFingerprint', 'score'], 'comparable'],
  '51.c': [['strategyId', 'benchmarkId', 'score'], 'comparable'],
  '51.d': [['strategyId', 'tradabilityFingerprint', 'score'], 'comparable'],
  '53.e': [['strategyId', 'regime', 'regimeControlled', 'baselinePct',
    'recentPct'], 'trueDegradation'],
  '16.a': [['auctionPct', 'openPct', 'minutesToWeak'], 'auctionFailed'],
  '16.b': [['validWindowMin', 'failureFeature'], 'withinValidWindow'],
  '20.a': [['sector', 'switchCount', 'fundMigrationPct'],
    'rotationDetected'],
  '21.a': [['segment', 'segmentReturnPct', 'benchmarkPct'], 'divergence'],
  '21.b': [['strategyId', 'segment', 'outcomePct'], 'adapted'],
  '22.b': [['volumeRatio', 'returnPct', 'regimeLabel'], 'classified'],
  '25.a': [['regimeLabel', 'breadthPct'], 'classified'],
  '17.a': [['intradayHighPct', 'closePct', 'volumeRatio', 'fundFlowPct'],
    'breakoutFailed'],
  '27.a': [['strategyId', 'regime', 'outcomePct'], 'positiveInRegime'],
  '28.a': [['strategyId', 'extremeRegime', 'outcomePct'], 'survived'],
  '31.a': [['strategyId', 'strategyKind', 'outcomePct'], 'validated'],
  '31.b': [['strategyId', 'strategyKind', 'outcomePct'], 'validated'],
  '32.j': [['patternId', 'tradable', 'fillRatePct', 'outcomePct'],
    'tradableValidated'],
  STR05: [['resonanceCount', 'singlePct', 'resonancePct'],
    'resonanceAddsValue'],
  MD17: [['sourceId', 'license', 'officialDocChecked', 'sampleRows'],
    'compliantCandidate'],
  MD18: [['prevTradeDate', 'hasDailyBar'], 'continuous'],
  '14.b': [['recommendCount', 'daysRecommended', 'outcomePct'], 'decayed'],
  '12.a': [['limitDownDays', 'turnoverPct', 'exitable'],
    'liquidityExhausted'],
};
export const P1B82_RESEARCH_IDS = Object.freeze(Object.keys(RESEARCH_SPECS));
// 跨行一致性：公平排名四条全行同指纹/同基准，否则不公平、整批拒绝。
const SAME_ACROSS_ROWS = { '51.a': 'dataFingerprint',
  '51.b': 'windowFingerprint', '51.c': 'benchmarkId',
  '51.d': 'tradabilityFingerprint' };
// 逐行语义复核（返回错误码或 null）：声称命中与数值自相矛盾即拒绝。
const TOL = 0.011;
const ROW_CHECKS = {
  '42.b': r => Math.abs(r.excessPct - (r.outcomePct - r.benchmarkPct)) > TOL
    || r.excessPositive !== (r.excessPct > 0) ? 'excess-mismatch' : null,
  '45.b': r => r.filterAddsValue
    !== (r.withFilterPct > r.withoutFilterPct) ? 'filter-value-mismatch'
    : null,
  '48.c': r => r.effectiveFactor
    !== (Math.abs(r.withPct - r.withoutPct) > 0.1)
    ? 'ablation-mismatch' : null,
  '48.e': r => r.ineffectiveFactor
    !== (Math.abs(r.withPct - r.withoutPct) <= 0.1)
    ? 'ablation-mismatch' : null,
  '49.b': r => r.dataKind !== 'fund' ? 'data-kind-mismatch' : null,
  '49.e': r => r.dataKind !== 'fundamental' ? 'data-kind-mismatch' : null,
  '49.g': r => r.dataKind !== 'history' ? 'data-kind-mismatch' : null,
  '53.e': r => r.trueDegradation && r.regimeControlled !== true
    ? 'degradation-not-regime-controlled' : null,
  '22.b': r => !['weak-rebound', 'trend-repair', 'risk-release',
    'true-reversal'].includes(r.regimeLabel) ? 'regime-label-unknown' : null,
  '25.a': r => !['bull', 'bear', 'range', 'weak-repair', 'strong-accel',
    'ebb', 'liquidity-contraction', 'other'].includes(r.regimeLabel)
    ? 'regime-label-unknown' : null,
  '31.a': r => r.strategyKind !== 'formal' ? 'strategy-kind-mismatch' : null,
  '31.b': r => r.strategyKind !== 'research'
    ? 'strategy-kind-mismatch' : null,
  '32.j': r => !(r.fillRatePct >= 0 && r.fillRatePct <= 100)
    || (r.tradableValidated && r.tradable !== true)
    ? 'tradability-mismatch' : null,
  STR05: r => r.resonanceAddsValue
    !== (r.resonancePct > r.singlePct) || !(r.resonanceCount >= 2)
    ? 'resonance-mismatch' : null,
  MD17: r => r.compliantCandidate && r.officialDocChecked !== true
    ? 'candidate-without-doc-check' : null,
  MD18: r => !(String(r.prevTradeDate) < String(r.tradeDate))
    || r.continuous !== (r.hasDailyBar === true)
    ? 'continuity-mismatch' : null,
  '41.c': r => r.selected !== false ? 'selected-row-in-missed-study' : null,
  '44.a': r => r.selected !== false ? 'selected-row-in-missed-study' : null,
};
const TIERS = ['native', 'computed', 'estimated', 'missing'];
const MAX_ROWS = 50000;

// 样本管线：ingest(id, payload, trusted)
// payload={rows,datasetId,source,window:{from,to}}（自报 minSamples 剥离）
// trusted={expectedDatasetId?,expectedSource?,minSamples?,asOf?}（可信注入）
export function ingestP1b82Samples(id, payload = {}, trusted = {}) {
  const out = { id, ...BASE, state: 'rejected', denominator: null,
    numerator: null, ratePct: null, errors: [], strippedSelfReported: [] };
  const spec = RESEARCH_SPECS[id];
  if (!spec) { out.state = 'out-of-scope';
    out.errors.push('not-in-p1b82-research38'); return out; }
  if (payloadRejection(payload)) {
    out.errors.push('envelope-rejected-by-truth-source');
    return out; }
  const [required, hitField] = spec;
  if (payload && 'minSamples' in payload)
    out.strippedSelfReported.push('minSamples');
  const { rows, datasetId, source, window: win } = payload ?? {};
  if (trusted.expectedDatasetId != null
    && datasetId !== trusted.expectedDatasetId)
    out.errors.push('dataset-mismatch');
  if (trusted.expectedSource != null && source !== trusted.expectedSource)
    out.errors.push('source-mismatch');
  if (!str(datasetId) || !str(source)) out.errors.push('identity-missing');
  const from = str(win?.from), to = str(win?.to);
  if (!from || !to || from > to) out.errors.push('window-invalid');
  if (!Array.isArray(rows) || !rows.length) out.errors.push('rows-empty');
  else if (rows.length > MAX_ROWS) out.errors.push('rows-too-many-must-shard');
  if (out.errors.length) return out;

  const seen = new Map(); let duplicates = 0, excluded = 0;
  const tierCounts = Object.fromEntries(TIERS.map(t => [t, 0]));
  const included = [];
  rows.forEach((r, i) => {
    const bad = c => out.errors.push(`row[${i}]:${c}`);
    if (!isObj(r)) return bad('not-object');
    if (r.excluded === true) {
      if (!str(r.exclusionReason) && id !== '41.d')
        return bad('excluded-without-reason');
      excluded++; return;
    }
    if (!str(r.sampleId)) return bad('sampleId-missing');
    if (!code6(r.code) && !str(r.subjectId) && !str(r.strategyId)
      && !str(r.sourceId) && !str(r.sector) && !str(r.patternId))
      return bad('subject-missing');
    if (!str(r.tradeDate) || r.tradeDate < from || r.tradeDate > to)
      return bad('tradeDate-outside-window');
    if (!TIERS.includes(r.tier)) return bad('tier-unknown');
    if (r.tier === 'missing') return bad('missing-tier-in-denominator');
    // 防未来函数：特征时点 ≤ 决策时点 < 结果时点（三者齐备才可验，
    // 缺任一即不可验、整批拒绝，不默认无未来函数）。
    const ts = v => fin(v) ? v : Date.parse(v);
    if (!fin(ts(r.featureAt)) || !fin(ts(r.decisionAt))
      || !fin(ts(r.outcomeAt))) return bad('timestamps-missing');
    if (ts(r.featureAt) > ts(r.decisionAt)
      || ts(r.outcomeAt) <= ts(r.decisionAt)) return bad('lookahead');
    for (const f of required)
      if (r[f] === undefined || r[f] === null || r[f] === '')
        return bad(`required-missing:${f}`);
    if (typeof r[hitField] !== 'boolean') return bad(`hit-not-boolean`);
    const rc = ROW_CHECKS[id]?.(r);
    if (rc) return bad(rc);
    const key = r.sampleId, fp = fpOf(r);
    if (seen.has(key)) {
      if (seen.get(key) !== fp) return bad('duplicate-conflict');
      duplicates++; return;
    }
    seen.set(key, fp); tierCounts[r.tier]++; included.push(r);
  });
  const sameKey = SAME_ACROSS_ROWS[id];
  if (sameKey && included.length
    && new Set(included.map(r => String(r[sameKey]))).size !== 1)
    out.errors.push(`fairness-mismatch:${sameKey}`);
  if (out.errors.length) return out; // 无效行不静默缩小分母

  out.denominator = included.length;
  out.numerator = included.filter(r => r[hitField]).length;
  out.excludedCount = excluded; out.duplicateCount = duplicates;
  out.tierCounts = tierCounts;
  out.datasetId = datasetId; out.source = source;
  out.contentFingerprint = fpOf(included.map(r => fpOf(r)).sort());
  const min = trusted.minSamples;
  if (!fin(min) || min < 1) {
    out.state = 'insufficient-samples';
    out.errors.push('minSamples-not-trusted-injected');
    return out; // 无可信门槛不给比率/结论
  }
  out.minSamples = min;
  if (included.length < min) { out.state = 'insufficient-samples';
    return out; }
  out.state = 'computed';
  out.ratePct = out.numerator / out.denominator * 100;
  // 估算行存在时结论范围降级，估算不冒充原生。
  out.conclusionScope = tierCounts.estimated > 0
    ? 'given-rows-including-estimated' : 'given-rows-only';
  const outcomes = included.map(r => r.outcomePct).filter(fin);
  out.meanOutcomePct = outcomes.length === included.length
    ? outcomes.reduce((a, b) => a + b, 0) / outcomes.length : null;
  return out;
}

// ================= 后端 44：契约表 =================
// [route, action, kind, 权限字母]；kind: research/holdings/paper/
// authority/route。字母：E=edit 类写、V=view 类读（仅作字母匹配，
// 语义真值归治理层）；RT 五条逐方法字母见 RT_MATRIX。
const CONTRACTS = {
  FN095: ['/api/research/adaptive-market', 'adaptiveRun', 'research', 'E'],
  FN096: ['/api/research/complete-run', 'complete', 'research', 'E'],
  FN099: ['/api/learn-status', 'learnRun', 'research', 'E'],
  FN103: ['/api/research/scan', 'scan', 'research', 'E'],
  FN104: ['/api/research/ledger', 'ledger', 'research', 'E'],
  FN106: ['/api/research/cache-ledger', 'cacheLedger', 'research', 'E'],
  FN109: ['/api/research/disk-ledger', 'diskLedger', 'research', 'E'],
  FN111: ['/api/research/observed-regime', 'observedRegime', 'research', 'E'],
  FN113: ['/api/research/live-market', 'liveMarket', 'research', 'E'],
  FN116: ['/api/reference-strategy-research', 'nativeDaily', 'research', 'E'],
  FN117: ['/api/research/import-workbook', 'workbook', 'research', 'E'],
  FN090: ['/api/research/strategy36/observe', 'strategy36Observe',
    'research', 'E'],
  FN115: ['/api/research/rule-comparison', 'ruleComparison', 'research', 'E'],
  FN110: ['/api/research/history-refresh', 'historyRefresh', 'research', 'E'],
  FN114: ['/api/research/decision-pipeline', 'decisionPipeline',
    'research', 'E'],
  FN107: ['/api/research/disk-save', 'diskSave', 'research', 'E'],
  FN022: ['/api/holdings', 'add', 'holdings', 'E'],
  FN023: ['/api/holdings', 'update', 'holdings', 'E'],
  FN024: ['/api/holdings', 'remove', 'holdings', 'E'],
  FN025: ['/api/holdings', 'removeMany', 'holdings', 'E'],
  FN026: ['/api/holdings', 'clear', 'holdings', 'E'],
  FN027: ['/api/holdings', 'mute', 'holdings', 'E'],
  FN028: ['/api/holdings', 'setlocked', 'holdings', 'E'],
  FN029: ['/api/holdings', 'lock', 'holdings', 'E'],
  FN030: ['/api/holdings', 'capital', 'holdings', 'E'],
  FN031: ['/api/holdings', 'cfg', 'holdings', 'E'],
  FN032: ['/api/holdings', 'check', 'holdings', 'E'],
  FN035: ['/api/paper', 'reset', 'paper', 'E'],
  FN036: ['/api/paper', 'setInitial', 'paper', 'E'],
  FN037: ['/api/paper', 'setInitialKeep', 'paper', 'E'],
  FN038: ['/api/paper', 'repairPositions', 'paper', 'E'],
  FN039: ['/api/paper', 'archivePhantomTrades', 'paper', 'E'],
  FN040: ['/api/research/order-account', 'read', 'authority', 'V'],
  FN042: ['/api/research/order-account', 'configure', 'authority', 'E'],
  FN043: ['/api/research/order-account', 'settle', 'authority', 'E'],
  FN044: ['/api/research/order-account', 'preview-risk-evidence-import',
    'authority', 'E'],
  FN045: ['/api/research/order-account', 'import-risk-evidence-batch',
    'authority', 'E'],
  FN046: ['/api/research/order-account', 'risk-evidence-status',
    'authority', 'V'],
  FN097: ['/api/research/paper-account', 'historicalPaper', 'authority', 'E'],
};
const RT_MATRIX = {
  RT041: ['/api/opportunity-radar', { GET: 'M', POST: 'E' }],
  RT042: ['/api/opportunity-radar/receiver', { GET: 'V', POST: 'V' }],
  RT011: ['/api/decision-center/account-summary', { GET: 'E' }],
  RT065: ['/api/research/decision-pipeline', { POST: 'E' }],
  RT071: ['/api/research/eastmoney-breadth', { POST: 'E' }],
};
export const P1B82_BACKEND_IDS = Object.freeze(
  [...Object.keys(CONTRACTS), ...Object.keys(RT_MATRIX)]);
export const P1B82_IDS = Object.freeze(
  [...P1B82_RESEARCH_IDS, ...P1B82_BACKEND_IDS]);
export function p1b82Contract(id) {
  if (RESEARCH_SPECS[id]) return { id, group: 'research38',
    required: [...RESEARCH_SPECS[id][0]], hitField: RESEARCH_SPECS[id][1] };
  if (CONTRACTS[id]) { const [route, action, kind, letter] = CONTRACTS[id];
    return { id, group: kind, method: 'POST', route, action, letter }; }
  if (RT_MATRIX[id]) { const [route, methods] = RT_MATRIX[id];
    return { id, group: 'route', route, methods: { ...methods } }; }
  return null;
}

const IMPORT_IDS = new Set(['FN103', 'FN104', 'FN111', 'FN116', 'FN117',
  'FN090', 'FN115', 'FN097']);
// 真实日历日期（YYYY-MM-DD 且月日存在），非任意字符串比较。
const dateOk = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v))
    return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime())
    && d.toISOString().slice(0, 10) === v;
};
// handler16 逐条行校验（326 波次 12 路 C2c）：导入/对照类不再
// 「任意对象行」通用放行，空行/缺身份字段如实拒绝。FN097 属
// 权威面不在此表，保持原通用口径不越界改动。
const ROW_RULES = {
  FN103: r => code6(r.code),                       // 历史扫描逐股
  FN104: r => code6(r.code) && fin(r.equity),      // 历史账本逐股权益
  FN111: r => !!str(r.regime) && dateOk(r.from),   // 市场环境区间
  FN116: r => code6(r.code) && dateOk(r.tradeDate), // 原生逐日
  FN117: r => code6(r.code),                       // 表格导入逐股
  FN090: r => code6(r.code) && !!str(r.rule),      // 36 规则采集评估
  FN115: r => !!str(r.system) && fin(r.score),     // 四体系对照
};
function validateResearch(id, p) {
  // 返回 {error} 或 {result}；逐 handler 最小真实校验，不做通用放行。
  if (IMPORT_IDS.has(id)) {
    if (!Array.isArray(p.rows) || !p.rows.length)
      return { error: 'rows-required' };
    if (p.rows.some(r => !isObj(r))) return { error: 'rows-not-objects' };
    const rule = ROW_RULES[id];
    if (rule && p.rows.some(r => !rule(r)))
      return { error: `rows-invalid:${id}` };
    // 对照须至少两个不同体系，单体系不构成对照。
    if (id === 'FN115'
      && new Set(p.rows.map(r => r.system.trim())).size < 2)
      return { error: 'comparison-systems-required' };
    return { result: { rowCount: p.rows.length,
      rowsFingerprint: fpOf(p.rows.map(r => fpOf(r)).sort()) } };
  }
  switch (id) {
    case 'FN095': case 'FN096': case 'FN099':
      if (!str(p.datasetId) || !dateOk(p.window?.from)
        || !dateOk(p.window?.to) || p.window.from > p.window.to)
        return { error: 'window-required' };
      return { result: { datasetId: p.datasetId, window: p.window } };
    case 'FN106': case 'FN109': { // 内存/磁盘回测账本：权益勾稽
      if (!fin(p.cash) || !fin(p.marketValue) || !fin(p.equity))
        return { error: 'ledger-fields-required' };
      if (Math.abs(p.equity - p.cash - p.marketValue) > 0.01)
        return { error: 'equity-mismatch' };
      return { result: { equity: p.equity,
        storage: id === 'FN106' ? 'memory-isolated' : 'disk-isolated' } };
    }
    case 'FN113': { // 市场与候选交集：逐代码复算，空集不算执行
      if (!Array.isArray(p.marketCodes) || !p.marketCodes.length
        || !Array.isArray(p.candidateCodes) || !p.candidateCodes.length
        || ![...p.marketCodes, ...p.candidateCodes].every(code6))
        return { error: 'codes-required' };
      const m = new Set(p.marketCodes);
      const hit = [...new Set(p.candidateCodes)].filter(c => m.has(c));
      return { result: { intersection: hit.sort(),
        candidateCount: new Set(p.candidateCodes).size } };
    }
    case 'FN110':
      if (!dateOk(p.from) || !dateOk(p.to) || p.from > p.to)
        return { error: 'range-required' };
      return { result: { from: p.from, to: p.to, refreshed: 'isolated-only' } };
    case 'FN114': { // 研究主链阶段顺序不可倒退/跳步自报完成
      const stages = ['market', 'scan', 'judgement', 'pool', 'evidence'];
      if (!Array.isArray(p.stages) || !p.stages.length
        || p.stages.some((s, i) => s !== stages[i]))
        return { error: 'stage-order-invalid' };
      // 字段名 stagesComplete 而非 complete：result.complete=false
      // 会被中央信封真源 payloadRejection 判为不完整信封拒绝，
      // 导致委托已执行却不入执行日志、重启重放序号不一致而
      // 日志 corrupt（326 波次 12 路实测）。业务语义不变。
      return { result: { stages: [...p.stages],
        stageCount: p.stages.length,
        stagesComplete: p.stages.length === stages.length } };
    }
    case 'FN107': { // 保存 K 线缓存：OHLC 物理域逐根校验
      if (!code6(p.code) || !Array.isArray(p.bars) || !p.bars.length)
        return { error: 'bars-required' };
      for (const b of p.bars)
        if (!isObj(b) || ![b.open, b.high, b.low, b.close].every(fin)
          || b.high < Math.max(b.open, b.close)
          || b.low > Math.min(b.open, b.close) || b.low <= 0
          || (b.volume !== undefined
            && (!fin(b.volume) || b.volume < 0)))
          return { error: 'bar-invalid' };
      return { result: { code: p.code, barCount: p.bars.length,
        savedTo: 'isolated-cache' } };
    }
    default: return { error: 'unhandled' };
  }
}

export function createP1b82IsolatedBackend() {
  const accounts = new Map(); // accountId -> state（隔离内存，不落真实账）
  const stateOf = acct => {
    if (!accounts.has(acct)) accounts.set(acct, {
      revision: 0, holdings: new Map(), capital: null, cfg: {},
      paper: { initial: null, cash: null, positions: [], trades: [],
        archivedTrades: [] },
      authority: { limits: {}, settlements: [], evidence: [],
        previews: new Map() },
      research: new Map(), receipts: new Map(), idem: new Map() });
    return accounts.get(acct);
  };
  const reject = (id, code, extra = {}) => ({ id, ...BASE,
    state: 'rejected', error: code, ...extra });

  function applyHoldings(id, st, p) {
    const need = c => code6(c) ? null : 'code6-required';
    switch (CONTRACTS[id][1]) {
      case 'add': {
        if (need(p.code) || !fin(p.qty) || p.qty <= 0 || !fin(p.cost)
          || p.cost <= 0) return { error: 'holding-fields-invalid' };
        if (st.holdings.has(p.code)) return { error: 'holding-exists' };
        st.holdings.set(p.code, { code: p.code, qty: p.qty, cost: p.cost,
          muted: false, locked: false });
        return { result: { holding: clone(st.holdings.get(p.code)) } };
      }
      case 'update': {
        const h = st.holdings.get(p.code);
        if (!h) return { error: 'holding-not-found' };
        if (p.qty !== undefined && (!fin(p.qty) || p.qty < 0))
          return { error: 'qty-invalid' };
        if (p.cost !== undefined && (!fin(p.cost) || p.cost <= 0))
          return { error: 'cost-invalid' };
        if (p.qty !== undefined) h.qty = p.qty;
        if (p.cost !== undefined) h.cost = p.cost;
        return { result: { holding: clone(h) } };
      }
      case 'remove':
        if (!st.holdings.delete(p.code))
          return { error: 'holding-not-found' };
        return { result: { removed: p.code } };
      case 'removeMany': {
        if (!Array.isArray(p.codes) || !p.codes.every(code6))
          return { error: 'codes-required' };
        const missing = p.codes.filter(c => !st.holdings.has(c));
        if (missing.length) return { error: 'holding-not-found', missing };
        p.codes.forEach(c => st.holdings.delete(c));
        return { result: { removed: [...p.codes] } };
      }
      case 'clear': { const n = st.holdings.size; st.holdings.clear();
        return { result: { cleared: n } }; }
      case 'mute': case 'setlocked': case 'lock': {
        const h = st.holdings.get(p.code);
        if (!h) return { error: 'holding-not-found' };
        const field = CONTRACTS[id][1] === 'mute' ? 'muted' : 'locked';
        const val = CONTRACTS[id][1] === 'lock' ? true : p[field];
        if (typeof val !== 'boolean') return { error: `${field}-not-boolean` };
        h[field] = val;
        return { result: { holding: clone(h) } };
      }
      case 'capital':
        if (!fin(p.capital) || p.capital < 0)
          return { error: 'capital-invalid' };
        st.capital = p.capital;
        return { result: { capital: st.capital } };
      case 'cfg': {
        if (!isObj(p.cfg)) return { error: 'cfg-required' };
        for (const [k, v] of Object.entries(p.cfg))
          if (!fin(v) || v < 0) return { error: `cfg-invalid:${k}` };
        st.cfg = { ...st.cfg, ...p.cfg };
        return { result: { cfg: clone(st.cfg) } };
      }
      case 'check': { // 巡检只出隔离告警，绝不发真实通知
        if (!isObj(p.prices)) return { error: 'prices-required' };
        const limit = fin(st.cfg.maxDrawdownPct)
          ? st.cfg.maxDrawdownPct : null;
        const alerts = [];
        for (const h of st.holdings.values()) {
          const price = p.prices[h.code];
          if (!fin(price)) { alerts.push({ code: h.code,
            kind: 'price-missing' }); continue; }
          const dd = (price / h.cost - 1) * 100;
          if (limit !== null && dd <= -limit && !h.muted)
            alerts.push({ code: h.code, kind: 'drawdown',
              drawdownPct: dd });
        }
        return { result: { alerts, notifySent: false,
          channel: 'isolated-none' } };
      }
      default: return { error: 'unhandled' };
    }
  }

  function applyPaper(id, st, p) {
    const pp = st.paper;
    switch (CONTRACTS[id][1]) {
      case 'reset':
        st.paper = { initial: pp.initial, cash: pp.initial,
          positions: [], trades: [], archivedTrades: pp.archivedTrades };
        return { result: { paper: clone(st.paper) } };
      case 'setInitial': case 'setInitialKeep': {
        if (!fin(p.initial) || p.initial <= 0)
          return { error: 'initial-invalid' };
        const keep = CONTRACTS[id][1] === 'setInitialKeep';
        st.paper = { initial: p.initial,
          cash: keep ? pp.cash : p.initial,
          positions: keep ? pp.positions : [],
          trades: keep ? pp.trades : [],
          archivedTrades: pp.archivedTrades };
        return { result: { paper: clone(st.paper) } };
      }
      case 'repairPositions': { // 以权威账面为准修复，差异逐项列明
        if (!Array.isArray(p.ledgerPositions)
          || p.ledgerPositions.some(x => !isObj(x) || !code6(x.code)
            || !fin(x.qty) || x.qty < 0))
          return { error: 'ledger-positions-invalid' };
        const before = new Map(pp.positions.map(x => [x.code, x.qty]));
        const diffs = p.ledgerPositions
          .filter(x => before.get(x.code) !== x.qty)
          .map(x => ({ code: x.code, before: before.get(x.code) ?? null,
            after: x.qty }));
        pp.positions = clone(p.ledgerPositions);
        return { result: { diffs, positions: clone(pp.positions) } };
      }
      case 'archivePhantomTrades': { // 虚假交易：标记 phantom 或无对应
        // 持仓且未结算者归档，不静默删除（归档区可回读）。
        const held = new Set(pp.positions.map(x => x.code));
        const phantom = pp.trades.filter(t => t.phantom === true
          || (!held.has(t.code) && t.settled !== true));
        pp.trades = pp.trades.filter(t => !phantom.includes(t));
        pp.archivedTrades.push(...phantom);
        return { result: { archived: phantom.length,
          activeTrades: pp.trades.length } };
      }
      default: return { error: 'unhandled' };
    }
  }

  function applyAuthority(id, st, p) {
    const au = st.authority;
    switch (CONTRACTS[id][1]) {
      case 'read':
        return { result: { limits: clone(au.limits),
          settlements: clone(au.settlements),
          evidenceCount: au.evidence.length } };
      case 'configure': {
        if (!isObj(p.limits) || !Object.keys(p.limits).length
          || Object.values(p.limits).some(v => !fin(v) || v < 0))
          return { error: 'limits-invalid' };
        au.limits = { ...au.limits, ...p.limits };
        return { result: { limits: clone(au.limits) } };
      }
      case 'settle': {
        if (!str(p.date) || !fin(p.cash) || !fin(p.marketValue)
          || !fin(p.equity)) return { error: 'settle-fields-required' };
        if (Math.abs(p.equity - p.cash - p.marketValue) > 0.01)
          return { error: 'equity-mismatch' };
        const row = { date: p.date, cash: p.cash,
          marketValue: p.marketValue, equity: p.equity };
        au.settlements.push(row);
        return { result: { settlement: clone(row) } };
      }
      case 'preview-risk-evidence-import': {
        if (!Array.isArray(p.evidence) || !p.evidence.length
          || p.evidence.some(e => !isObj(e) || !str(e.kind)
            || !str(e.ref))) return { error: 'evidence-invalid' };
        if (!Array.isArray(p.requiredKinds) || !p.requiredKinds.length)
          return { error: 'required-kinds-required' };
        const token = fpOf({ evidence: p.evidence,
          requiredKinds: p.requiredKinds });
        au.previews.set(token, { evidence: clone(p.evidence),
          requiredKinds: [...p.requiredKinds], consumed: false });
        return { result: { previewToken: token,
          evidenceCount: p.evidence.length } };
      }
      case 'import-risk-evidence-batch': {
        const pv = au.previews.get(p.previewToken);
        if (!pv) return { error: 'preview-not-found' };
        if (pv.consumed) return { error: 'preview-already-consumed' };
        if (fpOf({ evidence: p.evidence,
          requiredKinds: pv.requiredKinds }) !== p.previewToken)
          return { error: 'evidence-differs-from-preview' };
        pv.consumed = true;
        au.evidence.push(...clone(p.evidence));
        au.requiredKinds = pv.requiredKinds;
        return { result: { imported: p.evidence.length,
          evidenceCount: au.evidence.length } };
      }
      case 'risk-evidence-status': {
        const required = au.requiredKinds ?? p.requiredKinds;
        if (!Array.isArray(required) || !required.length)
          return { error: 'required-kinds-unknown' };
        const have = new Set(au.evidence.map(e => e.kind));
        const missingKinds = required.filter(k => !have.has(k));
        return { result: { complete: missingKinds.length === 0,
          missingKinds, evidenceCount: au.evidence.length } };
      }
      case 'historicalPaper': { // FN097 走 research 导入校验（rows）
        const v = validateResearch(id, p);
        return v.error ? v : { result: { ...v.result,
          accountKind: 'historical-isolated' } };
      }
      default: return { error: 'unhandled' };
    }
  }

  // dispatch(id, req, ctx)：req={method,route,payload,idempotencyKey,
  // expectedRevision}；ctx={accountId,permissions[]} 为可信注入。
  function dispatch(id, req = {}, ctx = {}) {
    if (RT_MATRIX[id]) {
      const [route, methods] = RT_MATRIX[id];
      if (req.route !== route) return reject(id, 'route-mismatch');
      const letter = methods[req.method];
      if (!letter) return reject(id, 'method-not-allowed');
      const perms = isolatedOwnerPermissions(ctx);
      const requiredLetter = letter === 'V' ? 'E' : letter;
      if (!perms.includes(requiredLetter))
        return reject(id, 'permission-denied', { requiredLetter });
      return { id, ...BASE, state: 'allowed-isolated', route,
        method: req.method, letter };
    }
    const c = CONTRACTS[id];
    if (!c) return { id, ...BASE, state: 'out-of-scope',
      error: 'not-in-p1b82-backend44' };
    const [route, action, kind, letter] = c;
    if (req.method !== 'POST') return reject(id, 'method-not-allowed');
    if (req.route !== route) return reject(id, 'route-mismatch');
    if (req.action !== undefined && req.action !== action)
      return reject(id, 'action-mismatch');
    if (!isolatedOwnerPermissions(ctx).includes('E'))
      return reject(id, 'permission-denied', { requiredLetter: 'E' });
    if (!str(ctx.accountId)) return reject(id, 'account-context-missing');
    const stripped = [];
    const payload = stripSecrets(isObj(req.payload) ? req.payload : {},
      stripped);
    for (const k of ['actor', 'permissions', 'accountId'])
      if (k in payload) { delete payload[k]; stripped.push(k); }
    // 判定真源信封门：写载荷自带 ok=false/success=false/error
    // 拒绝信封零执行；locked/status 业务字段不在核查集不误杀。
    const envelope = {};
    for (const k of ['ok', 'success', 'error'])
      if (k in payload) envelope[k] = payload[k];
    if (payloadRejection(envelope))
      return reject(id, 'envelope-rejected-by-truth-source');
    const st = stateOf(ctx.accountId);
    const readOnly = letter === 'V';
    if (!readOnly) {
      if (!str(req.idempotencyKey))
        return reject(id, 'idempotency-key-required');
      const prior = st.idem.get(req.idempotencyKey);
      if (prior) {
        if (prior.fingerprint !== fpOf({ id, payload }))
          return reject(id, 'idempotency-key-conflict');
        return { ...clone(prior.receipt), replayed: true };
      }
      if (req.expectedRevision !== undefined
        && req.expectedRevision !== st.revision)
        return reject(id, 'revision-conflict',
          { currentRevision: st.revision });
    }
    const applied = kind === 'research' ? validateResearch(id, payload)
      : kind === 'holdings' ? applyHoldings(id, st, payload)
      : kind === 'paper' ? applyPaper(id, st, payload)
      : applyAuthority(id, st, payload);
    if (applied.error) return reject(id, applied.error,
      applied.missing ? { missing: applied.missing } : {});
    if (!readOnly) st.revision++;
    if (kind === 'research')
      st.research.set(id, { action, result: clone(applied.result),
        revision: st.revision });
    const receipt = { id, ...BASE, state: 'executed-isolated', route,
      action, revision: st.revision, result: applied.result,
      ...(stripped.length ? { strippedSelfReported: stripped } : {}) };
    receipt.receiptId = fpOf({ acct: ctx.accountId, id,
      rev: st.revision, payload });
    st.receipts.set(receipt.receiptId, clone(receipt));
    if (!readOnly) st.idem.set(req.idempotencyKey,
      { fingerprint: fpOf({ id, payload }), receipt: clone(receipt) });
    return receipt;
  }

  // 回读：仅同 accountId 可读自己的收据/快照，跨账号一律 not-found。
  function readback(receiptId, ctx = {}) {
    if (!str(ctx.accountId)) return reject(null, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(null, 'permission-denied');
    const st = accounts.get(ctx.accountId);
    const r = st?.receipts.get(receiptId);
    return r ? { ...clone(r), readback: true }
      : reject(null, 'receipt-not-found');
  }
  function snapshot(ctx = {}) {
    if (!str(ctx.accountId)) return reject(null, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(null, 'permission-denied');
    const st = stateOf(ctx.accountId);
    return { ...BASE, state: 'snapshot-isolated', revision: st.revision,
      holdings: [...st.holdings.values()].map(clone),
      capital: st.capital, cfg: clone(st.cfg), paper: clone(st.paper),
      authority: { limits: clone(st.authority.limits),
        settlements: clone(st.authority.settlements),
        evidenceCount: st.authority.evidence.length },
      research: Object.fromEntries([...st.research].map(
        ([k, v]) => [k, clone(v)])) };
  }
  return { dispatch, readback, snapshot };
}
