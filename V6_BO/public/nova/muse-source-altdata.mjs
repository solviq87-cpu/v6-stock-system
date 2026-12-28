// 另类数据证据层 (wave4, 2026-12-19). 隔离适配, 未接正式入口.
// 铁律: 另类数据只能作策略证据(关注度/事件/景气/物理活动),
// 永远不能冒充行情: 不产出价格/涨跌幅/涨速/主力/成交量/五档,
// 不得填补主力涨速异动缺口, 不得单独触发信号. 热榜里的价格字段一律剥离,
// 行情仍回腾讯/新浪等行情源核对. 指数分(百度/微信/抖音)不是次数,
// 估算销量/App下载不是实际值, 必须带 methodology 且标 estimate.
// 只自动抓取官方免费且授权明确的源(GDELT/Open-Meteo非商用/
// Copernicus目录/GitHub公开/AISStream需本人Key/NASA FIRMS需本人Key);
// 雪球/同花顺热榜/东财人气榜/百度指数等无官方公开API, 只接受人工
// 导入行并归一, 本模块不抓取、不带Cookie、不绕限制.
import { payloadRejection } from './muse-wiring-state.mjs';
export const ALTDATA_KIND = 'alternative-evidence-not-market-data';
export const ALT_SOURCES = Object.freeze({
  gdelt: { cat: 'sentiment-news', access: 'official-free', quota: 'DOC2.0约1次/5秒,15分钟更新', role: '全球新闻量/语调事件证据' },
  'open-meteo': { cat: 'weather', access: 'official-free-noncommercial', quota: '无Key,600/分 5000/时 10000/日,仅非商用CC-BY', role: '农业/电力/出行天气证据' },
  'copernicus-stac': { cat: 'satellite', access: 'official-free', quota: '目录检索免Key;下载需免费账号,通用配额约12TB/30天', role: 'Sentinel场景目录,物理活动待自研解译' },
  aisstream: { cat: 'shipping-ais', access: 'official-free-key', quota: '免费Key,3连接/账号,MMSI过滤200/订阅,无历史', role: '港口/航线船舶活动证据' },
  'nasa-firms': { cat: 'satellite-fire', access: 'official-free-key', quota: '免费MAP_KEY;24h/48h/7d文件可免Key', role: '火点/工业热异常事件证据' },
  github: { cat: 'developer-activity', access: 'official-free', quota: '未认证60/时,认证5000/时', role: '开源项目活跃度证据' },
  'xueqiu-hot': { cat: 'stock-attention', access: 'manual-import-only', quota: '无官方公开API,内部接口需Cookie,不抓取', role: '雪球热股/关注榜排名(关注度)' },
  'ths-hot': { cat: 'stock-attention', access: 'manual-import-only', quota: '无官方公开热榜API文档,不抓取', role: '同花顺热榜前100排名(关注度)' },
  'em-popularity': { cat: 'stock-attention', access: 'manual-import-only', quota: '无官方公开人气榜API文档,不抓取', role: '东财人气榜排名(关注度)' },
  'baidu-index': { cat: 'search-index', access: 'manual-import-only', quota: '无官方公开API,登录手工查,单次对比≤5词', role: '搜索指数分(非次数)' },
  'wechat-index': { cat: 'search-index', access: 'manual-import-only', quota: '无API,微信内手工查', role: '微信指数分(非次数)' },
  'douyin-index': { cat: 'search-index', access: 'manual-import-only', quota: '巨量算数登录手工查,无免费批量API', role: '抖音搜索/综合指数分(非次数)' },
  weibo: { cat: 'sentiment-social', access: 'manual-import-only', quota: '开放平台单授权用户100次/日且禁服务器存数据;商业API付费', role: '热搜话题(手工)' },
  'cnipa-patent': { cat: 'patent', access: 'manual-import-only', quota: '知识产权数据资源公共服务系统注册使用,无公开额度文档', role: '专利申请/授权事件' },
  'business-registry': { cat: 'registry', access: 'paid-or-manual', quota: '企查查/天眼查API按量付费;公示系统手工查', role: '工商变更/股东/司法风险' },
  recruitment: { cat: 'recruitment', access: 'no-official-api', quota: 'BOSS/智联/猎聘无读职位官方API,不抓取', role: '招聘扩张(仅人工/付费合规源)' },
  ecommerce: { cat: 'ecommerce-sales', access: 'no-official-api', quota: '淘宝/京东开放平台仅自有店铺,无竞品销量API', role: '销量仅估算,须标estimate' },
  scfi: { cat: 'shipping-index', access: 'manual-import-only', quota: '上海航交所周度公开SCFI/CCFI,无API文档', role: '集装箱运价景气(周频)' },
  'nbs-pmi': { cat: 'macro', access: 'manual-import-only', quota: '统计局月末9:30发布,无文档化公开API', role: 'PMI及分项景气(月频)' },
  'auto-sales': { cat: 'industry-sales', access: 'manual-import-only', quota: '中汽协/乘联会月度公开,口径不同须标注', role: '汽车产销/零售(月频)' },
  qimai: { cat: 'app-rank', access: 'manual-import-only', quota: '部分榜单免登录看,下载/收入为估算,API付费询价', role: 'App排名(估算下载禁当实际)' },
});
const MARKET_FIELDS = ['price', 'lastPrice', 'changePct', 'pctChange', 'speed', 'riseSpeed',
  'mainFlow', 'mainNetInflow', 'volume', 'amount', 'bid', 'ask', 'turnover'];
