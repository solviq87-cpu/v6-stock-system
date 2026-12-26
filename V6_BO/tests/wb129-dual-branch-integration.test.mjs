'use strict';
// WB-129 阶段⑦ 双分支从共同祖先无损集成候选「两方保护证明」只读核证专项复验。
// 断言对象：本地 git 只读命令真实输出重算的共同祖先、22/9 提交清单、两方文件改动面、
// 潜在冲突面清单、凤凰定版与麒麟 WB126–128 成果覆盖关系、纯函数真实行为。
// 不接受自报布尔、哈希存在、文件存在或重复报告冒充功能。
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BO_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BO_ROOT, '..');
const M = require('../src/core/wb129-dual-branch-integration.cjs');
const B = M.BASELINE;

const git = (...args) => execFileSync('git', args, {
  cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
});
const gitStatus = (...args) => spawnSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).status;
const RANGE = `${B.mergeBase}..${B.qilinHead}`;

// 独立实现：不复用被测模块的解析/分类函数，用于交叉核证真实 git 输出。
const independentNameStatus = (text) => String(text).trim().split(/\r?\n/).filter(Boolean)
  .map(line => { const f = line.split('\t'); return { status: f[0][0], path: f[f.length - 1] }; });
const independentRevList = (text) => String(text).trim().split(/\r?\n/).filter(line => /^[0-9a-f]{40}$/.test(line));
const independentPhoenixUnion = () => {
  const map = new Map();
  for (const [sha, files] of Object.entries(M.PHOENIX_FILE_LEDGER)) {
    for (const [status, filePath] of files) {
      if (!map.has(filePath)) map.set(filePath, { path: filePath, status, commits: [] });
      const row = map.get(filePath);
      row.commits.push(sha);
      if (status === 'A') row.status = 'A';
    }
  }
  return [...map.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
};
const independentLogAdditions = (text, shas) => {
  const wanted = new Set(shas), out = [];
  let sha = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (line.startsWith('COMMIT ')) sha = line.slice(7).split(/\s+/)[0];
    else if (sha && wanted.has(sha) && line.startsWith('A\t')) out.push(line.slice(2));
  }
  return [...new Set(out)].sort();
};

const qilinNameStatus = git('diff', '--name-status', '-M', B.mergeBase, B.qilinHead);
const qilinRevList = git('rev-list', RANGE);
const qilinLogNameStatus = git('log', '--no-decorate', '--format=COMMIT %H %s', '--name-status', RANGE);
const phoenixUnion = independentPhoenixUnion();
const V = M.buildDualBranchVerification({
  mergeBaseOutput: git('merge-base', B.mergeBase, B.qilinHead),
  ancestorCheckExit: gitStatus('merge-base', '--is-ancestor', B.mergeBase, B.qilinHead),
  qilinRevList,
  qilinNameStatus,
  qilinLogNameStatus,
});

test('共同祖先 6defad00 由本地 git merge-base / cat-file / is-ancestor 真实核证', () => {
  assert.equal(git('merge-base', B.mergeBase, B.qilinHead).trim(), B.mergeBase);
  assert.equal(gitStatus('merge-base', '--is-ancestor', B.mergeBase, B.qilinHead), 0);
  assert.equal(git('cat-file', '-t', B.mergeBase).trim(), 'commit');
  assert.equal(git('cat-file', '-t', B.qilinHead).trim(), 'commit');
  assert.equal(git('show', '-s', '--format=%P', B.mergeBase).trim(),
    git('rev-parse', '14adcc3508b2d8841d2f9e3176e5f7bd90661b08').trim());
  assert.equal(V.mergeBase, B.mergeBase);
  assert.equal(V.mergeBaseConsistent, true);
  assert.equal(V.ancestorCheckPassed, true);
  // V replays the original API-only receipt. Verify the actual integration
  // graph separately; absence of the Phoenix objects must no longer pass.
  assert.equal(V.localPhoenixObjectAvailable, false);
  assert.equal(B.compareStatus, 'diverged');
});

