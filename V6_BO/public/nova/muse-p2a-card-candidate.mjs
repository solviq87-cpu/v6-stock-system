// P2-A 158字段消费接卡片/候选（2026-12-19，#1149独占文件，未合并未部署不签收）
// 红队P2-A高1-3整改：共享守卫（roster/快照/count/裸行/时点）在此
// 定义，候选meta gate零行/旧池/不存在股/裸行不开。
// API sol骨架、Muse审查修正：候选路由缺失不得判metaUsable；阻断说明中文化。
// 逐卡：21卡有P2A字段、19卡无；unique158与逐卡合计274分开统计。success恒false。
import { P2A_FDGET158, consumeRoute, isSixRulePage, sixRulePageIssue } from './muse-p2a-fdget158.mjs';
import { registry } from './muse-wiring-registry.mjs';
import { executeCardQuery } from './muse-wiring-cards.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

export const P2A_CANDIDATE_ROUTES = Object.freeze([
  '/api/shortline',
  '/api/v6/matches',
  '/api/quant-picks',
  '/api/auction-resonance',
  '/api/preseal',
  '/api/intraday-strong',
  '/api/wash-trend',
  '/api/fast-stock-moves/watch'
]);

const META_FIELD_NAMES = Object.freeze([
  'count',
  'boardFallback',
  'marketFrozen',
  'snapshotRetained',
  'totalSignals'
]);

const EMPTY_STATE_COUNTS = Object.freeze({
  ok: 0,
  'ok-null': 0,
  'ok-empty': 0,
  missing: 0,
  invalid: 0,
  stale: 0,
  undetermined: 0,
  'needs-backend': 0,
  blocked: 0
});

// ---- 红队 P2-A 高1-3 共享守卫（complex52/quote/p2a52 复用同一口径）----
// 零行不 consumed、count 对账、旧日期/snapshotRetained stale、
// roster 已提供时核存在与名称、裸 code 行降级。roster 未提供时不臆造
// 存在性结论；roster 已提供但未覆盖记 undetermined（不进证据、gate 不开），
// 名称与 roster 绑定矛盾记 invalid。
const finNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const p2aCode6 = (v) => typeof v === 'string' && /^\d{6}$/.test(v);
export function p2aNormDay(v) {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const t = Date.parse(day + 'T00:00:00Z');
  return !Number.isNaN(t)
    && new Date(t).toISOString().slice(0, 10) === day ? day : null;
}
export const p2aNow = (ctx) => (finNum(ctx?.now) ? ctx.now : Date.now());
// 可信 tradeDay（P2-A45）：合法日历日且锚定 ctx.now 的上海自然日——
// 不晚于今日（未来日不自证）、不早于 11 天前（覆盖长假/周末的上一
// 交易日；更旧视为旧载荷自报日）。畸形/未来/过旧一律不可信返回
// null，调用方 fail-closed（undetermined/stale），不借自洽旧日期
// 冒充当日。候选页入口更严：仅与上海今日一致才传入（见候选页）。
export function p2aTradeDay(ctx) {
  const day = p2aNormDay(ctx?.tradeDay ?? ctx?.day);
  if (!day) return null;
  const today = p2aCstDay(p2aNow(ctx));
  const diff = Math.round((Date.parse(today + 'T00:00:00Z')
    - Date.parse(day + 'T00:00:00Z')) / 86400000);
  return diff >= 0 && diff <= 11 ? day : null;
}
export const p2aTrustedTradeDay = p2aTradeDay;
// 不可信原因（证据/文案用）：missing/malformed/future/too-old/null=可信
export function p2aTradeDayIssue(ctx) {
  const raw = ctx?.tradeDay ?? ctx?.day;
  if (raw === undefined || raw === null || raw === '') return 'missing';
  const day = p2aNormDay(raw);
  if (!day) return 'malformed';
  if (p2aTradeDay(ctx)) return null;
  return day > p2aCstDay(p2aNow(ctx)) ? 'future' : 'too-old';
}
// 交易日按上海时区零点划界（epoch 时点与交易日比较的统一口径）
export const p2aDayStartMs = (day) => Date.parse(day + 'T00:00:00+08:00');
export const p2aCstDay = (ms) =>
  new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
