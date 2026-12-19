// P2-A 158字段消费接卡片/候选（2026-12-19，#1149独占文件，未合并未部署不签收）
// API sol骨架、Muse审查修正：候选路由缺失不得判metaUsable；阻断说明中文化。
// 逐卡：21卡有P2A字段、19卡无；unique158与逐卡合计274分开统计。success恒false。
import { P2A_FDGET158, consumeRoute } from './muse-p2a-fdget158.mjs';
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
  missing: 0,
  invalid: 0,
  'needs-backend': 0,
  blocked: 0
});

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
  const missingIds = uniqueIds(rows, 'missing');
  const backendIds = uniqueIds(rows, 'needs-backend');
  const blockedRoutes = routeResults
    .filter((result) => result.payloadState === 'blocked')
    .map((result) => result.route);

  if (invalidIds.length) {
    blockers.push(`invalid编号: ${invalidIds.join(', ')}`);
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
