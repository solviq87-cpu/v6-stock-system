// 12再下一波：116审计 missing103 供数需求逐项取数推进
// （2026-12-19）。上一波审计（真实公开值 2026-12-18）
// missing 103 / partial 7 / rejected 6。本模块：
// ①103 逐项分类清单（公开可取/公开部分/登录后端真值/
// 内部账本策略/视图真机生产者），每条登记供数需求与
// 解除条件，登录真值只列清单不自产、不冒充；
// ②公开可取 14 条真取数（腾讯全榜扫描广度、东财
// push2ex 涨停/炸板/跌停池、新浪报价/K线/分时、腾讯
// smartbox 搜索、巨潮公告），产 supplyById 直供审计，
// 来源/范围/口径逐项标注 adapter-mapped，不冒充后端
// 路由回包、不把公开池改名内部池；源失败逐源隔离，
// 该条保持 missing 不填零。partial/ready ≠ 转完整/签收，
// 326 与正式签收不在此改。本地源 #1149，未推送未部署。
import { payloadRejection } from './muse-wiring-state.mjs';
import { fetchTencentBoardScan, SCAN_SCOPE }
  from './muse-real-batch-c.mjs';
import { parseSinaQuotes } from './muse-real-batch-a.mjs';
import { parseSmartbox, smartboxUrl }
  from './muse-workbench-market.mjs';
import { parseCninfoAnnouncements }
  from './muse-source-exchange.mjs';
import { parseSinaRosterCount, parseSinaRosterPage }
  from './muse-sina-roster.mjs';

const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const num = v => { if (v == null || (typeof v === 'string'
  && !v.trim())) return null;
  const n = Number(v); return Number.isFinite(n) ? n : null; };
const day10 = v => typeof v === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;

// ---- ① missing103 逐项分类 ----
// category: public-fetch 公开可取（本模块真取）/
// public-partial 部分字段公开、关键真值内部（只登记
// 公开部分，不拼凑冒充整条）/ login-backend 须登录
// 会话或后端真值 / internal-ledger 内部账本/策略口径 /
// view-device 视图状态或真机生产者。
const G = (category, ids, need, unlock) =>
  ids.map(id => [id, { id, category, need, unlock }]);
const POOL_NEED = '逐池分母可由公开名册/扫描供，count/items'
  + ' 为内部池判定真值，公开池不得改名冒充';
const POOL_UNLOCK = '宿主以 poolBoard 行+逐池同日分母供给'
  + '（登录后端回包），或主工程裁决公开池口径替代';
