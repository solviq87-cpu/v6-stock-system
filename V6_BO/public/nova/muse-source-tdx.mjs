// muse-source-tdx.mjs — 通达信行情源隔离适配器（纯字段归一，无网络/无登录/无外部代码执行）
// 核查日期 2026-12-19。官方字段定义源：https://help.tdx.com.cn/quant/docs/markdown/mindoc-1hlir5r0t9hgc.html
//   get_market_snapshot_batch / get_stock_info_batch / get_more_info_batch / get_call_auction_batch
// 两条通道（同名字段、基本同结构）：
//   tqcenter  : Windows + 通达信客户端在线登录（PYPlugins/user/tqcenter.py + TPythClient.dll），
//               本地取数不扣积分；游客登录不可用（第三方实测，官方未明示免费范围/限额）。
//   tdxaidata : Win/macOS/Linux，不绑客户端；须商城数据服务 Key（TdxAiData.ini [Token] 明文），
//               按用量扣积分。官方未公布扣费表；第三方 2026-11-28 实测：非K线约1分/次
//               （批量按次不按只数）、K线约700根/分。仅作估算，须以商城流水为准。
// 批量上限：官方文档未给出 stock_list 只数上限（未验）；chunk() 默认 200 为保守自设值，非官方承诺。
// 单位标注：[官]=官方文档明示；[样]=由官方样本反推；[未]=官方未明示，待实测。
//   Amount 总成交金额：样本 517592手×~9.07元≈4.697亿，样本值46996.94 => 万元[样]
//   Volume/Inside/Outside/Buyv/Sellv：手[官:总手]，Inside+Outside≈Volume[样] => 手
//   Zangsu 涨速：样本 (9.07-9.09)/9.09*100=-0.22 与样本值一致 => 百分点、约5分钟窗[样]，厂商计算
//   Zjl/Zjl_HB/FCAmo：万元[官]，厂商计算（主力口径未公开）；FCAmo>0涨停封单 <0跌停[官]
//   ZAF*/fHSL/Wtb：百分点[样]；Zsz/Ltsz：亿元[官]；ActiveCapital/J_zgb：万股[官]
// 时点：快照仅 RefreshTime=HHMMSS 无日期[官]；more_info 仅 HqDate=YYYYMMDD 无时刻[官]。
//   本适配器绝不编造日期：无 tradeDate 时 quoteTime=null 并登记 missing。
// 缺失：官方称单只无行情时记录为空或字段 null，未知 field_list 静默忽略[官]；
//   more_info 部分字段因证券类型/权限/数据包缺失[官]。缺失一律 null + missing[]，不填零。
//   注意：资金流字段盘后可能全为 0（第三方实测），0 与真零不可区分，见 quality.notes。

import { payloadRejection } from './muse-wiring-state.mjs';
export const TDX_META = Object.freeze({
  source: 'tdx',
  channels: {
    tqcenter: { os: 'windows-only', clientBound: true, loginRequired: true, points: false, freeScopeOfficial: null },
    tdxaidata: { os: ['windows', 'macos', 'linux'], clientBound: false, tokenRequired: true, points: true, pointsTableOfficial: null },
  },
  batchLimitOfficial: null, // 官方未公布，待实测（全市场一次/分批均未验）
  defaultChunkSize: 200,    // 自设保守值，非官方上限
  vendorComputedFields: ['Zangsu', 'vzangsu', 'Zjl', 'Zjl_HB', 'FCAmo', 'FCb', 'Wtb', 'fHSL', 'fLianB', 'ZAF', 'Average'],
});

