import {checkedIndexClose} from './reference-index-read.mjs';
// P2-A 复杂52 字段深消费接卡片证据（2026-12-19，#1149 独占文件，未推送未合并未部署不签收）
// 红队P2-A高1-3整改：零行ok-empty不consumed、count对账、旧日期/
// snapshotRetained stale、roster核存在与名称、裸code行undetermined。
// 此前复杂52 在 muse-p2a-fdget158 只判存在/形状 state=needs-backend。本模块复用已有
// 子键契约把能离线消费的推进到 consumed（子键校验+证据提取），子键契约在现有代码中
// 无依据的仍 needs-backend 并只给键名证据，绝不臆造后端真值：
//   wire08 九条      -> muse-batch72-wire08 adaptWire08（单位/定键/串股/复算）
//   候选整行/信号    -> code 六位去重、count 复核（poolBoard/matchesView 口径）；
//                       雷达 signal type/at/severity（radarEvents 口径）
//   持仓/推送        -> holdingsView 子键（code/qty/price）、pushLogView 状态归一 tally
//   复盘 windows     -> wire06 days 期限键 + change/state
//   权限/配置标量    -> lockView/devicesView/configView 子键 + 跨字段一致性
//   对象类           -> 仅键名/计数证据（financial.error、closeSession.tradeDate/
//                       cards 键、capital-policy 安全三件为已有依据，其余待后端样本）
// consumed 只表示离线子键消费成立；真实回包未验，success/responseVerified 恒 false。
import { P2A_FDGET158, P2A_REMAINING_COMPLEX_IDS, isSixRulePage } from './muse-p2a-fdget158.mjs';
import { adaptWire08, WIRE08_IDS } from './muse-batch72-wire08.mjs';
import { p2aSpecsForCard, p2aSnapshotIssue, p2aRosterIssue,
  p2aCountIssue, p2aCoverageIssue, p2aBareCandidateRow,
  p2aPayloadTimeIssue, p2aNormDay, p2aTradeDay, p2aTradeDayIssue,
  p2aRefDay, p2aDayStartMs, p2aCstDay, p2aNow }
  from './muse-p2a-card-candidate.mjs';
import { payloadRejection, simulatedMarker, observationSimulated } from './muse-wiring-state.mjs';
import { holdingsView, lockView, devicesView, configView } from './muse-wiring-batch15.mjs';
import { pushLogView } from './muse-wiring-batch16.mjs';
import { readP2aField, P2A7_IDS, P2A7_CONTRACTS } from './muse-backend-producers.mjs';

export const P2A_COMPLEX52_IDS = P2A_REMAINING_COMPLEX_IDS;
const SPECS = P2A_FDGET158.filter(s => s.complexity === 'complex');
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const day10 = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))
  && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const keyNames = o => (isObj(o) ? Object.keys(o).sort() : []);

function row(spec, state, evidence = {}, issues = []) {
  return { id: spec.id, route: spec.route, path: spec.path, type: spec.type,
    permission: spec.permission, complexity: 'complex', state, evidence,
    issues, success: false, responseVerified: false };
}
const missing = (spec, why) => row(spec, 'missing', {}, [why || '字段缺失（非 null、非空）']);
const invalid = (spec, issues, evidence = {}) => row(spec, 'invalid', evidence, issues);
const consumed = (spec, evidence, issues = []) => row(spec, 'consumed', evidence, issues);
const needsBackend = (spec, evidence, why) => row(spec, 'needs-backend', evidence,
  [why || '子键契约无现有代码依据，待后端真回包样本，不计完成']);
// 红队高1-3：零行单列 ok-empty（合法零结果但不 consumed、gate 不开）；
// 证据未齐（裸行/roster 未覆盖/无交易日）记 undetermined；旧日期 stale。
const okEmpty = (spec, evidence = {}) => row(spec, 'ok-empty',
  { ...evidence, rowCount: evidence.rowCount ?? 0 },
  ['零行（ok-empty）：合法零结果与有行已消费分开记，不开 gate']);
const undetermined = (spec, evidence, issues) =>
  row(spec, 'undetermined', evidence, issues);
const staleRow = (spec, evidence, issues) => row(spec, 'stale', evidence, issues);
// 分级收集：invalid > stale > undetermined > consumed
function graded(spec, evidence, buckets) {
  if (buckets.invalid?.length) return invalid(spec, buckets.invalid, evidence);
  if (buckets.stale?.length) return staleRow(spec, evidence, buckets.stale);
  if (buckets.undetermined?.length)
    return undetermined(spec, evidence, buckets.undetermined);
  return consumed(spec, evidence, buckets.notes || []);
}
const pushIssue = (buckets, hit) => {
  if (hit) (buckets[hit.state] ??= []).push(hit.issue);
};

// ---- 日期契约（P2-A45，FD173/161/126 等无日期字段契约者）：后端
// 契约无日期字段时不臆造必填，如实 dated=false；但载荷/行/子对象
// 一旦自带日期键，畸形 invalid、旧于交易日 stale、未来 invalid，
// 不得静默忽略后冒充新鲜。binding 日键（tradeDay/date/day/
// tradeDate/snapshotDay）须与参考交易日一致；freshness 时点键
// （at/ts/generatedAt/observedAt/asOf）须落在交易日；
// createdAt/updatedAt 为设置/更新时刻，只判畸形与未来、不判旧。
// snapshotDay 由 p2aSnapshotIssue 管（保留/滞后口径不同），不在此列
const DAY_KEYS = ['tradeDay', 'tradeDate', 'date', 'day'];
const EPOCH_KEYS = ['at', 'ts', 'generatedAt', 'observedAt', 'asOf'];
const STAMP_KEYS = ['createdAt', 'updatedAt'];
function dateContract(buckets, obj, ctx, label, skip = []) {
  let dated = false;
  if (!isObj(obj)) return dated;
  const ref = p2aRefDay(ctx), now = p2aNow(ctx);
  for (const k of DAY_KEYS) {
    const v = obj[k];
    if (v === undefined || v === null || v === '') continue;
    const d = p2aNormDay(v);
    if (!d) pushIssue(buckets, { state: 'invalid',
      issue: `${label}${k} 非合法日期，日期契约不成立` });
    else if (d !== ref) pushIssue(buckets,
      { state: d < ref ? 'stale' : 'invalid',
        issue: `${label}${k}=${d} 与交易日 ${ref} 不一致` });
    else dated = true;
  }
  for (const k of [...EPOCH_KEYS, ...STAMP_KEYS]) {
    if (skip.includes(k)) continue;
    const v = obj[k];
    if (v === undefined || v === null || v === '') continue;
    const t = fin(v) ? v : typeof v === 'string' ? Date.parse(v) : NaN;
    if (!Number.isFinite(t) || t <= 0)
      pushIssue(buckets, { state: 'invalid',
        issue: `${label}${k} 非合法时点，日期契约不成立` });
    else if (t > now + 60000)
      pushIssue(buckets, { state: 'invalid',
        issue: `${label}${k} 在未来` });
    else if (EPOCH_KEYS.includes(k) && t < p2aDayStartMs(ref))
      pushIssue(buckets, { state: 'stale',
        issue: `${label}${k} 旧于交易日 ${ref}，记 stale` });
    else if (EPOCH_KEYS.includes(k)) dated = true;
  }
  return dated;
}
// 无可信 tradeDay 时无日期锚点：有行字段记 undetermined 不 consumed
function trustedDayIssue(buckets, ctx) {
  if (!p2aTradeDay(ctx))
    pushIssue(buckets, { state: 'undetermined',
      issue: `ctx 无可信 tradeDay（${p2aTradeDayIssue(ctx) || 'missing'}），`
        + '新鲜度未判定，不 consumed（fail-closed）' });
}

