// P2-A 52 字段 producer 统一供数入口（2026-12-19，#1149 独占新建，
// 未推送未合并未部署不签收）。
// 根因（fayo-rootcause-zero-complete-20261219）：B4 45 项深消费与
// C3 7 项内键契约判定层齐全，但无 producer 把真实归档/行情字段喂
// 进判定，空载荷全 missing。本模块补统一供数入口：
//   sources{quote 行情, archive 归档, backend 后端标志}
//     -> 复用 muse-backend-producers 已有生产者组装 payloadByRoute
//     -> muse-p2a-complex52 深消费判定 + muse-p2a-fdget158 形状判定
//     -> 逐组报告「可转完整候选」与逐条阻断。
// 口径：缺输入记 missingInputs 且该条不计 supplied，绝不填零/填
// null/借旧日期洗成 consumed；producer 派生（count=行数、
// holdingsMarket、windowReturns、ratePct、focus 去重、掩码、
// idleLeftHours、退避/守卫/时段/周期内键）只用调用方给的真实
// 字段复算。roster 不自派生（防同包自证绑定），只认 ctx/sources
// 外部名册。provenance 只透传调用方声明，本模块不自证真实：
// countsAsReal/responseVerified/success 恒 false，可转完整候选
// 仍待真实回包核验与中央裁决，正式签收归主工程。
import { normalizeRow, normalizeObject, priceCondition, focusList,
  lockStatus, lockPhone, lockDevices, configProjection, holdingsMarket,
  klineVolumeAmount, windowReturns, ratePct, p2aProducers,
  PRODUCER_REGISTRY, P2A7_IDS } from './muse-backend-producers.mjs';
import { consumeComplex52, P2A_COMPLEX52_IDS }
  from './muse-p2a-complex52.mjs';
import { extractField, P2A_FDGET158, isSixRulePage } from './muse-p2a-fdget158.mjs';
import { payloadRejection, simulatedMarker, observationSimulated } from './muse-wiring-state.mjs';

// B4 45（深消费已成立、缺供数）逐组 + C3 7（内键真值）一组。
export const P2A52_GROUPS = Object.freeze([
  { group: 'B4-wire08单位定键', ids: ['FD138', 'FD160', 'FD024',
    'FD025', 'FD105', 'FD157', 'FD182', 'FD200', 'FD229'] },
  { group: 'B4-候选整行', ids: ['FD140', 'FD116', 'FD173', 'FD178',
    'FD196', 'FD225', 'FD243'] },
  { group: 'B4-信号关注模板政策', ids: ['FD141', 'FD161', 'FD126',
    'FD092', 'FD096'] },
  { group: 'B4-持仓推送复盘窗', ids: ['FD101', 'FD013', 'FD158'] },
  { group: 'B4-对象契约', ids: ['FD006', 'FD149', 'FD150', 'FD262',
    'FD263'] },
  { group: 'B4-权限配置标量', ids: ['FD048', 'FD049', 'FD050',
    'FD051', 'FD052', 'FD053', 'FD077', 'FD078', 'FD079', 'FD080',
    'FD081', 'FD082', 'FD083', 'FD084', 'FD259', 'FD260'] },
  { group: 'C3-内键真值7', ids: [...P2A7_IDS] },
].map(g => Object.freeze({ ...g, ids: Object.freeze(g.ids) })));
export const P2A_B4_IDS = Object.freeze(
  P2A52_GROUPS.slice(0, 6).flatMap(g => g.ids));
export const P2A_C3_IDS = P2A7_IDS;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const SECRET_KEY = /pass(word)?|token|secret|credential|private/i;
const stripSecrets = o => isObj(o) ? Object.fromEntries(
  Object.entries(o).filter(([k]) => !SECRET_KEY.test(k))) : o;
// normalizeRow 会把缺键补 null：只保留原始行真有的键，裸行不被
// 补键洗成业务行；契约外业务子键（hit/windows/condition 等）
// 由调用处显式保留。
function presentRow(kind, raw, keep = []) {
  if (!isObj(raw)) return raw;
  const n = normalizeRow(kind, raw).value || {};
  const out = {};
  for (const k of Object.keys(n)) if (k in raw) out[k] = n[k];
  if (!('code' in out) && 'code' in raw) out.code = raw.code;
  for (const k of keep) if (k in raw) out[k] = raw[k];
  return out;
}