export const P1A_MISSING103_CLASSIFICATION = Object.freeze(
  Object.fromEntries([
    ...G('public-fetch',
      ['REVIEW01', 'C02', 'REVIEW02', 'REVIEW03', 'REVIEW04',
       'REVIEW05', 'REVIEW06', 'REVIEW07', 'FN084', 'C05',
       'C06', 'EV13', 'R04', 'R05'],
      '公开行情/池/公告真取（见 fetchP1aPublicSupply，'
        + '来源范围口径标注）',
      '本模块取数后以 sourceKind=fetched 复跑审计登记'),
    ...G('public-partial',
      ['POOL03', 'POOL04', 'POOL08', 'POOL09', 'POOL12',
       'POOL13', 'POOL14', 'POOL15', 'POOL16', 'POOL17',
       'POOL18', 'POOL19'],
      POOL_NEED, POOL_UNLOCK),
    ...G('public-partial',
      ['FN004', 'FN005', 'FN006', 'FN007', 'FN008'],
      '声明路由为内部候选池，公开行情只能供候选原料，'
        + 'items/count 须内部判定',
      '登录后端取声明路由回包'),
    ...G('public-partial', ['C03'],
      '七池分母/分页公开可核，逐池状态与行须内部池真值',
      '登录后端七池回包逐池供给'),
    ...G('public-partial', ['EV08'],
      'rowCount 可随池行供，poolState（没运行/未判/零'
        + '命中）为内部运行真值',
      '宿主供给池运行状态'),
    ...G('public-partial', ['EV12'],
      '封单金额公开池 fund 可供，promoted/sealVerified'
        + ' 晋级核验为内部真值',
      '后端晋级核验回包'),
    ...G('public-partial', ['C01'],
      'tradingDay/quoteAt/receivedAt 公开报价可供，'
        + 'returnedFromBackground 为视图状态',
      '页面视图生产者供给切后台状态'),
    ...G('public-partial', ['C12'],
      '覆盖分子分母可由公开扫描供，archiveState/'
        + 'lastSuccessAt 为内部采集真值',
      '后端检测中心回包'),
    ...G('public-partial', ['C17'],
      '板块/指数日公开可供，成分生效范围'
        + 'constituentFrom/To 无公开真源',
      '板块档案供给成分生效区间'),
    ...G('public-partial', ['FN081'],
      '板块清单公开可取，archiveDay 档案口径当前快照'
        + '不得冒充',
      '后端板块档案回包（archiveDay+source）'),
    ...G('public-partial', ['C18'],
      'ETF 行情公开可取，大资金金额口径/估计标记须'
        + '数据源真值',
      'ETF 份额/大资金数据源接入裁决'),
    ...G('public-partial', ['C19'],
      'publishedAt/knownAt/source 公开公告可供，'
        + 'withdrawn/conclusion 为内部判断真值',
      '新闻证据后端供给撤回标记与结论'),
    ...G('public-partial', ['C26'],
      'code/provider 公开可供，mode/impactChecked 为'
        + '采集动作真值',
      '采集/导入显式触发后后端回读'),
    ...G('public-partial', ['C04'],
      'nextTradingDay 日历公开，frozenSignal 竞价冻结'
        + '信号为内部存档',
      '后端竞价冻结信号存档回包'),
    ...G('public-partial', ['FN016', 'FN017'],
      '竞价行情公开可取，竞价日志/原分时归档为内部真值',
      '登录后端取竞价日志/复盘回包'),
    ...G('public-partial', ['REVIEW08'],
      '竞价行情公开可取，复盘池 items 口径为内部归档',
      '后端集合竞价复盘回包'),
    ...G('retired', ['FN072'], '旧共享审批已取消，保留原编号', '不执行，不计通过'),
    ...G('login-backend',
      ['FN048', 'FN049', 'FN053', 'FN067', 'FN047'],
      '锁/设备/发布请求：须本人登录会话真值，开发侧'
        + '不可自产，敏感值不入供数',
      '本人登录后宿主取声明路由回包供给'),
    ...G('login-backend', ['FN021', 'C08', 'C10'],
      '持仓/资产/模拟盘账户真值，须登录账户隔离供给',
      '本人登录后宿主供给（账户锚点只认会话）'),
    ...G('login-backend', ['FN050', 'C11'],
      '推送记录/回执真值，须真实通道配置与发送回执',
      '飞书通道配置后宿主供给 push-log 回包'),
    ...G('login-backend',
      ['FN085', 'FN079', 'FN080', 'FN076', 'C24', 'C40',
       'EV07'],
      '研究记忆/观察/档案/证据工作台后端真值',
      '登录后端取研究类路由回包'),
    ...G('login-backend',
      ['FN091', 'FN092', 'FN094', 'FN100', 'FN102', 'C30',
       'C32', 'R14'],
      '研究运行/容量/代理/日志后端状态真值',
      '后端运行状态回包'),
    ...G('login-backend', ['FN015'],
      'K线策略标记为内部策略标注真值（K线本身公开）',
      '后端 kline-marks 回包'),
    ...G('login-backend', ['FN011', 'FN018'],
      '策略统计/仪表盘后端真值（版本/样本/胜率口径）',
      '后端策略路由回包'),
    ...G('login-backend', ['C38'],
      '雷达接收/异动订阅身份与启用状态后端真值',
      '后端订阅回读供给'),
    ...G('login-backend', ['C39'],
      '投资助手历史/送达后端真值',
      '后端助手历史回包'),
    ...G('login-backend', ['FN098'],
      '学习状态/样本数后端真值',
      '后端 learn-status 回包'),
    ...G('internal-ledger',
      ['REVIEW09', 'REVIEW10', 'REVIEW11', 'REVIEW12',
       'REVIEW13'],
      '复盘分母/命中/持续性/观察计划/历史档案为内部'
        + '账本真值，公开行情不得反推',
      '内部复盘账本供给（首次确认凭据口径）'),
    ...G('internal-ledger', ['R15', 'R17', 'R18', 'R20'],
      'Radar 扫描/因子/战绩/排行内部口径与账本',
      'Radar 后端账本供给'),
    ...G('internal-ledger', ['C20', 'C21', 'C23', 'C29',
       'EV02', 'EV03'],
      '策略竞争/因子/36规则/十四条件逐条证据为内部'
        + '策略判定真值（阈值 spec 未裁决不自创）',
      '策略口径裁决后后端判定供给'),
    ...G('internal-ledger', ['EV09', 'EV10', 'EV11'],
      '学习档案/精选隔离/异动批次内部账本',
      '内部账本供给'),
    ...G('internal-ledger', ['C22', 'C31', 'C37', 'EV06'],
      '回测任务/缓存持久化/决策账本/复盘原始记录内部'
        + '真值',
      '后端任务与账本回读供给'),
    ...G('view-device', ['C33'],
      '页面/服务版本与部署提交须宿主版本真值',
      '宿主供给版本三元组'),
    ...G('view-device', ['EV14'],
      '缺项呈现五要素须页面错误上下文生产者',
      '页面视图生产者供给'),
    ...G('view-device', ['C36'],
      'theme/density 本机偏好视图真值',
      '页面本机偏好生产者供给'),
    ...G('view-device', ['R22'],
      '手机/电脑双端同日真机实测',
      '真机双端实测后供给'),
  ]));
