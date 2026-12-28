// 板块异动归一聚合器：新浪 49 行业 / 东财 clist / 扶摇板块三源的
// 「已归一记录」聚合（本模块不抓取、不解析各源原始回包）。
//
// 输入记录（字段别名见 pick 调用处，核心字段须为有限 number，
// 不做字符串强转、不填零；缺失一律保留 null 并标覆盖来源）：
//   source        'sina'|'sina-industry'|'eastmoney'|'eastmoney-clist'|
//                 'fuyao'（亦接受 新浪/东财/扶摇）
//   name          板块名（sectorName）；taxonomy 可选
//                 'industry'|'concept'|'region'|...（行业/概念/地域）
//   sectorId      各源自己的板块代码，仅保留展示，跨源不可比、
//                 不作分组键（同名不同分类体系不硬合并，见下）
//   changePct     板块涨跌幅 %（核心字段，必填）
//   riseSpeed     涨速（单位由上游归一约定，本模块只比较同批数值）
//   leader        {code,name,changePct} 或 leaderCode/leaderName/
//                 leaderChangePct 平铺字段
//   limitUpCount  涨停家数；memberCount 成分数（count）
//   fundNetInflow 资金净流入（元，mainNetInflow/netInflow 别名）；
//                 amountYuan 成交额单独保留，不冒充资金流
//   asOf          行情时点（quoteAt/timestamp/time/date 别名）：
//                 epoch ms/s、ISO 字符串或 YYYY-MM-DD。
//                 receivedAt 是收件时间，绝不冒充行情时点。
//
// 聚合口径（真实数据红线）：
// - 分组按板块名；已知 taxonomy 冲突（行业 vs 概念同名）拆成
//   独立组并标 taxonomySplit，未知 taxonomy 的记录不硬塞进任一组。
// - 同源多条：取时点最新一条；同时点（或均无时点）数值不一致
//   = 同源冲突，该源整组退出共识计算并如实登记，不挑一条冒充。
// - 异源冲突不合并冒充：某指标跨源差超容差（涨幅/涨速默认
//   0.5 个百分点、涨停家数不一致、资金符号相反或相对差 >50%、
//   领涨股代码不一致）时，该指标 consensus=null，各源原值并列
//   保留、登记 conflict、退出该指标排名与异动事件判定。
//   一致时 consensus 为各源中位数并附 min/max/来源，不掩盖离散度。
//   时点相差超 timeSkewMs（默认 5 分钟）的跨源差异可能只是
//   时间差：标 timeSkew、不判冲突、也不给共识（不拿不同时点
//   的数平均冒充同一时刻）。
// - 无时点降级：无 asOf（或仅日期、无日内时刻）的记录不进入
//   实时排名与 confirmed 事件；组内有带时点记录时，无时点源只作
//   附带证据保留、不参与共识；整组无时点则进 degraded 排名、
//   事件 provisional 且严重度降一档。给了 options.now 时，
//   超过 maxAgeMs（默认 15 分钟）判 stale 同样降级，未来时点
//   （超 60 秒容差）判 future 降级；不给 now 则不臆测新鲜度。
// - 排名：涨幅/涨速/涨停家数/资金四榜，仅带时点且该指标无
//   冲突的组入榜；并列同名次（1,2,2,4），同值按板块名定序。
// - 异动事件：阈值仅为展示口径（可经 options.thresholds 覆盖），
//   不构成策略信号；冲突指标不发异动事件、改发冲突事件。

import { payloadRejection } from './muse-wiring-state.mjs';
export const SECTOR_SOURCES = Object.freeze(['sina', 'eastmoney', 'fuyao']);

export const DEFAULT_THRESHOLDS = Object.freeze({
  surgePct: 3,          // 板块涨幅异动
  strongSurgePct: 5,
  plungePct: -3,
  strongPlungePct: -5,
  fastRiseSpeed: 0.5,   // 涨速异动（单位随上游归一）
  fastFallSpeed: -0.5,
  limitUpCluster: 3,    // 涨停家数成簇
  strongLimitUpCluster: 5,
  leaderStrongPct: 9.5, // 领涨股接近涨停
  fundResonanceYuan: 1e8, // 资金净流入与涨幅共振的金额门槛
});

