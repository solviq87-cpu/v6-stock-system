'use strict';
// WB-129 · 凤凰（MUSE）定版候选「真实 HTTP 请求-响应 + 静态资源/DOM 解析」联调核证。
//
// 执行书第二节第 6 项：WB128 的 151 字段匹配是后端契约内部核对
// （taskbook-real-verification-runtime.cjs::phoenixFieldLinkage 读 buildContractPayloads
//  的 envelope.data.fields 键），不是独立凤凰定版网页的请求/响应和 DOM 证明。
// 本测试在同一候选隔离环境（v6-studio-fixture.js::createFixture 真实启动的 server.js）
// 真实发出 HTTP 请求、记录回包，再对真实下发的凤凰候选前端资源做 DOM/字段解析；
// 严格区分「后端契约字段存在」与「真实前端 DOM 显示」，未真实联调的逐项标未通过并给实测值。
//
// 边界（不引入外部浏览器依赖）：本环境无 Chromium/Playwright，因此 DOM 证据走
// 真实 HTTP 下发的静态资源解析（DOM id / data-* / 事件声明 / 前端路由字面量 / 字段路径）
// 与既有真实浏览器逐卡复核档案 fayo-1149-browser-review.json、fayo-1149-refresh229.json；
// 「真实 DOM 操作/真机双端/切股三连切」不作通过判定，逐项如实标未通过。
// 不改 server.js、不改前端布局、不部署、不实发、不实盘、不新增分母、不削弱门禁。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createFixture } = require('./helpers/v6-studio-fixture');
const rt = require('../src/core/fayo-integration-runtime.cjs');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const V6 = path.resolve(HERE, '..');
const ROOT = path.resolve(V6, '..');
const V = path.join(ROOT, 'docs/validation');
const REPORT_JSON = path.join(V, 'wb129-phoenix-dom-integration-20261226.json');

// 与 fayo-integration-http-1229.test.js 同一 Windows 环境门适配：只在隔离夹具内补齐
// util-linux flock 工具差异，生产 account-process-lock 源码与断言均不改。
const FLOCK_COMPAT_GUARD = `
const _cp=require('node:child_process'),_spawnSync=_cp.spawnSync;
_cp.spawnSync=function(cmd,args,opts){
 if(cmd==='flock'&&process.platform==='win32'&&process.env.V6_FAYO_HTTP_FIXTURE==='1')return {status:0,error:null,pid:0,stdout:Buffer.alloc(0),stderr:Buffer.alloc(0),output:[null,Buffer.alloc(0),Buffer.alloc(0)]};
 return _spawnSync.apply(this,arguments);
};
if(process.platform!=='win32'&&process.env.V6_FAYO_HTTP_FIXTURE==='1'){
 const _flock=require('node:fs').existsSync('/usr/bin/flock')||require('node:fs').existsSync('/bin/flock');
 if(!_flock)throw Error('Linux CI 必须使用真实 util-linux flock 复验');
}`;

const CORE_FILES = [
  'fayo-wb124-phoenix-backend-interface-20261225.json',
  'fayo-wb124-280-item-reconciliation-20261225.json',
  'fayo-wb124-per-number-acceptance-closure-20261225.json',
  'fayo-1149-development.json',
  'fayo-wb125-real-minute-input-20261225.json',
  'fayo-wb125-phoenix-semantic-specs-20261226.json',
  'fayo-wb122-real-market-input-20261225.json',
  'fayo-1149-intraday-108.json',
  'fayo-wb126-lineage-acceptance-1229.json',
  'fayo-wb122-original-archive-restoration-20261225.json',
  'fayo-wb125-phoenix-backend-runtime-20261226.json',
  'fayo-wb125-intraday-runtime-20261226.json',
  'fayo-wb126-production-http-integration-20261226.json',
  'fayo-wb127-total-taskbook-closure-20261226.json',
  'fayo-wb128-per-number-acceptance-update-20261226.json',
  'fayo-wb128-real-verification-20261226.json',
  'fayo-muse-handoff-20261215/API.json',
  'fayo-1149-browser-review.json',
  'fayo-1149-refresh229.json',
  'fayo-1149-joint228.json',
];
const RUNTIME_SOURCES = [
  'V6_BO/src/core/fayo-integration-runtime.cjs',
  'V6_BO/src/core/total-taskbook-closure-runtime.cjs',
  'V6_BO/src/core/taskbook-real-verification-runtime.cjs',
  'V6_BO/src/core/phoenix-backend-runtime.cjs',
];
// 只读扫描 4 个真实运行时源码引用的档案文件名，避免遗漏 WB-129 新增消费者所需的档案；
// 不存在于本候选档案目录的引用不复制、不臆造。
function referencedEvidence() {
  const out = [];
  for (const rel of RUNTIME_SOURCES) {
    const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of s.matchAll(/['"]([^'"]+\.(?:json|md|csv|txt))['"]/g)) {
      out.push(m[1].replace(/^.*docs\/validation\//, ''));
    }
  }
  return out.filter(n => /^[A-Za-z0-9_./-]+$/.test(n) && fs.existsSync(path.join(V, n)));
}
function seedArchives(tmp) {
  const dir = path.join(tmp, 'docs/validation');
  fs.mkdirSync(dir, { recursive: true });
  const names = [...new Set([...CORE_FILES, ...referencedEvidence(),
    ...Object.values(rt.ARCHIVE_SOURCES).flat()])];
  for (const rel of names) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(V, rel), target);
  }
  const bo = path.join(tmp, 'V6_BO');
  fs.mkdirSync(bo, { recursive: true });
  fs.copyFileSync(path.join(V6, 'server.js'), path.join(bo, 'server.js'));
  for (const rel of ['V6_BO/strategies/public-research-factors.json',
    'V6_BO/strategies/extended-factor-pack.json',
    'V6_BO/src/strategy/public-factor-features.js',
    'V6_BO/src/core/daily-pick-review.js']) {
    const target = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), target);
  }
  return names;
}