test('整合候选完整父图、九次凤凰提交逐文件及双方同路径原件核证', () => {
  assert.equal(git('merge-base', B.qilinHead, B.phoenixHead).trim(), B.mergeBase);
  for (const head of [B.qilinHead, B.phoenixHead]) {
    assert.equal(gitStatus('merge-base', '--is-ancestor', head, 'HEAD'), 0);
  }
  assert.deepEqual(independentRevList(git('rev-list', B.mergeBase + '..' + B.phoenixHead)), M.PHOENIX_COMMITS);
  // The original 07a761db API response stopped at row 30. Keep that receipt,
  // but require its six remaining paths against the immutable commit as well.
  const recoveryTest = 'V6_BO/tests/restore-1229-original-archives.test.mjs';
  const recoveryProof = 'docs/validation/fayo-wb122-original-archive-restoration-20261225.json';
  const omitted = [
    ['A', 'V6_BO/tests/phoenix-tianshu-closeout.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-tianshu-layout-dedup.test.mjs'],
    ['A', recoveryTest],
    ['M', 'V6_BO/tests/tianshu-ui-integration.test.js'],
    ['M', 'docs/validation/fayo-muse-handoff-20261215/integration/cards.csv'],
    ['A', recoveryProof],
  ];
  const paths = new Set();
  for (const [i, sha] of M.PHOENIX_COMMITS.entries()) {
    const parent = M.PHOENIX_API_CHAIN[i + 1];
    assert.equal(git('show', '-s', '--format=%P', sha).trim(), parent);
    const actual = independentNameStatus(git('diff', '--name-status', parent, sha));
    const expected = [...M.PHOENIX_FILE_LEDGER[sha]];
    if (sha === '07a761db33a72e1937690a2a6de3f9fc6d3d18c5') expected.push(...omitted);
    assert.deepEqual(actual.map(r => r.status + '\t' + r.path).sort(), expected.map(r => r.join('\t')).sort(), sha);
    for (const row of actual) paths.add(row.path);
  }
  assert.equal(paths.size, 61);
  const shared = independentNameStatus(qilinNameStatus).map(r => r.path).filter(f => paths.has(f));
  assert.deepEqual(shared.sort(), [recoveryTest, recoveryProof].sort());
  for (const file of shared) {
    const blob = git('rev-parse', B.qilinHead + ':' + file).trim();
    assert.equal(git('rev-parse', B.phoenixHead + ':' + file).trim(), blob, file);
    assert.equal(git('rev-parse', 'HEAD:' + file).trim(), blob, file);
  }
});

test('麒麟侧 22 提交清单：git rev-list / git log 与解析结果逐项一致', () => {
  const rev = independentRevList(qilinRevList);
  const log = independentRevList(git('log', '--format=%H', RANGE));
  assert.equal(git('rev-list', '--count', RANGE).trim(), String(B.aheadBy));
  assert.equal(rev.length, 22);
  assert.deepEqual(rev, log);
  assert.deepEqual(rev, M.QILIN_COMMITS);
  assert.deepEqual(M.parseRevList(qilinRevList), M.QILIN_COMMITS);
  assert.equal(V.qilinCommitCount, 22);
  assert.equal(V.qilinCommitsMatch, true);
  assert.equal(V.qilinCommits[0], B.qilinHead);
  assert.equal(V.qilinCommits[21], '76c06cc8f24993b1463a6069869f39e9dfacb62f');
  assert.equal(B.totalCommits, 22);
});

test('凤凰侧 9 提交清单：GitHub API 首父链形状与共同祖先锚点核证', () => {
  const chain = M.verifyApiCommitChain();
  assert.equal(chain.count, B.behindBy);
  assert.equal(chain.head, B.phoenixHead);
  assert.equal(chain.ancestor, B.mergeBase);
  assert.equal(chain.anchorIndex, 9);
  assert.equal(chain.allSha, true);
  assert.equal(chain.duplicates, 0);
  assert.equal(chain.chainShapeValid, true);
  assert.deepEqual(chain.commits, M.PHOENIX_COMMITS);
  assert.deepEqual(Object.keys(M.PHOENIX_FILE_LEDGER).sort(), [...M.PHOENIX_COMMITS].sort());
  assert.equal(M.PHOENIX_API_CHAIN[0], B.phoenixHead);
  assert.equal(M.PHOENIX_API_CHAIN[9], B.mergeBase);
  assert.equal(V.phoenixCommitCount, 9);
  assert.equal(V.chain.chainShapeValid, true);
});

