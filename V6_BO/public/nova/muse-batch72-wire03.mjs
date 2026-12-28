import { payloadRejection } from './muse-wiring-state.mjs';
// batch72 线3离线派发适配：只路由不判定，判定真源仍是 line03；归一不升级，未知编号 fail-closed，异常不抛；未接共享层，待主线集成；acceptance 恒为 not-formally-accepted。

import {
  dispatchLine03,
  actionReadbackCheck,
  ACTION_READBACK_REQUIRED,
  STUDY_EXTRA_SPECS
} from './muse-batch71-line03.mjs';

export const WIRE03_FN_IDS = Object.freeze(['FN038', 'FN043', 'FN046']);
export const WIRE03_STUDY_IDS = Object.freeze(Object.keys(STUDY_EXTRA_SPECS));
export const WIRE03_ACTION_IDS = Object.freeze(Object.keys(ACTION_READBACK_REQUIRED));

export const WIRE03_ALIASES = Object.freeze({
  'paper.repairPositions': 'FN038',
  'authority.settle': 'FN043',
  'authority.risk-evidence-status': 'FN046'
});

const FN_ID_SET = new Set(WIRE03_FN_IDS);
const STUDY_ID_SET = new Set(WIRE03_STUDY_IDS);
const ACTION_ID_SET = new Set(WIRE03_ACTION_IDS);
const CONTROLLED_RESULT_KEYS = new Set([
  'ok',
  'state',
  'reason',
  'acceptance',
  'id',
  'verified',
  'route'
]);

const routeTable = Object.create(null);

for (const id of WIRE03_FN_IDS) {
  routeTable[id] = 'line03';
}
for (const id of WIRE03_STUDY_IDS) {
  routeTable[id] = 'line03';
}
for (const alias of Object.keys(WIRE03_ALIASES)) {
  routeTable[alias] = 'line03';
}

routeTable['action.readback'] = 'action-readback';

for (const action of WIRE03_ACTION_IDS) {
  routeTable[`action:${action}`] = 'action-readback';
}

export const WIRE03_ROUTES = Object.freeze(routeTable);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function safeIdString(id) {
  if (typeof id === 'string') {
    return id;
  }
  try {
    return String(id);
  } catch {
    return 'unknown';
  }
}

function defaultReasonForState(state) {
  switch (state) {
    case 'partial':
      return '结果仅部分执行，未提供原因';
    case 'executed':
      return '结果已执行，但未提供说明';
    case 'missing':
      return '缺少必要信息，未提供原因';
    default:
      return '结果被拒绝或不受支持，未提供原因';
  }
}

function emergencyRejected(id, reason) {
  const safeId = safeIdString(id);
  let route = null;

  try {
    const resolved = resolveWire03Route(id);
    route = resolved === null ? null : resolved.kind;
  } catch {
    route = null;
  }

  return {
    ok: false,
    state: 'rejected',
    reason: typeof reason === 'string' && reason.trim() !== ''
      ? reason
      : '适配结果异常，已按 fail-closed 拒绝',
    id: safeId,
    acceptance: 'not-formally-accepted',
    verified: false,
    route
  };
}

function rejectedEnvelope(id, reason) {
  try {
    return normalizeWire03Result(id, {
      state: 'rejected',
      reason
    });
  } catch {
    return emergencyRejected(id, reason);
  }
}

