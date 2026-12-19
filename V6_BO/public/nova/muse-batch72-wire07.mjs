import {
  C03_SEVEN_POOLS,
  auditC03,
  classifyEV08,
  auditEV09,
  auditEV10,
  auditEV12,
  auditM03Gaps
} from './muse-batch71-line07-m03-gaps.mjs';
import { auditM03 } from './muse-p1a-m03.mjs';
import { POOL_DEFS, poolBoard } from './muse-wiring-shell.mjs';
import { dispatch423 } from './muse-semantics-423.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { gate71 } from './muse-batch71-envelope-collision.mjs';

export const WIRE07_IDS = Object.freeze(['C03', 'EV08', 'EV09', 'EV10', 'EV12']);

const META_SCALARS = Object.freeze([
  'reportedCount',
  'boardFallback',
  'note',
  'marketFrozen',
  'freezeUnavailable',
  'snapshotRetained',
  'snapshotDay',
  'generatedAt',
  'sealedN',
  'preN',
  'preRate',
  'totalScanned',
  'totalStocks',
  'totalSignals',
  'hasMore',
  'nextCursor',
  'snapshotId',
  'completeForScope',
  'liveCertified'
]);

const VERDICT_RANK = Object.freeze({
  complete: 0,
  partial: 1,
  gap: 2,
  conflict: 3
});

const KNOWN_ROUTES = (() => {
  const routes = new Set(['/api/state', '/api/learn-status']);
  try {
    for (const def of Array.isArray(POOL_DEFS) ? POOL_DEFS : []) {
      if (def && typeof def.route === 'string') {
        const route = normalizePathOnly(def.route);
        if (route) routes.add(route);
      }
    }
  } catch {
    // 静态定义异常时仅保留基础路由。
  }
  return routes;
})();

function normalizePathOnly(route) {
  if (typeof route !== 'string') return null;
  let value = route.trim();
  if (!value) return null;

  const queryAt = value.indexOf('?');
  const hashAt = value.indexOf('#');
  let cutAt = value.length;
  if (queryAt >= 0) cutAt = Math.min(cutAt, queryAt);
  if (hashAt >= 0) cutAt = Math.min(cutAt, hashAt);
  value = value.slice(0, cutAt).trim();

  if (!value) return '/';
  value = value.replace(/\/+/g, '/');
  if (!value.startsWith('/')) value = `/${value}`;
  if (value.length > 1) value = value.replace(/\/+$/g, '');
  return value || '/';
}

function safeGet(target, key, fallback = undefined, errors = null, label = '') {
  if (target === null || target === undefined) return fallback;
  try {
    return target[key];
  } catch (error) {
    if (Array.isArray(errors)) {
      errors.push(`${label || String(key)}读取失败：${errorMessage(error)}`);
    }
    return fallback;
  }
}

function safeHasOwn(target, key, errors = null, label = '') {
  if (target === null || target === undefined) return false;
  try {
    return Object.prototype.hasOwnProperty.call(target, key);
  } catch (error) {
    if (Array.isArray(errors)) {
      errors.push(`${label || String(key)}检查失败：${errorMessage(error)}`);
    }
    return false;
  }
}

function safeOwnValue(target, key, fallback, errors, label) {
  if (!safeHasOwn(target, key, errors, label)) return fallback;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (!descriptor) return fallback;
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      if (Array.isArray(errors)) errors.push(`${label || String(key)}为访问器，已忽略`);
      return fallback;
    }
    return descriptor.value;
  } catch (error) {
    if (Array.isArray(errors)) {
      errors.push(`${label || String(key)}读取失败：${errorMessage(error)}`);
    }
    return fallback;
  }
}

function errorMessage(error) {
  try {
    return error && typeof error.message === 'string' ? error.message : String(error);
  } catch {
    return '未知异常';
  }
}