test('麒麟文件改动面：git diff --name-status -M 独立重算 59 项（57 A + 2 M）', () => {
  const entries = independentNameStatus(qilinNameStatus);
  assert.equal(entries.length, 59);
  assert.equal(entries.filter(e => e.status === 'A').length, 57);
  assert.equal(entries.filter(e => e.status === 'M').length, 2);
  assert.deepEqual(entries.filter(e => e.status === 'M').map(e => e.path).sort(), [
    'V6_BO/src/server/bootstrap.js', 'V6_BO/tests/helpers/v6-studio-fixture.js',
  ]);
  const parsed = M.parseNameStatus(qilinNameStatus);
  assert.deepEqual(parsed.map(e => e.path), entries.map(e => e.path));
  assert.equal(V.surfaces.qilin.count, 59);
  assert.deepEqual(V.surfaces.qilin.paths, entries.map(e => e.path).sort());
  assert.equal(V.surfaces.qilin.added.length, 57);
  assert.deepEqual(V.surfaces.qilin.modified, [
    'V6_BO/src/server/bootstrap.js', 'V6_BO/tests/helpers/v6-studio-fixture.js',
  ]);
  assert.equal(V.surfaces.qilin.paths.some(p => p.startsWith('V6_BO/public/nova/')), false);
  assert.equal(V.surfaces.qilin.paths.includes('V6_BO/server.js'), false);
  assert.equal(git('diff', '--name-only', B.mergeBase, B.qilinHead, '--', 'V6_BO/public/nova/tianshu.html').trim(), '');
  assert.equal(git('diff', '--name-only', B.mergeBase, B.qilinHead, '--', 'V6_BO/server.js').trim(), '');
});

test('凤凰文件改动面：9 提交 stats 独立并集 55 项，与 buildPhoenixSurface 一致', () => {
  const surface = M.buildPhoenixSurface();
  assert.equal(phoenixUnion.length, 55);
  assert.deepEqual(surface.paths, phoenixUnion.map(row => row.path));
  assert.deepEqual(surface.added, phoenixUnion.filter(row => row.status === 'A').map(row => row.path));
  assert.equal(surface.count, 55);
  assert.equal(V.surfaces.phoenix.count, 55);
  assert.deepEqual(V.surfaces.phoenix.paths, phoenixUnion.map(row => row.path));
  assert.equal(surface.paths.includes('V6_BO/public/nova/tianshu.html'), true);
  assert.equal(surface.paths.includes('V6_BO/server.js'), true);
  assert.equal(surface.paths.includes('V6_BO/tests/phoenix-22pools-folding.test.mjs'), true);
  assert.equal(surface.paths.some(p => p.startsWith('V6_BO/src/core/')), false);
  assert.equal(surface.paths.includes('V6_BO/src/server/bootstrap.js'), false);
  assert.equal(surface.paths.some(p => p.startsWith('docs/validation/')), false);
  assert.equal(surface.byTopDir['V6_BO/public/nova'], 28);
  assert.equal(surface.added.length, 23);
  assert.equal(surface.modified.length, 32);
});

test('潜在冲突面清单为空：两方路径交集独立重算 = []，双方独有面 59 / 55', () => {
  const qilinPaths = new Set(independentNameStatus(qilinNameStatus).map(e => e.path));
  const phoenixPaths = new Set(phoenixUnion.map(row => row.path));
  const overlap = [...qilinPaths].filter(p => phoenixPaths.has(p));
  assert.deepEqual(overlap, []);
  assert.deepEqual(V.conflictSurface, []);
  assert.deepEqual(M.classifyDualSurfaces(M.parseNameStatus(qilinNameStatus),
    M.buildPhoenixSurface().entries).conflictSurface, []);
  assert.equal(V.surfaces.counts.conflictFiles, 0);
  assert.equal(V.qilinOnly.length, 59);
  assert.equal(V.phoenixOnly.length, 55);
  assert.deepEqual(V.qilinOnly, [...qilinPaths].sort());
  assert.deepEqual(V.phoenixOnly, [...phoenixPaths].sort());
});