// sources 形状（字段名复用 backend-producers/source/core-chain）：
// { provenance, tradeDay, now, roster, totalStocks,
//   quote: { indices[], observations{code:observation}|observation[],
//     observedAt, kline{code,rows,dataQuality,hasMore,nextEnd} 或旧归档 {rows,amountMethod},
//     breadth{upCount,limitUpCount,limitDownCount,sampleSize,stage,
//       observedAt,source} },
//   archive: { dashboardRows[], radarItems[], closeSession,
//     watchItems[], shortlineCandidates[], shortline{generatedAt,...},
//     matches{items,totalScanned,totalStocks,totalSignals,hasMore,
//       nextCursor,completeForScope,snapshotId},
//     pools{quantPicks,auctionResonance,intradayStrong,washTrend}
//       各 {items,count,...快照字段} 或 items[],
//     holdings{items,summary,cfg,valuationStatus},
//     pushLog{log,count,shown,sentToday,detail},
//     pickReview{day,status,asOf,rows[]},
//     evidence{mode,templates|code,gaps}, capitalPolicy{...},
//     receiver{status,revision,focus,preferences} },
//   backend: { diag{at,financial,backoff{failures,...},
//       dayGuard{tradingDay,calendarDay,isTradingDay,reason,checkedAt}},
//     timing{tradeDay,phase,observedAt,nextPhaseAt,source},
//     lockStatus{role,hasPassword,...}, lockPhone{bound,...},
//     devices[], viewIdleHours, config{revision,cfgSet,cfgRange,
//       investmentAssistant}, role } }
export function produceP2A52Payloads(sources = {}, rawCtx = {}) {
  // batch92:ctx=null 此前读 .now 抛错，降为空 ctx 如实缺失。
  const ctx = isObj(rawCtx) ? rawCtx : {};
  const s = isObj(sources) ? sources : {};
  // 判定真源：sources 信封被拒绝/锁定则整批不供数，不拿拒绝
  // 回包里的字段拼 payload 冒充 supplied。
  const env = {}; for (const k of ['ok', 'success', 'error', 'locked',
    'denied', 'status']) if (k in s) env[k] = s[k];
  const sRejection = payloadRejection(env);
  if (sRejection) return { payloadByRoute: {}, suppliedIds: [],
    missingInputs: Object.fromEntries(P2A_COMPLEX52_IDS.map(id =>
      [id, [`sources-envelope-rejected:${sRejection}`]])),
    producerTrace: {}, provenance: s.provenance ?? null,
    countsAsReal: false, responseVerified: false, success: false,
    acceptance: 'not-formally-accepted' };
  const quote = isObj(s.quote) ? s.quote : {};
  const arch = isObj(s.archive) ? s.archive : {};
  const back = isObj(s.backend) ? s.backend : {};
  const now = fin(ctx.now) ? ctx.now : fin(s.now) ? s.now : Date.now();
  const tradeDay = ctx.tradeDay ?? s.tradeDay ?? null;
  const missing = new Map(); // id -> [缺失输入]
  const trace = new Map(); // id -> producer 说明
  const miss = (ids, what) => {
    for (const id of [].concat(ids)) {
      if (!missing.has(id)) missing.set(id, []);
      missing.get(id).push(what);
    }
  };
  const note = (ids, how) => {
    for (const id of [].concat(ids)) trace.set(id,
      `${PRODUCER_REGISTRY[id]?.producer || 'producer'} ← ${how}`);
  };
  const P = {}; // payloadByRoute
  const put = (route, patch) => {
    P[route] = { ...(P[route] || {}), ...patch };
  };

  // 行情 observation 按 code 索引（core-chain/source 报价字段：
  // code/price/priceType/at/source/tradeDay + 量额单位）
  const obsByCode = new Map();
  const obsList = Array.isArray(quote.observations)
    ? quote.observations
    : isObj(quote.observations)
      ? Object.entries(quote.observations)
        .map(([code, o]) => (isObj(o) ? { code, ...o } : o))
      : [];
  for (const o of obsList) if (isObj(o) && typeof o.code === 'string') {
    const row = presentRow('observation', o,
      ['priceType', 'volume', 'volumeUnit', 'amount', 'amountUnit']);
    obsByCode.set(o.code, row);
  }
  const withQuote = row => {
    if (!isObj(row)) return row;
    if (isObj(row.currentCardObservation?.quote)) return row;
    const q = obsByCode.get(row.code);
    return q ? { ...row, currentCardObservation: { quote: q } } : row;
  };
  const candidateRows = (rows, keep = []) => Array.isArray(rows)
    ? rows.map(r => withQuote(presentRow('candidate', r, keep))) : null;
  const poolPayload = (pool, ids, quoteIds = []) => {
    const itemsRaw = Array.isArray(pool) ? pool : pool?.items;
    if (!Array.isArray(itemsRaw)) { miss(ids, 'archive 候选行 items'); return null; }
    const items = candidateRows(itemsRaw, ['hit']);
    const out = { items,
      count: fin(pool?.count) ? pool.count : items.length };
    for (const k of ['boardFallback', 'note', 'marketFrozen',
      'freezeUnavailable', 'snapshotRetained', 'snapshotDay',
      'hasMore', 'nextCursor', 'generatedAt'])
      if (isObj(pool) && k in pool) out[k] = pool[k];
    for (const id of quoteIds)
      if (items.some(r => !isObj(r?.currentCardObservation?.quote)
        && r?.currentCardObservation?.quote !== null))
        miss(id, 'quote.observations 该行报价（code/price/priceType/at/source/tradeDay）');
    note(ids, 'archive 候选行 + quote.observations');
    return out;
  };

  // ---- /api/diag：FD006 + C3 FD004/FD005 ----
  const diag = isObj(back.diag) ? back.diag : null;
  if (diag) {
    const out = {};
    if (fin(diag.at)) out.at = diag.at;
    if (isObj(diag.financial)) {
      out.financial = stripSecrets(diag.financial);
      note('FD006', 'backend.diag.financial');
    } else miss('FD006', 'backend.diag.financial');
    if (isObj(diag.backoff)) {
      const r = p2aProducers.FD004({ now, ...diag.backoff });
      if (r.state === 'produced') { out.backoff = r.value; note('FD004', 'backend.diag.backoff 失败计数'); }
      else miss('FD004', `backoff 输入 ${r.missing.join('/')}`);
    } else miss('FD004', 'backend.diag.backoff{failures,...}');
    if (isObj(diag.dayGuard)) {
      const r = p2aProducers.FD005(diag.dayGuard);
      if (r.state === 'produced') { out.dayGuard = r.value; note('FD005', 'backend.diag.dayGuard 日历'); }
      else miss('FD005', `dayGuard 输入 ${r.missing.join('/')}`);
    } else miss('FD005', 'backend.diag.dayGuard{tradingDay,calendarDay,isTradingDay,checkedAt}');
    put('/api/diag', out);
  } else miss(['FD006', 'FD004', 'FD005'], 'backend.diag');

  // ---- /api/state：FD138/FD140/FD141/FD149/FD150 ----
  {
    const out = {};
    const breadth = isObj(quote.breadth) ? quote.breadth : null;
    const upRatio = breadth ? ratePct(breadth.upCount, breadth.sampleSize) : null;
    if (tradeDay) out.marketClock = { day: tradeDay,
      ...(typeof back.trading === 'boolean' ? { trading: back.trading }
        : typeof diag?.dayGuard?.isTradingDay === 'boolean'
          ? { trading: diag.dayGuard.isTradingDay } : {}) };
    const dashboard = {};
    if (fin(quote.observedAt)) dashboard.observedAt = quote.observedAt;
    if (upRatio !== null) dashboard.mood = { upRatio };
    if (Array.isArray(quote.indices) && quote.indices.length) {
      // 检查原始指数信封，避免投影后丢失拒绝或模拟标志。独立供数的
      // K 线、股票与宽度不参与指数判定。
      const fields = Object.getOwnPropertyDescriptors(quote);
      for (const key of ['kline', 'observations', 'breadth']) delete fields[key];
      const envelope = Object.create(Object.getPrototypeOf(quote), fields);
      if (payloadRejection(envelope) || observationSimulated('/api/state', { dashboard: envelope })
          || ['verifiedLive','canTrade','canNotify'].some(k => k in envelope && envelope[k] !== false)) {
        miss('FD138', 'quote.indices 为拒绝或模拟包，未供数');
      } else {
        dashboard.indices = quote.indices.map(r => stripSecrets(r));
        // stocksAt 对应的 observedAt 与指数批次独立，严禁代填。
        if ('indexObservedAt' in quote) dashboard.indexObservedAt = quote.indexObservedAt;
        let needsClock = false;
        for (const [i, r] of quote.indices.entries()) {
          const native = typeof r?.code === 'string' && /^[01]\.\d{6}$/.test(r.code);
          if (native) needsClock = true;
          const required = native
            ? ['code', 'name', 'price', 'pct', 'tradeDate', 'quoteAt', 'receivedAt', 'quoteSource', 'quoteStatus']
            : ['key', 'name', 'price', 'prevClose', 'date'];
          for (const k of required)
            if (!isObj(r) || r[k] == null) miss('FD138', `quote.indices[${i}].${k}`);
        }
        if (needsClock && !Number.isSafeInteger(quote.indexObservedAt)) miss('FD138', 'quote.indexObservedAt');
        note('FD138', 'quote.indices 指数行情');
      }
    } else miss('FD138', 'quote.indices');
    if (Array.isArray(arch.dashboardRows)) {
      dashboard.rows = candidateRows(arch.dashboardRows);
      note('FD140', 'archive.dashboardRows + quote.observations');
    } else miss('FD140', 'archive.dashboardRows');
    if (Object.keys(dashboard).length) out.dashboard = dashboard;
    if (Array.isArray(arch.radarItems)) {
      out.opportunityRadar = { items: arch.radarItems.map(r =>
        presentRow('signal', r, ['type', 'at', 'severity'])) };
      arch.radarItems.forEach((r, i) => {
        if (!isObj(r) || !('type' in r) || !('at' in r))
          miss('FD141', `archive.radarItems[${i}].type/at`);
      });
      note('FD141', 'archive.radarItems');
    } else miss('FD141', 'archive.radarItems');
    if (isObj(arch.closeSession)) {
      out.closeSession = stripSecrets(arch.closeSession);
      if (!('tradeDate' in arch.closeSession)) miss('FD149', 'archive.closeSession.tradeDate');
      else note('FD149', 'archive.closeSession');
      if (!isObj(arch.closeSession.cards)) miss('FD150', 'archive.closeSession.cards');
      else note('FD150', 'archive.closeSession.cards');
    } else miss(['FD149', 'FD150'], 'archive.closeSession');
    if (Object.keys(out).length) put('/api/state', out);
  }

  // ---- watch：FD160/FD161 ----
  if (Array.isArray(arch.watchItems)) {
    const items = arch.watchItems.map(r => {
      if (!isObj(r)) return r;
      const row = presentRow('candidate', r);
      if ('condition' in r && r.condition != null) {
        const c = priceCondition(r.condition);
        if (c.state === 'produced') row.condition = c.value;
        else miss('FD161', `watch condition ${c.missing.join('/')}`);
      }
      return row;
    });
    arch.watchItems.forEach((r, i) => {
      if (!isObj(r) || typeof r.name !== 'string' || !r.name)
        miss('FD160', `archive.watchItems[${i}].name（名册名称）`);
    });
    note(['FD160', 'FD161'], 'archive.watchItems + priceCondition');
    put('/api/fast-stock-moves/watch',
      { items, ...(fin(arch.watchLimit) ? { limit: arch.watchLimit } : {}) });
  } else miss(['FD160', 'FD161'], 'archive.watchItems');

  // ---- shortline：FD116 + C3 FD118/FD119 ----
  {
    const out = {};
    const sl = isObj(arch.shortline) ? arch.shortline : {};
    const cands = arch.shortlineCandidates ?? sl.candidates;
    if (Array.isArray(cands)) {
      out.candidates = candidateRows(cands);
      note('FD116', 'archive.shortlineCandidates + quote.observations');
    } else miss('FD116', 'archive.shortlineCandidates');
    if (fin(sl.generatedAt)) out.generatedAt = sl.generatedAt;
    for (const k of ['marketFrozen', 'freezeUnavailable',
      'snapshotRetained', 'snapshotDay'])
      if (k in sl) out[k] = sl[k];
    if (isObj(back.timing)) {
      const r = p2aProducers.FD118(back.timing);
      if (r.state === 'produced') { out.timing = r.value; note('FD118', 'backend.timing 时段'); }
      else miss('FD118', `timing 输入 ${r.missing.join('/')}`);
    } else miss('FD118', 'backend.timing{tradeDay,phase,observedAt,source}');
    const breadth = isObj(quote.breadth) ? quote.breadth : null;
    if (breadth) {
      const r = p2aProducers.FD119({ tradeDay, ...breadth });
      if (r.state === 'produced') { out.cycle = r.value; note('FD119', 'quote.breadth 全市场涨跌家数'); }
      else miss('FD119', `breadth 输入 ${r.missing.join('/')}`);
    } else miss('FD119', 'quote.breadth{upCount,sampleSize,stage,observedAt,source}');
    if (Object.keys(out).length) put('/api/shortline', out);
  }

  // ---- matches：FD173 ----
  // 先核原始归档信封，再投影白名单。拒绝和模拟标记不得在投影中丢失。
  if (isObj(arch.matches) && (payloadRejection(arch.matches) || simulatedMarker(arch.matches))) {
    miss('FD173', 'archive.matches 为拒绝或模拟包，未供数');
  } else if (isObj(arch.matches) && Array.isArray(arch.matches.items)) {
    const m = arch.matches;
    const out = { items: candidateRows(m.items, ['hit', 'quoteSource', 'quoteAt', 'receivedAt',
      'tradeDate', 'tradeDay', 'simulated', 'mock', 'fixture']) };
    for (const k of ['source', 'scope', 'offset', 'limit', 'asOf', 'snapshotDay', 'scanCoverage',
      'snapshotId', 'totalScanned', 'totalStocks',
      'totalSignals', 'hasMore', 'nextCursor', 'completeForScope',
      'liveCertified'])
      if (k in m) out[k] = m[k];
    if (!fin(m.totalSignals)) miss('FD173', 'archive.matches.totalSignals（计数不臆造）');
    if (!fin(m.totalScanned) || !fin(m.totalStocks))
      miss('FD173', 'archive.matches.totalScanned/totalStocks（coverage 分母）');
    note('FD173', 'archive.matches 扫描归档');
    put('/api/v6/matches', out);
  } else miss('FD173', 'archive.matches{items,totalScanned,totalStocks,totalSignals}');

  // ---- 四池：FD178/FD182、FD196/FD200、FD225/FD229、FD243 ----
  const pools = isObj(arch.pools) ? arch.pools : {};
  for (const [key, route, candId, quoteId] of [
    ['quantPicks', '/api/quant-picks', 'FD178', 'FD182'],
    ['auctionResonance', '/api/auction-resonance', 'FD196', 'FD200'],
    ['intradayStrong', '/api/intraday-strong', 'FD225', 'FD229'],
    ['washTrend', '/api/wash-trend', 'FD243', null]]) {
    const payload = poolPayload(pools[key],
      quoteId ? [candId, quoteId] : [candId], quoteId ? [quoteId] : []);
    if (payload) put(route, payload);
  }

  // ---- kline：FD024/FD025 ----
  const kline = quote.kline;
  if (isObj(kline) && (payloadRejection(kline) || observationSimulated('/api/kline', kline))) {
    miss(['FD024', 'FD025'], 'quote.kline 为拒绝或模拟包，未供数');
  } else if (isObj(kline) && 'dataQuality' in kline && (!isObj(kline.dataQuality) ||
      ['amountMethod', 'learningEligible'].some(key => key in kline && key in kline.dataQuality
        && kline[key] !== kline.dataQuality[key]))) {
    miss(['FD024', 'FD025'], 'quote.kline.dataQuality 畸形或与顶层矛盾');
  } else if (isObj(kline) && Array.isArray(kline.rows)) {
    // 生产者在信封绑定 code，在 dataQuality 声明来源及日线定稿情况。
    // 保留原始冲突、撤回和接收时间，交给直读路径同一个 wire08Rows 校验。
    const vetoes = ['receivedAt', 'freshness', 'retracted', 'withdrawn', 'sourceConflict',
      'quoteSourceConflict', 'invalidated', 'amountUnitConflict', 'volumeUnitConflict',
      'identityConflict', 'revoked'];
    const select = (o, keys) => Object.fromEntries(keys.filter(k => k in o).map(k => [k, o[k]]));
    const access = ['verifiedLive', 'canTrade', 'canNotify'];
    const dataQuality = select(kline.dataQuality ?? {}, [...vetoes, ...access,
      'securityIdentity', 'source', 'tradeDate', 'mode', 'frequency', 'priceBasis', 'dailyBarFinalityUsable', 'dailyFinality',
      'missingReason', 'volumeUnit', 'amountUnit', 'amountMethod', 'learningEligible']);
    for (const key of ['amountMethod', 'learningEligible'])
      if (key in kline) dataQuality[key] = kline[key];
    const rows = kline.rows.map((r, i) => {
      if (!isObj(r)) return r;
      const va = klineVolumeAmount(r);
      // 负量、非数不能先转成契约允许的 null。
      const row = { ...stripSecrets(r), ...select(r, access) };
      if (!('volume' in r)) miss('FD024', `quote.kline.rows[${i}].volume`);
      else if (r.volume !== null && !va.value.volumeUnit)
        miss('FD024', `quote.kline.rows[${i}].volumeUnit（单位不猜）`);
      if (!('amount' in r)) miss('FD025', `quote.kline.rows[${i}].amount`);
      else if (r.amount !== null && !va.value.amountUnit)
        miss('FD025', `quote.kline.rows[${i}].amountUnit（单位不猜）`);
      return row;
    });
    if (!dataQuality.amountMethod)
      miss('FD025', 'quote.kline.amountMethod（reported/估算须明示）');
    note(['FD024', 'FD025'], 'quote.kline.rows 量额+单位');
    put('/api/kline', { rows, dataQuality,
      ...select(kline, [...vetoes, ...access, 'code', 'symbol', 'period', 'priceBasis', 'hasMore', 'nextEnd']) });
  } else miss(['FD024', 'FD025'], 'quote.kline{rows,amountMethod}');

  // ---- evidence：C3 FD091 + FD092 ----
  if (isObj(arch.evidence)) {
    const r = p2aProducers.FD091(arch.evidence);
    if (r.state === 'produced') {
      put('/api/research/evidence-workbench', { result: r.value });
      note('FD091', 'archive.evidence');
      if (r.value.mode === 'templates') note('FD092', 'archive.evidence.templates');
      else miss('FD092', 'evidence 非 templates 模式无模板行');
    } else miss(['FD091', 'FD092'], `evidence 输入 ${r.missing.join('/')}`);
  } else miss(['FD091', 'FD092'], 'archive.evidence{mode,...}');

  // ---- capital-policy：FD096 ----
  if (isObj(arch.capitalPolicy)) {
    const n = normalizeObject('capital-policy', arch.capitalPolicy,
      ['mode', 'researchOnly', 'canNotify', 'canTrade']);
    const result = {};
    for (const k of ['mode', 'researchOnly', 'canNotify', 'canTrade'])
      if (k in arch.capitalPolicy) result[k] = arch.capitalPolicy[k];
    if (!Object.keys(result).length)
      miss('FD096', `archive.capitalPolicy ${n.missing.join('/')}`);
    else note('FD096', 'archive.capitalPolicy');
    put('/api/research/deep/capital-policy', { result });
  } else miss('FD096', 'archive.capitalPolicy');

  // ---- receiver focus：FD126 ----
  if (isObj(arch.receiver) && 'focus' in arch.receiver) {
    const f = focusList(arch.receiver.focus);
    if (f.state === 'produced') note('FD126', 'archive.receiver.focus');
    else miss('FD126', `receiver.focus ${f.missing.join('/')}`);
    put('/api/opportunity-radar/receiver', { result: { receiver: {
      ...(arch.receiver.status ? { status: arch.receiver.status } : {}),
      ...(fin(arch.receiver.revision)
        ? { revision: arch.receiver.revision } : {}),
      focus: f.value,
      ...(isObj(arch.receiver.preferences)
        ? { preferences: arch.receiver.preferences } : {}) } } });
  } else miss('FD126', 'archive.receiver.focus（null=未配置须明示）');

  // ---- holdings：FD101/FD105 ----
  if (isObj(arch.holdings) && Array.isArray(arch.holdings.items)) {
    const h = arch.holdings;
    const items = h.items.map(r => {
      const row = presentRow('holding', r, ['quantity', 'qtyShares', 'shares']);
      if (isObj(row) && !('qty' in row) && fin(row.quantity)) row.qty = row.quantity;
      // 行价缺失时用行情 observation 补价（真实行情字段），无则留缺
      if (isObj(row) && !fin(row.price) && obsByCode.get(row.code)?.price)
        row.price = obsByCode.get(row.code).price;
      return row;
    });
    items.forEach((r, i) => {
      if (!isObj(r) || !('qty' in r || 'quantity' in r
        || 'qtyShares' in r || 'shares' in r))
        miss('FD101', `archive.holdings.items[${i}].qty`);
      if (!isObj(r) || !('price' in r))
        miss('FD101', `archive.holdings.items[${i}].price（或 quote.observations）`);
    });
    note('FD101', 'archive.holdings.items + quote.observations 补价');
    const summary = isObj(h.summary) ? { ...h.summary } : {};
    if (!('market' in summary)) {
      const hm = holdingsMarket(items);
      if (hm.state === 'produced') {
        summary.market = hm.value.market;
        note('FD105', 'holdingsMarket Σqty×price 派生');
      } else {
        summary.market = null; // 缺价整项 null，不部分求和冒充总额
        miss('FD105', `holdings 行市值 ${hm.missing.join('/')}`);
      }
    } else note('FD105', 'archive.holdings.summary.market');
    put('/api/holdings', { items, summary,
      ...(isObj(h.cfg) ? { cfg: h.cfg } : {}),
      valuationStatus: h.valuationStatus
        ?? (summary.market === null ? 'incomplete' : undefined),
      brokerVerified: false, canTrade: false });
  } else miss(['FD101', 'FD105'], 'archive.holdings{items}');

  // ---- push-log：FD013 + C3 FD017 ----
  if (isObj(arch.pushLog) && Array.isArray(arch.pushLog.log)) {
    const pl = arch.pushLog;
    const log = pl.log.map(r =>
      presentRow('delivery', r, ['ts', 'time', 'name']));
    log.forEach((r, i) => {
      if (!isObj(r) || !fin(r.ts ?? r.time) || !('status' in r))
        miss('FD013', `archive.pushLog.log[${i}].ts/status`);
    });
    note('FD013', 'archive.pushLog.log 投递归档');
    const cstDay = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
    const sentToday = fin(pl.sentToday) ? pl.sentToday
      : tradeDay ? log.filter(r => fin(r?.ts ?? r?.time)
        && cstDay(r.ts ?? r.time) === tradeDay).length : undefined;
    const out = { log,
      count: fin(pl.count) ? pl.count : log.length,
      shown: fin(pl.shown) ? pl.shown : log.length,
      ...(sentToday !== undefined ? { sentToday } : {}) };
    if (isObj(pl.detail)) {
      const r = p2aProducers.FD017({ detail: pl.detail });
      if (r.state === 'produced') { out.result = r.value; note('FD017', 'archive.pushLog.detail 单条回执'); }
      else miss('FD017', `pushLog.detail ${r.missing.join('/')}`);
    } else miss('FD017', 'archive.pushLog.detail（列表不冒充单条回执）');
    put('/api/push-log', out);
  } else miss(['FD013', 'FD017'], 'archive.pushLog{log,detail}');

  // ---- pick-review：FD157/FD158 ----
  if (isObj(arch.pickReview) && Array.isArray(arch.pickReview.rows)) {
    const pr = arch.pickReview;
    const rows = pr.rows.map((r, i) => {
      if (!isObj(r)) return r;
      const row = { code: r.code,
        ...('name' in r ? { name: r.name } : {}),
        ...('freezeHash' in r ? { freezeHash: r.freezeHash } : {}),
        ...('price' in r ? { price: r.price } : {}),
        ...('priceType' in r ? { priceType: r.priceType } : {}) };
      if (!('price' in r) || !('priceType' in r))
        miss('FD157', `archive.pickReview.rows[${i}].price/priceType`);
      if (Array.isArray(r.windows)) {
        // 窗口只有价无 change 时用 windowReturns 复算，不造收益
        const wr = fin(r.price) ? windowReturns(r.price, r.windows) : null;
        row.windows = r.windows.map((w, j) => {
          if (!isObj(w)) return w;
          const win = { ...stripSecrets(w) };
          if (!('change' in win) && wr?.value?.windows?.[j]
            && fin(wr.value.windows[j].returnPct))
            win.change = wr.value.windows[j].returnPct;
          return win;
        });
        note('FD158', 'archive.pickReview.rows[].windows + windowReturns');
      } else miss('FD158', `archive.pickReview.rows[${i}].windows`);
      return row;
    });
    if (!pr.day) miss(['FD157', 'FD158'], 'archive.pickReview.day');
    else note('FD157', 'archive.pickReview.rows 冻结价');
    put('/api/decision-center/pick-review', { result: {
      day: pr.day ?? null,
      ...(pr.status ? { status: pr.status } : {}),
      ...(fin(pr.asOf) ? { asOf: pr.asOf } : {}), rows } });
  } else miss(['FD157', 'FD158'], 'archive.pickReview{day,rows}');

  // ---- lock/status：FD048-053 ----
  if (isObj(back.lockStatus)) {
    const f = back.lockStatus;
    const r = lockStatus(f);
    if (r.state !== 'produced' && !r.value)
      miss(['FD048', 'FD049', 'FD050', 'FD051', 'FD052', 'FD053'],
        `lockStatus ${r.missing.join('/')}`);
    else {
      put('/api/lock/status', r.value);
      if (!('role' in f)) miss('FD048', 'backend.lockStatus.role');
      if (!('hasPassword' in f)) miss('FD049', 'backend.lockStatus.hasPassword');
      if (!('hasViewPassword' in f)) miss('FD050', 'backend.lockStatus.hasViewPassword');
      if (typeof f.hasBoundPhone !== 'boolean' &&
          (f.hasBoundPhone !== undefined || (!r.value.boundPhone && f.boundPhone !== null)))
        miss(['FD051', 'FD052'], 'backend.lockStatus.hasBoundPhone 或有效掩码');
      if (r.missing.some(m => m.startsWith('hasBoundPhone=')))
        miss(['FD051','FD052'], '绑定状态与掩码冲突');
      if (!('appVer' in f)) miss('FD053', 'backend.lockStatus.appVer');
      for (const m of r.missing) {
        if (m === 'role') miss('FD048', 'lockStatus.role 真值');
        if (m === 'boundPhone') miss('FD052', 'lockStatus 掩码/内部明文');
        if (m === 'appVer') miss('FD053', 'lockStatus.appVer 真值');
      }
      note(['FD048', 'FD049', 'FD050', 'FD051', 'FD052', 'FD053'],
        'backend.lockStatus 标志投影（明文不出包）');
    }
  } else miss(['FD048', 'FD049', 'FD050', 'FD051', 'FD052', 'FD053'],
    'backend.lockStatus 标志');

  // ---- lock/phone：FD077-079 ----
  if (isObj(back.lockPhone)) {
    const r = lockPhone(back.lockPhone);
    if (!r.value) miss(['FD077', 'FD078', 'FD079'],
      `lockPhone ${r.missing.join('/')}`);
    else {
      put('/api/lock/phone', r.value);
      if (typeof back.lockPhone.bound !== 'boolean' &&
          (back.lockPhone.bound !== undefined || (!r.value.masked && back.lockPhone.masked !== null)))
        miss(['FD077','FD078'], 'backend.lockPhone.bound 或有效掩码');
      if (r.missing.some(m => m.startsWith('bound=')))
        miss(['FD077','FD078'], '绑定状态与掩码冲突');
      if (r.missing.some(m => m.startsWith('ownershipVerified')))
        miss('FD079', '不接受所有权自证');
      for (const m of r.missing)
        if (m === 'masked') miss('FD078', 'lockPhone 掩码/内部明文');
      note(['FD077', 'FD078', 'FD079'], 'backend.lockPhone 标志投影');
    }
  } else miss(['FD077', 'FD078', 'FD079'], 'backend.lockPhone 标志');

  // ---- lock/devices：FD080-084 ----
  const devices = Array.isArray(back.devices) ? back.devices : back.devices?.items;
  const idleHours = back.viewIdleHours === undefined ? back.devices?.viewIdleHours : back.viewIdleHours;
  if (Array.isArray(devices) && !payloadRejection(back.devices) && !simulatedMarker(back.devices)
      && (back.devices.viewIdleHours === undefined || back.devices.viewIdleHours === idleHours)) {
    const r = lockDevices(devices, idleHours, now);
    if (!r.value || r.missing.length) miss(['FD080', 'FD081', 'FD082', 'FD083', 'FD084'],
      `devices ${r.missing.join('/')}`);
    else {
      put('/api/lock/devices', r.value);
      devices.forEach((d, i) => {
        if (!isObj(d) || !d.id) miss('FD080', `backend.devices[${i}].id`);
        if (!isObj(d) || !d.role) miss('FD081', `backend.devices[${i}].role`);
        if (!isObj(d) || !fin(d.ts)) miss(['FD082', 'FD083'], `backend.devices[${i}].ts`);
      });
      if (!fin(idleHours)) miss(['FD083', 'FD084'], 'backend.viewIdleHours');
      note(['FD080', 'FD081', 'FD082', 'FD083', 'FD084'],
        'backend.devices + idleLeftHours 派生');
    }
  } else miss(['FD080', 'FD081', 'FD082', 'FD083', 'FD084'],
    'backend.devices + viewIdleHours');

  // ---- config：FD259/FD260/FD262/FD263 + C3 FD261 ----
  if (isObj(back.config)) {
    const cfg = back.config;
    const role = back.role ?? cfg.role ?? back.lockStatus?.role;
    const r = configProjection(cfg, role);
    if (!r.value) miss(['FD259', 'FD260', 'FD262', 'FD263', 'FD261'],
      `config ${r.missing.join('/')}`);
    else {
      const out = { ...r.value };
      // investmentAssistant 以 C3 生产者为准单独判定供数
      if (isObj(cfg.investmentAssistant)) {
        const ia = p2aProducers.FD261(cfg.investmentAssistant);
        if (ia.state === 'produced') {
          out.investmentAssistant = ia.value;
          note('FD261', 'backend.config.investmentAssistant 偏好');
        } else {
          delete out.investmentAssistant;
          miss('FD261', `investmentAssistant ${ia.missing.join('/')}`);
        }
      } else {
        delete out.investmentAssistant;
        miss('FD261', 'backend.config.investmentAssistant');
      }
      put('/api/config', out);
      if (!fin(cfg.revision)) miss(['FD259', 'FD260'], 'backend.config.revision');
      else note(['FD259', 'FD260'], 'backend.config.revision + role 派生 writable');
      if (!isObj(cfg.cfgSet)) miss('FD262', 'backend.config.cfgSet');
      else note('FD262', 'backend.config.cfgSet');
      if (!isObj(cfg.cfgRange)) miss('FD263', 'backend.config.cfgRange');
      else note('FD263', 'backend.config.cfgRange');
      for (const m of r.missing)
        if (m.includes('超出cfgRange')) miss(['FD262', 'FD263'], m);
    }
  } else miss(['FD259', 'FD260', 'FD262', 'FD263', 'FD261'],
    'backend.config');

  const suppliedIds = P2A_COMPLEX52_IDS.filter(id => !missing.has(id));
  return { payloadByRoute: P, suppliedIds,
    missingInputs: Object.fromEntries(missing),
    producerTrace: Object.fromEntries(trace),
    provenance: s.provenance ?? null,
    countsAsReal: false, responseVerified: false, success: false,
    acceptance: 'not-formally-accepted' };
}