export const p2aRefDay = (ctx) => p2aTradeDay(ctx) || p2aCstDay(p2aNow(ctx));

// snapshotRetained 旧快照与 marketFrozen 同口径阻断：保留快照日旧于
// 参考交易日记 stale；保留却无合法 snapshotDay 无法证新鲜，同样 stale；
// 显式 snapshotDay 旧于参考日（即便 retained 未标）亦 stale，不借旧池冒充当日。
export function p2aSnapshotIssue(payload, ctx) {
  if (!isPlainObj(payload)) return null;
  const retained = payload.snapshotRetained === true;
  // snapshotDay 出现但畸形（非空非 null 却非法日历日）不得静默忽略
  if (payload.snapshotDay !== undefined && payload.snapshotDay !== null
    && payload.snapshotDay !== '' && !p2aNormDay(payload.snapshotDay)) {
    return { state: 'invalid',
      issue: 'snapshotDay 非合法日期，无法绑定交易日' };
  }
  const day = p2aNormDay(payload.snapshotDay);
  if (retained && !day) {
    return { state: 'stale',
      issue: 'snapshotRetained=true 但 snapshotDay 缺失/非法，旧快照保留未判定' };
  }
  if (!day) return null;
  const ref = p2aRefDay(ctx);
  if (day < ref) {
    return { state: 'stale',
      issue: `snapshotDay ${day} 旧于交易日 ${ref}（旧快照保留），记 stale` };
  }
  if (day > ref) {
    return { state: 'invalid',
      issue: `snapshotDay ${day} 晚于交易日 ${ref}，未来快照不消费` };
  }
  return null;
}

// roster 存在/名称核：未提供 roster 返回 null（不臆造）；已提供未覆盖
// undetermined；名称与绑定矛盾 invalid。
export function p2aRosterIssue(code, name, ctx) {
  if (!isPlainObj(ctx?.roster) || !p2aCode6(code)) return null;
  if (!Object.hasOwn(ctx.roster, code)) {
    return { state: 'undetermined',
      issue: `roster 未覆盖代码 ${code}，存在性未核，不进候选证据` };
  }
  if (name !== undefined && name !== null && name !== '') {
    if (typeof name !== 'string' || name !== ctx.roster[code]) {
      return { state: 'invalid',
        issue: `代码 ${code} 名称与 roster 绑定不一致（疑似串股）` };
    }
  }
  return null;
}

// count 对账：count 须为非负整数；小于行数 invalid；大于行数仅在分页
// 证据（hasMore=true 或 nextCursor 非空）下成立，否则谎报大数 invalid。
export function p2aCountIssue(count, rowLen, payload, label = 'count') {
  // 分页证据自洽（P2-A45 coverage/count 裁决）：hasMore/nextCursor
  // 出现即须自洽，矛盾证据不作分页放行依据。
  const hasMore = payload?.hasMore, cursor = payload?.nextCursor;
  if (hasMore !== undefined && typeof hasMore !== 'boolean')
    return `hasMore 须为 boolean`;
  if (cursor !== undefined && cursor !== null
    && (typeof cursor !== 'string' || cursor === ''))
    return `nextCursor 须为非空字符串或 null`;
  if (hasMore === false && typeof cursor === 'string' && cursor)
    return `hasMore=false 但 nextCursor 非空，分页证据矛盾`;
  if (hasMore === true && cursor === null)
    return `hasMore=true 但 nextCursor=null，分页证据矛盾`;
  if (count === undefined || count === null) return null;
  if (!Number.isSafeInteger(count) || count < 0) {
    return `${label} 须为非负整数`;
  }
  if (count < rowLen) return `${label}=${count} 小于实际行数 ${rowLen}`;
  if (count === rowLen && hasMore === true)
    return `${label}=${count} 已等于实际行数但 hasMore=true，计数不对账`;
  if (count > rowLen) {
    if (hasMore === false)
      return `${label}=${count} 大于实际行数 ${rowLen} 但 hasMore=false，计数不对账`;
    const paged = hasMore === true
      || (typeof cursor === 'string' && cursor);
    if (!paged) {
      return `${label}=${count} 大于实际行数 ${rowLen} 且无分页证据（hasMore/nextCursor），计数不对账`;
    }
  }
  return null;
}