// ---- wire08 九条：payloadByRoute -> adaptWire08 入参映射（复用，不重实现单位归一）
export function wire08Rows(P, ctx) {
  const state = P['/api/state'] || {}, watch = P['/api/fast-stock-moves/watch'] || {};
  const kline = P['/api/kline'] || {}, holdings = P['/api/holdings'] || {};
  const review = P['/api/decision-center/pick-review'] || {};
  const input = {
    indices: state.dashboard?.indices,
    indexObservedAt: state.dashboard?.indexObservedAt,
    watchItems: watch.items,
    klineRows: kline.rows,
    klineAmountMethod: kline.dataQuality?.amountMethod,
    holdingsSummary: isObj(holdings.summary)
      ? { ...holdings.summary, valuationStatus: holdings.valuationStatus } : undefined,
    // holdingsView 认 qty/quantity，wire08 认 qtyShares/shares：映射层对齐，不改任一契约
    holdingsItems: Array.isArray(holdings.items) ? holdings.items.map(r => isObj(r)
      ? { ...r, qtyShares: r.qtyShares ?? r.shares ?? r.qty ?? r.quantity } : r) : holdings.items,
    pickReview: review.result,
    pools: { FD182: P['/api/quant-picks'], FD200: P['/api/auction-resonance'],
      FD229: P['/api/intraday-strong'] },
  };
  const out = new Map();
  for (const r of adaptWire08(input, ctx)) {
    const spec = SPECS.find(s => s.id === r.id);
    const ev = { unit: r.unit, counts: r.counts || null, notes: r.notes || [] };
    // 红队高2/3 叠加守卫（wire08 本体不改）：roster 存在/名称、旧快照、
    // count 对账、旧日期、无交易日 quote 未判定。只降级不升级。
    const buckets = {};
    const rosterRows = (rows) => {
      if (!Array.isArray(rows)) return;
      for (const it of rows) if (isObj(it) && code6(it.code))
        pushIssue(buckets, p2aRosterIssue(it.code, it.name, ctx));
    };
    if (r.id === 'FD138') {
      pushIssue(buckets, p2aSnapshotIssue(state, ctx));
      if ([state, state.dashboard].some(x => x && ['canTrade','canNotify','verifiedLive']
          .some(key => x[key] != null && x[key] !== false)))
        pushIssue(buckets, { state:'invalid', issue:'指数观察不可声明实盘授权' });
      const mcDay = p2aNormDay(state.marketClock?.day);
      const receipt = checkedIndexClose(state,p2aRefDay(ctx),p2aNow(ctx));
      if (state.dashboard?.historicalOnly && !receipt)
        pushIssue(buckets,{state:'invalid',issue:'指数收盘凭证与复盘批次不一致'});
      if (!receipt && mcDay && mcDay !== p2aRefDay(ctx))
        pushIssue(buckets, { state: mcDay < p2aRefDay(ctx) ? 'stale' : 'invalid',
          issue: `marketClock.day ${mcDay} 与交易日 ${p2aRefDay(ctx)} 不一致` });
    } else if (r.id === 'FD160') {
      rosterRows(watch.items);
      pushIssue(buckets, p2aPayloadTimeIssue(watch, ctx));
    } else if (r.id === 'FD024' || r.id === 'FD025') {
      const rows = Array.isArray(kline.rows) ? kline.rows : [];
      rosterRows(rows);
      // The server normally binds identity on the envelope, not on every bar.
      const ids = [kline, ...rows].flatMap(x => [x?.code, x?.symbol]).filter(v => v != null);
      const req = ctx?.requestCode ?? ctx?.code;
      const quality = kline.dataQuality;
      const identity = quality?.securityIdentity;
      const now = p2aNow(ctx);
      const vetoes = ['retracted','withdrawn','sourceConflict','quoteSourceConflict','invalidated',
        'amountUnitConflict','volumeUnitConflict','identityConflict','revoked','canTrade','canNotify','verifiedLive'];
      if ([kline, quality, ...rows].some(x => x && (vetoes.some(k => x[k] != null && x[k] !== false)
          || x.freshness === 'future' || (x.receivedAt != null &&
           (!Number.isSafeInteger(x.receivedAt) || x.receivedAt <= 0 || x.receivedAt > now)))))
        pushIssue(buckets, { state: 'invalid', issue: 'K 线证据已撤回、存在冲突或接收时间无效' });
      if (rows.some(x => ['amountUnit','amountMethod','volumeUnit'].some(k =>
          x?.[k] != null && quality?.[k] != null && x[k] !== quality[k])))
        pushIssue(buckets, { state: 'invalid', issue: 'K 线行与来源单位或统计方法矛盾' });
      if (quality != null && !isObj(quality))
        pushIssue(buckets, { state: 'invalid', issue: 'K 线质量声明格式异常' });
      if (rows.some(x => (x?.periodComplete != null && x.periodComplete !== true) ||
           (x?.period != null && x.period !== 'day')))
        pushIssue(buckets, { state: 'undetermined', issue: '日线尚未收齐或周期不匹配' });
      if (['mode','frequency','dailyBarFinalityUsable','dailyFinality','cacheLayer'].some(key => quality?.[key] != null)
          || rows.some(x => x?.periodComplete != null)) {
        const lastDay = p2aNormDay(rows.at(-1)?.date);
        if (quality?.mode !== 'historical-bars' || quality.frequency !== '1d' ||
            typeof quality.source !== 'string' || !quality.source.trim() ||
            !quality.receivedAt || !quality.tradeDate ||
            quality.freshness !== 'dated-bars' || quality.missingReason ||
            !['after-close-time-gate-not-certified','prior-market-date'].includes(quality.dailyFinality) ||
            quality.dailyBarFinalityUsable !== true || identity !== 'matched')
          pushIssue(buckets, { state: 'undetermined', issue: '历史日线未定稿或元数据不足' });
        // Same cutoff as assessDailyBarFinality, in Asia/Shanghai. A new read
        // cannot upgrade an intraday receipt into a final daily bar.
        if ((quality?.tradeDate && quality.tradeDate !== lastDay) ||
            (kline.priceBasis != null && quality?.priceBasis !== kline.priceBasis) ||
            (quality?.receivedAt && lastDay && quality.receivedAt < p2aDayStartMs(lastDay) + (15 * 60 + 10) * 60000)
            || (kline.period != null && kline.period !== 'day'))
          pushIssue(buckets, { state: 'invalid', issue: '日线证据日期或周期矛盾' });
      }
      if (ids.some(id => !code6(id) || id !== ids[0] || (req != null && id !== req))
          || ['mismatch', 'mismatched', 'conflict'].includes(identity))
        pushIssue(buckets, { state: 'invalid', issue: 'K 线身份与请求或行代码不一致' });
      else if ((identity != null && identity !== 'matched') ||
          (!ids.length || (kline.code == null && kline.symbol == null &&
           rows.some(x => x?.code == null && x?.symbol == null))))
        pushIssue(buckets, { state: 'undetermined', issue: '缺少可核对的 K 线证券身份' });
      const dates = rows.map(x => p2aNormDay(x?.date));
      const ref = p2aRefDay(ctx);
      if (dates.some((d, i) => (!d && rows[i]?.date != null) || (i && d && d <= dates[i - 1])))
        pushIssue(buckets, { state: 'invalid', issue: 'K 线日期无效、重复或倒序' });
      if (dates.some(d => !d) || !p2aTradeDay(ctx))
        pushIssue(buckets, { state: 'undetermined', issue: 'K 线日期或参考交易日缺失' });
      if (rows.some(x => r.id === 'FD024'
        ? x?.volumeStatus != null && x.volumeStatus !== 'reported'
        : (x?.amountStatus != null && x.amountStatus !== 'reported') ||
          (x?.amountMethod ?? kline.dataQuality?.amountMethod) === 'close-times-volume-estimate'))
        pushIssue(buckets, { state: 'undetermined', issue: '缺少实报量额，估算值不计原始证据' });
      if (dates.some(d => d > ref))
        pushIssue(buckets, { state: 'invalid', issue: 'K 线行 date 晚于交易日' });
      else if (p2aTradeDay(ctx) && dates.length
        && dates.every(d => d && d < ref))
        pushIssue(buckets, { state: 'stale',
          issue: `K 线最新行 date ${dates.sort().at(-1)} 旧于交易日 ${ref}，记 stale` });
    } else if (r.id === 'FD105') {
      rosterRows(holdings.items);
    } else if (r.id === 'FD157') {
      rosterRows(review.result?.rows);
      const day = p2aNormDay(review.result?.day);
      if (day && day > p2aRefDay(ctx))
        pushIssue(buckets, { state: 'invalid',
          issue: `复盘 day ${day} 晚于交易日，未来行不消费` });
    } else if (['FD182', 'FD200', 'FD229'].includes(r.id)) {
      const poolPayload = input.pools[r.id];
      pushIssue(buckets, p2aSnapshotIssue(poolPayload, ctx));
      const items = Array.isArray(poolPayload?.items) ? poolPayload.items : [];
      const ci = p2aCountIssue(poolPayload?.count, items.length,
        poolPayload);
      if (ci) pushIssue(buckets, { state: 'invalid', issue: ci });
      rosterRows(items);
      if (!p2aTradeDay(ctx) && items.length)
        pushIssue(buckets, { state: 'undetermined',
          issue: 'ctx 无可信 tradeDay，quote 新鲜度未判定，不 consumed' });
      for (const it of items) {
        const q = it?.currentCardObservation?.quote;
        if (!isObj(q)) continue;
        const qDay = p2aNormDay(q.tradeDay);
        if (qDay && qDay > p2aRefDay(ctx))
          pushIssue(buckets, { state: 'invalid',
            issue: `quote.tradeDay ${qDay} 晚于交易日` });
        if (q.priceType === 'latest' && fin(q.at) && qDay
          && p2aCstDay(q.at) !== qDay)
          pushIssue(buckets, { state: 'stale',
            issue: 'latest quote.at 日期与 tradeDay 不一致（旧价拨新时点不自洽），记 stale' });
      }
    }
    const overlayIssues = [...(buckets.invalid || []),
      ...(buckets.stale || []), ...(buckets.undetermined || [])];
    if (r.state === 'ok' || r.state === 'ok-null') {
      if (buckets.invalid?.length) out.set(r.id, invalid(spec, overlayIssues, ev));
      else if (buckets.stale?.length) out.set(r.id, staleRow(spec, ev, overlayIssues));
      else if (buckets.undetermined?.length)
        out.set(r.id, undetermined(spec, ev, overlayIssues));
      else out.set(r.id, r.state === 'ok' ? consumed(spec, ev)
        : row(spec, 'ok-null', ev, r.issues));
    } else if (r.state === 'stale') {
      out.set(r.id, buckets.invalid?.length
        ? invalid(spec, [...(r.issues || []), ...overlayIssues], ev)
        : staleRow(spec, ev, [...(r.issues || []), ...overlayIssues]));
    } else if (r.state === 'invalid') {
      out.set(r.id, invalid(spec, [...(r.issues || []), ...overlayIssues], ev));
    } else {
      out.set(r.id, missing(spec,
        [...(r.issues || []), ...overlayIssues].join('；')
        || 'wire08 定键要素缺失'));
    }
  }
  return out;
}