const ts = v => (typeof v === 'number' && Number.isFinite(v)) ? v
  : (typeof v === 'string' && v.trim() ? Date.parse(v) : NaN);
export function guardAltEvidence(row, opts = {}) {
  // batch96: opts=null 解构抛错;source='constructor' 原型链
  // 取到继承函数冒充已 vet 源 usable=true。
  const { decisionTs = Date.now() } =
    opts && typeof opts === 'object' ? opts : {};
  const und = note => ({ status: 'undetermined', usable: false, kind: ALTDATA_KIND, note, row: null });
  if (!row || typeof row !== 'object' || Array.isArray(row)) return und('alt-row-not-object');
  if (payloadRejection(row)) return und('alt-payload-rejected');
  const src = typeof row.source === 'string' &&
    Object.hasOwn(ALT_SOURCES, row.source) ? ALT_SOURCES[row.source] : null;
  if (!src) return und('alt-source-unknown-or-unvetted');
  for (const f of MARKET_FIELDS)
    if (row[f] != null) return { status: 'invalid', usable: false, kind: ALTDATA_KIND,
      note: `altdata-must-not-carry-market-field:${f}`, row: null };
  if (row.claimsSignal === true || row.triggersSignal === true)
    return { status: 'invalid', usable: false, kind: ALTDATA_KIND,
      note: 'altdata-alone-must-not-trigger-signal', row: null };
  if (!row.entity || typeof row.entity !== 'string' ||
      row.entity.length > 128) return und('entity-missing');
  if (row.value != null && !(typeof row.value === 'number' &&
      Number.isFinite(row.value))) return und('value-not-finite-number');
  if (!['rank', 'index-score', 'count-actual', 'count-estimate', 'event', 'physical-observation'].includes(row.valueKind))
    return und('value-kind-missing-or-unknown');
  if (row.valueKind === 'count-estimate' && !row.methodology) return und('estimate-methodology-missing');
  if (row.valueKind === 'index-score' && row.presentedAsCount === true)
    return { status: 'invalid', usable: false, kind: ALTDATA_KIND, note: 'index-score-is-not-a-count', row: null };
  const observedTs = ts(row.observedTs), availableTs = ts(row.availableTs), decision = ts(decisionTs);
  const tsInRange = v => v > 0 && v <= 4102444800000;
  if ([observedTs, availableTs, decision].some(v =>
      Number.isFinite(v) && !tsInRange(v))) return und('ts-out-of-range');
  if (!Number.isFinite(observedTs)) return und('observed-ts-missing');
  if (!Number.isFinite(availableTs)) return und('available-ts-missing');
  if (availableTs < observedTs) return und('available-before-observed');
  if (!Number.isFinite(decision)) return und('decision-ts-invalid');
  if (decision < availableTs) return und('not-yet-available-future-function-guard');
  return { status: 'ok', usable: true, kind: ALTDATA_KIND, source: row.source,
    category: src.cat, access: src.access, role: src.role,
    evidenceOnly: true, marketData: false, row };
}
// 热榜人工导入归一: 只留排名/代码/名称/热度分/排名变化, 剥离价格涨跌.
export function normalizeHotRank(rows, source, opts = {}) {
  // batch96: opts=null 解构抛错;天文量行/排名、对象 name、
  // 重复代码此前整表 ok 回显。
  const { observedTs, availableTs } =
    opts && typeof opts === 'object' ? opts : {};
  if (!['xueqiu-hot', 'ths-hot', 'em-popularity'].includes(source))
    return { status: 'invalid', note: 'not-a-hot-rank-source', rows: [] };
  if (!Array.isArray(rows) || rows.length > 1000)
    return { status: 'invalid', note: 'rows-not-array-or-oversize', rows: [] };
  if (payloadRejection(rows)) return { status: 'invalid', note: 'payload-rejected', rows: [] };
  const out = [], seenCode = new Set();
  let dropped = 0;
  for (const r of rows) {
    const rawCode = r?.code ?? r?.symbol;
    const code = typeof rawCode === 'string'
      ? rawCode.replace(/^(SH|SZ|BJ)/i, '') : '';
    const rank = Number(r?.rank ?? r?.order);
    if (!/^\d{6}$/.test(code) || !Number.isInteger(rank) ||
        rank < 1 || rank > 1000 || seenCode.has(code)) { dropped++; continue; }
    seenCode.add(code);
    const bounded = v => { const n = Number(v);
      return v != null && v !== '' && Number.isFinite(n) &&
        Math.abs(n) <= 1e12 ? n : null; };
    out.push({ source, entity: code,
      name: typeof r.name === 'string' && r.name.length <= 64 ? r.name : null,
      valueKind: 'rank', rank,
      heatScore: bounded(r.heat ?? r.rate),
      rankChange: bounded(r.rankChange ?? r.hot_rank_chg),
      observedTs, availableTs, kind: ALTDATA_KIND, marketData: false });
  }
  out.sort((a, b) => a.rank - b.rank);
  return { status: 'ok', source, kind: ALTDATA_KIND, marketData: false,
    dropped,
    note: 'attention-rank-only-verify-quote-on-market-source', rows: out };
}
export function buildGdeltUrl(query, opts = {}) {
  // batch96: opts=null 抛错、maxRecords=NaN 拼 maxrecords=NaN、
  // 巨型 query 拼超长 URL。
  const { maxRecords = 50 } = opts && typeof opts === 'object' ? opts : {};
  if (!query || typeof query !== 'string' || query.length > 500)
    throw new Error('gdelt-query-required');
  const n = Number.isInteger(maxRecords)
    ? Math.min(Math.max(maxRecords, 1), 250) : 50;
  const p = new URLSearchParams({ query, mode: 'artlist', format: 'json',
    maxrecords: String(n), sort: 'datedesc' });
  return `https://api.gdeltproject.org/api/v2/doc/doc?${p}`;
}
export function buildOpenMeteoUrl(input = {}) {
  // batch96: input=null 抛错;lat/lon 越界、hourly 对象此前拼 URL。
  const { latitude, longitude, hourly = 'temperature_2m,precipitation' } =
    input && typeof input === 'object' ? input : {};
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      typeof hourly !== 'string' || !/^[a-z0-9_,]+$/i.test(hourly) ||
      hourly.length > 200) throw new Error('lat-lon-required');
  const p = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude),
    hourly, timezone: 'Asia/Shanghai' });
  return `https://api.open-meteo.com/v1/forecast?${p}`;
}
export function buildCopernicusStacSearch(input = {}) {
  // batch96: input=null 抛错;bbox 越界/倒置、collections 畸形、
  // limit=NaN 此前照单组装请求体。
  const { bbox, datetime, collections = ['sentinel-2-l2a'], limit = 10 } =
    input && typeof input === 'object' ? input : {};
  if (!Array.isArray(bbox) || bbox.length !== 4 ||
      bbox.some(v => !Number.isFinite(v)) ||
      bbox[0] < -180 || bbox[2] > 180 || bbox[1] < -90 || bbox[3] > 90 ||
      bbox[0] >= bbox[2] || bbox[1] >= bbox[3] ||
      !Array.isArray(collections) || !collections.length ||
      collections.length > 10 ||
      collections.some(c => typeof c !== 'string' || c.length > 64) ||
      (datetime != null && (typeof datetime !== 'string' ||
        datetime.length > 64)))
    throw new Error('bbox-4-numbers-required');
  return { url: 'https://catalogue.dataspace.copernicus.eu/stac/search',
    body: { collections, bbox, datetime: datetime ?? null,
      limit: Number.isInteger(limit)
        ? Math.min(Math.max(limit, 1), 100) : 10 } };
}
// AISStream 订阅载荷: Key 由调用方本人申请后传入, 本模块不保存不打印.
export function buildAisSubscription(input = {}) {
  // batch96: input=null 抛错;mmsi 非数组读 length 抛错、
  // boundingBoxes 天文量/畸形坐标照单组装。
  const { apiKey, boundingBoxes, mmsi = [] } =
    input && typeof input === 'object' ? input : {};
  if (!apiKey || typeof apiKey !== 'string' || apiKey.length > 256)
    throw new Error('aisstream-owner-key-required');
  if (!Array.isArray(boundingBoxes) || !boundingBoxes.length ||
      boundingBoxes.length > 10 ||
      boundingBoxes.some(b => !Array.isArray(b) || b.length !== 2 ||
        b.some(p => !Array.isArray(p) || p.length !== 2 ||
          p.some(v => !Number.isFinite(v) || Math.abs(v) > 180))))
    throw new Error('bounding-boxes-required');
  if (!Array.isArray(mmsi) || mmsi.length > 200 ||
      mmsi.some(v => !/^\d{9}$/.test(String(v))))
    throw new Error('aisstream-mmsi-filter-max-200');
  return { APIKey: apiKey, BoundingBoxes: boundingBoxes,
    FiltersShipMMSI: mmsi.map(String), FilterMessageTypes: ['PositionReport', 'ShipStaticData'] };
}
export function createQuotaGuard(opts = {}) {
  // batch96: opts=null 抛错;负间隔/零日上限、now=NaN
  // toISOString 抛错,限频形同虚设或崩调用方。
  const input = opts && typeof opts === 'object' ? opts : {};
  const minIntervalMs = Number.isFinite(input.minIntervalMs) &&
    input.minIntervalMs >= 0
    ? Math.min(input.minIntervalMs, 3600000) : 5000;
  const dailyCap = Number.isSafeInteger(input.dailyCap) &&
    input.dailyCap > 0 ? Math.min(input.dailyCap, 100000) : 1000;
  let last = -Infinity, day = '', count = 0;
  return { tryAcquire(now = Date.now()) {
    if (!Number.isFinite(now) || now <= 0 ||
        now > 4102444800000) return { ok: false, note: 'invalid-now' };
    const d = new Date(now).toISOString().slice(0, 10);
    if (d !== day) { day = d; count = 0; }
    if (now - last < minIntervalMs) return { ok: false, note: 'min-interval' };
    if (count >= dailyCap) return { ok: false, note: 'daily-cap' };
    last = now; count += 1; return { ok: true, count, dailyCap };
  } };
}
const ALLOWED_HOSTS = new Set(['api.gdeltproject.org', 'api.open-meteo.com',
  'catalogue.dataspace.copernicus.eu', 'api.github.com']);
