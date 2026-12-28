'use strict';
import versions from './versioned-source.cjs';
// WB-129 阶段⑦ 架构审计专项复验。
// 断言对象：独立重算的真实调用图、源码字节实测计数、真实冻结合同复算、纯函数真实行为。
// 不接受自报布尔、哈希存在、文件存在或重复报告冒充功能。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BO_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BO_ROOT, '..');
const SRC = path.join(BO_ROOT, 'src');
const A = require('../src/core/wb129-architecture-audit.cjs');

const FROZEN = Object.freeze({
  diagnosticFiles: 456,
  diagnosticFingerprint: '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525',
  signalFiles: 25,
  signalFingerprint: 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e',
  seeds: 26,
});
const PATTERNS = [
  /\brequire(?:\.resolve)?\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  /\bimport\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  /\b(?:import|export)\s+(?:[^;\r\n]*?\s+from\s*)?(['"])([^'"\r\n]+)\1/g,
];
const RUNTIME = Object.freeze({
  setInterval: /\bsetInterval\s*\(/g, setTimeout: /\bsetTimeout\s*\(/g, setImmediate: /\bsetImmediate\s*\(/g,
  clearInterval: /\bclearInterval\s*\(/g, clearTimeout: /\bclearTimeout\s*\(/g, unref: /\.unref\s*\(/g,
  newMap: /\bnew\s+Map\s*\(/g, newSet: /\bnew\s+Set\s*\(/g,
  cacheWord: /\b(?:cache|Cache|CACHE|memo|Memo|memoize|memoized)\b/g,
  fetch: /\bfetch\s*\(/g, researchRequest: /\brequestResearchBytes\s*\(/g,
  singleFlight: /\bsingleFlight\s*\(/g, requestGovernor: /\b(?:marketRequests|createMarketRequestGovernor)\b/g,
});
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const posix = value => value.split(path.sep).join('/');

// 独立实现：不复用被测模块的遍历/解析/计数函数。
function independentModules() {
  const out = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name)) out.push(posix(path.relative(BO_ROOT, p)));
    }
  })(SRC);
  return out.sort();
}
const CODE_CACHE = new Map();
const independentCode = rel => {
  if (!CODE_CACHE.has(rel)) CODE_CACHE.set(rel, fs.readFileSync(path.join(BO_ROOT, rel), 'utf8'));
  return CODE_CACHE.get(rel);
};
function independentNames(code) {
  const names = new Set();
  for (const pattern of PATTERNS) for (const match of code.matchAll(pattern)) {
    if (match[2].startsWith('./') || match[2].startsWith('../')) names.add(match[2]);
  }
  return [...names].sort();
}
function independentResolve(from, name) {
  const filename = path.resolve(BO_ROOT, path.dirname(from), name);
  const candidates = path.extname(filename)
    ? [filename]
    : [filename + '.js', filename + '.cjs', filename + '.mjs', filename + '.json',
        path.join(filename, 'index.js'), path.join(filename, 'index.mjs')];
  for (const candidate of candidates) {
    const rel = posix(path.relative(BO_ROOT, candidate));
    if (rel.startsWith('../') || path.isAbsolute(rel)) continue;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return rel;
  }
  return null;
}
function independentEdges() {
  const out = [];
  for (const from of independentModules()) {
    for (const name of independentNames(independentCode(from))) {
      const to = independentResolve(from, name);
      out.push(to === null ? { from, name, to: null } : { from, name, to });
    }
  }
  return out.sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name) || String(a.to).localeCompare(String(b.to)));
}
function independentCount(pattern) {
  let total = 0;
  for (const rel of independentModules()) total += [...independentCode(rel).matchAll(pattern)].length;
  return total;
}
function independentFilenames(edges) {
  const keys = new Set();
  for (const edge of edges) keys.add(path.resolve(BO_ROOT, path.dirname(edge.from), edge.name));
  return keys;
}
// 独立 Kosaraju 强连通分量，用于校验被测模块的 Tarjan 环结果。
function independentCycles(modules, edges) {
  const forward = new Map(modules.map(name => [name, []])), reverse = new Map(modules.map(name => [name, []]));
  for (const edge of edges) {
    if (!reverse.has(edge.to)) continue;
    forward.get(edge.from).push(edge.to);
    reverse.get(edge.to).push(edge.from);
  }
  const seen = new Set(), order = [];
  for (const start of modules) {
    if (seen.has(start)) continue;
    const stack = [[start, 0]]; seen.add(start);
    while (stack.length) {
      const frame = stack[stack.length - 1], [node, at] = frame;
      if (at < forward.get(node).length) {
        frame[1]++;
        const next = forward.get(node)[at];
        if (!seen.has(next)) { seen.add(next); stack.push([next, 0]); }
      } else { order.push(node); stack.pop(); }
    }
  }
  const assigned = new Set(), components = [];
  for (const start of [...order].reverse()) {
    if (assigned.has(start)) continue;
    const component = [], stack = [start]; assigned.add(start);
    while (stack.length) {
      const node = stack.pop(); component.push(node);
      for (const next of reverse.get(node)) if (!assigned.has(next)) { assigned.add(next); stack.push(next); }
    }
    components.push(component.sort());
  }
  return components.filter(c => c.length > 1 || forward.get(c[0]).includes(c[0])).sort((a, b) => a[0].localeCompare(b[0]));
}
function independentIntervalSites() {
  const out = [];
  for (const rel of independentModules()) {
    const code = independentCode(rel);
    for (const match of code.matchAll(/\bsetInterval\s*\(/g)) {
      const line = code.slice(0, match.index).split('\n').length;
      const open = code.lastIndexOf('`', match.index - 1), close = code.indexOf('`', match.index + 1);
      const embeddedHtml = open >= 0 && close > open && code.slice(open + 1, close).includes('<script>');
      out.push([rel, line, embeddedHtml]);
    }
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
}
function callArguments(code, openParen) {
  let depth = 0, quote = null;
  for (let i = openParen; i < code.length; i++) {
    const c = code[i];
    if (quote) { if (c === '\\') { i++; continue; } if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return code.slice(openParen + 1, i); }
  }
  return null;
}
function independentSnapshotSites() {
  const out = [];
  for (const rel of independentModules()) {
    const code = independentCode(rel);
    for (const match of code.matchAll(/\b(fetchEastmoneySnapshot|collectEastmoneySnapshot|fetchEastmoneyBreadth|fetchSnapshot)\s*\(/g)) {
      const offset = match.index, line = code.slice(0, offset).split('\n').length;
      const lineStart = code.lastIndexOf('\n', offset - 1) + 1;
      const declaration = /\bfunction\s+$/.test(code.slice(lineStart, offset));
      const args = callArguments(code, offset + match[0].length - 1);
      const scope = args === null ? null : args.replace(/\s+/g, ' ').trim();
      out.push({ file: rel, line, callee: match[1], scope,
        kind: declaration ? 'declaration' : scope === 'options' ? 'delegation' : 'physical' });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.callee.localeCompare(b.callee) || String(a.scope).localeCompare(String(b.scope)));
}

const MODULES = independentModules();
const EDGES = independentEdges();
const G = A.buildRequireGraph(BO_ROOT);
const R = A.countRuntimeConstructs(BO_ROOT);
const Q = A.analyzeFullMarketRequests(BO_ROOT);
const HIST = versions.historical().root;
const HistoricalAudit = require(path.join(HIST,'src/core/wb129-architecture-audit.cjs'));
const F = HistoricalAudit.verifyFrozenInterfaces(HIST);
const D = A.minimalDeduplicationPlan(G.edges, BO_ROOT);
const P = A.measurePerformance(BO_ROOT, { iterations: 3 });

test('真实调用图：节点/边/环逐项等于独立遍历，摘要可复现，字面量解析为纯函数', () => {
  assert.deepEqual(G.modules, MODULES);
  assert.deepEqual(G.edges, EDGES.filter(edge => edge.to !== null));
  const missing = EDGES.filter(edge => edge.to === null).map(edge => ({ from: edge.from, name: edge.name }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
  assert.deepEqual(G.unresolved, missing, '未解析边必须逐项等于独立遍历结果，不得隐瞒或补猜');
  assert.ok(G.modules.length > 800 && G.edges.length > 2500);
  assert.equal(G.sourceBytes, MODULES.reduce((sum, rel) => sum + fs.statSync(path.join(BO_ROOT, rel)).size, 0));
  assert.equal(G.digest, sha(Buffer.from(JSON.stringify({ modules: G.modules, edges: G.edges }))));
  const again = A.buildRequireGraph(BO_ROOT);
  assert.equal(again.digest, G.digest);
  assert.deepEqual(again.edges, G.edges);
  assert.equal(G.fanIn['src/core/a-share-calendar.js'], EDGES.filter(edge => edge.to === 'src/core/a-share-calendar.js').length);
  assert.equal(G.fanOut['src/core/fayo-integration-runtime.cjs'], EDGES.filter(edge => edge.from === 'src/core/fayo-integration-runtime.cjs').length);
  assert.equal(G.entryModules.length, MODULES.filter(name => !EDGES.some(edge => edge.to === name)).length);
  assert.equal(G.leafModules.length, MODULES.filter(name => !EDGES.some(edge => edge.from === name)).length);
  assert.deepEqual(G.cycles, independentCycles(G.modules, G.edges));
  assert.ok(G.cycles.length > 0, '真实调用图含源码级循环依赖，审计必须显式列出而不是自报无环');
  assert.deepEqual(G.duplicateModuleGroups, independentDuplicateGroups());
  assert.deepEqual(A.parseLiteralImports("const a=require('./a');import './b.mjs';const b=require('node:fs');const c=require(dyn);export * from '../c.mjs';"), ['../c.mjs', './a', './b.mjs']);
  assert.deepEqual(A.parseLiteralImports('const x=require("./x.js");import("./y.mjs");'), ['./x.js', './y.mjs']);
  assert.deepEqual(A.listSourceModules(SRC, BO_ROOT), MODULES);
});

function independentDuplicateGroups() {
  const groups = new Map();
  for (const rel of MODULES) {
    const digest = sha(fs.readFileSync(path.join(BO_ROOT, rel)));
    if (!groups.has(digest)) groups.set(digest, []);
    groups.get(digest).push(rel);
  }
  return [...groups.values()].filter(group => group.length > 1);
}

test('真实计数：定时器/缓存/请求原语逐项等于独立源码统计，Node 定时器生命周期无孤儿', () => {
  for (const [key, pattern] of Object.entries(RUNTIME)) assert.equal(R.counters[key], independentCount(pattern), key);
  assert.equal(R.nodeIntervalSites + R.embeddedHtmlIntervalSites, R.counters.setInterval);
  assert.deepEqual(R.intervalSites.map(s => [s.file, s.line, s.embeddedHtml]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]), independentIntervalSites());
  assert.equal(R.nodeIntervalSites, 4);
  assert.equal(R.embeddedHtmlIntervalSites, 2);
  assert.equal(R.intervalSites.find(site => site.file === 'src/server/close-scan-runtime.js').intervalMs, 300000);
  assert.equal(R.intervalSites.find(site => site.file === 'src/research/shortline-notice-scheduler.js').intervalMs, 250);
  assert.equal(R.intervalSites.find(site => site.embeddedHtml && site.file === 'src/core/paper-monitor.js').intervalMs, 30000);
  assert.equal(R.orphanIntervalFiles.length, 0);
  assert.equal(R.intervalFilesWithCleanup.length, R.intervalFiles.length);
  assert.ok(R.intervalSites.every(site => site.hasClearIntervalInFile && site.hasUnrefInFile));
  assert.deepEqual(R.cacheModules, MODULES.filter(rel => /cache/i.test(rel)));
  assert.equal(R.cacheWordFiles, MODULES.filter(rel => [...independentCode(rel).matchAll(RUNTIME.cacheWord)].length > 0).length);
  assert.equal(R.counters.singleFlight, 3);
  assert.ok(R.counters.requestGovernor > 0 && R.counters.researchRequest > 0);
});

test('全市场重复请求：真实调用点与实参作用域，物理读取互异且默认作用域由 singleFlight 合并', () => {
  assert.deepEqual(Q.sites, independentSnapshotSites());
  assert.equal(Q.physicalRequests + Q.declarations + Q.delegations, Q.sites.length);
  assert.equal(Q.endpoint, /const ENDPOINT\s*=\s*'([^']+)'/.exec(independentCode(Q.snapshotModule))[1]);
  assert.equal(Q.endpoint, 'https://push2.eastmoney.com/api/qt/clist/get');
  assert.deepEqual(Q.consumerModules, EDGES.filter(edge => edge.to === Q.snapshotModule).map(edge => edge.from));
  assert.equal(Q.consumerModules.length, 2);
  assert.equal(Q.singleFlightProtected, true);
  assert.match(independentCode(Q.snapshotModule), /readDefaultSnapshot\s*=\s*singleFlight\s*\(/);
  assert.equal(Q.requestGroups.every(group => group.sites === 1), true, '每个实参作用域只有一次物理读取');
  assert.equal(Q.requestGroups.find(group => group.key === 'default:').coalescedBySingleFlight, true);
  assert.equal(Q.duplicateRequestGroups.length, 0);
  assert.equal(Q.duplicatePhysicalRequests, 0);
  assert.match(Q.basis, /singleFlight/);
});

test('最小去重：真实重复解析工作量与单一来源接线方案逐边等价', () => {
  const keys = independentFilenames(G.edges);
  assert.equal(D.totalLookups, G.edges.length);
  assert.equal(D.uniqueKeys, keys.size);
  assert.equal(D.redundantLookups, G.edges.length - keys.size);
  assert.ok(D.redundantLookups > 1000, '真实重复解析问题来自同一目录下的相同相对导入');
  assert.equal(D.duplicateGroups, D.plan.length);
  assert.ok(D.plan.every(group => group.lookups > 1 && group.singleSource !== null));
  for (const group of D.plan) assert.ok(group.sites.every(site => site.to === group.singleSource), '接线方案不得改变任何一条边的解析目标');
  assert.equal(D.plan.reduce((sum, group) => sum + group.lookups, 0) + (D.uniqueKeys - D.duplicateGroups), G.edges.length);

  const reader = A.createRequireResolver(BO_ROOT);
  for (const edge of G.edges) assert.equal(reader(edge.from, edge.name), edge.to, '去重解析必须与逐条解析得到同一真实目标');
  assert.deepEqual(reader.stats(), { lookups: G.edges.length, misses: keys.size, hits: G.edges.length - keys.size });
  assert.equal(reader.memoSize(), keys.size);
  assert.equal(reader('src/core/wb129-does-not-exist.js', './missing'), null);
  assert.equal(A.resolveImport(BO_ROOT, 'src/core/fayo-integration-runtime.cjs', './phoenix-backend-runtime.cjs').target, 'src/core/phoenix-backend-runtime.cjs');
  assert.equal(A.resolveImport(BO_ROOT, 'src/core/x.js', '../../../../outside-secret'), null, '越界解析必须拒绝');
  assert.throws(() => A.createRequireResolver('relative'), /绝对源码根目录/);
});

test('实测性能：真实边集上的耗时与工作量，去重减少解析次数而非减少请求', () => {
  assert.equal(P.iterations, 3);
  assert.equal(P.graphBuildSamplesMs.length, 3);
  assert.ok(P.graphBuildSamplesMs.every(value => Number.isFinite(value) && value > 0));
  assert.equal(P.graphBuildMedianMs, [...P.graphBuildSamplesMs].sort((a, b) => a - b)[1]);
  assert.equal(P.edges, G.edges.length);
  assert.equal(P.modules, G.modules.length);
  assert.equal(P.sourceBytes, G.sourceBytes);
  assert.equal(P.naive.lookups, G.edges.length);
  assert.equal(P.naive.resolved, G.edges.length);
  assert.ok(P.naive.elapsedMs > 0);
  assert.equal(P.deduplicated.lookups, G.edges.length);
  assert.equal(P.deduplicated.misses, D.uniqueKeys);
  assert.equal(P.deduplicated.hits, D.redundantLookups);
  assert.equal(P.deduplicated.resolved, G.edges.length);
  assert.ok(P.deduplicated.elapsedMs > 0);
  assert.ok(P.deduplicated.misses < P.naive.lookups, '最小去重减少的是重复解析工作量，不是业务请求');
  assert.equal(P.speedup, Number((P.naive.elapsedMs / P.deduplicated.elapsedMs).toFixed(3)));
});

test('冻结指纹真实复算：456 诊断、25 信号、SEEDS=26，审计模块不入闭包，server.js 字节不变', () => {
  const { diagnosticImplementationManifest, SEEDS } = require('../src/core/evolution-diagnostic-version.js');
  const { buildSignalRuleSourceManifest } = require('../src/core/signal-rule-manifest.js');
  const current = versions.verifyCurrent();
  const live = A.verifyFrozenInterfaces(BO_ROOT);
  assert.equal(live.diagnosticMatchesFrozen && live.signalMatchesFrozen && live.seedsMatchFrozen,true);
  assert.deepEqual(live.diagnosticPaths,current.diagnostic.files.map(f=>f.path));
  assert.deepEqual(live.signalPaths,current.signal.files.map(f=>f.path));
  assert.equal(live.auditModuleInFrozenLists,false);
  const dm = diagnosticImplementationManifest({ root: HIST });
  const sm = buildSignalRuleSourceManifest(HIST);
  assert.equal(dm.files.length, FROZEN.diagnosticFiles);
  assert.equal(dm.fingerprint, FROZEN.diagnosticFingerprint);
  assert.equal(sm.files.length, FROZEN.signalFiles);
  assert.equal(sm.status, 'complete');
  assert.equal(sm.fingerprint, FROZEN.signalFingerprint);
  assert.equal(SEEDS.length, FROZEN.seeds);
  assert.equal(F.diagnostic.files, dm.files.length);
  assert.equal(F.diagnostic.fingerprint, dm.fingerprint);
  assert.equal(F.signal.fingerprint, sm.fingerprint);
  assert.equal(F.seeds, SEEDS.length);
  assert.equal(F.diagnosticMatchesFrozen && F.signalMatchesFrozen && F.seedsMatchFrozen, true);
  assert.deepEqual(F.diagnosticPaths, dm.files.map(file => file.path));
  assert.deepEqual(F.signalPaths, sm.files.map(file => file.path));
  // 既有清单的真实事实：456 闭包不含 server.js；25 文件固定清单（signal-rule-manifest.js:4）
  // Verify the exact Phoenix server and independently recover the previous WB129
  // fingerprint by replacing just this digest. All other 24 inputs must be identical.
  const server = sm.files.find(f=>f.path==='server.js');
  assert.equal(server.sha256, 'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3');
  const {fingerprint:liveFingerprint,...liveSignal}=sm;
  assert.equal(liveFingerprint,FROZEN.signalFingerprint);
  const previous = priorSignal(liveSignal).files.map(f=>f.path==='server.js'?{...f,sha256:'10ebdc32675f2e25090714bfeb222be13a1edff057cf518b18e1fb7cebb4d1a2'}:f);
  assert.equal(sha(JSON.stringify({schemaVersion:sm.schemaVersion,status:sm.status,files:previous})),
    '7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11');
  assert.equal(F.serverJsInDiagnosticList, false);
  assert.equal(F.serverJsInSignalList, true);
  assert.equal(F.auditModuleInFrozenLists, false);
  assert.equal(F.diagnosticPaths.includes('src/core/wb129-architecture-audit.cjs'), false);
  const committed = execFileSync('git', ['show', 'HEAD:V6_BO/server.js'], { cwd: REPO_ROOT, maxBuffer: 32 * 1024 * 1024 });
  assert.equal(sha(fs.readFileSync(path.join(BO_ROOT, 'server.js'))), sha(committed), 'server.js 字节必须与 HEAD 一致');
});

test('只读与聚合入口：聚合字段来自真实遍历/计数/复算，调用不改动任何源码字节', () => {
  const watched = ['server.js', 'src/core/signal-rule-manifest.js', 'src/core/evolution-diagnostic-version.js',
    'src/core/eastmoney-market-snapshot.js', 'src/server/bootstrap.js'];
  const before = watched.map(rel => {
    const stat = fs.statSync(path.join(BO_ROOT, rel));
    return [rel, stat.size, stat.mtimeMs, sha(fs.readFileSync(path.join(BO_ROOT, rel)))];
  });
  const treeBefore = independentModules();
  const report = A.buildArchitectureAudit(BO_ROOT, { iterations: 1 });
  const after = watched.map(rel => {
    const stat = fs.statSync(path.join(BO_ROOT, rel));
    return [rel, stat.size, stat.mtimeMs, sha(fs.readFileSync(path.join(BO_ROOT, rel)))];
  });
  assert.deepEqual(after, before, '架构审计为只读，不得写盘或改动既有源码');
  assert.deepEqual(independentModules(), treeBefore, '架构审计不得新建第二套模块体系');
  assert.equal(report.graph.modules, G.modules.length);
  assert.equal(report.graph.edges, G.edges.length);
  assert.equal(report.graph.unresolved, G.unresolved.length);
  assert.equal(report.graph.distinctTargets, Object.keys(G.fanIn).length);
  assert.equal(report.graph.cycles, G.cycles.length);
  assert.equal(report.graph.digest, G.digest);
  assert.equal(report.runtime.timers.setInterval, R.counters.setInterval);
  assert.equal(report.runtime.nodeIntervalSites, R.nodeIntervalSites);
  assert.equal(report.runtime.orphanIntervalFiles.length, R.orphanIntervalFiles.length);
  assert.equal(report.runtime.cacheModules, R.cacheModules.length);
  assert.equal(report.requests.endpoint, Q.endpoint);
  assert.equal(report.requests.physicalRequests, Q.physicalRequests);
  assert.equal(report.requests.duplicatePhysicalRequests, 0);
  assert.equal(report.deduplication.redundantLookups, D.redundantLookups);
  assert.equal(report.frozen.diagnosticFingerprint, versions.CANDIDATE.diagnosticFingerprint);
  assert.equal(report.frozen.signalFingerprint, versions.CANDIDATE.signalFingerprint);
  {
    const report = HistoricalAudit.buildArchitectureAudit(HIST,{iterations:1});
    assert.equal(report.frozen.diagnosticFingerprint, FROZEN.diagnosticFingerprint);
    assert.equal(report.frozen.signalFingerprint, FROZEN.signalFingerprint);
    assert.equal(report.frozen.allMatch, true);
  }
  assert.equal(report.frozen.seeds, FROZEN.seeds);
  assert.equal(report.frozen.allMatch, true);
  assert.equal(report.frozen.serverJsInDiagnosticList, false);
  assert.equal(report.frozen.serverJsInSignalList, true);
  assert.ok(report.performance.graphBuildMedianMs > 0);
  assert.equal(A.FROZEN.diagnosticFingerprint, FROZEN.diagnosticFingerprint);
});

test('the recovery fix leaves all other Phoenix signal dependencies byte-identical', () => {
  const {fingerprint,...prior}=require('../src/core/signal-rule-manifest').buildSignalRuleSourceManifest(HIST);
  assert.equal(fingerprint,FROZEN.signalFingerprint);
  prior.files=priorSignal(prior).files;
  prior.files=prior.files.map(f=>f.path==='server.js'
    ? {...f,sha256:'f4a12e8be1766776c1ee0f82afca562cddeb60dca534f9d3f789c64038c420b9'} : f);
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(prior)).digest('hex'),
    '556c7a3c27fa24cb965b66d006cf663d6c8775d98d2e6a9cf93355cb47d43b26');
});

test('1151 单次回放缓存仅改变一个诊断依赖，反向还原 WB129 的 456 文件摘要',()=>{
  const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version.js');
  const {fingerprint,...manifest}=diagnosticImplementationManifest({root:HIST});
  assert.equal(fingerprint,FROZEN.diagnosticFingerprint);
  manifest.files=priorDiagnostic(manifest).files;
  const file=manifest.files.find(f=>f.path==='src/strategy/research-v2-limit-ladder-engine.js');
  const sha=value=>require('node:crypto').createHash('sha256').update(value).digest('hex');
  assert.equal(file.sha256,'a35841dd906646bf0d97bb2cdf19b064627dda05017a8dcf086314486003d349');
  const original=require('node:child_process').execFileSync('git',['show',
    '9f6f551d2edbe969c4abb9b6bccaf0b40bdf9e65:V6_BO/'+file.path],{cwd:BO_ROOT});
  file.sha256=sha(original);
  file.bytes=original.length;
  assert.equal(sha(JSON.stringify(manifest)),'43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e');
});

function beforeAlignedTracing(){
  const current=oldBytes('server.js').toString('utf8');
  const start=current.indexOf('  // Register the scheduled callback now');
  const end=current.indexOf('  // ⛔ if 轮',start);
  assert.ok(start>0 && end>start);
  const legacy=current.slice(0,start)+[
    '  setTimeout(()=>{',
    "    tracedInterval('allstocks',baseRound,REFRESH_LAYERS.allMarket.producerMs);",
    '    return baseRound();',
    "  },require('./src/core/refresh-cadence').nextBaseDelay(Date.now()));",
    ''
  ].join('\n')+current.slice(end);
  return legacy;
}

test('Before aligned tracing, manual wash and watch identity bindings are the only deltas from the frozen 93f0c765 signal manifest',()=>{
  const {fingerprint,...prior}=require('../src/core/signal-rule-manifest').buildSignalRuleSourceManifest(HIST);
  assert.equal(fingerprint,FROZEN.signalFingerprint);
  prior.files=priorSignal(prior).files;
  const candidate=beforeAlignedTracing();
  const source=require('node:child_process').execFileSync('git',[
    'show','12dc1a96d7c8bb3ac9d13c4a4dea72049991df31:V6_BO/server.js'
  ],{cwd:BO_ROOT,encoding:'utf8',maxBuffer:8*1024*1024});
  const watchBase=require('node:child_process').execFileSync('git',[
    'show','00b7cf19f18e09dd58b286a2a67241f00e538d77:V6_BO/server.js'
  ],{cwd:BO_ROOT,encoding:'utf8',maxBuffer:8*1024*1024});
  const outsideName=s=>{
    const route=s.indexOf("  if (p === '/api/fast-stock-moves/watch')");
    const first=s.indexOf('      const code = input.code;',route);
    const last=s.indexOf('      return json(res, { ok:true, items:fastStockWatch.set',first);
    assert.ok(route>0&&first>route&&last>first&&last-first<800);
    return s.slice(0,first)+s.slice(last);
  };
  assert.ok(outsideName(candidate)===outsideName(watchBase));
  const outsideManualReply=s=>{
    const first=s.indexOf("    if(retainMarketCardResponse(res,'wash',board,max))");
    const last=s.indexOf('    })();',first);
    assert.ok(first>0&&last>first);
    return s.slice(0,first)+s.slice(last);
  };
  assert.ok(outsideManualReply(watchBase)===outsideManualReply(source));
  const added=`        // A busy or fallback scan may return a wider shared publication.
        // Keep its reported count and never truncate the shared cache in place.
        if(Array.isArray(d?.items)&&d.items.length>max)d={...d,items:d.items.slice(0,max)};
`;
  assert.equal(source.split(added).length,2);
  const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
  const server=prior.files.find(f=>f.path==='server.js');
  assert.equal(digest(watchBase),'2cdc84f00695b5485b7d4bfc748ad0331d25e354436138491011161f50ab6854');
  assert.equal(digest(JSON.stringify({...prior,files:prior.files.map(f=>f===server?{...f,sha256:digest(watchBase)}:f)})),
    '27ae64d4549d84bff2c09a2d099a55503bfbf44b9b787ea74b2531fa8b91209d');
  assert.equal(digest(source),'d294af4ce19a1af7a3dfd08ec74f42e1cc3b956a8f7d33b6adfe76382a7e67a4');
  assert.equal(digest(JSON.stringify({...prior,files:prior.files.map(f=>f===server?{...f,sha256:digest(source)}:f)})),
    '3c7f9df6ac91396bf8ae85a2f5707ea8e77d58562f62dccb59e6a8c785df9754');
  const restored=digest(source.replace(added,''));
  prior.files=prior.files.map(f=>f===server?{...f,sha256:restored}:f);
  assert.equal(restored,'1aae3b89bc4131d25ba4ded2f99e974af1058b93a3925787b9cd07870c44f549');
  assert.equal(digest(JSON.stringify(prior)),'533552d6d8614ce693a37d7dff3b559ec662b6447f430b3418b5c430fdcd0d17');
});

test('the aligned first callback changes only the timer adapter in the frozen Phoenix server',()=>{
  const {fingerprint,...prior}=require('../src/core/signal-rule-manifest').buildSignalRuleSourceManifest(HIST);
  assert.equal(fingerprint,FROZEN.signalFingerprint);
  prior.files=priorSignal(prior).files;
  const legacy=beforeAlignedTracing();
  const digest=crypto.createHash('sha256').update(legacy).digest('hex');
  assert.equal(digest,'19e9f8b2f291f85427a92871af73cdb53c6dc250988d3723d9100479e7a81fed');
  prior.files=prior.files.map(f=>f.path==='server.js'?{...f,sha256:digest}:f);
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(prior)).digest('hex'),
    '170037148ad2dceb2d055ec901c1c6644bc67e70aac4eacfd72a1e8b0ec87aed');
});

// The two verified manifests are distinct contracts. Keep the historical
// digests pinned and reverse only the reviewed file delta from Git objects.
// No runtime manifest or evidence object is normalized by this test.
const legacyHead='4d7a387a9fa76e75e3db928502c10f621be779c9';
const legacySignal='208e0cdcc37d667fa4d1a3d6944ecb61a667a6c9209d965d447566da90c61df9';
const legacyDiagnostic='d5830cb910a4d52873fe1ab8dc8f2e07dd4eae319f59396e5121e73f067fffa9';
const legacyServer='896ee3d3557e3a863e517e7140c3268a3e5f28c829f227768258750842b6cc1e';
const changedDiagnostic=['analysis.js','src/core/corporate-settlements.js',
 'src/core/market-request-governor.js','src/core/paper-application-service.js','src/core/paper-fill-evidence.js',
 'src/core/research-calendar-source.js','src/core/trading-fees.js',
 'src/core/trend-pool-order.js','src/server/repair-pattern-observation-reader.js'];
const changedSignal=['analysis.js','server.js'];
const oldBytes = file => execFileSync('git',['show',legacyHead+':V6_BO/'+file],
 {cwd:REPO_ROOT,maxBuffer:16*1024*1024});
function historicalFiles(files,paths){
 const remaining=new Set(paths);
 const result=files.map(file=>{
  if(!remaining.delete(file.path))return file;
  const bytes=oldBytes(file.path),hash=sha(bytes);
  assert.notEqual(file.sha256,hash,file.path+' must be an actual delta');
  assert.equal(file.sha256,sha(fs.readFileSync(path.join(HIST,file.path))));
  return {...file,sha256:hash,...('bytes' in file?{bytes:bytes.length}:{})};
 });
 assert.equal(remaining.size,0);
 return result;
}
function priorSignal(manifest){
 const value={...manifest,files:historicalFiles(manifest.files,changedSignal)};
 assert.equal(sha(JSON.stringify(value)),legacySignal);
 assert.equal(value.files.find(f=>f.path==='server.js').sha256,legacyServer);
 return value;
}
function priorDiagnostic(manifest){
 const value={...manifest,files:historicalFiles(manifest.files,changedDiagnostic)};
 assert.equal(sha(JSON.stringify(value)),legacyDiagnostic);
 return value;
}
test('reconcile the two full immutable inventories with the historical tree and reject non-reviewed drift',()=>{
 const {fingerprint:sf,...signal}=require('../src/core/signal-rule-manifest').buildSignalRuleSourceManifest(HIST);
 const {fingerprint:df,...diag}=require('../src/core/evolution-diagnostic-version').diagnosticImplementationManifest({root:HIST});
 assert.equal(sf,FROZEN.signalFingerprint);
 assert.equal(df,FROZEN.diagnosticFingerprint);
 priorSignal(signal);
 priorDiagnostic(diag);
 for(const [inventory,verify] of [[signal,priorSignal],[diag,priorDiagnostic]]){
  const broken=structuredClone(inventory);
  broken.files.find(f=>f.path==='analysis.js').sha256='0'.repeat(64);
  assert.throws(()=>verify(broken),assert.AssertionError);
  const outside=structuredClone(inventory);
  outside.files.find(f=>f.path.endsWith('signal-rule-manifest.js')||f.path.endsWith('evolution-diagnostic-version.js')).sha256='0'.repeat(64);
  assert.throws(()=>verify(outside),assert.AssertionError);
 }
});

// The two execution modules are the only diagnostic delta from the verified
// second integration. Rebuild the entire intermediate manifest as well.
test('paper execution fixes retain the complete df73f623 diagnostic checkpoint',()=>{
 const head='df73f62398d5493ee52ef29713a7ca87aca84c94';
 const prior='8cc07b4ad6c5ef8399408dfe5103a4f92daa3cc68a2796e369ba572292379c03';
 const {fingerprint,...manifest}=require('../src/core/evolution-diagnostic-version').diagnosticImplementationManifest({root:HIST});
 assert.equal(fingerprint,FROZEN.diagnosticFingerprint);
 const files=new Set(['src/core/paper-application-service.js','src/core/paper-fill-evidence.js']);
 manifest.files=manifest.files.map(file=>{
  if(!files.delete(file.path))return file;
  const original=execFileSync('git',['show',head+':V6_BO/'+file.path],{cwd:REPO_ROOT});
  assert.notEqual(file.sha256,sha(original));
  assert.equal(file.sha256,sha(fs.readFileSync(path.join(HIST,file.path))));
  return {...file,sha256:sha(original),...('bytes' in file?{bytes:original.length}:{})};
 });
 assert.equal(files.size,0);
 assert.equal(sha(JSON.stringify(manifest)),prior);
});