// ---- 候选整行：code 身份/去重/count 复核；matches 另核 hit[] id/text
const CANDIDATE_ROWS = { FD140: p => p?.dashboard?.rows, FD116: p => p?.candidates,
  FD173: p => p?.items, FD178: p => p?.items, FD196: p => p?.items,
  FD225: p => p?.items, FD243: p => p?.items };
const candidateSpecs = SPECS.filter(s => Object.hasOwn(CANDIDATE_ROWS, s.id));

// 单卡与整批走同一组检查。单卡只复核匹配的候选数组，不重复跑 52 项或读取其它卡。
export function checkCandidateField(route, path, payload, ctx = {}) {
  const spec = candidateSpecs.find(s => s.route === route && s.path === path);
  if (!spec) return null;
  if (payload == null) return missing(spec);
  try {
    if (payloadRejection(payload) || simulatedMarker(payload))
      return row(spec, 'blocked', {}, [`路由 ${spec.route} 为拒绝/模拟包，字段不消费`]);
    return candidateRow(spec, payload, ctx);
  } catch { return invalid(spec, ['候选数组校验异常']); }
}

function candidateRow(spec, payload, ctx) {
  const rows = CANDIDATE_ROWS[spec.id](payload);
  if (!Array.isArray(rows)) return missing(spec, '候选行数组缺失');
  const six = spec.id === 'FD173' && isSixRulePage(payload);
  const count = six ? payload.totalStocks : spec.id === 'FD173' ? payload.totalSignals : payload.count;
  const countLabel = spec.id === 'FD173' ? 'totalSignals' : 'count';
  if (rows.length === 0) {
    const ci = six ? null : p2aCountIssue(count, 0, payload, countLabel);
    const cov = spec.id === 'FD173' ? p2aCoverageIssue(payload, 0) : null;
    const ev0 = { rowCount: 0, codes: [], dated: false,
      count: fin(count) ? count : null,
      ...(spec.id === 'FD173' ? { coverage: {
        totalScanned: fin(payload.totalScanned) ? payload.totalScanned : null,
        totalStocks: fin(payload.totalStocks) ? payload.totalStocks : null,
        completeForScope: payload.completeForScope ?? null } } : {}) };
    if (ci) return invalid(spec, [ci], ev0);
    if (cov?.state === 'invalid') return invalid(spec, [cov.issue], ev0);
    const issues = {};
    pushIssue(issues, p2aSnapshotIssue(payload, ctx));
    pushIssue(issues, p2aPayloadTimeIssue(payload, ctx));
    dateContract(issues, payload, ctx, '载荷 ');
    if (six) {
      pushIssue(issues, cov);
      trustedDayIssue(issues, ctx);
    }
    return Object.keys(issues).length ? graded(spec, ev0, issues) : okEmpty(spec, ev0);
  }
  const buckets = {}, codes = [], seen = new Set(), bareCodes = [];
  const ref = p2aRefDay(ctx);
  pushIssue(buckets, p2aSnapshotIssue(payload, ctx));
  pushIssue(buckets, p2aPayloadTimeIssue(payload, ctx));
  if (spec.id === 'FD140') {
    pushIssue(buckets, p2aPayloadTimeIssue(payload.dashboard, ctx,
      ['observedAt']));
    const mcDay = p2aNormDay(payload.marketClock?.day);
    const d = payload.dashboard, scan = payload.closeScan, breadth = payload.localCloseBreadth;
    // A dated dashboard is a projection of the verified close. The clock
    // remains today's calendar date, and observedAt keeps its real age.
    const dated = mcDay > ref && payload.marketClock?.trading === false &&
      d === payload.reviewDashboard && d.snapshotDay === ref && scan?.day === ref &&
      d.snapshotId === scan.snapshotId && /^[a-f0-9]{24}$/.test(d.snapshotId) &&
      d.knownAt === scan.knownAt && d.knownAt <= p2aNow(ctx) &&
      breadth?.day === ref && d.observedAt === breadth.quoteAt &&
      rows.length === Math.min(50,scan.counts?.scored) &&
      [d,scan,...rows].every(x => x?.historicalOnly === true && x.liveCertified === false &&
        x.canTrade === false && x.canNotify === false && x.decisionUsable === false) &&
      rows.every(r => r.tradeDate === ref && fin(r.score) && fin(r.price) && r.price > 0 &&
        Number.isSafeInteger(r.quoteAt) && r.quoteAt >= Date.parse(ref+'T15:00:00+08:00') &&
        p2aCstDay(r.quoteAt) === ref && Number.isSafeInteger(r.receivedAt) && r.receivedAt >= r.quoteAt && r.receivedAt <= d.knownAt);
    if (mcDay && mcDay !== ref && !dated)
      pushIssue(buckets, { state: mcDay < ref ? 'stale' : 'invalid',
        issue: `marketClock.day ${mcDay} 与交易日 ${ref} 不一致，旧池记 stale` });
  }
  const ci = six ? null : p2aCountIssue(count, rows.length, payload, countLabel);
  if (ci) pushIssue(buckets, { state: 'invalid', issue: ci });
  // count 契约在场者（FD173 totalSignals/池 count）缺失记未判定；
  // FD140/FD116 契约无 count，不臆造必填。
  if (!['FD140', 'FD116'].includes(spec.id)
    && (count === undefined || count === null))
    pushIssue(buckets, { state: 'undetermined',
      issue: `${countLabel} 缺失，计数未对账，不 consumed` });
  if (spec.id === 'FD173')
    pushIssue(buckets, p2aCoverageIssue(payload, rows.length));
  trustedDayIssue(buckets, ctx);
  // 载荷级日期契约（matches 自带 tradeDate/day/generatedAt 等时）
  let payloadDated = dateContract(buckets, payload, ctx, '载荷 ',
    ['generatedAt', 'observedAt', 'asOf']);
  rows.forEach((r, i) => {
    if (!isObj(r)) {
      pushIssue(buckets, { state: 'invalid', issue: `第${i + 1}行非对象` });
      return;
    }
    if (!code6(r.code)) {
      pushIssue(buckets, { state: 'invalid',
        issue: `第${i + 1}行 code 非六位代码，身份不可核` });
      return;
    }
    if (seen.has(r.code))
      pushIssue(buckets, { state: 'invalid', issue: `code 重复 ${r.code}` });
    seen.add(r.code); codes.push(r.code);
    pushIssue(buckets, p2aRosterIssue(r.code, r.name, ctx));
    if (p2aBareCandidateRow(r)) {
      bareCodes.push(r.code);
      pushIssue(buckets, { state: 'undetermined',
        issue: `代码 ${r.code} 为裸 code 行（无名称外业务子键），证据未齐降级` });
    }
    if (spec.id === 'FD173') {
      if (r.hit == null || (Array.isArray(r.hit) && !r.hit.length))
        pushIssue(buckets, { state: 'undetermined', issue: '缺少逐股命中依据' });
      else if (!Array.isArray(r.hit) || r.hit.some(h => !isObj(h)
        || typeof h.id !== 'string' || typeof h.text !== 'string'
        || (!h.id.trim() && !h.text.trim())))
        pushIssue(buckets, { state: 'invalid',
          issue: `第${i + 1}行 hit[] 须为 {id,text} 证据行` });
    }
    // 行级日期绑定：池 quote 旧于交易日则候选行同 stale，不因整行字段
    // 与 quote 字段分开判定而让旧池候选继续 consumed。
    const q = r.currentCardObservation?.quote;
    if (isObj(q)) {
      if (q.tradeDay !== undefined && q.tradeDay !== null
        && q.tradeDay !== '' && !p2aNormDay(q.tradeDay))
        pushIssue(buckets, { state: 'invalid',
          issue: `代码 ${r.code} quote.tradeDay 非合法日期` });
      const qDay = p2aNormDay(q.tradeDay);
      if (qDay && qDay !== ref)
        pushIssue(buckets, { state: qDay < ref ? 'stale' : 'invalid',
          issue: `代码 ${r.code} quote.tradeDay ${qDay} 与交易日 ${ref} 不一致` });
      if (q.at !== undefined && q.at !== null
        && (!fin(q.at) || q.at <= 0))
        pushIssue(buckets, { state: 'invalid',
          issue: `代码 ${r.code} quote.at 非合法时点` });
      else if (fin(q.at) && q.at > p2aNow(ctx) + 60000)
        pushIssue(buckets, { state: 'invalid',
          issue: `代码 ${r.code} quote.at 在未来` });
      else if (q.priceType === 'latest' && fin(q.at)
        && q.at < p2aDayStartMs(ref))
        pushIssue(buckets, { state: 'stale',
          issue: `代码 ${r.code} quote.at 旧于交易日，旧池记 stale` });
    }
    // 行级日期契约：自带日期键畸形/旧/未来一律裁决，不静默忽略
    if (dateContract(buckets, r, ctx, `代码 ${r.code} `))
      payloadDated = true;
  });
  // dated: 本字段是否有可核时点证据（载荷时点/marketClock/行 quote/
  // 行日期）。matches 等无日期契约字段 dated=false，候选聚合须有带
  // 日期来源佐证才开 gate，旧载荷不能靠无日期字段洗新鲜。
  const dated = payloadDated || (six && p2aNormDay(payload.snapshotDay) === ref)
    || fin(payload.dashboard?.observedAt)
    || p2aNormDay(payload.marketClock?.day) === ref
    || rows.some(r => isObj(r)
      && p2aNormDay(r.currentCardObservation?.quote?.tradeDay) === ref);
  const ev = { rowCount: rows.length, codes, bareCodes, dated,
    tradeDay: p2aTradeDay(ctx), count: fin(count) ? count : null,
    ...(spec.id === 'FD173' ? { coverage: {
      totalScanned: fin(payload.totalScanned) ? payload.totalScanned : null,
      totalStocks: fin(payload.totalStocks) ? payload.totalStocks : null,
      completeForScope: payload.completeForScope ?? null,
      totalSignals: fin(payload.totalSignals) ? payload.totalSignals : null,
      coveragePct: !six && fin(payload.totalScanned) && fin(payload.totalStocks)
        && payload.totalStocks > 0
        ? Math.round(payload.totalScanned / payload.totalStocks * 10000) / 100
        : null } } : {}) };
  if (!dated)
    (buckets.notes ??= []).push(
      '无日期字段（dated=false）：本字段不自证新鲜，候选 gate 须带日期来源佐证');
  return graded(spec, ev, buckets);
}

