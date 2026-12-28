import { registry } from './muse-wiring-registry.mjs';
import { diagView, poolGenericState } from './muse-wiring-batch10.mjs';
import {
  classifyState,
  STATE_LABELS,
  formatField,
} from './muse-wiring-batch1.mjs';

// 权限白名单单一真源在 muse-wiring-permissions.mjs，此处仅转发共用。
import { EDIT_ONLY_ROUTES, READ_ONLY_ROUTES, permissionFor, retiredOwnerRoute } from './muse-wiring-permissions.mjs';
import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
import { payloadRejection, simulatedMarker, rowRejection } from './muse-wiring-state.mjs';
export { EDIT_ONLY_ROUTES, READ_ONLY_ROUTES, permissionFor };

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
  if (typeof error === 'string') return redactText(error);
  if (typeof error.message === 'string') return redactText(error.message);
  try {
    return redactText(JSON.stringify(stripSensitive(error)));
  } catch {
    return redactText(String(error));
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
        reason: retiredOwnerRoute(path) ? '原共享操作已撤销，不发请求，不计通过' : '非只读或待后台确认，不自动调用',
      });
      continue;
    }
    const perm = permissionFor(role, 'GET', path);
    if (!perm.allow) {
      skipped.push({
        path,
        reason: `权限拒绝（${perm.reason}），不发请求`,
      });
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
    plan.requests.map(({ url }) => Promise.resolve().then(() => client.api(url, { role: params?.role ?? null }))),
  );

  const payloadByRoute = {};
  const routeStates = {};

  settled.forEach((result, index) => {
    const { path } = plan.requests[index];
    const receivedAt = new Date().toISOString();

    if (result.status === 'fulfilled') {
      const data = result.value;
      // 第十批：C03 通用查询与 poolBoard 共用缺档判断；C01/C12 diag 负结果分区不报正常
      let state = classifyState({
        data,
        expectCode: CODE_ROUTES.has(path) || SYMBOL_ROUTES.has(path) ? (params?.code ?? null) : null,
        expectDate: params?.date ?? null,
      });
      let label = stateLabel(state);
      if (path === '/api/diag') {
        const d = diagView(data);
        state = d.state; label = d.ok ? label : (d.note || '诊断异常');
      } else if (['/api/quant-picks','/api/auction-resonance','/api/intraday-strong','/api/wash-trend','/api/preseal','/api/shortline','/api/v6/matches'].includes(path)) {
        const g = poolGenericState(data);
        state = g.state; label = g.label + (g.count == null ? '' : `（${g.count}行）`);
      }

      // batch22：拒绝/模拟/权限/过期回包不透传业务体到视图模型
      payloadByRoute[path] = ['error','permission','simulated','stale']
        .includes(state) ? null : stripSensitive(data);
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
  return value
    .filter((row) => row !== null && typeof row === 'object' && !Array.isArray(row) &&
      !simulatedMarker(row) && !rowRejection(row))
    .map((row) => stripSensitive(row));
}

export function extractRows(payload) {
  // 第八轮：数组载荷与对象同口径，拒绝/模拟行不得照常可用。
  if (Array.isArray(payload))
    return (payloadRejection(payload) || simulatedMarker(payload))
      ? [] : objectRows(payload);
  if (payload === null || typeof payload !== 'object') return [];
  if (payloadRejection(payload) || simulatedMarker(payload)) return []; // 拒绝/模拟包行数据不得照常可用
  // batch81: 生成/更新时点在未来或垃圾此前仍透传行(同 batch80 板块口径)
  for (const k of ['generatedAt', 'updatedAt']) {
    const v = payload[k];
    if (v == null || v === '') continue;
    const t = typeof v === 'number' ? v
      : typeof v === 'string' ? Date.parse(v) : NaN;
    if (!Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000) return [];
  }
  // batch82: 回包 tradeDate/date 在未来、asOf 未来/垃圾此前透传行
  for (const k of ['tradeDate', 'date']) {
    const v = payload[k];
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) &&
        v.slice(0, 10) >
          new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10))
      return [];
  }
  if (payload.asOf != null && payload.asOf !== '') {
    const v = payload.asOf;
    const t = typeof v === 'number' ? v
      : typeof v === 'string' ? Date.parse(v) : NaN;
    if (!Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000) return [];
  }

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
    if (Array.isArray(payload[key]) && payload[key].length) return objectRows(payload[key]);
  }
  if (preferredKeys.some(k=>Array.isArray(payload[k]))) return [];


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
      if (typeof path !== 'string' || READ_ONLY_ROUTES.has(path) || retiredOwnerRoute(path)) continue;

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