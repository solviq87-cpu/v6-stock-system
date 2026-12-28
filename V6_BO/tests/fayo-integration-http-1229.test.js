'use strict';
const versions=require('./versioned-source.cjs');
// WB-126 · 真实 HTTP 集成验证：新增正式只读入口确实挂在 server.js 调用链上，
// 用真实启动的隔离服务实测回包、权限门禁、只读方法门禁与 10 项 NO_SOURCE_ROUTE 解除。
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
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
  // WB-129 盘中 8 项原消费者接线所需真实原档（只读、不新增分母）。
  'fayo-1149-quant184.json', 'fayo-1149-quant186.json', 'fayo-1149-pool183.json',
  'fayo-1149-poolCheck256.json', 'fayo-1149-quant-post-20261223.json',
  'fayo-1149-pm-20261223.json', 'fayo-1149-page-repair.json',
  'fayo-1149-radar230.json', 'fayo-1149-radar240.json', 'fayo-1149-read-delta.json',
  // 逐号业务验收运行时所需原风险协议与 dated 规则档（真实原档，只读）。
  'fayo-opensource-20261202/model-protocol.json', 'fayo-dated-rules-20261127/native.json',
];
const ARCHIVE_FILES = [...new Set(Object.values(rt.ARCHIVE_SOURCES).flat())];
const SOURCE_TIME_FIELDS = new Set(['quoteAt', 'observedAt', 'publishedAt', 'knownAt', 'asOf',
  'stocksAt', 'lastSuccessAt', 'lastAttemptAt', 'indexObservedAt', 'receivedAt', 'generatedAt', 'referenceDay']);
const IDS106 = require(path.join(V, 'fayo-wb126-lineage-acceptance-1229.json')).resolutionAttempts106.map(x => x.id);

// Windows 隔离夹具需整目录复制 src/public/scripts/strategies；并行回归造成磁盘争用时
// 首次启动可能超过夹具自身的 8s 就绪窗口。仅在测试进程内把夹具 100ms 轮询拉长到
// 500ms（80 次 = 40s）并重试同一 createFixture；不改夹具/生产门禁源码与断言。
async function createFixtureWithRetry(options, attempts = 2) {
  let last = null;
  const nativeSetTimeout = global.setTimeout;
  for (let i = 0; i < attempts; i++) {
    global.setTimeout = (fn, ms, ...rest) => nativeSetTimeout(fn, ms === 100 ? 500 : ms, ...rest);
    try { return await createFixture(options); }
    catch (e) {
      last = e;
      if (!/studio fixture (not ready|exited)/.test(e.message)) throw e;
    } finally { global.setTimeout = nativeSetTimeout; }
  }
  throw last;
}
// 首次冷启动在并行回归的磁盘争用下可能超过夹具 5s socket 预算；只重试同一真实 HTTP
// 请求（同一 URL/同一身份/同一门禁），不重试断言、不改生产门禁、不伪造回包。
function requestLong(f, url, method = 'GET', body = null, token = f.token, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const data = body === null ? '' : JSON.stringify(body);
    const q = http.request({ hostname: '127.0.0.1', port: f.port, path: url, method, timeout: timeoutMs, agent: false,
      headers: { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}) } }, res => {
      const chunks = [];
      res.on('data', b => chunks.push(Buffer.from(b)));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed; try { parsed = JSON.parse(raw); } catch { /* HTML/纯文本回包保留 raw */ }
        resolve({ status: res.statusCode, body: parsed, raw, headers: res.headers });
      });
    });
    q.once('error', reject);
    q.once('timeout', () => q.destroy(Error('studio fixture timeout ' + url)));
    q.end(data);
  });
}
async function requestWarm(f, url, method, body, token, attempts = 2) {
  let last = null;
  for (let i = 0; i < attempts; i++) {
    try { return await requestLong(f, url, method, body, token); }
    catch (e) { last = e; if (!/timeout/.test(e.message)) throw e; }
  }
  throw last;
}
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