// ---- 雷达 signal 行：type/at/severity（无时点/无类型行不得冒充新鲜信号）
function signalRow(spec, payload, ctx) {
  const rows = payload?.opportunityRadar?.items;
  if (!Array.isArray(rows)) return missing(spec, 'opportunityRadar.items 缺失');
  if (rows.length === 0)
    return okEmpty(spec, { rowCount: 0, types: [], codes: [] });
  const now = p2aNow(ctx), buckets = {}, types = [], codes = [];
  pushIssue(buckets, p2aSnapshotIssue(payload, ctx));
  rows.forEach((r, i) => {
    if (!isObj(r)) {
      pushIssue(buckets, { state: 'invalid', issue: `第${i + 1}行非对象` });
      return;
    }
    if (typeof r.type !== 'string' || !r.type.trim())
      pushIssue(buckets, { state: 'invalid', issue: `第${i + 1}行 type 缺失` });
    else types.push(r.type.trim().toLowerCase());
    if (!fin(r.at) || r.at <= 0)
      pushIssue(buckets, { state: 'invalid',
        issue: `第${i + 1}行 at 非正 epoch ms` });
    else if (r.at > now + 60000)
      pushIssue(buckets, { state: 'invalid', issue: `第${i + 1}行 at 在未来` });
    else if (r.at < p2aDayStartMs(p2aRefDay(ctx)))
      pushIssue(buckets, { state: 'stale',
        issue: `第${i + 1}行 at 旧于交易日 ${p2aRefDay(ctx)}，旧信号记 stale` });
    if (r.severity !== undefined && r.severity !== null
      && typeof r.severity === 'object')
      pushIssue(buckets, { state: 'invalid',
        issue: `第${i + 1}行 severity 须为标量/null` });
    if (r.code !== undefined && !code6(r.code))
      pushIssue(buckets, { state: 'invalid',
        issue: `第${i + 1}行 code 非六位` });
    else if (code6(r.code)) {
      codes.push(r.code);
      pushIssue(buckets, p2aRosterIssue(r.code, r.name, ctx));
    }
  });
  const ev = { rowCount: rows.length, types: [...new Set(types)], codes, dated: true };
  return graded(spec, ev, buckets);
}