export function classifyP1aMissing103() {
  const items = Object.values(P1A_MISSING103_CLASSIFICATION);
  const byCategory = {};
  for (const it of items)
    byCategory[it.category] = (byCategory[it.category] ?? 0) + 1;
  return { total: items.length, byCategory, items,
    retiredIds: items.filter(i => i.category === 'retired').map(i => i.id),
    publicFetchIds: items.filter(i => i.category
      === 'public-fetch').map(i => i.id),
    loginTruthIds: items.filter(i => i.category
      === 'login-backend').map(i => i.id) };
}

// ---- ② 公开可取 14 条真取数 ----
const HEADERS = { 'User-Agent': 'Mozilla/5.0',
  Referer: 'https://finance.sina.com.cn/' };
const symbolOf = code => (/^[659]/.test(code) ? 'sh'
  : /^[013]/.test(code) ? 'sz' : 'bj') + code;

async function fetchText(fetchFn, url, encoding = 'utf-8',
  init = {}) {
  const r = await fetchFn(url, { headers: HEADERS,
    signal: AbortSignal.timeout(20000), ...init });
  if (!r || r.ok !== true)
    throw new Error(`HTTP ${r?.status ?? 'no-response'} ${url}`);
  return new TextDecoder(encoding).decode(await r.arrayBuffer());
}
const fetchJson = async (fetchFn, url, init) =>
  JSON.parse(await fetchText(fetchFn, url, 'utf-8', init));

// 东财 push2ex 池（涨停/炸板/跌停）：信封过判定真源，
// 行代码六位/名称齐才收，tc 与行数不一致如实登记不截断
// 冒充全集（pagesize 200 上限内 tc>行数即不完整）。
async function fetchEmPool(fetchFn, kind, sort, tradeDay) {
  const url = 'https://push2ex.eastmoney.com/getTopic'
    + `${kind}Pool?ut=7eea3edcaed734bea9cbfc24409ed989`
    + `&dpt=wz.ztzt&Pageindex=0&pagesize=200&sort=${sort}`
    + `&date=${tradeDay.replaceAll('-', '')}`;
  const j = await fetchJson(fetchFn, url);
  if (!isObj(j) || payloadRejection(j) || !isObj(j.data)
      || !Array.isArray(j.data.pool))
    throw new Error(`eastmoney ${kind} pool 信封异常`);
  const rows = j.data.pool.filter(r => isObj(r)
    && /^\d{6}$/.test(r.c ?? '') && typeof r.n === 'string'
    && r.n.trim());
  return { rows, total: num(j.data.tc),
    complete: num(j.data.tc) === rows.length };
}
const poolItems = (rows, tradeDay, flag) => rows.map(r => ({
  code: r.c, name: r.n, day: tradeDay, [flag]: true,
  price: num(r.p) > 0 ? num(r.p) / 1000 : null,
  changePct: num(r.zdp), sector: typeof r.hybk === 'string'
    ? r.hybk : null,
  ...(num(r.lbc) !== null ? { limitUpDays: num(r.lbc) } : {}),
  source: 'eastmoney-push2ex-pool adapter-mapped' }));

// 全集广度：新浪 hs_a 名册（沪深北A股，含科创/北交）
// count 定分母逐页实扫，changepercent 分涨/跌/平；去重
// 与 count 对账且科创/北交段非零才 complete。公开网页
// 接口非官方授权，adapter-mapped 标注不冒充后端回包。
export const FULL_BREADTH_SCOPE =
  'sina hs_a全A名册扫描（含科创板/北交所）';
