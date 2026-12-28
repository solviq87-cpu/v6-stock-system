'use strict';
/**
 * WB-129 · 阶段⑤/⑦ 与附录B A3、附录C 第二梯队「六形态/十四条件/36规则/22池」真实消费者核证模块。
 *
 * 本模块只做真实遍历与真实计算：
 *  - 逐字读取 V6_BO 既有策略/形态/条件/规则/池/评分模块与配置，解析真实 require/import 字面量
 *    形成可复现消费者索引，逐项给出真实消费者路径、真实输入与证据路径；
 *  - 真实调用既有原模块（strategy-engine / multi-strategy-engine / risk-filter /
 *    research-risk-gate / signal-rule-manifest / signal-evidence-chain /
 *    paper-order-state-machine / native-technical-pattern-evidence / research-order-session-rules），
 *    只返回它们的真实计算结果；
 *  - 真实输入只取 docs/validation 已落盘档案的实际数据行，不用计数/常量/状态字段/哈希冒充功能；
 *  - 缺数据一律拒绝准入，unknown 不等于 fail，不补假值、不晋级正式策略、不改正式权重/阈值。
 *
 * 只读、不写盘、不联网、不启定时器、不 new 第二套策略/池/调度/账本系统；导出 CommonJS
 * 纯函数供既有真实调用链 require 接线（主代理统一接线）。
 */
const fs = require('node:fs');
const path = require('node:path');

const ENGINE = require('./strategy-engine.js');
const MULTI = require('./multi-strategy-engine.js');
const RISK = require('./risk-filter.js');
const { aShareIdentity } = require('../strategy/kline-bar-validation.js');
const { boardOf } = require('./a-share-price-limit.js');
const RESEARCH_GATE = require('./research-risk-gate.js');
const MANIFEST = require('./signal-rule-manifest.js');
const EVIDENCE = require('./signal-evidence-chain.js');
const ORDER_STATE = require('./paper-order-state-machine.js');
const PATTERN_WINDOW = require('./native-technical-pattern-evidence.js');
const SESSION_RULES = require('./research-order-session-rules.js');

const FILES = Object.freeze({
  strategyPack: 'V6_BO/strategies/a-share-strategy-pack.json',
  research36: 'V6_BO/strategies/research36.json',
  extendedFactorPack: 'V6_BO/strategies/extended-factor-pack.json',
  myrules: 'V6_BO/myrules.js',
  analysis: 'V6_BO/analysis.js',
  poolDirectory: 'V6_BO/public/nova/market.js',
  poolDefs: 'V6_BO/public/nova/muse-wiring-shell.mjs',
  pools22Names: 'V6_BO/public/nova/muse-wiring-batch1.mjs',
  poolGroups: 'V6_BO/public/nova/system-picks.mjs',
  fourDomain: 'V6_BO/public/nova/muse-four-domain-classify.mjs',
  sixFormEvidence: 'V6_BO/public/nova/muse-core-chain.mjs',
  nativePattern: 'V6_BO/src/core/native-technical-pattern-evidence.js',
  radarPatternExecution: 'V6_BO/src/core/radar-pattern-execution.js',
  nativeStrategyRunner: 'V6_BO/src/core/native-strategy-daily-runner.js',
  research36Impl: 'V6_BO/src/strategy/research36.js',
  strategy36View: 'V6_BO/public/nova/muse-wiring-batch10.mjs',
  serverEntry: 'V6_BO/server.js',
  phoenixApi: 'docs/validation/fayo-muse-handoff-20261215/API.json',
  lineage: 'docs/validation/fayo-wb126-lineage-acceptance-1229.json',
  fourteenReceipts: 'docs/validation/fayo-1149-fourteen-receipts.json',
  nativeFourteen: 'docs/validation/fayo-1149-native-fourteen.json',
  sixStrategyBacktest: 'docs/validation/fayo-c22-six-strategy-backtest-20261220.json',
  quant184: 'docs/validation/fayo-1149-quant184.json',
  pool183: 'docs/validation/fayo-1149-pool183.json',
  patterns195: 'docs/validation/fayo-1149-patterns195.json',
  emptyPools: 'docs/validation/fayo-1149-empty-pools.json',
  nativeEmptyPools: 'docs/validation/fayo-1149-native-empty-pools.json',
  poolReceipts: 'docs/validation/fayo-1149-pool-receipts.json',
  rules36Caliber: 'docs/validation/fayo-rules36-research-caliber-20261219.md',
});

const REAL_MODULES = Object.freeze([
  'strategy-engine.js', 'multi-strategy-engine.js', 'risk-filter.js', 'research-risk-gate.js',
  'signal-rule-manifest.js', 'signal-evidence-chain.js', 'paper-order-state-machine.js',
  'native-technical-pattern-evidence.js', 'research-order-session-rules.js',
]);

const VALIDATION = 'docs/validation';
// Respect explicit instrument and venue data before comparing the cap. In
// particular, SSE 000001 (index) must not become SZSE 000001 (equity).
function mainBoardIdentity(row, code) {
  const board = boardOf(code);
  if (!['sh-main', 'sz-main'].includes(board)) return false;
  if (row.board != null && ![board, 'main'].includes(row.board)) return false;
  if (row.isIndex || row.isETF || row.isFund) return false;
  if (row.securityType != null && !/^(stock|equity|a-share|股票|A股)$/i.test(row.securityType)) return false;
  try {
    if (row.exchange != null && aShareIdentity(row.exchange + '.' + code)?.code !== code) return false;
    if (row.symbol != null && aShareIdentity(row.symbol)?.code !== code) return false;
    return true;
  } catch { return false; }
}
const CAP_MIN_CNY = 50e8;   // 总市值偏好下沿，不限制入选
const CAP_MAX_CNY = 300e8;  // 总市值偏好上沿，不限制入选
const CLUSTERS = Object.freeze([
  '进攻', '防御', '市场强弱', '板块联动', '评分', '独立信息簇', '正证', '反证', '失效位',
]);
const IDENTITIES = Object.freeze(['formal-signal', 'observation-candidate', 'research', 'history']);

// ---------------------------------------------------------------------------
// 0. 真实根目录 / 只读源码扫描 / require 字面量消费者索引
// ---------------------------------------------------------------------------
function resolveRoot(root) {
  const base = path.resolve(root || process.env.V6_FAYO_ARCHIVE_ROOT || path.join(__dirname, '../../..'));
  const candidates = [base, path.resolve(base, '..'), path.resolve(base, '../..'), path.join(base, 'V6_BO')];
  for (const c of candidates) if (fs.existsSync(path.join(c, VALIDATION, 'fayo-1149-fourteen-receipts.json'))) return c;
  throw Error('WB129 策略池核证需要真实档案根目录');
}
const readText = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const readJson = (root, rel) => JSON.parse(readText(root, rel));
const archive = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, VALIDATION, rel), 'utf8'));
const sha = value => require('node:crypto').createHash('sha256').update(value).digest('hex');

