// 腾讯权威名册取数（07下一波）：getBoardRankList 分页全名册接扫描桥，
// 替代页面已取回包汇总（非权威）。实测 2026-12-19 周六（本机出口）：
// - 端点 proxy.finance.qq.com/cgi/cgi-bin/rank/hs/getBoardRankList
//   board_code=aStock&sort_type=price&direct=down&offset&count，
//   count=200/页可用，count=1000 返回空（上限按 200 钳制）；
//   sort_type=code/zdf 返回 code=1619377101 拒绝，只能按价排序，
//   盘中分页漂移（重复/漏只）必须去重并登记，不得假定同刻快照。
// - aStock total=4605，bjs total=0。差额构成已核实
//   （2026-12-19 与新浪 hs_a 全册逐码对账，凭据
//   fayo-07-roster-977-composition-20261219.md）：5582 实为
//   新浪 hs_a 口径（沪深北 A 股），腾讯 aStock 只含沪主板
//   1700+深主板 1493+创业板 1412=4605，整段缺科创板
//   688 共 617 只与北交所 bj920 共 360 只，合计正好差 977，
//   腾讯独有 0 只；B 股（900/200 共 77）两口径都不含，
//   689 存托凭证 1 只新浪 hs_a 亦不含。cyb 板 total=1412
//   与 aStock 内创业板逐只同集，重复取只会去重不补缺；
//   kcb/bjs 等板名实测 total=0，无板可补科创/北交所。
//   本模块只报「对腾讯 aStock 板 total 的覆盖率」，差额
//   单列已核实构成，绝不冒充 5582 只全市场签收；补齐
//   科创/北交所须另接名册源（新浪 hs_a 等）待中央裁决。
// - 公开网页接口非腾讯官方开放 API，零鉴权不等于授权；只作名册
//   对照/扫描分母，授权边界见 wave21 凭据。名称可能截断
//   （XD贵州茅），不作 code-name 绑定真源。
// - 分页中途超时实测发生过：逐页失败重试一次，仍失败登记
//   page-failed 缺失原因并继续后续页（total 已知时），不整册作废、
//   不填零、不把部分页冒充全册。
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

export const TENCENT_ROSTER_REFERENCE_TOTAL = 5582; // 新浪hs_a口径(沪深北A股),非腾讯分母真源
// 腾讯 aStock 整段缺失板块（2026-12-19 逐码对账核实，数量随上市
// 变动只作构成说明不作分母）：科创板 688、北交所 bj920。
export const TENCENT_ASTOCK_EXCLUDED_SEGMENTS = Object.freeze([
  { segment: 'star-688', label: '科创板688', verifiedCount20261219: 617 },
  { segment: 'bse-920', label: '北交所bj920', verifiedCount20261219: 360 },
]);

// 号段分类：名册构成逐项对账用，未知号段如实 other 不猜板块。
export function classifyRosterSegment(fullCode) {
  // batch95: 对象 toString 冒充代码此前照判号段。
  const m = typeof fullCode === 'string'
    ? /^(sh|sz|bj)(\d{6})$/.exec(fullCode) : null;
  if (!m) return 'invalid';
  const [, mk, c] = m, p3 = c.slice(0, 3);
  if (mk === 'bj' || p3 === '920' || c[0] === '4' || c[0] === '8')
    return 'bse-920';
  if (p3 === '688') return 'star-688';
  if (p3 === '689') return 'cdr-689';
  if (['300', '301', '302'].includes(p3)) return 'chinext';
  if (p3 === '900' || p3 === '200') return 'b-share';
  if (mk === 'sh' && ['600', '601', '603', '605'].includes(p3))
    return 'sh-main';
  if (mk === 'sz' && ['000', '001', '002', '003'].includes(p3))
    return 'sz-main';
  return 'other';
}
export const TENCENT_ROSTER_PAGE_MAX = 200;
const ENDPOINT =
  'https://proxy.finance.qq.com/cgi/cgi-bin/rank/hs/getBoardRankList';

const pct = (n, d) => d > 0 ? Math.round(n / d * 1000) / 10 : null;