export async function fetchFullBreadth({ fetchFn = fetch,
  pageSize = 100, concurrency = 8 } = {}) {
  const base = 'https://vip.stock.finance.sina.com.cn/'
    + 'quotes_service/api/json_v2.php/Market_Center.';
  const count = parseSinaRosterCount(await fetchJson(fetchFn,
    `${base}getHQNodeStockCount?node=hs_a`));
  if (!count) throw new Error('sina hs_a count 形状异常');
  const pages = Math.ceil(count / pageSize);
  const byFull = new Map();
  for (let s = 1; s <= pages; s += concurrency) {
    const batch = await Promise.all(Array.from(
      { length: Math.min(concurrency, pages - s + 1) },
      async (_, i) => {
        const page = s + i;
        const parsed = parseSinaRosterPage(await fetchJson(
          fetchFn, `${base}getHQNodeData?page=${page}`
          + `&num=${pageSize}&sort=symbol&asc=1&node=hs_a`
          + '&_s_r_a=page'));
        if (!parsed.ok || parsed.invalid)
          throw new Error(`sina roster p${page} 形状异常`);
        return parsed.entries;
      }));
    for (const rows of batch)
      for (const r of rows)
        if (!byFull.has(r.fullCode)) byFull.set(r.fullCode, r);
  }
  const rows = [...byFull.values()];
  const segments = {};
  for (const r of rows)
    segments[r.segment] = (segments[r.segment] ?? 0) + 1;
  if (rows.length !== count || !segments['star-688']
      || !segments['bse-920']
      || rows.some(r => r.changePct === null))
    throw new Error(`sina 名册不完整 ${rows.length}/${count}`);
  return { count, scanned: rows.length, segments,
    upCount: rows.filter(r => r.changePct > 0).length,
    downCount: rows.filter(r => r.changePct < 0).length,
    flatCount: rows.filter(r => r.changePct === 0).length,
    complete: true, scope: FULL_BREADTH_SCOPE };
}

// REVIEW06 题材真源排查登记（2026-12-19 实测）：无可直接
//  claimedTheme 的免费授权明确真源，行业聚合不冒充。
export const REVIEW06_THEME_SOURCES = Object.freeze([
  { id: 'eastmoney-concept-clist', status: 'unavailable',
    note: 'push2概念榜m:90+t:3本机502风控，且无开放授权' },
  { id: 'eastmoney-board-changes', status: 'not-theme-typed',
    note: 'push2ex getAllBKChanges 1069板块无概念/行业'
      + '类型字段，不能区分题材不冒充' },
  { id: 'lianban-ccby', status: 'fields-verified-fetch-blocked',
    note: '2026-12-19核验：复盘页/MCP get_daily_review含'
      + '热点题材分组（题材名/涨停家数/龙头/逐股题材标'
      + '签/驱动逻辑），题材源链=开盘啦→复盘网→上一交'
      + '易日标注；须署名连板网+页面链接。但本机直连页'
      + '面0字节、MCP initialize超时，程序化取数未通；'
      + '页面文本未见CC BY 4.0声明原文（仅JSON/CSV开放'
      + '下载+MCP署名要求），授权范围待源站确认；二次'
      + '聚合不计独立源。宿主注入行经'
      + 'normalizeLianbanThemes归一后可供REVIEW06' },
  { id: 'ths-fuyao', status: 'pending-owner-key',
    note: '同花顺扶摇题材须本人Key，免费额度未公布' },
  { id: 'zt-pool-hybk', status: 'industry-only',
    note: '涨停池hybk为行业口径，现供caliber=industry'
      + ' claimedTheme=false' },
]);

// 连板网题材行归一（宿主注入面）：本机直连未通前只收
// 已取得行。输入 [{name/theme, limitUpCount/strength,
// leader?, stocks?}]，输出 REVIEW06 供数形状；署名强制
// 附带（MCP/开放下载要求署名+链接），caliber=theme
// claimedTheme=true 仅当行齐备且日期对齐；畸形/串日/
// 模拟/拒绝信封整批未判定不供，不拿行业行冒充。
export const LIANBAN_ATTRIBUTION =
  '数据来源：连板网 lianban.net（引用须附对应页面链接）';
export function normalizeLianbanThemes(rows, { day } = {}) {
  const und = note => ({ status: 'undetermined', usable: false,
    note, supply: null });
  if (!day10(day)) return und('lianban-day-invalid');
  if (!Array.isArray(rows) || !rows.length)
    return und('lianban-rows-empty');
  const themes = [], seen = new Set();
  for (const r of rows) {
    if (!isObj(r) || payloadRejection(r))
      return und('lianban-row-rejected');
    if (r.day != null && r.day !== day)
      return und('lianban-row-day-mismatch');
    const name = typeof (r.name ?? r.theme) === 'string'
      ? (r.name ?? r.theme).trim() : '';
    const strength = num(r.limitUpCount ?? r.strength
      ?? r.count);
    if (!name || seen.has(name)
      || !Number.isSafeInteger(strength) || strength < 0)
      return und('lianban-row-malformed');
    seen.add(name);
    themes.push({ name, strength,
      ...(typeof r.leader === 'string' && r.leader.trim()
        ? { leader: r.leader.trim() } : {}) });
  }
  themes.sort((a, b) => b.strength - a.strength);
  return { status: 'ok', usable: true,
    supply: { day, caliber: 'theme', claimedTheme: true,
      themes, attribution: LIANBAN_ATTRIBUTION,
      source: 'lianban.net热点题材 adapter-mapped'
        + '（题材源链开盘啦聚合，二次聚合不计独立源）' } };
}

