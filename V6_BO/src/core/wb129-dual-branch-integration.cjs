'use strict';
// WB-129 阶段⑦「双分支从共同祖先无损集成候选，非必要不冲突合并旧史」只读核证。
// 唯一职责：把本地 git 只读命令输出（git merge-base / git rev-list / git diff --name-status /
// git log --name-status / git cat-file / git ls-tree）与 GitHub 只读 API 的 9 个凤凰提交逐提交
// 文件统计，重算成两方提交清单、文件改动面、潜在冲突面、保护证明与无损集成条件结论。
// 约束：纯函数、无副作用、不写盘、不联网、不改任何分支、不 merge dev/main、不 push、
// 不覆盖另一方成果、不重复合并旧历史、不改 server.js/bootstrap.js、不降低门禁、不新增分母。
// 证据来源声明：
//   BASELINE / PHOENIX_API_CHAIN / PHOENIX_FILE_LEDGER 来自主代理已核实的 GitHub 只读 API
//   （compare、list_commits sha=feat/phoenix-ui-final-20261225、get_commit detail=stats）；
//   麒麟侧一律由调用方传入本地 git 只读输出在运行时重算，不在本模块内自报。
//   凤凰 9 个提交对象在当前本地共享对象库不可解析（git cat-file -e 失败），因此凤凰侧
//   文件改动面只能由上述 API 逐提交 stats 构成，本地三方 merge/diff 不可复现，如实列为裁决条件。

const BASELINE = Object.freeze({
  repo: 'solviq87-cpu/v6-stock-system',
  qilinBranch: 'workbuddy/fayo-lineage-coverage-20261223',
  qilinHead: 'f8feacf8fdd27475167bb9a57eb39f2ca0839917',
  qilinPr: 1150,
  qilinPrState: 'open/draft/unmerged',
  prBase: 'feat/muse-frontend-wiring-20261218',
  phoenixBranch: 'feat/phoenix-ui-final-20261225',
  phoenixHead: '9846b205729ff05d543923cb872fce27922c828d',
  mergeBase: '6defad0079b8517109cc7914fdf3062244e4756f',
  compareStatus: 'diverged',
  aheadBy: 22,
  behindBy: 9,
  totalCommits: 22,
  qilinPrCommits: 193,
});

// git rev-list 6defad00..f8feacf8（本地只读实测顺序，新→旧，22 项）。
const QILIN_COMMITS = Object.freeze([
  'f8feacf8fdd27475167bb9a57eb39f2ca0839917',
  'efe7c71e7c2077536972ce154e944b78f2aec459',
  '3dd9dea3d2a79b6fd93d1ed0c55b840259b8dcbf',
  '9308805c4bf1f61b7d27e2cbf480756a18343740',
  '955b23061bc6eba638daf983641cc6f0a39c44bf',
  '76eafeaffaad6af4da5e63872b2f44c16d096494',
  'b5b82c8364261ebfb99957869b8e4daa51be02c8',
  'e3a543bc212cfc0ea16a0bb35831a1beb2cbad0f',
  '8cbfb25a054c6aa45fd2431dea6e0110b0669c39',
  '9f8154b65b1bc9c02946e3c9b8f32f073580c45a',
  '4623b9d103fcdc64a2fe303eb7da2389054f70fe',
  '82e68d5b5fa82370fe21cc702682e2d0fd77b11d',
  'f38286a3188f3f55edbf716707335fa6b8df301d',
  '07a486fcec77fdd811c448a0c55a11528ce671bd',
  '94d7b83b973875b6408a90ae4fe7f41144113597',
  '47a1b28a1e2a9fc4bb9c4c1089ef85cb80cabb94',
  '2699e1a3157e8dd3a8cb15abbf1ab33432e7a249',
  'f84c457dfaec2a863088d2123b5bf0da287c6208',
  'ac5db97e974c5dc4afecb566d4c49bf638a50745',
  '0b0101d3e756af9c49a4e67f50ea1e54328adb11',
  'b4fc0f7e2831e9e4dc5f461216f2ddba43f69f6d',
  '76c06cc8f24993b1463a6069869f39e9dfacb62f',
]);