// 单页解析：信封过判定真源，行须 sh/sz/bj+6位且与号段不冲突登记。
export function parseTencentRosterPage(json, opts = {}) {
  const board = opts && typeof opts === 'object' &&
    typeof opts.board === 'string' && opts.board ? opts.board : 'aStock';
  const rejection = payloadRejection(json);
  if (rejection || simulatedMarker(json))
    return { ok: false, reason: `rejected:${rejection ?? 'simulated'}`,
      total: null, entries: [], invalid: 0 };
  const data = json?.data;
  const total = Number.isSafeInteger(data?.total) && data.total >= 0 &&
    data.total <= 100000 ? data.total : null;
  if (!Array.isArray(data?.rank_list) || total === null)
    return { ok: false, reason: 'shape-invalid', total,
      entries: [], invalid: 0 };
  const entries = []; let invalid = 0;
  for (const r of data.rank_list) {
    const m = typeof r?.code === 'string'
      ? /^(sh|sz|bj)(\d{6})$/i.exec(r.code.trim()) : null;
    if (!m) { invalid++; continue; }
    entries.push({ market: m[1].toLowerCase(), code: m[2],
      fullCode: m[1].toLowerCase() + m[2],
      name: typeof r.name === 'string' ? r.name : null, board });
  }
  return { ok: true, reason: null, total, entries, invalid };
}