export async function fetchAltOfficial(url, opts = {}) {
  // batch96: opts=null 抛错;http 明文/带凭据 URL、畸形 quota/
  // fetchImpl、res=null 此前抛错或降级请求。
  const { fetchImpl = globalThis.fetch, quota } =
    opts && typeof opts === 'object' ? opts : {};
  let parsed;
  try { parsed = new URL(url); } catch {
    throw new Error('alt-url-invalid');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
      !ALLOWED_HOSTS.has(parsed.hostname))
    throw new Error(`alt-host-not-allowlisted:${parsed.hostname}`);
  if (typeof fetchImpl !== 'function')
    return { status: 'undetermined', note: 'fetch-impl-missing', data: null };
  if (quota) {
    let acquired = false;
    try { acquired = quota.tryAcquire?.().ok === true; } catch { acquired = false; }
    if (!acquired)
      return { status: 'undetermined', note: 'quota-guard', data: null };
  }
  const res = await fetchImpl(url, { headers: { accept: 'application/json' },
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
      ? AbortSignal.timeout(15000) : undefined });
  if (!res || res.ok !== true)
    return { status: 'undetermined', note: `http-${res?.status ?? 'none'}`, data: null };
  const data = await res.json();
  if (payloadRejection(data)) return { status: 'undetermined', note: 'payload-rejected', data: null };
  return { status: 'ok', kind: ALTDATA_KIND, marketData: false, data };
}