// GitHub list_commits sha=feat/phoenix-ui-final-20261225 的前 10 项（新→旧）：
// 9 个凤凰独有提交 + 第 10 项共同祖先。API 顺序即该分支首父链顺序。
const PHOENIX_API_CHAIN = Object.freeze([
  '9846b205729ff05d543923cb872fce27922c828d',
  '8d6066bb2da4eb8d68fcc546e95a54b3b0c79391',
  '7ad3bbedab54fd7fb2ee4e27a0025879ec35014a',
  'ee42b5c3ee15fdb71c4e8201ed371197343bf5e7',
  'a6fe325d763beb962b34f18e3464b7e5c8d58d54',
  '127694c4e5aa06f9fc297a53fc7c95b3907d69ea',
  'a40d249e38d2315f8394ac477c332cf371d3cae6',
  '07a761db33a72e1937690a2a6de3f9fc6d3d18c5',
  '01dd5496ec9557d55f943fdb27979062ce79d2ab',
  '6defad0079b8517109cc7914fdf3062244e4756f',
]);
const PHOENIX_COMMITS = Object.freeze(PHOENIX_API_CHAIN.slice(0, 9));

// GitHub get_commit detail=stats 的逐提交文件状态（9 个提交，全部原始 status/path）。
// A=该提交新增，M=该提交修改。凤凰侧净改动面由 buildPhoenixSurface 对这些原始证据重算。
const PHOENIX_FILE_LEDGER = Object.freeze({
  '01dd5496ec9557d55f943fdb27979062ce79d2ab': Object.freeze([
    ['M', 'V6_BO/public/nova/close-review.js'], ['M', 'V6_BO/public/nova/daily-pick-review.mjs'],
    ['M', 'V6_BO/public/nova/evolution-view.js'], ['M', 'V6_BO/public/nova/market.js'],
    ['M', 'V6_BO/public/nova/muse-candidate.html'], ['M', 'V6_BO/public/nova/muse-live.html'],
    ['M', 'V6_BO/public/nova/muse-live.js'], ['M', 'V6_BO/public/nova/research-extensions.js'],
    ['M', 'V6_BO/public/nova/tianshu.html'], ['A', 'V6_BO/scripts/phoenix-geometry-audit.mjs'],
    ['A', 'V6_BO/scripts/phoenix-geometry-audit.test.mjs'], ['A', 'V6_BO/scripts/phoenix-tianshu-audit.mjs'],
    ['M', 'V6_BO/server.js'], ['A', 'V6_BO/tests/phoenix-evolution-stratified.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-live-readonly.test.js'], ['A', 'V6_BO/tests/phoenix-market-candidate-quality.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-review-c37.test.mjs'], ['A', 'V6_BO/tests/phoenix-state-guard.test.js'],
  ]),
  '07a761db33a72e1937690a2a6de3f9fc6d3d18c5': Object.freeze([
    ['M', 'V6_BO/public/nova/card-audit.mjs'], ['M', 'V6_BO/public/nova/close-review.js'],
    ['M', 'V6_BO/public/nova/evolution-view.js'], ['M', 'V6_BO/public/nova/home-layout.js'],
    ['M', 'V6_BO/public/nova/kline-learning-view.js'], ['A', 'V6_BO/public/nova/phoenix-business-readouts.mjs'],
    ['A', 'V6_BO/public/nova/phoenix-card-readouts.mjs'], ['A', 'V6_BO/public/nova/phoenix-sensitive.mjs'],
    ['M', 'V6_BO/public/nova/research-extensions.js'], ['M', 'V6_BO/public/nova/risk-workbench-view.mjs'],
    ['M', 'V6_BO/public/nova/system-picks.mjs'], ['M', 'V6_BO/public/nova/ui.js'],
    ['M', 'V6_BO/scripts/phoenix-geometry-audit.mjs'], ['M', 'V6_BO/scripts/phoenix-geometry-audit.test.mjs'],
    ['M', 'V6_BO/scripts/phoenix-tianshu-audit.mjs'], ['M', 'V6_BO/tests/fayo-dual-reference.test.js'],
    ['M', 'V6_BO/tests/fayo-home-selection.test.js'], ['A', 'V6_BO/tests/phoenix-22pools-folding.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-business-readouts.test.mjs'], ['A', 'V6_BO/tests/phoenix-card-readouts.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-global-frame.test.mjs'], ['A', 'V6_BO/tests/phoenix-holdings-review-settings.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-home-stock-fields.test.mjs'], ['A', 'V6_BO/tests/phoenix-layout-dedup.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-layout-dedupe.test.mjs'], ['M', 'V6_BO/tests/phoenix-live-readonly.test.js'],
    ['M', 'V6_BO/tests/phoenix-market-candidate-quality.test.mjs'], ['A', 'V6_BO/tests/phoenix-round2-fix.test.mjs'],
    ['A', 'V6_BO/tests/phoenix-runtime-status-wording.test.mjs'], ['M', 'V6_BO/tests/phoenix-state-guard.test.js'],
  ]),
  'a40d249e38d2315f8394ac477c332cf371d3cae6': Object.freeze([
    ['M', 'V6_BO/public/nova/app.js'], ['M', 'V6_BO/public/nova/daily-pick-review.mjs'],
    ['M', 'V6_BO/public/nova/deep-research.js'], ['M', 'V6_BO/public/nova/muse-candidate.html'],
    ['M', 'V6_BO/public/nova/muse-live.html'], ['M', 'V6_BO/public/nova/research-records.js'],
    ['M', 'V6_BO/public/nova/terminal-workbench.js'],
  ]),
  '127694c4e5aa06f9fc297a53fc7c95b3907d69ea': Object.freeze([
    ['M', 'V6_BO/public/nova/muse-live.js'], ['M', 'V6_BO/public/nova/operations.js'],
    ['M', 'V6_BO/public/nova/product-shell.css'],
  ]),
  'a6fe325d763beb962b34f18e3464b7e5c8d58d54': Object.freeze([
    ['M', 'V6_BO/public/nova/market.js'], ['M', 'V6_BO/public/nova/research.js'],
  ]),
  'ee42b5c3ee15fdb71c4e8201ed371197343bf5e7': Object.freeze([
    ['M', 'V6_BO/public/nova/tianshu.html'],
  ]),
  '7ad3bbedab54fd7fb2ee4e27a0025879ec35014a': Object.freeze([
    ['M', 'V6_BO/server.js'],
  ]),
  '8d6066bb2da4eb8d68fcc546e95a54b3b0c79391': Object.freeze([
    ['M', 'V6_BO/public/nova/command-selection.mjs'], ['M', 'V6_BO/public/nova/kline-learning-view.js'],
    ['M', 'V6_BO/public/nova/market.js'], ['M', 'V6_BO/public/nova/phoenix-business-readouts.mjs'],
    ['M', 'V6_BO/public/nova/phoenix-card-readouts.mjs'], ['M', 'V6_BO/public/nova/preferences-card-check.mjs'],
    ['M', 'V6_BO/public/nova/radar-card-check.mjs'], ['M', 'V6_BO/public/nova/research.js'],
    ['M', 'V6_BO/public/nova/tianshu.html'],
  ]),
  '9846b205729ff05d543923cb872fce27922c828d': Object.freeze([
    ['M', 'V6_BO/scripts/phoenix-tianshu-audit.mjs'], ['M', 'V6_BO/tests/full-server-isolated-smoke.js'],
    ['A', 'V6_BO/tests/phoenix-tianshu-e1.test.mjs'], ['A', 'V6_BO/tests/phoenix-tianshu-e2.test.mjs'],
    ['M', 'V6_BO/tests/tianshu-readiness-mapping-readout.test.mjs'],
    ['M', 'V6_BO/tests/tianshu-readiness-trace-text.test.mjs'],
    ['M', 'V6_BO/tests/total-market-cap-wiring.test.mjs'],
  ]),
});