// matches coverage 裁决（P2-A45）：totalScanned/totalStocks/
// totalSignals/completeForScope 跨字段对账。缺 coverage 证据记
// undetermined（不把未知覆盖报成全市场齐备）；自报 complete 却
// scanned<stocks、signals>scanned 等矛盾记 invalid。
export function p2aCoverageIssue(payload, rowLen) {
  if (!isPlainObj(payload)) return null;
  if (isSixRulePage(payload)) return sixRulePageIssue(payload);
  const scanned = payload.totalScanned, stocks = payload.totalStocks;
  const signals = payload.totalSignals, complete = payload.completeForScope;
  for (const [k, v] of [['totalScanned', scanned], ['totalStocks', stocks],
    ['totalSignals', signals]]) {
    if (v !== undefined && v !== null
      && (!Number.isSafeInteger(v) || v < 0))
      return { state: 'invalid', issue: `${k} 须为非负整数` };
  }
  if (complete !== undefined && typeof complete !== 'boolean')
    return { state: 'invalid', issue: 'completeForScope 须为 boolean' };
  if (payload.liveCertified !== undefined
    && payload.liveCertified !== false)
    return { state: 'invalid',
      issue: 'liveCertified 契约恒 false，自报 true 不消费' };
  if (scanned != null && stocks != null && scanned > stocks)
    return { state: 'invalid',
      issue: `totalScanned=${scanned} 大于 totalStocks=${stocks}，coverage 不对账` };
  if (scanned != null && signals != null && signals > scanned)
    return { state: 'invalid',
      issue: `totalSignals=${signals} 大于 totalScanned=${scanned}，coverage 不对账` };
  if (scanned != null && Number.isSafeInteger(rowLen) && rowLen > scanned)
    return { state: 'invalid',
      issue: `本页行数 ${rowLen} 大于 totalScanned=${scanned}，coverage 不对账` };
  if (complete === true) {
    if (scanned == null || stocks == null)
      return { state: 'undetermined',
        issue: 'completeForScope=true 但 totalScanned/totalStocks 缺失，coverage 未判定' };
    if (scanned < stocks)
      return { state: 'invalid',
        issue: `completeForScope=true 但 totalScanned=${scanned} 小于 totalStocks=${stocks}，coverage 矛盾` };
    return null;
  }
  if (complete === false)
    return { state: 'undetermined',
      issue: 'completeForScope=false，扫描 coverage 未齐，候选集完整性未判定' };
  if (scanned == null && stocks == null)
    return { state: 'undetermined',
      issue: 'totalScanned/totalStocks/completeForScope 缺失，coverage 未判定' };
  if (scanned != null && stocks != null && scanned < stocks)
    return { state: 'undetermined',
      issue: `totalScanned=${scanned} 小于 totalStocks=${stocks} 且未声明 completeForScope，coverage 未齐` };
  return null;
}

// 裸 code 行：除 code/name 与自报状态键外无业务子键（价格/信号/命中等），
// 只有身份没有候选证据，降级 undetermined，不与业务子键齐备同记 consumed。
const SELF_REPORT_KEYS = new Set(['code', 'name', 'state',
  'success', 'responseVerified', 'ok', 'verdict', 'gate', 'acceptance',
  'evidence', 'consumedIds', 'level']);