// 全名册分页取数：串行、片间隔、逐页重试一次；覆盖率与缺失原因
// 逐项登记。boards 默认只 aStock；bjs 实测 total=0，如调用方传入
// 会如实登记 board-empty，不猜北交所覆盖。
export async function fetchTencentRoster(opts = {}) {
  const { fetchImpl, pageSize = TENCENT_ROSTER_PAGE_MAX } =
    opts && typeof opts === 'object' ? opts : {};
  if (typeof fetchImpl !== 'function')
    throw new Error('fetchImpl-required');
  // batch95: boards 字符串逐字迭代/天文 gapMs/maxPages 此前
  // 使分页失控;boards 只认非空字符串数组并去重限量。
  const boards = Array.isArray(opts.boards)
    ? [...new Set(opts.boards.filter(b =>
        typeof b === 'string' && b.trim()))].slice(0, 8)
    : ['aStock'];
  const gapMs = Number.isFinite(opts.gapMs)
    ? Math.min(5000, Math.max(0, opts.gapMs)) : 300;
  const maxPages = Number.isSafeInteger(opts.maxPages)
    ? Math.min(100, Math.max(1, opts.maxPages)) : 40;
  const nowFn = typeof opts.nowFn === 'function'
    ? opts.nowFn : () => Date.now();
  const sleepFn = typeof opts.sleepFn === 'function'
    ? opts.sleepFn : ms => new Promise(r => setTimeout(r, ms));
  const size = Math.max(1, Math.min(TENCENT_ROSTER_PAGE_MAX,
    Number.isSafeInteger(pageSize) ? pageSize : TENCENT_ROSTER_PAGE_MAX));
  const startedAt = nowFn();
  const byFull = new Map(); // fullCode -> entry（去重,分页漂移）
  const reasons = new Map(); // reason -> {reason,count,detail[]}
  const addReason = (reason, detail) => {
    const r = reasons.get(reason) ?? { reason, count: 0, detail: [] };
    r.count++; if (detail && r.detail.length < 8) r.detail.push(detail);
    reasons.set(reason, r);
  };
  let expectedTotal = 0, totalKnown = false, pagesFetched = 0,
    pagesFailed = 0, duplicateRows = 0, invalidRows = 0;
  const boardSummaries = [];

  for (const board of boards) {
    let boardTotal = null, boardPages = 0;
    for (let page = 0; page < maxPages; page++) {
      const offset = page * size;
      if (boardTotal !== null && offset >= boardTotal) break;
      const url = `${ENDPOINT}?board_code=${encodeURIComponent(board)}` +
        `&sort_type=price&direct=down&offset=${offset}&count=${size}`;
      let parsed = null, lastErr = null;
      for (let attempt = 0; attempt < 2 && !parsed?.ok; attempt++) {
        if (attempt > 0 && gapMs > 0) await sleepFn(gapMs);
        try {
          const res = await fetchImpl(url);
          if (!res || res.ok !== true)
            throw new Error(`http-${res?.status ?? 'no-response'}`);
          parsed = parseTencentRosterPage(await res.json(), { board });
          if (!parsed.ok) lastErr = parsed.reason;
        } catch (e) { lastErr = String(e?.message ?? e); parsed = null; }
      }
      if (!parsed?.ok) {
        pagesFailed++;
        addReason('page-failed', `${board}@${offset}:${lastErr}`);
        // 首页失败 total 未知:无法定界,停该板不盲翻;后续页失败
        // total 已知则继续,缺页如实计入覆盖缺口。
        if (boardTotal === null) break;
        if (gapMs > 0) await sleepFn(gapMs);
        continue;
      }
      pagesFetched++; boardPages++;
      if (boardTotal === null) {
        boardTotal = parsed.total; expectedTotal += parsed.total;
        totalKnown = true;
        if (parsed.total === 0)
          addReason('board-empty', `${board}:total=0,覆盖未证实`);
      } else if (parsed.total !== boardTotal) {
        addReason('total-drift',
          `${board}:${boardTotal}->${parsed.total}@${offset}`);
        expectedTotal += parsed.total - boardTotal;
        boardTotal = parsed.total;
      }
      invalidRows += parsed.invalid;
      if (parsed.invalid)
        addReason('invalid-rows', `${board}@${offset}x${parsed.invalid}`);
      if (!parsed.entries.length && offset < boardTotal)
        addReason('page-empty-early', `${board}@${offset}`);
      for (const e of parsed.entries) {
        if (byFull.has(e.fullCode)) { duplicateRows++; continue; }
        byFull.set(e.fullCode, e);
      }
      if (parsed.entries.length < size && offset + size >= boardTotal)
        break;
      if (gapMs > 0 && offset + size < boardTotal) await sleepFn(gapMs);
    }
    boardSummaries.push({ board, total: boardTotal, pages: boardPages });
  }
  if (duplicateRows) addReason('duplicate-drift', `x${duplicateRows}`);

  // 裸代码撞键（如 sh000001 指数 vs sz000001 个股）：扫描桥以裸码
  // 为键，撞键码整组剔出扫描名单并登记，防串股，不静默取一。
  const byBare = new Map();
  for (const e of byFull.values()) {
    if (!byBare.has(e.code)) byBare.set(e.code, []);
    byBare.get(e.code).push(e);
  }
  const collisions = [...byBare.entries()].filter(([, v]) => v.length > 1);
  for (const [code, v] of collisions)
    addReason('code-collision', `${code}:${v.map(x => x.fullCode).join('/')}`);
  const codes = [...byBare.entries()]
    .filter(([, v]) => v.length === 1).map(([c]) => c).sort();

  const unique = byFull.size;
  const missingCount = totalKnown
    ? Math.max(0, expectedTotal - unique) : null;
  if (missingCount > 0 && !reasons.size)
    addReason('unexplained-shortfall', `x${missingCount}`);
  const vsReference = unique - TENCENT_ROSTER_REFERENCE_TOTAL;
  if (vsReference !== 0)
    addReason('vs-reference-5582',
      `unique${unique} vs 参考${TENCENT_ROSTER_REFERENCE_TOTAL}` +
      ` 差${vsReference}=科创板688+北交所bj920整段缺失` +
      `(2026-12-19逐码对账617+360=977),不冒充全市场`);
  const segmentCounts = {};
  for (const e of byFull.values()) {
    const seg = classifyRosterSegment(e.fullCode);
    segmentCounts[seg] = (segmentCounts[seg] ?? 0) + 1;
  }
  const completeVsBoard = totalKnown && expectedTotal > 0 &&
    missingCount === 0 && pagesFailed === 0;
  return {
    source: 'tencent-getBoardRankList', boards: boardSummaries,
    entries: [...byFull.values()], codes,
    roster: Object.fromEntries(codes.map(c =>
      [c, byBare.get(c)[0].name])),
    coverage: {
      expectedTotal: totalKnown ? expectedTotal : null,
      unique, scanReady: codes.length,
      coveragePct: totalKnown ? pct(unique, expectedTotal) : null,
      referenceTotal: TENCENT_ROSTER_REFERENCE_TOTAL,
      vsReferencePct: pct(unique, TENCENT_ROSTER_REFERENCE_TOTAL),
      missingCount, duplicateRows, invalidRows,
      collisionCodes: collisions.map(([c]) => c),
      pagesFetched, pagesFailed, pageSize: size,
      missingReasons: [...reasons.values()],
      segmentCounts,
      excludedSegments: TENCENT_ASTOCK_EXCLUDED_SEGMENTS,
    },
    // 权威范围只到腾讯板块 total;全市场(含北交所)未证实恒 false。
    authoritativeScope: completeVsBoard
      ? 'tencent-board-total' : 'tencent-board-partial',
    fullMarketVerified: false,
    startedAt, fetchedAt: nowFn(),
    note: '腾讯公开网页接口非官方开放API,零鉴权不等于授权;' +
      '名称可能截断不作绑定真源;覆盖率分母为腾讯板块total,' +
      '与5582(新浪hs_a口径)差额为科创板+北交所整段缺失,' +
      '不冒充全市场签收',
  };
}