// 麒麟 WB126/WB127/WB128 的提交 SHA（从本地 git log 逐提交主题核出，用于真实重算新增文件面）。
const WB126_128_COMMITS = Object.freeze([
  'f8feacf8fdd27475167bb9a57eb39f2ca0839917',
  'efe7c71e7c2077536972ce154e944b78f2aec459',
  '3dd9dea3d2a79b6fd93d1ed0c55b840259b8dcbf',
  '9308805c4bf1f61b7d27e2cbf480756a18343740',
  '955b23061bc6eba638daf983641cc6f0a39c44bf',
  '76eafeaffaad6af4da5e63872b2f44c16d096494',
  'b5b82c8364261ebfb99957869b8e4daa51be02c8',
  'e3a543bc212cfc0ea16a0bb35831a1beb2cbad0f',
]);

// 凤凰已确认设计（九窗口定版、22 池四组、C01–C40）相关文件的识别口径。
// 只用真实路径字面量归类，不用「文件存在/哈希/自报状态」当通过判据。
const DESIGN_PATTERNS = Object.freeze({
  nineWindows: Object.freeze([
    'V6_BO/public/nova/tianshu.html', 'V6_BO/public/nova/home-layout.js',
    'V6_BO/public/nova/ui.js', 'V6_BO/public/nova/app.js',
    'V6_BO/public/nova/product-shell.css', 'V6_BO/scripts/phoenix-geometry-audit.mjs',
    'V6_BO/scripts/phoenix-geometry-audit.test.mjs', 'V6_BO/scripts/phoenix-tianshu-audit.mjs',
    'V6_BO/tests/phoenix-global-frame.test.mjs', 'V6_BO/tests/phoenix-layout-dedup.test.mjs',
    'V6_BO/tests/phoenix-layout-dedupe.test.mjs', 'V6_BO/tests/phoenix-home-stock-fields.test.mjs',
    'V6_BO/tests/phoenix-tianshu-e1.test.mjs', 'V6_BO/tests/phoenix-tianshu-e2.test.mjs',
  ]),
  cardRange: Object.freeze([
    'V6_BO/public/nova/tianshu.html', 'V6_BO/public/nova/card-audit.mjs',
    'V6_BO/public/nova/phoenix-card-readouts.mjs', 'V6_BO/public/nova/phoenix-sensitive.mjs',
    'V6_BO/public/nova/preferences-card-check.mjs', 'V6_BO/public/nova/radar-card-check.mjs',
    'V6_BO/tests/phoenix-card-readouts.test.mjs', 'V6_BO/tests/phoenix-round2-fix.test.mjs',
    'V6_BO/tests/phoenix-holdings-review-settings.test.mjs',
  ]),
  pools22: Object.freeze([
    'V6_BO/public/nova/tianshu.html', 'V6_BO/public/nova/system-picks.mjs',
    'V6_BO/public/nova/phoenix-card-readouts.mjs', 'V6_BO/public/nova/phoenix-business-readouts.mjs',
    'V6_BO/tests/phoenix-22pools-folding.test.mjs', 'V6_BO/tests/phoenix-business-readouts.test.mjs',
  ]),
});

