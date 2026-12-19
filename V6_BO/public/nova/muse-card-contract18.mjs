// 40卡组：18卡待补契约逐卡契约+供数+页面证据（2026-12-19）
// 18卡=C04/C10/C14/C19/C20/C21/C22/C26/C27/C28/C29/C30/C31/
// C32/C34/C35/C36/C39（note-only 12 + 无证据 6，C36 本地卡）。
// 契约由各卡 criteria/note 原文派生：字段/类型/权限/供数来源
// （public 公开真实 / backend 登录后端真值 / local 本机 /
// explicit-write 显式写不自动执行）。契约存在≠供数已到：
// validator 逐字段 valued/missing/invalid/undecided，拒绝信封
// 经判定真源 payloadRejection 整路由不计；敏感字段只记名不回显
// 值；写路由永不由本模块触发。responseVerified 恒 false，
// 不计签收、不冒充真实回包。C06 差3项裁决见 closeC06Gaps。
import { payloadRejection } from './muse-wiring-state.mjs';

const F = (route, field, type, permission, source, extra = {}) =>
  Object.freeze({ route, field, type, permission, source, ...extra });
const B = 'backend', P = 'public', L = 'local', W = 'explicit-write';

export const CARD18_IDS = Object.freeze(['C04', 'C10', 'C14', 'C19',
  'C20', 'C21', 'C22', 'C26', 'C27', 'C28', 'C29', 'C30', 'C31',
  'C32', 'C34', 'C35', 'C36', 'C39']);