const num = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (s === '' || s === '-' || s === '--' || /^null$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

export function parseCode(code) {
  const m = /^(\d{6})\.(SH|SZ|BJ)$/i.exec(String(code ?? '').trim());
  if (!m) return null;
  return { code: m[1], market: m[2].toUpperCase(), full: `${m[1]}.${m[2].toUpperCase()}` };
}

export function chunkCodes(codes, size = TDX_META.defaultChunkSize) {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError('chunk size must be positive integer');
  const seen = new Set(); const valid = []; const invalid = [];
  for (const c of codes ?? []) {
    const p = parseCode(c);
    if (!p) { invalid.push(c); continue; }
    if (!seen.has(p.full)) { seen.add(p.full); valid.push(p.full); }
  }
  const chunks = [];
  for (let i = 0; i < valid.length; i += size) chunks.push(valid.slice(i, i + size));
  return { chunks, invalid, chunkSize: size, chunkSizeIsOfficialLimit: false };
}

// tdxaidata 封装会吞错返回空；原始 ErrorId!=0 须显式判错（13=Key错/积分不足/过快三义，第三方实测）
export function assertNoError(raw) {
  if (payloadRejection(raw)) { const e = new Error('tdx payload-rejected'); e.errorId = null; throw e; }
  const id = raw && typeof raw === 'object' ? num(raw.ErrorId ?? raw.errorId) : null;
  if (id !== null && id !== 0) {
    const e = new Error(`tdx ErrorId=${id}${id === 13 ? ' (key-error|insufficient-points|rate-too-fast, ambiguous)' : ''}`);
    e.errorId = id; throw e;
  }
  return raw;
}

function quoteTime(tradeDate, refreshTime, missing) {
  const d = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(tradeDate ?? ''));
  const t = /^(\d{2})(\d{2})(\d{2})$/.exec(String(refreshTime ?? '').padStart(6, '0'));
  if (!d || !t || +t[1] > 23 || +t[2] > 59 || +t[3] > 59) { missing.push('quoteTime'); return null; }
  return `${d[1]}-${d[2]}-${d[3]}T${t[1]}:${t[2]}:${t[3]}+08:00`;
}

const book = (prices, vols) => Array.from({ length: 5 }, (_, i) => ({
  price: num(Array.isArray(prices) ? prices[i] : null),
  volumeLots: num(Array.isArray(vols) ? vols[i] : null), // 手
}));

export function normalizeSnapshot(code, raw, { tradeDate = null, channel = 'tdxaidata' } = {}) {
  const p = parseCode(code);
  if (!p) throw new TypeError(`invalid tdx code: ${code}`);
  assertNoError(raw);
  const r = raw && typeof raw === 'object' ? raw : {};
  const missing = [];
  const get = (k) => { const v = num(r[k]); if (v === null) missing.push(k); return v; };
  const volumeLots = get('Volume');
  const amountWan = get('Amount');
  const isIndexLike = num(r.UpHome) > 0 || num(r.DownHome) > 0;
  return {
    source: 'tdx', channel, code: p.code, market: p.market, fullCode: p.full,
    price: get('Now'), prevClose: get('LastClose'), open: get('Open'),
    high: get('Max'), low: get('Min'), avgPrice: get('Average'), // 元，Average厂商计算
    volumeLots, volumeShares: volumeLots === null ? null : volumeLots * 100, // A股1手=100股
    amountYuan: amountWan === null ? null : amountWan * 1e4, // 万元[样]->元
    insideLots: isIndexLike ? null : get('Inside'),   // 指数/板块时Inside=跌停家数[官]，不冒充内盘
    outsideLots: isIndexLike ? null : get('Outside'), // 指数/板块时Outside=涨停家数[官]
    limitDownCount: isIndexLike ? num(r.Inside) : null,
    limitUpCount: isIndexLike ? num(r.Outside) : null,
    upCount: get('UpHome'), downCount: get('DownHome'),
    bids: book(r.Buyp, r.Buyv), asks: book(r.Sellp, r.Sellv),
    riseSpeedPct: get('Zangsu'),        // 百分点，约5分钟窗，厂商计算[样]
    price5MinAgo: get('Before5MinNow'),
    pct3d: get('ZAFPre3'),              // 百分点
    tickCount: get('ItemNum'),
    quoteTime: quoteTime(tradeDate, r.RefreshTime, missing), // RefreshTime仅HHMMSS[官]
    refreshTimeRaw: r.RefreshTime ?? null,
    missing,
    quality: { vendorComputed: ['riseSpeedPct', 'avgPrice'], amountUnitBasis: 'official-sample-inferred-wan-yuan' },
  };
}