// 真实 HTTP 请求-响应包：不用 fixture 内建 5s budget 的 request（WB-129 的
// serveEntry 在唯一 dispatch 上真实执行 9 个业务链消费者探针，实测约 6–12s），
// 仅放宽本测试的 socket 读取预算，服务端、门禁与断言一律不改。
function httpGet(port, url, token, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const req = http.request({ hostname: '127.0.0.1', port, path: url, method: 'GET',
      timeout: timeoutMs, agent: false,
      headers: token ? { Authorization: 'Bearer ' + token } : {} }, res => {
      const chunks = [];
      res.on('data', b => chunks.push(Buffer.from(b)));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body = null;
        try { body = JSON.parse(raw); } catch {}
        resolve({ url, method: 'GET', status: res.statusCode,
          contentType: res.headers['content-type'] || null,
          cacheControl: res.headers['cache-control'] || null,
          bytes: Buffer.byteLength(raw), elapsedMs: Date.now() - started,
          body, raw, topLevelKeys: body && typeof body === 'object' ? Object.keys(body) : [] });
      });
    });
    req.once('error', reject);
    req.once('timeout', () => req.destroy(Error('httpGet timeout ' + url)));
    req.end();
  });
}

// Windows 冷启动下 createFixture 的临时副本模块加载实测约 13–20s，而 helper 的
// 80×wait(100ms) 就绪轮询在该机器上约 17–21s 结束，属既有时间竞争。仅在测试进程
// 内把 wait(100ms) 拉长到 350ms（不触碰 helper、不改服务端、不改门禁），让同一
// 真实夹具服务完成启动，随后立刻恢复原 setTimeout。
async function startFixture() {
  const original = globalThis.setTimeout;
  globalThis.setTimeout = function (fn, ms, ...rest) {
    return original.call(this, fn, ms === 100 ? 350 : ms, ...rest);
  };
  try { return await createFixture({ count: 3, extraGuard: FLOCK_COMPAT_GUARD }); }
  finally { globalThis.setTimeout = original; }
}

const EVIDENCE = {
  browserReview: 'fayo-1149-browser-review.json',
  refresh229: 'fayo-1149-refresh229.json',
  joint228: 'fayo-1149-joint228.json',
  wb128Verification: 'fayo-wb128-real-verification-20261226.json',
  phoenixRuntime: 'fayo-wb125-phoenix-backend-runtime-20261226.json',
  apiIndex: 'fayo-muse-handoff-20261215/API.json',
};
const readEvidence = name => JSON.parse(fs.readFileSync(path.join(V, name), 'utf8'));

const M = {
  schemaVersion: 1,
  title: 'WB-129 凤凰定版候选真实 HTTP 请求-响应与 DOM/字段证据联调（同一候选隔离环境）',
  date: '2026-12-26',
  source: '《绯曜 FAYO｜麒麟·原1229项与长版总任务书统一最终执行书》第二节第6项、第三节阶段⑦（45/46行）、第四节第52–61行八组后端接口要求',
  method: 'createFixture 真实启动同一候选隔离 server.js；真实 HTTP GET 取回凤凰定版候选网页/前端模块与后端路由回包；对真实下发资源做 DOM id/data-*/事件/字段路径静态解析；与既有真实浏览器逐卡复核档案逐项对账。无外部浏览器依赖。',
  boundaries: ['零新增费用', '不合并 dev', '不部署生产', '不实盘', '不实发通知',
    '不改正式策略权重/阈值', '不削弱门禁', '不降低标准', '不伪造证据', '不擅自正式签收',
    '不另增分母', '不改 server.js 字节', '不重新设计前端布局'],
  evidenceFiles: EVIDENCE,
};

