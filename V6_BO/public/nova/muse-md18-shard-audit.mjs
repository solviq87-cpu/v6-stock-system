// 40卡组 MD18 全市场日线分片批量审计（剩余310批）。
// 在独立日历+5582分母组装(muse-md18-calendar-c03)之上：
// 名册确定性分片、限并发逐股取日K日期对历审计、失败隔离+
// 有界重试、断点续跑(checkpoint已审计跳过)、缺口位置归因
// 分类(首根前/内部/尾部,均未逐日归因不判缺陷)、分段聚合
// 与剩余分片登记。429 立即停整批不重试轰炸。
// 口径：countsAsReal=false、signoffDelta=0，不自报转完整；
// 全市场补齐须 5582/5582 审计+上市/停牌归因，样本不冒充。
import { auditStockVsCalendar, fetchSinaDailyDays }
  from './muse-md18-calendar-c03.mjs';
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';

const SYM = /^(sh|sz|bj)\d{6}$/;
export const MD18_SHARD_DEFAULTS = Object.freeze({
  shardSize: 200, concurrency: 4, maxRetries: 1, datalen: 70 });

// 名册条目归一：只认 sh/sz/bj+6位 fullCode，重复去重登记
export function normalizeRosterEntries(entries) {
  if (!Array.isArray(entries) || payloadRejection(entries) ||
      simulatedMarker(entries))
    return { entries: [], duplicates: 0, invalid: 0 };
  const seen = new Map(); let duplicates = 0, invalid = 0;
  for (const e of entries) {
    const fc = String(e?.fullCode ?? '').toLowerCase();
    if (!SYM.test(fc)) { invalid++; continue; }
    if (seen.has(fc)) { duplicates++; continue; }
    seen.set(fc, { fullCode: fc, code: fc.slice(2),
      segment: e.segment ?? 'unknown', name: e.name ?? null });
  }
  return { entries: [...seen.values()]
    .sort((a, b) => a.fullCode < b.fullCode ? -1 : 1),
    duplicates, invalid };
}

// 确定性分片：排序后等分，shardId 稳定可断点续跑
export function planMd18Shards(entries, { shardSize = 200 } = {}) {
  const size = Number.isSafeInteger(shardSize) && shardSize > 0
    ? shardSize : 200;
  const { entries: norm, duplicates, invalid } =
    normalizeRosterEntries(entries);
  const shards = [];
  for (let i = 0; i < norm.length; i += size) {
    const slice = norm.slice(i, i + size);
    const segmentCounts = {};
    for (const e of slice)
      segmentCounts[e.segment] = (segmentCounts[e.segment] ?? 0) + 1;
    shards.push({ shardId: `md18-shard-${shards.length}`,
      index: shards.length, size: slice.length,
      from: slice[0].fullCode, to: slice.at(-1).fullCode,
      segmentCounts, entries: slice });
  }
  return { total: norm.length, shardSize: size,
    shardCount: shards.length, duplicates, invalid, shards };
}

// 缺口位置分类：首根前(上市前/长停未归因)/内部(停牌或缺失
// 未归因)/尾部(近期停牌或未补齐未归因)，不自动判缺陷
export function classifyGapPositions(calendar, barDays) {
  const td = calendar?.tradingDays ?? [];
  const have = new Set(barDays ?? []);
  const gaps = td.filter(d => !have.has(d));
  if (!barDays?.length)
    return { gaps, prefix: gaps, internal: [], suffix: [],
      firstBar: null, lastBar: null };
  const first = barDays[0], last = barDays.at(-1);
  return { gaps,
    prefix: gaps.filter(d => d < first),
    internal: gaps.filter(d => d > first && d < last),
    suffix: gaps.filter(d => d > last),
    firstBar: first, lastBar: last };
}

// 分层抽样：每 segment 等距取样，覆盖全号段非只取头部
export function stratifiedSample(entries, perSegment = 20) {
  const { entries: norm } = normalizeRosterEntries(entries);
  const bySeg = new Map();
  for (const e of norm) {
    if (!bySeg.has(e.segment)) bySeg.set(e.segment, []);
    bySeg.get(e.segment).push(e);
  }
  const out = [];
  for (const list of bySeg.values()) {
    if (list.length <= perSegment) { out.push(...list); continue; }
    const step = list.length / perSegment;
    for (let i = 0; i < perSegment; i++)
      out.push(list[Math.floor(i * step)]);
  }
  return out.sort((a, b) => a.fullCode < b.fullCode ? -1 : 1);
}