// ---- 对象类：键名证据；有已有子键依据者消费，无依据 needs-backend
function objectRow(spec, payload, ctx) {
  const get = { FD006: p => p?.financial, FD004: p => p?.backoff, FD005: p => p?.dayGuard,
    FD149: p => p?.closeSession, FD150: p => p?.closeSession?.cards,
    FD118: p => p?.timing, FD119: p => p?.cycle,
    FD091: p => p?.result, FD096: p => p?.result,
    FD261: p => p?.investmentAssistant, FD262: p => p?.cfgSet, FD263: p => p?.cfgRange,
    FD017: p => p?.result }[spec.id];
  const v = get(payload);
  if (P2A7_IDS.includes(spec.id) && v !== undefined)
    return p2a7Row(spec, payload, ctx, { keys: isObj(v) ? keyNames(v) : [] });
  if (v === undefined) return missing(spec, spec.id === 'FD017'
    ? 'result 仅单条计划通知详情有值，列表回包缺失不冒充回执' : undefined);
  if (v === null) {
    return /null/.test(spec.type) ? row(spec, 'ok-null', {}, ['null 合契约'])
      : invalid(spec, ['null 不合契约类型 ' + spec.type]);
  }
  if (!isObj(v)) return invalid(spec, ['须为对象']);
  const ev = { keys: keyNames(v) };
  // closeSession 日期绑定：未来 invalid；旧于交易日 stale（无可信
  // tradeDay 时以参考日往前 7 天为下限，2020 年旧日期不得 consumed）
  const closeDateIssue = (tradeDate) => {
    if (!day10(tradeDate)) return null;
    const ref = p2aRefDay(ctx);
    if (tradeDate > ref)
      return { state: 'invalid',
        issue: `closeSession.tradeDate ${tradeDate} 晚于交易日 ${ref}` };
    if (p2aTradeDay(ctx) && tradeDate < ref)
      return { state: 'stale',
        issue: `closeSession.tradeDate ${tradeDate} 旧于交易日 ${ref}，记 stale` };
    if (!p2aTradeDay(ctx)
      && Date.parse(tradeDate + 'T00:00:00Z')
        < Date.parse(ref + 'T00:00:00Z') - 7 * 86400000)
      return { state: 'stale',
        issue: `closeSession.tradeDate ${tradeDate} 过旧，记 stale` };
    return null;
  };
  if (spec.id === 'FD006') { // financial.error 为 diagView 已有依据
    if (ev.keys.length === 0) return okEmpty(spec, { ...ev, rowCount: 0 });
    const buckets = {};
    pushIssue(buckets, p2aPayloadTimeIssue(payload, ctx, ['at', 'generatedAt']));
    if (buckets.invalid?.length) return invalid(spec, buckets.invalid, ev);
    if (buckets.stale?.length) return staleRow(spec, ev, buckets.stale);
    return consumed(spec, { ...ev, hasError: v.error != null },
      v.error != null ? ['financial 带 error：部分可用，不得报完整'] : []);
  }
  if (spec.id === 'FD149') { // closeSession.tradeDate 为 shell 已有依据
    if (ev.keys.length === 0) return okEmpty(spec, { ...ev, rowCount: 0 });
    if (isObj(v.cards) && Object.keys(v.cards).length === 0)
      return okEmpty(spec, { ...ev, rowCount: 0 });
    if (v.tradeDate === undefined) return needsBackend(spec, ev, 'closeSession 无 tradeDate 子键，待样本');
    if (!day10(v.tradeDate))
      return invalid(spec, ['closeSession.tradeDate 须为合法 YYYY-MM-DD'], ev);
    const hit = closeDateIssue(v.tradeDate);
    if (hit?.state === 'invalid') return invalid(spec, [hit.issue], ev);
    if (hit?.state === 'stale')
      return staleRow(spec, { ...ev, tradeDate: v.tradeDate }, [hit.issue]);
    return consumed(spec, { ...ev, tradeDate: v.tradeDate });
  }
  if (spec.id === 'FD150') { // cards 按卡 id 键控（shell closeSession.cards[id]）
    if (ev.keys.length === 0) return okEmpty(spec, { ...ev, cardKeys: [] });
    const bad = Object.entries(v).filter(([, c]) => !isObj(c)).map(([k]) => k);
    if (bad.length)
      return invalid(spec, ['cards 值须为对象，异常键: ' + bad.join(',')], ev);
    const hit = closeDateIssue(payload?.closeSession?.tradeDate);
    if (hit?.state === 'invalid') return invalid(spec, [hit.issue], ev);
    if (hit?.state === 'stale')
      return staleRow(spec, { ...ev, cardKeys: keyNames(v) }, [hit.issue]);
    return consumed(spec, { ...ev, cardKeys: keyNames(v) });
  }
  if (spec.id === 'FD096') { // 安全三件为同包简单字段已有依据
    const issues = [];
    if (v.researchOnly !== undefined && v.researchOnly !== true) issues.push('researchOnly 须恒 true');
    if (v.canNotify !== undefined && !Object.is(v.canNotify, false)) issues.push('canNotify 须恒 false');
    if (v.canTrade !== undefined && !Object.is(v.canTrade, false)) issues.push('canTrade 须恒 false');
    if (issues.length) return invalid(spec, issues, ev);
    return ['mode', 'researchOnly', 'canNotify', 'canTrade'].some(k => k in v)
      ? consumed(spec, { ...ev, mode: typeof v.mode === 'string' ? v.mode : null })
      : needsBackend(spec, ev);
  }
  if (spec.id === 'FD263' || spec.id === 'FD262') { // cfgSet/cfgRange 同键范围复核（仅 {min,max} 形状出现时）
    const other = spec.id === 'FD263' ? payload.cfgSet : payload.cfgRange;
    const issues = [], checked = [];
    if (isObj(other)) for (const k of keyNames(v)) {
      const range = spec.id === 'FD263' ? v[k] : other[k];
      const val = spec.id === 'FD263' ? other[k] : v[k];
      if (isObj(range) && fin(range.min) && fin(range.max)) {
        checked.push(k);
        if (range.min > range.max) issues.push(`${k} 范围 min>max`);
        else if (fin(val) && (val < range.min || val > range.max))
          issues.push(`${k} 配置值超出 cfgRange`);
      }
    }
    if (issues.length) return invalid(spec, issues, { ...ev, rangeChecked: checked });
    return checked.length ? consumed(spec, { ...ev, rangeChecked: checked })
      : needsBackend(spec, ev, 'cfgSet/cfgRange 内键与范围形状无样本，待后端真回包');
  }

  return needsBackend(spec, ev);
}

// P2-A 内部 7（FD004/005/017/091/118/119/261）：隔离内键契约
// 生产者/双读（muse-backend-producers）接消费端。contract 只记
// 离线 consumed（success/responseVerified 恒 false、countsAsReal
// false、生产真值待确认/真回包样本）；旧空对象仍 needs-backend，
// 日期/tradeDay/coverage 不合分列 stale/undetermined/invalid，
// 不因接线把 7 条冒充真实回包已验或计签收。证据只给键名与安全
// 标量（状态/计数/交易日），不回显 id/通道/敏感值。
function p2a7Row(spec, payload, ctx, ev) {
  const snap = p2aSnapshotIssue(payload, ctx);
  if (snap?.state === 'invalid') return invalid(spec, [snap.issue], ev);
  if (snap?.state === 'stale') return staleRow(spec, ev, [snap.issue]);
  // now 缺省取系统可信时钟（p2aNow）；tradeDay 不缺省、不借载荷自报
  const r = readP2aField(spec.id, payload,
    { now: p2aNow(ctx), tradeDay: ctx?.tradeDay ?? ctx?.day,
      roster: ctx?.roster, totalStocks: ctx?.totalStocks });
  // 带交易日语义的 3 条无可信锚点 fail-closed（同 FD173/161/126
  // 口径）：契约形状成立也不 consumed，旧日期不得自证新鲜。
  if (r.state === 'contract' && !r.dated
    && ['FD005', 'FD118', 'FD119'].includes(spec.id))
    return undetermined(spec,
      { ...ev, contract: 'muse-isolated-v1', countsAsReal: false,
        dated: false, tradeDay: null },
      [`ctx 无可信 tradeDay（${p2aTradeDayIssue(ctx) || 'missing'}），`
        + '日期绑定未判定，不 consumed（fail-closed）']);
  const v = r.value || {};
  const safe = { ...ev, contract: 'muse-isolated-v1',
    countsAsReal: false, truthStatus: 'isolated-contract-unconfirmed',
    dated: r.dated === true, tradeDay: r.tradeDay ?? null,
    missingFields: r.graded?.missingFields ?? [],
    unknownKeys: r.unknownKeys || [] };
  if (spec.id === 'FD004') Object.assign(safe,
    { failures: v.failures ?? null, coolingDown: v.coolingDown ?? null });
  if (spec.id === 'FD005') Object.assign(safe,
    { guardState: v.guardState ?? null,
      intercept: v.intercept ?? null });
  if (spec.id === 'FD017') Object.assign(safe,
    { receiptState: v.receiptState ?? null,
      deliveredClaimed: v.deliveredClaimed ?? null,
      attempts: v.attempts ?? null });
  if (spec.id === 'FD091') Object.assign(safe,
    { mode: v.mode ?? null,
      templateCount: v.templateCount ?? null,
      gapCount: v.gapCount ?? null,
      gapsComplete: v.gapsComplete ?? null });
  if (spec.id === 'FD118') Object.assign(safe,
    { phase: v.phase ?? null, sessionOpen: v.sessionOpen ?? null });
  if (spec.id === 'FD119') Object.assign(safe,
    { stage: v.stage ?? null, sampleSize: v.sampleSize ?? null,
      breadthUpRatio: v.breadthUpRatio ?? null,
      coveragePct: Number.isSafeInteger(ctx?.totalStocks)
        && ctx.totalStocks > 0 && fin(v.sampleSize)
        ? Math.round(v.sampleSize / ctx.totalStocks * 10000) / 100
        : null });
  if (spec.id === 'FD261') Object.assign(safe,
    { enabled: v.enabled ?? null, mode: v.mode ?? null,
      watchCount: Array.isArray(v.watchCodes) ? v.watchCodes.length
        : null });
  switch (r.state) {
    case 'contract': return consumed(spec, safe,
      ['隔离内键契约已消费（muse-isolated-v1）；生产真值待确认'
        + '与真回包样本，不计真实/签收',
        ...(r.unknownKeys?.length
          ? [`含契约外键 ${r.unknownKeys.join(',')}，已忽略并登记`]
          : [])]);
    case 'ok-null': return row(spec, 'ok-null', safe, [r.note, '生产真值待确认']);
    case 'needs-backend': return needsBackend(spec, safe, '缺少内键依据，待后端真回包样本');
    case 'stale': return staleRow(spec, safe, r.problems);
    case 'undetermined': return undetermined(spec, safe, r.problems);
    case 'missing': return missing(spec, r.note);
    default: return invalid(spec, r.problems?.length ? r.problems
      : [r.note || '内键不合契约'], safe);
  }
}

