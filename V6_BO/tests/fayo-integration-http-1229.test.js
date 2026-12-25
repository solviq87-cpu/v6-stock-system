'use strict';
// WB-126 · 真实 HTTP 集成验证：新增正式只读入口确实挂在 server.js 调用链上，
// 用真实启动的隔离服务实测回包、权限门禁、只读方法门禁与 10 项 NO_SOURCE_ROUTE 解除。
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { createFixture } = require('./helpers/v6-studio-fixture');
const ROOT = path.resolve(__dirname, '../..');
const V = path.join(ROOT, 'docs/validation');
const rt = require('../src/core/fayo-integration-runtime.cjs');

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
  'fayo-muse-handoff-20261215/API.json',
];
const ARCHIVE_FILES = [...new Set(Object.values(rt.ARCHIVE_SOURCES).flat())];

function seedArchives(tmp) {
  const dir = path.join(tmp, 'docs/validation');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of [...new Set([...CORE_FILES, ...ARCHIVE_FILES])]) {
    const target = path.join(dir, f);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(V, f), target);
  }
  const bo = path.join(tmp, 'V6_BO');
  fs.mkdirSync(bo, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'V6_BO/server.js'), path.join(bo, 'server.js'));
  // WB-128：真实公式定义/实现与复盘引擎源码需随隔离夹具落盘（只读取哈希与定义，不执行第二套系统）。
  for (const f of ['V6_BO/strategies/public-research-factors.json', 'V6_BO/strategies/extended-factor-pack.json',
    'V6_BO/src/strategy/public-factor-features.js', 'V6_BO/src/core/daily-pick-review.js']) {
    const target = path.join(tmp, f);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), target);
  }
}

// Windows 缺 util-linux flock 的既有环境门：仅在隔离夹具内补齐工具差异，
// 生产 account-process-lock 门禁源码与断言均不改；真实 flock 由免费 Linux CI 复验同一测试。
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