// 逐股分片审计：限并发、单股失败隔离、有界重试、429停批、
// checkpoint(Map fullCode->result)已审计跳过实现断点续跑
export async function runMd18ShardAudit({ calendar, entries,
  fetchDays = null, concurrency = 4, maxRetries = 1,
  checkpoint = null, datalen = 70 } = {}) {
  if (calendar?.state !== 'ready')
    return { state: 'undecided', reason: 'calendar-not-ready',
      results: [], countsAsReal: false, signoffDelta: 0 };
  const { entries: norm } = normalizeRosterEntries(entries);
  const fetchOne = fetchDays ??
    (sym => fetchSinaDailyDays(sym, { datalen }));
  const conc = Math.max(1, Math.min(8,
    Number.isSafeInteger(concurrency) ? concurrency : 4));
  const retries = Math.max(0, Math.min(2,
    Number.isSafeInteger(maxRetries) ? maxRetries : 1));
  const results = new Array(norm.length);
  let cursor = 0, stopped429 = false, skippedCheckpoint = 0;
  const worker = async () => {
    while (cursor < norm.length && !stopped429) {
      const i = cursor++; const e = norm[i];
      const done = checkpoint?.get?.(e.fullCode);
      if (done) { results[i] = done; skippedCheckpoint++; continue; }
      let lastErr = null, days = null;
      for (let a = 0; a <= retries && !stopped429; a++) {
        try { days = await fetchOne(e.fullCode); lastErr = null; break; }
        catch (err) {
          lastErr = String(err?.message ?? err);
          if (/429/.test(lastErr)) { stopped429 = true; break; }
        }
      }
      if (lastErr !== null || !Array.isArray(days)) {
        results[i] = { code: e.fullCode, segment: e.segment,
          state: stopped429 && /429/.test(lastErr ?? '')
            ? 'rate-limited-stop' : 'fetch-failed',
          error: lastErr ?? 'days-not-array', bars: 0,
          gaps: [], extra: [] };
        continue;
      }
      // datalen 定长窗口:停牌股窗口前移含日历外旧 bar,裁剪到
      // 日历窗口再审计并登记裁剪数,不误判 extra(实跑 sz002305)
      const inWindow = days.filter(d =>
        d >= calendar.from && d <= calendar.to);
      const audit = auditStockVsCalendar(calendar, inWindow,
        { code: e.fullCode });
      const pos = classifyGapPositions(calendar, inWindow);
      results[i] = { ...audit, segment: e.segment,
        clippedPreWindow: days.length - inWindow.length,
        gapPrefix: pos.prefix.length, gapInternal: pos.internal.length,
        gapSuffix: pos.suffix.length,
        firstBar: pos.firstBar, lastBar: pos.lastBar };
      checkpoint?.set?.(e.fullCode, results[i]);
    }
  };
  await Promise.all(Array.from({ length: conc }, worker));
  const filled = results.filter(Boolean);
  return { state: stopped429 ? 'stopped-rate-limit' : 'batch-done',
    attempted: filled.length, planned: norm.length,
    skippedCheckpoint, stopped429, results: filled,
    countsAsReal: false, signoffDelta: 0 };
}

// 聚合：状态/分段/缺口位置计数+对全市场分母覆盖+剩余登记
export function aggregateMd18Audit({ denominatorStocks, results = [],
  calendar = null } = {}) {
  const byState = {}, bySegment = {};
  let gapPrefix = 0, gapInternal = 0, gapSuffix = 0, extraBars = 0;
  for (const r of results) {
    byState[r.state] = (byState[r.state] ?? 0) + 1;
    const seg = bySegment[r.segment ?? 'unknown'] ??=
      { audited: 0, continuous: 0, gaps: 0, failed: 0 };
    seg.audited++;
    if (r.state === 'continuous') seg.continuous++;
    else if (r.state === 'gaps-registered') seg.gaps++;
    else if (r.state === 'fetch-failed' ||
      r.state === 'rate-limited-stop') seg.failed++;
    gapPrefix += r.gapPrefix ?? 0;
    gapInternal += r.gapInternal ?? 0;
    gapSuffix += r.gapSuffix ?? 0;
    extraBars += r.extra?.length ?? 0;
  }
  const denom = Number.isSafeInteger(denominatorStocks) &&
    denominatorStocks > 0 ? denominatorStocks : null;
  const audited = results.length;
  const remaining = denom !== null ? Math.max(0, denom - audited) : null;
  return { id: 'MD18', audited, denominatorStocks: denom,
    coveragePct: denom ? Math.round(audited / denom * 10000) / 100
      : null,
    remainingStocks: remaining,
    complete: denom !== null && remaining === 0 &&
      !(byState['fetch-failed'] || byState['rate-limited-stop']),
    byState, bySegment,
    gapPositions: { prefix: gapPrefix, internal: gapInternal,
      suffix: gapSuffix, extraBars,
      note: '缺口位置分类未逐日归因:首根前或上市前/长停,' +
        '内部或停牌/缺失,尾部或近期停牌/未补齐' },
    calendarDays: calendar?.tradingDays?.length ?? null,
    lastStep: remaining > 0
      ? `续跑剩余${remaining}只分片审计(断点checkpoint)+上市/` +
        '停牌逐日归因后端真值'
      : '上市/停牌逐日归因后端真值+中央裁决',
    countsAsReal: false, signoffDelta: 0,
    acceptance: 'not-formally-accepted' };
}