export function resolveWire03Route(id) {
  try {
    if (typeof id !== 'string') {
      return null;
    }

    const normalized = id.trim();
    if (normalized === '') {
      return null;
    }

    if (Object.prototype.hasOwnProperty.call(WIRE03_ALIASES, normalized)) {
      return {
        id: WIRE03_ALIASES[normalized],
        kind: 'line03'
      };
    }

    if (FN_ID_SET.has(normalized) || STUDY_ID_SET.has(normalized)) {
      return {
        id: normalized,
        kind: 'line03'
      };
    }

    if (normalized === 'action.readback') {
      return {
        id: normalized,
        kind: 'action-readback'
      };
    }

    if (normalized.startsWith('action:')) {
      const action = normalized.slice('action:'.length);
      if (ACTION_ID_SET.has(action)) {
        return {
          id: normalized,
          kind: 'action-readback',
          action
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function isWire03Id(id) {
  try {
    return resolveWire03Route(id) !== null;
  } catch {
    return false;
  }
}

export function normalizeWire03Result(id, raw) {
  const safeId = safeIdString(id);

  try {
    const resolved = resolveWire03Route(id);
    const route = resolved === null ? null : resolved.kind;

    if (!isPlainObject(raw)) {
      return {
        ok: false,
        state: 'rejected',
        reason: '底层结果不是普通对象，已按 fail-closed 拒绝',
        id: safeId,
        acceptance: 'not-formally-accepted',
        verified: false,
        route
      };
    }

    const copied = Object.create(null);

    for (const key of Reflect.ownKeys(raw)) {
      const descriptor = Object.getOwnPropertyDescriptor(raw, key);
      if (descriptor && descriptor.enumerable) {
        copied[key] = raw[key];
      }
    }

    const acceptedStates = new Set([
      'partial',
      'executed',
      'missing',
      'rejected'
    ]);

    const state = acceptedStates.has(copied.state)
      ? copied.state
      : 'rejected';

    const reason = typeof copied.reason === 'string' && copied.reason.trim() !== ''
      ? copied.reason
      : defaultReasonForState(state);

    const passthrough = Object.create(null);

    for (const key of Reflect.ownKeys(copied)) {
      if (typeof key === 'string' && CONTROLLED_RESULT_KEYS.has(key)) {
        continue;
      }
      passthrough[key] = copied[key];
    }

    return {
      ...passthrough,
      ok: state === 'partial' || state === 'executed',
      state,
      reason,
      id: safeId,
      acceptance: 'not-formally-accepted',
      verified: state === 'executed' && copied.verified === true,
      route
    };
  } catch {
    return emergencyRejected(
      safeId,
      '结果归一适配异常，已按 fail-closed 拒绝'
    );
  }
}

export function dispatchWire03(id, payload) {
  try {
    const route = resolveWire03Route(id);

    if (route === null) {
      return rejectedEnvelope(
        id,
        '未知编号或动作，离线适配层已按 fail-closed 拒绝'
      );
    }

    if (!isPlainObject(payload)) {
      return rejectedEnvelope(
        route.id,
        '派发 payload 必须是普通对象，已拒绝'
      );
    }

    if (route.kind === 'line03') {
      try {
        const raw = dispatchLine03(route.id, payload);
        return normalizeWire03Result(route.id, raw);
      } catch {
        return rejectedEnvelope(
          route.id,
          'line03 底层调用发生适配异常，已拒绝'
        );
      }
    }

    let action;

    if (typeof route.action === 'string') {
      action = route.action;
    } else {
      action = payload.action;
    }

    if (typeof action !== 'string' || action === '') {
      return rejectedEnvelope(
        'action.readback',
        '回读动作缺失或不是字符串，已按 fail-closed 拒绝'
      );
    }

    const resultId = `action:${action}`;
    const planValue = payload.plan;
    const plan = planValue === undefined ? {} : planValue;

    if (!isPlainObject(plan)) {
      return rejectedEnvelope(
        resultId,
        '回读 plan 必须是普通对象，已拒绝'
      );
    }

    const readback = payload.readback;

    try {
      const raw = actionReadbackCheck(action, plan, readback);
      return normalizeWire03Result(resultId, raw);
    } catch {
      return rejectedEnvelope(
        resultId,
        '回读底层调用发生适配异常，已拒绝'
      );
    }
  } catch {
    return rejectedEnvelope(
      id,
      '派发适配异常，已按 fail-closed 拒绝'
    );
  }
}

export function adaptWire03(request) {
  let id = 'unknown';

  try {
    if (!isPlainObject(request)) {
      return rejectedEnvelope(
        id,
        '适配请求必须是普通对象，已拒绝'
      );
    }

    const requestId = request.id;
    const requestRoute = request.route;
    const bindingId = request.bindingId;

    if (requestId !== null && requestId !== undefined) {
      id = requestId;
    } else if (requestRoute !== null && requestRoute !== undefined) {
      id = requestRoute;
    } else if (bindingId !== null && bindingId !== undefined) {
      id = bindingId;
    } else {
      return rejectedEnvelope(
        id,
        '适配请求缺少 id、route 或 bindingId，已按 fail-closed 拒绝'
      );
    }

    const payloadValue = request.payload;
    const dataValue = request.data;
    const paramsValue = request.params;
    let payload;

    if (payloadValue !== undefined) {
      payload = payloadValue;
    } else if (dataValue !== undefined) {
      payload = dataValue;
    } else if (paramsValue !== undefined) {
      payload = paramsValue;
    } else {
      payload = Object.create(null);

      for (const key of Reflect.ownKeys(request)) {
        if (
          key === 'id' ||
          key === 'route' ||
          key === 'bindingId'
        ) {
          continue;
        }

        const descriptor = Object.getOwnPropertyDescriptor(request, key);
        if (descriptor && descriptor.enumerable) {
          payload[key] = request[key];
        }
      }
    }

    return dispatchWire03(id, payload);
  } catch {
    return rejectedEnvelope(
      id,
      '请求信封适配异常，已按 fail-closed 拒绝'
    );
  }
}
// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire03PayloadRejection = payloadRejection;