// 统一供数判定：producer 组装 -> complex52 深消费 + fdget158
// 形状判定双读 -> 逐组可转完整候选报告。convertibleCandidate
// = 组内每条 supplied 且深消费 consumed/ok-null 且 fdget158
// 形状不 invalid/missing；仍待真实回包核验+中央裁决才转完整。
export function feedP2A52FromProducers(sources = {}, rawCtx = {}) {
  const ctx = isObj(rawCtx) ? rawCtx : {};
  const produced = produceP2A52Payloads(sources, ctx);
  const s = isObj(sources) ? sources : {};
  const matches = produced.payloadByRoute['/api/v6/matches'];
  const judgeCtx = {
    now: fin(ctx.now) ? ctx.now : fin(s.now) ? s.now : Date.now(),
    tradeDay: ctx.tradeDay ?? s.tradeDay,
    roster: ctx.roster ?? s.roster,
    totalStocks: ctx.totalStocks ?? s.totalStocks
      ?? (!isSixRulePage(matches) && fin(matches?.totalStocks) ? matches.totalStocks : undefined),
    ...(ctx.requestCode || ctx.code
      ? { requestCode: ctx.requestCode ?? ctx.code } : {}),
  };
  const deep = consumeComplex52(produced.payloadByRoute, judgeCtx);
  const deepById = new Map(deep.rows.map(r => [r.id, r]));
  const specById = new Map(P2A_FDGET158.map(x => [x.id, x]));
  const rows = P2A_COMPLEX52_IDS.map(id => {
    const spec = specById.get(id);
    const shape = extractField(
      produced.payloadByRoute[spec.route] ?? {}, id, judgeCtx);
    const d = deepById.get(id);
    const missIn = produced.missingInputs[id] || [];
    const supplied = missIn.length === 0;
    // FD161 condition 契约可省略：部分行无 condition 时 fdget158
    // 展开提取记 missing，属合法省略，深消费 consumed 为准，
    // 不作形状阻断；其余字段形状 missing/invalid 一律阻断。
    const shapeBlocked = ['invalid', 'missing', 'rejected']
      .includes(shape.state)
      && !(id === 'FD161' && shape.state === 'missing');
    const blockers = [
      ...missIn.map(m => `缺供数输入：${m}`),
      ...(supplied && !['consumed', 'ok-null'].includes(d.state)
        ? [`深消费 ${d.state}：${d.issues.join('；')}`] : []),
      ...(supplied && shapeBlocked
        ? [`fdget158 形状 ${shape.state}：${shape.issues.join('；')}`] : []),
    ];
    return { id, route: spec.route, path: spec.path,
      producer: produced.producerTrace[id]
        || PRODUCER_REGISTRY[id]?.producer || null,
      supplied, missingInputs: missIn,
      deepState: d.state, shapeState: shape.state,
      convertibleCandidate: supplied
        && ['consumed', 'ok-null'].includes(d.state)
        && !shapeBlocked,
      blockers, issues: d.issues, success: false,
      responseVerified: false };
  });
  const rowById = new Map(rows.map(r => [r.id, r]));
  const groups = P2A52_GROUPS.map(g => {
    const mine = g.ids.map(id => rowById.get(id));
    return { group: g.group, total: g.ids.length,
      supplied: mine.filter(r => r.supplied).length,
      consumed: mine.filter(r => r.deepState === 'consumed').length,
      okNull: mine.filter(r => r.deepState === 'ok-null').length,
      convertible: mine.filter(r => r.convertibleCandidate).length,
      convertibleCandidate: mine.every(r => r.convertibleCandidate),
      blockerIds: mine.filter(r => !r.convertibleCandidate)
        .map(r => r.id),
      rows: mine };
  });
  const tally = ids => {
    const mine = ids.map(id => rowById.get(id));
    return { total: ids.length,
      supplied: mine.filter(r => r.supplied).length,
      consumed: mine.filter(r => r.deepState === 'consumed').length,
      okNull: mine.filter(r => r.deepState === 'ok-null').length,
      convertible: mine.filter(r => r.convertibleCandidate).length,
      blockerIds: mine.filter(r => !r.convertibleCandidate)
        .map(r => r.id) };
  };
  return { total: 52, b4: tally(P2A_B4_IDS), c3: tally(P2A_C3_IDS),
    groups, rows, payloadByRoute: produced.payloadByRoute,
    suppliedIds: produced.suppliedIds,
    missingInputs: produced.missingInputs,
    producerTrace: produced.producerTrace,
    rosterProvided: isObj(judgeCtx.roster)
      && Object.keys(judgeCtx.roster).length > 0,
    provenance: produced.provenance,
    countsAsReal: false, responseVerified: false, success: false,
    acceptance: 'not-formally-accepted',
    note: '可转完整候选=供数+深消费+形状判定三齐；转完整仍待'
      + '真实回包核验与中央裁决，本入口不自证真实、不签收' };
}