test('WB-126 正式只读入口真实 HTTP 联调（10项NO_SOURCE_ROUTE解除、42契约回包、盘中运行时、门禁不削弱）', { timeout: 180000 }, async t => {
  process.env.V6_FAYO_HTTP_FIXTURE = '1';
  t.after(() => { delete process.env.V6_FAYO_HTTP_FIXTURE; });
  const f = await createFixture({ count: 3, extraGuard: FLOCK_COMPAT_GUARD });
  t.after(() => f.close());
  seedArchives(f.tmp);

  // 1. 汇总回包：真实 HTTP 200，且 10 项原 NO_SOURCE_ROUTE 已由正式入口取数。
  const s = await f.request('/api/fayo/phoenix-contract?view=summary');
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.ok, true);
  assert.equal(s.body.route, '/api/fayo/phoenix-contract');
  assert.equal(s.body.summary.totalContracts, 42);
  assert.equal(s.body.archiveResolution.remainingNoSourceRoute, 0);
  assert.equal(s.body.archiveResolution.ids.length, 10);
  assert.ok(s.body.archiveResolution.fieldWithRealValue >= 30, '真值字段应由真实历史档案取得');

  // 2. 10 项逐项实测回包：不再有 NO_SOURCE_ROUTE 拒绝信封，字段真值带档案 SHA256。
  const noSourceIds = s.body.archiveResolution.ids;
  for (const id of noSourceIds) {
    const r = await f.request('/api/fayo/phoenix-contract?id=' + encodeURIComponent(id));
    assert.equal(r.status, 200, id + ' ' + r.raw);
    assert.equal(r.body.ok, true, id);
    assert.equal(r.body.awaiting.sourceRouteMissing, false, id);
    assert.notEqual(r.body.awaiting.envelope.error?.code, 'NO_SOURCE_ROUTE', id);
    assert.equal(r.body.archiveBacked.envelope.ok, true, id);
    assert.equal(r.body.archiveBacked.envelope.state, 'produced', id);
    assert.equal(r.body.archiveBacked.resolvedFrom, 'NO_SOURCE_ROUTE', id);
    assert.ok(r.body.archiveBacked.evidence.every(e => e.exists && /^[a-f0-9]{64}$/.test(e.sha256)), id + ' 档案 SHA256');
    for (const field of r.body.archiveBacked.requiredFields) {
      if (r.body.archiveBacked.fields[field] !== null) {
        assert.ok(r.body.archiveBacked.fieldOrigin[field]?.sha256, id + '/' + field + ' 真值须带来源');
      }
    }
  }

  // 3. 42 条契约真实回包与凤凰前端字段路径逐项接通。
  const c = await f.request('/api/fayo/phoenix-contract?contract=BC-P2A-01');
  assert.equal(c.status, 200, c.raw);
  assert.equal(c.body.envelope.ok, true);
  assert.equal(c.body.envelope.state, 'produced');
  assert.ok(Array.isArray(c.body.linkage) && c.body.linkage.length > 0);
  const { backendContractList } = await import('../public/nova/muse-backend-contract.mjs');
  const front = backendContractList();
  const frontPaths = new Map();
  for (const x of front.contracts) for (const fld of (x.fields || [])) frontPaths.set(fld.id, fld.path);
  let compared = 0;
  for (const l of c.body.linkage) {
    if (frontPaths.has(l.id)) { assert.equal(l.frontendPath, frontPaths.get(l.id), l.id); compared++; }
  }
  assert.ok(compared > 0, '凤凰定版界面字段路径应与真实 HTTP 回包逐项对齐');

  // 4. 盘中运行时已接入真实调用链。
  const i = await f.request('/api/fayo/intraday-runtime?view=summary');
  assert.equal(i.status, 200, i.raw);
  assert.equal(i.body.ok, true);
  assert.equal(i.body.items.length, 8);
  const FD200 = await f.request('/api/fayo/intraday-runtime?id=FD200');
  assert.equal(FD200.status, 200);
  assert.equal(FD200.body.items.length, 1);
  assert.equal(FD200.body.items[0].id, 'FD200');

  // 4b. 1229 项逐号验收状态由同一正式只读入口提供。
  const ledger = await f.request('/api/fayo/lineage-acceptance?view=summary');
  assert.equal(ledger.status, 200, ledger.raw);
  assert.equal(ledger.body.ok, true);
  assert.equal(ledger.body.summary.totalOriginalItems, 1229);
  assert.equal(ledger.body.summary.formallySignedInherited, 949);
  assert.equal(ledger.body.summary.technicalAcceptancePass, 174);
  assert.equal(ledger.body.summary.remainingUnresolved, 106);
  const one = await f.request('/api/fayo/lineage-acceptance?id=FD182');
  assert.equal(one.status, 200);
  assert.equal(one.body.item.id, 'FD182');
  assert.equal(one.body.item.formalSignoff, false, '不虚假签收');
  // WB-128：原编号查询真实执行业务功能运行时，不再只回档案/证据哈希。
  const live = await f.request('/api/fayo/lineage-acceptance?id=C23');
  assert.equal(live.status, 200, live.raw);
  assert.equal(live.body.liveBusinessVerification.runtimeExecuted, true);
  assert.equal(live.body.liveBusinessVerification.checkpoint, 'S6-K1');
  assert.equal(live.body.liveBusinessVerification.formalSignoff, false);
  assert.equal(live.body.liveBusinessVerification.checkpoints24.passed, 24);
  assert.equal(live.body.liveBusinessVerification.simulatedFills, 267);
  assert.deepEqual(live.body.liveBusinessVerification.nextSessionReview.horizons, [1, 3, 5, 10, 20]);

  // 4c. WB-127 长版总任务书六大类闭环正式只读入口（真实 HTTP 回包，非离线报告）。
  const closure = await f.request('/api/fayo/total-taskbook-closure?view=summary');
  assert.equal(closure.status, 200, closure.raw);
  assert.equal(closure.body.ok, true);
  assert.equal(closure.body.route, '/api/fayo/total-taskbook-closure');
  assert.equal(closure.body.summary.barsChecked, 9336);
  assert.equal(closure.body.summary.businessTotalFills, 267, '必须以真实非零成交回包');
  assert.equal(closure.body.summary.businessAuditOk, true);
  assert.equal(closure.body.summary.formallyAcceptedNew, 0);
  assert.equal(closure.body.minimalNecessaryActions.length, 3);
  assert.equal(closure.body.phases8.length, 8);
  const closureDetail = await f.request('/api/fayo/total-taskbook-closure?view=detail');
  assert.equal(closureDetail.status, 200, closureDetail.raw);
  assert.equal(closureDetail.body.foundation.contractViolations.length, 0);
  assert.equal(closureDetail.body.business.candidate.totalFills, 267);
  assert.equal(closureDetail.body.learning.shadowWeight.productionWeightsChanged, false);
  assert.equal(closureDetail.body.architecture.pools22.count, 22);
  assert.equal(closureDetail.body.architecture.radar24Checkpoints.count, 24);
  const closureSection = await f.request('/api/fayo/total-taskbook-closure?section=learning');
  assert.equal(closureSection.status, 200);
  assert.equal(closureSection.body.data.dailyReportDays, 109);
  const closureBad = await f.request('/api/fayo/total-taskbook-closure?section=unknown');
  assert.equal(closureBad.status, 400);
  const closureReadonly = await f.request('/api/fayo/total-taskbook-closure?view=summary', 'GET', null, f.viewerToken);
  assert.equal(closureReadonly.status, 403);
  assert.equal(closureReadonly.body.error.code, 'PERMISSION_DENIED');
  assert.equal(closureReadonly.body.data, null);
  const closurePost = await f.request('/api/fayo/total-taskbook-closure?view=summary', 'POST', {});
  assert.equal(closurePost.status, 405);
  const closureDup = await f.request('/api/fayo/total-taskbook-closure?section=learning&section=business');
  assert.equal(closureDup.status, 400);

  // 4d. WB-128 原八阶段 24 核验点真实业务验收入口（真实 HTTP 回包，非离线报告）。
  const verify = await f.request('/api/fayo/taskbook-verification?view=summary');
  assert.equal(verify.status, 200, verify.raw);
  assert.equal(verify.body.ok, true);
  assert.equal(verify.body.route, '/api/fayo/taskbook-verification');
  assert.equal(verify.body.passed, 24);
  assert.equal(verify.body.failed, 0);
  assert.equal(verify.body.phases8.length, 8);
  assert.equal(verify.body.checkpoints24.length, 24);
  assert.equal(verify.body.factorVerification.allValueVectorsDistinct, true);
  assert.equal(verify.body.factorVerification.redundantPairs, 0);
  assert.equal(verify.body.nextSessionReview.closedTradesNotUsedAsReview, 132);
  assert.equal(verify.body.nextSessionReview.arithmeticMismatches, 0);
  assert.equal(verify.body.dailyLearning.days, 109);
  assert.equal(verify.body.dailyLearning.noFutureData, true);
  assert.equal(verify.body.phoenixFieldLinkage.mismatches, 0);
  const verifyPhase = await f.request('/api/fayo/taskbook-verification?phase=S4');
  assert.equal(verifyPhase.status, 200);
  assert.equal(verifyPhase.body.phase.total, 3);
  assert.equal(verifyPhase.body.checkpoints.length, 3);
  const verifyCp = await f.request('/api/fayo/taskbook-verification?checkpoint=S5-K2');
  assert.equal(verifyCp.status, 200);
  assert.equal(verifyCp.body.checkpoint.status, 'real-business-verification-pass');
  const verifyBad = await f.request('/api/fayo/taskbook-verification?phase=BAD');
  assert.equal(verifyBad.status, 404);
  const verifyReadonly = await f.request('/api/fayo/taskbook-verification?view=summary', 'GET', null, f.viewerToken);
  assert.equal(verifyReadonly.status, 403);
  assert.equal(verifyReadonly.body.error.code, 'PERMISSION_DENIED');
  const verifyPost = await f.request('/api/fayo/taskbook-verification?view=summary', 'POST', {});
  assert.equal(verifyPost.status, 405);
  const verifyDup = await f.request('/api/fayo/taskbook-verification?phase=S4&phase=S5');
  assert.equal(verifyDup.status, 400);
  const verifySection = await f.request('/api/fayo/total-taskbook-closure?section=verification');
  assert.equal(verifySection.status, 200);
  assert.equal(verifySection.body.data.passed, 24);

  // 5. 门禁不削弱：只读身份、非 GET、未授权均明确拒绝。
  const readonly = await f.request('/api/fayo/phoenix-contract?view=summary', 'GET', null, f.viewerToken);
  assert.equal(readonly.status, 403, '只读身份不得读到正式入口');
  assert.equal(readonly.body.ok, false);
  assert.equal(readonly.body.error.code, 'PERMISSION_DENIED', '复用主链门禁后应回明确拒绝信封');
  assert.equal(readonly.body.data, null);
  const post = await f.request('/api/fayo/phoenix-contract?view=summary', 'POST', {});
  assert.equal(post.status, 405);
  const dup = await f.request('/api/fayo/phoenix-contract?view=summary&view=detail');
  assert.equal(dup.status, 400);
  const pure = rt.replyFor(ROOT, '/api/fayo/phoenix-contract', new URL('http://x/api/fayo/phoenix-contract?id=EV08'), 'view');
  assert.equal(pure.status, 403);
  assert.equal(pure.body.error.code, 'PERMISSION_DENIED');
  assert.equal(pure.body.data, null, '拒绝信封不回空数据冒充无数据');

  // 6. 闭包规模/名单未变；平台指纹值由既有 6 个冻结门测试按各自检出字节核验
  //    （Linux 检出与 Windows 检出的行尾字节不同，指纹值本身存在既有平台差异）。
  const { diagnosticImplementationManifest, SEEDS } = require('../src/core/evolution-diagnostic-version');
  const { buildSignalRuleSourceManifest } = require('../src/core/signal-rule-manifest');
  const m = diagnosticImplementationManifest(path.join(ROOT, 'V6_BO'));
  assert.equal(m.files.length, 456);
  assert.equal(m.files.some(x => x.path === 'server.js'), false);
  const sm = buildSignalRuleSourceManifest(path.join(ROOT, 'V6_BO'));
  assert.equal(sm.status, 'complete');
  assert.equal(sm.files.length, 25);
  assert.equal(SEEDS.length, 26);
});
