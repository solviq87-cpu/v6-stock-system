import { registry } from './muse-wiring-registry.mjs';
import { diagView, poolGenericState } from './muse-wiring-batch10.mjs';
import {
  classifyState,
  STATE_LABELS,
  formatField,
} from './muse-wiring-batch1.mjs';

// 主工程交接（MUSE.md 18:40 接口速查）确认的 GET 只读路由；写/敏感路由不入白名单。
// 角色：E=仅编辑，查看者不发请求（plan 阶段跳过并注明）；其余查看/编辑均可读。
export const EDIT_ONLY_ROUTES = new Set([
  '/api/config','/api/holdings','/api/holdings/ops','/api/risk-workbench',
  '/api/fast-stock-moves/watch','/api/investment-assistant','/api/investment-assistant/history',
  '/api/lock/devices','/api/lock/pending-list','/api/research/deep/capital-policy',
  '/api/decision-center/pick-review','/api/decision-center/account-summary',
  '/api/research/evidence-workbench','/api/paper','/api/paper/ledger',
  '/api/paper/execution-score','/api/paper/execution-report','/api/learn-status',
  '/api/learnall-status','/api/learn-fused','/api/research/workspace',
  '/api/research/shortline','/api/research/strategy36','/api/research/adaptive-latest',
  '/api/research/agent-status','/api/research/learning-runtime','/api/research/capabilities',
  '/api/research/stock-observation-status','/api/research/stock-observations',
  '/api/research/stock-memory','/api/research/public-sectors','/api/research/automatic-evidence',
  '/api/research/deep','/api/signals/evidence','/api/close-review-evidence',
  '/api/wash-trend','/api/preseal','/api/shortline','/api/release/requests',
  '/api/push-log','/api/lock/phone',
]);
export const READ_ONLY_ROUTES = new Set([
  '/api/state','/api/mobile-digest','/api/diag','/api/quant-picks','/api/auction-resonance',
  '/api/intraday-strong','/api/wash-trend','/api/preseal','/api/shortline','/api/v6/matches',
  '/api/search','/api/analyze','/api/kline','/api/kline-marks','/api/stock-news-risk',
  '/api/auction-log','/api/auction-review','/api/review-detail','/api/config','/api/holdings',
  '/api/holdings/ops','/api/risk-workbench','/api/push-log','/api/lock/status','/api/lock/devices',
  '/api/lock/pending-list','/api/lock/phone','/api/research/deep/capital-policy',
  '/api/decision-center','/api/decision-center/pick-review','/api/decision-center/account-summary',
  '/api/decision-sector-context','/api/reference-indexes','/api/research/news-evidence',
  '/api/strategy/dashboard','/api/reference-strategy-stats','/api/learn-status','/api/learnall-status',
  '/api/learn-fused','/api/research/workspace','/api/research/shortline','/api/research/evidence-workbench',
  '/api/opportunity-radar','/api/opportunity-radar/receiver','/api/fast-stock-moves',
  '/api/fast-stock-moves/watch','/api/investment-assistant','/api/investment-assistant/history',
  '/api/paper','/api/paper/ledger','/api/paper/execution-score','/api/paper/execution-report',
  '/api/research/strategy36','/api/research/adaptive-latest','/api/research/agent-status',
  '/api/research/learning-runtime','/api/research/capabilities','/api/research/stock-observation-status',
  '/api/research/stock-observations','/api/research/stock-memory','/api/research/public-sectors',
  '/api/research/automatic-evidence','/api/research/deep','/api/signals/evidence',
  '/api/close-review-evidence','/api/system/readiness','/api/release/requests','/api/backtest/result',
]);

const CODE_ROUTES = new Set(['/api/analyze','/api/kline','/api/kline-marks','/api/stock-news-risk',
  '/api/auction-review','/api/review-detail','/api/signals/evidence']);
const SYMBOL_ROUTES = new Set(['/api/research/automatic-evidence','/api/research/stock-memory',
  '/api/research/stock-observations','/api/research/evidence-workbench','/api/research/workspace']);
export const ROUTE_PARAMS = Object.freeze(
  Object.fromEntries(
    [...READ_ONLY_ROUTES].map((path) => [
      path,
      Object.freeze(
        path === '/api/search' ? { q: 'keyword' }
        : CODE_ROUTES.has(path) ? { code: 'code' }
        : SYMBOL_ROUTES.has(path) ? { symbol: 'code' }
        : {},
      ),
    ]),
  ),
);

function allCards() {
  const cards = registry.searchCards({});
  return Array.isArray(cards) ? cards : [];
}

function findCard(cardId) {
  return allCards().find((card) => card?.id === cardId);
}

function isMissing(value) {
  return value == null || String(value).trim() === '';
}

function buildUrl(path, params) {
  const spec = ROUTE_PARAMS[path] || {};
  const query = Object.entries(spec).map(([queryName, paramName]) =>
    `${encodeURIComponent(queryName)}=${encodeURIComponent(String(params[paramName]))}`,
  );
  return query.length ? `${path}?${query.join('&')}` : path;
}

function stateLabel(state) {
  return STATE_LABELS?.[state] ?? String(state ?? '');
}