export function p2aBareCandidateRow(row) {
  if (!isPlainObj(row)) return true;
  return Object.keys(row).every((k) => SELF_REPORT_KEYS.has(k));
}

// 载荷级时点绑定：generatedAt/observedAt/asOf 等 epoch 旧于交易日零点
// 记 stale，未来记 invalid；无时点字段不臆造（返回 null）。
export function p2aPayloadTimeIssue(payload, ctx, keys) {
  if (!isPlainObj(payload)) return null;
  const now = p2aNow(ctx);
  const ref = p2aRefDay(ctx);
  for (const key of keys || ['generatedAt', 'observedAt', 'asOf']) {
    const v = payload[key];
    if (v === undefined || v === null) continue;
    const t = finNum(v) ? v
      : typeof v === 'string' ? Date.parse(v) : NaN;
    if (!Number.isFinite(t) || t <= 0) {
      return { state: 'invalid', issue: `${key} 非合法时点` };
    }
    if (t > now + 60000) {
      return { state: 'invalid', issue: `${key} 在未来` };
    }
    if (t < p2aDayStartMs(ref)) {
      return { state: 'stale',
        issue: `${key} 旧于交易日 ${ref}，旧载荷记 stale` };
    }
  }
  return null;
}

function cards() {
  return Array.isArray(registry?.cards) ? registry.cards : [];
}

function findCard(cardId) {
  return cards().find((card) => card?.id === cardId) || null;
}

function emptySummary() {
  return {
    total: 0,
    simple: 0,
    medium: 0,
    complex: 0,
    byState: { ...EMPTY_STATE_COUNTS }
  };
}

function summarizeRows(rows) {
  const summary = emptySummary();

  for (const row of rows) {
    summary.total += 1;

    if (
      row?.complexity === 'simple' ||
      row?.complexity === 'medium' ||
      row?.complexity === 'complex'
    ) {
      summary[row.complexity] += 1;
    }

    const state = typeof row?.state === 'string' ? row.state : 'invalid';
    summary.byState[state] = (summary.byState[state] || 0) + 1;
  }

  return summary;
}

function specsForRoute(route) {
  return P2A_FDGET158.filter((spec) => spec?.route === route);
}

function cardP2ARoutes(card) {
  const p2aRoutes = new Set(P2A_FDGET158.map((spec) => spec.route));
  const result = [];
  const seen = new Set();

  for (const routeEntry of Array.isArray(card?.routes) ? card.routes : []) {
    const route = routeEntry?.path;
    if (typeof route !== 'string' || seen.has(route) || !p2aRoutes.has(route)) {
      continue;
    }
    seen.add(route);
    result.push(route);
  }

  return result;
}

function issueText(issue) {
  if (typeof issue === 'string' && issue) return issue;
  return 'P2-A field processing failed';
}

function rowsFromSpecs(specs, state, issue) {
  const message = issueText(issue);

  return specs.map((spec) => ({
    id: spec.id,
    route: spec.route,
    path: spec.path,
    type: spec.type,
    permission: spec.permission,
    complexity: spec.complexity,
    state,
    value: null,
    issues: [message],
    success: false
  }));
}

function normalizeConsumedRows(rows) {
  if (!Array.isArray(rows)) {
    throw new TypeError('consumeRoute did not return a row array');
  }

  return rows.map((row) => ({
    ...row,
    success: false
  }));
}

function safelyReadPayload(payloadByRoute, route) {
  try {
    if (payloadByRoute == null) {
      return { state: 'absent', payload: null };
    }

    const payload = payloadByRoute[route];
    if (payload == null) {
      return { state: 'absent', payload: null };
    }

    return { state: 'provided', payload };
  } catch {
    return {
      state: 'invalid',
      payload: null,
      issue: `payload getter failed for route ${route}`
    };
  }
}