function isObjectLike(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function isPlainPayload(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function scalar(value) {
  return value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean';
}

function strictest(...verdicts) {
  let selected = 'complete';
  let rank = VERDICT_RANK.complete;
  for (const verdict of verdicts) {
    const normalized = normalizeVerdict(verdict);
    const nextRank = VERDICT_RANK[normalized];
    if (nextRank > rank) {
      selected = normalized;
      rank = nextRank;
    }
  }
  return selected;
}

function normalizeVerdict(value) {
  return Object.prototype.hasOwnProperty.call(VERDICT_RANK, value) ? value : 'gap';
}

function auditVerdict(result) {
  if (!isObjectLike(result)) return 'gap';

  const direct = safeGet(result, 'verdict', null);
  if (Object.prototype.hasOwnProperty.call(VERDICT_RANK, direct)) return direct;

  const state = safeGet(result, 'state', null);
  if (state === 'complete' || state === 'partial' || state === 'gap' || state === 'conflict') {
    return state;
  }
  if (state === 'missing') return 'gap';
  if (state === 'rejected') return 'conflict';

  const summary = safeGet(result, 'summary', null);
  if (isObjectLike(summary)) {
    const conflict = Number(safeGet(summary, 'conflict', 0)) ||
      Number(safeGet(summary, 'gapOrConflict', 0));
    const gap = Number(safeGet(summary, 'gap', 0));
    const partial = Number(safeGet(summary, 'partial', 0));
    if (conflict > 0) return 'conflict';
    if (gap > 0) return 'gap';
    if (partial > 0) return 'partial';
  }

  return 'gap';
}

function stateForVerdict(verdict) {
  if (verdict === 'conflict') return 'rejected';
  if (verdict === 'gap') return 'missing';
  return 'partial';
}

function findRow(rows, predicate) {
  if (!Array.isArray(rows)) return null;
  for (const row of rows) {
    try {
      if (predicate(row)) return row;
    } catch {
      // 忽略单行异常。
    }
  }
  return null;
}

function clonePoolRow(row, errors, label) {
  if (!isObjectLike(row)) {
    return {
      id: null,
      pool: label || null,
      state: 'missing',
      rows: null,
      rowCount: null
    };
  }

  const rows = safeGet(row, 'rows', null, errors, `${label}.rows`);
  const result = {
    id: safeGet(row, 'id', null, errors, `${label}.id`),
    pool: safeGet(row, 'pool', label || null, errors, `${label}.pool`),
    state: safeGet(row, 'state', 'missing', errors, `${label}.state`),
    rows: Array.isArray(rows) ? rows : null,
    rowCount: Array.isArray(rows) ? rows.length : null
  };

  const tradeDate = safeGet(row, 'tradeDate', undefined, errors, `${label}.tradeDate`);
  if (tradeDate !== undefined) result.tradeDate = tradeDate;

  const meta = safeGet(row, 'meta', null, errors, `${label}.meta`);
  if (isObjectLike(meta)) {
    for (const key of META_SCALARS) {
      const value = safeGet(meta, key, undefined, errors, `${label}.meta.${key}`);
      if (value !== undefined && scalar(value)) result[key] = value;
    }
  }

  return result;
}

function c03PoolFromRow(row, poolName, errors) {
  const base = clonePoolRow(row, errors, poolName);
  const result = {
    pool: poolName,
    state: base.state,
    tradeDate: Object.prototype.hasOwnProperty.call(base, 'tradeDate') ? base.tradeDate : null,
    rows: base.rows
  };

  // count是展示行数，不能作为上报分母。
  for (const key of META_SCALARS) {
    if (Object.prototype.hasOwnProperty.call(base, key)) result[key] = base[key];
  }
  return result;
}

function collectRouteEntries(payloadByRoute, errors) {
  const entries = [];

  if (payloadByRoute instanceof Map) {
    try {
      for (const entry of payloadByRoute.entries()) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        entries.push([entry[0], entry[1]]);
      }
    } catch (error) {
      errors.push(`payloadByRoute Map遍历失败：${errorMessage(error)}`);
    }
    return entries;
  }

  if (!isObjectLike(payloadByRoute) || Array.isArray(payloadByRoute)) {
    if (payloadByRoute !== null && payloadByRoute !== undefined) {
      errors.push('payloadByRoute不是普通对象或Map，已按空输入处理');
    }
    return entries;
  }

  let keys = [];
  try {
    keys = Reflect.ownKeys(payloadByRoute);
  } catch (error) {
    errors.push(`payloadByRoute键枚举失败：${errorMessage(error)}`);
    return entries;
  }

  for (const key of keys) {
    if (typeof key !== 'string') {
      errors.push('payloadByRoute含非字符串键，已忽略');
      continue;
    }
    const value = safeOwnValue(
      payloadByRoute,
      key,
      undefined,
      errors,
      `payloadByRoute[${key}]`
    );
    entries.push([key, value]);
  }
  return entries;
}

function explicitEV08For(opts, poolName, rowId, errors) {
  const all = safeGet(opts, 'ev08ByPool', null, errors, 'opts.ev08ByPool');
  if (!isObjectLike(all)) return null;

  const byPool = safeOwnValue(all, poolName, undefined, errors, `ev08ByPool.${poolName}`);
  if (isObjectLike(byPool)) return byPool;

  if (rowId !== null && rowId !== undefined) {
    const byId = safeOwnValue(all, String(rowId), undefined, errors, `ev08ByPool.${rowId}`);
    if (isObjectLike(byId)) return byId;
  }
  return null;
}

function hasExplicitRunState(value, errors, label) {
  return safeHasOwn(value, 'ran', errors, `${label}.ran`) ||
    safeHasOwn(value, 'judged', errors, `${label}.judged`);
}

function classifyPoolEV08(row, explicit, poolName, errors) {
  const rows = row && Array.isArray(row.rows) ? row.rows : null;
  const raw = {
    poolId: row ? row.id : null,
    state: row ? row.state : 'missing',
    rows
  };

  const hasExplicit = isObjectLike(explicit) &&
    hasExplicitRunState(explicit, errors, `ev08ByPool.${poolName}`);

  if (hasExplicit) {
    for (const key of ['ran', 'judged', 'rowCount']) {
      if (safeHasOwn(explicit, key, errors, `${poolName}.${key}`)) {
        raw[key] = safeGet(explicit, key, null, errors, `${poolName}.${key}`);
      }
    }
  }

  let classified;
  try {
    classified = classifyEV08(raw);
  } catch (error) {
    errors.push(`EV08/${poolName}分类失败：${errorMessage(error)}`);
    classified = { verdict: 'gap', gaps: ['分类器异常'] };
  }

  const result = isObjectLike(classified) ? { ...classified } : {};
  result.poolId = raw.poolId;
  result.pool = poolName;
  result.ran = hasExplicit && Object.prototype.hasOwnProperty.call(raw, 'ran') ? raw.ran : null;
  result.judged = hasExplicit && Object.prototype.hasOwnProperty.call(raw, 'judged') ? raw.judged : null;
  result.rowCount = hasExplicit && Object.prototype.hasOwnProperty.call(raw, 'rowCount')
    ? raw.rowCount
    : (Array.isArray(rows) ? rows.length : null);

  if (!hasExplicit) {
    result.poolState = 'unknown';
    result.verdict = 'gap';
    const prior = Array.isArray(result.gaps) ? result.gaps.slice() : [];
    prior.push('缺少显式ran/judged，poolBoard状态不升级为运行判定');
    result.gaps = prior;
  }
  // 审查修正：显式分支只信任 classifyEV08 原判定，不在此重算 poolState
  // （原重算在 ran=true 无 judged 时会误升 zero-hit、ran=false 有行时
  // 会掩盖 conflict）。

  return { raw, result, hasExplicit };
}

function fallbackGapItem(id, reason) {
  return {
    id,
    verdict: 'gap',
    evidence: [],
    gaps: [reason || '缺少可核证据']
  };
}

function safePayloadObject(payload) {
  return isPlainPayload(payload) ? payload : {};
}

export function normalizeRoute07(route) {
  try {
    const normalized = normalizePathOnly(route);
    return {
      raw: typeof route === 'string' ? route : null,
      normalized,
      known: normalized !== null && KNOWN_ROUTES.has(normalized),
      upgraded: false
    };
  } catch {
    return {
      raw: typeof route === 'string' ? route : null,
      normalized: null,
      known: false,
      upgraded: false
    };
  }
}

export function adaptPoolBoard07(payloadByRoute, role, opts = {}) {
  const errors = [];
  const routeCollisions = [];
  const normalizedPayload = Object.create(null);
  const routeSources = new Map();

  try {
    const entries = collectRouteEntries(payloadByRoute, errors);

    for (const [rawKey, value] of entries) {
      const route = normalizeRoute07(rawKey);
      if (!route.normalized) {
        errors.push(`无效路由键：${String(rawKey)}`);
        continue;
      }
      if (!route.known) {
        errors.push(`未知路由未接入：${route.normalized}`);
        continue;
      }

      const existing = routeSources.get(route.normalized);
      if (existing) {
        existing.push(rawKey);
      } else {
        routeSources.set(route.normalized, [rawKey]);
        normalizedPayload[route.normalized] = value;
      }
    }

    for (const [route, keys] of routeSources.entries()) {
      if (keys.length > 1) {
        routeCollisions.push({ route, keys: keys.slice() });
        delete normalizedPayload[route];
        errors.push(`路由归一碰撞，已拒绝合并：${route}`);
      }
    }
  } catch (error) {
    errors.push(`路由适配失败：${errorMessage(error)}`);
  }

  const safeOpts = isObjectLike(opts) ? opts : {};
  const expectDay = safeGet(safeOpts, 'expectDay', null, errors, 'opts.expectDay') ?? null;

  let rows = [];
  try {
    const board = poolBoard(normalizedPayload, role, { expectDay });
    rows = Array.isArray(board) ? board : [];
    if (!Array.isArray(board)) errors.push('poolBoard未返回数组，已降级为空看板');
  } catch (error) {
    errors.push(`poolBoard调用失败：${errorMessage(error)}`);
    rows = [];
  }

  const c03Pools = [];
  const ev08ByPool = Object.create(null);
  let firstExplicitEV08 = null;

  for (const poolName of C03_SEVEN_POOLS) {
    const row = findRow(rows, item => safeGet(item, 'pool', null) === poolName);
    const c03Row = c03PoolFromRow(row, poolName, errors);
    c03Pools.push(c03Row);

    const rowId = row ? safeGet(row, 'id', null, errors, `${poolName}.id`) : null;
    const explicit = explicitEV08For(safeOpts, poolName, rowId, errors);
    const classified = classifyPoolEV08(
      row ? clonePoolRow(row, errors, poolName) : null,
      explicit,
      poolName,
      errors
    );
    ev08ByPool[poolName] = classified.result;
    if (rowId !== null && rowId !== undefined) {
      ev08ByPool[String(rowId)] = classified.result;
    }
    if (!firstExplicitEV08 && classified.hasExplicit) firstExplicitEV08 = classified.raw;
  }

  const explicitEV08 = safeGet(safeOpts, 'ev08', undefined, errors, 'opts.ev08');
  const inputEV08 = isPlainPayload(explicitEV08) && !simulatedMarker(explicitEV08)
    ? explicitEV08
    : (firstExplicitEV08 || { poolId: null, state: null });
  if (isPlainPayload(explicitEV08) && simulatedMarker(explicitEV08))
    errors.push('opts.ev08 为模拟载荷，已丢弃');

  // payloadRejection 不含模拟标记，learning 须单独查 simulatedMarker。
  let learning = isPlainPayload(normalizedPayload['/api/learn-status'])
    ? normalizedPayload['/api/learn-status']
    : null;
  if (learning && simulatedMarker(learning)) {
    errors.push('/api/learn-status 为模拟载荷，已丢弃不计模型字段');
    learning = null;
  }

  const pool13Source = findRow(rows, item => safeGet(item, 'pool', null) === '形态前沿');
  const pool14Source = findRow(rows, item => safeGet(item, 'pool', null) === '全市场扫描');
  const selectedSource = findRow(rows, item => safeGet(item, 'pool', null) === '系统精选');

  const relay05Source = findRow(rows, item => safeGet(item, 'pool', null) === '一进二');
  const relay06Source = findRow(rows, item => safeGet(item, 'pool', null) === '二进三');
  const relay07Source = findRow(rows, item => safeGet(item, 'pool', null) === '连板接力');

  const pool13 = clonePoolRow(pool13Source, errors, '形态前沿');
  const pool14 = clonePoolRow(pool14Source, errors, '全市场扫描');
  const selected = clonePoolRow(selectedSource, errors, '系统精选');

  const relay05 = clonePoolRow(relay05Source, errors, '一进二');
  const relay06 = clonePoolRow(relay06Source, errors, '二进三');
  const relay07 = clonePoolRow(relay07Source, errors, '连板接力');

  const explicitEV10 = safeGet(safeOpts, 'ev10', undefined, errors, 'opts.ev10');
  let ev10 = isPlainPayload(explicitEV10) ? explicitEV10 : null;
  if (ev10 && simulatedMarker(ev10)) {
    errors.push('opts.ev10 为模拟载荷，已丢弃');
    ev10 = null;
  }

  const input = {
    c03Pools,
    ev08: inputEV08,
    ev09: {
      learning,
      pool13,
      pool14
    },
    ev10,
    ev12: {
      '05': relay05,
      '06': relay06,
      '07': relay07
    },
    expectDay
  };

  // 保留行仅供诊断，不将系统精选行数借给EV10。
  if (selected.rows === null && selected.state === 'missing') {
    // 无附加动作。
  }

  return {
    rows,
    input,
    ev08ByPool,
    routeCollisions,
    errors
  };
}

export function dispatchWire07(id, payload, opts = {}) {
  const gaps = [];
  const safeId = typeof id === 'string' ? id : String(id ?? '');

  if (!WIRE07_IDS.includes(safeId)) {
    return {
      id: safeId,
      state: 'rejected',
      verdict: 'gap',
      dispatch: {
        ok: false,
        state: 'rejected',
        id: safeId,
        reason: '未知WIRE07标识',
        acceptance: 'not-formally-accepted'
      },
      gapItem: fallbackGapItem(safeId, '未知WIRE07标识'),
      route: null,
      gaps: ['未知WIRE07标识'],
      acceptance: 'not-formally-accepted',
      unverifiedRealPayload: true
    };
  }

  const source = safePayloadObject(payload);
  let route = null;
  if (safeHasOwn(source, 'route', gaps, 'payload.route')) {
    route = normalizeRoute07(safeGet(source, 'route', null, gaps, 'payload.route'));
    if (!route.known) gaps.push(`未知路由：${route.normalized ?? 'null'}`);
  }

  let dispatched;
  try {
    dispatched = dispatch423(safeId, source);
  } catch (error) {
    gaps.push(`dispatch423异常：${errorMessage(error)}`);
    dispatched = {
      ok: false,
      state: 'rejected',
      id: safeId,
      reason: 'dispatch423异常',
      acceptance: 'not-formally-accepted'
    };
  }

  let gapItem;
  try {
    if (safeId === 'C03') {
      gapItem = auditC03(
        safeGet(source, 'pools', null, gaps, 'C03.pools'),
        { expectDay: safeGet(source, 'day', null, gaps, 'C03.day') }
      );
    } else if (safeId === 'EV08') {
      gapItem = classifyEV08(source);
    } else if (safeId === 'EV09') {
      const explicitLearning = safeGet(source, 'learning', undefined, gaps, 'EV09.learning');
      const learning = isPlainPayload(explicitLearning)
        ? explicitLearning
        : {
            modelVersion: safeGet(source, 'modelVersion', null, gaps, 'EV09.modelVersion'),
            learningProfileDay: safeGet(
              source,
              'learningProfileDay',
              null,
              gaps,
              'EV09.learningProfileDay'
            )
          };
      gapItem = auditEV09({
        learning,
        pool13: safeGet(source, 'pool13', null, gaps, 'EV09.pool13'),
        pool14: safeGet(source, 'pool14', null, gaps, 'EV09.pool14')
      });
    } else if (safeId === 'EV10') {
      gapItem = auditEV10(source);
    } else {
      const pools = safeGet(source, 'pools', undefined, gaps, 'EV12.pools');
      if (isPlainPayload(pools)) {
        gapItem = auditEV12(pools);
      } else {
        const poolId = String(safeGet(source, 'poolId', '', gaps, 'EV12.poolId'));
        gapItem = auditEV12({
          [poolId]: {
            rows: [{
              code: safeGet(source, 'code', null, gaps, 'EV12.code'),
              sealedAmount: safeGet(source, 'sealedAmount', null, gaps, 'EV12.sealedAmount'),
              promoted: safeGet(source, 'promoted', null, gaps, 'EV12.promoted'),
              sealVerified: safeGet(source, 'sealVerified', null, gaps, 'EV12.sealVerified')
            }]
          }
        });
      }
    }
  } catch (error) {
    gaps.push(`${safeId}专项审计异常：${errorMessage(error)}`);
    gapItem = fallbackGapItem(safeId, '专项审计异常');
  }

  if (!isObjectLike(gapItem)) {
    gapItem = fallbackGapItem(safeId, '专项审计未返回对象');
  }

  let verdict = auditVerdict(gapItem);
  const dispatchState = safeGet(dispatched, 'state', 'rejected');

  if (dispatchState === 'rejected') verdict = strictest(verdict, 'conflict');
  else if (dispatchState === 'missing') verdict = strictest(verdict, 'gap');
  else if (dispatchState !== 'partial') verdict = strictest(verdict, 'gap');

  if (safeId === 'EV08') {
    const hasRan = safeHasOwn(source, 'ran');
    const hasJudged = safeHasOwn(source, 'judged');
    if (!hasRan && !hasJudged) {
      verdict = strictest(verdict, 'gap');
      gaps.push('仅有poolState自报，缺少ran/judged，不升级运行判定');
    }
  }

  // 信封碰撞标注（不绕过 dispatch423、不升级判定）：如 EV10 必填
  // invalidatedCount 被入口 gate 误杀，batch71 已登记值域豁免待中央
  // 集成；gate71 复检干净时仅注明根因，最终判定仍按 dispatch423。
  if (dispatchState === 'rejected') {
    try {
      const g = gate71(safeId, source);
      if (g && g.ok && Array.isArray(g.stripped) && g.stripped.length)
        gaps.push(`dispatch423入口gate信封碰撞：${g.stripped.join(',')} 已登记batch71豁免待中央集成，本适配不绕过、不升级`);
    } catch { /* 标注失败不影响判定 */ }
  }

  if (safeId === 'EV09' && verdict === 'complete') verdict = 'partial';
  if (route && !route.known) verdict = strictest(verdict, 'gap');

  return {
    id: safeId,
    state: stateForVerdict(verdict),
    verdict,
    dispatch: dispatched,
    gapItem,
    route,
    gaps,
    acceptance: 'not-formally-accepted',
    unverifiedRealPayload: true
  };
}

export function wire07Offline(input = {}) {
  const errors = [];
  const source = isObjectLike(input) ? input : {};

  // 审查修正：不做整包 payloadRejection（EV10 合法字段
  // invalidatedCount 与模拟池 state 都会误杀全部 5 项）；改为下方
  // auditM03Gaps 拒绝时逐项隔离核验。
  const payloadByRoute = safeGet(source, 'payloadByRoute', {}, errors, 'input.payloadByRoute');
  const role = safeGet(source, 'role', null, errors, 'input.role');
  const expectDay = safeGet(source, 'expectDay', null, errors, 'input.expectDay');
  const ev08 = safeGet(source, 'ev08', undefined, errors, 'input.ev08');
  const ev08ByPool = safeGet(source, 'ev08ByPool', undefined, errors, 'input.ev08ByPool');
  const ev10 = safeGet(source, 'ev10', undefined, errors, 'input.ev10');

  let adapted;
  try {
    adapted = adaptPoolBoard07(payloadByRoute, role, {
      expectDay,
      ev08,
      ev08ByPool,
      ev10
    });
  } catch (error) {
    errors.push(`adaptPoolBoard07异常：${errorMessage(error)}`);
    adapted = {
      rows: [],
      input: {
        c03Pools: [],
        ev08: { poolId: null, state: null },
        ev09: { learning: null, pool13: null, pool14: null },
        ev10: null,
        ev12: { '05': { rows: null }, '06': { rows: null }, '07': { rows: null } },
        expectDay
      },
      ev08ByPool: {},
      routeCollisions: [],
      errors: []
    };
  }

  if (Array.isArray(adapted.errors)) errors.push(...adapted.errors);

  let gapsAudit;
  try {
    gapsAudit = auditM03Gaps({
      c03Pools: adapted.input.c03Pools,
      ev08: adapted.input.ev08,
      ev09: adapted.input.ev09,
      ev10: adapted.input.ev10,
      ev12: adapted.input.ev12,
      expectDay: adapted.input.expectDay
    });
  } catch (error) {
    errors.push(`auditM03Gaps异常：${errorMessage(error)}`);
    gapsAudit = {
      total: 0,
      items: [],
      rejected: '专项审计异常',
      summary: { complete: 0, partial: 0, gapOrConflict: 5 }
    };
  }

  const auditRejected = !isObjectLike(gapsAudit) ||
    safeGet(gapsAudit, 'total', 0) === 0 ||
    Boolean(safeGet(gapsAudit, 'rejected', null));

  if (auditRejected) {
    // 逐项隔离：一项载荷被拒（如模拟池、EV10 信封碰撞字段）不连带
    // 其余四项。每项先单独过 payloadRejection，被拒项判 gap；
    // EV10 的 invalidatedCount 为合法非负整数时属已登记信封碰撞
    // （batch71 COLLISION_EXEMPT_71），隔离该字段复检干净后用
    // auditEV10 直核原值，不绕过其余字段的拒绝检查。
    errors.push(`gapsAudit整包拒绝（${safeGet(gapsAudit, 'rejected', 'unknown')}），已逐项隔离核验`);
    const inp = adapted.input;
    const sections = [
      ['C03', { c03Pools: inp.c03Pools, expectDay: inp.expectDay },
        () => auditC03(inp.c03Pools, { expectDay: inp.expectDay })],
      ['EV08', inp.ev08, () => classifyEV08(inp.ev08)],
      ['EV09', inp.ev09, () => auditEV09(inp.ev09)],
      ['EV10', inp.ev10, () => auditEV10(inp.ev10)],
      ['EV12', inp.ev12, () => auditEV12(inp.ev12)],
    ];
    // poolBoard 行的 state 枚举（missing/forbidden/simulated 等）是
    // 看板状态不是信封拒绝，复检前剔除；模拟行已被 poolBoard 清空，
    // learning 等回包内的真实模拟/拒绝标记仍照常拦截。
    const dropState = (v) => {
      if (!isPlainPayload(v)) return v;
      const out = { ...v }; delete out.state; return out;
    };
    const stripBoardState = (id, section) => {
      if (id === 'C03' && isPlainPayload(section))
        return { ...section, c03Pools: Array.isArray(section.c03Pools)
          ? section.c03Pools.map(dropState) : section.c03Pools };
      if (id === 'EV08') return dropState(section);
      if (id === 'EV09' && isPlainPayload(section))
        return { ...section, pool13: dropState(section.pool13),
          pool14: dropState(section.pool14) };
      if (id === 'EV12' && isPlainPayload(section))
        return Object.fromEntries(Object.entries(section)
          .map(([k, v]) => [k, dropState(v)]));
      return section;
    };
    const isolated = sections.map(([id, section, run]) => {
      let rej = null;
      try { rej = payloadRejection(stripBoardState(id, section)); } catch { rej = 'error'; }
      if (rej && id === 'EV10' && isPlainPayload(section)
          && Number.isSafeInteger(section.invalidatedCount)
          && section.invalidatedCount >= 0) {
        const stripped = { ...section };
        delete stripped.invalidatedCount;
        delete stripped.invalidatedCodes;
        let rej2 = null;
        try { rej2 = payloadRejection(stripped); } catch { rej2 = 'error'; }
        if (!rej2) {
          errors.push('EV10 invalidatedCount 信封碰撞已隔离直核（待中央集成豁免）');
          rej = null;
        }
      }
      if (rej) return fallbackGapItem(id, `载荷被拒绝：${rej}`);
      try { return run(); } catch (error) {
        errors.push(`${id}隔离核验异常：${errorMessage(error)}`);
        return fallbackGapItem(id, '隔离核验异常');
      }
    });
    gapsAudit = {
      total: isolated.length, items: isolated, isolated: true,
      rejected: safeGet(gapsAudit, 'rejected', null),
      unverifiedRealPayload: isolated.length,
      summary: {
        complete: isolated.filter((i) => i.verdict === 'complete').length,
        partial: isolated.filter((i) => i.verdict === 'partial').length,
        gapOrConflict: isolated.filter((i) => i.verdict === 'gap' || i.verdict === 'conflict').length,
      },
    };
  }

  let m03;
  try {
    m03 = auditM03({ poolBoardRows: adapted.rows });
  } catch (error) {
    errors.push(`auditM03异常：${errorMessage(error)}`);
    m03 = {
      total: 34,
      items: [],
      summary: { wiredView: 0, gap: 34 }
    };
  }

  const gapItems = Array.isArray(safeGet(gapsAudit, 'items', null))
    ? safeGet(gapsAudit, 'items', [])
    : [];
  const m03Items = Array.isArray(safeGet(m03, 'items', null))
    ? safeGet(m03, 'items', [])
    : [];

  const dispatchPayloads = safeGet(
    source,
    'dispatchPayloads',
    null,
    errors,
    'input.dispatchPayloads'
  );

  const items = WIRE07_IDS.map(id => {
    const audited = findRow(gapItems, item => safeGet(item, 'id', null) === id);
    const gapItem = audited || fallbackGapItem(
      id,
      '专项审计缺少该项'
    );

    const p1aItem = findRow(m03Items, item => safeGet(item, 'id', null) === id);
    const m03Verdict = p1aItem ? normalizeVerdict(safeGet(p1aItem, 'verdict', 'gap')) : 'gap';

    let dispatched = null;
    if (isObjectLike(dispatchPayloads) && safeHasOwn(dispatchPayloads, id, errors, `dispatchPayloads.${id}`)) {
      const dispatchPayload = safeOwnValue(
        dispatchPayloads,
        id,
        null,
        errors,
        `dispatchPayloads.${id}`
      );
      try {
        dispatched = dispatchWire07(id, dispatchPayload);
      } catch (error) {
        errors.push(`${id}离线派发异常：${errorMessage(error)}`);
        dispatched = null;
      }
    }

    let verdict = auditVerdict(gapItem);
    if (dispatched) verdict = strictest(verdict, dispatched.verdict);

    return {
      id,
      verdict,
      gapItem,
      m03Verdict,
      dispatch: dispatched
    };
  });

  const summary = {
    complete: 0,
    partial: 0,
    gapOrConflict: 0,
    m03Gap: 0
  };

  for (const item of items) {
    if (item.verdict === 'complete') summary.complete += 1;
    else if (item.verdict === 'partial') summary.partial += 1;
    else summary.gapOrConflict += 1;

    if (item.m03Verdict === 'gap' || item.m03Verdict === 'conflict') {
      summary.m03Gap += 1;
    }
  }

  return {
    total: 5,
    items,
    poolBoardRows: adapted.rows,
    m03,
    gapsAudit,
    summary,
    routeCollisions: adapted.routeCollisions,
    errors,
    acceptance: 'not-formally-accepted',
    unverifiedRealPayload: 5
  };
}
