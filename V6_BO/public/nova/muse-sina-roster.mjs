// 新浪 hs_a 名册补齐（07闭环）：腾讯 aStock 4605 整段缺科创板
// 688(617)+北交所 bj920(360)=977（2026-12-19 逐码对账，凭据
// fayo-07-roster-977-composition-20261219.md）。本模块分页取新浪
// Market_Center hs_a 全册（count 先行定分母、sort=symbol 升序
// 降分页漂移、每页上限100实测），与腾讯名册合并成沪深北 A 股
// 名册供扫描分母/覆盖证据；补齐段逐只标 source=sina-hs_a，
// 不与腾讯行混源冒充。
// 授权口径（恒标注）：新浪/腾讯均为公开网页接口，非官方开放
// API，零鉴权不等于授权、无额度承诺；只作名册分母与覆盖证据，
// fullMarketVerified 恒 false，不作正式授权/签收依据。
// FD173 绑定：本模块供 coverage 分母 totalStocks（hs_a count）
// 与扫描轮 totalScanned 对账证据；archive.matches 的 items/
// totalSignals/交易日为后端扫描归档真值，本层不臆造，FD173
// 差最后一步=后端 matches 回包，见 fd173CoverageEvidence。
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { classifyRosterSegment, fetchTencentRoster }
  from './muse-tencent-roster.mjs';

export const ROSTER_AUTHORIZATION = Object.freeze({
  kind: 'public-web-interface-not-official-api',
  authorized: false,
  note: '腾讯/新浪公开网页接口非官方开放API,零鉴权不等于授权,' +
    '无额度承诺;仅作名册分母与覆盖证据,不作正式授权或签收依据',
});
export const SINA_ROSTER_PAGE_MAX = 100;
const BASE = 'https://vip.stock.finance.sina.com.cn/quotes_service/' +
  'api/json_v2.php/Market_Center.';
const pct = (n, d) => d > 0 ? Math.round(n / d * 1000) / 10 : null;

