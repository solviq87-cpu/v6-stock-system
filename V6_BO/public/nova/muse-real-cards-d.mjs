// 10号下一波 D：40卡真实回包逐卡推进（2026-12-19，交易日
// 2026-12-18 收盘）。在 batch-c 基线（有值75/缺失218/未判定4、
// 真达8卡、全指标仅C05）上补公开真实值，不造数据：
// ①两融 external.items.margin.*：上交所官方日频汇总（rzye/
// rqylje/rzrqjyzl 元）；深交所同日未出（实测 12-18 空、12-17
// 有）时只供沪市单市、partial=true、note 明示，不拿异日深市
// 拼同日合计；两市同日齐备才相加（仍 partial：缺北交所）。
// 该组 7 字段被 C01/C02/C17/C38 共享。sourceQuoteAt=null
// （日频披露无源报价时点，不冒充实时）。
// ②kline hasMore/nextEnd：腾讯日K更早分页实测存在（适配器
// 分页真值，nextEnd=本页最早日 YYYYMMDD 游标）。
// ③真实池路由适配器元数据（wash-trend/shortline/matches）：
// boardFallback=false（东财真实池非板块兜底）、note 来源披露、
// freezeUnavailable=false、snapshotRetained=true（带
// snapshotDay）、matches.snapshotId=适配器快照指纹。单列
// adapterMetadataValued，不与行情真值混计。timing/cycle 形状
// 未定不猜、不供。marketFrozen=true 已恢复供数：10闭环修判定
// 真源契约业务标志窄豁免（行情冻结≠账户锁定），wash/shortline
// 两路由不再整包误拒；12-18 收盘冻结快照如实 true。
// ④search 名册扩至腾讯 aStock 全扫描行（范围仍不含科创/北交，
// 明示），C05 有值不变、样本范围如实升级。
// 其余卡（持仓/身份/推送/配置/研究/契约缺失等）公开行情无
// 真值，逐卡登记缺失归属，不冒充后端回包。responseVerified
// 恒 false，签收新增 0，未合并未部署零新增费用。
import { createHash } from 'node:crypto';
import { TRADE_DAY, cstMs, fetchSupply, buildRouteTable }
  from './muse-real-batch-a.mjs';
import { fetchRealSupplyB, verifyRealCardsB }
  from './muse-real-cards-b.mjs';
import { mergeRouteTable, cardPayload, REAL_POOL_ROUTES }
  from './muse-real-batch-b.mjs';
import { fetchTencentBoardScan, enrichRouteTableC, SCAN_SCOPE }
  from './muse-real-batch-c.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

const num = (v) => { if (v == null || (typeof v === 'string'
  && !v.trim())) return null;
  const n = Number(String(v).replaceAll(',', ''));
  return Number.isFinite(n) ? n : null; };
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };

// 上交所两融汇总解析：opDate 须等于期望日，rz+rq 与 total
// 对账（容差1元）才收；形状/信封异常整份不收。
export function parseSseMargin(json, tradeDay = TRADE_DAY) {
  // 外部原始信封不整包过内部判定真源（result 包装键会被误杀）；
  // 以官方 actionErrors + 日期 + 对账三重校验代替。
  if (!json || typeof json !== 'object'
    || (Array.isArray(json.actionErrors) && json.actionErrors.length))
    return null;
  const row = json.result?.[0] ?? json.pageHelp?.data?.[0];
  if (!row || row.opDate !== tradeDay.replaceAll('-', '')) return null;
  const rz = num(row.rzye), rq = num(row.rqylje),
    total = num(row.rzrqjyzl);
  if (rz == null || rq == null || total == null
    || rz < 0 || rq < 0 || Math.abs(rz + rq - total) > 1) return null;
  return { market: 'SSE', date: tradeDay, rzBalance: rz,
    rqBalance: rq, totalBalance: total };
}