function inspectPayload(payload, route) {
  try {
    const rejection = payloadRejection(payload);
    if (rejection) {
      return {
        blocked: true,
        issue: `路由 ${route} 为拒绝包，P2-A字段不消费`
      };
    }
  } catch {
    return {
      invalid: true,
      issue: `payload rejection inspection failed for route ${route}`
    };
  }

  try {
    const simulated = simulatedMarker(payload);
    if (simulated) {
      return {
        blocked: true,
        issue: `路由 ${route} 为模拟包，P2-A字段不消费`
      };
    }
  } catch {
    return {
      invalid: true,
      issue: `simulated payload inspection failed for route ${route}`
    };
  }

  return { blocked: false, invalid: false };
}

function consumeOneRoute(route, payloadByRoute, ctx) {
  const specs = specsForRoute(route);
  const read = safelyReadPayload(payloadByRoute, route);

  if (read.state === 'absent') {
    return {
      route,
      payloadState: 'absent',
      rows: rowsFromSpecs(specs, 'missing', `路由 ${route} 无回包，字段记missing不填零`)
    };
  }

  if (read.state === 'invalid') {
    return {
      route,
      payloadState: 'invalid',
      rows: rowsFromSpecs(specs, 'invalid', read.issue)
    };
  }

  const inspection = inspectPayload(read.payload, route);

  if (inspection.blocked) {
    return {
      route,
      payloadState: 'blocked',
      rows: rowsFromSpecs(specs, 'blocked', inspection.issue)
    };
  }

  if (inspection.invalid) {
    return {
      route,
      payloadState: 'invalid',
      rows: rowsFromSpecs(specs, 'invalid', inspection.issue)
    };
  }

  try {
    return {
      route,
      payloadState: 'consumed',
      rows: normalizeConsumedRows(consumeRoute(read.payload, route, ctx))
    };
  } catch {
    return {
      route,
      payloadState: 'invalid',
      rows: rowsFromSpecs(
        specs,
        'invalid',
        `field consumption failed for route ${route}`
      )
    };
  }
}

function uniqueIds(rows, state) {
  return [
    ...new Set(
      rows
        .filter((row) => row?.state === state)
        .map((row) => row?.id)
        .filter((id) => id !== undefined && id !== null)
    )
  ];
}

function makeCardBlockers(rows, routeResults) {
  const blockers = [];
  const invalidIds = uniqueIds(rows, 'invalid');
  const staleIds = uniqueIds(rows, 'stale');
  const undeterminedIds = [
    ...uniqueIds(rows, 'undetermined'), ...uniqueIds(rows, 'ok-empty')];
  const missingIds = uniqueIds(rows, 'missing');
  const backendIds = uniqueIds(rows, 'needs-backend');
  const blockedRoutes = routeResults
    .filter((result) => result.payloadState === 'blocked')
    .map((result) => result.route);

  if (invalidIds.length) {
    blockers.push(`invalid编号: ${invalidIds.join(', ')}`);
  }

  if (staleIds.length) {
    blockers.push(`stale编号: ${staleIds.join(', ')}`);
  }

  if (undeterminedIds.length) {
    blockers.push(`undetermined/ok-empty编号: ${undeterminedIds.join(', ')}`);
  }

  if (missingIds.length) {
    blockers.push(
      `missing编号(${missingIds.length}): ${missingIds.join(', ')}`
    );
  }

  if (backendIds.length) {
    blockers.push(
      `needs-backend编号(${backendIds.length}): ${backendIds.join(', ')}`
    );
  }

  if (blockedRoutes.length) {
    blockers.push(`拒绝/模拟包路由: ${blockedRoutes.join(', ')}`);
  }

  if (!rows.length) {
    blockers.push('该卡无P2-A字段（不计覆盖）');
  }

  return blockers;
}