const SOURCE_ALIAS = Object.freeze({
  sina: 'sina', 'sina-industry': 'sina', '新浪': 'sina',
  eastmoney: 'eastmoney', 'eastmoney-clist': 'eastmoney',
  em: 'eastmoney', '东财': 'eastmoney', '东方财富': 'eastmoney',
  fuyao: 'fuyao', '扶摇': 'fuyao',
});
const TAXONOMY_ALIAS = Object.freeze({
  industry: 'industry', '行业': 'industry',
  concept: 'concept', '概念': 'concept',
  region: 'region', '地域': 'region', '地区': 'region',
  style: 'style', '风格': 'style',
});

const fin = v => typeof v === 'number' && Number.isFinite(v);
const pick = (o, keys) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return null;
};
const cleanName = v => (typeof v === 'string'
  ? v.trim().replace(/\s+/g, ' ') : '');

// 时点解析：返回 {ms, precision:'instant'|'day', assumedTimezone}
// 或 null（无时点/不可解析）。裸日期时间按 Asia/Shanghai 解释
// 并标 assumedTimezone，不静默当 UTC。
export function parseSectorTimestamp(v) {
  if (fin(v)) {
    if (v <= 0) return null;
    // epoch 秒与毫秒以量级区分（2001 年后秒为 1e9 量级）
    return { ms: v < 1e11 ? Math.round(v * 1000) : Math.round(v),
      precision: 'instant', assumedTimezone: false };
  }
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(ms);
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 ||
        d.getUTCDate() !== +m[3]) return null;
    return { ms, precision: 'day', assumedTimezone: false };
  }
  m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(s);
  if (m) {
    const ms = Date.parse(`${m[1]}T${m[2]}+08:00`);
    return Number.isFinite(ms)
      ? { ms, precision: 'instant', assumedTimezone: true } : null;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms)
    ? { ms, precision: 'instant', assumedTimezone: false } : null;
}

