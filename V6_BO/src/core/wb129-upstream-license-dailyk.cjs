'use strict';
/**
 * WB129 · 阶段② 行情及证据底座：同花顺官方日K备用、逐源上游/许可/用途/额度、
 * 缓存与历史补齐、逐股前缀时点、缺页补采、沪深跨年官方日历与北交所原站证据、
 * MD07 主备不接受更旧值（供既有真实调用链 require 的只读纯函数；主代理统一接线）。
 *
 * 只消费仓库内真实落盘档案、既有源码与既有原模块的真实计算结果：
 *   ./hithink-history（37c0300e 逐字继承的官方日K回退）、./market-request-governor
 *   ./data-source-lineage（已验证 126 源登记快照）、./kline-source-continuity（缺页/连续性）
 *   V6_BO/src/research/close-stock-details.js 与 V6_BO/em.js 的真实调用链
 * 不联网、不发外网请求、不取数、不写盘、不启定时器、不改任何既有源码/配置/权重，
 * 不构成第二套行情系统；没有真实调用或访问权限一律标「未接通」并给出真实档案原因。
 */
const fs = require('node:fs');
const path = require('node:path');
const { requestFor, SOURCE } = require('./hithink-history');
const { createMarketRequestGovernor } = require('./market-request-governor');
const { resolveEvidenceUpstream, sourceLineage, registeredSourceRows } = require('./data-source-lineage');
const { auditKlineSourceContinuity } = require('./kline-source-continuity');

// 固定只读档案清单：全部为仓库既有证据/源码，不新增或修改其中任何一份。
const ARTIFACTS = Object.freeze({
  reviewCsv: 'docs/validation/fayo-168-20261217/source-review.csv',
  reuseProviders: 'docs/validation/fayo-168-20261217/reuse-20261219/providers.csv',
  registeredUpstreams: 'docs/evidence-acquisition/registered-upstreams.tsv',
  sourcesTsv: 'docs/function-integration/sources.tsv',
  researchMd: 'docs/evidence-acquisition/research.md',
  openSourceWave2: 'docs/validation/fayo-source-opensource-wave2-20261219.md',
  lawfulSourcesMd: 'docs/validation/fayo-data-capability-20261211/SOURCES.md',
  authChecklist: 'docs/validation/fayo-auth-checklist-20261219.md',
  registry: 'V6_BO/config/data-source-registry-2026.json',
  catalog: 'V6_BO/config/data-source-catalog.json',
  hithinkDoc: 'docs/validation/hithink-history-fallback-20261224.md',
  hotstandby: 'docs/validation/workbuddy-hithink-hotstandby-20261225.json',
  calendarClosure: 'docs/validation/fayo-wb120-calendar-2027-closure-20261225.json',
  freeDataRuling: 'docs/validation/fayo-unified-ruling-free-data-20261225.json',
  calendar2026: 'V6_BO/config/research-calendar-2026.json',
  calendar2027: 'V6_BO/config/research-calendar-2027.json',
  hithinkSource: 'V6_BO/src/core/hithink-history.js',
  closeDetailsSource: 'V6_BO/src/research/close-stock-details.js',
  historyFallbackSource: 'V6_BO/src/research/public-history-fallback.js',
  governorSource: 'V6_BO/src/core/market-request-governor.js',
  failoverSource: 'V6_BO/src/core/market-failover.js',
  emSource: 'V6_BO/em.js',
  dailyBars: 'docs/validation/fayo-wb122-real-market-input-20261225.json',
  observationCache: 'docs/validation/fayo-1149-observation-cache.json',
  cacheInheritance: 'docs/validation/fayo-1149-cache-inheritance.json',
  dailyCursor: 'docs/validation/fayo-1149-daily-cursor.json',
});

const MD01_CONDITION = '逐源接口、授权用途与免费额度逐份核对';
const MD07_CONDITION = '主备切换不接受更旧值';
const MD17_CONDITION = '核官方文档、开源取数及合规免费备选小样本';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const QUOTA_RE = /(?:\d[\d,]*)\s*(?:次\/(?:日|分钟|分|秒)|条|天|免费积分|积分)|(?:订阅额度基数|额度基数)\s*(?:\d[\d,]*)/g;

function resolveRoot(root) {
  const explicit = root === undefined ? path.resolve(__dirname, '..', '..', '..') : root;
  if (typeof explicit !== 'string' || !path.isAbsolute(explicit)) throw Error('需要绝对仓库根目录');
  const base = path.resolve(explicit);
  for (const candidate of [base, path.join(base, 'v6-wb04-remote')]) {
    if (fs.existsSync(path.join(candidate, 'V6_BO')) && fs.existsSync(path.join(candidate, 'docs'))) return candidate;
  }
  throw Error('仓库根目录不存在：' + base);
}