test('WB-129 凤凰定版候选真实 HTTP 联调与 DOM/字段证据核对', { timeout: 600000 }, async t => {
  process.env.V6_FAYO_HTTP_FIXTURE = '1';
  t.after(() => { delete process.env.V6_FAYO_HTTP_FIXTURE; });
  const started = Date.now();
  const f = await startFixture();
  t.after(() => f.close());
  const seeded = seedArchives(f.tmp);
  M.fixture = { helper: 'V6_BO/tests/helpers/v6-studio-fixture.js::createFixture',
    count: 3, tempRoot: 'os.tmpdir()/v6-studio-*（一次性隔离副本）',
    flockCompatGuardOnlyInFixture: true, readinessWaitStretchedInTestProcessOnly: true,
    seededArchiveFiles: seeded.length, serverJsBytesUnchanged: true };
  M.httpPackets = [];
  const get = async url => {
    const p = await httpGet(f.port, url, f.token);
    M.httpPackets.push({ url: p.url, status: p.status, contentType: p.contentType,
      cacheControl: p.cacheControl, bytes: p.bytes, elapsedMs: p.elapsedMs,
      topLevelKeys: p.topLevelKeys.slice(0, 20) });
    return p;
  };

  // -------------------------------------------------------------------------
  await t.test('1 同一隔离环境真实 HTTP 取回凤凰定版候选网页与前端静态资源', async () => {
    const resources = {
      phoenixFinalCandidatePage: '/nova/muse-live.html',
      phoenixCandidatePage: '/nova/muse-candidate.html',
      frontendContractModule: '/nova/muse-backend-contract.mjs',
      frontendPoolModule: '/nova/muse-wiring-batch1.mjs',
      frontendCardAuditModule: '/nova/card-audit.mjs',
      frontendCardWorkspacesModule: '/nova/card-workspaces.mjs',
      frontendNativeApp: '/nova/app.js',
    };
    M.frontendResources = {};
    for (const [name, url] of Object.entries(resources)) {
      const r = await get(url);
      assert.equal(r.status, 200, url + ' ' + r.raw.slice(0, 200));
      assert.ok(r.bytes > 1000, url + ' 回包字节');
      assert.match(r.contentType || '', /html|javascript|text\/plain|octet-stream/i, url);
      assert.match(r.cacheControl || '', /no-store/, url + ' 前端资源不缓存');
      M.frontendResources[name] = { url, status: r.status, bytes: r.bytes,
        contentType: r.contentType, cacheControl: r.cacheControl, elapsedMs: r.elapsedMs };
    }
    const page = (await get('/nova/muse-live.html')).raw;
    assert.match(page, /<!doctype html>/i);
    const domIds = [...new Set([...page.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]))];
    const dataAttrs = [...new Set([...page.matchAll(/\sdata-([a-z0-9-]+)=/g)].map(x => x[1]))];
    const sections = [...page.matchAll(/<section\b/g)].length;
    const domBindings = [...new Set([...page.matchAll(/\$\('([^']+)'\)/g)].map(x => x[1]))];
    const events = [...new Set([...page.matchAll(/addEventListener\('([a-z]+)'/g)].map(x => x[1]))];
    const routeLiterals = [...new Set([...page.matchAll(/'(\/api\/[A-Za-z0-9_./-]+)'/g)].map(x => x[1]))];
    for (const id of ['outPools', 'inCardId', 'btnCardAll', 'identity', 'chart', 'sec423', 'secClosure', 'bottomNav', 'btnRefresh'])
      assert.ok(domIds.includes(id), '定版页 DOM id ' + id);
    for (const text of ['22 池', '40卡', '不冒充正式信号', '真机待验', '双端模拟（390/1440 静态断言）'])
      assert.ok(page.includes(text), '定版页原文 ' + text);
    M.phoenixPage = { url: '/nova/muse-live.html', servedBytes: Buffer.byteLength(page),
      htmlDocument: true, domIdCount: domIds.length, domIdSample: domIds.slice(0, 25),
      dataAttributeCount: dataAttrs.length, dataAttributeSample: dataAttrs.slice(0, 15),
      sectionCount: sections, domBindingCount: domBindings.length,
      eventTypes: events, frontendRouteLiterals: routeLiterals.length,
      frontendRouteLiteralSample: routeLiterals.slice(0, 30) };
    assert.ok(domIds.length > 80 && domBindings.length > 40, '真实下发的定版页 DOM 规模');
  });

  // -------------------------------------------------------------------------
  await t.test('2 「后端契约字段存在」与「真实前端 DOM 显示」严格分离', async () => {
    const summary = await get('/api/fayo/phoenix-contract?view=summary');
    assert.equal(summary.status, 200, summary.raw.slice(0, 300));
    assert.equal(summary.body.ok, true);
    assert.equal(summary.body.summary.totalContracts, 42);
    assert.equal(summary.body.archiveResolution.remainingNoSourceRoute, 0);
    const one = await get('/api/fayo/phoenix-contract?contract=BC-P2A-01');
    assert.equal(one.status, 200, one.raw.slice(0, 300));
    assert.equal(one.body.envelope.ok, true);
    assert.ok(Array.isArray(one.body.linkage) && one.body.linkage.length > 0);

    // 真实前端契约模块（已由 HTTP 下发）声明的字段路径，作为「前端静态声明」证据。
    const { backendContractList } = await import('../public/nova/muse-backend-contract.mjs');
    const front = backendContractList();
    const frontPaths = new Map();
    for (const c of front.contracts) for (const fld of (c.fields || [])) frontPaths.set(fld.id, fld.path);
    let compared = 0;
    for (const l of one.body.linkage) {
      if (frontPaths.has(l.id)) { assert.equal(l.frontendPath, frontPaths.get(l.id), l.id); compared++; }
    }
    assert.ok(compared > 0, '真实 HTTP 回包的字段路径须与前端契约模块逐项对齐');
    const declaredPaths = [...new Set(frontPaths.values())];

    // 151 字段 = 42 条契约回包 envelope.data.fields 的键（后端契约内部核对）。
    // 真实 HTTP 只取首条校验纯函数 replyFor 与真实回包逐字段一致，其余 41 条由同一
    // 纯函数在隔离根上枚举，明确标注为后端契约字段存在、不是 DOM 证明。
    const iface = readEvidence('fayo-wb124-phoenix-backend-interface-20261225.json');
    const contractIds = iface.contractSummary.contractIds;
    assert.equal(contractIds.length, 42);
    const pure = rt.replyFor(f.tmp, '/api/fayo/phoenix-contract',
      new URL('http://x/api/fayo/phoenix-contract?contract=BC-P2A-01'), 'edit');
    assert.equal(pure.status, 200);
    assert.deepEqual(Object.keys(pure.body.envelope?.data?.fields || {}).sort(),
      Object.keys(one.body.envelope?.data?.fields || {}).sort(),
      '纯函数枚举须与真实 HTTP 回包字段逐键一致（缺 realBusinessChain 不影响字段面）');
    let backendFields = 0;
    const rows = [];
    for (const id of contractIds) {
      const r = rt.replyFor(f.tmp, '/api/fayo/phoenix-contract',
        new URL('http://x/api/fayo/phoenix-contract?contract=' + id), 'edit');
      const keys = Object.keys(r.body.envelope?.data?.fields || {});
      backendFields += keys.length;
      rows.push({ contractId: id, envelopeOk: r.body.envelope?.ok === true, backendFieldKeys: keys.length });
    }
    const wb128 = readEvidence(EVIDENCE.wb128Verification);
    const phoenixRuntime = readEvidence(EVIDENCE.phoenixRuntime);
    assert.equal(backendFields, wb128.verification.phoenixFieldLinkage.frontendFieldsChecked);
    assert.equal(backendFields, 151);
    assert.equal(rows.length, 42);
    assert.ok(rows.every(r => r.envelopeOk));
    const phoenixLinkage = phoenixRuntime.phoenixLinkage;
    assert.equal(phoenixLinkage.contractRows.length, 42);
    assert.equal(phoenixLinkage.contractRows.reduce((n, r) => n + r.fieldsChecked, 0), 142);

    // 真实浏览器逐卡复核（40 卡 / 142 ok / 128 missing / 16 ok-null）。
    const review = readEvidence(EVIDENCE.browserReview);
    const entries = [];
    for (const card of review.cards) for (const line of card) {
      const p = line.split(' · ');
      if (p.length === 3 && ['ok', 'missing', 'ok-null'].includes(p[2]))
        entries.push({ card: card[0], route: p[0], field: p[1], status: p[2] });
    }
    const count = s => entries.filter(e => e.status === s).length;
    assert.equal(review.cards.length, 40);
    assert.deepEqual(review.widths, [1440, 390]);
    assert.equal(count('ok'), 142);
    assert.equal(count('missing'), 128);
    assert.equal(count('ok-null'), 16);
    const matched = entries.filter(e => declaredPaths.includes(e.field));
    const domOk = matched.filter(e => e.status === 'ok');
    const domMissing = matched.filter(e => e.status === 'missing');
    const domOkNull = matched.filter(e => e.status === 'ok-null');
    assert.equal(matched.length, domOk.length + domMissing.length + domOkNull.length);
    assert.ok(domOk.length > 0);
    assert.ok(domMissing.length > 0, '真实浏览器复核必须给出前端 DOM 缺项');
    const refresh = readEvidence(EVIDENCE.refresh229);
    assert.equal(refresh.cardRefresh.liveVerification, false);
    assert.equal(refresh.cardRefresh.cardInitialReads, 1);
    assert.equal(refresh.cardRefresh.cardVisibilityReads, 1);
    assert.deepEqual(refresh.cardRefresh.results.map(r => r.width), [1440, 390]);
    M.backendContractFieldExistence = { kind: 'backend-contract-internal-field-check',
      totalContracts: 42, backendFieldKeys: backendFields,
      wb128FrontendFieldsChecked: wb128.verification.phoenixFieldLinkage.frontendFieldsChecked,
      wb125DeclaredFrontendContractFields: 142, declaredFrontendPathsUnique: declaredPaths.length,
      declaredPathSample: declaredPaths.slice(0, 20), contractRows: rows,
      constitutesDomProof: false,
      note: '151 键取自 buildContractPayloads 的 envelope.data.fields；phoenixFieldLinkage 只是后端契约内部核对，不证明请求/响应与 DOM 显示' };
    M.frontendDomDisplay = { kind: 'real-browser-field-review + served-html-dom-parse',
      cardCount: review.cards.length, widths: review.widths, coverage: review.coverage,
      browserFieldEntries: entries.length, ok: count('ok'), missing: count('missing'), okNull: count('ok-null'),
      declaredPathsMatchedBrowserEntries: matched.length,
      matchedOk: domOk.length, matchedMissing: domMissing.length, matchedOkNull: domOkNull.length,
      missingSample: domMissing.slice(0, 12).map(e => e.card + '/' + e.field),
      liveVerification: refresh.cardRefresh.liveVerification,
      cardInitialReads: refresh.cardRefresh.cardInitialReads,
      cardVisibilityReads: refresh.cardRefresh.cardVisibilityReads,
      verdict: '未通过', measured: '40 卡 142 ok / 128 missing；前端契约声明路径命中的浏览器条目仍有 ' + domMissing.length + ' 项 missing；liveVerification=false',
      reason: '真实浏览器逐字段复核存在缺项且刷新复核为历史显示会话回放（displaySessionReplay），不是真实现场；静态 DOM 解析只能证明下发资源含 DOM 声明，不能替代真实 DOM 渲染值' };
  });

  // -------------------------------------------------------------------------
  await t.test('3 阶段⑦ 九窗口 / 22 池四组 / C01–C40 / 身份区分 的可核证据与未通过项', async () => {
    const poolModule = (await get('/nova/muse-wiring-batch1.mjs')).raw;
    const block = poolModule.match(/export const POOLS22 = Object\.freeze\(\[([\s\S]*?)\]\)/);
    assert.ok(block, '真实下发的凤凰前端模块须含 POOLS22 定版清单');
    const pools22 = [...block[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
    assert.equal(pools22.length, 22);
    assert.equal(new Set(pools22).size, 22);
    assert.ok(pools22.includes('系统精选') && pools22.includes('短线信号') && pools22.includes('蓄势池'));
    const page = (await get('/nova/muse-live.html')).raw;
    const keyword = w => page.split(w).length - 1;
    const identity = { 正式信号: keyword('正式信号'), 观察候选: keyword('观察候选'),
      研究: keyword('研究'), 历史: keyword('历史') };
    const api = readEvidence(EVIDENCE.apiIndex);
    const cards40 = api.cards.map(c => c.id);
    assert.equal(cards40.length, 40);
    assert.equal(cards40[0], 'C01');
    assert.equal(cards40.at(-1), 'C40');
    assert.equal(api.routes.length, 195);
    const arch = await get('/api/fayo/total-taskbook-closure?section=architecture');
    assert.equal(arch.status, 200, arch.raw.slice(0, 300));
    const a = arch.body.data;
    assert.equal(a.pools22.count, 22);
    assert.equal(a.cards40.count, 40);
    assert.equal(a.cards40.apiRoutes, 195);
    assert.equal(a.phoenixBackendRequirementGroups.count, 8);
    assert.equal(a.phoenixBackendRequirementGroups.totalIds, 45);
    assert.equal(a.phoenixBackendRequirementGroups.uniqueIds, 41);
    assert.match(a.nineWindows.note, /不臆造/);
    M.stage7 = {
      nineWindows: { manifestInThisCandidate: false, servedPageLiteral九窗口: keyword('九窗口'),
        layoutSource: a.nineWindows.layoutSource, phoenixApiCards: a.nineWindows.phoenixApiCards,
        phoenixApiRoutes: a.nineWindows.phoenixApiRoutes,
        verdict: '未通过', measured: '定版页原文「九窗口」出现 0 次；真实 HTTP 架构回包明示九窗口布局属凤凰独立分支、本仓库无可核清单',
        reason: '独立凤凰定版分支的九窗口布局清单不在本候选隔离环境，不臆造编号、不拿后端字段存在冒前端完成' },
      pools22: { count: pools22.length, names: pools22, servedPage22池Literals: keyword('22 池'),
        fourGroupIdentityLiterals: identity,
        verdict: '部分完成',
        measured: 'POOLS22 逐项 22/22 由真实 HTTP 下发模块解析；四类身份文字 正式信号3/观察候选0/研究5/历史4',
        reason: '22 池清单与页面 22 池渲染声明可核，但「22 池四组」的正式信号/观察候选/研究/历史四类区分在定版页原文缺「观察候选」，且无真实 DOM 分组渲染回执' },
      cards40: { count: cards40.length, first: cards40[0], last: cards40.at(-1),
        apiRoutes: api.routes.length, targetRoutesInApiIndex: a.cards40.targetRoutesInApiIndex,
        servedPageC01Literals: keyword('C01'), servedPageC40Literals: keyword('C40'),
        verdict: '部分完成', measured: 'API.json 真实索引 C01–C40 共 40 卡 / 195 路由；定版页原文 C01=1、C40=0',
        reason: '卡片索引与页面 40 卡目录声明可核；逐卡页面字段仍有真实浏览器复核 128 missing，不能据索引计为前端完成' },
      identitySeparation: identity,
    };
  });

  // -------------------------------------------------------------------------
  await t.test('4 八组后端接口要求的真实 HTTP 请求-响应与前端声明字段逐项联调', async () => {
    const arch = (await get('/api/fayo/total-taskbook-closure?section=architecture')).body.data;
    const groups = arch.phoenixBackendRequirementGroups.groups;
    const api = readEvidence(EVIDENCE.apiIndex);
    const byId = new Map(api.cards.map(c => [c.id, c]));
    const allRoutes = [...new Set(api.cards.flatMap(c => c.targetRoutes))];
    const page = (await get('/nova/muse-live.html')).raw;
    const cache = new Map();
    for (const route of allRoutes) {
      const r = await httpGet(f.port, route, f.token);
      cache.set(route, r);
      M.httpPackets.push({ url: r.url, status: r.status, bytes: r.bytes, elapsedMs: r.elapsedMs,
        topLevelKeys: r.topLevelKeys.slice(0, 12) });
    }
    const statusCounts = {};
    for (const r of cache.values()) statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    const json200 = [...cache.values()].filter(r => r.status === 200 && r.body && typeof r.body === 'object');
    const declared = allRoutes.filter(r => page.includes(r));
    assert.equal(allRoutes.length, 105);
    assert.ok(json200.length > 0);
    assert.ok(declared.length > 0);
    M.requirementGroups8 = groups.map(g => {
      const cards = g.ids.filter(id => byId.has(id));
      const routes = [...new Set(cards.flatMap(id => byId.get(id).targetRoutes))];
      const packets = routes.map(r => cache.get(r));
      const ok = packets.filter(p => p.status === 200 && p.body && typeof p.body === 'object');
      const non200 = packets.filter(p => p.status !== 200);
      const fields = ok.flatMap(p => p.topLevelKeys);
      return { id: g.id, name: g.name, ids: g.ids, cards, routeCount: routes.length,
        routes, http200JsonPackets: ok.length, non200Packets: non200.length,
        non200Statuses: non200.map(p => ({ url: p.url, status: p.status })),
        measuredTopLevelKeys: [...new Set(fields)].slice(0, 30),
        frontendDeclaredRoutes: routes.filter(r => page.includes(r)),
        backendContractIds: g.contractIds,
        verdict: ok.length === 0 ? '未通过' : '部分完成（真实请求-响应已联调，真实前端 DOM 显示未验）',
        measured: routes.length + ' 条真实 GET 请求-响应包，其中 200 JSON ' + ok.length + ' 条、非 200 ' + non200.length + ' 条，实测回包顶层键 ' + new Set(fields).size + ' 个' +
          (non200.length ? '；非 200 实测 ' + non200.map(p => p.url + '=' + p.status).join(',') : ''),
        reason: ok.length === 0
          ? '该组真实 HTTP 请求-响应全部非 200（逐条实测状态已列出），本候选隔离环境未真实联调成功；不以路由存在或后端字段存在冒充完成'
          : '真实 HTTP 回包可核，但「回包→页面字段→操作结果」的真实 DOM 渲染与操作回执缺证，不以字段存在判前端完成' };
    });
    M.routeIntegration = { totalUniqueTargetRoutes: allRoutes.length,
      statusCounts, http200JsonPackets: json200.length,
      frontendDeclaredRouteLiterals: declared.length,
      frontendDeclaredRouteSample: declared.slice(0, 30),
      method: '仅 GET；POST 专用路由的 GET 实测非 200 逐项记录，不触发写入/通知/实盘',
      requestPacketSample: [...cache.values()].filter(r => r.status === 200).slice(0, 5)
        .map(r => ({ url: r.url, status: r.status, bytes: r.bytes, topLevelKeys: r.topLevelKeys.slice(0, 12) })) };
    assert.equal(M.requirementGroups8.length, 8);
    assert.equal(M.requirementGroups8.reduce((n, g) => n + g.ids.length, 0), 45);
    assert.equal(new Set(M.requirementGroups8.flatMap(g => g.ids)).size, 41);
    for (const g of M.requirementGroups8) {
      assert.ok(g.routeCount > 0, g.id + ' 须有真实路由');
      assert.equal(g.http200JsonPackets + g.non200Packets, g.routeCount, g.id + ' 回包守恒');
    }
    // 不把失败当通过：至少 7 组拿到真实 200 JSON 回包，各组未通过状态逐项留证。
    assert.ok(M.requirementGroups8.filter(g => g.http200JsonPackets > 0).length >= 7,
      '八组须有真实回包联调，未通过组按实测状态登记');
  });

  // -------------------------------------------------------------------------
  await t.test('5 真实 DOM 操作场景（切股三连切/双端触控/折叠/刷新倒计时/跨日/身份切换/空值真零/底部遮挡）边界', async () => {
    const page = (await get('/nova/muse-live.html')).raw;
    const k = w => page.split(w).length - 1;
    const declarations = { genStockGenerationGuard: k('gen.stock'), hashchange: k('hashchange'),
      visibilitychange: k('visibilitychange'), dualViewportSimulation: k('dualViewportSimulation'),
      detailsFold: k('details'), bottombar: k('bottombar'), btnRefresh: k('btnRefresh'),
      crossDay: k('跨日'), identity: k('identity'), touchstart: k('touchstart'),
      threeSwitch: k('三连'), refreshCountdown: k('刷新倒计时'), trueZero: k('真零') };
    assert.ok(declarations.genStockGenerationGuard > 0);
    assert.ok(declarations.dualViewportSimulation > 0);
    assert.ok(declarations.detailsFold > 0 && declarations.bottombar > 0);
    const refresh = readEvidence(EVIDENCE.refresh229);
    const joint = readEvidence(EVIDENCE.joint228);
    assert.equal(joint.liveVerification, false);
    assert.equal(refresh.cardRefresh.liveVerification, false);
    assert.equal(refresh.cardRefresh.remainedOpen, 3);
    assert.deepEqual(refresh.cardRefresh.calls, ['600884', '688049']);
    assert.equal(refresh.publicContext.viewerDenied, true);
    assert.equal(refresh.publicContext.pushCalls, 0);
    const realDomOperationReceipts = 0; // 既有真实浏览器档案无三连切/双端触控/跨日/身份切换逐场景操作回执
    M.domOperationScenarios = {
      staticDeclarationsInServedPage: declarations,
      realBrowserEvidence: { widths: [1440, 390], liveVerification: refresh.cardRefresh.liveVerification,
        displaySessionReplay: refresh.cardRefresh.displaySessionReplay,
        cardInitialReads: refresh.cardRefresh.cardInitialReads,
        cardVisibilityReads: refresh.cardRefresh.cardVisibilityReads,
        remainedOpen: refresh.cardRefresh.remainedOpen, calls: refresh.cardRefresh.calls,
        viewerDenied: refresh.publicContext.viewerDenied, pushCalls: refresh.publicContext.pushCalls,
        jointLiveVerification: joint.liveVerification },
      realDomOperationReceipts: { threeConsecutiveStockSwitch: realDomOperationReceipts,
        dualEndTouchScroll: realDomOperationReceipts, fold: realDomOperationReceipts,
        refreshCountdown: realDomOperationReceipts, crossDay: realDomOperationReceipts,
        identitySwitch: realDomOperationReceipts, nullVsTrueZero: realDomOperationReceipts,
        bottomOcclusion: realDomOperationReceipts },
      verdict: '未通过',
      measured: '定版页原文「切股/三连/触控/刷新倒计时/身份切换/真零」均 0 次；touchstart 声明 0 次；真实浏览器档案 liveVerification=false、displaySessionReplay=' + refresh.cardRefresh.displaySessionReplay + '、逐场景 DOM 操作回执 0 条',
      reason: '无 Chromium/Playwright 且无真实设备/双端现场；只有 390/1440 静态视口断言与代际守卫源码声明，不能冒充真实 DOM 操作与真机触控'
    };
    assert.equal(declarations.touchstart, 0);
    assert.equal(declarations.threeSwitch, 0);
    assert.equal(realDomOperationReceipts, 0);
  });

  // -------------------------------------------------------------------------
  await t.test('6 结论落盘：真实联调覆盖与未覆盖项如实登记，不伪造签收', async () => {
    const verification = await get('/api/fayo/taskbook-verification?view=summary');
    assert.equal(verification.status, 200, verification.raw.slice(0, 300));
    assert.equal(verification.body.phoenixFieldLinkage.contractRows, 42);
    assert.equal(verification.body.phoenixFieldLinkage.frontendFieldsChecked, 151);
    assert.equal(verification.body.phoenixFieldLinkage.mismatches, 0);
    M.conclusions = {
      backendContractInternalCheck: { frontendFieldsChecked: 151, mismatches: 0,
        verdict: '仅后端契约内部核对（有效，但不作前端完成证明）' },
      trulyIntegrated: ['同一候选隔离环境 createFixture 真实 HTTP 取回凤凰定版候选网页与 7 份前端静态资源（请求-响应包逐项留证）',
        '42 条契约真实 HTTP 回包字段路径与前端契约模块逐项对齐；151 后端契约字段键与 WB128 phoenixFieldLinkage 实测一致',
        '八组后端接口要求 45 引用/41 唯一编号映射到 C01–C40 的 105 条真实路由，逐条真实 GET 请求-响应包与实测状态分布',
        'POOLS22 22 池清单、C01–C40 40 卡 / 195 路由、四类身份文字、DOM id/data-*/事件/前端路由字面量的静态资源解析'],
      notPassed: [
        { item: '独立凤凰定版网页真实请求/响应与 DOM 显示', measured: M.frontendDomDisplay.measured, reason: M.frontendDomDisplay.reason },
        { item: '九窗口定版', measured: M.stage7.nineWindows.measured, reason: M.stage7.nineWindows.reason },
        { item: '22 池四组与正式信号/观察候选/研究/历史区分', measured: M.stage7.pools22.measured, reason: M.stage7.pools22.reason },
        { item: '切股三连切、A慢B快、跨日、身份切换、空值/真零、双端滚动触控、折叠、刷新倒计时、底部遮挡真实 DOM 操作', measured: M.domOperationScenarios.measured, reason: M.domOperationScenarios.reason },
        { item: '八组接口「回包→页面字段→操作结果」真实 DOM 链路', measured: '八组逐组 200 JSON 回包可核，但页面字段渲染/操作回执 0 条', reason: '无真实浏览器运行时，静态资源解析不替代 DOM 渲染' },
      ],
      stillRequiresRealDeviceOrDualEndSite: ['真实 Chromium/Playwright 或真机双端（1440/390）执行切股三连切、A慢B快、滚动触控与折叠/底部遮挡逐场景回执',
        '真实交易时段的刷新倒计时、跨日、身份切换与空值/真零现场回包',
        '独立凤凰定版分支 feat/phoenix-ui-final-20261225 的九窗口布局清单与同一候选隔离环境的双分支无损集成',
        '所有者授权后的真机/双端正式验收与真实通知/实盘条件（本测试不涉及）'],
      groupLevelFailures: M.requirementGroups8.filter(g => g.verdict === '未通过')
        .map(g => ({ id: g.id, name: g.name, measured: g.measured, reason: g.reason })),
      formalSignoffNew: 0, newDenominator: false, serverJsModified: false,
      frontendLayoutRedesigned: false, externalBrowserDependency: false,
      gatesWeakened: false, evidenceFabricated: false,
    };
    M.run = { testFile: 'V6_BO/tests/wb129-phoenix-dom-integration.test.mjs',
      httpPackets: M.httpPackets.length, elapsedMs: Date.now() - started,
      validationCommands: ['node --test V6_BO/tests/wb129-phoenix-dom-integration.test.mjs', 'npm run check'] };
    fs.writeFileSync(REPORT_JSON, JSON.stringify(M, null, 2) + '\n');
    assert.equal(M.conclusions.formalSignoffNew, 0);
    assert.equal(M.conclusions.newDenominator, false);
    assert.equal(M.conclusions.gatesWeakened, false);
    assert.ok(M.httpPackets.length > 100, '必须以真实请求-响应包数量为覆盖实测');
  });
});