// 深交所两融总量解析：单位亿元转元；空 data=同日未出（如实
// null，不借旧日）。jrrzye融资余额/jrrjye融券余额/jrrzrjye合计。
export function parseSzseMargin(json, tradeDay = TRADE_DAY) {
  if (!Array.isArray(json)) return null;
  const row = json[0]?.data?.[0];
  if (!row) return null;
  const rz = num(row.jrrzye), rq = num(row.jrrjye),
    total = num(row.jrrzrjye);
  if (rz == null || rq == null || total == null || rz <= 0) return null;
  const yi = 1e8;
  if (Math.abs(rz + rq - total) > 0.02) return null;
  return { market: 'SZSE', date: tradeDay, rzBalance: rz * yi,
    rqBalance: rq * yi, totalBalance: total * yi };
}

export async function fetchMargin({ fetchFn = fetch,
  tradeDay = TRADE_DAY } = {}) {
  const d = tradeDay.replaceAll('-', '');
  // 单源失败降级为缺失登记，不崩整批、不借旧日补数；各重试一次。
  const attempt = async (url, referer, parse) => {
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetchFn(url, { headers: { ...HEADERS,
          Referer: referer }, signal: AbortSignal.timeout(20000) });
        if (res.ok) return parse(await res.json(), tradeDay);
      } catch { /* 重试/降级 */ }
    }
    return null;
  };
  const sse = await attempt('https://query.sse.com.cn/marketdata/'
    + 'tradedata/queryMargin.do?isPagination=true&pageHelp.pageSize=5'
    + `&pageHelp.pageNo=1&tabType=&detailsDate=${d}`,
  'https://www.sse.com.cn/', parseSseMargin);
  const szse = await attempt('https://www.szse.cn/api/report/'
    + 'ShowReport/data?SHOWTYPE=JSON&CATALOGID=1837_xxpl&TABKEY=tab1'
    + `&txtDate=${tradeDay}`, 'https://www.szse.cn/', parseSzseMargin);
  return { sse, szse };
}

// 组装 margin 载荷：同日两市齐备相加；仅一市只供该市。
// partial 恒 true（缺北交所/或缺一市），note 明示覆盖范围。
export function buildMarginPayload({ sse = null, szse = null } = {}) {
  const parts = [sse, szse].filter(Boolean);
  if (!parts.length) return null;
  if (new Set(parts.map((p) => p.date)).size !== 1) return null;
  const sum = (k) => parts.reduce((a, p) => a + p[k], 0);
  const scope = parts.map((p) => p.market).join('+');
  return { note: `两融日频官方披露（${scope}`
      + `${parts.length < 2 ? '单市，深交所同日未出不拼异日' : ''}`
      + '，缺北交所，partial；非盘中实时）',
    rzBalance: sum('rzBalance'), rqBalance: sum('rqBalance'),
    totalBalance: sum('totalBalance'), date: parts[0].date,
    partial: true, sourceQuoteAt: null,
    markets: parts.map((p) => p.market) };
}

export const ADAPTER_METADATA_FIELDS = Object.freeze([
  '/api/wash-trend boardFallback', '/api/wash-trend note',
  '/api/wash-trend freezeUnavailable',
  '/api/wash-trend snapshotRetained', '/api/wash-trend marketFrozen',
  '/api/shortline freezeUnavailable',
  '/api/shortline snapshotRetained', '/api/shortline marketFrozen',
  '/api/v6/matches snapshotId']);