/** 只读加载真实档案；不写盘、不联网、不解析外部 URL。 */
function readLocalDossier(root) {
  const base = resolveRoot(root), files = {}, paths = {};
  for (const [key, rel] of Object.entries(ARTIFACTS)) {
    const absolute = path.join(base, ...rel.split('/'));
    files[key] = fs.readFileSync(absolute, 'utf8');
    paths[key] = rel;
  }
  return Object.freeze({ root: base, files: Object.freeze(files), paths: Object.freeze(paths) });
}

/** RFC4180 风格分隔文本解析：保留引号内逗号与换行，供 126 源 CSV / 122 条 TSV 真实复算。 */
function parseDelimited(text, delimiter = ',') {
  if (typeof text !== 'string' || typeof delimiter !== 'string' || delimiter.length !== 1) throw TypeError('分隔文本参数无效');
  const rows = []; let row = [], field = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}
function table(text, delimiter = ',') {
  const rows = parseDelimited(text, delimiter).filter(r => r.length > 1);
  const header = (rows.shift() || []).map(h => h.trim());
  return { header, rows: rows.map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}
function markdownTable(text, firstHeader) {
  const lines = text.split(/\r?\n/), start = lines.findIndex(l => l.startsWith('|') && l.includes(firstHeader));
  if (start < 0 || !lines[start + 1] || !/^\|[\s|:-]+\|/.test(lines[start + 1])) throw Error('未找到授权清单表头');
  const picked = [];
  for (let i = start; i < lines.length && lines[i].startsWith('|'); i++) if (i !== start + 1) picked.push(lines[i]);
  return table(picked.join('\n'), '|');
}
function numericQuotaTokens(text) {
  return typeof text === 'string' ? [...text.matchAll(QUOTA_RE)].map(m => m[0]) : [];
}
const json = text => JSON.parse(text);

/** MD01/MD17：逐份核对 126 源的接口、授权用途与免费额度，不臆造额度。 */
function assessSourceLicenseQuota(dossier) {
  const review = table(dossier.files.reviewCsv), reuse = table(dossier.files.reuseProviders);
  const registration = table(dossier.files.sourcesTsv, '\t');
  const upstreams = table(dossier.files.registeredUpstreams, '\t');
  const registry = json(dossier.files.registry), catalog = json(dossier.files.catalog);
  const checklist = markdownTable(dossier.files.authChecklist, '| 源 |');
  const checklistText = dossier.files.authChecklist;
  const ruling = json(dossier.files.freeDataRuling);
  const sources = review.rows.map(r => {
    const quotaText = r['收费及免费额度'] || '';
    return Object.freeze({
      id: r['登记ID'], upstreamGroup: r['上游组（非独立认证）'], access: r['访问登记'],
      dataClass: r['类型'], codeRole: r['角色（代码用途）'], dataUse: r['用途筛选'],
      interface: r['原登记参考'], receiptScope: r['回执路径或范围'],
      usageLimit: r['使用限制及鉴权'], independenceRule: r['去重及独立性口径'],
      quotaText, quotaTokens: Object.freeze(numericQuotaTokens(quotaText)),
      quotaCertified: quotaText.length > 0 && !/待凭证|待核|未公布|未明示|未核|未知/.test(quotaText) && numericQuotaTokens(quotaText).length > 0,
      outcome: r['实际结果'], evidenceKind: r['证据分类'],
    });
  });
  const byId = new Map(sources.map(s => [s.id, s]));
  const quotaCertified = sources.filter(s => s.quotaCertified).length;
  const quotaPending = sources.filter(s => /待凭证|待核|未公布|未明示|未核/.test(s.quotaText)).length;
  const authorizedBackups = checklist.rows.map(r => {
    const free = r['免费权限（已核口径）'] || '', status = r['当前状态'] || '';
    return Object.freeze({
      name: r['源'], registration: r['注册状态'], login: r['登录方式'], key: r['Key/Token'],
      freeScope: free, costBoundary: r['费用边界'], status,
      quotaTokens: Object.freeze(numericQuotaTokens(Object.values(r).join(' '))),
      quotaCertified: false, // 清单原文：凭据登记不是接通证明；仅两项「账号已注册」勾选，验收项未勾选
      intradayAccepted: false, usableForDecision: false,
      blockingCondition: /待|pending|暂停|未确认/.test(status) ? status : '未完成盘中实收验收',
    });
  });
  const checkedBoxes = [...checklistText.matchAll(/^- \[x\]/gm)].length;
  const uncheckedBoxes = [...checklistText.matchAll(/^- \[ \]/gm)].length;
  return Object.freeze({
    schemaVersion: 1,
    md01: Object.freeze({ condition: MD01_CONDITION, rowsChecked: sources.length,
      registryRows: registry.sources.length, reuseRows: reuse.rows.length,
      integrationRows: registration.rows.length, registeredUpstreamRows: upstreams.rows.length,
      interfaceChecked: sources.filter(s => s.interface || s.receiptScope).length,
      usageChecked: sources.filter(s => s.codeRole || s.usageLimit).length,
      quotaCertified, quotaPending,
      reviewQuotaValues: Object.freeze([...new Set(sources.map(s => s.quotaText))]),
      status: quotaCertified === 0 ? '未满足原验收条件' : '部分满足',
      reason: quotaCertified === 0
        ? '126/126 条「收费及免费额度」均为「实际收费、套餐、免费额度及许可均待凭证」；逐份核对完成但无一份取得额度凭证，不臆造数值'
        : '存在已取得凭证的源，需逐份复核',
      evidence: dossier.paths.reviewCsv,
    }),
    md17: Object.freeze({ condition: MD17_CONDITION,
      checklistRows: authorizedBackups.length, checkedBoxes, uncheckedBoxes,
      checklistIsEvidenceOnly: /本清单是凭据登记，不是接通证明/.test(checklistText),
      officialDocumentSources: Object.freeze((ruling.freeHistorySources || []).map(s => Object.freeze({
        id: s.id, url: s.url, httpStatus: s.httpStatus ?? null, status: s.status,
        sha256: s.sha256 ?? null, sample: s.sample ? Object.freeze({ ...s.sample }) : null,
      }))),
      officialTushareDeclaration: /120积分：50次\/分、8000次\/日、价格0/.test(dossier.files.lawfulSourcesMd)
        ? '120积分：50次/分、8000次/日、价格0，仅不复权日线；官方声明而非账户实际额度'
        : null,
      fullMarketStatus: ruling.fullMarketStatus,
      status: '部分完成：官方文档、开源取数与合规免费备选小样本已核；六源均未完成盘中实收验收',
      evidence: [dossier.paths.authChecklist, dossier.paths.freeDataRuling, dossier.paths.lawfulSourcesMd],
    }),
    sources: Object.freeze(sources), byId, authorizedBackups: Object.freeze(authorizedBackups),
    catalogSourceCount: catalog.sources.length,
    catalogEfinance: Object.freeze(catalog.sources.find(s => s.id === 'efinance') || {}),
    productionEntitlementGranted: registry.productionEntitlementGranted,
    autoEnableNewProviders: registry.autoEnableNewProviders,
  });
}

/** 独立上游/许可/数据用途：A7 efinance 实为东财域名；adata/efinance 同族；Ashare 分频主备。 */
function assessUpstreamIndependence(dossier) {
  const registry = json(dossier.files.registry);
  const registered = registeredSourceRows();
  const groups = new Map();
  for (const row of registered) groups.set(row.upstreamGroup, (groups.get(row.upstreamGroup) || 0) + 1);
  const eastmoneyRoutes = registered.filter(r => r.upstreamGroup === 'eastmoney').map(r => r.id);
  const efinance = resolveEvidenceUpstream('efinance');
  const efinanceFund = resolveEvidenceUpstream('efinance-fund');
  const stockDataHubEfinance = resolveEvidenceUpstream('stock-data-hub-efinance');
  const ashare = sourceLineage('ashare'), ashareEvidence = resolveEvidenceUpstream('ashare');
  const ashareTencent = resolveEvidenceUpstream('ashare-tencent-route');
  const wave2 = dossier.files.openSourceWave2, research = dossier.files.researchMd;
  const sixWrappers = (/东财口径经 ([^，。]+) 六个封装/.exec(wave2) || [])[1] || null;
  const sevenRoutes = (/东财一断，([^；]+) 的东财部分/.exec(wave2) || [])[1] || null;
  const ashareLine = research.split(/\r?\n/).find(l => l.includes('mpquant/Ashare')) || '';
  const adataRow = wave2.split(/\r?\n/).find(l => l.includes('| adata `1nchaos/adata`')) || '';
  return Object.freeze({
    schemaVersion: 1,
    routeCount: registered.length, claimedUpstreamGroups: groups.size,
    groupSizes: Object.freeze([...groups].sort((a, b) => b[1] - a[1]).map(([group, count]) => Object.freeze({ group, count }))),
    eastmoneyGroupSize: groups.get('eastmoney') || 0,
    eastmoneyRoutes: Object.freeze(eastmoneyRoutes),
    efinance: Object.freeze({ route: 'efinance', group: efinance.group, upstreamKnown: efinance.ok,
      verifiedIndependent: efinance.verifiedIndependent, canTrade: efinance.canTrade,
      independentBackup: false, reason: 'A7 已读：调用的地址是东财域名；换包装器不能证明上游故障可恢复' }),
    efinanceFund: Object.freeze({ group: efinanceFund.group, upstreamKnown: efinanceFund.ok }),
    stockDataHubEfinance: Object.freeze({ group: stockDataHubEfinance.group, upstreamKnown: stockDataHubEfinance.ok }),
    sameRootWrapperLists: Object.freeze({ sixWrappers, sevenRoutes }),
    adata: Object.freeze({ conceptModule: 'concept_market_east.py', conceptUpstream: 'eastmoney',
      declaredVendors: /同花顺、百度股市通、东财/.test(adataRow) ? '同花顺、百度股市通、东财' : null,
      licenseConflict: /LICENSE 为 Apache-2.0，但 setup.py 分类器写 MIT/.test(adataRow),
      independentBackup: false,
      reason: '概念板块模块用东财；adata 为多源融合且许可证自相矛盾，不计东财故障时的独立恢复' }),
    ashare: Object.freeze({ route: 'ashare', upstreamGroup: registry.sources.find(s => s.id === 'ashare')?.upstreamGroup ?? null,
      upstreamAmbiguous: ashare?.upstreamAmbiguous ?? null, evidenceResolved: ashareEvidence.ok,
      evidenceReason: ashareEvidence.reason ?? null, tencentRouteGroup: ashareTencent.group,
      dailyPrimary: /日线优先新浪/.test(ashareLine) ? 'sina' : null,
      dailyFallback: /失败改腾讯/.test(ashareLine) ? 'tencent' : null,
      minuteBranch: /1 分钟分支走腾讯/.test(ashareLine) ? 'tencent' : null,
      tencentAdjust: /腾讯日线请求 qfq/.test(ashareLine) ? 'qfq' : null,
      rootLicense: /未检出根许可/.test(ashareLine) ? '未检出根许可' : null,
      blanketExceptUnusable: true,
      reason: '新浪/腾讯按频率分频主备、复权口径不同且无根许可；不能照抄无区别 except，需逐源能力与真实限流安全' }),
    licenseThreeLayers: /许可证三层分开记：封装代码许可证 ≠ 数据使用授权 ≠ 再分发授权/.test(wave2),
    evidence: [dossier.paths.registry, dossier.paths.researchMd, dossier.paths.openSourceWave2],
  });
}

/** 37c0300e 与 WB116/117 继承核证：git 对象由调用方只读取得后传入，本函数不做 I/O。 */
function assessInheritedCommit(git, dossier) {
  const object = typeof git === 'string' ? git : git && git.object;
  const fileText = typeof git === 'object' && git !== null ? git.files : '';
  if (typeof object !== 'string' || !object.includes('\nparent ')) throw Error('缺少 git cat-file 对象正文');
  const tree = (/^tree ([0-9a-f]{40})$/m.exec(object) || [])[1] || null;
  const parent = (/^parent ([0-9a-f]{40})$/m.exec(object) || [])[1] || null;
  const subject = object.split('\n\n').slice(1).join('\n\n').trim();
  const changedFiles = String(fileText || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const hot = json(dossier.files.hotstandby);
  const declaredFiles = (hot.inheritance?.files || []).map(s => s.split(' (')[0]);
  return Object.freeze({
    tree, parent, subject,
    changedFiles: Object.freeze(changedFiles), declaredFiles: Object.freeze(declaredFiles),
    inheritedCommit: hot.inheritedCommit, inheritedCommitParent: hot.inheritedCommitParent,
    mergeBaseWithPreBatchHead: hot.mergeBaseWithPreBatchHead,
    parentMatchesMergeBase: parent === hot.mergeBaseWithPreBatchHead,
    fileListMatchesEvidence: changedFiles.length === declaredFiles.length &&
      changedFiles.every(f => declaredFiles.includes(f)),
    blobs: Object.freeze(typeof git === 'object' && git.blobs ? { ...git.blobs } : {}),
    optIn: hot.inheritance?.optIn ?? null,
    inheritedTest: hot.verification?.inheritedTest ?? null,
    hotStandbyTest: hot.verification ? Object.freeze({ ...hot.verification.hotStandbyCombination }) : null,
  });
}

/** 同花顺官方日K备用：核原实际调用、访问权限、实时接通状态；未接通如实标注，不假绿。 */
function assessDailyKFallback(dossier, observed = {}) {
  const now = Number.isSafeInteger(observed.now) ? observed.now : Date.parse('2026-12-24T18:00:00+08:00');
  const symbol = observed.symbol || '600519';
  const request = requestFor(symbol, 30, now);
  const governor = createMarketRequestGovernor({ now: () => now, minIntervalMs: 0 });
  const state = governor.state(request.url);
  const src = dossier.files.hithinkSource, consumer = dossier.files.closeDetailsSource;
  const guard=dossier.files.historyFallbackSource||'';
  const delegated=consumer.includes("require('./public-history-fallback')") &&
    consumer.includes('if(blockedHistory(result,code))return null') &&
    consumer.includes('!blockedHistory(candidate,code)') &&
    consumer.includes('!historyRowsMatch(code,stock.provider,bars)') &&
    consumer.includes('!declarationsMatch(b,code,result.retrievedAt') &&
    guard.includes("require('../core/market-evidence-quality')") &&
    guard.includes('!marketEvidenceAdverse(row,{historical:true})') &&
    guard.includes('[original,original.stock,original.provenance].some(x=>marketEvidenceAdverse(x,{historical:true}))');
  const govSrc = dossier.files.governorSource, em = dossier.files.emSource;
  const doc = dossier.files.hithinkDoc, hot = json(dossier.files.hotstandby);
  const checklist = markdownTable(dossier.files.authChecklist, '| 源 |');
  const fuyao = checklist.rows.find(r => /同花顺扶摇/.test(r['源'])) || {};
  const env = observed.env || {};
  const enabled = env.HITHINK_FINANCE_ENABLED === '1' && Boolean(env.HITHINK_FINANCE_API_KEY);
  const sourceIds = [...em.matchAll(/\['([a-z]+)',\s*fetchKline[A-Za-z]+\]/g)].map(m => m[1]);
  const realtimeStatus = /实时快照 HTTP (\d+)/.exec(doc);
  const gapReasons = [
    !enabled ? '无本人签发的 HITHINK_FINANCE_API_KEY 且未显式启用（HITHINK_FINANCE_ENABLED=1）' : null,
    realtimeStatus ? '官方实时快照实测 HTTP ' + realtimeStatus[1] + '，未启用' : null,
    fuyao['注册状态'] ? '扶摇账户' + fuyao['注册状态'] + '；' + fuyao['当前状态'] : null,
    /未验证账户长期免费额度、真实全市场覆盖、分钟线、盘中报价、正式策略与生产运行/.test(doc)
      ? '未验证账户长期免费额度、真实全市场覆盖、分钟线、盘中报价、正式策略与生产运行' : null,
    /不提交账户密钥或原始真实行情响应/.test(doc) ? '仓库未提交账户密钥与原始真实行情响应字节' : null,
    hot.inheritance?.optIn?.includes('未启用、未新增费用、未访问外部源') ? 'WB116-A 逐字继承证据：未启用、未新增费用、未访问外部源' : null,
  ].filter(Boolean);
  return Object.freeze({
    schemaVersion: 1, source: SOURCE,
    request: Object.freeze({ url: request.url, hostname: new URL(request.url).hostname,
      thscode: request.thscode, symbol: request.symbol, historyDays: request.historyDays,
      interval: new URL(request.url).searchParams.get('interval'),
      adjust: new URL(request.url).searchParams.get('adjust'),
      start: request.start, end: request.end }),
    governor: Object.freeze({ provider: state.provider, cooldownLeftMs: state.cooldownLeftMs ?? null,
      classifiedInProviderForHost: /host === 'fuyao\.aicubes\.cn'/.test(govSrc),
      legacyOtherEligibleInRequestIdentity: /host === 'fuyao\.aicubes\.cn'/.test(govSrc) }),
    consumer: Object.freeze({ file: dossier.paths.closeDetailsSource,
      requiresHithink: /require\('\.\.\/core\/hithink-history'\)/.test(consumer),
      originalHistoryFirst: /history=fetchResearchHistory/.test(consumer),
      optInExpression: /HITHINK_FINANCE_ENABLED==='1'&&Boolean\(process\.env\.HITHINK_FINANCE_API_KEY\)/.test(consumer),
      callSite: /await hithinkHistory\(input,\{clock\}\)/.test(consumer),
      adverseGuard: delegated || consumer.includes('[result,result?.stock,result?.provenance].some(x=>marketEvidenceAdverse(x,{historical:true}))'),
      delegatedGuard: delegated,
      readOnlyContract: /researchOnly===true&&candidate\.canTrade===false/.test(consumer),
      threeSourceKline: Object.freeze(sourceIds),
      allSourcesFailGuard: /_klineAllSrcFail/.test(em) }),
    permissions: Object.freeze({ keyHeader: /X-api-key/.test(src) ? 'X-api-key' : null,
      keyIssuer: /本人签发/.test(fuyao['Key/Token'] || '') ? '本人签发' : null,
      registration: fuyao['注册状态'] || null,
      publicScope: fuyao['免费权限（已核口径）'] || null,
      restrictedScope: /code=2004/.test(fuyao['免费权限（已核口径）'] || '') ? '分钟K/tick/L2/主力资金流端内专用（code=2004）' : null,
      quota: fuyao['费用边界'] || null,
      dailyLimitHandling: /retryHeadersForDaily|Math\.max\(86400/.test(src) ? '429 daily_limited → retry-after ≥ 86400 秒保守冷却' : null,
      maxBytes: /MAX_BYTES=512\*1024/.test(src) ? 512 * 1024 : null }),
    inherited: observed.inherited || null,
    enabledNow: enabled,
    realtimeConnected: false, verifiedLive: false, canTrade: false, canNotify: false, researchOnly: true,
    status: 'realtime-not-connected',
    gapReasons: Object.freeze(gapReasons),
    noKeyResult: observed.noKeyResult === undefined ? null : observed.noKeyResult,
    evidence: [dossier.paths.hithinkSource, dossier.paths.closeDetailsSource,
      dossier.paths.hithinkDoc, dossier.paths.hotstandby, dossier.paths.authChecklist],
  });
}

/** 缓存及历史补齐、逐股前缀时点、缺页补采：用 WB122 真实日线与既有连续性模块实算。 */
function assessCacheHistoryBackfill(dossier) {
  const bars = json(dossier.files.dailyBars);
  const cache = json(dossier.files.observationCache);
  const inherit = json(dossier.files.cacheInheritance);
  const cursor = json(dossier.files.dailyCursor);
  const dates = bars.tradeDates, stocks = bars.stocks;
  const prefixEnd = bars.splitDay;
  let barCount = 0, prefixBars = 0, prefixViolations = 0, timingViolations = 0, lateKnownAt = 0;
  for (const stock of stocks) {
    barCount += stock.bars.length;
    let prior = 0;
    stock.bars.forEach((bar, index) => {
      const knownAt = Date.parse(bar.knownAt), dayClose = Date.parse(bar.date + 'T15:00:00+08:00');
      if (!Number.isFinite(knownAt) || knownAt < dayClose || knownAt > dayClose + 10 * 60000 || knownAt <= prior) timingViolations++;
      prior = knownAt;
      if (bar.knownAt !== bar.observedAt) lateKnownAt++;
      if (index < prefixEnd) {
        prefixBars++;
        if (knownAt > Date.parse(dates[prefixEnd - 1] + 'T15:00:00+08:00')) prefixViolations++;
      }
    });
  }
  const sample = stocks[0].bars, gapDate = dates[Math.floor(dates.length / 2)];
  const continuous = auditKlineSourceContinuity({ primaryBars: sample.slice(0, prefixEnd),
    fallbackBars: sample.slice(prefixEnd), expectedDates: dates,
    primaryName: 'real-prefix', fallbackName: 'real-backfill' });
  const missingPage = auditKlineSourceContinuity({ primaryBars: sample.filter(b => b.date !== gapDate),
    fallbackBars: [], expectedDates: dates });
  const first = cache.views?.[0]?.evidence || {};
  return Object.freeze({
    schemaVersion: 1,
    dailyBars: Object.freeze({ source: bars.source, provider: bars.provider,
      priceBasis: bars.priceAdjustment?.mode ?? null, stocks: stocks.length,
      tradeDates: dates.length, firstDate: dates[0], lastDate: dates.at(-1),
      splitDay: prefixEnd, barCount, prefixBars, timingViolations, prefixViolations, lateKnownAt }),
    continuity: Object.freeze({ status: continuous.status, complete: continuous.complete,
      expectedCount: continuous.expectedCount, acceptedCount: continuous.acceptedCount,
      gaps: continuous.gaps.length, sourceSwitches: Object.freeze(continuous.sourceSwitches),
      priceBasisEvidence: Object.freeze(continuous.priceBasisEvidence) }),
    missingPageControl: Object.freeze({ removedDate: gapDate, status: missingPage.status,
      complete: missingPage.complete, gaps: Object.freeze(missingPage.gaps),
      acceptedCount: missingPage.acceptedCount }),
    observationCache: Object.freeze({ symbol: first.symbol, provider: first.provider,
      priceBasis: first.priceBasis, from: first.from, to: first.to, bars: first.bars,
      observedAt: first.observedAt ?? null,
      observedAtBeijingDate: first.observedAt ? new Date(first.observedAt + 28800000).toISOString().slice(0, 10) : null,
      firstObservations: first.firstObservations ? Object.freeze({ ...first.firstObservations }) : null,
      rawRowsChecked: cache.rawRowsChecked }),
    cacheInheritance: Object.freeze({ apply: inherit.source.apply, files: inherit.source.files,
      bars: inherit.source.bars, missing: inherit.source.missing, copied: inherit.source.copied,
      first: inherit.source.first, last: inherit.source.last,
      runs: Object.freeze(inherit.runs.map(r => Object.freeze({ ...r }))),
      live: inherit.live, scope: inherit.scope }),
    cursor: Object.freeze({ views: cursor.views.length,
      points: cursor.views[0]?.points ?? null, pages: Object.freeze(cursor.views[0]?.pages || []),
      cursor: cursor.views[0]?.cursor ?? null, faults: Object.freeze(cursor.views[0]?.faults || []) }),
    status: timingViolations === 0 && prefixViolations === 0 && continuous.complete && missingPage.gaps.length === 1
      ? '档案内缓存/前缀/缺页补采实算完成；未宣称全市场补齐或实时可用' : '档案内实算存在缺口，需按真实原因修复',
    evidence: [dossier.paths.dailyBars, dossier.paths.observationCache, dossier.paths.cacheInheritance, dossier.paths.dailyCursor],
  });
}

/** MD07：主备切换不接受更旧值。纯判定，供既有主备链接线；与 market-failover.js:olderThanPersisted 同语义。 */
function assessFailoverFreshness({ persisted = [], candidates = [], primaryFailure = null } = {}) {
  const validAsOf = v => typeof v === 'string' && DAY_RE.test(v) &&
    Number.isFinite(Date.parse(v + 'T00:00:00Z')) &&
    new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
  const rows = (Array.isArray(persisted) ? persisted : []).filter(r => r && validAsOf(r.asOf));
  const baseline = rows.length ? rows.map(r => r.asOf).sort().at(-1) : null;
  const admissible = [], rejected = [];
  for (const c of (Array.isArray(candidates) ? candidates : [])) {
    if (!c || !validAsOf(c.asOf)) { rejected.push({ ...c, reason: 'INVALID_ASOF' }); continue; }
    if (baseline && c.asOf < baseline) rejected.push({ ...c, reason: 'OLDER_THAN_PERSISTED', baselineAsOf: baseline });
    else admissible.push({ ...c, basis: baseline ? 'not-older-than-persisted' : 'no-persisted-baseline' });
  }
  return Object.freeze({ schemaVersion: 1, condition: MD07_CONDITION,
    baselineAsOf: baseline, persistedCount: rows.length,
    admissible: Object.freeze(admissible), rejectedOlder: Object.freeze(rejected.filter(r => r.reason === 'OLDER_THAN_PERSISTED')),
    rejectedInvalid: Object.freeze(rejected.filter(r => r.reason === 'INVALID_ASOF')),
    primaryFailure, primaryFailureSeparate: primaryFailure !== null,
    acceptsNewerOrEqualOnly: rejected.filter(r => r.reason === 'OLDER_THAN_PERSISTED').length === 0
      ? '本批无更旧候选' : '已拒绝更旧候选，不回退旧值',
  });
}

/** 沪深跨年官方日历继承与北交所原站证据单列（不把沪深公告推定 BSE）。 */
function assessCalendarInheritance(dossier) {
  const closure = json(dossier.files.calendarClosure), ruling = json(dossier.files.freeDataRuling);
  const c26 = json(dossier.files.calendar2026), c27 = json(dossier.files.calendar2027);
  const open2027 = c27.sessions.filter(s => s.open === true).length;
  const open2026 = c26.sessions.filter(s => s.open === true).length;
  const notices = closure.sources || [];
  const bse = Object.freeze({
    '2026': Object.freeze((c26.unconfirmedExchanges || []).find(x => x.exchange === 'BSE') || {}),
    '2027': Object.freeze((c27.unconfirmedExchanges || []).find(x => x.exchange === 'BSE') || {}),
    rawCapturedAnyYear: [...(c26.unconfirmedExchanges || []), ...(c27.unconfirmedExchanges || [])]
      .some(x => x.exchange === 'BSE' && x.rawCaptured === true),
    ruleSourceEvidence: /\[北交所股票列表\]\(https:\/\/www\.bse\.cn\/nq\/listedcompany\.html\)/.test(dossier.files.lawfulSourcesMd)
      ? 'SOURCES.md 记录北交所股票列表页 HTTP 200 HTML，未抽取全部证券，当日全量名册与生效/可知时间仍待取得' : null,
    separateFromSseSzse: /不以沪深公告推定 BSE/.test(c27.unconfirmedExchanges?.[0]?.reason || ''),
  });
  return Object.freeze({
    schemaVersion: 1, status: closure.status, ruling: closure.ruling,
    calendarFile: closure.calendarFile,
    officialNotices: Object.freeze(notices.map(n => Object.freeze({ exchange: n.exchange,
      documentId: n.documentId, sourceUrl: n.sourceUrl, httpStatus: n.httpStatus,
      bytes: n.bytes, rawHash: n.rawHash, sourceType: n.sourceType,
      sourcePublicationDate: n.sourcePublicationDate }))),
    transcribedRules: Object.freeze({ holidayRanges: Object.freeze(closure.transcribedRules?.holidayRanges || []),
      weekendMakeupClosures: Object.freeze(closure.transcribedRules?.weekendMakeupClosures || []),
      sessions: Object.freeze({ ...(closure.transcribedRules?.sessions || {}) }),
      exchangeAgreement: closure.transcribedRules?.exchangeAgreement ?? null,
      bse: closure.transcribedRules?.bse ?? null }),
    computed: Object.freeze({ sessions2026: c26.sessions.length, open2026,
      sessions2027: c27.sessions.length, open2027,
      lastSession2026: c26.sessions.at(-1), firstThree2027: Object.freeze(c27.sessions.slice(0, 3)),
      firstOpen2027: c27.sessions.find(s => s.open === true)?.date ?? null,
      supportedExchanges: Object.freeze([...c27.supportedExchanges]),
      noGapNoOverlap: closure.crossYearSwitch?.noGapNoOverlap === true &&
        c26.sessions.at(-1).date === '2026-12-31' && c27.sessions[0].date === '2027-01-01' }),
    frozenInterface: closure.crossYearSwitch?.frozenInterface ?? null,
    crossYearSwitchVerified: ruling.officialCrossYearCalendar?.crossYearSwitchVerified === true,
    flags: Object.freeze({ sourceAuthenticated: c27.sourceAuthenticated, verifiedExternal: c27.verifiedExternal,
      tradeEligible: c27.tradeEligible, runtimeEligible: c27.runtimeEligible, realTime: c27.realTime }),
    bse, evidence: [dossier.paths.calendarClosure, dossier.paths.calendar2027,
      dossier.paths.calendar2026, dossier.paths.freeDataRuling, dossier.paths.lawfulSourcesMd],
  });
}

/** 汇总入口：只读装配真实档案与既有原模块实算结果，供主代理接线消费。 */
function buildUpstreamLicenseDailyKReport(root, observed = {}) {
  const dossier = readLocalDossier(root);
  const inherited = observed.git ? assessInheritedCommit(observed.git, dossier) : null;
  return Object.freeze({ schemaVersion: 1, root: dossier.root,
    md01md17: assessSourceLicenseQuota(dossier),
    independence: assessUpstreamIndependence(dossier),
    dailyKFallback: assessDailyKFallback(dossier, { ...observed, inherited }),
    cacheHistory: assessCacheHistoryBackfill(dossier),
    calendar: assessCalendarInheritance(dossier),
    md07: assessFailoverFreshness(observed.failover || {}),
  });
}

module.exports = Object.freeze({
  ARTIFACTS, MD01_CONDITION, MD07_CONDITION, MD17_CONDITION,
  readLocalDossier, parseDelimited, table, markdownTable, numericQuotaTokens,
  assessSourceLicenseQuota, assessUpstreamIndependence, assessInheritedCommit,
  assessDailyKFallback, assessCacheHistoryBackfill, assessFailoverFreshness,
  assessCalendarInheritance, buildUpstreamLicenseDailyKReport,
});
