'use strict';
import versions from './versioned-source.cjs';
/**
 * WB129 阶段② 同花顺官方日K备用/逐源许可额度/独立上游/缓存历史补齐/跨年日历/MD07 专项复验。
 * 全部断言针对真实落盘档案、既有源码、git 对象与原模块的实算结果；
 * 不接受自报布尔、哈希、文件存在、计数或重复报告冒充功能；不发外网请求。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const M = require('../src/core/wb129-upstream-license-dailyk.cjs');
const { fetchHithinkHistory, requestFor, parseHistory } = require('../src/core/hithink-history');
const { resolveEvidenceUpstream } = require('../src/core/data-source-lineage');
const { auditKlineSourceContinuity } = require('../src/core/kline-source-continuity');
const { fetchCloseFlags } = require('../src/research/close-stock-details');
const D = M.readLocalDossier(ROOT);
const NOW = Date.parse('2026-12-24T18:00:00+08:00');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
const barsArchive = JSON.parse(D.files.dailyBars);

test('一、MD01/MD17：126 源逐份接口/授权用途/免费额度与六源授权清单的真实复算', () => {
  const a = M.assessSourceLicenseQuota(D);
  assert.equal(a.md01.condition, M.MD01_CONDITION);
  assert.equal(a.md01.rowsChecked, 126);
  assert.equal(a.md01.registryRows, 126);
  assert.equal(a.md01.reuseRows, 126);
  assert.equal(a.md01.integrationRows, 122);
  assert.equal(a.md01.registeredUpstreamRows, 122);
  assert.equal(a.md01.interfaceChecked, 126);
  assert.equal(a.md01.usageChecked, 126);
  assert.equal(a.md01.quotaCertified, 0);
  assert.equal(a.md01.quotaPending, 126);
  assert.deepEqual(a.md01.reviewQuotaValues, ['实际收费、套餐、免费额度及许可均待凭证']);
  assert.equal(a.md01.status, '未满足原验收条件');
  assert.match(a.md01.reason, /不臆造数值/);
  assert.equal(a.productionEntitlementGranted, false);
  assert.equal(a.autoEnableNewProviders, false);
  assert.equal(a.catalogSourceCount, 14);
  assert.equal(a.catalogEfinance.upstream, 'eastmoney');
  assert.match(a.catalogEfinance.reason, /东财条款对行情复制、展示等有授权限制/);
  // CSV 引号内逗号必须被真实解析，不得把一行拆成多行。
  assert.equal(a.sources.length, 126);
  const em = a.byId.get('eastmoney');
  assert.equal(em.codeRole, '主链报价');
  assert.match(em.independenceRule, /eastmoney 同组归并，目录内 11 条/);
  assert.equal(em.access, 'permission-review');
  assert.equal(a.byId.get('efinance').upstreamGroup, 'eastmoney');
  assert.equal(a.byId.get('efinance-fund').upstreamGroup, 'eastmoney');
  assert.equal(a.byId.get('stock-data-hub-efinance').upstreamGroup, 'eastmoney');
  assert.match(a.byId.get('efinance').usageLimit, /东财条款|用途、展示再分发/);
  assert.equal(M.table(D.files.reviewCsv).rows.length, 126);
  assert.equal(M.table(D.files.sourcesTsv, '\t').rows.length, 122);
  // MD17 官方文档、开源取数与合规免费备选小样本，逐份按原文核实。
  assert.equal(a.md17.condition, M.MD17_CONDITION);
  assert.equal(a.md17.checklistRows, 6);
  assert.equal(a.md17.checkedBoxes, 2);          // 仅两项「账号已注册」，验收项未勾选
  assert.equal(a.md17.uncheckedBoxes, 29);
  assert.equal(a.md17.checklistIsEvidenceOnly, true);
  assert.deepEqual(a.md17.officialDocumentSources.map(s => s.id),
    ['tencent-fqkline', 'sina-kline', 'eastmoney-push2his']);
  assert.equal(a.md17.officialDocumentSources[0].httpStatus, 200);
  assert.equal(a.md17.officialDocumentSources[0].sample.bars, 18);
  assert.equal(a.md17.officialDocumentSources[1].sample.bars, 30);
  assert.equal(a.md17.officialDocumentSources[2].status, 'unstable');
  assert.equal(a.md17.officialDocumentSources[2].sha256, null);
  assert.match(a.md17.officialTushareDeclaration, /50次\/分、8000次\/日、价格0/);
  assert.match(a.md17.fullMarketStatus, /未宣称全市场补齐/);
  assert.match(a.md17.status, /部分完成/);
  const q = Object.fromEntries(a.authorizedBackups.map(b => [b.name, b.quotaTokens]));
  assert.deepEqual(q['同花顺扶摇 Financial-API'], []);
  assert.deepEqual(q['富途 OpenD'], ['订阅额度基数 100']);
  assert.deepEqual(q['通达信'], ['20,000 免费积分']);
  assert.deepEqual(q['马上雷达 a-share-mcp'], ['15次/日', '10次/分', '10条', '300次/日', '30次/分']);
  assert.deepEqual(q['zzshare'], ['20次/分钟', '1000条', '1500天']);
  assert.deepEqual(q['悟道 QuickTiny'], ['50次/日', '30次/分']);
  for (const b of a.authorizedBackups) {
    assert.equal(b.quotaCertified, false);
    assert.equal(b.intradayAccepted, false);
    assert.equal(b.usableForDecision, false);
    assert.match(b.blockingCondition, /待|pending|暂停/);
  }
  assert.match(a.authorizedBackups[0].costBoundary, /官方未公布免费额度\/定价\/秒限\/日限数值/);
});

test('二、独立上游/许可/数据用途：A7 efinance 实为东财；adata 与 efinance 同族；Ashare 分频主备', () => {
  const u = M.assessUpstreamIndependence(D);
  assert.equal(u.routeCount, 126);
  assert.equal(u.claimedUpstreamGroups, 81);
  assert.equal(u.eastmoneyGroupSize, 11);
  assert.deepEqual(u.groupSizes.slice(0, 3), [
    { group: 'eastmoney', count: 11 }, { group: 'tencent', count: 5 }, { group: 'sina', count: 5 }]);
  for (const id of ['efinance', 'efinance-fund', 'stock-data-hub-efinance', 'akshare-em-daily', 'choice'])
    assert.ok(u.eastmoneyRoutes.includes(id), id);
  assert.deepEqual(u.efinance, {
    route: 'efinance', group: 'eastmoney', upstreamKnown: true, verifiedIndependent: false,
    canTrade: false, independentBackup: false,
    reason: 'A7 已读：调用的地址是东财域名；换包装器不能证明上游故障可恢复' });
  assert.equal(u.efinanceFund.group, 'eastmoney');
  assert.equal(u.stockDataHubEfinance.group, 'eastmoney');
  assert.equal(resolveEvidenceUpstream('efinance').group, 'eastmoney');
  assert.equal(resolveEvidenceUpstream('efinance').verifiedIndependent, false);
  assert.equal(resolveEvidenceUpstream('ashare').ok, false);
  assert.equal(resolveEvidenceUpstream('ashare').reason, 'UNRESOLVED_UPSTREAM');
  assert.equal(resolveEvidenceUpstream('tencent').group, 'tencent');
  assert.match(u.sameRootWrapperLists.sixWrappers, /efinance/);
  assert.match(u.sameRootWrapperLists.sixWrappers, /adata/);
  assert.equal(u.sameRootWrapperLists.sixWrappers.split('/').length, 6);
  assert.equal(u.sameRootWrapperLists.sevenRoutes.split('/').length, 7);
  assert.equal(u.adata.conceptModule, 'concept_market_east.py');
  assert.equal(u.adata.conceptUpstream, 'eastmoney');
  assert.equal(u.adata.licenseConflict, true);
  assert.equal(u.adata.declaredVendors, '同花顺、百度股市通、东财');
  assert.equal(u.adata.independentBackup, false);
  assert.match(D.files.openSourceWave2, /东财口径经 AkShare\/efinance\/qstock\/adata\/stock-sdk\/a-stock-data 六个封装拿到，仍然是\*\*同一个数、一票\*\*，互证无效/);
  assert.equal(u.ashare.upstreamGroup, 'multi:sina-tencent');
  assert.equal(u.ashare.upstreamAmbiguous, true);
  assert.equal(u.ashare.evidenceResolved, false);
  assert.equal(u.ashare.evidenceReason, 'UNRESOLVED_UPSTREAM');
  assert.equal(u.ashare.tencentRouteGroup, 'tencent');
  assert.equal(u.ashare.dailyPrimary, 'sina');
  assert.equal(u.ashare.dailyFallback, 'tencent');
  assert.equal(u.ashare.minuteBranch, 'tencent');
  assert.equal(u.ashare.tencentAdjust, 'qfq');
  assert.equal(u.ashare.rootLicense, '未检出根许可');
  assert.equal(u.ashare.blanketExceptUnusable, true);
  assert.match(u.ashare.reason, /不能照抄无区别 except/);
  assert.match(D.files.researchMd, /get_price 的日线优先新浪、失败改腾讯，1 分钟分支走腾讯；腾讯日线请求 qfq/);
  assert.equal(u.licenseThreeLayers, true);
});

test('三、37c0300e 逐字继承、原实际调用与访问权限；实时未接通不得假绿', async () => {
  const object = git('cat-file', '-p', '37c0300e');
  const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', '37c0300e');
  const oldRoot = versions.historical().root;
  const candidate = [
    ['src/core/hithink-history.js','bbede8e9ef0c802bb00339998a3194504dc8231d8996e9599ae14af8208aa3e7'],
    ['src/research/close-stock-details.js','358094e1fa379178252ae44587c448aa9979dd3031eb2dbba45b67a0dcedd1c5'],
    ['src/research/public-history-fallback.js','1cb35b1bae9d16245b74571e5c17cbcadeacf8a9d5cc846f704eafeceb589a0e']
  ];
  for(const [file,pin] of candidate){
    assert.equal(versions.sha(fs.readFileSync(path.join(ROOT,'V6_BO',file))),pin,file);
    assert.equal(git('hash-object','V6_BO/'+file).trim(),git('rev-parse','HEAD:V6_BO/'+file).trim(),file);
  }
  const blobs = {
    hithinkAtCommit: git('rev-parse', '37c0300e:V6_BO/src/core/hithink-history.js').trim(),
    hithinkWorktree: git('hash-object', path.join(oldRoot,'src/core/hithink-history.js')).trim(),
    closeAtCommit: git('rev-parse', '37c0300e:V6_BO/src/research/close-stock-details.js').trim(),
    closeWorktree: git('hash-object', path.join(oldRoot,'src/research/close-stock-details.js')).trim(),
  };
  const inherited = M.assessInheritedCommit({ object, files, blobs }, D);
  assert.equal(inherited.parent, '5adcd2478188bec47b881990f4af2a9d54878d28');
  assert.equal(inherited.parentMatchesMergeBase, true);
  assert.equal(inherited.subject, 'feat(research): add opt-in official HiThink daily history fallback to original close flags');
  assert.equal(inherited.changedFiles.length, 5);
  assert.equal(inherited.fileListMatchesEvidence, true);
  assert.ok(inherited.changedFiles.includes('V6_BO/src/core/hithink-history.js'));
  assert.equal(inherited.inheritedCommit, git('rev-parse', '37c0300e').trim());
  assert.equal(inherited.inheritedCommitParent, inherited.parent);
  assert.equal(blobs.hithinkAtCommit, blobs.hithinkWorktree, '官方日K模块逐字继承，未改写');
  assert.equal(blobs.closeAtCommit, blobs.closeWorktree, 'fetchCloseFlags 消费入口逐字继承');
  assert.equal(inherited.inheritedTest, '9/9/0');
  assert.equal(inherited.hotStandbyTest.fail, 27);
  assert.equal(inherited.hotStandbyTest.pass, 143);
  assert.match(inherited.optIn, /HITHINK_FINANCE_ENABLED=1/);
  // 无密钥时既有真实模块不发生 I/O，既有消费链不调用备用源。
  let called = false;
  const noKey = await fetchHithinkHistory({ symbol: '600519' }, {
    key: '', fetchImpl: async () => { called = true; throw Error('不应发生网络 I/O'); } });
  assert.equal(noKey, null);
  assert.equal(called, false);
  let fallbackCalls = 0;
  const close = await fetchCloseFlags('600519', '2026-12-24', {
    clock: () => NOW, history: async () => ({ status: 'unavailable', stock: null }),
    hithinkEnabled: false, hithinkHistory: async () => { fallbackCalls++; return null; } });
  assert.equal(close, null);
  assert.equal(fallbackCalls, 0);
  assert.deepEqual(requestFor('600519', 30, NOW), {
    url: 'https://fuyao.aicubes.cn/api/a-share/prices/historical-batch?thscodes=600519.SH&interval=1d&start=1790265600000&end=1798106400000&adjust=none',
    start: Date.parse('2026-12-24T00:00:00+08:00') - 90 * 86400000, end: NOW,
    thscode: '600519.SH', symbol: '600519', historyDays: 30 });
  assert.throws(() => parseHistory(Buffer.alloc(0), requestFor('600519', 30, NOW), NOW), /HITHINK_INVALID_RECEIPT/);
  const f = M.assessDailyKFallback(D, { now: NOW, env: {}, inherited, noKeyResult: noKey });
  assert.equal(f.request.hostname, 'fuyao.aicubes.cn');
  assert.equal(f.request.thscode, '600519.SH');
  assert.equal(f.request.interval, '1d');
  assert.equal(f.request.adjust, 'none');
  assert.equal(f.request.end, NOW);
  assert.equal(f.governor.provider, 'ths');
  assert.equal(f.governor.classifiedInProviderForHost, true);
  assert.equal(f.consumer.requiresHithink, true);
  assert.equal(f.consumer.originalHistoryFirst, true);
  assert.equal(f.consumer.optInExpression, true);
  assert.equal(f.consumer.callSite, true);
  assert.equal(f.consumer.adverseGuard, true);
  assert.equal(f.consumer.readOnlyContract, true);
  assert.deepEqual(f.consumer.threeSourceKline, ['em', 'tx', 'ths']);
  assert.equal(f.consumer.allSourcesFailGuard, true);
  assert.equal(f.permissions.keyHeader, 'X-api-key');
  assert.equal(f.permissions.keyIssuer, '本人签发');
  assert.equal(f.permissions.registration, '未确认已注册');
  assert.equal(f.permissions.restrictedScope, '分钟K/tick/L2/主力资金流端内专用（code=2004）');
  assert.match(f.permissions.quota, /官方未公布免费额度\/定价\/秒限\/日限数值/);
  assert.match(f.permissions.dailyLimitHandling, /86400/);
  assert.equal(f.permissions.maxBytes, 524288);
  assert.equal(f.enabledNow, false);
  assert.equal(f.realtimeConnected, false);
  assert.equal(f.verifiedLive, false);
  assert.equal(f.canTrade, false);
  assert.equal(f.canNotify, false);
  assert.equal(f.researchOnly, true);
  assert.equal(f.status, 'realtime-not-connected');
  assert.equal(f.noKeyResult, null);
  assert.equal(f.inherited.fileListMatchesEvidence, true);
  assert.equal(f.gapReasons.length, 6);
  assert.ok(f.gapReasons.some(r => /实时快照实测 HTTP 503/.test(r)));
  assert.ok(f.gapReasons.some(r => /未提交账户密钥与原始真实行情响应字节/.test(r)));
  assert.ok(f.gapReasons.some(r => /WB116-A 逐字继承证据/.test(r)));
});

test('四、缓存及历史补齐、逐股前缀时点、缺页补采：用 24 只/389 共同交易日/9336 根真实日线实算', () => {
  const c = M.assessCacheHistoryBackfill(D);
  assert.equal(c.dailyBars.source, 'sina-kline-unadjusted');
  assert.equal(c.dailyBars.stocks, 24);
  assert.equal(c.dailyBars.tradeDates, 389);
  assert.equal(c.dailyBars.barCount, 9336);
  assert.equal(c.dailyBars.firstDate, '2025-05-09');
  assert.equal(c.dailyBars.lastDate, '2026-12-25');
  assert.equal(c.dailyBars.splitDay, 280);
  assert.equal(c.dailyBars.prefixBars, 6720);
  assert.equal(c.dailyBars.timingViolations, 0);
  assert.equal(c.dailyBars.prefixViolations, 0);
  assert.equal(c.dailyBars.lateKnownAt, 0);
  assert.equal(c.continuity.status, 'continuous');
  assert.equal(c.continuity.complete, true);
  assert.equal(c.continuity.acceptedCount, 389);
  assert.equal(c.continuity.gaps, 0);
  assert.deepEqual(c.continuity.sourceSwitches, [{ date: '2026-07-20', from: 'real-prefix', to: 'real-backfill' }]);
  assert.equal(c.continuity.priceBasisEvidence.declaredBasis, 'unadjusted');
  assert.equal(c.continuity.priceBasisEvidence.declaredCount, 389);
  assert.equal(c.missingPageControl.status, 'incomplete');
  assert.equal(c.missingPageControl.complete, false);
  assert.deepEqual(c.missingPageControl.gaps, [c.missingPageControl.removedDate]);
  assert.equal(c.missingPageControl.acceptedCount, 388);
  assert.ok(barsArchive.tradeDates.includes(c.missingPageControl.removedDate));
  // 直接调用既有原模块复算同一真实输入，确认评估不是自报结果。
  const sample = barsArchive.stocks[0].bars;
  const direct = auditKlineSourceContinuity({
    primaryBars: sample.slice(0, 280), fallbackBars: sample.slice(280),
    expectedDates: barsArchive.tradeDates, primaryName: 'real-prefix', fallbackName: 'real-backfill' });
  assert.equal(direct.complete, c.continuity.complete);
  assert.equal(direct.acceptedCount, c.continuity.acceptedCount);
  assert.deepEqual(direct.sourceSwitches, c.continuity.sourceSwitches);
  const directGap = auditKlineSourceContinuity({
    primaryBars: sample.filter(b => b.date !== c.missingPageControl.removedDate),
    fallbackBars: [], expectedDates: barsArchive.tradeDates });
  assert.deepEqual(directGap.gaps, c.missingPageControl.gaps);
  assert.equal(c.observationCache.symbol, '600884');
  assert.equal(c.observationCache.bars, 120);
  assert.equal(c.observationCache.priceBasis, 'unadjusted');
  assert.equal(c.observationCache.to, '2026-12-21');
  assert.equal(c.observationCache.observedAtBeijingDate, '2026-12-21');
  assert.deepEqual(c.observationCache.firstObservations, { sameDay: 1, late: 119, missing: 0 });
  assert.equal(c.cacheInheritance.apply, false);
  assert.equal(c.cacheInheritance.copied, 0);
  assert.equal(c.cacheInheritance.missing, 31);
  assert.equal(c.cacheInheritance.live, false);
  assert.equal(c.cacheInheritance.runs.length, 2);
  for (const r of c.cacheInheritance.runs) assert.equal(r.providerFetches, 0);
  assert.equal(c.cursor.views, 4);
  assert.deepEqual(c.cursor.pages, [240, 10]);
  assert.equal(c.cursor.cursor, '20251224');
  assert.match(c.status, /未宣称全市场补齐或实时可用/);
});

test('五、MD07 主备切换不接受更旧值：纯判定与既有 market-failover 实算一致', async t => {
  const dates = barsArchive.tradeDates;
  const cal = M.assessCalendarInheritance(D);
  const decision = M.assessFailoverFreshness({
    persisted: [{ sourceId: 'sina-cache', asOf: dates.at(-1) }],
    candidates: [
      { sourceId: 'older', asOf: dates.at(-2) }, { sourceId: 'equal', asOf: dates.at(-1) },
      { sourceId: 'newer', asOf: cal.computed.firstOpen2027 }, { sourceId: 'invalid', asOf: '2026-13-40' }],
    primaryFailure: true,
  });
  assert.equal(decision.baselineAsOf, '2026-12-25');
  assert.equal(decision.persistedCount, 1);
  assert.deepEqual(decision.admissible.map(x => x.sourceId), ['equal', 'newer']);
  assert.deepEqual(decision.rejectedOlder.map(x => x.sourceId), ['older']);
  assert.equal(decision.rejectedOlder[0].reason, 'OLDER_THAN_PERSISTED');
  assert.deepEqual(decision.rejectedInvalid.map(x => x.sourceId), ['invalid']);
  assert.equal(decision.primaryFailureSeparate, true);
  assert.equal(decision.acceptsNewerOrEqualOnly, '已拒绝更旧候选，不回退旧值');
  assert.match(D.files.failoverSource, /function olderThanPersisted/);
  assert.match(D.files.failoverSource, /行情截至日早于既有源投影，拒绝主备切换为更旧值/);
  // 既有 createMarketFailover 的真实行为：预置较新备源投影后，主源更旧值必须被拒绝。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb129-md07-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sources = [
    { id: 'main', provider: 'main-provider', datasetId: 'main-dataset', url: 'https://push2his.eastmoney.com/history' },
    { id: 'backup', provider: 'backup-provider', datasetId: 'backup-dataset', url: 'https://qt.gtimg.cn/history' }];
  const asOf = { main: dates.at(-2), backup: dates.at(-1) };
  const data = id => ({ source: 'imported', provider: id + '-provider', datasetId: id + '-dataset',
    asOf: asOf[id], stocks: [{ symbol: '600000', bars: [{ close: 10 }] }] });
  const sha = d => crypto.createHash('sha256').update(JSON.stringify(d)).digest('hex');
  const write = (id, d) => { const file = path.join(dir, id + '.json');
    fs.writeFileSync(file, JSON.stringify(d)); fs.utimesSync(file, NOW / 1000, NOW / 1000); return d; };
  write('backup', data('backup'));
  const mod = { exports: {} };
  const injected = id => id === './market-data-center' ? {
    createMarketDataCenter(options) { const id = options.id; return {
      async sync() { const d = write(id, data(id)); return { updated: true, hash: sha(d), asOf: d.asOf }; } }; },
    validateImport(d, { provider, datasetId }) {
      if (d?.source !== 'imported' || d.provider !== provider || d.datasetId !== datasetId) throw Error('identity mismatch');
      return {}; } }
    : id.startsWith('./') ? require('../src/core/' + id.slice(2)) : require(id);
  new Function('require', 'module', 'exports', D.files.failoverSource)(injected, mod, mod.exports);
  const service = mod.exports.createMarketFailover({ sources, directory: dir,
    fetchImpl: async () => { throw Error('不发外网请求'); }, clock: () => NOW });
  const result = await service.sync();
  assert.equal(result.attempts.find(a => a.id === 'main').status, 'persisted-evidence-rejected');
  assert.equal(result.mode, 'fallback');
  assert.equal(result.sourceId, 'backup');
  assert.equal(result.data.asOf, dates.at(-1));
  assert.equal(result.canTrade, false);
  assert.equal(result.verifiedLive, false);
});

test('六、沪深跨年官方日历已有成果继承；北交所原站证据单列，不以沪深推定 BSE', () => {
  const c = M.assessCalendarInheritance(D);
  assert.equal(c.status, 'calendar-source-blocker-resolved');
  assert.equal(c.calendarFile, 'V6_BO/config/research-calendar-2027.json');
  assert.equal(c.officialNotices.length, 2);
  assert.deepEqual(c.officialNotices.map(n => n.exchange), ['SSE', 'SZSE']);
  assert.deepEqual(c.officialNotices.map(n => n.documentId), ['上证函〔2026〕4229号', '深证会〔2026〕492号']);
  assert.deepEqual(c.officialNotices.map(n => n.httpStatus), [200, 200]);
  assert.equal(c.officialNotices[0].sourceType, 'exchange-original-notice');
  assert.equal(c.officialNotices[1].sourceType, 'exchange-notice-on-authorized-disclosure-platform');
  assert.equal(c.officialNotices[0].rawHash, 'sha256:90ae1b77491a42aaa8054f477da772fa3a68843eff2c59b0e5b31f2de507418c');
  assert.equal(c.transcribedRules.holidayRanges.length, 7);
  assert.equal(c.transcribedRules.weekendMakeupClosures.length, 5);
  assert.equal(c.transcribedRules.sessions.open, 243);
  assert.equal(c.computed.sessions2027, 365);
  assert.equal(c.computed.open2027, 243);
  assert.equal(c.computed.open2026, 242);
  assert.equal(c.computed.firstOpen2027, '2027-01-04');
  assert.equal(c.computed.lastSession2026.date, '2026-12-31');
  assert.deepEqual(c.computed.supportedExchanges, ['SSE', 'SZSE']);
  assert.equal(c.computed.noGapNoOverlap, true);
  assert.match(c.frozenInterface, /BUNDLED_CALENDAR 仍固定指向 research-calendar-2026\.json/);
  assert.equal(c.crossYearSwitchVerified, true);
  for (const k of ['sourceAuthenticated', 'verifiedExternal', 'tradeEligible', 'runtimeEligible', 'realTime'])
    assert.equal(c.flags[k], false, k + ' 不得假绿');
  assert.equal(c.bse['2026'].probeStatus, 403);
  assert.equal(c.bse['2026'].rawCaptured, false);
  assert.equal(c.bse['2027'].probeStatus, 'not-attempted-2027');
  assert.equal(c.bse['2027'].rawCaptured, false);
  assert.equal(c.bse.rawCapturedAnyYear, false);
  assert.equal(c.bse.separateFromSseSzse, true);
  assert.match(c.bse.ruleSourceEvidence, /HTTP 200 HTML/);
  assert.match(c.transcribedRules.bse, /不以沪深公告推定 BSE/);
});

test('七、汇总入口只读装配真实档案，不产生自报通过或新增分母', () => {
  const report = M.buildUpstreamLicenseDailyKReport(ROOT, {
    env: {}, failover: { persisted: [{ sourceId: 'sina-cache', asOf: '2026-12-25' }],
      candidates: [{ sourceId: 'older', asOf: '2026-12-24' }] } });
  assert.equal(report.root, ROOT);
  assert.equal(report.md01md17.md01.rowsChecked, 126);
  assert.equal(report.md01md17.md01.quotaCertified, 0);
  assert.equal(report.independence.efinance.group, 'eastmoney');
  assert.equal(report.dailyKFallback.status, 'realtime-not-connected');
  assert.equal(report.cacheHistory.dailyBars.barCount, 9336);
  assert.equal(report.calendar.bse.rawCapturedAnyYear, false);
  assert.equal(report.md07.baselineAsOf, '2026-12-25');
  assert.equal(report.md07.rejectedOlder.length, 1);
  assert.equal(report.independence.ashare.blanketExceptUnusable, true);
  assert.equal(report.cacheHistory.continuity.complete, true);
  assert.equal(report.calendar.computed.open2027, 243);
  assert.equal(report.md01md17.sources.length, 126);
});