function pathContainsField(path, fieldName) {
  if (typeof path !== 'string') return false;

  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const expression = new RegExp(
    `(?:^|[.\\[\\]/])${escaped}(?:$|[.\\[\\]/])`
  );

  return expression.test(path);
}

function metaFieldName(spec) {
  return META_FIELD_NAMES.find((name) => pathContainsField(spec?.path, name)) || null;
}

function addReason(reasons, reason) {
  if (reason && !reasons.includes(reason)) reasons.push(reason);
}

export function p2aSpecsForCard(cardId) {
  const card = findCard(cardId);
  if (!card) return null;

  const routes = new Set(cardP2ARoutes(card));
  return P2A_FDGET158.filter((spec) => routes.has(spec.route));
}

export function consumeCardP2A(cardId, payloadByRoute = {}, ctx = {}) {
  const card = findCard(cardId);

  if (!card) {
    return {
      cardId,
      name: null,
      state: 'unknown-card',
      routes: [],
      rows: [],
      summary: emptySummary(),
      blockers: [`卡片不存在: ${String(cardId)}`],
      responseVerified: false,
      success: false,
      acceptance: 'not-formally-accepted'
    };
  }

  const routeResults = cardP2ARoutes(card).map((route) =>
    consumeOneRoute(route, payloadByRoute, ctx)
  );
  const rows = routeResults.flatMap((result) => result.rows);

  return {
    cardId: card.id,
    name: card.name,
    routes: routeResults,
    rows,
    summary: summarizeRows(rows),
    blockers: makeCardBlockers(rows, routeResults),
    responseVerified: false,
    success: false,
    acceptance: 'not-formally-accepted'
  };
}

export async function executeCardWithP2A(client, cardId, params = {}) {
  const execution = await executeCardQuery(client, cardId, params);
  const p2a = consumeCardP2A(cardId, execution.payloadByRoute, { now: params?.now });

  return {
    ...execution,
    p2a
  };
}