export function parseSinaRosterCount(json) {
  if (payloadRejection(json) || simulatedMarker(json)) return null;
  const n = typeof json === 'number' ? json
    : typeof json === 'string' && /^\d+$/.test(json.trim())
      ? Number(json.trim()) : null;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function parseSinaRosterPage(json) {
  if (!Array.isArray(json) || payloadRejection(json) ||
      simulatedMarker(json))
    return { ok: false, reason: 'shape-invalid-or-rejected',
      entries: [], invalid: 0 };
  const entries = []; let invalid = 0;
  for (const r of json) {
    const m = typeof r?.symbol === 'string'
      ? /^(sh|sz|bj)(\d{6})$/i.exec(r.symbol.trim()) : null;
    if (!m || (r.code !== undefined && String(r.code) !== m[2])) {
      invalid++; continue;
    }
    const cp = Number(r.changepercent);
    entries.push({ market: m[1].toLowerCase(), code: m[2],
      fullCode: m[1].toLowerCase() + m[2],
      name: typeof r.name === 'string' ? r.name : null,
      price: Number.isFinite(Number(r.trade)) && r.trade != null
        ? Number(r.trade) : null,
      changePct: r.changepercent != null && Number.isFinite(cp)
        ? cp : null,
      segment: classifyRosterSegment(m[1].toLowerCase() + m[2]),
      source: 'sina-hs_a' });
  }
  return { ok: true, reason: null, entries, invalid };
}

export async function fetchSinaHsARoster(opts = {}) {
  const { fetchImpl, pageSize = SINA_ROSTER_PAGE_MAX } =
    opts && typeof opts === 'object' ? opts : {};
  if (typeof fetchImpl !== 'function')
    throw new Error('fetchImpl-required');
  // batch95: gapMs/maxPages 天文值使分页近乎永不结束;
  // nowFn/sleepFn 非函数此前抛 TypeError 掩盖取数失败。
  const gapMs = Number.isFinite(opts.gapMs)
    ? Math.min(5000, Math.max(0, opts.gapMs)) : 300;
  const maxPages = Number.isSafeInteger(opts.maxPages)
    ? Math.min(200, Math.max(1, opts.maxPages)) : 70;
  const nowFn = typeof opts.nowFn === 'function'
    ? opts.nowFn : () => Date.now();
  const sleepFn = typeof opts.sleepFn === 'function'
    ? opts.sleepFn : ms => new Promise(r => setTimeout(r, ms));
  const size = Math.max(1, Math.min(SINA_ROSTER_PAGE_MAX,
    Number.isSafeInteger(pageSize) ? pageSize : SINA_ROSTER_PAGE_MAX));
  const startedAt = nowFn();
  const reasons = new Map();
  const addReason = (reason, detail) => {
    const r = reasons.get(reason) ?? { reason, count: 0, detail: [] };
    r.count++; if (detail && r.detail.length < 8) r.detail.push(detail);
    reasons.set(reason, r);
  };
  const getJson = async url => {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0 && gapMs > 0) await sleepFn(gapMs);
      try {
        const res = await fetchImpl(url);
        if (!res || res.ok !== true)
          throw new Error(`http-${res?.status ?? 'no-response'}`);
        return await res.json();
      } catch (e) { lastErr = String(e?.message ?? e); }
    }
    throw new Error(lastErr ?? 'fetch-failed');
  };
  let expectedTotal = null;
  try {
    expectedTotal = parseSinaRosterCount(
      await getJson(`${BASE}getHQNodeStockCount?node=hs_a`));
    if (expectedTotal === null) addReason('count-invalid', 'hs_a');
  } catch (e) { addReason('count-failed', String(e?.message ?? e)); }

  const byFull = new Map();
  let pagesFetched = 0, pagesFailed = 0, duplicateRows = 0,
    invalidRows = 0;
  const pageCount = expectedTotal !== null
    ? Math.min(maxPages, Math.ceil(expectedTotal / size)) : maxPages;
  for (let page = 1; page <= pageCount; page++) {
    const url = `${BASE}getHQNodeData?page=${page}&num=${size}` +
      '&sort=symbol&asc=1&node=hs_a&_s_r_a=page';
    let parsed = null;
    try { parsed = parseSinaRosterPage(await getJson(url)); }
    catch (e) {
      pagesFailed++;
      addReason('page-failed', `hs_a@${page}:${e?.message ?? e}`);
      if (expectedTotal === null) break; // 无分母不定界,不盲翻
      continue;
    }
    if (!parsed.ok) {
      pagesFailed++;
      addReason('page-rejected', `hs_a@${page}:${parsed.reason}`);
      if (expectedTotal === null) break;
      continue;
    }
    pagesFetched++;
    invalidRows += parsed.invalid;
    if (parsed.invalid)
      addReason('invalid-rows', `hs_a@${page}x${parsed.invalid}`);
    for (const e of parsed.entries) {
      if (byFull.has(e.fullCode)) { duplicateRows++; continue; }
      byFull.set(e.fullCode, e);
    }
    if (expectedTotal === null && parsed.entries.length < size) break;
    if (gapMs > 0 && page < pageCount) await sleepFn(gapMs);
  }
  if (duplicateRows) addReason('duplicate-drift', `x${duplicateRows}`);
  const unique = byFull.size;
  const missingCount = expectedTotal !== null
    ? Math.max(0, expectedTotal - unique) : null;
  if (missingCount > 0 && !reasons.size)
    addReason('unexplained-shortfall', `x${missingCount}`);
  const segmentCounts = {};
  for (const e of byFull.values())
    segmentCounts[e.segment] = (segmentCounts[e.segment] ?? 0) + 1;
  const rosterComplete = expectedTotal !== null && expectedTotal > 0 &&
    missingCount === 0 && pagesFailed === 0;
  return {
    source: 'sina-hs_a', entries: [...byFull.values()],
    coverage: { expectedTotal, unique, missingCount,
      coveragePct: expectedTotal ? pct(unique, expectedTotal) : null,
      duplicateRows, invalidRows, pagesFetched, pagesFailed,
      pageSize: size, segmentCounts,
      missingReasons: [...reasons.values()] },
    rosterComplete,
    authoritativeScope: rosterComplete
      ? 'sina-hs_a-roster-total' : 'sina-hs_a-partial',
    fullMarketVerified: false, authorization: ROSTER_AUTHORIZATION,
    startedAt, fetchedAt: nowFn(),
    note: ROSTER_AUTHORIZATION.note,
  };
}