// Recorded market observations are evidence of values, never of account
// state, scanner membership, market coverage, or a successful server call.
export const B4_MARKET_EVIDENCE = Object.freeze({
  FD024:'strong', FD025:'strong', FD116:'strong', FD138:'strong',
  FD141:'strong', FD160:'strong', FD243:'strong',
  FD140:'sample-pool', FD178:'sample-pool', FD182:'sample-pool',
  FD196:'sample-pool', FD200:'sample-pool', FD225:'sample-pool',
  FD229:'sample-pool', FD161:'weak-omitted-condition',
  FD173:'undetermined-coverage',
});
export const B4_MARKET_IDS = Object.freeze(Object.keys(B4_MARKET_EVIDENCE));
export const B4_BACKEND_IDS = Object.freeze(P2A_B4_IDS.filter(id => !B4_MARKET_IDS.includes(id)));
export const B4_BACKEND_MISSING = Object.freeze(Object.fromEntries(
  P2A_FDGET158.filter(r => B4_BACKEND_IDS.includes(r.id))
    .map(r => [r.id, '历史行情无法提供后端字段 ' + r.route + ' ' + r.path])));

export function marketSourcesFromHistory(history) {
  if (!isObj(history) || payloadRejection(history) || simulatedMarker(history)) return {};
  const {tradeDay, fetchedAt, klineCode} = history;
  const now = Date.parse(fetchedAt);
  if (!Number.isFinite(now) || !/^\d{4}-\d\d-\d\d$/.test(tradeDay)) return {};
  const quote = {}, archive = {}, roster = isObj(history.roster) ? {...history.roster} : {};
  const rows = x => Array.isArray(x) ? x.filter(isObj) : [];
  const stocks = rows(history.stocks);
  const indices = rows(history.indices);
  if (indices.length) quote.indices = indices.map(({symbol, name, price, prevClose, date}) =>
    ({key:symbol, name, price, prevClose, date}));
  if (stocks.length) {
    quote.observations = stocks.map(q => ({
      code:q.code, price:q.price, priceType:q.time >= '15:00:00' ? 'close' : 'latest', source:'sina',
      tradeDay:q.date, at:Date.parse(q.date+'T'+q.time+'+08:00'),
      volume:q.volume, volumeUnit:'shares', amount:q.amount, amountUnit:'CNY',
    }));
    for (const q of stocks) if (!Object.hasOwn(roster,q.code)) roster[q.code] = q.name;
    const samples = stocks.map(({code,name,price,prevClose}) => ({
      code,name,price,source:'sina',changePct:fin(price) && fin(prevClose) && prevClose > 0
        ? (price / prevClose - 1) * 100 : null,
    }));
    archive.dashboardRows = samples;
    const current = samples.filter((_,i) => stocks[i].date === tradeDay);
    if (current.length) archive.pools = {quantPicks:current, auctionResonance:current, intradayStrong:current};
  }
  const events = [];
  for (const [type, pool] of [['limit-up',history.ztPool],['broken-limit',history.zbPool]]) {
    for (const r of rows(pool)) {
      const hhmmss = String(r.fbt).padStart(6,'0');
      events.push({code:r.c, name:r.n, type,
        at:Date.parse(tradeDay+'T'+hhmmss.slice(0,2)+':'+hhmmss.slice(2,4)+':'+hhmmss.slice(4)+'+08:00'),
        price:fin(r.p) ? r.p / 1000 : null, changePct:r.zdp, source:'eastmoney'});
    }
  }
  if (events.length) {
    archive.radarItems = events;
    archive.watchItems = events.map(({code,name}) => ({code,name}));
    archive.shortlineCandidates = events;
    archive.pools = {...archive.pools,washTrend:events};
    archive.matches = {items:events,totalSignals:events.length};
  }
  const daily = rows(history.dayK);
  if (daily.length) {
    const q = stocks.find(s => s.code === klineCode && s.date === tradeDay);
    const number = v => fin(v) ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : null;
    const bars = daily.map(({day,open,high,low,close,volume}) => ({
      code:klineCode, date:day, open:number(open), high:number(high), low:number(low), close:number(close),
      volume:number(volume), volumeUnit:'shares', amountUnit:'CNY',
      amount:day === tradeDay && fin(q?.amount) && q.price === number(close) ? q.amount : null,
    }));
    quote.kline = {code:klineCode,rows:bars,amountMethod:bars.at(-1).amount == null ? null : 'reported'};
  }
  return {tradeDay,now,roster,quote,archive,provenance:'adapter-mapped'};
}

export function feedB4MarketHistory(history) {
  const fed = feedP2A52FromProducers(marketSourcesFromHistory(history));
  const rows = fed.rows.filter(r => P2A_B4_IDS.includes(r.id)).map(r => ({
    ...r, evidence:B4_MARKET_EVIDENCE[r.id], missingReason:B4_BACKEND_MISSING[r.id] ?? r.missingInputs.join('/'),
  }));
  const ids = predicate => rows.filter(predicate).map(r => r.id);
  const consumed = ids(r => r.supplied && r.deepState === 'consumed');
  const category = evidence => consumed.filter(id => B4_MARKET_EVIDENCE[id] === evidence);
  return {total:rows.length,rows,consumed,payloadByRoute:fed.payloadByRoute,
    strong:category('strong'),samplePool:category('sample-pool'),weak:category('weak-omitted-condition'),
    convertibleCandidates:ids(r => r.convertibleCandidate),
    missing:ids(r => r.deepState === 'missing'),undetermined:ids(r => r.deepState === 'undetermined'),
    other:ids(r => !['consumed','missing','undetermined'].includes(r.deepState)),
    success:false,countsAsReal:false,responseVerified:false};
}