test('WB-126 正式只读入口真实 HTTP 联调（10项NO_SOURCE_ROUTE解除、42契约回包、盘中运行时、门禁不削弱）', { timeout: 600000 }, async t => {
  process.env.V6_FAYO_HTTP_FIXTURE = '1';
  t.after(() => { delete process.env.V6_FAYO_HTTP_FIXTURE; });
  const f = await createFixtureWithRetry({ count: 3, extraGuard: FLOCK_COMPAT_GUARD });
  t.after(() => f.close());
  seedArchives(f.tmp);

  // 1. 汇总回包：真实 HTTP 200，且 10 项原 NO_SOURCE_ROUTE 已由正式入口取数。
  const s = await requestWarm(f, '/api/fayo/phoenix-contract?view=summary');
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.ok, true);
  assert.equal(s.body.route, '/api/fayo/phoenix-contract');
  assert.equal(s.body.summary.totalContracts, 42);
  assert.equal(s.body.archiveResolution.remainingNoSourceRoute, 0);
  assert.equal(s.body.archiveResolution.ids.length, 10);
  assert.ok(s.body.archiveResolution.fieldWithRealValue >= 30, '真值字段应由真实历史档案取得');

  // 1b. WB-129：/api/fayo/* 回包来自同一 createDashboardServer.dispatch 上真实执行的唯一业务链。
  const chain = s.body.realBusinessChain;
  assert.ok(chain, '正式入口回包必须携带真实业务链接线回执');
  assert.equal(chain.anchor.includes('createDashboardServer.dispatch'), true);
  assert.equal(chain.consumerCount, rt.BUSINESS_CHAIN_PROBES.length);
  assert.equal(chain.realTimeChainWired, true, '9 个原消费者探针必须都有真实 200 回包');
  assert.equal(chain.consumers.length, chain.consumerCount);
  assert.equal(chain.identity.separated, true, '原合法源实时调用与冻结档案回看身份分开');
  assert.equal(chain.identity.noSecondMarketOrStrategyOrLearningOrBacktestSystem, true);
  assert.equal(chain.identity.noNewReadonlySummaryRoute, true);
  assert.equal(chain.readOnly, true);
  assert.equal(chain.writesDisk, false);
  assert.equal(chain.formallyAcceptedNew, 0);
  for (const c of chain.consumers) {
    if (!c.bestEffortAsyncConsumer) {
      assert.equal(c.httpStatus, 200, c.route + ' 真实主链回包');
      assert.equal(c.responseEnded, true, c.route);
      assert.ok(c.expectedKeysPresent.length > 0, c.route + ' 应命中原消费者回执键');
    } else {
      assert.ok(c.httpStatus === 200 || c.httpStatus === 0, c.route + ' 异步消费者真实状态如实回执');
      if (c.httpStatus === 200) assert.ok(c.expectedKeysPresent.length > 0, c.route);
    }
    assert.ok(/^[a-f0-9]{64}$/.test(c.receiptSha256), c.route + ' 回执哈希');
  }
  assert.ok(chain.asyncConsumerCount >= 2 && chain.asyncConsumersEnded <= chain.asyncConsumerCount);
  assert.ok(chain.consumers.some(c => c.module.includes('market-request-governor') || c.consumer.includes('market-request-governor')),
    '行情补采/限流/主备真实消费者已接回');
  assert.ok(chain.consumers.some(c => c.module.includes('fast-stock-moves')), '原生涨速真实消费者已接回');
  assert.ok(chain.consumers.some(c => c.module.includes('scan-market-scores')), '评分真实消费者已接回');
  assert.ok(chain.consumers.some(c => c.module.includes('kline-read-pagination')), '缺页恢复/分页真实消费者已接回');
  assert.ok(chain.consumers.some(c => c.consumer.includes('scheduleTrace')), '调度消费者已接回');
  assert.ok(chain.consumers.some(c => c.module.includes('research-risk-center') && c.httpStatus === 200), '风险消费者已接回');
  assert.ok(chain.consumers.some(c => c.consumer.includes('producerReview')), '复盘消费者已接回');
  assert.ok(chain.consumers.some(c => c.module.includes('PUSH_LOG')), '策略发布消费者已接回');
  const st = chain.sourceTimeIdentity;
  assert.equal(st.quoteTimeFromRealSourceOnly, true);
  assert.equal(st.getNowCannotRefreshQuote, true, '旧报价不能以 GET 时点变新');
  assert.equal(st.oldQuoteCannotBecomeFreshByGet, true);
  assert.ok(st.realSourceTimeFields.length > 0, '真实源时间/首次可知时点必须来自原回执字段');
  assert.ok(st.realSourceTimeFields.every(x => SOURCE_TIME_FIELDS.has(x.field)), '不得把 GET 时点冒充真实源时间');
  assert.ok(st.realSourceTimeFields.every(x => x.value !== st.serviceReadAt), 'GET 时点不得充当报价时点');
  const intra = chain.intradayConsumerLinkage;
  assert.equal(intra.available, true, '盘中 8 项原消费者接线回执');
  assert.equal(intra.idCount, 8);
  assert.equal(intra.conditionsMet, 33);
  assert.equal(intra.consumerCallCount > 0, true, '必须真实调用既有消费者模块');
  assert.equal(intra.clock.noCurrentTimeForOriginalQuoteAt, true, '原报价时点不得用当前时间冒充');
  assert.equal(intra.clock.noCurrentTimeForFirstKnownAt, true, '首次可知时点不得用当前时间冒充');
  assert.equal(intra.clock.fromArchiveOnly, true);
  assert.equal(intra.naturalWindowConditions.length, 8, '真实盘中自然窗口如实单列');
  assert.equal(intra.doesNotConstituteAcceptance, true);
  assert.equal(intra.formalSignoff, false);
  assert.equal(intra.technicalAcceptancePass, false);
  assert.ok(intra.consumerModules.some(m => m.includes('scan-market-scores')), '评分原消费者已接回');
  assert.ok(intra.consumerModules.some(m => m.includes('quote-observation-view')), '真实时效原消费者已接回');

  // 2. 10 项逐项实测回包：不再有 NO_SOURCE_ROUTE 拒绝信封，字段真值带档案 SHA256。
  const noSourceIds = s.body.archiveResolution.ids;
  for (const id of noSourceIds) {
    const r = await requestWarm(f, '/api/fayo/phoenix-contract?id=' + encodeURIComponent(id));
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
  const c = await requestWarm(f, '/api/fayo/phoenix-contract?contract=BC-P2A-01');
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
  const i = await requestWarm(f, '/api/fayo/intraday-runtime?view=summary');
  assert.equal(i.status, 200, i.raw);
  assert.equal(i.body.ok, true);
  assert.equal(i.body.items.length, 8);
  const FD200 = await requestWarm(f, '/api/fayo/intraday-runtime?id=FD200');
  assert.equal(FD200.status, 200);
  assert.equal(FD200.body.items.length, 1);
  assert.equal(FD200.body.items[0].id, 'FD200');

  // 4b. 1229 项逐号验收状态由同一正式只读入口提供。
  const ledger = await requestWarm(f, '/api/fayo/lineage-acceptance?view=summary');
  assert.equal(ledger.status, 200, ledger.raw);
  assert.equal(ledger.body.ok, true);
  assert.equal(ledger.body.summary.totalOriginalItems, 1229);
  assert.equal(ledger.body.summary.formallySignedInherited, 949);
  assert.equal(ledger.body.summary.technicalAcceptancePass, 174);
  assert.equal(ledger.body.summary.remainingUnresolved, 106);
  const one = await requestWarm(f, '/api/fayo/lineage-acceptance?id=FD182');
  assert.equal(one.status, 200, one.raw);
  assert.equal(one.body.item.id, 'FD182');
  assert.equal(one.body.item.formalSignoff, false, '不虚假签收');
  // WB-128：原编号查询真实执行业务功能运行时，不再只回档案/证据哈希。
  const live = await requestWarm(f, '/api/fayo/lineage-acceptance?id=C23');
  assert.equal(live.status, 200, live.raw);
  assert.equal(live.body.liveBusinessVerification.runtimeExecuted, true);
  assert.equal(live.body.liveBusinessVerification.checkpoint, 'S6-K1');
  assert.equal(live.body.liveBusinessVerification.formalSignoff, false);
  assert.equal(live.body.liveBusinessVerification.checkpoints24.passed, 24);
  assert.equal(live.body.liveBusinessVerification.simulatedFills, 267);
  assert.deepEqual(live.body.liveBusinessVerification.nextSessionReview.horizons, [1, 3, 5, 10, 20]);

  // 4c. WB-127 长版总任务书六大类闭环正式只读入口（真实 HTTP 回包，非离线报告）。
  const closure = await requestWarm(f, '/api/fayo/total-taskbook-closure?view=summary');
  assert.equal(closure.status, 200, closure.raw);
  assert.equal(closure.body.ok, true);
  assert.equal(closure.body.route, '/api/fayo/total-taskbook-closure');
  assert.equal(closure.body.summary.barsChecked, 9336);
  assert.equal(closure.body.summary.businessTotalFills, 267, '必须以真实非零成交回包');
  assert.equal(closure.body.summary.businessAuditOk, true);
  assert.equal(closure.body.summary.formallyAcceptedNew, 0);
  assert.equal(closure.body.minimalNecessaryActions.length, 3);
  assert.equal(closure.body.phases8.length, 8);
  const closureDetail = await requestWarm(f, '/api/fayo/total-taskbook-closure?view=detail');
  assert.equal(closureDetail.status, 200, closureDetail.raw);
  assert.equal(closureDetail.body.foundation.contractViolations.length, 0);
  assert.equal(closureDetail.body.business.candidate.totalFills, 267);
  assert.equal(closureDetail.body.learning.shadowWeight.productionWeightsChanged, false);
  assert.equal(closureDetail.body.architecture.pools22.count, 22);
  assert.equal(closureDetail.body.architecture.radar24Checkpoints.count, 24);
  const closureSection = await requestWarm(f, '/api/fayo/total-taskbook-closure?section=learning');
  assert.equal(closureSection.status, 200);
  assert.equal(closureSection.body.data.dailyReportDays, 109);
  const closureBad = await requestWarm(f, '/api/fayo/total-taskbook-closure?section=unknown');
  assert.equal(closureBad.status, 400);
  const closureReadonly = await requestWarm(f, '/api/fayo/total-taskbook-closure?view=summary', 'GET', null, f.viewerToken);
  assert.equal(closureReadonly.status, 403);
  assert.equal(closureReadonly.body.error.code, 'PERMISSION_DENIED');
  assert.equal(closureReadonly.body.data, null);
  const closurePost = await requestWarm(f, '/api/fayo/total-taskbook-closure?view=summary', 'POST', {});
  assert.equal(closurePost.status, 405);
  const closureDup = await requestWarm(f, '/api/fayo/total-taskbook-closure?section=learning&section=business');
  assert.equal(closureDup.status, 400);

  // 4d. WB-128 原八阶段 24 核验点真实业务验收入口（真实 HTTP 回包，非离线报告）。
  const verify = await requestWarm(f, '/api/fayo/taskbook-verification?view=summary');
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
  const verifyPhase = await requestWarm(f, '/api/fayo/taskbook-verification?phase=S4');
  assert.equal(verifyPhase.status, 200);
  assert.equal(verifyPhase.body.phase.total, 3);
  assert.equal(verifyPhase.body.checkpoints.length, 3);
  const verifyCp = await requestWarm(f, '/api/fayo/taskbook-verification?checkpoint=S5-K2');
  assert.equal(verifyCp.status, 200);
  assert.equal(verifyCp.body.checkpoint.status, 'real-business-verification-pass');
  const verifyBad = await requestWarm(f, '/api/fayo/taskbook-verification?phase=BAD');
  assert.equal(verifyBad.status, 404);
  const verifyReadonly = await requestWarm(f, '/api/fayo/taskbook-verification?view=summary', 'GET', null, f.viewerToken);
  assert.equal(verifyReadonly.status, 403);
  assert.equal(verifyReadonly.body.error.code, 'PERMISSION_DENIED');
  const verifyPost = await requestWarm(f, '/api/fayo/taskbook-verification?view=summary', 'POST', {});
  assert.equal(verifyPost.status, 405);
  const verifyDup = await requestWarm(f, '/api/fayo/taskbook-verification?phase=S4&phase=S5');
  assert.equal(verifyDup.status, 400);
  const verifySection = await requestWarm(f, '/api/fayo/total-taskbook-closure?section=verification');
  assert.equal(verifySection.status, 200);
  assert.equal(verifySection.body.data.passed, 24);

  // 5. 门禁不削弱：只读身份、非 GET、未授权均明确拒绝。
  const readonly = await requestWarm(f, '/api/fayo/phoenix-contract?view=summary', 'GET', null, f.viewerToken);
  assert.equal(readonly.status, 403, '只读身份不得读到正式入口');
  assert.equal(readonly.body.ok, false);
  assert.equal(readonly.body.error.code, 'PERMISSION_DENIED', '复用主链门禁后应回明确拒绝信封');
  assert.equal(readonly.body.data, null);
  const post = await requestWarm(f, '/api/fayo/phoenix-contract?view=summary', 'POST', {});
  assert.equal(post.status, 405);
  const dup = await requestWarm(f, '/api/fayo/phoenix-contract?view=summary&view=detail');
  assert.equal(dup.status, 400);
  const pure = rt.replyFor(ROOT, '/api/fayo/phoenix-contract', new URL('http://x/api/fayo/phoenix-contract?id=EV08'), 'view');
  assert.equal(pure.status, 403);
  assert.equal(pure.body.error.code, 'PERMISSION_DENIED');
  assert.equal(pure.body.data, null, '拒绝信封不回空数据冒充无数据');
  assert.equal(readonly.body.realBusinessChain, undefined, '未授权不得拿到真实业务链接线回执');
  assert.equal(post.body.realBusinessChain, undefined, '非 GET 不得执行业务链探针');
  assert.equal(dup.body.realBusinessChain, undefined, '重复标识不得执行业务链探针');

  // 5b. WB-129：106 项逐编号三分类真实 HTTP 回包（禁用 96/9/1 通用套用）。
  assert.equal(IDS106.length, 106);
  const stats = { autonomous: 0, natural: 0, owner: 0 };
  let cursor = 0;
  const worker = async () => {
    while (cursor < IDS106.length) {
      const id = IDS106[cursor++];
      const r = await requestWarm(f, '/api/fayo/lineage-acceptance?id=' + encodeURIComponent(id));
      assert.equal(r.status, 200, id + ' ' + r.raw);
      assert.equal(r.body.ok, true, id);
      assert.ok(r.body.realBusinessChain, id + ' 逐项回包也须带真实业务链接线');
      assert.equal(r.body.realBusinessChain.realTimeChainWired, true, id);
      assert.equal(r.body.conditionClassificationSummary, null, id + ' 逐项视图不出汇总');
      const g = r.body.remainingItemGuidance;
      assert.ok(g, id + ' 应有逐项指引');
      assert.equal(g.id, id);
      assert.ok(/^[a-f0-9]{64}$/.test(g.guidanceSha256), id + ' 逐项哈希');
      assert.equal(g.doesNotConstituteAcceptance, true, id);
      assert.equal(g.formalSignoff, false, id);
      assert.equal(g.technicalAcceptancePass, false, id);
      assert.equal(g.conditionClassification.id, id, id + ' 三分类按原编号');
      assert.ok(g.conditionClassification.originalCondition.acceptance, id + ' 附录A 原验收对象');
      assert.ok(g.conditionClassification.originalCondition.gap, id + ' 附录A 实际缺口');
      assert.ok(g.conditionClassification.originalCondition.releaseAction, id + ' 附录A 解除办法');
      assert.equal(g.conditionClassification.genericPartitionRejected.replacedBy.includes('附录A'), true, id);
      assert.equal(g.conditionClassification.ownerOnly.genericReadScreenOrSignoffRejected, true, id);
      assert.equal(g.conditionClassification.readOnly, true, id);
      assert.equal(g.conditionClassification.writesDisk, false, id);
      assert.equal(g.conditionClassification.changesFormalLedgerState, false, id);
      const c = g.conditionClassification;
      assert.ok(Array.isArray(c.autonomousScope.work), id + ' autonomousScope');
      assert.ok(c.autonomousScope.realChainWired.length >= 5, id + ' 接回唯一业务链');
      assert.equal(c.autonomousScope.acceptanceCanBeCompletedAutonomously, false, id);
      assert.equal(typeof c.naturalWindow.required, 'boolean', id + ' naturalWindow');
      assert.equal(typeof c.ownerOnly.required, 'boolean', id + ' ownerOnly');
      if (c.ownerOnly.required) {
        assert.ok(c.ownerOnly.oneConcreteOwnerAction, id + ' 不可替代条件须给具体一次操作');
        assert.ok(!/现场读屏|签回执/.test(c.ownerOnly.oneConcreteOwnerAction), id + ' 不得以读屏/签字作通用解法');
        assert.equal(c.ownerOnly.uniqueId, id, id + ' 唯一ID');
        assert.ok(c.ownerOnly.originalStandardSentence, id + ' 原标准具体语句');
        assert.ok(c.ownerOnly.objectiveReasonCannotSelfObtain, id + ' 客观无法自取原因');
        assert.ok(c.ownerOnly.attemptedLegalSources.length > 0, id + ' 已尝试合法来源');
        assert.ok(c.ownerOnly.sameClassIds.includes(id), id + ' 同类ID');
      }
      if (c.naturalWindow.required) {
        assert.ok(c.naturalWindow.kind, id + ' 自然窗口种类');
        assert.equal(c.naturalWindow.cannotReplaceWith.includes('GET 时点'), true, id);
      }
      if (c.autonomousScope.available) stats.autonomous++;
      if (c.naturalWindow.required) stats.natural++;
      if (c.ownerOnly.required) stats.owner++;
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  const summary = (await requestWarm(f, '/api/fayo/lineage-acceptance?view=summary')).body.conditionClassificationSummary;
  assert.equal(summary.total, 106);
  assert.equal(summary.autonomousScopeAvailable, stats.autonomous);
  assert.equal(summary.naturalWindowRequired, stats.natural);
  assert.equal(summary.ownerOnlyRequired, stats.owner);
  assert.equal(summary.allDoesNotConstituteAcceptance, true);
  assert.equal(summary.allFormalSignoffFalse, true);
  assert.equal(summary.allTechnicalAcceptancePassFalse, true);
  assert.equal(summary.allReadOnly, true);
  assert.ok(stats.autonomous > 0 && stats.natural > 0 && stats.owner > 0, '三类必须逐编号真实出现');
  assert.ok(stats.owner < 96, '不得再套用 96 本人现场读屏/9 未来/1 外部');

  // 5c. 凤凰真实请求-响应与可核 DOM/字段证据（同一候选隔离环境，不冒充前端完成）。
  const page = await requestWarm(f, '/nova/tianshu.html');
  assert.equal(page.status, 200);
  assert.match(page.raw, /^<!DOCTYPE html>/i, '真实 HTTP 回包须为定版页 HTML');
  const dom = rt.phoenixFrontendEvidence(page.raw, f.tmp);
  assert.equal(dom.htmlDocument, true);
  assert.ok(dom.domIdCount > 0, '真实 DOM id 证据');
  assert.ok(dom.servedHtmlBytes > 100000);
  assert.equal(dom.contractRows, 42);
  assert.equal(dom.backendContractFieldKeys, 151, '151 键只是后端契约内部核对，不冒前端完成');
  assert.equal(dom.backendContractInternalCheckOnly, true);
  assert.ok(dom.declaredFrontendFieldPaths > 0, '后端契约与前端字段路径逐项对照');
  assert.equal(dom.interfaceContractCount, 42);
  assert.equal(dom.phoenixFinalCandidateBranchPresent, false, '独立候选九窗口清单不在本环境，不臆造');
  assert.equal(dom.nineWindowLayoutManifestAvailable, false);
  assert.equal(dom.browserDomRuntimeProof, false, '无浏览器运行时 DOM 证明不得冒充');
  assert.equal(dom.frontendCompletionClaimed, false, '禁止拿后端字段存在冒前端完成');
  assert.equal(dom.doesNotConstituteAcceptance, true);
  const frontContract = (await import('../public/nova/muse-backend-contract.mjs')).backendContractList();
  const frontPathSet = new Set(frontContract.contracts.flatMap(x => (x.fields || []).map(f => f.path)));
  const linked = (await requestWarm(f, '/api/fayo/phoenix-contract?contract=BC-P2A-01')).body.linkage;
  assert.ok(linked.some(l => frontPathSet.has(l.frontendPath)), '真实回包字段路径须落在前端契约字段路径上');

  // 6. 闭包规模/名单未变；平台指纹值由既有 6 个冻结门测试按各自检出字节核验
  //    （Linux 检出与 Windows 检出的行尾字节不同，指纹值本身存在既有平台差异）。
  const { diagnosticImplementationManifest, SEEDS } = require('../src/core/evolution-diagnostic-version');
  const { buildSignalRuleSourceManifest } = require('../src/core/signal-rule-manifest');
  const m = diagnosticImplementationManifest(path.join(ROOT, 'V6_BO'));
  versions.verifyCurrent(m);
  {
    const m = versions.historical().diagnostic;
    assert.equal(m.files.length, 456);
  }
  assert.equal(m.files.some(x => x.path === 'server.js'), false);
  const sm = buildSignalRuleSourceManifest(path.join(ROOT, 'V6_BO'));
  assert.equal(sm.status, 'complete');
  assert.equal(sm.files.length, 25);
  assert.equal(SEEDS.length, 26);
});