export const CARD18_CONTRACTS = Object.freeze({
  C04: [F('/api/auction-log', 'items', 'array', 'E', B),
    F('/api/auction-review', 'code', 'symbol', 'E', B),
    F('/api/auction-review', 'date', 'date', 'E', B),
    F('/api/auction-review', 'signal', 'object|null', 'E', B),
    F('/api/auction-review', 'outcome', 'object|null', 'E', B),
    F('/api/review-detail', 'missingReason', 'string|null', 'E', B)],
  C10: [F('/api/paper', 'sim', 'object|null', 'E', B),
    F('/api/paper', 'paper.pool', 'object', 'E', B),
    F('/api/paper', 'paper.pre', 'object', 'E', B),
    F('/api/paper/ledger', 'items', 'array', 'E', B),
    F('/api/paper/execution-score', 'score', 'number|null', 'E', B),
    F('/api/paper/execution-report', 'recordedAt', 'timestamp|null', 'E', B)],
  C14: [F('/api/lock/change', 'ok', 'boolean', 'E', W),
    F('/api/lock/change', 'purpose', 'string', 'E', W),
    F('/api/lock/forgot', 'ticket', 'string', 'E', W, { sensitive: true }),
    F('/api/lock/otp-delivery', 'deliveryStatus', 'string', 'E', W),
    F('/api/lock/verify-code', 'verified', 'boolean', 'E', W),
    F('/api/lock/verify-code', 'otpToken', 'string', 'E', W,
      { sensitive: true })],
  C19: [F('/api/research/news-evidence', 'symbol', 'symbol', 'E', B),
    F('/api/research/news-evidence', 'asOf', 'timestamp', 'E', B),
    F('/api/research/news-evidence', 'items', 'array', 'E', B),
    F('/api/research/news-evidence', 'retrievalCoverage', 'object', 'E', B),
    F('/api/stock-news-risk', 'publishedAt', 'timestamp|null', 'E', P),
    F('/api/stock-news-risk', 'knownAt', 'timestamp|null', 'E', P),
    F('/api/stock-news-risk', 'riskLevel', 'string|null', 'E', B)],
  C20: [F('/api/strategy/dashboard', 'strategies', 'array', 'E', B),
    F('/api/strategy/dashboard', 'sampleSize', 'integer', 'E', B),
    F('/api/reference-strategy-stats', 'version', 'string', 'E', B),
    F('/api/reference-strategy-stats', 'calibrated', 'boolean', 'E', B),
    F('/api/reference-strategy-research', 'status', 'string', 'E', W)],
  C21: [F('/api/research/agent-status', 'model', 'string|null', 'E', B),
    F('/api/research/agent-status', 'configured', 'boolean', 'E', B),
    F('/api/research/public-factors', 'factors', 'array', 'E', W),
    F('/api/research/public-factors', 'missingFactors', 'array', 'E', B),
    F('/api/research/learning-runtime', 'oosValidated', 'boolean', 'E', B)],
  C22: [F('/api/backtest', 'taskId', 'string', 'E', W),
    F('/api/backtest', 'status', 'string', 'E', B),
    F('/api/backtest/result', 'pending', 'boolean', 'E', B),
    F('/api/backtest/result', 'empty', 'boolean', 'E', B),
    F('/api/backtest/result', 'error', 'string|null', 'E', B),
    F('/api/backtest/result', 'recordedAt', 'timestamp|null', 'E', B),
    F('/api/research/paper-account', 'accountId', 'string', 'E', B)],
  C26: [F('/api/research/stock-observation-status', 'code', 'symbol', 'E', B),
    F('/api/research/stock-observation-status', 'provider', 'string', 'E', B),
    F('/api/research/stock-observation-status', 'hasArchive', 'boolean', 'E', B),
    F('/api/research/stock-observations', 'items', 'array', 'E', B),
    F('/api/research/stock-memory', 'updatedAt', 'timestamp|null', 'E', B),
    F('/api/research/observe-stock', 'accepted', 'boolean', 'E', W),
    F('/api/research/public-sectors', 'items', 'array', 'E', B),
    F('/api/research/sector-capture-relations', 'relations', 'array', 'E', B),
    F('/api/research/eastmoney-breadth', 'upCount', 'integer|null', 'E', P),
    F('/api/research/eastmoney-breadth', 'downCount', 'integer|null', 'E', P),
    F('/api/research/decision-pipeline', 'status', 'string', 'E', B),
    F('/api/research/import-workbook', 'imported', 'integer', 'E', W)],
  C27: [F('/api/research/order-account', 'action', 'string', 'E', B),
    F('/api/research/order-account', 'accountKind', 'string', 'E', B),
    F('/api/research/order-account', 'items', 'array', 'E', B),
    F('/api/paper/ledger', 'items', 'array', 'E', B)],
  C28: [F('/api/research/order-account', 'action', 'string', 'E', B),
    F('/api/research/order-account', 'riskEvidenceStatus', 'string', 'E', B),
    F('/api/research/order-account', 'previewId', 'string|null', 'E', B),
    F('/api/research/order-account', 'batchVersion', 'string|null', 'E', B)],
  C29: [F('/api/research/strategy36', 'catalog', 'array', 'E', B),
    F('/api/research/strategy36/observe', 'evaluatedAt', 'timestamp|null', 'E', W),
    F('/api/research/strategy36/observe', 'hitCount', 'integer|null', 'E', W)],
  C30: [F('/api/research/adaptive-latest', 'stale', 'boolean', 'E', B),
    F('/api/research/adaptive-latest', 'updatedAt', 'timestamp|null', 'E', B),
    F('/api/research/adaptive-market', 'regime', 'string|null', 'E', B),
    F('/api/research/complete-run', 'taskId', 'string|null', 'E', W),
    F('/api/research/complete-run', 'progress', 'number|null', 'E', B),
    F('/api/research/complete-run', 'finishedAt', 'timestamp|null', 'E', B)],
  C31: [F('/api/research/cache-scan', 'scanned', 'integer', 'E', B),
    F('/api/research/cache-scan', 'skipped', 'integer', 'E', B),
    F('/api/research/cache-ledger', 'items', 'array', 'E', B),
    F('/api/research/disk-save', 'verifiedLive', 'boolean', 'E', W),
    F('/api/research/disk-scan', 'scanned', 'integer', 'E', B),
    F('/api/research/disk-ledger', 'items', 'array', 'E', B),
    F('/api/research/history-refresh', 'status', 'string', 'E', W),
    F('/api/research/cache-scan', 'codes', 'array', 'E', B),
    F('/api/research/cache-scan', 'limit', 'integer', 'E', B)],
  C32: [F('/api/research/learning-runtime', 'capacity', 'object', 'E', B),
    F('/api/research/learning-runtime', 'lastSuccessAt', 'timestamp|null', 'E', B),
    F('/api/research/agent-status', 'model', 'string|null', 'E', B),
    F('/api/research/capabilities', 'items', 'array', 'E', B)],
  C34: [F('/api/source', 'authorized', 'boolean', 'E', B),
    F('/api/source', 'restricted', 'boolean', 'E', B),
    F('/api/source-all', 'files', 'array', 'E', B)],
  C35: [F('/api/release/requests', 'items', 'array', 'E', B),
    F('/api/release/requests', 'queueState', 'string', 'E', B),
    F('/api/release/command', 'authorized', 'boolean', 'E', W),
    F('/api/release/update', 'authorized', 'boolean', 'E', W),
    F('/api/release/publish', 'authorized', 'boolean', 'E', W)],
  C36: [F('local', 'theme', 'string', 'local', L),
    F('local', 'syncClaim', 'boolean', 'local', L)],
  C39: [F('/api/investment-assistant', 'preferences', 'object', 'E', B),
    F('/api/investment-assistant', 'deliveryReadiness', 'object', 'E', B),
    F('/api/investment-assistant', 'runtime', 'object', 'E', B),
    F('/api/investment-assistant/history', 'historyCoverage', 'object', 'E', B),
    F('/api/investment-assistant/history', 'items', 'array', 'E', B)],
});