// 纯函数富集（不改入参，拒绝信封路由先剔）。
export function enrichRouteTableD(table, { margin = null,
  scanRows = null, klineHasMore = null } = {}) {
  const out = structuredClone(
    table && typeof table === 'object' && !Array.isArray(table)
      ? table : {});
  for (const [route, v] of Object.entries(out))
    if (payloadRejection(v)) delete out[route];
  if (margin && out['/api/state'] && margin.date === TRADE_DAY) {
    out['/api/state'].external = {
      ...(out['/api/state'].external ?? {}),
      items: { ...(out['/api/state'].external?.items ?? {}),
        margin } };
  }
  const k = out['/api/kline'];
  if (k && Array.isArray(k.rows) && k.rows.length
    && typeof klineHasMore === 'boolean') {
    k.hasMore = klineHasMore;
    k.nextEnd = klineHasMore
      ? String(k.rows[0].date).replaceAll('-', '') : null;
  }
  const frozen = { freezeUnavailable: false,
    snapshotRetained: true, marketFrozen: true };
  const wash = out['/api/wash-trend'];
  if (wash && Array.isArray(wash.items) && wash.items.length) {
    wash.boardFallback = false;
    wash.note = '东财 push2ex 炸板池真实行 adapter-mapped'
      + '（非后端候选真源，12-18 收盘冻结快照）';
    Object.assign(wash, frozen);
  }
  const short = out['/api/shortline'];
  if (short && Array.isArray(short.candidates)
    && short.candidates.length) Object.assign(short, frozen);
  const m = out['/api/v6/matches'];
  if (m && Array.isArray(m.items) && m.items.length) {
    const codes = m.items.map((r) => r?.code ?? '').join(',');
    m.snapshotId = 'adapter-' + createHash('sha256')
      .update(`${TRADE_DAY}|${codes}`).digest('hex').slice(0, 16);
  }
  if (Array.isArray(scanRows) && scanRows.length
    && out['/api/search']) {
    out['/api/search'] = { items: scanRows.map((r) => ({
      code: r.code, name: r.name, price: r.price,
      pct: r.changePct })),
    scope: SCAN_SCOPE, tradeDay: TRADE_DAY };
  }
  return out;
}

// 10闭环逐卡组装裁决：绑定 C01–C40 编号不换任务。真正完整
// 须全指标有值且真实后端回包已验（responseVerified），adapter
// 喂数全有值只算离线组装完成、差登录回包最后一步；有值未满
// 列缺失/未判定字段为最后一步清单；零有值有契约=外部登录回包
// 真值；无契约指标=待补契约。外部项单独列不阻塞其余组装。
export function adjudicateCardAssembly(cards) {
  const perCard = (cards?.perCard ?? []).map((c) => {
    const ind = c.indicators ?? {};
    const lastStep = [...(ind.missingFields ?? []),
      ...(ind.undecidedFields ?? [])];
    let category;
    if (c.fullyValued && c.responseVerified) category = 'complete';
    else if (c.fullyValued) category = 'complete-offline';
    else if ((ind.total ?? 0) === 0) category = 'blocked-no-contract';
    else if ((ind.valued ?? 0) > 0) category = 'assembling';
    else category = 'external-login';
    return { cardId: c.cardId, name: c.name, category,
      valued: ind.valued ?? 0, total: ind.total ?? 0,
      lastStep, external: c.responseVerified ? []
        : ['login-backend-response'] };
  });
  const count = (k) => perCard.filter((c) => c.category === k).length;
  return { perCard, trulyComplete: count('complete'),
    completeOffline: count('complete-offline'),
    assembling: count('assembling'),
    externalLogin: count('external-login'),
    blockedNoContract: count('blocked-no-contract') };
}

// 腾讯日K更早分页探针：本页最早日之前仍有行才 hasMore。
export async function probeKlineHasMore(code, earliestDate,
  { fetchFn = fetch } = {}) {
  const url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get'
    + `?param=${code},day,,${earliestDate},5,`;
  const res = await fetchFn(url, { headers: HEADERS,
    signal: AbortSignal.timeout(20000) });
  if (!res.ok) return null;
  const json = await res.json();
  const rows = json?.data?.[code]?.day;
  if (!Array.isArray(rows)) return null;
  return rows.some((r) => Array.isArray(r) && r[0] < earliestDate);
}