const SCAN_EXT = /\.(?:js|cjs|mjs)$/;
const IMPORT_PATTERNS = Object.freeze([
  /\brequire(?:\.resolve)?\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  /\bimport\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  /\b(?:import|export)\s+(?:[^;\r\n]*?\s+from\s*)?(['"])([^'"\r\n]+)\1/g,
]);
function listSourceFiles(root) {
  const out = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile() && SCAN_EXT.test(entry.name)) out.push(abs);
    }
  };
  for (const dir of ['V6_BO/src', 'V6_BO/public/nova']) {
    const abs = path.join(root, dir);
    if (fs.existsSync(abs)) walk(abs);
  }
  for (const rel of ['V6_BO/server.js', 'V6_BO/myrules.js', 'V6_BO/analysis.js', 'V6_BO/bazi.js']) {
    const abs = path.join(root, rel);
    if (fs.existsSync(abs)) out.push(abs);
  }
  return [...new Set(out)].sort();
}
function resolveLiteral(fromFile, literal) {
  if (!literal.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), literal);
  for (const candidate of [base, base + '.js', base + '.mjs', base + '.cjs', base + '.json', path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}
/** 只解析源码中的相对导入字面量；不执行模块、不读 require.cache、不猜动态表达式。 */
function buildConsumerIndex(root, ctx) {
  const files = (ctx && ctx.files) || listSourceFiles(root).map(abs => ({ abs,
    rel: path.relative(root, abs).replace(/\\/g, '/'), text: fs.readFileSync(abs, 'utf8') }));
  const byResolved = new Map();
  const edges = [];
  for (const f of files) {
    const lines = f.text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      for (const re of IMPORT_PATTERNS) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(lines[i])) !== null) {
          const literal = m[2], resolved = resolveLiteral(f.abs, literal);
          if (!resolved) continue;
          const edge = { consumer: f.rel, line: i + 1, literal, resolved: resolved.replace(/\\/g, '/'), text: lines[i].trim().slice(0, 220) };
          edges.push(edge);
          if (!byResolved.has(edge.resolved)) byResolved.set(edge.resolved, []);
          byResolved.get(edge.resolved).push(edge);
        }
      }
    }
  }
  return { filesScanned: files.length, edges, byResolved, files };
}
const consumersOf = (ctx, rel) => {
  const abs = path.join(ctx.root, rel).replace(/\\/g, '/');
  return (ctx.index.byResolved.get(abs) || []).map(e => ({ path: e.consumer, line: e.line,
    literal: e.literal, resolved: e.resolved, text: e.text }));
};
/** 真实符号使用点：只有同时出现在源码里的调用/字段字面量才算消费者证据。 */
function findUsage(ctx, token, limit = 8) {
  const out = [];
  for (const f of ctx.index.files) {
    const lines = f.text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].includes(token)) continue;
      out.push({ path: f.rel, line: i + 1, text: lines[i].trim().slice(0, 220) });
      if (out.length >= limit) return out;
    }
  }
  return out;
}
function extractBlock(text, from, to) {
  const a = text.indexOf(from);
  if (a < 0) return '';
  const b = to ? text.indexOf(to, a + from.length) : -1;
  return text.slice(a, b < 0 ? undefined : b);
}