test('凤凰九窗口 / C01–C40 / 22 池相关文件未被麒麟分支覆盖', () => {
  for (const [group, detail] of Object.entries(V.design)) {
    assert.ok(detail.presentInPhoenixSurface.length > 0, `${group} 必须有真实文件证据`);
    assert.deepEqual(detail.overwrittenByQilin, [], `${group} 不得被麒麟改动面覆盖`);
  }
  assert.equal(V.design.nineWindows.presentInPhoenixSurface.length, 14);
  assert.equal(V.design.cardRange.presentInPhoenixSurface.length, 9);
  assert.equal(V.design.pools22.presentInPhoenixSurface.length, 6);
  const tianshu = git('show', `${B.qilinHead}:V6_BO/public/nova/tianshu.html`);
  const cardIds = [...new Set(tianshu.match(/\bC(?:0[1-9]|[1-3][0-9]|40)\b/g) || [])].sort();
  assert.equal(cardIds.length, 40);
  assert.equal(cardIds[0], 'C01');
  assert.equal(cardIds[39], 'C40');
  assert.match(tianshu, /22池/);
  const tree = git('ls-tree', '-r', '--name-only', B.qilinHead, 'V6_BO/public/nova');
  assert.match(tree, /V6_BO\/public\/nova\/tianshu\.html/);
  assert.match(tree, /V6_BO\/public\/nova\/card-audit\.mjs/);
  assert.match(tree, /V6_BO\/public\/nova\/system-picks\.mjs/);
});

test('麒麟 WB126–128 新增文件：git log --name-status 独立重算 16 项，全部不与凤凰冲突', () => {
  const independent = independentLogAdditions(qilinLogNameStatus, M.WB126_128_COMMITS);
  assert.equal(independent.length, 16);
  assert.deepEqual(V.wb126to128.files, independent);
  assert.equal(M.parseLogNameStatus(qilinLogNameStatus).length, 22);
  assert.equal(V.wb126to128.commits.length, 8);
  const phoenixPaths = new Set(V.surfaces.phoenix.paths);
  assert.equal(V.wb126to128.files.filter(p => phoenixPaths.has(p)).length, 0);
  for (const expected of [
    'V6_BO/src/core/fayo-integration-runtime.cjs',
    'V6_BO/src/core/taskbook-real-verification-runtime.cjs',
    'V6_BO/src/core/total-taskbook-closure-runtime.cjs',
    'V6_BO/tests/wb126-lineage-acceptance-1229.test.mjs',
    'V6_BO/tests/wb127-total-taskbook-closure.test.mjs',
    'V6_BO/tests/wb128-real-verification.test.mjs',
    'docs/validation/fayo-wb128-real-verification-20261226.json',
  ]) assert.ok(V.wb126to128.files.includes(expected), `${expected} 必须是 WB126–128 真实新增文件`);
});

test('两方保护证明：每方必须保留成果、可回滚共存方式、不合并 dev 的约束均为真实计算', () => {
  const proof = V.protectionProof;
  assert.equal(proof.qilin.head, B.qilinHead);
  assert.equal(proof.phoenix.head, B.phoenixHead);
  assert.equal(proof.qilin.commits, 22);
  assert.equal(proof.phoenix.commits, 9);
  assert.ok(proof.qilin.mustPreserve.runtimeModules.length >= 6);
  assert.ok(proof.qilin.mustPreserve.validationEvidence.length >= 30);
  assert.deepEqual(proof.qilin.mustPreserve.modifiedSharedFiles, [
    'V6_BO/src/server/bootstrap.js', 'V6_BO/tests/helpers/v6-studio-fixture.js',
  ]);
  assert.deepEqual(proof.qilin.mustPreserve.wb126to128Additions, V.wb126to128.files);
  assert.equal(proof.phoenix.mustPreserve.nineWindowFiles.length, 14);
  assert.equal(proof.phoenix.mustPreserve.cardRangeFiles.length, 9);
  assert.equal(proof.phoenix.mustPreserve.pools22Files.length, 6);
  assert.deepEqual(proof.phoenix.mustPreserve.serverJs, ['V6_BO/server.js']);
  assert.ok(proof.phoenix.mustPreserve.frontendFiles.length > 20);
  assert.deepEqual(proof.coexist.rollbackAnchors, [B.qilinHead, B.phoenixHead, B.mergeBase]);
  assert.equal(proof.coexist.pathLevelConflictFree, true);
  assert.equal(proof.coexist.localThreeWayReproducible, false);
  assert.match(proof.coexist.method, /共同祖先/);
  assert.match(proof.coexist.method, /不重复合并旧史/);
  assert.ok(proof.coexist.constraints.some(text => text.includes('不 merge dev/main')));
  assert.ok(proof.qilin.evidence.some(text => text.includes('git diff --name-status')));
  assert.ok(proof.phoenix.evidence.some(text => text.includes('get_commit detail=stats')));
});