const get = (obj, path) => path.split('.').reduce(
  (o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);

function typeOk(type, v) {
  // batch96: 2026-02-30 不存在日、天文未来 timestamp、负计数、
  // 巨型字符串/数组/对象此前均判 valued。
  if (v === null) return type.includes('null');
  switch (type.replace('|null', '')) {
    case 'array': return Array.isArray(v) && v.length <= 10000;
    case 'object': return typeof v === 'object' && !Array.isArray(v) &&
      Object.keys(v).length <= 256;
    case 'boolean': return typeof v === 'boolean';
    case 'integer': return Number.isSafeInteger(v) && v >= 0 && v <= 1e9;
    case 'number': return Number.isFinite(v) && Math.abs(v) <= 1e15;
    case 'timestamp': return Number.isFinite(v) && v > 0 && v <= 4102444800000;
    case 'date': return typeof v === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
    case 'symbol': return typeof v === 'string' && /^\d{6}$/.test(v);
    default: return typeof v === 'string' && v.length > 0 &&
      v.length <= 512;
  }
}

// 逐卡契约校验：只报字段名/状态/来源，不回显任何载荷值。
export function validateCard18(cardId, payloadByRoute = {}) {
  const id = typeof cardId === 'string'
    ? cardId.trim().toUpperCase() : cardId;
  const contract = CARD18_CONTRACTS[id];
  if (!contract) return { cardId: id, status: 'not-in-scope',
    fields: [], valued: 0, total: 0, responseVerified: false };
  const payloads = payloadByRoute && typeof payloadByRoute === 'object'
    && !Array.isArray(payloadByRoute) ? payloadByRoute : {};
  const fields = contract.map((f) => {
    const payload = payloads[f.route];
    let state;
    if (payload === undefined) state = 'missing';
    else if (payloadRejection(payload)) state = 'rejected';
    else {
      const v = get(payload, f.field);
      if (v === undefined) state = 'missing';
      else if (!typeOk(f.type, v)) state = 'invalid';
      else state = v === null ? 'undecided' : 'valued';
    }
    return { route: f.route, field: f.field, type: f.type,
      source: f.source, sensitive: !!f.sensitive, state };
  });
  const valued = fields.filter((f) => f.state === 'valued').length;
  return { cardId: id, status: valued === fields.length
      ? 'contract-valued-offline' : 'contract-open',
    fields, valued, total: fields.length,
    missing: fields.filter((f) => f.state === 'missing')
      .map((f) => `${f.route} ${f.field}(${f.source})`),
    invalid: fields.filter((f) => f.state === 'invalid'
      || f.state === 'rejected')
      .map((f) => `${f.route} ${f.field}(${f.state})`),
    undecided: fields.filter((f) => f.state === 'undecided')
      .map((f) => `${f.route} ${f.field}`),
    responseVerified: false, acceptance: 'not-accepted' };
}

export function validateAllCard18(payloadByRoute = {}) {
  const perCard = CARD18_IDS.map((id) =>
    validateCard18(id, payloadByRoute));
  return { perCard,
    valued: perCard.reduce((n, c) => n + c.valued, 0),
    total: perCard.reduce((n, c) => n + c.total, 0),
    responseVerified: false };
}

// 公开/本机供数（纯函数，输入须为真实取数结果）：
// C36 本机主题（storage 注入，syncClaim 恒 false 不声称云同步）；
// C19 公告 publishedAt/knownAt（巨潮真实公告行，riskLevel 后端
// 判定不自产）；C26 广度 up/down（真实扫描计数，范围由调用方
// 标注）。其余字段 backend/explicit-write 不供、不伪造。
export function supplyCard18Public(input = {}) {
  // batch96: input=null 解构抛错;公告时点负/天文未来、广度
  // 天文计数此前照单供数。
  const { storage = null, announcement = null, breadth = null } =
    input && typeof input === 'object' ? input : {};
  const out = {};
  let theme = null;
  try { theme = storage?.getItem?.('fayo.muse.theme') ?? null; }
  catch { theme = null; }
  out.local = { theme: theme === 'light' || theme === 'dark'
    ? theme : 'dark', syncClaim: false };
  const tsOk = v => Number.isFinite(v) && v > 0 &&
    v <= 4102444800000;
  if (announcement && tsOk(announcement.publishedAt)
    && tsOk(announcement.knownAt)
    && announcement.publishedAt <= announcement.knownAt) {
    out['/api/stock-news-risk'] = {
      publishedAt: announcement.publishedAt,
      knownAt: announcement.knownAt, riskLevel: null };
  }
  if (breadth && Number.isSafeInteger(breadth.upCount)
    && Number.isSafeInteger(breadth.downCount)
    && breadth.upCount >= 0 && breadth.downCount >= 0 &&
    breadth.upCount <= 10000 && breadth.downCount <= 10000) {
    out['/api/research/eastmoney-breadth'] = {
      upCount: breadth.upCount, downCount: breadth.downCount };
  }
  return out;
}

// 页面证据一行：契约字段已见/缺失逐项（来源标注），不回显值。
export function formatCard18Evidence(v) {
  // batch96: 畸形 v 缺数组字段解构抛错崩页面证据行。
  if (!v || typeof v !== 'object' || v.status === 'not-in-scope' ||
      !Number.isSafeInteger(v.valued) || !Number.isSafeInteger(v.total))
    return '';
  const arr = x => Array.isArray(x)
    ? x.filter(s => typeof s === 'string').slice(0, 64) : [];
  const parts = [`18卡契约 ${String(v.cardId).slice(0, 16)} 已见 ${v.valued}/${v.total}`];
  if (arr(v.missing).length) parts.push(`缺 ${arr(v.missing).join('、')}`);
  if (arr(v.invalid).length) parts.push(`异常 ${arr(v.invalid).join('、')}`);
  if (arr(v.undecided).length) parts.push(`未判定 ${arr(v.undecided).join('、')}`);
  parts.push('契约已补、真实回包未验');
  return parts.join('；');
}

// C06 差3项闭环裁决（22/25，差 paperHidden/amount/quoteAt）：
// ①quoteAt：契约类型即 null（后端声明无源报价时点），供 null
//   是契约满足、非缺失；真实报价时点另以 sourceQuoteAt 证据
//   呈现，不改契约类型冒充 valued。
// ②amount：腾讯/新浪日K均无成交额（2026-12-19 实测新浪
//   getKLineData 只有 OHLCV），仅同日报价额 reported 挂末行；
//   历史行 amount=null 如实未判定，不以 close×volume 估算
//   冒充 reported（amountMethod 契约含 estimate 口径，估算须
//   显式标注且不计 reported 真值，本批不供估算）。
// ③paperHidden：后端配置真值，公开源无，不伪造；登录回包
//   到达即闭。结论：C06 离线组装差后端1项+历史额外部1项，
//   quoteAt 契约内闭合；不自报转完整。
export function closeC06Gaps(input = {}) {
  // batch96: input=null 解构抛错;负成交额计 valued、天文未来
  // sourceQuoteAt 原样呈现。
  const { kline = null, analyze = null, sourceQuoteAt = null } =
    input && typeof input === 'object' ? input : {};
  const rows = Array.isArray(kline?.rows) && kline.rows.length <= 10000
    ? kline.rows : [];
  const amountValued = rows.filter((r) =>
    Number.isFinite(r?.amount) && r.amount >= 0 && r.amount <= 1e15).length;
  return { cardId: 'C06',
    quoteAt: { state: 'contract-null-satisfied',
      contractType: 'null',
      sourceQuoteAt: Number.isFinite(sourceQuoteAt) &&
        sourceQuoteAt > 0 && sourceQuoteAt <= 4102444800000
        ? sourceQuoteAt : null },
    amount: { state: amountValued ? 'partial-reported'
        : 'undecided',
      valuedRows: amountValued, totalRows: rows.length,
      lastStep: '历史成交额后端/授权源（免费日K无额，不估算冒充）' },
    paperHidden: { state: typeof analyze?.paperHidden === 'string'
        && analyze.paperHidden && analyze.paperHidden.length <= 64
        ? 'valued' : 'missing-backend',
      lastStep: '登录 /api/analyze 真实回包' },
    trulyComplete: false, responseVerified: false };
}