function normalizeRecord(raw, index) {
  const bad = reason => ({ rejected: { index, reason } });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return bad('记录须为对象');
  if (payloadRejection(raw)) return bad('payload-rejected 拒绝载荷不进聚合');
  const sourceRaw = pick(raw, ['source', 'sourceId']);
  const source = typeof sourceRaw === 'string'
    ? SOURCE_ALIAS[sourceRaw.trim().toLowerCase()] ??
      SOURCE_ALIAS[sourceRaw.trim()] : undefined;
  if (!source) return bad(`未知来源：${String(sourceRaw)}（仅新浪/东财/扶摇）`);
  const name = cleanName(pick(raw, ['sectorName', 'name', 'boardName']));
  if (!name || name.length > 64) return bad('板块名缺失或过长');
  const changePct = pick(raw, ['changePct', 'pctChange', 'changePercent']);
  if (!fin(changePct) || Math.abs(changePct) > 35)
    return bad('changePct 须为有限 number 且在 ±35% 合理域（不强转、不填零）');

  const invalidFields = [];
  const optNum = (keys, label, ok) => {
    const v = pick(raw, keys);
    if (v === null) return null;
    if (!fin(v) || (ok && !ok(v))) { invalidFields.push(label); return null; }
    return v;
  };
  const riseSpeed = optNum(['riseSpeed', 'riseSpeedPct', 'speedPct', 'changeSpeed'],
    'riseSpeed', v => Math.abs(v) <= 35);
  const limitUpCount = optNum(['limitUpCount', 'limitUp', 'ztCount'],
    'limitUpCount', v => Number.isInteger(v) && v >= 0 && v <= 10000);
  const memberCount = optNum(['memberCount', 'count', 'stockCount'],
    'memberCount', v => Number.isInteger(v) && v > 0 && v <= 10000);
  const fundNetInflow = optNum(
    ['fundNetInflow', 'mainNetInflow', 'netInflow', 'fundFlow'],
    'fundNetInflow', v => Math.abs(v) <= 1e15);
  const amountYuan = optNum(['amountYuan', 'amount', 'turnoverYuan'],
    'amountYuan', v => v >= 0 && v <= 1e15);
  if (limitUpCount !== null && memberCount !== null &&
      limitUpCount > memberCount) {
    invalidFields.push('limitUpCount>memberCount');
  }

  const leaderObj = (raw.leader && typeof raw.leader === 'object')
    ? raw.leader : {};
  const leaderCodeRaw = pick(leaderObj, ['code', 'key']) ??
    pick(raw, ['leaderCode', 'leaderKey']);
  let leaderCode = null;
  if (leaderCodeRaw !== null) {
    const m = typeof leaderCodeRaw === 'string' &&
      /^(?:(sh|sz|bj))?(\d{6})$/i.exec(leaderCodeRaw.trim());
    if (m) leaderCode = (m[1] ? m[1].toLowerCase() : '') + m[2];
    else invalidFields.push('leaderCode');
  }
  const leaderName = cleanName(pick(leaderObj, ['name']) ??
    pick(raw, ['leaderName'])) || null;
  const leaderPctRaw = pick(leaderObj, ['changePct', 'pctChange']) ??
    pick(raw, ['leaderChangePct', 'leaderPct']);
  let leaderChangePct = null;
  if (leaderPctRaw !== null) {
    if (fin(leaderPctRaw) && Math.abs(leaderPctRaw) <= 35)
      leaderChangePct = leaderPctRaw;
    else invalidFields.push('leaderChangePct');
  }
  const leader = (leaderCode || leaderName || leaderChangePct !== null)
    ? { code: leaderCode, name: leaderName, changePct: leaderChangePct }
    : null;

  const taxRaw = pick(raw, ['taxonomy', 'sectorType', 'type']);
  const taxonomy = typeof taxRaw === 'string'
    ? (TAXONOMY_ALIAS[taxRaw.trim().toLowerCase()] ??
       TAXONOMY_ALIAS[taxRaw.trim()] ?? taxRaw.trim().toLowerCase())
    : null;
  const ts = parseSectorTimestamp(
    pick(raw, ['asOf', 'quoteAt', 'timestamp', 'time', 'date', 'asOfMs']));
  const sectorIdRaw = pick(raw, ['sectorId', 'code', 'key', 'boardCode']);

  return { record: {
    index, source, name, taxonomy: taxonomy || null,
    sectorId: sectorIdRaw === null ? null : String(sectorIdRaw),
    changePct, riseSpeed, limitUpCount, memberCount,
    fundNetInflow, amountYuan, leader,
    asOfMs: ts && ts.precision === 'instant' ? ts.ms : null,
    timePrecision: ts ? ts.precision : 'none',
    assumedTimezone: ts ? ts.assumedTimezone : false,
    invalidFields,
  } };
}

const METRICS = ['changePct', 'riseSpeed', 'limitUpCount', 'fundNetInflow'];

function metricConflict(metric, values, tol) {
  // values: [{source, value}]（已剔除 null）
  if (values.length < 2) return null;
  const vs = values.map(v => v.value);
  const min = Math.min(...vs), max = Math.max(...vs);
  if (metric === 'changePct' || metric === 'riseSpeed') {
    return max - min > tol
      ? `跨源差 ${(max - min).toFixed(3)} 超容差 ${tol}` : null;
  }
  if (metric === 'limitUpCount')
    return max !== min ? '涨停家数跨源不一致' : null;
  if (metric === 'fundNetInflow') {
    if (min < 0 && max > 0) return '资金净流入跨源符号相反';
    const denom = Math.max(Math.abs(min), Math.abs(max));
    return denom > 0 && (max - min) / denom > 0.5
      ? '资金净流入跨源相对差 >50%' : null;
  }
  return null;
}