// 腾讯+新浪合并：腾讯行优先保留，新浪补腾讯整段缺失的科创/北交
// （及其余新浪独有行逐只标源）；分母只认新浪 hs_a count，腾讯
// 板块 total 不再作全市场分母。任一源不完整如实 partial。
export function mergeFullMarketRoster(tencent, sina) {
  const byFull = new Map();
  // batch95: entries 非数组/null 行此前抛错;畸形行跳过并计数,
  // 不把残缺合并冒充完整名册。
  let invalidEntries = 0;
  const entryOk = e => e && typeof e === 'object' &&
    /^(sh|sz|bj)\d{6}$/.test(e.fullCode ?? '') &&
    e.code === e.fullCode.slice(2);
  for (const e of Array.isArray(tencent?.entries)
      ? tencent.entries : []) {
    if (!entryOk(e)) { invalidEntries++; continue; }
    byFull.set(e.fullCode, { ...e,
      segment: e.segment ?? classifyRosterSegment(e.fullCode),
      source: e.source ?? 'tencent-getBoardRankList' });
  }
  const supplement = [];
  for (const e of Array.isArray(sina?.entries) ? sina.entries : []) {
    if (!entryOk(e)) { invalidEntries++; continue; }
    if (byFull.has(e.fullCode)) continue;
    byFull.set(e.fullCode, e); supplement.push(e);
  }
  const byBare = new Map();
  for (const e of byFull.values()) {
    if (!byBare.has(e.code)) byBare.set(e.code, []);
    byBare.get(e.code).push(e);
  }
  const collisions = [...byBare.entries()].filter(([, v]) => v.length > 1);
  const codes = [...byBare.entries()]
    .filter(([, v]) => v.length === 1).map(([c]) => c).sort();
  const segmentCounts = {}, supplementCounts = {};
  for (const e of byFull.values())
    segmentCounts[e.segment] = (segmentCounts[e.segment] ?? 0) + 1;
  for (const e of supplement)
    supplementCounts[e.segment] =
      (supplementCounts[e.segment] ?? 0) + 1;
  const expectedTotal = Number.isSafeInteger(
    sina?.coverage?.expectedTotal) && sina.coverage.expectedTotal >= 0
    ? sina.coverage.expectedTotal : null;
  const unique = byFull.size;
  const missingCount = expectedTotal !== null
    ? Math.max(0, expectedTotal - unique) : null;
  const rosterComplete = sina?.rosterComplete === true &&
    missingCount === 0 && collisions.length === 0 &&
    invalidEntries === 0;
  const reasonList = v => (Array.isArray(v) ? v : [])
    .filter(r => r && typeof r === 'object');
  const missingReasons = [
    ...reasonList(tencent?.coverage?.missingReasons)
      .filter(r => r.reason !== 'vs-reference-5582')
      .map(r => ({ ...r, source: 'tencent' })),
    ...reasonList(sina?.coverage?.missingReasons)
      .map(r => ({ ...r, source: 'sina-hs_a' })),
    ...(invalidEntries ? [{ reason: 'invalid-entries',
      count: invalidEntries, detail: [] }] : []),
    ...(collisions.length ? [{ reason: 'code-collision',
      count: collisions.length,
      detail: collisions.map(([c, v]) =>
        `${c}:${v.map(x => x.fullCode).join('/')}`) }] : []),
  ];
  return {
    source: 'tencent+sina-hs_a-merged',
    entries: [...byFull.values()], codes,
    roster: Object.fromEntries(codes.map(c =>
      [c, byBare.get(c)[0].name])),
    supplement: { count: supplement.length, segmentCounts: supplementCounts,
      codes: supplement.map(e => e.fullCode).sort() },
    coverage: { expectedTotal, unique, invalidEntries,
      scanReady: codes.length,
      coveragePct: expectedTotal ? pct(unique, expectedTotal) : null,
      missingCount, segmentCounts, supplementCounts,
      collisionCodes: collisions.map(([c]) => c),
      tencentUnique: tencent?.coverage?.unique ?? null,
      sinaUnique: sina?.coverage?.unique ?? null,
      missingReasons },
    rosterComplete,
    authoritativeScope: rosterComplete
      ? 'merged-hs_a-full-roster' : 'merged-partial',
    fullMarketVerified: false, authorization: ROSTER_AUTHORIZATION,
    fetchedAt: Math.max(tencent?.fetchedAt ?? 0, sina?.fetchedAt ?? 0)
      || null,
    note: '分母=新浪hs_a count(沪深北A股);腾讯4605缺科创617+' +
      '北交360由新浪逐只补齐标源;' + ROSTER_AUTHORIZATION.note,
  };
}

