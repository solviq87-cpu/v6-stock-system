'use strict';
// WB-129 阶段⑦「全系统统一融合、减负、接口冻结」只读架构审计。
// 唯一职责：真实遍历 V6_BO/src 的源码 require/import 字面量，形成可复现调用图；
// 对定时器、缓存字面量、全市场快照调用点、生命周期与冻结合同做实测计数；
// 仅在出现真实重复时给出「最小去重」的可接线纯函数，不直接改任何既有源码。
// 约束：只读、不写盘、不联网、不启定时器、不加载 require.cache 运行状态、
// 不合并分支、不改 server.js、不新增第二套数据/调度/策略/风控/研究/账本体系。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// 整合基线由 verifyFrozenInterfaces 复算。统一候选独立锁定两份完整清单，历史 4d7a387a 的逐文件逆向核验见同名回归。
const FROZEN = Object.freeze({
  diagnosticFiles: 456,
  diagnosticFingerprint: '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525',
  signalFiles: 25,
  signalFingerprint: 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e',
  seeds: 26,
});

// The predecessor remains independently executable against 181e14e3e.
// Review evidence is in fayo-1151-evidence/ci/dual-version. The running
// candidate cannot satisfy this check with any historical digest.
const CANDIDATE = Object.freeze({
  diagnosticFiles: 463,
  diagnosticFingerprint: '11d16067caec73d03a6233dd674d87de6c7d7e66a30f08ca03f84695a05070d6',
  signalFiles: 25,
  signalFingerprint: '3d0b75c1e0bc90fa02523aec52c6534128b45c07a4e69da06f2b410284ec39f8',
  serverSha256: 'f3635bfa2e67858bbf8fa685d76674b31b6b94c0046312b7989de5a338049990',
  seeds: 26,
});