function errorMessage(error) {
  if (error == null) return '未知错误';
  if (typeof error === 'string') return error;
  if (typeof error.message === 'string') return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function planCardQuery(cardId, params = {}, role = null) {
  const card = findCard(cardId);
  if (!card) throw new Error(`卡片不存在:${String(cardId)}`);

  const requests = [];
  const skipped = [];

  for (const route of Array.isArray(card.routes) ? card.routes : []) {
    const path = route?.path;
    if (typeof path !== 'string') continue;

    if (!READ_ONLY_ROUTES.has(path)) {
      skipped.push({
        path,
        reason: '非只读或待后台确认，不自动调用',
      });
      continue;
    }
    if (EDIT_ONLY_ROUTES.has(path) && role !== 'edit') {
      skipped.push({ path, reason: '仅编辑角色可读，查看者不发请求' });
      continue;
    }

    const spec = ROUTE_PARAMS[path] || {};
    const missingQueryName = Object.entries(spec).find(
      ([, paramName]) => isMissing(params?.[paramName]),
    )?.[0];

    if (missingQueryName) {
      skipped.push({
        path,
        reason: `缺少参数:${missingQueryName}`,
      });
      continue;
    }

    if (
      (Object.prototype.hasOwnProperty.call(spec, 'code') || Object.prototype.hasOwnProperty.call(spec, 'symbol')) &&
      !/^\d{6}$/.test(String(params.code))
    ) {
      skipped.push({
        path,
        reason: '代码须为6位数字',
      });
      continue;
    }

    requests.push({
      path,
      url: buildUrl(path, params),
    });
  }

  return { cardId, requests, skipped };
}

export async function executeCardQuery(client, cardId, params = {}) {
  if (!client || typeof client.api !== 'function') {
    throw new TypeError('client.api必须为函数');
  }

  const plan = planCardQuery(cardId, params, params?.role ?? null);
  const settled = await Promise.allSettled(
    plan.requests.map(({ url }) => Promise.resolve().then(() => client.api(url))),
  );

  const payloadByRoute = {};
  const routeStates = {};

  settled.forEach((result, index) => {
    const { path } = plan.requests[index];
    const receivedAt = new Date().toISOString();

    if (result.status === 'fulfilled') {
      const data = result.value;
      // 第十批：C03 通用查询与 poolBoard 共用缺档判断；C01/C12 diag 负结果分区不报正常
      let state = classifyState({ data });
      let label = stateLabel(state);
      if (path === '/api/diag') {
        const d = diagView(data);
        state = d.state; label = d.ok ? label : (d.note || '诊断异常');
      } else if (['/api/quant-picks','/api/auction-resonance','/api/intraday-strong','/api/wash-trend','/api/preseal','/api/shortline','/api/v6/matches'].includes(path)) {
        const g = poolGenericState(data);
        state = g.state; label = g.label + (g.count == null ? '' : `（${g.count}行）`);
      }

      payloadByRoute[path] = data;
      routeStates[path] = {
        state,
        label,
        receivedAt,
        error: null,
      };
      return;
    }

    const error = result.reason;
    const state = classifyState({
      error,
      status: error?.status,
    });

    routeStates[path] = {
      state,
      label: stateLabel(state),
      receivedAt,
      error: errorMessage(error),
    };
  });

  const viewModel = registry.buildCardViewModel(
    cardId,
    payloadByRoute,
    (value) => formatField(value),
  );

  return {
    cardId,
    plan,
    payloadByRoute,
    routeStates,
    viewModel,
  };
}

function objectRows(value) {
  return value.filter(
    (row) => row !== null && typeof row === 'object' && !Array.isArray(row),
  );
}

export function extractRows(payload) {
  if (Array.isArray(payload)) return objectRows(payload);
  if (payload === null || typeof payload !== 'object') return [];

  const preferredKeys = [
    'rows',
    'items',
    'list',
    'results',
    'picks',
    'stocks',
    'alerts',
    'records',
  ];

  for (const key of preferredKeys) {
    if (Array.isArray(payload[key])) return objectRows(payload[key]);
  }

  for (const value of Object.values(payload)) {
    if (
      Array.isArray(value) &&
      value.some(
        (row) => row !== null && typeof row === 'object' && !Array.isArray(row),
      )
    ) {
      return objectRows(value);
    }
  }

  return [];
}

export function pendingRoutes() {
  const pending = new Set();

  for (const card of allCards()) {
    const viewModel = registry.buildCardViewModel(
      card.id,
      {},
      (value) => formatField(value),
    );
    const viewRoutes = Array.isArray(viewModel?.routes) ? viewModel.routes : [];

    for (const route of Array.isArray(card.routes) ? card.routes : []) {
      const path = route?.path;
      if (typeof path !== 'string' || READ_ONLY_ROUTES.has(path)) continue;

      const matchingRoutes = viewRoutes.filter((item) => item?.path === path);
      const hasFieldContract = matchingRoutes.some(
        (item) => Array.isArray(item.fields) && item.fields.length > 0,
      );

      if (!hasFieldContract) pending.add(path);
    }
  }

  return [...pending].sort();
}

export function bindableCards() {
  return allCards().flatMap((card) => {
    const readOnlyRoutes = [
      ...new Set(
        (Array.isArray(card.routes) ? card.routes : [])
          .map((route) => route?.path)
          .filter((path) => READ_ONLY_ROUTES.has(path)),
      ),
    ];

    if (!readOnlyRoutes.length) return [];

    return [{
      id: card.id,
      name: card.name,
      status: registry.bindingStatus(card.id),
      readOnlyRoutes,
    }];
  });
}