// 真取公开供数：逐源隔离失败登记 errors，该源条目不供
// （保持 missing）；成功条目 supplyById 直供审计，
// source/scope/caliber 标注 adapter-mapped 非后端回包。
export async function fetchP1aPublicSupply({
  fetchFn = fetch, tradeDay, code = '600000',
  now = Date.now(),
} = {}) {
  if (!day10(tradeDay)) throw new Error('tradeDay 须 YYYY-MM-DD');
  if (!/^\d{6}$/.test(code ?? '')) throw new Error('code 须六位');
  const supplyById = {}, errors = [], fetched = [];
  const run = async (name, fn) => {
    try { await fn(); fetched.push(name); }
    catch (e) { errors.push({ source: name,
      error: String(e?.message ?? e) }); }
  };
  const symbol = symbolOf(code);
  let scan = null, quotes = [], zt = null;

  await run('full-roster-breadth', async () => {
    try {
      const b = await fetchFullBreadth({ fetchFn });
      supplyById.REVIEW01 = { day: tradeDay,
        upCount: b.upCount, downCount: b.downCount,
        flatCount: b.flatCount, sampleTotal: b.count,
        scope: b.scope, segments: b.segments,
        source: 'sina-hs_a-roster adapter-mapped' };
      supplyById.R04 = { batchId: `sina-hs_a-scan-${tradeDay}`,
        scanned: b.scanned, total: b.count, batchAt: now,
        scope: b.scope,
        source: 'sina-hs_a-roster adapter-mapped' };
      supplyById.C02 = { batchId: `sina-hs_a-scan-${tradeDay}`,
        upCount: b.upCount, downCount: b.downCount,
        sampleTotal: b.count, updatedAt: now, scope: b.scope,
        source: 'sina-hs_a-roster+sina-indices adapter-mapped' };
    } catch (fullErr) {
      // 全集失败才降级腾讯受限样本，scope 如实受限，
      // 裁决仍差最后一步，不冒充全市场。
      scan = await fetchTencentBoardScan({ fetchFn });
      if (!scan.complete || scan.sampleSize <= 0)
        throw fullErr;
      supplyById.REVIEW01 = { day: tradeDay,
        upCount: scan.upCount, downCount: scan.downCount,
        sampleTotal: scan.sampleSize, scope: SCAN_SCOPE,
        source: 'tencent-getBoardRankList adapter-mapped',
        fullRosterError: String(fullErr?.message ?? fullErr) };
      supplyById.R04 = { batchId: `tencent-scan-${tradeDay}`,
        scanned: scan.scanned, total: scan.total,
        batchAt: now, scope: SCAN_SCOPE,
        source: 'tencent-getBoardRankList adapter-mapped' };
      supplyById.C02 = { batchId: `tencent-scan-${tradeDay}`,
        upCount: scan.upCount, downCount: scan.downCount,
        sampleTotal: scan.sampleSize, updatedAt: now,
        scope: SCAN_SCOPE,
        source: 'tencent-scan+sina-indices adapter-mapped' };
    }
  });
  await run('sina-quotes', async () => {
    const syms = [symbol, 'sh000001', 'sz399001', 'sz399006'];
    const text = await fetchText(fetchFn,
      `https://hq.sinajs.cn/list=${syms.join(',')}`, 'gbk');
    quotes = parseSinaQuotes(text)
      .filter(q => !payloadRejection(q));
    const idx = quotes.filter(q => q.symbol !== symbol);
    const self = quotes.find(q => q.symbol === symbol);
    if (idx.length !== 3 || idx.some(q => q.date !== tradeDay
        || !(q.price > 0)))
      throw new Error('新浪指数行缺失/串日不供 C02/R05');
    if (supplyById.C02) supplyById.C02.indices = idx.map(q => ({
      code: q.code, name: q.name, value: q.price, day: q.date }));
    else delete supplyById.C02;
    if (!self || self.date !== tradeDay)
      throw new Error('新浪个股报价串日不供 R05');
    const generatedAt = Date.parse(
      `${self.date}T${self.time}+08:00`);
    if (!Number.isFinite(generatedAt))
      throw new Error('新浪报价时点不可解析');
    const staleThresholdSec = 900;
    supplyById.R05 = { generatedAt, nowAt: now,
      staleThresholdSec,
      claimedStale: (now - generatedAt) / 1000
        > staleThresholdSec,
      source: 'sina-quote-stamp adapter-mapped' };
  });
  if (supplyById.C02 && !supplyById.C02.indices)
    delete supplyById.C02;

  await run('eastmoney-zt-pool', async () => {
    zt = await fetchEmPool(fetchFn, 'ZT', 'fbt%3Aasc', tradeDay);
    if (!zt.complete)
      throw new Error(`涨停池不完整 ${zt.rows.length}/${zt.total}`);
    const items = poolItems(zt.rows, tradeDay, 'limitUp');
    supplyById.REVIEW02 = { day: tradeDay, count: items.length,
      items, total: zt.total, complete: zt.complete,
      fetchedAt: now, caliber: 'eastmoney-push2ex-ZT-pool',
      source: 'eastmoney-push2ex-ZT adapter-mapped' };
    // 连板梯队：lbc 分组，boards 降序
    const byBoards = new Map();
    for (const r of zt.rows) {
      const b = num(r.lbc);
      if (!Number.isSafeInteger(b) || b < 1) continue;
      if (!byBoards.has(b)) byBoards.set(b, []);
      byBoards.get(b).push(r.c);
    }
    supplyById.REVIEW05 = { day: tradeDay, total: zt.total,
      complete: zt.complete, fetchedAt: now,
      caliber: 'eastmoney-push2ex-ZT-lbc-grouping',
      tiers: [...byBoards.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([boards, codes]) => ({ boards,
          count: codes.length, codes })),
      source: 'eastmoney-push2ex-ZT lbc adapter-mapped' };
    // 题材主线：涨停池行业聚合，口径明示 industry 不冒充题材
    const bySector = new Map();
    for (const r of zt.rows)
      if (typeof r.hybk === 'string' && r.hybk.trim())
        bySector.set(r.hybk, (bySector.get(r.hybk) ?? 0) + 1);
    supplyById.REVIEW06 = { day: tradeDay, caliber: 'industry',
      claimedTheme: false,
      themes: [...bySector.entries()]
        .map(([name, strength]) => ({ name, strength }))
        .sort((a, b) => b.strength - a.strength),
      source: 'eastmoney-push2ex-ZT hybk聚合 adapter-mapped' };
    // 龙头榜：score=连板数（口径标注），降序、代码去重
    const seen = new Set();
    supplyById.REVIEW07 = { day: tradeDay,
      scoreCaliber: 'limitUpDays(eastmoney lbc)',
      leaders: zt.rows
        .filter(r => Number.isSafeInteger(num(r.lbc))
          && !seen.has(r.c) && seen.add(r.c))
        .map(r => ({ code: r.c, name: r.n, score: num(r.lbc),
          sector: typeof r.hybk === 'string' ? r.hybk : null }))
        .sort((a, b) => b.score - a.score),
      source: 'eastmoney-push2ex-ZT adapter-mapped' };
  });
  await run('eastmoney-zb-pool', async () => {
    const zb = await fetchEmPool(fetchFn, 'ZB', 'fbt%3Aasc',
      tradeDay);
    if (!zb.complete)
      throw new Error(`炸板池不完整 ${zb.rows.length}/${zb.total}`);
    const items = poolItems(zb.rows, tradeDay, 'broken');
    supplyById.REVIEW03 = { day: tradeDay, count: items.length,
      items, total: zb.total, complete: zb.complete,
      fetchedAt: now, caliber: 'eastmoney-push2ex-ZB-pool',
      source: 'eastmoney-push2ex-ZB adapter-mapped' };
  });
  await run('eastmoney-dt-pool', async () => {
    const dt = await fetchEmPool(fetchFn, 'DT', 'fund%3Aasc',
      tradeDay);
    if (!dt.complete)
      throw new Error(`跌停池不完整 ${dt.rows.length}/${dt.total}`);
    const items = poolItems(dt.rows, tradeDay, 'limitDown');
    supplyById.REVIEW04 = { day: tradeDay, count: items.length,
      items, total: dt.total, complete: dt.complete,
      fetchedAt: now, caliber: 'eastmoney-push2ex-DT-pool',
      source: 'eastmoney-push2ex-DT adapter-mapped' };
  });
  await run('tencent-smartbox', async () => {
    const text = await fetchText(fetchFn, smartboxUrl(code),
      'gbk');
    const items = parseSmartbox(text)
      .filter(r => !payloadRejection(r));
    if (!items.length) throw new Error('smartbox 无结果');
    supplyById.C05 = { query: code, generation: 1,
      displayedGeneration: 1,
      items: items.map(r => ({ code: r.code, name: r.name,
        symbol: r.symbol, kind: r.kind })),
      source: 'tencent-smartbox adapter-mapped' };
  });
  const sinaK = (scale, len) =>
    'https://money.finance.sina.com.cn/quotes_service/api/'
    + `json_v2.php/CN_MarketData.getKLineData?symbol=${symbol}`
    + `&scale=${scale}&ma=no&datalen=${len}`;
  await run('sina-dayk-moneyflow', async () => {
    const [dayK, mf] = await Promise.all([
      fetchJson(fetchFn, sinaK(240, 30)),
      fetchJson(fetchFn, 'https://vip.stock.finance.sina.com.cn/'
        + 'quotes_service/api/json_v2.php/'
        + `MoneyFlow.ssi_ssfx_flzjtj?daima=${symbol}`)
        .catch(() => null),
    ]);
    if (!Array.isArray(dayK) || payloadRejection(dayK)
        || !dayK.length)
      throw new Error('新浪日K信封异常');
    const bars = dayK.filter(r => isObj(r) && day10(r.day)
      && r.day <= tradeDay).map(r => ({ day: r.day,
        open: num(r.open), high: num(r.high), low: num(r.low),
        close: num(r.close), volume: num(r.volume) }));
    if (!bars.length || bars.at(-1).day !== tradeDay
        || bars.some(b => !(b.close > 0)))
      throw new Error('新浪日K末根非目标日/数值异常');
    const mfRows = Array.isArray(mf) ? mf
      : isObj(mf) && Array.isArray(mf.data) ? mf.data : [];
    supplyById.C06 = { code, day: tradeDay, bars,
      volumeKnown: bars.every(b => b.volume !== null),
      fundFlowKnown: mfRows.length > 0,
      fundFlowCaliber: mfRows.length
        ? 'sina-MoneyFlow日级厂商分档' : null,
      source: 'sina-kline adapter-mapped' };
  });
  await run('sina-minute', async () => {
    const minK = await fetchJson(fetchFn, sinaK(5, 60));
    if (!Array.isArray(minK) || payloadRejection(minK)
        || !minK.length)
      throw new Error('新浪5分钟K信封异常');
    const points = minK.filter(r => isObj(r)
      && typeof r.day === 'string'
      && r.day.startsWith(tradeDay))
      .map(r => ({ t: Date.parse(`${r.day.replace(' ', 'T')}`
          + '+08:00'),
        price: num(r.close), volume: num(r.volume) }))
      .filter(p => Number.isFinite(p.t) && p.price > 0)
      .sort((a, b) => a.t - b.t);
    if (!points.length) throw new Error('分时点无目标日行');
    supplyById.EV13 = { code, points,
      source: 'sina-5min-kline adapter-mapped' };
  });
  await run('cninfo-announcements', async () => {
    const org = symbol.startsWith('sh')
      ? `gssh0${code}` : `gssz0${code}`;
    const j = await fetchJson(fetchFn,
      'https://www.cninfo.com.cn/new/hisAnnouncement/query', {
        method: 'POST',
        headers: { ...HEADERS,
          Referer: 'https://www.cninfo.com.cn/new/index',
          'Content-Type':
            'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest' },
        body: new URLSearchParams({ pageNum: '1',
          pageSize: '5', column: symbol.startsWith('sh')
            ? 'sse' : 'szse', tabName: 'fulltext', plate: '',
          stock: `${code},${org}`, searchkey: '', secid: '',
          category: '', trade: '', seDate: '', sortName: '',
          sortType: '', isHLtitle: 'true' }) });
    if (payloadRejection(j))
      throw new Error('巨潮信封被判定真源拒绝');
    const parsed = parseCninfoAnnouncements(j);
    const row = parsed.rows.find(r => r.code === code
      && num(r.at) > 0 && r.at <= now);
    if (!row) throw new Error('巨潮无该股公告行');
    supplyById.FN084 = { code, publishedAt: row.at,
      knownAt: now,
      source: `cninfo-web 公告《${row.title}》`,
      announcementId: row.announcementId,
      supplyCaliber: 'public-announcement adapter-mapped' };
  });

  return { supplyById, errors, fetchedSources: fetched,
    suppliedIds: Object.keys(supplyById).sort(),
    tradeDay, code,
    line: `公开供数 ${Object.keys(supplyById).length} 条`
      + `（${Object.keys(supplyById).sort().join('/')}），`
      + `源失败 ${errors.length}（该条保持 missing）` };
}