const median = vs => {
  const s = [...vs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function aggregateSectorAnomalies(records, options = {}) {
  const opts = (options && typeof options === 'object') ? options : {};
  const tol = fin(opts.tolerancePct) && opts.tolerancePct >= 0
    ? opts.tolerancePct : 0.5;
  const timeSkewMs = fin(opts.timeSkewMs) && opts.timeSkewMs >= 0
    ? opts.timeSkewMs : 5 * 60 * 1000;
  const maxAgeMs = fin(opts.maxAgeMs) && opts.maxAgeMs >= 0
    ? opts.maxAgeMs : 15 * 60 * 1000;
  const nowMs = fin(opts.now) ? opts.now
    : (parseSectorTimestamp(opts.now)?.ms ?? null);
  const thresholds = { ...DEFAULT_THRESHOLDS,
    ...(opts.thresholds && typeof opts.thresholds === 'object'
      ? Object.fromEntries(Object.entries(opts.thresholds)
          .filter(([, v]) => fin(v))) : {}) };

  const empty = (status, rejected = []) => ({
    status, groups: [], events: [], conflicts: [],
    rankings: { byChangePct: [], byRiseSpeed: [], byLimitUpCount: [],
      byFundNetInflow: [], degradedByChangePct: [] },
    summary: { recordCount: Array.isArray(records) ? records.length : 0,
      acceptedCount: 0, rejectedCount: rejected.length, sectorCount: 0,
      timedSectors: 0, degradedSectors: 0, conflictedSectors: 0,
      up: 0, down: 0, flat: 0, unknownDirection: 0, eventCount: 0,
      sourcesPresent: [] },
    rejected, thresholds,
    notes: ['无可用板块记录，未生成排名与异动事件（不以零填充）'],
  });
  if (!Array.isArray(records)) return empty('invalid',
    [{ index: -1, reason: 'records 须为数组' }]);
  if (records.length === 0) return empty('missing');
  if (records.length > 5000) return empty('invalid',
    [{ index: -1, reason: '单批记录超 5000 上限，拒绝整批' }]);

  const accepted = [], rejected = [];
  records.forEach((raw, i) => {
    const r = normalizeRecord(raw, i);
    if (r.rejected) rejected.push(r.rejected); else accepted.push(r.record);
  });
  if (accepted.length === 0) return empty('invalid', rejected);

  // 时点质量：timed 可进实时口径；untimed/day/stale/future 降级。
  for (const r of accepted) {
    if (r.asOfMs === null) {
      r.timeQuality = r.timePrecision === 'day' ? 'day-only' : 'missing';
    } else if (nowMs !== null && r.asOfMs > nowMs + 60 * 1000) {
      r.timeQuality = 'future';
    } else if (nowMs !== null && nowMs - r.asOfMs > maxAgeMs) {
      r.timeQuality = 'stale';
    } else {
      r.timeQuality = 'timed';
    }
    r.degraded = r.timeQuality !== 'timed';
  }

  // 分组：同名已知 taxonomy 冲突则拆组，未知 taxonomy 单独成组。
  const byName = new Map();
  for (const r of accepted) {
    if (!byName.has(r.name)) byName.set(r.name, []);
    byName.get(r.name).push(r);
  }
  const rawGroups = [];
  for (const [name, recs] of byName) {
    const knownTax = [...new Set(recs.map(r => r.taxonomy).filter(Boolean))];
    if (knownTax.length <= 1) {
      rawGroups.push({ name, taxonomy: knownTax[0] ?? null,
        taxonomySplit: false, recs });
    } else {
      for (const tax of [...knownTax, null]) {
        const sub = recs.filter(r => r.taxonomy === tax);
        if (sub.length) rawGroups.push({ name, taxonomy: tax,
          taxonomySplit: true, recs: sub });
      }
    }
  }

  const conflicts = [];
  const groups = rawGroups.map(g => {
    // 同源归并：最新时点胜；同时点/均无时点且核心数值不一致
    // = 同源冲突，该源退出共识。
    const perSource = new Map();
    for (const src of SECTOR_SOURCES) {
      const rs = g.recs.filter(r => r.source === src);
      if (!rs.length) continue;
      const timed = rs.filter(r => r.asOfMs !== null);
      let chosen = null, dupConflict = null;
      if (timed.length) {
        const latest = Math.max(...timed.map(r => r.asOfMs));
        const atLatest = timed.filter(r => r.asOfMs === latest);
        chosen = atLatest[0];
        if (atLatest.some(r => METRICS.some(m =>
            r[m] !== chosen[m] && !(r[m] === null || chosen[m] === null))))
          dupConflict = '同源同时点多条数值不一致';
      } else {
        chosen = rs[0];
        if (rs.some(r => METRICS.some(m =>
            r[m] !== chosen[m] && !(r[m] === null || chosen[m] === null))))
          dupConflict = '同源无时点多条数值不一致，无法判新旧';
      }
      perSource.set(src, { record: chosen, dupConflict,
        superseded: rs.length - 1 });
      if (dupConflict) conflicts.push({ sectorName: g.name,
        taxonomy: g.taxonomy, metric: 'duplicate', sources: [src],
        reason: dupConflict,
        values: rs.map(r => ({ source: src, changePct: r.changePct,
          asOfMs: r.asOfMs })) });
    }

    const usable = [...perSource.values()]
      .filter(s => !s.dupConflict).map(s => s.record);
    const timedUsable = usable.filter(r => !r.degraded);
    // 有带时点源时共识只用带时点源；整组无时点才用降级源。
    const basis = timedUsable.length ? timedUsable : usable;
    const groupDegraded = timedUsable.length === 0;
    const asOfList = basis.map(r => r.asOfMs).filter(v => v !== null);
    const skew = asOfList.length > 1 &&
      Math.max(...asOfList) - Math.min(...asOfList) > timeSkewMs;

    const metrics = {};
    let hasConflict = [...perSource.values()].some(s => s.dupConflict);
    for (const metric of METRICS) {
      const values = basis.filter(r => r[metric] !== null)
        .map(r => ({ source: r.source, value: r[metric],
          asOfMs: r.asOfMs }));
      const missingSources = SECTOR_SOURCES.filter(s =>
        perSource.has(s) && !values.some(v => v.source === s));
      let consensus = null, conflictReason = null;
      if (values.length) {
        conflictReason = skew && values.length > 1
          ? null : metricConflict(metric, values, tol);
        if (!conflictReason && !(skew && values.length > 1))
          consensus = median(values.map(v => v.value));
      }
      if (conflictReason) {
        hasConflict = true;
        conflicts.push({ sectorName: g.name, taxonomy: g.taxonomy,
          metric, sources: values.map(v => v.source),
          reason: conflictReason, values });
      }
      metrics[metric] = {
        consensus,
        min: values.length ? Math.min(...values.map(v => v.value)) : null,
        max: values.length ? Math.max(...values.map(v => v.value)) : null,
        values, missingSources,
        conflict: conflictReason,
        timeSkew: Boolean(skew && values.length > 1 && !conflictReason),
        corroboration: values.length === 0 ? 'missing'
          : conflictReason ? 'conflict'
          : skew && values.length > 1 ? 'time-skew'
          : values.length > 1 ? 'multi-source' : 'single-source',
      };
    }

    // 领涨股：代码（六位数字部分）跨源不一致 = 冲突，不挑一个。
    const leaders = basis.filter(r => r.leader)
      .map(r => ({ source: r.source, ...r.leader }));
    const leaderDigits = [...new Set(leaders.map(l => l.code)
      .filter(Boolean).map(c => c.slice(-6)))];
    let leader = null, leaderConflict = null;
    if (leaderDigits.length > 1) {
      leaderConflict = '领涨股代码跨源不一致';
      hasConflict = true;
      conflicts.push({ sectorName: g.name, taxonomy: g.taxonomy,
        metric: 'leader', sources: leaders.map(l => l.source),
        reason: leaderConflict, values: leaders });
    } else if (leaders.length) {
      const withCode = leaders.find(l => l.code) ?? leaders[0];
      const pcts = leaders.map(l => l.changePct).filter(v => v !== null);
      leader = { code: withCode.code,
        name: leaders.find(l => l.name)?.name ?? null,
        changePct: pcts.length && Math.max(...pcts) - Math.min(...pcts) <= tol
          ? median(pcts) : null,
        changePctConflict: pcts.length > 1 &&
          Math.max(...pcts) - Math.min(...pcts) > tol,
        sources: leaders.map(l => l.source) };
    }

    return {
      name: g.name, taxonomy: g.taxonomy,
      taxonomySplit: g.taxonomySplit,
      degraded: groupDegraded,
      degradeReasons: groupDegraded
        ? [...new Set(usable.map(r => r.timeQuality))] : [],
      hasUntimedSource: usable.some(r => r.degraded),
      hasConflict, timeSkew: skew,
      asOfMs: asOfList.length ? Math.max(...asOfList) : null,
      asOfRangeMs: asOfList.length
        ? [Math.min(...asOfList), Math.max(...asOfList)] : null,
      sources: [...perSource.entries()].map(([src, s]) => ({
        source: src, sectorId: s.record.sectorId,
        changePct: s.record.changePct, riseSpeed: s.record.riseSpeed,
        limitUpCount: s.record.limitUpCount,
        fundNetInflow: s.record.fundNetInflow,
        amountYuan: s.record.amountYuan,
        memberCount: s.record.memberCount,
        leader: s.record.leader,
        asOfMs: s.record.asOfMs, timeQuality: s.record.timeQuality,
        assumedTimezone: s.record.assumedTimezone,
        invalidFields: s.record.invalidFields,
        duplicateConflict: s.dupConflict, supersededCount: s.superseded,
        inConsensusBasis: basis.includes(s.record),
      })),
      metrics, leader, leaderConflict, leaders,
      // 便捷平铺（仅共识值，冲突/缺失为 null，绝不回填单源冒充）
      changePct: metrics.changePct.consensus,
      riseSpeed: metrics.riseSpeed.consensus,
      limitUpCount: metrics.limitUpCount.consensus,
      fundNetInflow: metrics.fundNetInflow.consensus,
    };
  });

  groups.sort((a, b) =>
    (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity) ||
    a.name.localeCompare(b.name, 'zh'));

  const rankBy = metric => {
    const eligible = groups.filter(g => !g.degraded &&
      g.metrics[metric].consensus !== null);
    eligible.sort((a, b) =>
      b.metrics[metric].consensus - a.metrics[metric].consensus ||
      a.name.localeCompare(b.name, 'zh'));
    let rank = 0, prev = null;
    return eligible.map((g, i) => {
      const value = g.metrics[metric].consensus;
      if (prev === null || value !== prev) { rank = i + 1; prev = value; }
      return { rank, name: g.name, taxonomy: g.taxonomy, value,
        sources: g.metrics[metric].values.map(v => v.source),
        corroboration: g.metrics[metric].corroboration,
        asOfMs: g.asOfMs };
    });
  };
  const degradedByChangePct = groups
    .filter(g => g.degraded && g.changePct !== null)
    .sort((a, b) => b.changePct - a.changePct ||
      a.name.localeCompare(b.name, 'zh'))
    .map((g, i) => ({ rank: i + 1, name: g.name, taxonomy: g.taxonomy,
      value: g.changePct, degraded: true,
      degradeReasons: g.degradeReasons,
      sources: g.metrics.changePct.values.map(v => v.source) }));

  // 异动事件：冲突/时点错位指标不判定；降级组 provisional 降档。
  const events = [];
  const sevDown = s => s === 'high' ? 'medium' : 'low';
  for (const g of groups) {
    const push = (type, severity, value, metric) => {
      const provisional = g.degraded;
      events.push({
        id: `${g.taxonomy ?? 'unknown'}|${g.name}|${type}`,
        type, sectorName: g.name, taxonomy: g.taxonomy,
        severity: provisional ? sevDown(severity) : severity,
        value, metric,
        confirmed: !provisional,
        provisional,
        degradeReasons: g.degradeReasons,
        evidence: g.metrics[metric]?.corroboration ??
          (g.leader ? 'leader' : 'single-source'),
        sources: g.metrics[metric]?.values.map(v => v.source) ??
          (g.leader?.sources ?? []),
        asOfMs: g.asOfMs,
      });
    };
    const cp = g.changePct, rs = g.riseSpeed,
      lu = g.limitUpCount, fund = g.fundNetInflow;
    if (cp !== null && cp >= thresholds.surgePct)
      push('surge', cp >= thresholds.strongSurgePct ? 'high' : 'medium',
        cp, 'changePct');
    if (cp !== null && cp <= thresholds.plungePct)
      push('plunge', cp <= thresholds.strongPlungePct ? 'high' : 'medium',
        cp, 'changePct');
    if (rs !== null && rs >= thresholds.fastRiseSpeed)
      push('fast-rise', 'medium', rs, 'riseSpeed');
    if (rs !== null && rs <= thresholds.fastFallSpeed)
      push('fast-fall', 'medium', rs, 'riseSpeed');
    if (lu !== null && lu >= thresholds.limitUpCluster)
      push('limit-up-cluster',
        lu >= thresholds.strongLimitUpCluster ? 'high' : 'medium',
        lu, 'limitUpCount');
    if (fund !== null && cp !== null &&
        fund >= thresholds.fundResonanceYuan && cp >= thresholds.surgePct)
      push('fund-resonance', 'medium', fund, 'fundNetInflow');
    if (g.leader && g.leader.changePct !== null &&
        g.leader.changePct >= thresholds.leaderStrongPct &&
        cp !== null && cp >= thresholds.surgePct)
      push('leader-strong', 'medium', g.leader.changePct, 'changePct');
    if (g.hasConflict)
      events.push({ id: `${g.taxonomy ?? 'unknown'}|${g.name}|source-conflict`,
        type: 'source-conflict', sectorName: g.name,
        taxonomy: g.taxonomy, severity: 'medium', value: null,
        metric: null, confirmed: false, provisional: true,
        degradeReasons: g.degradeReasons, evidence: 'conflict',
        sources: g.sources.map(s => s.source), asOfMs: g.asOfMs });
  }
  const sevOrder = { high: 0, medium: 1, low: 2 };
  events.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity] ||
    Number(b.confirmed) - Number(a.confirmed) ||
    a.sectorName.localeCompare(b.sectorName, 'zh') ||
    a.type.localeCompare(b.type));

  const consensusPcts = groups.map(g => g.changePct).filter(v => v !== null);
  const partial = rejected.length > 0 || conflicts.length > 0 ||
    groups.some(g => g.degraded || g.taxonomySplit) ||
    accepted.some(r => r.invalidFields.length > 0);
  return {
    status: partial ? 'partial' : 'ok',
    groups, events, conflicts,
    rankings: {
      byChangePct: rankBy('changePct'),
      byRiseSpeed: rankBy('riseSpeed'),
      byLimitUpCount: rankBy('limitUpCount'),
      byFundNetInflow: rankBy('fundNetInflow'),
      degradedByChangePct,
    },
    summary: {
      recordCount: records.length,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      sectorCount: groups.length,
      timedSectors: groups.filter(g => !g.degraded).length,
      degradedSectors: groups.filter(g => g.degraded).length,
      conflictedSectors: groups.filter(g => g.hasConflict).length,
      up: consensusPcts.filter(v => v > 0).length,
      down: consensusPcts.filter(v => v < 0).length,
      flat: consensusPcts.filter(v => v === 0).length,
      unknownDirection: groups.length - consensusPcts.length,
      eventCount: events.length,
      sourcesPresent: SECTOR_SOURCES.filter(s =>
        accepted.some(r => r.source === s)),
    },
    rejected, thresholds,
    notes: [
      '共识值仅在跨源一致（容差内）时给出；冲突指标 consensus=null、各源原值并列',
      '无时点/仅日期/过期/未来时点组降级：不进实时排名，事件 provisional',
      '资金/涨速/涨停家数有则用、缺则标 missingSources，不填零',
      '异动阈值为展示口径，非策略信号',
    ],
  };
}