export function normalizeSnapshotBatch(rawBatch, opts = {}) {
  assertNoError(rawBatch);
  if (!rawBatch || typeof rawBatch !== 'object') return { records: [], emptyCodes: [] };
  const records = []; const emptyCodes = [];
  for (const [code, raw] of Object.entries(rawBatch)) {
    if (!raw || typeof raw !== 'object' || Object.keys(raw).length === 0) { emptyCodes.push(code); continue; }
    records.push(normalizeSnapshot(code, raw, opts));
  }
  return { records, emptyCodes }; // 空记录=无行情[官]，不造零价记录
}

export function normalizeMoreInfo(code, raw, { channel = 'tdxaidata' } = {}) {
  const p = parseCode(code);
  if (!p) throw new TypeError(`invalid tdx code: ${code}`);
  assertNoError(raw);
  const r = raw && typeof raw === 'object' ? raw : {};
  const missing = [];
  const get = (k) => { const v = num(r[k]); if (v === null) missing.push(k); return v; };
  const wan2yuan = (k) => { const v = get(k); return v === null ? null : v * 1e4; };
  const yi2yuan = (k) => { const v = get(k); return v === null ? null : v * 1e8; };
  const sealYuan = wan2yuan('FCAmo');
  return {
    source: 'tdx', channel, code: p.code, market: p.market, fullCode: p.full,
    hqDate: /^\d{8}$/.test(String(r.HqDate ?? '')) ? String(r.HqDate) : (missing.push('HqDate'), null), // 仅日期无时刻[官]
    pct: get('ZAF'), pct5d: get('ZAFPre5'), pct10d: get('ZAFPre10'), pct20d: get('ZAFPre20'),
    turnoverPct: get('fHSL'), volumeRatio: get('fLianB'), orderRatioPct: get('Wtb'), // 厂商计算
    mainBuyNetYuan: wan2yuan('Zjl'),        // 主买净额 万元[官]->元，厂商口径未公开
    mainNetInflowYuan: wan2yuan('Zjl_HB'),  // 主力净流入 万元[官]->元，厂商口径未公开
    sealAmountYuan: sealYuan,               // 封单额 万元[官]，>0涨停 <0跌停
    sealSide: sealYuan === null || sealYuan === 0 ? null : (sealYuan > 0 ? 'limit-up' : 'limit-down'),
    sealRatio: get('FCb'),                  // 封成比，厂商计算，口径未公开
    limitUpPrice: get('ZTPrice'), limitDownPrice: get('DTPrice'),
    totalMarketCapYuan: yi2yuan('Zsz'), floatMarketCapYuan: yi2yuan('Ltsz'), // 亿元[官]->元
    suspendedFlag: r.TPFlag ?? null,
    missing,
    quality: {
      vendorComputed: ['mainBuyNetYuan', 'mainNetInflowYuan', 'sealAmountYuan', 'sealRatio', 'turnoverPct', 'volumeRatio'],
      notes: ['flow-fields-may-be-zero-after-hours (third-party measured, unverified here)',
              'main-force definition not disclosed by vendor; do not equate with other vendors'],
    },
  };
}

// 板块：get_sector_list / get_stock_list_in_sector 官方字段表未在已核页面给出，容错归一并保留raw
export function normalizeSectorList(raw) {
  assertNoError(raw);
  const list = Array.isArray(raw) ? raw : (raw?.list ?? raw?.data ?? []);
  if (!Array.isArray(list)) return [];
  return list.map((it) => {
    if (typeof it === 'string') { const p = parseCode(it); return { sectorCode: p?.full ?? it, name: null, raw: it }; }
    const code = it.Code ?? it.code ?? it.BlockCode ?? it.blockCode ?? null;
    return { sectorCode: code ? (parseCode(code)?.full ?? String(code)) : null,
             name: it.Name ?? it.name ?? it.BlockName ?? null, raw: it };
  }).filter((s) => s.sectorCode);
}

// 积分估算：非官方费率（第三方2026-11-28实测），仅供预算，禁止当承诺
export function estimatePoints({ nonKlineCalls = 0, klineBars = 0 } = {}) {
  const kline = klineBars > 0 ? Math.max(1, Math.ceil(klineBars / 700)) : 0;
  return { points: nonKlineCalls + kline, basis: 'third-party-measured-2026-11-28, official table unpublished',
           isOfficial: false };
}