test('无损集成条件结论：六项条件全部来自真实核证，且明确列出仍需原负责人裁决的冲突面', () => {
  const a = V.assessment;
  assert.deepEqual(a.conditions.map(c => c.id), [
    'common-ancestor-consistent', 'commit-counts-22-9', 'no-path-conflict',
    'phoenix-design-not-overwritten', 'qilin-wb126-128-not-conflicting', 'linear-no-duplicate-history',
  ]);
  assert.ok(a.conditions.every(c => c.ok === true));
  assert.equal(a.pathLevelConstructible, true);
  assert.match(a.conclusion, /路径级无损集成候选具备构造条件/);
  assert.match(a.conclusion, /完整无损集成尚未闭合/);
  assert.deepEqual(a.ownerAdjudication.map(item => item.id), [
    'cross-file-http-chain', 'shared-test-and-ci-joint-regression',
    'phoenix-nine-window-http-dom-proof', 'local-phoenix-objects-absent', 'authorization-boundary',
  ]);
  const cross = a.ownerAdjudication[0];
  assert.deepEqual(cross.files, [
    'V6_BO/server.js', 'V6_BO/src/server/bootstrap.js', 'V6_BO/tests/helpers/v6-studio-fixture.js',
  ]);
  assert.match(cross.reason, /同一 HTTP 调用链/);
  assert.match(a.ownerAdjudication[1].reason, /Linux\/Node22 联合回归/);
  assert.match(a.ownerAdjudication[2].reason, /151 字段/);
  assert.equal(a.ownerAdjudication[3].localObjectAvailable, false);
  assert.match(a.ownerAdjudication[4].reason, /不合并 dev/);
});

test('纯函数真实行为：解析、冲突分类、链形状、缺证据时不自报通过（负例）', () => {
  const parsed = M.parseNameStatus('A\ta.mjs\nM\tb.js\nR100\told.cjs\tnew.cjs\nC75\tx.mjs\ty.mjs\nD\tz.js');
  assert.deepEqual(parsed.map(e => e.status), ['A', 'M', 'R', 'C', 'D']);
  assert.equal(parsed[2].oldPath, 'old.cjs');
  assert.equal(parsed[2].path, 'new.cjs');
  assert.equal(parsed[2].score, 100);
  assert.equal(parsed[3].score, 75);
  const log = M.parseLogNameStatus('COMMIT aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa subject one\nA\tp1\nM\tp2\nCOMMIT bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb subject two\nA\tp3');
  assert.equal(log.length, 2);
  assert.deepEqual(log[0].files.map(f => f.path), ['p1', 'p2']);
  const surfaces = M.classifyDualSurfaces(
    [{ status: 'A', path: 'x' }, { status: 'M', path: 'y' }, { status: 'A', path: 'q-only' }],
    [{ status: 'A', path: 'x' }, { status: 'M', path: 'y' }, { status: 'A', path: 'p-only' }],
  );
  assert.deepEqual(surfaces.conflictSurface.map(c => [c.path, c.kind]), [['x', 'both-added'], ['y', 'both-modified']]);
  assert.deepEqual(surfaces.qilinOnly, ['q-only']);
  assert.deepEqual(surfaces.phoenixOnly, ['p-only']);
  const bad = M.verifyApiCommitChain([M.PHOENIX_API_CHAIN[0], M.PHOENIX_API_CHAIN[0], B.mergeBase]);
  assert.equal(bad.chainShapeValid, false);
  assert.ok(bad.duplicates > 0);
  const empty = M.buildDualBranchVerification();
  assert.equal(empty.mergeBaseConsistent, false);
  assert.equal(empty.assessment.pathLevelConstructible, false);
  assert.match(empty.assessment.conclusion, /不具备无损集成条件/);
  const conflicted = { ...V, surfaces: { ...V.surfaces, conflictSurface: [{ path: 'x' }] } };
  const conflictedAssessment = M.assessLosslessIntegration(conflicted);
  assert.equal(conflictedAssessment.pathLevelConstructible, false);
  assert.equal(conflictedAssessment.conditions.find(c => c.id === 'no-path-conflict').ok, false);
  assert.match(conflictedAssessment.conclusion, /不具备无损集成条件/);
});