// ---- ③ 116 逐号闭环裁决（12闭环机制，2026-12-19）----
// 绑定原编号不换任务：以 auditP1aRealPayloads 逐项结果 +
// 本次供数口径裁决每条是「真正完整 / 差最后一步 / 外部
// 阻断 / 未完成」，并逐条写明具体缺少什么。防假完整：
// state=ready 只表提取字段齐，仍须 ok（统一派生）+ 真实
// 已验 + 无 missing/conflicts/externalRemaining，且供数
// 口径不受限——范围受限（广度样本不含科创/北交所）、
// 行业聚合冒充题材等口径缺口一律降「差最后一步」，不因
// ready 转完整。partial 已验同列差最后一步并写缺项；
// missing 按 missing103 分类：登录/内部/真机=外部阻断
// （单独记录不伪造、不阻塞其他条），公开部分=未完成。
// 本裁决只关 116 内部闭环：116 与 326 交集 0，326 剩余
// 不在此改；acceptance 恒 not-formally-accepted、正式
// 签收新增恒 0，转完整 ≠ 正式签收。
export const P1A_PUBLIC14_IDS = Object.freeze(
  classifyP1aMissing103().publicFetchIds.slice().sort());

// 供数口径阻断项：从本次 supply 字段实读，不按编号特判
// 放行；无 supply（后端回包供数）时无此阻断。
function caliberBlockers(id, supply) {
  if (!isObj(supply)) return [];
  const out = [];
  if (typeof supply.scope === 'string'
      && /不含|非全市场|样本/.test(supply.scope))
    out.push(`广度范围受限（${supply.scope}），`
      + '全市场口径待名册全集扫描裁决');
  if (supply.caliber === 'industry'
      && supply.claimedTheme !== true)
    out.push('行业聚合口径≠题材主线，题材真源未供'
      + '（claimedTheme=false 如实）');
  return out;
}