// ---- 其余逐条
function miscRow(spec, payload, ctx) {
  const now = fin(ctx.now) ? ctx.now : Date.now();
  switch (spec.id) {
    case 'FD161': { // condition 可省略=无条件关注；出现须为对象/字符串，价格子键出现须 >0
      const items = payload?.items;
      if (!Array.isArray(items)) return missing(spec, 'items 缺失');
      if (items.length === 0)
        return okEmpty(spec, { rowCount: 0, codes: [], conditioned: 0,
          unconditioned: 0 });
      const buckets = {}, codes = []; let conditioned = 0;
      pushIssue(buckets, p2aPayloadTimeIssue(payload, ctx));
      trustedDayIssue(buckets, ctx);
      let dated161 = dateContract(buckets, payload, ctx, '载荷 ',
        ['generatedAt', 'observedAt', 'asOf']);
      // count/limit 裁决：limit 出现须为正整数且行数不超 limit；
      // count 出现须与行数对账（分页矛盾同 p2aCountIssue）。
      if (payload.limit !== undefined && payload.limit !== null) {
        if (!Number.isSafeInteger(payload.limit) || payload.limit <= 0)
          pushIssue(buckets, { state: 'invalid',
            issue: 'limit 须为正整数' });
        else if (items.length > payload.limit)
          pushIssue(buckets, { state: 'invalid',
            issue: `items 行数 ${items.length} 大于 limit=${payload.limit}，计数不对账` });
      }
      const ci161 = p2aCountIssue(payload.count, items.length, payload);
      if (ci161) pushIssue(buckets, { state: 'invalid', issue: ci161 });
      items.forEach((r, i) => {
        if (!isObj(r) || !code6(r.code)) {
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 code 非六位` });
          return;
        }
        codes.push(r.code);
        pushIssue(buckets, p2aRosterIssue(r.code, r.name, ctx));
        // 裸 code 行（无 name/condition 等业务子键）证据未齐降级；
        // code+name 为关注条目本身，condition 省略合法。
        if (typeof r.name !== 'string' || !r.name.trim()) {
          if (r.condition === undefined || r.condition === null)
            pushIssue(buckets, { state: 'undetermined',
              issue: `代码 ${r.code} 为裸 code 行（无 name/condition），证据未齐降级` });
        }
        if (dateContract(buckets, r, ctx, `代码 ${r.code} `))
          dated161 = true;
        const c = r.condition;
        if (c === undefined || c === null) return;
        if (isObj(c) && dateContract(buckets, c, ctx,
          `代码 ${r.code} condition `)) dated161 = true;
        conditioned++;
        if (!isObj(c) && typeof c !== 'string')
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 condition 须为对象/字符串` });
        else if (isObj(c)) for (const k of ['price', 'threshold', 'targetPrice'])
          if (c[k] !== undefined && (!fin(c[k]) || c[k] <= 0))
            pushIssue(buckets, { state: 'invalid',
              issue: `第${i + 1}行 condition.${k} 须大于0` });
      });
      const ev = { rowCount: items.length, codes, conditioned,
        dated: dated161, tradeDay: p2aTradeDay(ctx),
        limit: fin(payload.limit) ? payload.limit : null,
        count: fin(payload.count) ? payload.count : null,
        unconditioned: items.length - conditioned };
      if (!dated161)
        (buckets.notes ??= []).push(
          '无日期字段（dated=false）：关注名单不自证新鲜，单独不作候选日期佐证');
      return graded(spec, ev, buckets);
    }
    case 'FD101': { // 持仓行 code/qty/price（holdingsView 子键口径）
      const items = payload?.items;
      if (!Array.isArray(items)) return missing(spec, 'items 缺失');
      if (items.length === 0)
        return okEmpty(spec, { rowCount: 0, codes: [] });
      const view = holdingsView(payload, {});
      const buckets = {}, codes = [];
      items.forEach((r, i) => {
        if (!isObj(r) || !code6(r.code)) {
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 code 非六位` });
          return;
        }
        codes.push(r.code);
        pushIssue(buckets, p2aRosterIssue(r.code, r.name, ctx));
        const qty = r.qty ?? r.quantity ?? r.qtyShares ?? r.shares;
        // 裸 code 持仓行：qty 与 price 子键缺失即证据未齐降级
        // （price=null 为显式缺价，算子键在场）
        if (qty === undefined || qty === null || !('price' in r))
          pushIssue(buckets, { state: 'undetermined',
            issue: `代码 ${r.code} 持仓行缺 qty/price 子键（裸行），证据未齐降级` });
        if (qty !== undefined && qty !== null && !(Number.isSafeInteger(qty) && qty >= 0))
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 qty 须为非负整数` });
        if (r.price !== undefined && r.price !== null && (!fin(r.price) || r.price <= 0))
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 price 须大于0或 null（缺价不填零）` });
      });
      const ev = { rowCount: items.length, codes, viewState: view.state, rejected: view.rejected };
      return graded(spec, ev, buckets);
    }
    case 'FD013': { // 推送日志行状态归一 tally（pushLogView，受理≠实收）
      if (!Array.isArray(payload?.log)) return missing(spec, 'log 缺失');
      if (payload.log.length === 0) {
        const ci = ['count', 'shown', 'sentToday']
          .map(k => p2aCountIssue(payload[k], 0, payload, k)).find(Boolean);
        return ci ? invalid(spec, [ci], { rowCount: 0, codes: [] })
          : okEmpty(spec, { rowCount: 0, codes: [] });
      }
      const view = pushLogView(payload, { role: 'edit' });
      const buckets = {}, codes = [];
      let todayRows = 0;
      payload.log.forEach((r, i) => {
        if (!isObj(r)) {
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行非对象` });
          return;
        }
        if (r.code !== undefined && r.code !== null) {
          if (!code6(r.code))
            pushIssue(buckets, { state: 'invalid',
              issue: `第${i + 1}行 code 非六位` });
          else {
            codes.push(r.code);
            pushIssue(buckets, p2aRosterIssue(r.code, r.name, ctx));
          }
        }
        const tsRaw = r.ts ?? r.time;
        const ts = fin(tsRaw) ? tsRaw
          : typeof tsRaw === 'string' ? Date.parse(tsRaw) : NaN;
        const status = r.status ?? r.result;
        // 裸行：无时点/无状态的推送行不是交付证据
        if (!Number.isFinite(ts) || status === undefined || status === null)
          pushIssue(buckets, { state: 'undetermined',
            issue: `第${i + 1}行缺 ts/status 子键（裸行），交付证据未齐降级` });
        else if (ts > now + 60000)
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 ts 在未来` });
        else if (ts < p2aDayStartMs(p2aRefDay(ctx)))
          pushIssue(buckets, { state: 'stale',
            issue: `第${i + 1}行 ts 旧于交易日 ${p2aRefDay(ctx)}，旧推送记 stale` });
        else todayRows++;
      });
      // count 对账：shown 须等于 log 行数；count 不得小于行数；
      // sentToday 不得大于 count，全量日志（shown=count）时不得大于
      // 当日行数（sentToday 谎报大数不 consumed）。
      const len = payload.log.length;
      if (payload.shown !== undefined && payload.shown !== null
        && payload.shown !== len)
        pushIssue(buckets, { state: 'invalid',
          issue: `shown=${payload.shown} 与 log 行数 ${len} 不一致，计数不对账` });
      if (fin(payload.count) && payload.count < len)
        pushIssue(buckets, { state: 'invalid',
          issue: `count=${payload.count} 小于 log 行数 ${len}` });
      if (fin(payload.sentToday) && fin(payload.count)
        && payload.sentToday > payload.count)
        pushIssue(buckets, { state: 'invalid',
          issue: `sentToday=${payload.sentToday} 大于 count=${payload.count}，计数不对账` });
      if (fin(payload.sentToday) && payload.shown === payload.count
        && payload.sentToday > todayRows)
        pushIssue(buckets, { state: 'invalid',
          issue: `sentToday=${payload.sentToday} 大于当日日志行数 ${todayRows}，计数不对账` });
      const ev = { rowCount: view.rowCount, rawCount: view.rawCount,
        dedupRemoved: view.dedupRemoved, tally: view.tally,
        countMismatch: view.countMismatch, codes, todayRows };
      if (view.state === 'error' && !buckets.invalid?.length)
        pushIssue(buckets, { state: 'invalid',
          issue: '推送日志行/计数校验失败（见 pushLogView）' });
      return graded(spec, ev, buckets);
    }
    case 'FD092': { // templates 行：id/name 出现须为字符串且 id 不重复；裸对象行待样本
      const rows = payload?.result?.templates;
      if (!Array.isArray(rows)) return missing(spec, 'result.templates 缺失（非 templates 模式不冒充）');
      const issues = [], ids = [], seen = new Set(); let identified = 0;
      rows.forEach((r, i) => {
        if (!isObj(r)) { issues.push(`第${i + 1}行非对象`); return; }
        if (r.id !== undefined || r.name !== undefined) identified++;
        if (r.id !== undefined && (typeof r.id !== 'string' || !r.id)) issues.push(`第${i + 1}行 id 须为非空字符串`);
        else if (r.id) { if (seen.has(r.id)) issues.push(`模板 id 重复 ${r.id}`); seen.add(r.id); ids.push(r.id); }
        if (r.name !== undefined && typeof r.name !== 'string') issues.push(`第${i + 1}行 name 须为字符串`);
      });
      const ev = { rowCount: rows.length, ids, identified };
      if (issues.length) return invalid(spec, issues, ev);
      return rows.length && identified === rows.length ? consumed(spec, ev)
        : needsBackend(spec, ev, '模板行无 id/name 子键样本，待后端真回包');
    }
    case 'FD126': { // focus 代码数组
      const v = payload?.result?.receiver?.focus;
      if (v === undefined) return missing(spec);
      if (v === null) return row(spec, 'ok-null', {}, ['null 合契约']);
      if (!Array.isArray(v) || v.some(c => !code6(c))) return invalid(spec, ['须为六位代码数组']);
      if (v.length === 0) return okEmpty(spec, { rowCount: 0, codes: [] });
      const dup = v.filter((c, i) => v.indexOf(c) !== i);
      if (dup.length)
        return invalid(spec, ['focus 代码重复: ' + [...new Set(dup)].join(',')], { codes: v });
      const buckets = {};
      for (const c of v) pushIssue(buckets, p2aRosterIssue(c, null, ctx));
      trustedDayIssue(buckets, ctx);
      // 日期契约：payload/result/receiver 自带日期键一律裁决
      const dated126 = [payload, payload?.result,
        payload?.result?.receiver]
        .reduce((acc, o) => dateContract(buckets, o, ctx, 'receiver ')
          || acc, false);
      // count 裁决：focusCount/count 出现须与 focus 行数相等
      const recv = payload?.result?.receiver || {};
      for (const k of ['focusCount', 'count']) {
        if (recv[k] !== undefined && recv[k] !== null
          && recv[k] !== v.length)
          pushIssue(buckets, { state: 'invalid',
            issue: `receiver.${k}=${recv[k]} 与 focus 行数 ${v.length} 不对账` });
      }
      if (!dated126)
        (buckets.notes ??= []).push(
          '无日期字段（dated=false）：focus 名单不自证新鲜，单独不作候选日期佐证');
      return graded(spec, { codes: v, dated: dated126,
        tradeDay: p2aTradeDay(ctx), rowCount: v.length }, buckets);
    }
    case 'FD158': { // windows 期限键（wire06 days/change/state）
      const rows = payload?.result?.rows;
      if (!Array.isArray(rows)) return missing(spec, 'result.rows 缺失');
      if (rows.length === 0)
        return okEmpty(spec, { rowCount: 0, horizons: [], codes: [] });
      const buckets = {}, horizons = [], codes = [];
      const day = p2aNormDay(payload?.result?.day);
      if (day && day > p2aRefDay(ctx))
        pushIssue(buckets, { state: 'invalid',
          issue: `复盘 day ${day} 晚于交易日，未来行不消费` });
      rows.forEach((r, i) => {
        if (isObj(r) && code6(r.code)) {
          codes.push(r.code);
          pushIssue(buckets, p2aRosterIssue(r.code, r.name, ctx));
        } else if (isObj(r) && r.code !== undefined) {
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 code 非六位` });
        }
        const ws = isObj(r) ? r.windows : undefined;
        if (!Array.isArray(ws)) {
          pushIssue(buckets, { state: 'invalid',
            issue: `第${i + 1}行 windows 缺失` });
          return;
        }
        if (ws.length === 0) {
          pushIssue(buckets, { state: 'undetermined',
            issue: `第${i + 1}行 windows 零窗，证据未齐降级` });
          return;
        }
        const seen = new Set();
        ws.forEach(w => {
          if (!isObj(w) || !Number.isInteger(w.days) || w.days <= 0) {
            pushIssue(buckets, { state: 'invalid',
              issue: `第${i + 1}行 window.days 须为正整数` });
            return;
          }
          if (seen.has(w.days))
            pushIssue(buckets, { state: 'invalid',
              issue: `第${i + 1}行 window.days 重复 ${w.days}` });
          seen.add(w.days); horizons.push(w.days);
          if (w.change !== undefined && w.change !== null && !fin(w.change))
            pushIssue(buckets, { state: 'invalid',
              issue: `第${i + 1}行 T+${w.days} change 须为有限数值或 null` });
          // state 只认既有枚举，任意字符串（如自报 consumed）不消费
          if (w.state !== undefined
            && !['pending', 'unvaluable', 'observed'].includes(w.state))
            pushIssue(buckets, { state: 'invalid',
              issue: `第${i + 1}行 T+${w.days} state 须为 pending/unvaluable/observed` });
          if (w.change === undefined && w.state === undefined
            && w.status === undefined && w.due === undefined
            && w.valuable === undefined)
            pushIssue(buckets, { state: 'undetermined',
              issue: `第${i + 1}行 T+${w.days} 只有 days（裸窗），证据未齐降级` });
        });
      });
      const ev = { rowCount: rows.length, codes,
        horizons: [...new Set(horizons)].sort((a, b) => a - b) };
      return graded(spec, ev, buckets);
    }
    default: return null;
  }
}