export function consumeCandidateP2A(payloadByRoute = {}, ctx = {}) {
  const routes = P2A_CANDIDATE_ROUTES.map((route) =>
    consumeOneRoute(route, payloadByRoute, ctx)
  );
  const rows = routes.flatMap((result) => result.rows);
  const reasons = [];
  let metaUsable = true;

  const nonComplexInvalid = rows.filter(
    (row) =>
      (row?.complexity === 'simple' || row?.complexity === 'medium') &&
      row?.state === 'invalid'
  );

  if (nonComplexInvalid.length) {
    metaUsable = false;
    addReason(
      reasons,
      `invalid简单/中等编号: ${[
        ...new Set(nonComplexInvalid.map((row) => row.id))
      ].join(', ')}`
    );
  }

  for (const routeResult of routes) {
    if (routeResult.payloadState === 'absent') {
      metaUsable = false;
      addReason(reasons, `候选路由 ${routeResult.route} 无回包，meta不完整`);
      continue;
    }

    if (routeResult.payloadState === 'blocked') {
      metaUsable = false;
      addReason(
        reasons,
        `候选路由 ${routeResult.route} 回包被拒绝/模拟阻断`
      );
    }

    if (routeResult.payloadState === 'invalid') {
      metaUsable = false;
      addReason(
        reasons,
        `候选路由 ${routeResult.route} 回包检查异常`
      );
    }

    const routeSpecs = specsForRoute(routeResult.route);
    const rowById = new Map(routeResult.rows.map((row) => [row.id, row]));

    for (const spec of routeSpecs) {
      const fieldName = metaFieldName(spec);
      if (!fieldName) continue;

      const row = rowById.get(spec.id);
      if (row?.state === 'missing') {
        metaUsable = false;
        addReason(
          reasons,
          `候选路由 ${routeResult.route} meta字段${fieldName}缺失 (${spec.id})`
        );
      }
    }
  }

  // 红队高1-3：候选 gate 证据守卫。零行、count 不对账、旧快照/旧时点、
  // roster 未覆盖/串名、裸 code 行任一出现，meta gate 不开（不因 meta
  // 字段齐备把零候选/旧池/不存在股报成证据可用）。
  const CANDIDATE_ROW_GET = {
    '/api/shortline': (p) => p?.candidates,
    '/api/v6/matches': (p) => p?.items,
    '/api/quant-picks': (p) => p?.items,
    '/api/auction-resonance': (p) => p?.items,
    '/api/preseal': (p) => p?.items,
    '/api/intraday-strong': (p) => p?.items,
    '/api/wash-trend': (p) => p?.items,
    '/api/fast-stock-moves/watch': (p) => p?.items
  };
  let candidateCodeCount = 0;
  for (const routeResult of routes) {
    if (routeResult.payloadState !== 'consumed') continue;
    const payload = payloadByRoute?.[routeResult.route];
    if (!isPlainObj(payload)) continue;
    const snap = p2aSnapshotIssue(payload, ctx);
    if (snap) {
      metaUsable = false;
      addReason(reasons, `候选路由 ${routeResult.route} ${snap.issue}`);
    }
    const timeIssue = p2aPayloadTimeIssue(payload, ctx);
    if (timeIssue) {
      metaUsable = false;
      addReason(reasons, `候选路由 ${routeResult.route} ${timeIssue.issue}`);
    }
    if (routeResult.route === '/api/preseal') {
      const day = p2aNormDay(payload.day);
      if (day && day !== p2aRefDay(ctx)) {
        metaUsable = false;
        addReason(reasons,
          `候选路由 /api/preseal day ${day} 与交易日 ${p2aRefDay(ctx)} 不一致，旧日候选记 stale`);
      }
    }
    const candRows = CANDIDATE_ROW_GET[routeResult.route]?.(payload);
    if (!Array.isArray(candRows)) {
      metaUsable = false;
      addReason(reasons, `候选路由 ${routeResult.route} 候选行数组缺失，gate 不开`);
      continue;
    }
    if (candRows.length === 0) {
      metaUsable = false;
      addReason(reasons,
        `候选路由 ${routeResult.route} 零行（ok-empty），零候选证据 gate 不开`);
      continue;
    }
    const countLabel = routeResult.route === '/api/v6/matches'
      ? 'totalSignals' : 'count';
    const countIssue = routeResult.route === '/api/v6/matches' && isSixRulePage(payload)
      ? null : p2aCountIssue(
      payload[countLabel], candRows.length, payload, countLabel);
    if (countIssue) {
      metaUsable = false;
      addReason(reasons, `候选路由 ${routeResult.route} ${countIssue}`);
    }
    if (routeResult.route === '/api/v6/matches') {
      const cov = p2aCoverageIssue(payload, candRows.length);
      if (cov) {
        metaUsable = false;
        addReason(reasons, `候选路由 /api/v6/matches ${cov.issue}`);
      }
    }
    for (const r of candRows) {
      if (!isPlainObj(r) || !p2aCode6(r.code)) {
        metaUsable = false;
        addReason(reasons,
          `候选路由 ${routeResult.route} 候选行 code 非六位，身份不可核`);
        continue;
      }
      candidateCodeCount += 1;
      const rosterIssue = p2aRosterIssue(r.code, r.name, ctx);
      if (rosterIssue) {
        metaUsable = false;
        addReason(reasons, `候选路由 ${routeResult.route} ${rosterIssue.issue}`);
      }
      // watch 行 code+name 即关注条目本身（condition 可省略），不算裸行
      if (routeResult.route !== '/api/fast-stock-moves/watch'
        && p2aBareCandidateRow(r)) {
        metaUsable = false;
        addReason(reasons,
          `候选路由 ${routeResult.route} 代码 ${r.code} 为裸 code 行（无业务子键），证据未齐 gate 不开`);
      }
      const quote = r.currentCardObservation?.quote;
      if (isPlainObj(quote)) {
        const qDay = p2aNormDay(quote.tradeDay);
        if (qDay && qDay !== p2aRefDay(ctx)) {
          metaUsable = false;
          addReason(reasons,
            `候选路由 ${routeResult.route} 代码 ${r.code} quote.tradeDay ${qDay} 与交易日不一致，旧池记 stale`);
        }
        if (finNum(quote.at) && quote.priceType === 'latest'
          && quote.at < p2aDayStartMs(p2aRefDay(ctx))) {
          metaUsable = false;
          addReason(reasons,
            `候选路由 ${routeResult.route} 代码 ${r.code} quote.at 旧于交易日，旧价不冒充当日`);
        }
      }
    }
  }
  // ctx 自带 tradeDay 但不可信（畸形/未来/过旧）：新鲜度锚点失效，
  // gate 不开；未提供 tradeDay 的 meta 口径不变（理由中如实分列）。
  const tdIssue = p2aTradeDayIssue(ctx);
  if (tdIssue && tdIssue !== 'missing') {
    metaUsable = false;
    addReason(reasons,
      `ctx tradeDay 不可信（${tdIssue}），新鲜度锚点未判定，gate 不开`);
  }
  if (candidateCodeCount === 0) {
    metaUsable = false;
    addReason(reasons, '候选代码为零，零候选证据 gate 不开');
  }

  const backendRows = rows.filter(
    (row) => row?.complexity === 'complex' && row?.state === 'needs-backend'
  );

  if (backendRows.length) {
    addReason(
      reasons,
      `候选行子键未验(needs-backend): ${[
        ...new Set(backendRows.map((row) => row.id))
      ].join(', ')}`
    );
  }

  if (routes.every((result) => result.payloadState === 'absent')) {
    metaUsable = false;
    addReason(reasons, '候选路由全部无回包');
  }

  return {
    routes,
    rows,
    summary: summarizeRows(rows),
    gate: {
      usable: metaUsable,
      metaUsable,
      candidateCodeCount,
      reasons
    },
    responseVerified: false,
    success: false
  };
}