export async function runBatchD({ session } = {}) {
  const fetchedAt = new Date().toISOString();
  const supply = await fetchSupply();
  const bSupply = await fetchRealSupplyB();
  if (bSupply.status !== 'ok')
    throw new Error(`cards-B supply ${bSupply.status}`);
  const scan = await fetchTencentBoardScan();
  const focus = supply.quotes.find((q) => q.code === supply.klineCode);
  const scanFocus = scan.rows.find((r) => r.code === supply.klineCode);
  if (!focus || !scanFocus
    || Math.abs(scanFocus.price - focus.price) > 0.005)
    throw new Error('scan/quote 焦点股价格不一致，停供数');
  const flow = supply.moneyFlows.find((x) => x.name?.includes(focus.name));
  const flowWhy = flow && num(flow.netamount) != null
    ? `主力净流入 ${(num(flow.netamount) / 10000).toFixed(2)} 万元`
      + '（新浪 MoneyFlow 日级厂商分档，非盘中实时，adapter 组文）'
    : null;
  const quoteAt = focus.date && focus.time
    ? Date.parse(`${focus.date}T${focus.time}+08:00`) : null;
  const base = mergeRouteTable(buildRouteTable(supply), bSupply, {
    fetchedAtMs: Date.parse(fetchedAt), focusAmount: focus?.amount });
  const tableC = enrichRouteTableC(base, { scan, flowWhy, quoteAt });
  const cardsC = verifyRealCardsB({ tradeDay: TRADE_DAY,
    payloadByRoute: cardPayload(tableC), provenance: {} }, { session });
  const marginParts = await fetchMargin();
  const margin = buildMarginPayload(marginParts);
  const earliest = tableC['/api/kline']?.rows?.[0]?.date;
  const klineHasMore = earliest
    ? await probeKlineHasMore(`sh${supply.klineCode}`, earliest)
    : null;
  const table = enrichRouteTableD(tableC, { margin,
    scanRows: scan.rows, klineHasMore });
  const payload = cardPayload(table);
  const provenance = Object.fromEntries(Object.keys(payload).map((r) =>
    [r, { source: r === '/api/state'
      ? 'sina/tencent 报价+aStock广度+上交所两融官方日频 adapter-mapped'
      : REAL_POOL_ROUTES.includes(r)
        ? 'eastmoney-push2ex 真实池 adapter-mapped（非后端候选真源）'
        : 'sina/tencent-free adapter-mapped',
    tradeDay: TRADE_DAY, quoteAt: cstMs(TRADE_DAY),
    kind: 'adapter-mapped', backendResponse: false }]));
  const cards = verifyRealCardsB({ tradeDay: TRADE_DAY,
    payloadByRoute: payload, provenance }, { session });
  const adapterMetadataValued = cards.perCard.reduce((n, c) => n
    + c.indicators.valuedFields.filter((f) =>
      ADAPTER_METADATA_FIELDS.includes(f)).length, 0);
  const marginValued = cards.perCard.reduce((n, c) => n
    + c.indicators.valuedFields.filter((f) =>
      f.includes('external.items.margin.')).length, 0);
  return { fetchedAt, tradeDay: TRADE_DAY, marginParts, margin,
    klineHasMore, earliestKline: earliest,
    scan: { total: scan.total, upRatio: scan.upRatio,
      upCount: scan.upCount, downCount: scan.downCount,
      flatCount: scan.flatCount, scope: SCAN_SCOPE },
    searchItems: payload['/api/search']?.items?.length ?? 0,
    baselineC: { valued: cardsC.valued, missing: cardsC.missing,
      undecided: cardsC.undecided, reached: cardsC.reachedCards },
    cards, adapterMetadataValued, marginValued,
    adjudication: adjudicateCardAssembly(cards),
    routesFed: Object.keys(payload).sort() };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = await runBatchD();
  console.log(JSON.stringify({ ...out,
    cards: { ...out.cards, perCard: out.cards.perCard.map((c) => ({
      cardId: c.cardId, name: c.name, verdict: c.verdict,
      valued: c.indicators.valued, total: c.indicators.total,
      missing: c.indicators.missing,
      undecided: c.indicators.undecided,
      valuedFields: c.indicators.valuedFields,
      missingFields: c.indicators.missingFields,
      undecidedFields: c.indicators.undecidedFields,
      note: { present: c.note.present.length,
        absent: c.note.absent.length },
      gapReasons: c.gapReasons })) } }, null, 1));
}