// ---- 权限/配置标量（原分类复杂因后端真值；前端可判类型+跨字段一致性，真值仍待登录回包）
function scalarRow(spec, payload, ctx) {
  const now = fin(ctx.now) ? ctx.now : Date.now();
  const p = isObj(payload) ? payload : {};
  const has = k => Object.hasOwn(p, k);
  const simple = (key, check, ev = {}) => {
    if (!has(key)) return missing(spec);
    const issue = check(p[key]);
    return issue ? invalid(spec, [issue], ev)
      : consumed(spec, { ...ev, value: /boundPhone|masked/.test(key) ? '***' : p[key] },
        ['类型/一致性已消费；后端真值待登录真实回包']);
  };
  const bool = v => typeof v === 'boolean' ? null : '须为 boolean';
  const masked = v => v === null ? null
    : typeof v !== 'string' || !v.includes('*') || /^1\d{10}$/.test(v.replace(/\s/g, ''))
      ? '须为含 * 的脱敏字符串，未脱敏拒绝' : null;
  switch (spec.id) {
    case 'FD048': return simple('role', v => v === null || ['edit', 'view'].includes(v) ? null : '须为 edit/view/null');
    case 'FD049': case 'FD050': return simple(spec.path, bool);
    case 'FD051': return simple('hasBoundPhone', v => bool(v)
      || (v === true && p.boundPhone == null ? 'hasBoundPhone=true 但 boundPhone 为空，不一致' : null)
      || (Object.is(v, false) && p.boundPhone != null ? 'hasBoundPhone=false 但 boundPhone 有值，不一致' : null));
    case 'FD052': return simple('boundPhone', masked);
    case 'FD053': return simple('appVer', v => typeof v === 'string' && v ? null : '须为非空版本串',
      { note: 'appVer 不证明运行进程与源码一致' });
    case 'FD077': return simple('bound', v => bool(v)
      || (v === true && p.masked == null ? 'bound=true 但 masked 为空，不一致' : null)
      || (Object.is(v, false) && p.masked != null ? 'bound=false 但 masked 有值，不一致' : null));
    case 'FD078': return simple('masked', masked);
    case 'FD079': return simple('ownershipVerified', v => Object.is(v, false) ? null : '契约恒 false，绑定不等于所有权核验');
    case 'FD084': return simple('viewIdleHours', v => fin(v) && v > 0 ? null : '须为正数小时');
    case 'FD259': return simple('revision', v => Number.isInteger(v) && v >= 0 ? null : '须为非负整数');
    case 'FD260': return simple('writable', bool);
    case 'FD080': case 'FD081': case 'FD082': case 'FD083': {
      const items = p.items;
      if (!Array.isArray(items)) return missing(spec, 'items 缺失');
      if (items.length === 0)
        return okEmpty(spec, { rowCount: 0, values: [] });
      const view = devicesView(p), issues = [], values = [];
      const seen = new Set();
      items.forEach((r, i) => {
        if (!isObj(r)) { issues.push(`第${i + 1}行非对象`); return; }
        const v = r[spec.path.split('.').pop()];
        values.push(v ?? null);
        if (spec.id === 'FD080') {
          if (typeof v !== 'string' || !v) issues.push(`第${i + 1}行 id 须为非空字符串`);
          else if (seen.has(v)) issues.push(`设备 id 重复`); else seen.add(v);
        } else if (spec.id === 'FD081') {
          if (!['edit', 'view'].includes(v)) issues.push(`第${i + 1}行 role 须为 edit/view`);
        } else if (spec.id === 'FD082') {
          if (!fin(v) || v <= 0 || v > now + 60000) issues.push(`第${i + 1}行 ts 须为不晚于现在的 epoch ms`);
        } else if (v !== null && v !== undefined && !fin(v)) {
          issues.push(`第${i + 1}行 idleLeftHours 须为有限数值或 null`);
        }
      });
      const ev = { rowCount: items.length, values, viewState: view.state };
      if (issues.length) return invalid(spec, issues, ev);
      // FD082 设备 ts 过旧（>7 天）记 stale，2020 年时点不冒充活跃设备
      if (spec.id === 'FD082'
        && values.some(v => fin(v) && v < now - 7 * 86400000))
        return staleRow(spec, ev, ['设备 ts 过旧（超过 7 天），记 stale']);
      return consumed(spec, ev, ['类型/一致性已消费；后端真值待登录真实回包']);
    }
    default: return null;
  }
}