export async function fetchMergedFullMarketRoster(optsIn = {}) {
  const { fetchImpl, gapMs = 300, nowFn, sleepFn } =
    optsIn && typeof optsIn === 'object' ? optsIn : {};
  const opts = { fetchImpl, gapMs,
    ...(nowFn ? { nowFn } : {}), ...(sleepFn ? { sleepFn } : {}) };
  const tencent = await fetchTencentRoster(opts).catch(e => ({
    entries: [], coverage: { unique: 0, missingReasons:
      [{ reason: 'tencent-failed', count: 1,
        detail: [String(e?.message ?? e)] }] },
    fetchedAt: null }));
  const sina = await fetchSinaHsARoster(opts).catch(e => ({
    entries: [], rosterComplete: false,
    coverage: { expectedTotal: null, unique: 0, missingReasons:
      [{ reason: 'sina-failed', count: 1,
        detail: [String(e?.message ?? e)] }] },
    fetchedAt: null }));
  return mergeFullMarketRoster(tencent, sina);
}

// FD173 coverage 证据：分母/实扫可由名册+扫描轮对账，items 与
// totalSignals 是后端 matches 归档真值不臆造——差最后一步单列。
export function fd173CoverageEvidence(merged, round = null) {
  // batch95: 字符串分母/实扫超分母此前算出 200% 覆盖率。
  const totalStocks = Number.isSafeInteger(
    merged?.coverage?.expectedTotal) &&
    merged.coverage.expectedTotal > 0
    ? merged.coverage.expectedTotal : null;
  const totalScanned = Number.isSafeInteger(round?.scanned) &&
    round.scanned >= 0 ? round.scanned : null;
  return {
    id: 'FD173',
    totalStocks, totalScanned,
    coveragePct: totalStocks && totalScanned !== null &&
      totalScanned <= totalStocks
      ? pct(totalScanned, totalStocks) : null,
    rosterComplete: merged?.rosterComplete === true,
    segmentCounts: merged?.coverage?.segmentCounts ?? null,
    supplementCounts: merged?.coverage?.supplementCounts ?? null,
    completeForScope: merged?.rosterComplete === true &&
      round?.complete === true && totalScanned === totalStocks
      ? true : null,
    totalSignals: null, items: null,
    state: 'undetermined-backend-matches',
    missing: ['archive.matches.items', 'archive.matches.totalSignals',
      'archive.matches.tradeDate'],
    countsAsReal: false, authorization: ROSTER_AUTHORIZATION,
    note: '名册分母与扫描覆盖已对账;FD173差最后一步=后端' +
      'matches归档回包(items/totalSignals/交易日),不臆造不签收',
  };
}