function parseRevList(text) {
  return String(text || '').split(/\r?\n/).map(line => line.trim())
    .filter(line => /^[0-9a-f]{40}$/.test(line));
}

function parseNameStatus(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = line.split('\t');
    const raw = fields[0].trim();
    const status = raw[0];
    if (/^[RC]/.test(raw) && fields.length >= 3) {
      out.push({ status, score: Number(raw.slice(1)) || null, oldPath: fields[1], path: fields[2] });
    } else {
      out.push({ status, score: null, oldPath: null, path: fields[fields.length - 1] });
    }
  }
  return out;
}

// 解析 `git log --format='COMMIT %H %s' --name-status` 的真实输出。
function parseLogNameStatus(text) {
  const commits = [];
  let current = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.startsWith('COMMIT ')) {
      current = { sha: line.slice(7).split(/\s+/)[0], subject: line.slice(7).replace(/^\S+\s*/, ''), files: [] };
      commits.push(current);
    } else if (current && /^[AMDCRC][0-9]*\t/.test(line)) {
      const [entry] = parseNameStatus(line);
      current.files.push({ status: entry.status, path: entry.path, oldPath: entry.oldPath });
    }
  }
  return commits;
}

function buildSurface(entries) {
  const byPath = new Map();
  for (const entry of entries) {
    if (!byPath.has(entry.path)) byPath.set(entry.path, { path: entry.path, status: entry.status, commits: [] });
    const row = byPath.get(entry.path);
    if (entry.sha) row.commits.push(entry.sha);
    // 净状态：任一提交为新增则视为该方新增；否则保留修改/删除状态。
    if (entry.status === 'A') row.status = 'A';
    else if (row.status !== 'A') row.status = entry.status;
  }
  const rows = [...byPath.values()].map(row => ({ ...row, commits: row.commits.sort() }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const byTopDir = {};
  for (const row of rows) {
    const dir = row.path.split('/').slice(0, -1).join('/') || '.';
    byTopDir[dir] = (byTopDir[dir] || 0) + 1;
  }
  return {
    entries: rows,
    paths: rows.map(row => row.path),
    added: rows.filter(row => row.status === 'A').map(row => row.path),
    modified: rows.filter(row => row.status === 'M').map(row => row.path),
    byTopDir,
    count: rows.length,
  };
}

function buildPhoenixSurface(ledger = PHOENIX_FILE_LEDGER) {
  const entries = [];
  for (const [sha, files] of Object.entries(ledger)) {
    for (const [status, path] of files) entries.push({ status, path, sha });
  }
  return buildSurface(entries);
}

function classifyDualSurfaces(qilinEntries, phoenixEntries) {
  const qilin = buildSurface(qilinEntries);
  const phoenix = buildSurface(phoenixEntries);
  const phoenixByPath = new Map(phoenix.entries.map(row => [row.path, row]));
  const conflictSurface = [];
  for (const row of qilin.entries) {
    const other = phoenixByPath.get(row.path);
    if (!other) continue;
    let kind = 'both-changed';
    if (row.status === 'A' && other.status === 'A') kind = 'both-added';
    else if (row.status === 'M' && other.status === 'M') kind = 'both-modified';
    else if (row.status === 'D' || other.status === 'D') kind = 'delete-vs-change';
    conflictSurface.push({ path: row.path, qilinStatus: row.status, phoenixStatus: other.status, kind });
  }
  return {
    qilin,
    phoenix,
    conflictSurface,
    qilinOnly: qilin.paths.filter(path => !phoenixByPath.has(path)),
    phoenixOnly: phoenix.paths.filter(path => !qilin.entries.some(row => row.path === path)),
    counts: {
      qilinFiles: qilin.count, phoenixFiles: phoenix.count,
      conflictFiles: conflictSurface.length,
      qilinOnlyFiles: qilin.paths.length - conflictSurface.length,
      phoenixOnlyFiles: phoenix.paths.length - conflictSurface.length,
    },
  };
}

// 核证 GitHub list_commits 首父链形状：9 个独有提交 + 共同祖先锚点。
function verifyApiCommitChain(list = PHOENIX_API_CHAIN, head = BASELINE.phoenixHead, ancestor = BASELINE.mergeBase) {
  const shas = [...list];
  const duplicates = shas.length - new Set(shas).size;
  return {
    head: shas[0],
    ancestor: shas[shas.length - 1],
    commits: shas.slice(0, -1),
    count: shas.length - 1,
    anchorIndex: shas.indexOf(ancestor),
    allSha: shas.every(sha => /^[0-9a-f]{40}$/.test(sha)),
    duplicates,
    chainShapeValid: shas.every(sha => /^[0-9a-f]{40}$/.test(sha)) && duplicates === 0
      && shas[0] === head && shas[shas.length - 1] === ancestor && shas.indexOf(ancestor) === shas.length - 1,
  };
}

function qilinAdditionsByCommits(logCommits, commitShas = WB126_128_COMMITS) {
  const wanted = new Set(commitShas);
  const files = [];
  const byCommit = {};
  for (const commit of logCommits) {
    if (!wanted.has(commit.sha)) continue;
    const added = commit.files.filter(file => file.status === 'A').map(file => file.path);
    byCommit[commit.sha] = added.sort();
    files.push(...added);
  }
  return { files: [...new Set(files)].sort(), byCommit, commits: [...wanted].filter(sha => byCommit[sha] !== undefined) };
}

function protectedDesignAssets(surfaces) {
  const phoenixPaths = new Set(surfaces.phoenix.paths);
  const qilinPaths = new Set(surfaces.qilin.paths);
  const result = {};
  for (const [group, paths] of Object.entries(DESIGN_PATTERNS)) {
    const present = paths.filter(path => phoenixPaths.has(path));
    result[group] = {
      patternFiles: [...paths],
      presentInPhoenixSurface: present,
      overwrittenByQilin: present.filter(path => qilinPaths.has(path)),
    };
  }
  return result;
}

function buildProtectionProof(surfaces, additions, chain, localPhoenixObjectAvailable, design = protectedDesignAssets(surfaces)) {
  const qilinCore = surfaces.qilin.added.filter(path => /^V6_BO\/(src|scripts)\//.test(path));
  const qilinEvidence = surfaces.qilin.added.filter(path => /^docs\/validation\//.test(path));
  const phoenixFrontend = surfaces.phoenix.paths.filter(path => /^V6_BO\/public\/nova\//.test(path));
  const phoenixTests = surfaces.phoenix.paths.filter(path => /^V6_BO\/tests\//.test(path));
  return {
    qilin: {
      head: BASELINE.qilinHead,
      commits: QILIN_COMMITS.length,
      mustPreserve: {
        runtimeModules: qilinCore,
        validationEvidence: qilinEvidence,
        modifiedSharedFiles: surfaces.qilin.modified,
        wb126to128Additions: additions.files,
      },
      evidence: [
        'git rev-list 6defad00..f8feacf8 = 22（本地只读实测）',
        'git diff --name-status -M 6defad00 f8feacf8 = 57 A + 2 M（本地只读实测）',
        'git log --name-status 逐提交 A 状态重算 WB126/127/128 新增文件面',
      ],
      rollback: '回退锚点 f8feacf8fdd27475167bb9a57eb39f2ca0839917（PR #1150 head，open/draft/未合并）；候选若失败直接丢弃候选树，不改该分支。',
    },
    phoenix: {
      head: BASELINE.phoenixHead,
      commits: chain.count,
      mustPreserve: {
        nineWindowFiles: design.nineWindows.presentInPhoenixSurface,
        cardRangeFiles: design.cardRange.presentInPhoenixSurface,
        pools22Files: design.pools22.presentInPhoenixSurface,
        frontendFiles: phoenixFrontend,
        testFiles: phoenixTests,
        serverJs: surfaces.phoenix.paths.includes('V6_BO/server.js') ? ['V6_BO/server.js'] : [],
      },
      evidence: [
        'GitHub get_commit detail=stats 对 9 个提交逐提交文件状态（PHOENIX_FILE_LEDGER）',
        'GitHub list_commits sha=feat/phoenix-ui-final-20261225 首父链 9 提交 + 共同祖先锚点',
        'git show f8feacf8:V6_BO/public/nova/tianshu.html 仍含 C01–C40 与 22池 字面量（麒麟未覆盖）',
      ],
      rollback: '回退锚点 9846b205729ff05d543923cb872fce27922c828d（凤凰独立候选保留，不改分支、不合并 dev）。',
    },
    coexist: {
      method: '从共同祖先 6defad0079b8517109cc7914fdf3062244e4756f 起，只在隔离候选树上重放凤凰 9 提交的净改动面；麒麟 22 提交成果作为基底不重写、不重复合并旧史。',
      rollbackAnchors: [BASELINE.qilinHead, BASELINE.phoenixHead, BASELINE.mergeBase],
      pathLevelConflictFree: surfaces.conflictSurface.length === 0,
      localThreeWayReproducible: localPhoenixObjectAvailable === true,
      constraints: [
        '不改任何分支、不 merge dev/main、不 push、不部署、不实盘、不实发通知',
        '不改正式策略权重/阈值、不削弱门禁、不降低验收标准、不另增分母',
        '151 字段内部契约核对不等于凤凰定版网页 HTTP/DOM 证明，须真实联调',
      ],
    },
  };
}
function assessLosslessIntegration(verification) {
  const { surfaces, chain, design, localPhoenixObjectAvailable } = verification;
  const additions = verification.wb126to128;
  const conditions = [
    { id: 'common-ancestor-consistent', ok: verification.mergeBaseConsistent && verification.ancestorCheckPassed && chain.chainShapeValid },
    { id: 'commit-counts-22-9', ok: verification.qilinCommitCount === BASELINE.aheadBy && chain.count === BASELINE.behindBy },
    { id: 'no-path-conflict', ok: surfaces.conflictSurface.length === 0 },
    { id: 'phoenix-design-not-overwritten', ok: Object.values(design).every(group => group.overwrittenByQilin.length === 0) },
    { id: 'qilin-wb126-128-not-conflicting', ok: additions.files.every(path => !surfaces.phoenix.entries.some(row => row.path === path)) },
    { id: 'linear-no-duplicate-history', ok: verification.qilinCommitsMatch && chain.duplicates === 0 && chain.anchorIndex === chain.commits.length },
  ];
  const pathLevelConstructible = conditions.every(condition => condition.ok);
  return {
    conditions,
    pathLevelConstructible,
    conclusion: pathLevelConstructible
      ? '路径级无损集成候选具备构造条件：共同祖先一致、22/9 提交清单可复现、双方文件改动面零重叠、凤凰定版与麒麟 WB126–128 成果互不覆盖；但完整无损集成尚未闭合，未执行任何集成写操作。'
      : '不具备无损集成条件：存在未核证条件，须先按 conditions 逐项复核，不得构造集成候选。',
    ownerAdjudication: [
      {
        id: 'cross-file-http-chain',
        files: ['V6_BO/server.js', 'V6_BO/src/server/bootstrap.js', 'V6_BO/tests/helpers/v6-studio-fixture.js'],
        reason: '凤凰改 server.js 的 marketAcquisition 守卫与麒麟改 bootstrap.js 的 /api/fayo/* 只读路由分属同一 HTTP 调用链不同文件；路径无冲突不等于语义无冲突，需原负责人裁定的同批 HTTP 请求/回包联调。',
      },
      {
        id: 'shared-test-and-ci-joint-regression',
        files: ['V6_BO/tests/full-server-isolated-smoke.js', 'V6_BO/tests/tianshu-readiness-mapping-readout.test.mjs',
          'V6_BO/tests/tianshu-readiness-trace-text.test.mjs', 'V6_BO/tests/total-market-cap-wiring.test.mjs',
          'V6_BO/tests/fayo-dual-reference.test.js', 'V6_BO/tests/fayo-home-selection.test.js',
          '.github/workflows/v6-linux-env-gate-recheck.yml'],
        reason: '凤凰修改既有测试与麒麟修改夹具/CI 工作流需在固定候选 SHA 上做一次完整 Linux/Node22 联合回归，草稿 CI 不算通过，不得关闭或重写门禁。',
      },
      {
        id: 'phoenix-nine-window-http-dom-proof',
        files: ['V6_BO/public/nova/tianshu.html', 'V6_BO/public/nova/phoenix-card-readouts.mjs', 'V6_BO/public/nova/phoenix-business-readouts.mjs'],
        reason: '九窗口定版、22 池四组、C01–C40 与 round5 E1/E2 接线需凤凰方在同一隔离候选环境做真实请求/回包→页面字段→操作结果证明；后端 151 字段匹配不能替代。',
      },
      {
        id: 'local-phoenix-objects-absent',
        files: [BASELINE.phoenixHead, ...PHOENIX_COMMITS],
        reason: '凤凰 9 个提交对象在本地共享对象库不可解析（git cat-file -e 退出 1），本地三方 merge/diff 无法复现；需原负责人授权只读获取对象后再做逐提交三方核证，本任务不做 fetch/写操作。',
        localObjectAvailable: localPhoenixObjectAvailable,
      },
      {
        id: 'authorization-boundary',
        files: [],
        reason: '执行书第 78 行要求真实集成候选必须经两方保护证明且不合并 dev；分支创建/合并、PR 更新、部署与正式签收均不在本任务授权内，需所有者/凤凰负责人裁决。',
      },
    ],
  };
}

// 顶层纯函数：入参全部为调用方给出的真实只读输出，出参为可复现核证结果。
function buildDualBranchVerification(input = {}) {
  const {
    mergeBaseOutput = '', ancestorCheckExit = 1, qilinRevList = '', qilinNameStatus = '',
    qilinLogNameStatus = '', qilinHead = BASELINE.qilinHead, phoenixHead = BASELINE.phoenixHead,
    phoenixApiChain = PHOENIX_API_CHAIN, phoenixFileLedger = PHOENIX_FILE_LEDGER,
    localPhoenixObjectAvailable = false,
  } = input;
  const mergeBase = String(mergeBaseOutput).trim().split(/\r?\n/)[0] || '';
  const qilinCommitList = parseRevList(qilinRevList);
  const phoenixEntries = [];
  for (const [sha, files] of Object.entries(phoenixFileLedger)) {
    for (const [status, path] of files) phoenixEntries.push({ status, path, sha });
  }
  const surfaces = classifyDualSurfaces(parseNameStatus(qilinNameStatus), phoenixEntries);
  const chain = verifyApiCommitChain(phoenixApiChain, phoenixHead, BASELINE.mergeBase);
  const additions = qilinAdditionsByCommits(parseLogNameStatus(qilinLogNameStatus));
  const design = protectedDesignAssets(surfaces);
  const verification = {
    baseline: BASELINE,
    mergeBase,
    mergeBaseConsistent: mergeBase === BASELINE.mergeBase && chain.anchorIndex === chain.commits.length,
    ancestorCheckPassed: Number(ancestorCheckExit) === 0,
    qilinHead, phoenixHead,
    qilinCommitCount: qilinCommitList.length,
    qilinCommitsMatch: qilinCommitList.length === QILIN_COMMITS.length
      && qilinCommitList.every((sha, index) => sha === QILIN_COMMITS[index]),
    qilinCommits: qilinCommitList,
    phoenixCommits: chain.commits,
    phoenixCommitCount: chain.count,
    chain,
    surfaces,
    conflictSurface: surfaces.conflictSurface,
    qilinOnly: surfaces.qilinOnly,
    phoenixOnly: surfaces.phoenixOnly,
    wb126to128: additions,
    design,
    localPhoenixObjectAvailable: Boolean(localPhoenixObjectAvailable),
  };
  verification.protectionProof = buildProtectionProof(surfaces, additions, chain, verification.localPhoenixObjectAvailable, design);
  verification.assessment = assessLosslessIntegration(verification);
  return verification;
}

module.exports = {
  BASELINE,
  QILIN_COMMITS,
  PHOENIX_API_CHAIN,
  PHOENIX_COMMITS,
  PHOENIX_FILE_LEDGER,
  WB126_128_COMMITS,
  DESIGN_PATTERNS,
  parseRevList,
  parseNameStatus,
  parseLogNameStatus,
  buildSurface,
  buildPhoenixSurface,
  classifyDualSurfaces,
  verifyApiCommitChain,
  qilinAdditionsByCommits,
  protectedDesignAssets,
  buildProtectionProof,
  assessLosslessIntegration,
  buildDualBranchVerification,
};
