// batch71 线7/10 P1A m03 缺口独立修复（2026-12-19）：C03/EV08/EV09/EV10/EV12。
// 只新增本模块，不改 poolBoard/共享文件，未接正式入口，真实回包未验。
// 原则：分母/分页/ran/judged/模型/封单等缺字段一律 null+gap，不填零、
// 不用 count 冒充分母、不由空池/池成员推断未运行/晋级、不由减法补计数。

import { payloadRejection } from './muse-wiring-state.mjs';
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const rowsOf = (p) => {
  for (const k of ['rows', 'items', 'candidates']) if (Array.isArray(p?.[k])) return p[k];
  return null;
};
const codeOf = (r) => {
  const c = r?.code ?? r?.stockCode ?? r?.symbol;
  if (typeof c === 'string' && c.trim()) return c.trim().toUpperCase();
  if (typeof c === 'number' && Number.isFinite(c)) return String(c);
  return null;
};
const nonNegInt = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const day10 = (v) => {
  const t = String(v ?? '').trim();
  if (/^\d{8}$/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
};
function dedup(rows) {
  const seen = new Set(); const duplicateCodes = []; let missingCodeCount = 0;
  for (const r of rows ?? []) {
    const c = codeOf(r);
    if (!c) { missingCodeCount += 1; continue; }
    if (seen.has(c)) { if (!duplicateCodes.includes(c)) duplicateCodes.push(c); }
    else seen.add(c);
  }
  return {
    rawCount: rows ? rows.length : null,
    uniqueCount: rows ? seen.size : null,
    duplicateCodes, missingCodeCount,
  };
}

// ---------- C03 七池分母/分页/去重 ----------
export const C03_SEVEN_POOLS = Object.freeze(
  ['量化发现', '竞价引力', '盘中动量', '洗盘观察', '封板前哨', '短线信号', '全部命中']);
const DENOM_FIELDS = ['denominator', 'totalScanned', 'totalStocks', 'scanTotal', 'universeCount'];

export function auditC03Pool(raw, { expectDay = null } = {}) {
  const p = obj(raw); const gaps = []; const conflicts = [];
  const pool = typeof p.pool === 'string' ? p.pool : null;
  const rows = rowsOf(p);
  if (!rows) gaps.push('无 rows/items/candidates 行数组，不计0');
  const dd = dedup(rows);
  if (dd.duplicateCodes.length) conflicts.push(`重复代码:${dd.duplicateCodes.join(',')}`);
  if (dd.missingCodeCount) gaps.push(`${dd.missingCodeCount}行无代码，无法去重核验`);

  // 分母：只认显式分母字段；count/reportedCount/total 是分子/总数口径不明，不冒充。
  const denomVals = DENOM_FIELDS
    .filter((k) => p[k] != null).map((k) => [k, nonNegInt(p[k])]);
  let denominator = null; let denominatorSource = null;
  if (!denomVals.length) gaps.push('分母缺失（denominator/totalScanned/totalStocks 均无），不以 count 代替');
  else if (denomVals.some(([, v]) => v === null)) conflicts.push('分母字段非非负整数');
  else if (new Set(denomVals.map(([, v]) => v)).size > 1)
    conflicts.push(`分母多字段冲突:${denomVals.map(([k, v]) => `${k}=${v}`).join(',')}`);
  else { denominator = denomVals[0][1]; denominatorSource = denomVals[0][0]; }
  if (denominator !== null && dd.uniqueCount !== null && denominator < dd.uniqueCount)
    conflicts.push(`分母${denominator}<去重行数${dd.uniqueCount}`);

  const reported = nonNegInt(p.reportedCount ?? p.count);
  if (reported !== null && rows && reported !== rows.length && p.hasMore !== true && p.page == null)
    conflicts.push(`reportedCount/count=${reported} 与行数${rows.length}不一致且无分页说明`);

  // 分页：page/pageSize/hasMore/totalPages 任一出现才核一致性，全缺=未提供。
  const page = p.page ?? p.pageNo ?? null;
  const pageSize = p.pageSize ?? p.size ?? null;
  const totalPages = p.totalPages ?? null;
  const hasMore = typeof p.hasMore === 'boolean' ? p.hasMore : null;
  let paginationState = 'missing';
  if (page == null && pageSize == null && totalPages == null && hasMore === null)
    gaps.push('分页信息未提供（page/pageSize/hasMore 均无）');
  else {
    paginationState = 'known';
    if (page != null && !(Number.isInteger(page) && page >= 1)) conflicts.push('page 非正整数');
    if (pageSize != null && !(Number.isInteger(pageSize) && pageSize > 0)) conflicts.push('pageSize 非正整数');
    if (rows && Number.isInteger(pageSize) && pageSize > 0 && rows.length > pageSize)
      conflicts.push(`行数${rows.length}>pageSize${pageSize}`);
    if (Number.isInteger(page) && Number.isInteger(totalPages)) {
      if (page > totalPages) conflicts.push(`page${page}>totalPages${totalPages}`);
      if (hasMore === true && page >= totalPages) conflicts.push('hasMore=true 但已到末页');
      if (Object.is(hasMore, false) && page < totalPages) conflicts.push('hasMore=false 但未到末页');
    }
    if (hasMore === true && p.nextCursor == null && page == null)
      gaps.push('hasMore=true 但无 nextCursor/page，无法续页核验');
  }

  const day = day10(p.tradeDate ?? p.snapshotDay ?? p.day);
  if (!day) gaps.push('池日期缺失');
  else if (expectDay && day !== day10(expectDay)) conflicts.push(`池日期${day}≠期望日${day10(expectDay)}`);
  const state = typeof p.state === 'string' ? p.state : null;
  if (!state) gaps.push('池状态缺失');

  return {
    pool, day, state, denominator, denominatorSource,
    pagination: { page, pageSize, totalPages, hasMore, state: paginationState },
    dedup: dd, gaps, conflicts,
    verdict: conflicts.length ? 'conflict' : gaps.length ? 'partial' : 'complete',
  };
}

export function auditC03(pools, opts = {}) {
  const list = Array.isArray(pools) ? pools : [];
  const items = list.map((p) => auditC03Pool(p, opts));
  const present = items.map((i) => i.pool).filter(Boolean);
  const missingPools = C03_SEVEN_POOLS.filter((n) => !present.includes(n));
  const dupPools = present.filter((n, i) => present.indexOf(n) !== i);
  return {
    id: 'C03', items, missingPools, dupPools: [...new Set(dupPools)],
    verdict: missingPools.length || dupPools.length || items.some((i) => i.verdict === 'conflict')
      ? 'gap' : items.every((i) => i.verdict === 'complete') && items.length === 7 ? 'complete' : 'partial',
    note: '七池与22池口径并存待主工程确认；真实回包未验',
  };
}

// ---------- EV08 没运行/未判/有效零命中 ----------
export function classifyEV08(raw) {
  const p = obj(raw); const rows = rowsOf(p);
  const rowCount = nonNegInt(p.rowCount ?? p.count) ?? (rows ? rows.length : null);
  const conflicts = [];
  if (rows && nonNegInt(p.rowCount) !== null && p.rowCount !== rows.length)
    conflicts.push(`rowCount=${p.rowCount}≠行数${rows.length}`);
  if (Object.is(p.ran, false) && p.judged === true) conflicts.push('ran=false 但 judged=true');
  if (Object.is(p.ran, false) && rowCount > 0) conflicts.push('ran=false 但有行');
  let poolState = 'unknown'; const gaps = [];
  if (conflicts.length) poolState = 'conflict';
  else if (Object.is(p.ran, false)) poolState = 'not-run';
  else if (p.ran === true && Object.is(p.judged, false)) poolState = 'unjudged';
  else if (p.ran === true && p.judged === true)
    poolState = rowCount === 0 ? 'zero-hit' : rowCount > 0 ? 'has-rows' : 'unknown';
  // ran/judged 缺失：empty/missing/forbidden/locked/stale/simulated/error
  // 均不得推断为 not-run/unjudged/zero-hit。
  if (poolState === 'unknown')
    gaps.push(`ran/judged 未显式提供（poolBoard state=${p.state ?? '无'} 不可推断无行原因）`);
  if (rowCount === null) gaps.push('rowCount/行数组缺失，不计0');
  return { id: 'EV08', poolId: p.poolId ?? p.pool ?? null, poolState, rowCount, gaps, conflicts,
    verdict: conflicts.length ? 'conflict' : poolState === 'unknown' ? 'gap' : 'complete' };
}

// ---------- EV09 命名冲突：学习档案 ≠ POOL13 ----------
export function auditEV09(raw) {
  const p = obj(raw); const learning = obj(p.learning ?? p.learnStatus);
  const modelVersion = learning.modelVersion ?? learning.model_version ?? null;
  const learningProfileDay = day10(learning.learningProfileDay ?? learning.profileDay);
  const gaps = ['命名冲突待主工程/台账裁决（字段齐全也不判 complete）'];
  if (!modelVersion) gaps.push('modelVersion 无来源（learning 回包未提供，不从池13行借用）');
  if (!learningProfileDay) gaps.push('learningProfileDay 无来源');
  if (!p.pool14) gaps.push('POOL14 全市场扫描未提供，无法与学习档案关联核对');
  return {
    id: 'EV09',
    namingConflict: 'EV09 标题「学习池13」与 POOL13=形态前沿(state.ztPre) 冲突；'
      + '规范口径：POOL13=形态前沿、POOL14=全市场扫描，学习档案为独立命名空间 learning，不得映射到池13',
    canonical: { POOL13: '形态前沿', POOL14: '全市场扫描', learning: '独立学习档案（/api/learn-status 等）' },
    modelVersion: modelVersion ?? null, learningProfileDay,
    pool13Name: obj(p.pool13).pool ?? null, pool14Name: obj(p.pool14).pool ?? null,
    gaps, verdict: gaps.length ? 'partial' : 'complete',
    note: '命名冲突须主工程/台账裁决改标题或编号，本模块只隔离不改名；真实回包未验',
  };
}

// ---------- EV10 518/55 输入与失效隔离 ----------
export function auditEV10(raw) {
  const p = obj(raw); const gaps = []; const conflicts = [];
  const inputCount = nonNegInt(p.inputCount);
  const keptCount = nonNegInt(p.keptCount);
  const invalidatedCount = nonNegInt(p.invalidatedCount);
  for (const [k, v] of [['inputCount', inputCount], ['keptCount', keptCount],
    ['invalidatedCount', invalidatedCount]])
    if (v === null) gaps.push(`${k} 无来源（不由其余两数减法补齐）`);
  if (inputCount !== null && keptCount !== null && invalidatedCount !== null
      && keptCount + invalidatedCount !== inputCount)
    conflicts.push(`kept${keptCount}+invalidated${invalidatedCount}≠input${inputCount}`);
  const codes = (a) => (Array.isArray(a) ? a.map((x) => codeOf(typeof x === 'object' ? x : { code: x })).filter(Boolean) : null);
  const kept = codes(p.keptCodes); const invalidated = codes(p.invalidatedCodes);
  const input = codes(p.inputCodes);
  let overlap = [];
  if (kept && invalidated) {
    overlap = kept.filter((c) => invalidated.includes(c));
    if (overlap.length) conflicts.push(`保留与失效隔离重叠:${[...new Set(overlap)].join(',')}`);
  } else gaps.push('keptCodes/invalidatedCodes 未提供，隔离只能核计数不能核逐股');
  if (kept && keptCount !== null && new Set(kept).size !== keptCount)
    conflicts.push('keptCodes 去重数≠keptCount');
  if (invalidated && invalidatedCount !== null && new Set(invalidated).size !== invalidatedCount)
    conflicts.push('invalidatedCodes 去重数≠invalidatedCount');
  if (input && kept && invalidated) {
    const union = new Set([...kept, ...invalidated]);
    const missing = input.filter((c) => !union.has(c));
    const extra = [...union].filter((c) => !input.includes(c));
    if (missing.length) conflicts.push(`输入未交代去向:${missing.join(',')}`);
    if (extra.length) conflicts.push(`保留/失效含输入外代码:${extra.join(',')}`);
  }
  return { id: 'EV10', inputCount, keptCount, invalidatedCount,
    overlap: [...new Set(overlap)], gaps, conflicts,
    verdict: conflicts.length ? 'conflict' : gaps.length ? 'partial' : 'complete',
    note: '518/55 为标题样本口径不硬编码期望值；真实回包未验' };
}

// ---------- EV12 接力05/06/07 封单与晋级分开核 ----------
export function auditEV12(raw) {
  const p = obj(raw);
  const defs = [['05', '一进二'], ['06', '二进三'], ['07', '连板接力']];
  const pools = defs.map(([poolId, name]) => {
    const src = obj(p[poolId] ?? p[`POOL${poolId}`] ?? p[name]);
    const rows = rowsOf(src); const gaps = []; const conflicts = [];
    if (!rows) gaps.push(`接力${poolId} ${name} 行数组缺失，不计0`);
    let verified = 0; let unverified = 0; let promotedCount = 0;
    for (const r of rows ?? []) {
      const code = codeOf(r) ?? '(无代码)';
      const sealed = typeof r?.sealedAmount === 'number' && Number.isFinite(r.sealedAmount)
        ? r.sealedAmount : null;
      const promoted = typeof r?.promoted === 'boolean' ? r.promoted : null;
      const sealVerified = typeof r?.sealVerified === 'boolean' ? r.sealVerified : null;
      if (promoted === true) {
        promotedCount += 1;
        if (sealVerified !== true || !(sealed > 0))
          conflicts.push(`${code} promoted=true 但 sealVerified/sealedAmount 未证实（晋级不得由池成员推断）`);
      }
      if (sealVerified === true && !(sealed > 0))
        conflicts.push(`${code} sealVerified=true 但 sealedAmount 缺失/≤0`);
      if (sealed === null || promoted === null || sealVerified === null) unverified += 1;
      else verified += 1;
    }
    if (unverified) gaps.push(`${unverified}行 sealedAmount/promoted/sealVerified 不全，未核验不等于未晋级`);
    const dd = dedup(rows);
    if (dd.duplicateCodes.length) conflicts.push(`池内重复:${dd.duplicateCodes.join(',')}`);
    return { poolId, name, rowCount: rows ? rows.length : null,
      verified, unverified, promotedCount, gaps, conflicts,
      verdict: conflicts.length ? 'conflict' : gaps.length ? 'partial' : 'complete' };
  });
  // 跨池同代码只登记不合并（05→06→07 本可递进，须逐池证据）
  const seenIn = new Map();
  for (const pool of pools) {
    const src = obj(p[pool.poolId] ?? p[`POOL${pool.poolId}`] ?? p[pool.name]);
    for (const r of rowsOf(src) ?? []) {
      const c = codeOf(r); if (!c) continue;
      seenIn.set(c, [...(seenIn.get(c) ?? []), pool.poolId]);
    }
  }
  const crossPoolCodes = [...seenIn].filter(([, v]) => v.length > 1)
    .map(([code, inPools]) => ({ code, inPools }));
  return { id: 'EV12', pools, crossPoolCodes,
    verdict: pools.some((x) => x.verdict === 'conflict') ? 'conflict'
      : pools.every((x) => x.verdict === 'complete') ? 'complete' : 'partial',
    note: '三池分开核，跨池出现不自动证明晋级；真实回包未验' };
}

export function auditM03Gaps(input = {}) {
  const rej = payloadRejection(input);
  if (rej) return { total: 0, items: [], rejected: rej, unverifiedRealPayload: 0, summary: { complete: 0, partial: 0, gapOrConflict: 0 } };
  const p = obj(input);
  const items = [
    auditC03(p.c03Pools, { expectDay: p.expectDay ?? null }),
    classifyEV08(p.ev08),
    auditEV09(p.ev09),
    auditEV10(p.ev10),
    auditEV12(p.ev12),
  ];
  return {
    total: items.length, items, unverifiedRealPayload: items.length,
    summary: {
      complete: items.filter((i) => i.verdict === 'complete').length,
      partial: items.filter((i) => i.verdict === 'partial').length,
      gapOrConflict: items.filter((i) => i.verdict === 'gap' || i.verdict === 'conflict').length,
    },
  };
}