export function auditP2ACardCoverage() {
  const perCard = cards().map((card) => {
    const routes = cardP2ARoutes(card);
    const specs = p2aSpecsForCard(card.id) || [];

    return {
      cardId: card.id,
      name: card.name,
      routes,
      total: specs.length,
      simple: specs.filter((spec) => spec.complexity === 'simple').length,
      medium: specs.filter((spec) => spec.complexity === 'medium').length,
      complex: specs.filter((spec) => spec.complexity === 'complex').length
    };
  });

  const coveredCards = perCard
    .filter((entry) => entry.total > 0)
    .map((entry) => entry.cardId);
  const uncoveredCards = perCard
    .filter((entry) => entry.total === 0)
    .map((entry) => entry.cardId);
  const perCardFieldSum = perCard.reduce(
    (sum, entry) => sum + entry.total,
    0
  );

  return {
    cards: perCard.length,
    coveredCards,
    uncoveredCards,
    uniqueFields: P2A_FDGET158.length,
    perCardFieldSum,
    sharedDuplicateCount: perCardFieldSum - P2A_FDGET158.length,
    perCard,
    responseVerifiedCards: 0,
    success: false
  };
}

export function verifyAllCardsOffline(payloadByRoute = {}, ctx = {}) {
  const perCard = cards().map((card) =>
    consumeCardP2A(card.id, payloadByRoute, ctx)
  );
  const byState = { ...EMPTY_STATE_COUNTS };

  for (const result of perCard) {
    for (const [state, count] of Object.entries(result.summary.byState)) {
      byState[state] = (byState[state] || 0) + count;
    }
  }

  const covered = perCard.filter((result) => result.rows.length > 0).length;

  return {
    perCard,
    summary: {
      cards: perCard.length,
      covered,
      uncovered: perCard.length - covered,
      byState
    },
    responseVerified: false,
    success: false
  };
}