const OBJECT_IDS = new Set(['FD006', 'FD004', 'FD005', 'FD149', 'FD150', 'FD118',
  'FD119', 'FD091', 'FD096', 'FD261', 'FD262', 'FD263', 'FD017']);

export function consumeComplex52(payloadByRoute = {}, ctx = {}) {
  const P = isObj(payloadByRoute) ? payloadByRoute : {};
  const wire = (() => { try { return wire08Rows(P, ctx); } catch { return new Map(); } })();
  const rows = SPECS.map(spec => {
    let payload;
    try { payload = P[spec.route]; } catch {
      return invalid(spec, ['回包读取异常（getter）']); }
    if (payload == null) return missing(spec, `路由 ${spec.route} 无回包，记 missing 不填零`);
    if (CANDIDATE_ROWS[spec.id])
      return checkCandidateField(spec.route, spec.path, payload, ctx);
    try {
      const observation = ['FD138','FD024','FD025'].includes(spec.id);
      if (payloadRejection(payload) || (observation ? observationSimulated(spec.route, payload) : simulatedMarker(payload)))
        return row(spec, 'blocked', {}, [`路由 ${spec.route} 为拒绝/模拟包，字段不消费`]);
    } catch { return invalid(spec, ['回包守卫检查异常']); }
    try {
      if (WIRE08_IDS.includes(spec.id)) return wire.get(spec.id) || missing(spec);
      if (spec.id === 'FD141') return signalRow(spec, payload, ctx);
      if (OBJECT_IDS.has(spec.id)) return objectRow(spec, payload, ctx);
      return miscRow(spec, payload, ctx) || scalarRow(spec, payload, ctx)
        || needsBackend(spec, {});
    } catch { return invalid(spec, ['字段消费异常（getter 等）']); }
  });
  // 接卡片证据：每条复杂字段落到哪些卡（注册表路由∩P2-A，复用 p2aSpecsForCard）
  const cardsById = {};
  for (let n = 1; n <= 40; n++) {
    const cardId = 'C' + String(n).padStart(2, '0');
    for (const s of p2aSpecsForCard(cardId) || [])
      if (s.complexity === 'complex') (cardsById[s.id] ??= []).push(cardId);
  }
  for (const r of rows) r.cards = cardsById[r.id] || [];
  const byState = {};
  for (const r of rows) byState[r.state] = (byState[r.state] || 0) + 1;
  // 视图证据（复用已有视图，只记状态不回显敏感值）
  const views = {
    lock: P['/api/lock/status'] ? lockView(P['/api/lock/status']).state : 'absent',
    devices: P['/api/lock/devices'] ? devicesView(P['/api/lock/devices']).state : 'absent',
    config: P['/api/config'] ? configView(P['/api/config']).state : 'absent',
  };
  return { total: rows.length, rows, byState, views,
    consumedIds: rows.filter(r => r.state === 'consumed').map(r => r.id),
    remainingIds: rows.filter(r => r.state !== 'consumed').map(r => r.id),
    success: false, responseVerified: false, acceptance: 'not-formally-accepted' };
}

export function summarizeComplex52(result) {
  const r = result && Array.isArray(result.rows) ? result : consumeComplex52({});
  return { total: r.total, byState: r.byState, consumed: r.consumedIds.length,
    remaining: r.remainingIds, success: false,
    acceptance: 'not-formally-accepted', level: 'partial' };
}

// Derive the drift register from the same contract used by p2a7Row.
export const P2A7_INNERKEY_CONFLICTS = Object.freeze(P2A7_IDS.map(id => {
  const { route, path, fields } = P2A7_CONTRACTS[id];
  return Object.freeze({ id, route, path,
    contractKeys: Object.freeze(fields.map(field => field.name)),
    countsAsReal: false, truthStatus: 'isolated-contract-unconfirmed',
    conflict: '历史回包的内键与当前字段不同，unknownKeys 不映射到同名指标',
    disposition: '缺少真实字段依据时整组移 E3，保留原始路径供复核' });
}));