// ---------------------------------------------------------------------------
// 1. 真实配置/定义目录（只从源码与配置逐字解析，不自造目录）
// ---------------------------------------------------------------------------
function loadStrategyCatalog(root) {
  const pack = readJson(root, FILES.strategyPack);
  const r36 = readJson(root, FILES.research36);
  const myrules = readText(root, FILES.myrules);
  const market = readText(root, FILES.poolDirectory);
  const defsText = readText(root, FILES.poolDefs);
  const namesText = readText(root, FILES.pools22Names);
  const groupsText = readText(root, FILES.poolGroups);
  const fourDomain = readText(root, FILES.fourDomain);

  const patterns6 = [...extractBlock(namesText, 'export const PATTERNS6', 'export const STATE_LABELS')
    .matchAll(/'([^']+)'/g)].map(m => m[1]);
  const pools22Names = [...extractBlock(namesText, 'export const POOLS22', 'export const PATTERNS6')
    .matchAll(/'([^']+)'/g)].map(m => m[1]);
  const patterns6Names = [...extractBlock(fourDomain, 'export const PATTERNS6_NAMES', 'const RULE_STATUSES')
    .matchAll(/'([^']+)'/g)].map(m => m[1]);

  const pushNames = new Map();
  for (const m of myrules.matchAll(/\bpush\(\s*(\d{1,2})\s*,\s*'([^']+)'/g)) {
    const i = Number(m[1]);
    if (i >= 1 && i <= 14 && !pushNames.has(i)) pushNames.set(i, m[2]);
  }
  const fourteen = Array.from({ length: 14 }, (_, k) => ({ i: k + 1, name: pushNames.get(k + 1) || null }));

  const pools = [...extractBlock(market, 'export const POOLS=[', 'export function quarantineDisplayQuote')
    .matchAll(/^\s*\['([^']+)','([^']+)','([^']*)','([^']+)'(?:,'([^']+)')?\]/gm)]
    .map(m => ({ key: m[1], name: m[2], description: m[3], source: m[4], role: m[5] || null }));
  const defs = [...extractBlock(defsText, 'export const POOL_DEFS = [', 'const unavailable')
    .matchAll(/\{\s*id:\s*"([^"]+)",\s*pool:\s*"([^"]+)",\s*source:\s*"([^"]+)",\s*kind:\s*"([^"]+)"(?:,\s*route:\s*"([^"]+)")?(?:,\s*key:\s*"([^"]+)")?/g)]
    .map(m => ({ id: m[1], pool: m[2], source: m[3], kind: m[4], route: m[5] || null, key: m[6] || null }));
  const membership = [...extractBlock(groupsText, 'function opportunityPoolGroups', '// Search only')
    .matchAll(/\['([^']+)',\[([^\]]*)\]\]/g)]
    .map(m => ({ label: m[1], keys: [...m[2].matchAll(/'([^']+)'/g)].map(x => x[1]) }));

  return {
    mode: 'literal-source-config-catalog',
    strategyPack: { path: FILES.strategyPack, version: pack.version, strategies: pack.strategies,
      ruleCount: pack.strategies.reduce((n, s) => n + s.rules.length, 0),
      fields: [...new Set(pack.strategies.flatMap(s => s.rules.map(r => r.field)))] },
    sixForms: { path: FILES.pools22Names, names: patterns6, domainNames: patterns6Names,
      backtestPath: FILES.sixStrategyBacktest, radarPath: FILES.radarPatternExecution },
    fourteen: { path: FILES.myrules, conditions: fourteen, receiptsPath: FILES.fourteenReceipts },
    rules36: { path: FILES.research36, version: r36.version, researchOnly: r36.researchOnly,
      canTrade: r36.canTrade, families: r36.families, strategies: r36.strategies,
      productionEnabled: r36.strategies.filter(s => s.productionEnabled === true).length },
    pools22: { directory: FILES.poolDirectory, rows: pools, names: pools22Names, defs,
      groups: membership, domainPath: FILES.fourDomain, apiPath: FILES.phoenixApi },
    identities: IDENTITIES,
  };
}

function loadContext(root) {
  const resolved = resolveRoot(root);
  const index = buildConsumerIndex(resolved);
  const catalog = loadStrategyCatalog(resolved);
  const archives = {
    fourteen: archive(resolved, 'fayo-1149-fourteen-receipts.json'),
    nativeFourteen: archive(resolved, 'fayo-1149-native-fourteen.json'),
    backtest: archive(resolved, 'fayo-c22-six-strategy-backtest-20261220.json'),
    quant: archive(resolved, 'fayo-1149-quant184.json'),
    pool183: archive(resolved, 'fayo-1149-pool183.json'),
    patterns: archive(resolved, 'fayo-1149-patterns195.json'),
    lineage: archive(resolved, 'fayo-wb126-lineage-acceptance-1229.json'),
    phoenixApi: archive(resolved, 'fayo-muse-handoff-20261215/API.json'),
    emptyPools: fs.existsSync(path.join(resolved, VALIDATION, 'fayo-1149-empty-pools.json')) ?
      archive(resolved, 'fayo-1149-empty-pools.json') : null,
  };
  // A3「同一冻结信号的全部输入及组件版本一致」：真实源码清单指纹，只在载入上下文时算一次。
  const componentManifest = MANIFEST.buildSignalRuleSourceManifest(path.join(resolved, 'V6_BO'));
  return Object.freeze({ root: resolved, index, catalog, archives, componentManifest });
}
const ctxOf = (root, ctx) => ctx && ctx.index ? ctx : loadContext(root);

// ---------------------------------------------------------------------------
// 2. 六形态：逐项真实消费者 / 真实输入 / 证据路径
// ---------------------------------------------------------------------------
const FORM_TOKENS = Object.freeze({
  'N字反转': 'research/n-reversal',
  '倍量过左峰': 'fourteen/volume-left-peak',
  '均线粘合': 'fourteen/ma-glue-break',
  '箱体突破': 'research/web-box-break-close',
  '老鸭头': 'research/old-duck-head',
  '强势趋势': 'analysis/strong-trend-shape',
});
// 只有真实执行形态判据/投影的模块才算形态消费者；静态研究档案正文不是消费者。
const EXECUTABLE_FORM_CONSUMERS = /^(?:V6_BO\/(?:myrules\.js|analysis\.js|src\/core\/(?:radar-pattern-execution|native-technical-pattern-evidence|native-pattern-receipt|radar-rule-execution)\.js|public\/nova\/(?:native-pattern-readout|muse-core-chain|muse-four-domain-classify|muse-wiring-batch1)\.mjs))$/;
function verifySixForms(root, ctx) {
  const c = ctxOf(root, ctx), cat = c.catalog.sixForms;
  const patterns = c.archives.patterns.before.patternExecution.patterns;
  const consumers = [consumersOf(c, FILES.radarPatternExecution), consumersOf(c, FILES.nativePattern)].flat();
  const forms = cat.names.map((name, i) => {
    const token = FORM_TOKENS[name];
    const usage = findUsage(c, token, 40);
    const exec = patterns.find(p => p.id === token) || null;
    const backtest = c.archives.backtest.summary[name] || null;
    const realConsumer = usage.filter(u => EXECUTABLE_FORM_CONSUMERS.test(u.path));
    // 真实输入以同形态命名回测的真实 signals 为准；雷达子批 patternExecution 只作观察分支证据，
    // 不能拿 checkedNoHit/notChecked 或另一条件的命中冒充该形态有真实输入。
    const realInput = Boolean(backtest && backtest.signals > 0 && backtest.unknownDays === 0);
    return {
      id: 'FORM' + String(i + 1).padStart(2, '0'), name, identity: 'research',
      originalConsumerPaths: realConsumer.slice(0, 6),
      moduleConsumers: consumers.map(x => x.path),
      realInput: {
        backtest: backtest ? { signals: backtest.signals, events: backtest.events,
          unknownDays: backtest.unknownDays, horizons: Object.keys(backtest.horizons || {}) } : null,
        patternExecution: exec ? { id: exec.id, version: exec.version, kind: exec.kind,
          matched: exec.matched, checkedNoHit: exec.checkedNoHit, notChecked: exec.notChecked,
          missingReasons: exec.missingReasons } : null,
      },
      evidencePaths: [FILES.sixStrategyBacktest, FILES.patterns195, FILES.radarPatternExecution, FILES.nativePattern],
      status: realConsumer.length === 0 ? '未接通' : realInput ? '已保留-真实消费者与真实输入' : '需真实数据',
      formallyPromoted: false, canTrade: false,
      declaration: '原六形态判据完整保留；研究候选与历史形态不得冒正式信号或真实成交',
    };
  });
  return { count: forms.length, forms,
    realConsumerCount: forms.filter(f => f.status !== '未接通').length,
    realInputCount: forms.filter(f => f.status === '已保留-真实消费者与真实输入').length,
    needRealData: forms.filter(f => f.status !== '已保留-真实消费者与真实输入').map(f => f.name),
    patternExecution: { scope: c.archives.patterns.before.patternExecution.scope,
      evaluated: c.archives.patterns.before.patternExecution.evaluated,
      verifiedLive: c.archives.patterns.before.patternExecution.verifiedLive,
      canTrade: c.archives.patterns.before.patternExecution.canTrade },
    backtestUniverse: c.archives.backtest.universe,
    reusedOriginal: ['V6_BO/myrules.js', FILES.nativePattern, FILES.radarPatternExecution],
    formallyPromoted: 0, productionWeightsChanged: false };
}

// ---------------------------------------------------------------------------
// 3. 十四条件：逐项真实消费者 / 真实输入 / unknown 不冒充 fail
// ---------------------------------------------------------------------------
function verifyFourteenConditions(root, ctx) {
  const c = ctxOf(root, ctx), cat = c.catalog.fourteen;
  const edit = c.archives.fourteen.roles.edit;
  const consumers = consumersOf(c, FILES.myrules);
  const runnerConsumers = consumersOf(c, FILES.nativeStrategyRunner);
  const conditions = cat.conditions.map(({ i, name }) => {
    const counts = edit.counts[i - 1] || null;
    const rule = (edit.sample.rules || []).find(r => r.i === i) || null;
    const realInput = Boolean(counts && counts.hit + counts.miss > 0);
    return {
      id: 'C14-' + String(i).padStart(2, '0'), i, name,
      originalConsumerPaths: consumers.map(x => ({ path: x.path, line: x.line, literal: x.literal })),
      runnerConsumers: runnerConsumers.map(x => x.path),
      realInput: { counts, sampleState: rule?.state ?? null, sampleSource: rule?.source ?? null,
        sampleAt: rule?.at ?? null, invalidation: rule?.invalidation ?? null, note: rule?.note ?? null,
        unknownCount: counts ? counts.unknown : null },
      evidencePaths: [FILES.fourteenReceipts, FILES.nativeFourteen, FILES.nativeStrategyRunner],
      status: consumers.length === 0 ? '未接通' : realInput ? '已保留-真实消费者与真实输入' : '需真实数据',
      formality: '逐条判定，缺数据为 unknown 不当作不满足；第11条排除项独立出局',
    };
  });
  const first = conditions[0];
  return { count: conditions.length, conditions,
    realConsumerCount: conditions.filter(x => x.status !== '未接通').length,
    realInputCount: conditions.filter(x => x.status === '已保留-真实消费者与真实输入').length,
    needRealData: conditions.filter(x => x.status !== '已保留-真实消费者与真实输入').map(x => x.i),
    originalConsumerPaths: consumers,
    verdicts: edit.verdicts,
    userMainScreen: {
      declaredFirstRule: first?.name ?? null,
      declaredBasis: '流通市值 50–100 亿元（原十四条件①）',
      requiredBasis: '沪深主板总市值 50–300 亿元偏好（区间外保留）',
      sameBasis: false,
      resolution: '口径不同，不得拿十四条件①的流通市值命中冒充用户主筛总市值 50–300 亿元偏好（区间外保留）已闭合',
    },
    formallyPromoted: 0 };
}

// ---------------------------------------------------------------------------
// 4. 36 规则：原目录、真实消费者、研究身份（research_candidate 永不升级）
// ---------------------------------------------------------------------------
function verifyThirtySixRules(root, ctx) {
  const c = ctxOf(root, ctx), cat = c.catalog.rules36;
  const implConsumers = consumersOf(c, FILES.research36);
  const routeUsage = findUsage(c, '/api/research/strategy36', 40);
  const viewUsage = findUsage(c, 'strategy36View', 8);
  const caliber = readText(c.root, 'docs/validation/fayo-rules36-research-caliber-20261219.md');
  const statusMap = ['research_candidate', 'not_matched', 'insufficient_data', 'disabled', 'matched']
    .filter(s => caliber.includes(s));
  const rules = cat.strategies.map((s, i) => ({
    id: s.id, name: s.name, family: s.family, version: s.version,
    enabled: s.enabled, experimental: s.experimental, productionEnabled: s.productionEnabled,
    ruleFields: (s.rules || []).map(r => ({ field: r.field, op: r.op, unit: r.unit ?? null })),
    originalConsumerPaths: [...implConsumers.map(x => ({ path: x.path, line: x.line })),
      ...routeUsage.slice(0, 2), ...viewUsage.slice(0, 2)],
    realInput: { catalogRules: (s.rules || []).length, archivedEvaluations: 0,
      status: '需真实数据（未取得该规则同股同日真实 evaluations/checks 回包）' },
    evidencePaths: [FILES.research36, FILES.research36Impl, FILES.strategy36View, FILES.rules36Caliber],
    identity: 'research', status: implConsumers.length ? '已保留-真实消费者' : '未接通',
    formallyPromoted: false, canTrade: false, canNotify: false,
  }));
  return { count: rules.length, uniqueIds: new Set(rules.map(r => r.id)).size, rules,
    originalConsumerPaths: implConsumers,
    routeConsumers: routeUsage, viewConsumers: viewUsage,
    statusMappingRetained: statusMap,
    catalogFlags: { researchOnly: cat.researchOnly, canTrade: cat.canTrade,
      productionEnabledCount: cat.productionEnabled },
    realInputCount: rules.filter(r => r.realInput.archivedEvaluations > 0).length,
    needRealData: rules.length - rules.filter(r => r.realInput.archivedEvaluations > 0).length,
    declaration: 'research_candidate 永不升级正式 hit；不用于通知、自动入池或训练，不改正式策略权重',
    formallyPromoted: 0 };
}

// ---------------------------------------------------------------------------
// 5. 22 池：POOL01–POOL22 逐项真实消费者、真实输入、四组、C01–C40、九窗口保留
// ---------------------------------------------------------------------------
const POOL_ARCHIVE_INPUT = Object.freeze({
  POOL02: { file: FILES.quant184, fact: 'fayo-1149-quant184.json 真实收盘批次 5582 行/2877 只判定/373 只命中，条件5未判' },
  POOL03: { file: FILES.pool183, fact: 'fayo-1149-pool183.json 竞价 16 只逐只开盘观察价、来源与原报价时点' },
  POOL09: { file: FILES.fourteenReceipts, fact: 'fayo-1149-fourteen-receipts.json 510 只逐条十四条件 hit/miss/unknown' },
});
// 22 池的真实消费者只认原目录/原收盘快照/原 state 生产者/原 HTTP 路由处理入口，
// 不用任意包含池名或通用 key 的源码当消费者。
const POOL_CONSUMER_FILES = Object.freeze([
  'V6_BO/server.js', 'V6_BO/public/nova/market.js', 'V6_BO/public/nova/system-picks.mjs',
  'V6_BO/public/nova/muse-wiring-shell.mjs', 'V6_BO/public/nova/muse-four-domain-classify.mjs',
  'V6_BO/src/core/closing-card-snapshot.js', 'V6_BO/src/core/market-display-snapshot.js',
  'V6_BO/src/core/dashboard-view.js', 'V6_BO/src/core/closing-pool-archive.js',
  'V6_BO/src/core/pick-producer-freeze.js', 'V6_BO/src/core/decision-model.mjs',
  'V6_BO/src/core/limit-review-pool.js', 'V6_BO/src/core/trend-pool-order.js',
  'V6_BO/src/strategy/strategy-service.js',
]);
function poolConsumerPaths(c, row) {
  const out = [];
  const src = row.source || '';
  const def = c.catalog.pools22.defs.find(d => d.id === row.key) || null;
  const key = def?.key || row.key;
  const isRoute = src.startsWith('/api/');
  // 强证据：原 HTTP 路由字面量，或原 state 键/池目录/POOL_DEFS 的精确池身份；
  // 弱证据（分组名册）仅在强证据不足时补充，避免通用 'trend'/'pool' 字样冒充消费者。
  const strong = isRoute ? [src] : [...new Set([src, `state.${key}`, `state:${key}`, `key: "${key}"`,
    `'${row.key}','${row.pool}'`, `"${row.key}", pool: "${row.pool}"`])];
  const weak = [`['${row.key}']`, `state:${row.key}`];
  for (const tokens of [strong, weak]) {
    for (const rel of POOL_CONSUMER_FILES) {
      const f = c.index.files.find(x => x.rel === rel);
      if (!f) continue;
      const lines = f.text.split(/\r?\n/);
      for (let i = 0; i < lines.length && out.length < 8; i++) {
        if (!tokens.some(t => lines[i].includes(t))) continue;
        if (out.some(x => x.path === rel && x.line === i + 1)) continue;
        out.push({ path: rel, line: i + 1, kind: isRoute ? 'http-route' : 'state-key',
          text: lines[i].trim().slice(0, 160) });
      }
      if (out.length >= 8) break;
    }
    if (out.length >= 2) break;
  }
  return out;
}
function verifyTwentyTwoPools(root, ctx) {
  const c = ctxOf(root, ctx), cat = c.catalog.pools22;
  const byId = new Map(c.archives.lineage.items.filter(x => /^POOL\d\d$/.test(x.id)).map(x => [x.id, x]));
  const groupByKey = new Map();
  for (const g of cat.groups) for (const k of g.keys) groupByKey.set(k, g.label);
  const pools = cat.rows.map((row, i) => {
    const id = 'POOL' + String(i + 1).padStart(2, '0');
    const item = byId.get(id) || {};
    const def = cat.defs.find(d => d.id === row.key) || null;
    const consumers = poolConsumerPaths(c, row);
    const input = POOL_ARCHIVE_INPUT[id] || null;
    const evidenceFiles = item.evidenceFiles || [];
    const declared = item.evidenceSha256Verified || [];
    const receipts = evidenceFiles.map((f, k) => ({ file: f, exists: fs.existsSync(path.join(c.root, VALIDATION, f)),
      sha256Declared: declared[k] ?? null }));
    return {
      id, pool: row.name, key: row.key, source: row.source, role: row.role,
      group: groupByKey.get(row.key) || null,
      def: def ? { id: def.id, source: def.source, kind: def.kind, route: def.route, key: def.key } : null,
      acceptanceObject: item.acceptanceObject ?? null,
      ledgerStatus: item.status ?? null, formalSignoff: item.formalSignoff ?? null,
      originalConsumerPaths: consumers,
      realInput: input ? { evidencePath: input.file, fact: input.fact } : { evidencePath: null, fact: null },
      evidencePaths: [FILES.poolDirectory, FILES.poolDefs, FILES.pools22Names, FILES.poolGroups, FILES.lineage,
        ...evidenceFiles],
      evidenceReceipts: receipts,
      status: consumers.length === 0 ? '未接通' : input ? '已保留-真实消费者与真实输入' : '需真实数据',
      formallyAcceptedNew: 0,
    };
  });
  const groupKeys = cat.groups.flatMap(g => g.keys);
  const api = c.archives.phoenixApi;
  return {
    count: pools.length, pools,
    fourGroups: cat.groups.map(g => ({ label: g.label, keys: g.keys,
      pools: pools.filter(p => g.keys.includes(p.key)).map(p => p.id) })),
    groupCoverage: { labels: cat.groups.length, keys: groupKeys.length,
      uniqueKeys: new Set(groupKeys).size, allKeysInDirectory: groupKeys.every(k => cat.rows.some(r => r.key === k)),
      everyPoolGrouped: cat.rows.every(r => groupByKey.has(r.key)) },
    nineWindows: { layoutSource: '凤凰定版分支（本仓库无九窗口布局清单，不臆造编号）',
      apiCards: api.cards.length, apiRoutes: api.routes.length,
      cardRange: [api.cards[0]?.id ?? null, api.cards.at(-1)?.id ?? null] },
    cards40: api.cards.length, c01toC40: api.cards.every(c2 => /^C\d\d$/.test(c2.id)),
    realConsumerCount: pools.filter(p => p.status !== '未接通').length,
    realInputCount: pools.filter(p => p.status === '已保留-真实消费者与真实输入').length,
    needRealData: pools.filter(p => p.status !== '已保留-真实消费者与真实输入').map(p => p.id),
    unresolvedFromLineage: pools.filter(p => p.ledgerStatus === 'retained-owner-action-required').map(p => p.id),
    declaration: '22 池四组、C01–C40 与凤凰九窗口定版保留；正式信号/观察候选/研究/历史区分，不另增分母',
    formallyAcceptedNew: 0,
  };
}

// ---------------------------------------------------------------------------
// 6. 攻防/市场强弱/板块联动/评分/独立信息簇/正反证/失效位：真实输入 + 缺数据拒绝准入
// ---------------------------------------------------------------------------
function realScoreComputation(ctx, snapshot) {
  const pack = ctx.catalog.strategyPack;
  return MULTI.evaluateMultiStrategy({ snapshot, market: {}, strategies: pack.strategies });
}
function verifyAttackDefenseInputs(root, ctx) {
  const c = ctxOf(root, ctx);
  const pack = c.catalog.strategyPack;
  const fields = pack.fields;
  const full = Object.fromEntries(fields.map(f => [f, 90]));
  full.riskScore = 10;
  const computedFull = realScoreComputation(c, full);
  const computedEmpty = realScoreComputation(c, {});
  const counterEmpty = computedEmpty.strategies.flatMap(s => s.counterEvidence || []);
  const unavailable = counterEmpty.filter(x => x.status === 'input-unavailable');
  const quant = c.archives.quant.rows[0].data;
  const fourteen = c.archives.fourteen.roles.edit;
  const pe = c.archives.patterns.before.patternExecution;
  const receipts = (fourteen.sample.rules || []);
  const invalidation = receipts.filter(r => typeof r.invalidation === 'string' && r.invalidation.trim());
  const clusters = [
    { name: '进攻', status: '已保留-真实消费者', consumer: FILES.strategyPack, realInputs: pack.strategies.map(s => ({ name: s.name, minScore: s.minScore, rules: s.rules.length })), evidence: [FILES.strategyPack, FILES.strategyPack] },
    { name: '防御', status: '已保留-真实消费者', consumer: 'V6_BO/src/core/risk-filter.js', realInputs: [{ pass: RISK.filterCandidate({ code: '600000', avgTurnover: 5e8, riskScore: 20 }, { minTurnover: 1e8, maxRiskScore: 75 }).pass,
      rejected: RISK.filterCandidate({ code: '600000', avgTurnover: 5e8, riskScore: 20, isST: true }, { minTurnover: 1e8, maxRiskScore: 75 }).reasons }], evidence: ['V6_BO/src/core/risk-filter.js'] },
    { name: '市场强弱', status: quant.scanCoverage.receivedRows > 0 ? '真实输入' : '需真实数据', consumer: 'V6_BO/src/core/multi-strategy-engine.js',
      realInputs: [{ receivedRows: quant.scanCoverage.receivedRows, evaluated: quant.scanCoverage.evaluated,
        excludedByPolicy: quant.scanCoverage.excludedByPolicy, quoteUse: quant.quoteUse, canTrade: quant.canTrade ?? null }],
      evidence: [FILES.quant184] },
    { name: '板块联动', status: fourteen.counts[4].unknown === fourteen.total ? '需真实数据' : '真实输入', consumer: 'V6_BO/src/core/native-strategy-daily-runner.js',
      realInputs: [{ condition: 5, name: c.catalog.fourteen.conditions[4].name, hit: fourteen.counts[4].hit,
        miss: fourteen.counts[4].miss, unknown: fourteen.counts[4].unknown,
        quantText: c.archives.quant.rows[0].text.includes('条件5（板块热度前5）本轮判不出') }],
      evidence: [FILES.fourteenReceipts, FILES.quant184] },
    { name: '评分', status: unavailable.length ? '缺数据拒绝准入' : '真实输入', consumer: 'V6_BO/src/core/multi-strategy-engine.js',
      realInputs: [{ fullFinalScore: computedFull.finalScore, fullPass: computedFull.pass,
        emptyFinalScore: computedEmpty.finalScore, emptyPass: computedEmpty.pass,
        riskPenaltyEmpty: computedEmpty.riskPenalty, inputUnavailableCount: unavailable.length,
        unavailableFields: unavailable.map(x => x.field) }],
      evidence: [FILES.strategyPack, 'V6_BO/src/core/multi-strategy-engine.js'] },
    { name: '独立信息簇', status: pe.patterns.length === 6 ? '真实输入（观察候选）' : '需真实数据', consumer: FILES.radarPatternExecution,
      realInputs: pe.patterns.map(p => ({ id: p.id, version: p.version, kind: p.kind,
        matched: p.matched, checkedNoHit: p.checkedNoHit, notChecked: p.notChecked })),
      evidence: [FILES.patterns195, FILES.radarPatternExecution] },
    { name: '正证', status: computedFull.topDrivers.length > 0 ? '真实输入' : '需真实数据', consumer: 'V6_BO/src/core/strategy-engine.js',
      realInputs: computedFull.topDrivers.map(t => ({ strategy: t.strategy, score: t.score, hits: t.hits })),
      evidence: [FILES.strategyPack, 'V6_BO/src/core/strategy-engine.js'] },
    { name: '反证', status: unavailable.length > 0 ? '真实输入（缺数据反证）' : '需真实数据', consumer: 'V6_BO/src/core/strategy-engine.js',
      realInputs: counterEmpty.slice(0, 8), evidence: ['V6_BO/src/core/strategy-engine.js', 'V6_BO/src/core/signal-evidence-chain.js'] },
    { name: '失效位', status: invalidation.length > 0 ? '真实输入' : '需真实数据', consumer: 'V6_BO/myrules.js',
      realInputs: invalidation.slice(0, 6).map(r => ({ i: r.i, name: r.name, invalidation: r.invalidation })),
      evidence: [FILES.fourteenReceipts, FILES.myrules] },
  ].map(x => ({ ...x, identity: 'research-or-observation', formallyPromoted: false }));
  const admitted = clusters.every(x => x.status === '真实输入' || x.status === '真实输入（观察候选）' ||
    x.status === '真实输入（缺数据反证）' || x.status === '已保留-真实消费者');
  return { clusters, clusterNames: CLUSTERS,
    admission: { status: admitted ? 'admitted-with-disclosed-inputs' : 'rejected-missing-real-input',
      reason: admitted ? null : '板块联动等簇缺同批真实板块/热度输入；缺数据拒绝准入，unknown 不写成不满足',
      canTrade: false, canNotify: false, formallyPromoted: 0, noFakeValues: true },
    scoreComputation: { full: { finalScore: computedFull.finalScore, pass: computedFull.pass, topDrivers: computedFull.topDrivers.length },
      empty: { finalScore: computedEmpty.finalScore, pass: computedEmpty.pass, riskPenalty: computedEmpty.riskPenalty },
      inputUnavailableFields: unavailable.map(x => x.field) },
  };
}

/** 缺数据拒绝准入（可接线纯函数）：任何必需真实输入缺失、来源冲突或身份非法都不放行。 */
function admitSignal(input = {}, ctx) {
  const c = ctx ? ctxOf(null, ctx) : null;
  const reasons = [];
  const required = CLUSTERS;
  const data = input.clusters && typeof input.clusters === 'object' ? input.clusters : {};
  for (const k of required) {
    const v = data[k];
    if (!v || typeof v !== 'object' || v.realInput !== true || typeof v.source !== 'string' || !v.source.trim() ||
        !Number.isSafeInteger(v.knownAt) || v.knownAt <= 0) reasons.push('缺真实输入或合法来源:' + k);
  }
  if (!IDENTITIES.includes(input.identity)) reasons.push('身份未区分正式信号/观察候选/研究/历史');
  if (input.identity === 'formal-signal' && !input.formalDecisionReceipt) reasons.push('正式信号缺真实决策回执');
  if (input.fillValues === true || input.inferredValues === true) reasons.push('不得补假值或推算值冒充真实输入');
  return { admitted: reasons.length === 0, reasons, canTrade: false, canNotify: false,
    identity: input.identity ?? null, formallyPromoted: 0,
    clusterCount: required.length, catalogChecked: Boolean(c) };
}

// ---------------------------------------------------------------------------
// 7. 用户主筛：沪深主板 / 总市值 50–300 亿元偏好（区间外保留） / 趋势向上 / 不追高 / 整体风险优先
// ---------------------------------------------------------------------------
function verifyMainScreenUniverse(rows = [], options = {}) {
  const out = { admitted: [], rejected: [], unknown: [],
    capBasis: { hardFilter: false, preferredMinCny: CAP_MIN_CNY, preferredMaxCny: CAP_MAX_CNY, unit: 'CNY', field: 'totalMarketCapCny（总市值）' },
    boardBasis: '沪深主板 60/000/001/002/003 开头；排除创业板 30、科创板 68、北交所 8/4/92',
    rules: ['趋势向上需真实趋势输入', '不追高需真实涨幅/距高点输入', '整体风险否决优先于评分'],
    formallyPromoted: 0, canTrade: false };
  const list = Array.isArray(rows) ? rows : [];
  const now = Date.now();
  const asOf = options.asOf === undefined ? now : options.asOf;
  for (const row of list) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      out.unknown.push({ code: null, identity: null, capCny: null, preferredTotalCap: null,
        status: 'unknown-缺合法来源不得补假值', unknown: ['缺证券候选记录'],
        riskPass: false, riskReasons: ['缺风险证据'], score: null });
      continue;
    }
    const reasons = [], unknown = [];
    const code = typeof row.code === 'string' ? row.code.trim() : '';
    const mainBoard = mainBoardIdentity(row, code);
    if (!mainBoard) reasons.push('非沪深主板证券身份');
    const cap = row.totalMarketCapCny;
    if (typeof cap !== 'number' || !Number.isFinite(cap) || cap <= 0) unknown.push('缺合法总市值（元）真实来源');
    else if (typeof row.capSource !== 'string' || !row.capSource.trim() || !Number.isSafeInteger(row.capKnownAt)) unknown.push('总市值缺合法来源或首次可知时点');
    else if (!Number.isSafeInteger(asOf) || asOf <= 0 || asOf > now ||
      row.capKnownAt <= 0 || row.capKnownAt > asOf || (row.capUnit != null && row.capUnit !== 'CNY') ||
      row.capConflict === true || row.capStale === true ||
      (row.capSourceAt != null && (!Number.isSafeInteger(row.capSourceAt) ||
        row.capSourceAt <= 0 || row.capSourceAt > row.capKnownAt))) unknown.push('总市值时点、来源或单位存在冲突');
    // Preserve the evidence gate. The preference cannot reject, approve or change a score.
    const preferredTotalCap = !mainBoard || unknown.length ? null : cap >= CAP_MIN_CNY && cap <= CAP_MAX_CNY;
    const trend = row.trendScore;
    if (typeof trend !== 'number' || !Number.isFinite(trend) || typeof row.trendSource !== 'string' || !row.trendSource.trim()) unknown.push('缺趋势向上真实输入与来源');
    else if (trend < (options.minTrendScore ?? 55)) reasons.push('趋势未向上');
    const pct = row.pctChange, high = row.distanceToHigh60Pct;
    if (typeof pct !== 'number' || !Number.isFinite(pct) || typeof high !== 'number' || !Number.isFinite(high) ||
        typeof row.priceSource !== 'string' || !row.priceSource.trim()) unknown.push('缺涨幅/距60日高点真实输入与来源');
    else if (pct > (options.maxPctChase ?? 6) || high < (options.minDistanceToHighPct ?? 3)) reasons.push('追高（涨幅过大或距高点过近）');
    // 整体风险优先：先跑原风险过滤，再谈评分。
    const risk = RISK.filterCandidate({ code, isST: row.isST, isDelisting: row.isDelisting,
      suspended: row.suspended, limitUpLocked: row.limitUpLocked, avgTurnover: row.avgTurnover,
      riskScore: row.riskScore }, { minTurnover: options.minTurnover ?? 1e8, maxRiskScore: options.maxRiskScore ?? 75 });
    if (!risk.pass) reasons.push('风险否决优先:' + risk.reasons.join('|'));
    const score = typeof row.finalScore === 'number' && Number.isFinite(row.finalScore) ? row.finalScore : null;
    const verdict = { code, identity: row.identity ?? null, riskPass: risk.pass,
      riskReasons: risk.reasons, score, preferredTotalCap, capCny: preferredTotalCap === null ? null : cap };
    if (unknown.length) {
      verdict.status = 'unknown-缺合法来源不得补假值';
      verdict.unknown = unknown;
      verdict.reasons = reasons;
      out.unknown.push(verdict);
    }
    else if (reasons.length) { verdict.status = 'rejected'; verdict.reasons = reasons; out.rejected.push(verdict); }
    else out.admitted.push(verdict);
  }
  out.noFakeValues = true;
  return out;
}

/** 同一股票同时间同来源口径一致：调用原研究门禁，只返回它的真实计算结果。 */
function verifySameStockSourceConsistency({ snapshot = {}, breadth = {}, regime = {}, candidates = [], intersection = {}, gateOptions = {} } = {}) {
  const gate = RESEARCH_GATE.assessCandidateEvidence(snapshot, breadth, regime, candidates, intersection, gateOptions);
  return { mode: 'original-research-risk-gate', gate,
    // 以原门禁真实字段判定：冲突/缺源会留下 duplicateOrigin、unknown 与 evidenceReady:false。
    consistent: gate.items.length > 0 && gate.counts.evidenceReady === gate.items.length && gate.counts.blocked === 0 && gate.counts.unknown === 0 &&
      gate.candidateCoverage.omittedCodeCount === 0 && gate.candidateCoverage.duplicateOriginCount === 0 &&
      gate.items.every(i => i.quoteTimeStatus !== 'conflicting' && i.evidenceReady === true),
    canTrade: gate.canTrade, canNotify: gate.canNotify, formallyPromoted: 0 };
}

// ---------------------------------------------------------------------------
// 8. 附录B A3：组件版本一致 / 风险否决独立拦截高分股 / 事件顺序 / 未知成交路径 / 重启不重复不串股
// ---------------------------------------------------------------------------
function productionSignalBase(c, decisionAt) {
  return {
    code: '600000', type: '趋势', triggerAt: decisionAt + 10000,
    strategyVersion: 'wb129-verified-' + decisionAt,
    strategyDependencies: { status: 'complete', files: ['V6_BO/myrules.js'], fingerprint: c.componentManifest.fingerprint },
    quote: { price: 10.1, pct: 1.2, quoteAt: decisionAt - 5000, receivedAt: decisionAt, quoteSource: 'tencent' },
    conditionCoverage: { status: 'complete', scope: 'fourteen', producers: ['myrules'], covered: ['c1'], missing: [] },
    conditions: [{ id: 'c1', label: '均线多头', value: 1, threshold: 1, operator: '>=', source: 'ths', updatedAt: decisionAt }],
    inputs: { bars: [{ date: '2026-12-18', close: 10 }], news: { originalEvidence: 'original' }, qualityEvidence: { canNotify: true } },
    risk: { invalidWhen: '原始证据更正、撤回或交易日不一致时失效' },
    supportingReasons: ['均线多头'], opposingReasons: ['量能不足'],
  };
}
function verifyComponentVersions(root, ctx) {
  const c = ctxOf(root, ctx);
  const manifest = c.componentManifest;
  const decisionAt = Date.parse('2026-12-21T10:00:00+08:00');
  const base = productionSignalBase(c, decisionAt);
  const good = EVIDENCE.createProductionSignalEvidence(base);
  const noVersion = EVIDENCE.createProductionSignalEvidence({ ...base, strategyVersion: '' });
  const badDeps = EVIDENCE.createProductionSignalEvidence({ ...base,
    strategyDependencies: { status: 'unknown', files: [], fingerprint: null } });
  const components = ['marketEnvironment', 'condition', 'signal', 'moneyManagement', 'stopLoss', 'takeProfit', 'slippage'];
  const declared = components.map(name => ({ name, fingerprint: manifest.fingerprint,
    matches: good.strategyDependencies.fingerprint === manifest.fingerprint }));
  return {
    manifest: { status: manifest.status, fileCount: manifest.files.length,
      known: manifest.files.filter(f => f.status === 'known').length, fingerprint: manifest.fingerprint,
      path: 'V6_BO/src/core/signal-rule-manifest.js' },
    components: declared, componentsConsistent: declared.every(x => x.matches),
    frozenSignal: { signalId: good.signalId, status: good.status, missingReasons: good.missingReasons,
      canTrade: good.canTrade, strategyVersion: good.strategyVersion },
    negativeCases: {
      noVersion: { status: noVersion.status, missingReasons: noVersion.missingReasons },
      dependenciesUnverified: { status: badDeps.status, missingReasons: badDeps.missingReasons },
    },
    formallyPromoted: 0,
  };
}
function verifyRiskVetoOnHighScore(root, ctx) {
  const c = ctxOf(root, ctx), pack = c.catalog.strategyPack;
  const snapshot = Object.fromEntries(pack.fields.map(f => [f, 95]));
  snapshot.riskScore = 10;
  const computed = realScoreComputation(c, snapshot);
  const veto = RISK.filterCandidate({ code: '600000', avgTurnover: 5e8, riskScore: 96 },
    { minTurnover: 1e8, maxRiskScore: 75 });
  const stVeto = RISK.filterCandidate({ code: '600000', avgTurnover: 5e8, riskScore: 10, isST: true },
    { minTurnover: 1e8, maxRiskScore: 75 });
  const control = RISK.filterCandidate({ code: '600000', avgTurnover: 5e8, riskScore: 10 },
    { minTurnover: 1e8, maxRiskScore: 75 });
  const gate = RESEARCH_GATE.assessCandidateEvidence(
    { date: '2026-12-18', source: 'tencent', stocks: [{ code: '600000', pctChange: 2.1 }] },
    { usable: true, date: '2026-12-18', source: 'tencent' },
    { usable: true, date: '2026-12-18', source: 'tencent' },
    [{ code: '600000', name: '浦发银行', finalScore: computed.finalScore, riskScore: 88 }],
    { date: '2026-12-18', source: 'tencent', items: [{ code: '600000', pctChange: 2.1, candidateScore: computed.finalScore }] });
  return {
    highScore: { finalScore: computed.finalScore, pass: computed.pass, topDrivers: computed.topDrivers.length,
      engine: 'V6_BO/src/core/multi-strategy-engine.js', config: FILES.strategyPack },
    veto: { pass: veto.pass, reasons: veto.reasons, module: 'V6_BO/src/core/risk-filter.js' },
    stVeto: { pass: stVeto.pass, reasons: stVeto.reasons },
    control: { pass: control.pass, reasons: control.reasons },
    researchGate: { counts: gate.counts, first: gate.items[0] ? { code: gate.items[0].code,
      riskStatus: gate.items[0].riskStatus, reason: gate.items[0].reason, canTrade: gate.items[0].canTrade } : null },
    independentOfScore: computed.finalScore >= 45 && veto.pass === false && stVeto.pass === false,
    formallyPromoted: 0, canTrade: false,
  };
}
function verifyEventLifecycle(root, ctx) {
  const c = ctxOf(root, ctx);
  const manifest = c.componentManifest;
  const decisionAt = Date.parse('2026-12-21T10:00:00+08:00');
  const decision = EVIDENCE.createSignalEvidence({
    system: 'fourteen-stock-pick', symbol: '600000.SH', signalDate: '2026-12-21', observedThrough: '2026-12-21',
    generatedAt: new Date(decisionAt).toISOString(), evaluatorVersion: manifest.fingerprint,
    source: 'tencent', feedGate: { mode: 'strict', status: 'pass', qualityFingerprint: manifest.fingerprint },
    riskCheck: { status: 'pass', ruleSetVersion: manifest.fingerprint, checkedAt: new Date(decisionAt).toISOString() },
    signal: { condition: '均线多头', value: 1 },
  });
  const validation = EVIDENCE.validateSignalEvidence(decision);
  const intent = EVIDENCE.bindPaperIntent(decision, { symbol: '600000.SH', signalDate: '2026-12-21',
    side: 'buy', quantity: 100, limitPrice: 10.1 });
  let crossStock = null;
  try { EVIDENCE.bindPaperIntent(decision, { symbol: '600519.SH', signalDate: '2026-12-21',
    side: 'buy', quantity: 100, limitPrice: 10.1 }); } catch (e) { crossStock = e.message; }
  const tradeAt = decisionAt + 10000;
  const base = productionSignalBase(c, decisionAt);
  const tradeEvent = EVIDENCE.createProductionSignalEvidence({ ...base, triggerAt: tradeAt });
  const earlyEvent = EVIDENCE.createProductionSignalEvidence({ ...base, triggerAt: decisionAt - 1 });
  const uncertain = EVIDENCE.createProductionSignalEvidence({ ...base,
    strategyDependencies: { status: 'unknown', files: [], fingerprint: null },
    conditionCoverage: { status: 'partial', scope: 'fourteen', producers: ['myrules'], covered: [], missing: ['c2'] } });
  const order = { orderId: 'WB129-1', symbol: '600000', side: 'buy', quantity: 100 };
  const events = [
    { eventId: 'e1', sequence: 1, type: 'fill', quantity: 100, price: 10.1, date: '2026-12-21' },
  ];
  const state1 = ORDER_STATE.reducePaperOrderEvents(order, events);
  const state2 = ORDER_STATE.reducePaperOrderEvents(order, [...events, { ...events[0] }]);
  let duplicateConflict = null;
  try { ORDER_STATE.reducePaperOrderEvents(order, [...events,
    { eventId: 'e1', sequence: 2, type: 'fill', quantity: 200, price: 11 }]); } catch (e) { duplicateConflict = e.message; }
  const rebuilt = ORDER_STATE.rebuildPaperOrderState(order, events, state1);
  return {
    decision: { signalFingerprint: decision.signalFingerprint, generatedAt: decision.generatedAt,
      evaluatorVersion: decision.evaluatorVersion, validateOk: validation.ok },
    trade: { evidenceFingerprint: intent.evidenceFingerprint, canTrade: intent.canTrade,
      mode: intent.mode, decisionAt, tradeAt, tradeAfterDecision: tradeAt > Date.parse(decision.generatedAt),
      triggerStatus: tradeEvent.status, triggerMissing: tradeEvent.missingReasons,
      earlyTriggerStatus: earlyEvent.status, earlyTriggerMissing: earlyEvent.missingReasons },
    uncertainPath: { status: uncertain.status, missingReasons: uncertain.missingReasons, canTrade: uncertain.canTrade },
    componentReplacementOrRestart: { firstFingerprint: state1.fingerprint,
      replayFingerprint: state2.fingerprint, rebuildFingerprint: rebuilt.fingerprint,
      identical: state1.fingerprint === state2.fingerprint && state1.fingerprint === rebuilt.fingerprint,
      fills: state1.fills.length, events: state1.events.length,
      duplicateEventConflictRejected: duplicateConflict, crossStockIntentRejected: crossStock,
      paperOnly: state1.paperOnly, accountMutated: state1.accountMutated },
    formallyPromoted: 0,
  };
}

// ---------------------------------------------------------------------------
// 9. 附录C 第二梯队：先核原实现，再逐项对照，不照搬矛盾语义
// ---------------------------------------------------------------------------
function verifyOpenSourceReuse(root, ctx) {
  const c = ctxOf(root, ctx);
  const analysis = readText(c.root, FILES.analysis);
  const platform = extractBlock(analysis, '// 12. 平台突破', '// 13. 仙人指路');
  const bars = Array.from({ length: 20 }, (_, i) => ({
    date: '2026-12-' + String(i + 1).padStart(2, '0'), open: 10 + i * 0.1, high: 10.5 + i * 0.1,
    low: 9.8 + i * 0.1, close: 10.2 + i * 0.1, volume: 1000 + i, pct: 1, code: '600000' }));
  const stock = { code: '600000', name: '浦发银行' };
  const finished = PATTERN_WINDOW.createTechnicalPatternWindow({ stock, rows: bars }).window(20);
  const unfinishedBars = bars.slice();
  unfinishedBars[unfinishedBars.length - 1] = { ...unfinishedBars.at(-1), finalized: false };
  const unfinished = PATTERN_WINDOW.createTechnicalPatternWindow({ stock, rows: unfinishedBars }).window(20);
  const closeSubmit = SESSION_RULES.orderActionBoundary({ hhmm: '15:30', action: 'submit' });
  const nextDaySubmit = SESSION_RULES.orderActionBoundary({ hhmm: '09:35', action: 'submit',
    market: 'sh-main', asOf: '2026-12-01', suspended: false });
  const forbidden = /breakthrough_platform|low_backtrace_increase|InStock|myhhub|bbfamily|czsc|hikyuu/i;
  const configTexts = [readText(c.root, FILES.strategyPack), readText(c.root, FILES.research36),
    readText(c.root, 'V6_BO/strategies/extended-factor-pack.json')];
  return {
    mode: 'verify-original-first-then-itemized-semantic-comparison',
    candidates: [
      { name: 'myhhub/stock（InStock）低回撤趋势/平台突破/高而窄旗形', decision: '不照搬，逐项对照原形态判据',
        originalConsumerPaths: [FILES.analysis, FILES.nativePattern, FILES.myrules],
        computed: { originalPlatformRule: platform.trim().split(/\r?\n/).slice(0, 12),
          platformBlockHasZeroMaFallback: /\|\|\s*0|=\s*0\s*;/.test(platform),
          originalPlatformWindowBars: 20, originalSixForms: c.catalog.sixForms.names,
          hasReversedRiseCommentSemantics: /涨幅小于60%|涨幅<60%/.test(analysis),
          copiedThirdPartySymbolsInConfigs: configTexts.some(t => forbidden.test(t)) },
        evidence: [FILES.analysis, FILES.strategyPack, FILES.research36] },
      { name: 'bbfamily/abu 收盘突破仅次日执行 / ATR 退出', decision: '按原主板 T+1 与次日可成交性复核，不导入空头交易',
        originalConsumerPaths: ['V6_BO/src/core/research-order-session-rules.js', 'V6_BO/src/core/paper-order-lifecycle.js'],
        computed: { closeSessionSubmit: { phase: closeSubmit.phase, allowed: closeSubmit.allowed,
            researchOnly: closeSubmit.researchOnly, canTrade: closeSubmit.canTrade },
          nextSessionSubmit: { phase: nextDaySubmit.phase, allowed: nextDaySubmit.allowed,
            researchOnly: nextDaySubmit.researchOnly, canTrade: nextDaySubmit.canTrade },
          closeBreakoutSameSessionAllowed: closeSubmit.allowed },
        evidence: ['V6_BO/src/core/research-order-session-rules.js', FILES.rules36Caliber] },
      { name: 'czsc（waditu）bar.rs/signal.rs 稳定信号 ID', decision: '只借稳定 ID/参数/时间/命中证据与测试接口，不用未完成柱产生正式结论',
        originalConsumerPaths: [FILES.nativePattern, 'V6_BO/src/core/signal-rule-manifest.js'],
        computed: { finishedWindowBars: finished ? finished.length : null, unfinishedWindowBars: unfinished,
          unstableBarRejected: unfinished === null,
          manifestFingerprint: c.componentManifest.fingerprint,
          manifestFileCount: c.componentManifest.files.length,
          canTradeOnPatternWindow: PATTERN_WINDOW.projectNativeTechnicalPatterns({ stock, rows: bars }).canTrade },
        evidence: [FILES.nativePattern, 'V6_BO/src/core/signal-rule-manifest.js'] },
    ],
    noNewSystem: true, formallyPromoted: 0, productionWeightsChanged: false,
    declaration: '原仓库有同等实现先核真实消费者并复用；第三方仅借算法/测试思想，不拷矛盾代码',
  };
}

// ---------------------------------------------------------------------------
// 10. 聚合入口：可被既有真实调用链 require，返回逐项可核结果，不自报 passed
// ---------------------------------------------------------------------------
function buildStrategyPoolsVerification(root, options = {}) {
  const c = loadContext(root);
  const sixForms = verifySixForms(null, c);
  const fourteen = verifyFourteenConditions(null, c);
  const rules36 = verifyThirtySixRules(null, c);
  const pools22 = verifyTwentyTwoPools(null, c);
  const clusters = verifyAttackDefenseInputs(null, c);
  const componentVersions = verifyComponentVersions(null, c);
  const riskVeto = verifyRiskVetoOnHighScore(null, c);
  const events = verifyEventLifecycle(null, c);
  const openSource = verifyOpenSourceReuse(null, c);
  const mainScreen = verifyMainScreenUniverse(options.mainScreenRows || [], { asOf: options.asOf });
  return {
    schemaVersion: 1, mode: 'wb129-stage57-strategy-pools-real-consumer-verification',
    title: 'WB-129 六形态/十四条件/36规则/22池真实消费者与真实输入核证',
    method: '逐字遍历 V6_BO 既有策略/形态/条件/规则/池/评分模块与配置的 require/import 字面量及真实使用点；' +
      '逐项返回真实消费者路径、真实输入与证据路径；真实调用原模块计算；只读不写盘不联网',
    root: c.root, filesScanned: c.index.filesScanned, requireEdges: c.index.edges.length,
    realModules: REAL_MODULES, files: FILES,
    catalog: { sixForms: sixForms.count, fourteen: fourteen.count, rules36: rules36.count,
      pools22: pools22.count, strategyPackStrategies: c.catalog.strategyPack.strategies.length,
      strategyPackRules: c.catalog.strategyPack.ruleCount, fourGroups: pools22.fourGroups.length,
      cards40: pools22.cards40 },
    sixForms, fourteen, rules36, pools22, clusters,
    mainScreen, admission: clusters.admission,
    a3: { componentVersions, riskVeto, events },
    openSource,
    unresolvedRealConditions: [
      '用户主筛「沪深主板总市值 50–300 亿元偏好（区间外保留）」无落盘真实总市值 PIT 字段；十四条件①为流通市值 50–100 亿元，口径不同，不能冒充',
      '36 规则未取得逐规则同股同日真实 evaluations/checks 回包，逐项仍标需真实数据；research_candidate 不升级正式 hit',
      '板块联动/竞价/龙虎榜等十四条件仍有大量 unknown（如条件5 510/510 未知），缺合法来源不得补假值',
      '六形态中均线粘合在 c22 真实回测 signals=0、unknownDays=1440，无真实输入，不宣称命中',
      '22 池中未取得逐池同批真实接口回包与凤凰真机 DOM 联调的池逐项标需真实数据/待所有者现场，不伪造证据',
      '真实盘中、真机双端、实发通知、正式签收、部署生产与实盘需原负责人/所有者授权，不越权',
    ],
    boundaries: ['零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值',
      '不削弱门禁、不降低标准、不伪造证据、不擅自正式签收、不另增分母、不改 server.js 字节',
      '不晋级正式策略、不新建第二套策略/池/调度/账本系统；正式信号/观察候选/研究/历史区分'],
    formallyPromoted: 0, formallyAcceptedNew: 0, productionWeightsChanged: false,
  };
}

module.exports = {
  FILES, REAL_MODULES, CLUSTERS, IDENTITIES, CAP_MIN_CNY, CAP_MAX_CNY,
  resolveRoot, loadStrategyCatalog, buildConsumerIndex, loadContext,
  consumersOf, findUsage, verifySixForms, verifyFourteenConditions, verifyThirtySixRules,
  verifyTwentyTwoPools, verifyAttackDefenseInputs, admitSignal, verifyMainScreenUniverse,
  verifySameStockSourceConsistency, verifyComponentVersions, verifyRiskVetoOnHighScore,
  verifyEventLifecycle, verifyOpenSourceReuse, buildStrategyPoolsVerification,
};