const MODULE_EXT = /\.(?:js|cjs|mjs)$/;
// 与 evolution-diagnostic-version.js::sourceDependencies 同源的保守字面量匹配：
// 只取相对导入，不执行任何模块、不解析表达式、不猜测动态 require。
const IMPORT_PATTERNS = Object.freeze([
  /\brequire(?:\.resolve)?\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  /\bimport\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  /\b(?:import|export)\s+(?:[^;\r\n]*?\s+from\s*)?(['"])([^'"\r\n]+)\1/g,
]);
const RUNTIME_PATTERNS = Object.freeze({
  setInterval: /\bsetInterval\s*\(/g,
  setTimeout: /\bsetTimeout\s*\(/g,
  setImmediate: /\bsetImmediate\s*\(/g,
  clearInterval: /\bclearInterval\s*\(/g,
  clearTimeout: /\bclearTimeout\s*\(/g,
  unref: /\.unref\s*\(/g,
  newMap: /\bnew\s+Map\s*\(/g,
  newSet: /\bnew\s+Set\s*\(/g,
  cacheWord: /\b(?:cache|Cache|CACHE|memo|Memo|memoize|memoized)\b/g,
  fetch: /\bfetch\s*\(/g,
  researchRequest: /\brequestResearchBytes\s*\(/g,
  singleFlight: /\bsingleFlight\s*\(/g,
  requestGovernor: /\b(?:marketRequests|createMarketRequestGovernor)\b/g,
});
const SNAPSHOT_MODULE = 'src/core/eastmoney-market-snapshot.js';
const SNAPSHOT_CALLS = /\b(fetchEastmoneySnapshot|collectEastmoneySnapshot|fetchEastmoneyBreadth|fetchSnapshot)\s*\(/g;

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const posix = value => value.split(path.sep).join('/');
const countMatches = (code, pattern) => [...code.matchAll(pattern)].length;
const lineAt = (code, offset) => code.slice(0, offset).split('\n').length;

function resolveRoot(root) {
  const explicit = root === undefined ? path.resolve(__dirname, '..', '..') : root;
  if (typeof explicit !== 'string' || !path.isAbsolute(explicit)) throw Error('架构审计需要绝对源码根目录');
  const base = path.resolve(explicit);
  const local = path.join(base, 'src');
  const nested = path.join(base, 'V6_BO', 'src');
  for (const [srcDir, rootDir] of [[local, base], [nested, path.join(base, 'V6_BO')]]) {
    if (fs.existsSync(srcDir) && fs.lstatSync(srcDir).isDirectory()) return { root: rootDir, srcDir };
  }
  throw Error('架构审计源码目录不存在：' + base);
}

function listSourceModules(srcDir, root) {
  const out = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const filename = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(filename);
      else if (entry.isFile() && MODULE_EXT.test(entry.name)) out.push(posix(path.relative(root, filename)));
    }
  })(srcDir);
  return out.sort();
}

function parseLiteralImports(code) {
  const names = new Set();
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of code.matchAll(pattern)) {
      const name = match[2];
      if (name.startsWith('./') || name.startsWith('../')) names.add(name);
    }
  }
  return [...names].sort();
}

// 与 evolution-diagnostic-version.js::resolve 同一解析顺序，只读源码字节。
function resolveImport(root, from, name) {
  const filename = path.resolve(root, path.dirname(from), name);
  const candidates = path.extname(filename)
    ? [filename]
    : [filename + '.js', filename + '.cjs', filename + '.mjs', filename + '.json',
        path.join(filename, 'index.js'), path.join(filename, 'index.mjs')];
  for (const candidate of candidates) {
    const rel = posix(path.relative(root, candidate));
    if (!rel || rel === '..' || rel.startsWith('../') || path.isAbsolute(rel)) continue;
    try { if (fs.lstatSync(candidate).isFile()) return { filename: candidate, target: rel }; } catch {}
  }
  return null;
}

// 最小去重（可接线）：按「绝对解析问题」而非 require.cache 缓存运行结果，
// 与 evolution-diagnostic-version.js 的 lookups Map 同一语义。纯函数，返回可接线 reader。
function createRequireResolver(root) {
  const base = resolveRoot(root).root;
  const memo = new Map();
  const stats = { lookups: 0, misses: 0, hits: 0 };
  const reader = (from, name) => {
    if (typeof from !== 'string' || typeof name !== 'string') throw Error('解析入参无效');
    stats.lookups++;
    const filename = path.resolve(base, path.dirname(from), name);
    if (memo.has(filename)) { stats.hits++; return memo.get(filename); }
    stats.misses++;
    const found = resolveImport(base, from, name);
    memo.set(filename, found ? found.target : null);
    return memo.get(filename);
  };
  reader.stats = () => ({ ...stats });
  reader.memoSize = () => memo.size;
  return reader;
}

function cyclesOf(modules, edges) {
  const adjacency = new Map(modules.map(name => [name, []]));
  for (const edge of edges) adjacency.get(edge.from).push(edge.to);
  let index = 0;
  const indexes = new Map(), low = new Map(), onStack = new Set(), stack = [], cycles = [];
  const visit = node => {
    indexes.set(node, index); low.set(node, index++); stack.push(node); onStack.add(node);
    for (const next of adjacency.get(node) || []) {
      if (!adjacency.has(next)) continue; // JSON/根目录脚本等非 src 模块目标不参与模块环
      if (!indexes.has(next)) { visit(next); low.set(node, Math.min(low.get(node), low.get(next))); }
      else if (onStack.has(next)) low.set(node, Math.min(low.get(node), indexes.get(next)));
    }
    if (low.get(node) === indexes.get(node)) {
      const component = []; let item;
      do { item = stack.pop(); onStack.delete(item); component.push(item); } while (item !== node);
      if (component.length > 1 || (adjacency.get(node) || []).includes(node)) cycles.push(component.sort());
    }
  };
  for (const name of modules) if (!indexes.has(name)) visit(name);
  return cycles.sort((a, b) => a[0].localeCompare(b[0]));
}

// 真实调用图：节点、边、扇入/扇出、强连通环、字节同源重复模块、可复现摘要。
function buildRequireGraph(root) {
  const { root: base, srcDir } = resolveRoot(root);
  const modules = listSourceModules(srcDir, base);
  const edges = [], unresolved = [], byDigest = new Map();
  let sourceBytes = 0;
  for (const from of modules) {
    const bytes = fs.readFileSync(path.join(base, from));
    sourceBytes += bytes.length;
    const digest = sha(bytes);
    if (!byDigest.has(digest)) byDigest.set(digest, []);
    byDigest.get(digest).push(from);
    for (const name of parseLiteralImports(bytes.toString('utf8'))) {
      const found = resolveImport(base, from, name);
      if (found) edges.push({ from, name, to: found.target });
      else unresolved.push({ from, name });
    }
  }
  edges.sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name) || a.to.localeCompare(b.to));
  unresolved.sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
  const fanIn = new Map(), fanOut = new Map();
  for (const edge of edges) {
    fanIn.set(edge.to, (fanIn.get(edge.to) || 0) + 1);
    fanOut.set(edge.from, (fanOut.get(edge.from) || 0) + 1);
  }
  const sortedMap = map => Object.fromEntries([...map].sort((a, b) => a[0].localeCompare(b[0])));
  return {
    root: base,
    modules,
    edges,
    unresolved,
    fanIn: sortedMap(fanIn),
    fanOut: sortedMap(fanOut),
    entryModules: modules.filter(name => !fanIn.has(name)),
    leafModules: modules.filter(name => !fanOut.has(name)),
    cycles: cyclesOf(modules, edges),
    duplicateModuleGroups: [...byDigest.values()].filter(group => group.length > 1),
    sourceBytes,
    digest: sha(JSON.stringify({ modules, edges })),
  };
}

// 内嵌 HTML 模板中的浏览器定时器不是 Node 后台定时器，按反引号区间实测区分。
function embeddedHtmlRegions(code) {
  const ticks = [];
  for (let i = 0; i < code.length; i++) if (code[i] === '`' && (i === 0 || code[i - 1] !== '\\')) ticks.push(i);
  const regions = [];
  for (let i = 0; i + 1 < ticks.length; i += 2) {
    const body = code.slice(ticks[i] + 1, ticks[i + 1]);
    if (body.includes('<script>')) regions.push([ticks[i], ticks[i + 1]]);
  }
  return regions;
}

// 实参截取：括号配平，识别引号，支持跨行对象参数（不靠正则猜参数）。
function callArguments(code, openParen) {
  let depth = 0, quote = null;
  for (let i = openParen; i < code.length; i++) {
    const char = code[i];
    if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'" || char === '`') { quote = char; continue; }
    if (char === '(') depth++;
    else if (char === ')') { depth--; if (depth === 0) return code.slice(openParen + 1, i); }
  }
  return null;
}

function readSources(root) {
  const { root: base, srcDir } = resolveRoot(root);
  const sources = new Map();
  for (const rel of listSourceModules(srcDir, base)) sources.set(rel, fs.readFileSync(path.join(base, rel), 'utf8'));
  return { base, sources };
}

// 真实计数：定时器、缓存字面量、请求原语、生命周期。数字都是源码字节实测。
function countRuntimeConstructs(root) {
  const { base, sources } = readSources(root);
  const totals = {}, perFile = {};
  for (const key of Object.keys(RUNTIME_PATTERNS)) totals[key] = 0;
  for (const [file, code] of sources) {
    perFile[file] = {};
    for (const [key, pattern] of Object.entries(RUNTIME_PATTERNS)) {
      const count = countMatches(code, pattern);
      perFile[file][key] = count;
      totals[key] += count;
    }
  }
  const intervalSites = [];
  for (const [file, code] of sources) {
    const regions = embeddedHtmlRegions(code);
    for (const match of code.matchAll(/\bsetInterval\s*\(/g)) {
      const offset = match.index;
      const embeddedHtml = regions.some(([start, end]) => offset > start && offset < end);
      const args = callArguments(code, offset + match[0].length - 1);
      const ms = args === null ? null : /,\s*(\d+)\s*$/.exec(args);
      intervalSites.push({
        file, line: lineAt(code, offset), embeddedHtml,
        intervalMs: ms ? Number(ms[1]) : null,
        hasClearIntervalInFile: perFile[file].clearInterval > 0,
        hasUnrefInFile: perFile[file].unref > 0,
      });
    }
  }
  const nodeSites = intervalSites.filter(site => !site.embeddedHtml);
  const intervalFiles = [...new Set(nodeSites.map(site => site.file))];
  const orphanIntervalFiles = intervalFiles.filter(file => perFile[file].clearInterval === 0);
  return {
    root: base,
    counters: totals,
    intervalSites,
    nodeIntervalSites: nodeSites.length,
    embeddedHtmlIntervalSites: intervalSites.length - nodeSites.length,
    intervalFiles,
    intervalFilesWithCleanup: intervalFiles.filter(file => perFile[file].clearInterval > 0),
    orphanIntervalFiles,
    cacheModules: [...sources.keys()].filter(file => /cache/i.test(file)).sort(),
    cacheWordFiles: Object.keys(perFile).filter(file => perFile[file].cacheWord > 0).length,
  };
}

// 全市场重复请求：以真实调用点 + 实参作用域分组，区分声明/委托/物理读取与 singleFlight 合并。
function analyzeFullMarketRequests(root) {
  const { base, sources } = readSources(root);
  const snapshot = sources.get(SNAPSHOT_MODULE);
  if (snapshot === undefined) throw Error('全市场快照源码缺失：' + SNAPSHOT_MODULE);
  const endpoint = /const ENDPOINT\s*=\s*'([^']+)'/.exec(snapshot)?.[1] ?? null;
  const singleFlightProtected = /readDefaultSnapshot\s*=\s*singleFlight\s*\(/.test(snapshot) && /\bsingleFlight\s*\(/.test(snapshot);
  const sites = [];
  for (const [file, code] of sources) {
    for (const match of code.matchAll(SNAPSHOT_CALLS)) {
      const offset = match.index, line = lineAt(code, offset);
      const lineStart = code.lastIndexOf('\n', offset - 1) + 1;
      const declaration = /\bfunction\s+$/.test(code.slice(lineStart, offset));
      const args = callArguments(code, offset + match[0].length - 1);
      const scope = args === null ? null : args.replace(/\s+/g, ' ').trim();
      let kind = 'physical';
      if (declaration) kind = 'declaration';
      else if (scope === 'options') kind = 'delegation';
      sites.push({ file, line, callee: match[1], scope, kind });
    }
  }
  sites.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.callee.localeCompare(b.callee) || String(a.scope).localeCompare(String(b.scope)));
  const physical = sites.filter(site => site.kind === 'physical');
  const groups = new Map();
  for (const site of physical) {
    const key = site.scope === '' ? 'default:' : 'scope:' + site.scope;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(site);
  }
  const requestGroups = [...groups].map(([key, members]) => ({
    key, sites: members.length,
    coalescedBySingleFlight: key === 'default:' && singleFlightProtected,
  })).sort((a, b) => a.key.localeCompare(b.key));
  // 只把「同一实参作用域、未经 singleFlight 合并的多次物理读取」认定为重复请求。
  const duplicateRequestGroups = requestGroups.filter(group => group.sites > 1 && !group.coalescedBySingleFlight);
  return {
    root: base,
    endpoint,
    snapshotModule: SNAPSHOT_MODULE,
    consumerModules: buildRequireGraph(root).edges.filter(edge => edge.to === SNAPSHOT_MODULE).map(edge => edge.from),
    singleFlightProtected,
    sites,
    declarations: sites.filter(site => site.kind === 'declaration').length,
    delegations: sites.filter(site => site.kind === 'delegation').length,
    physicalRequests: physical.length,
    requestGroups,
    duplicateRequestGroups,
    duplicatePhysicalRequests: duplicateRequestGroups.reduce((sum, group) => sum + group.sites - 1, 0),
    basis: duplicateRequestGroups.length === 0
      ? '物理调用点按实参作用域全部互异；唯一的默认作用域由 readDefaultSnapshot=singleFlight 合并，且 Node require 自带模块级去重；无字节同源模块，无重复物理请求。'
      : '存在未合并的同作用域物理读取，应按 minimalDeduplicationPlan 以单一来源接线，不新建系统。',
  };
}

// 最小去重接线方案：把重复的绝对解析问题折叠为单一来源，保持目标逐边一致。
function minimalDeduplicationPlan(edges, root) {
  const base = resolveRoot(root).root;
  const groups = new Map();
  for (const edge of edges) {
    if (typeof edge.from !== 'string' || typeof edge.name !== 'string') throw Error('调用图边无效');
    const filename = path.resolve(base, path.dirname(edge.from), edge.name);
    if (!groups.has(filename)) groups.set(filename, { key: posix(path.relative(base, filename)), sites: [], targets: new Set() });
    const group = groups.get(filename);
    group.sites.push({ from: edge.from, name: edge.name, to: edge.to });
    group.targets.add(edge.to);
  }
  const duplicateGroups = [...groups.values()].filter(group => group.sites.length > 1);
  return {
    totalLookups: edges.length,
    uniqueKeys: groups.size,
    redundantLookups: edges.length - groups.size,
    duplicateGroups: duplicateGroups.length,
    plan: duplicateGroups.map(group => ({
      key: group.key,
      lookups: group.sites.length,
      singleSource: group.targets.size === 1 ? [...group.targets][0] : null,
      sites: group.sites,
    })).sort((a, b) => a.key.localeCompare(b.key)),
  };
}

// 冻结合同真实复算：调用原诊断实现，不读旧报告、不复用缓存。
function verifyFrozenInterfaces(root) {
  const base = resolveRoot(root).root;
  const { diagnosticImplementationManifest, SEEDS } = require('./evolution-diagnostic-version.js');
  const { buildSignalRuleSourceManifest } = require('./signal-rule-manifest.js');
  const diagnostic = diagnosticImplementationManifest({ root: base });
  const signal = buildSignalRuleSourceManifest(base);
  const diagnosticPaths = diagnostic.files.map(file => file.path);
  const signalPaths = signal.files.map(file => file.path);
  return {
    root: base,
    expected: CANDIDATE,
    diagnostic: { files: diagnosticPaths.length, fingerprint: diagnostic.fingerprint },
    signal: { files: signalPaths.length, status: signal.status, fingerprint: signal.fingerprint },
    seeds: SEEDS.length,
    diagnosticMatchesFrozen: diagnosticPaths.length === CANDIDATE.diagnosticFiles && diagnostic.fingerprint === CANDIDATE.diagnosticFingerprint,
    signalMatchesFrozen: signalPaths.length === CANDIDATE.signalFiles && signal.fingerprint === CANDIDATE.signalFingerprint &&
      signal.status === 'complete' && signal.files.find(f=>f.path==='server.js')?.sha256 === CANDIDATE.serverSha256,
    seedsMatchFrozen: SEEDS.length === CANDIDATE.seeds,
    serverJsInDiagnosticList: diagnosticPaths.includes('server.js'),
    serverJsInSignalList: signalPaths.includes('server.js'),
    auditModuleInFrozenLists: diagnosticPaths.includes('src/core/wb129-architecture-audit.cjs') || signalPaths.includes('src/core/wb129-architecture-audit.cjs'),
    diagnosticPaths,
    signalPaths,
  };
}

const ms = span => Number(span) / 1e6;

// 实测性能：调用图重建 + 朴素/去重解析在真实边集上的耗时与工作量。
function measurePerformance(root, options = {}) {
  const iterations = Number.isInteger(options.iterations) && options.iterations > 0 && options.iterations <= 20 ? options.iterations : 3;
  const graph = buildRequireGraph(root);
  const samples = [];
  for (let i = 0; i < iterations; i++) {
    const start = process.hrtime.bigint();
    buildRequireGraph(root);
    samples.push(ms(process.hrtime.bigint() - start));
  }
  const naiveStart = process.hrtime.bigint();
  let naiveResolved = 0;
  for (const edge of graph.edges) if (resolveImport(graph.root, edge.from, edge.name)) naiveResolved++;
  const naiveMs = ms(process.hrtime.bigint() - naiveStart);
  const memoStart = process.hrtime.bigint();
  const reader = createRequireResolver(graph.root);
  let memoResolved = 0;
  for (const edge of graph.edges) if (reader(edge.from, edge.name)) memoResolved++;
  const memoMs = ms(process.hrtime.bigint() - memoStart);
  return {
    root: graph.root,
    iterations,
    graphBuildSamplesMs: samples,
    graphBuildMedianMs: [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)],
    edges: graph.edges.length,
    modules: graph.modules.length,
    sourceBytes: graph.sourceBytes,
    naive: { lookups: graph.edges.length, resolved: naiveResolved, elapsedMs: naiveMs },
    deduplicated: { ...reader.stats(), resolved: memoResolved, elapsedMs: memoMs },
    speedup: memoMs > 0 ? Number((naiveMs / memoMs).toFixed(3)) : null,
  };
}

// 主代理统一接线的只读聚合入口：所有字段来自上面的真实遍历/计数/复算。
function buildArchitectureAudit(root, options = {}) {
  const graph = buildRequireGraph(root);
  const runtime = countRuntimeConstructs(root);
  const requests = analyzeFullMarketRequests(root);
  const frozen = verifyFrozenInterfaces(root);
  const performance = measurePerformance(root, options);
  const dedup = minimalDeduplicationPlan(graph.edges, root);
  return {
    schemaVersion: 1,
    protocol: 'wb129-architecture-audit-v1',
    root: graph.root,
    graph: {
      modules: graph.modules.length, edges: graph.edges.length, unresolved: graph.unresolved.length,
      distinctTargets: Object.keys(graph.fanIn).length, cycles: graph.cycles.length,
      duplicateModuleGroups: graph.duplicateModuleGroups.length, digest: graph.digest,
    },
    runtime: {
      timers: runtime.counters, nodeIntervalSites: runtime.nodeIntervalSites,
      embeddedHtmlIntervalSites: runtime.embeddedHtmlIntervalSites,
      orphanIntervalFiles: runtime.orphanIntervalFiles, cacheModules: runtime.cacheModules.length,
      cacheWordFiles: runtime.cacheWordFiles,
    },
    requests: {
      endpoint: requests.endpoint, physicalRequests: requests.physicalRequests,
      duplicatePhysicalRequests: requests.duplicatePhysicalRequests,
      singleFlightProtected: requests.singleFlightProtected, basis: requests.basis,
    },
    deduplication: { redundantLookups: dedup.redundantLookups, duplicateGroups: dedup.duplicateGroups },
    performance: { graphBuildMedianMs: performance.graphBuildMedianMs, naiveMs: performance.naive.elapsedMs, deduplicatedMs: performance.deduplicated.elapsedMs },
    frozen: {
      diagnosticFiles: frozen.diagnostic.files, diagnosticFingerprint: frozen.diagnostic.fingerprint,
      signalFiles: frozen.signal.files, signalFingerprint: frozen.signal.fingerprint, seeds: frozen.seeds,
      allMatch: frozen.diagnosticMatchesFrozen && frozen.signalMatchesFrozen && frozen.seedsMatchFrozen,
      serverJsInDiagnosticList: frozen.serverJsInDiagnosticList, serverJsInSignalList: frozen.serverJsInSignalList,
    },
  };
}

module.exports = {
  FROZEN, CANDIDATE,
  resolveRoot,
  listSourceModules,
  parseLiteralImports,
  resolveImport,
  createRequireResolver,
  buildRequireGraph,
  countRuntimeConstructs,
  analyzeFullMarketRequests,
  minimalDeduplicationPlan,
  verifyFrozenInterfaces,
  measurePerformance,
  buildArchitectureAudit,
};