export function adjudicateP1a116Closure(audit, supplyById = {}) {
  const items = Array.isArray(audit?.items) ? audit.items : [];
  const supply = isObj(supplyById) ? supplyById : {};
  const verdicts = items.map((it) => {
    const cls = P1A_MISSING103_CLASSIFICATION[it.id] ?? null;
    const blockers = caliberBlockers(it.id, supply[it.id]);
    const ext = it.externalRemaining
      ? [].concat(it.externalRemaining).join('、') : '';
    let verdict, lacking;
    if (it.id === 'FN072') {
      verdict = 'retired';
      lacking = '旧共享审批已取消，不执行，不计通过';
    } else if (it.state === 'ready' && it.ok === true
        && it.realPayloadVerified === true
        && !(it.missing?.length) && !(it.conflicts?.length)
        && !ext && !blockers.length) {
      verdict = 'complete';
      lacking = '';
    } else if (it.realPayloadVerified === true
        && ['ready', 'partial'].includes(it.state)) {
      verdict = 'last-step';
      lacking = [...blockers,
        ...(it.missing?.length
          ? [`缺字段 ${it.missing.join('、')}`] : []),
        ...(it.conflicts?.length
          ? [`冲突 ${it.conflicts.join('、')}`] : []),
        ...(ext ? [`外部剩余 ${ext}`] : []),
        ...(!blockers.length && !it.missing?.length
            && !it.conflicts?.length && !ext
          ? [it.extractorKind === 'spec423'
              ? '规格提取封顶 partial，须后端回包/中央裁决'
                + `（供数需求 ${it.supplyNeed}）`
              : `供数需求 ${it.supplyNeed} 待闭环确认`]
          : []),
      ].join('；');
    } else if (cls && ['login-backend', 'internal-ledger',
        'view-device'].includes(cls.category)) {
      verdict = 'external-blocked';
      lacking = `${cls.need}；解除：${cls.unlock}`;
    } else {
      verdict = 'incomplete';
      lacking = cls ? `${cls.need}；解除：${cls.unlock}`
        : `状态 ${it.state}，供数需求 ${it.supplyNeed}`
          + (it.missing?.length
            ? `，缺字段 ${it.missing.join('、')}` : '')
          + (it.conflicts?.length
            ? `，冲突 ${it.conflicts.join('、')}` : '');
    }
    return { id: it.id, state: it.state, verdict, lacking,
      realPayloadVerified: it.realPayloadVerified === true,
      category: cls?.category ?? null };
  });
  const byVerdict = {};
  for (const v of verdicts)
    byVerdict[v.verdict] = (byVerdict[v.verdict] ?? 0) + 1;
  const pick = k => verdicts.filter(v => v.verdict === k);
  return { total: verdicts.length, verdicts, byVerdict,
    retiredIds: pick('retired').map(v => v.id),
    completeIds: pick('complete').map(v => v.id),
    lastStep: pick('last-step')
      .map(v => ({ id: v.id, lacking: v.lacking })),
    externalBlockedIds: pick('external-blocked').map(v => v.id),
    incompleteIds: pick('incomplete').map(v => v.id),
    acceptance: 'not-formally-accepted',
    formallyAcceptedNew: 0, signoffDelta: 0,
    line: `116逐号闭环裁决：真正完整 ${byVerdict.complete ?? 0}`
      + `（${pick('complete').map(v => v.id).join('、') || '无'}）`
      + `，差最后一步 ${byVerdict['last-step'] ?? 0}`
      + `，外部阻断 ${byVerdict['external-blocked'] ?? 0}`
      + `，已取消 ${byVerdict.retired ?? 0}，未完成 ${byVerdict.incomplete ?? 0}`
      + '；116与326交集0，326剩余不在此改，正式签收新增0' };
}
