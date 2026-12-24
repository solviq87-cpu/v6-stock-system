import { payloadRejection } from './muse-wiring-state.mjs';
// batch72 line10 离线适配，未改共享文件。
// 中央集成方法：semanticsEntryGate 开头用 stripValidatedCollisions 替代无条件剔除，或 dispatch423/semanticHandlerFor 改为 gate71 判定并让原始载荷进入 checks。
// 离线 partial 不计完成/签收，新增 0。
// handler 须同步返回结果，Promise/异步结果按形态非法拒绝。

import {
  COLLISION_EXEMPT_71,
  stripValidatedCollisions,
  gate71
} from './muse-batch71-envelope-collision.mjs';
import { dispatch423 } from './muse-semantics-423.mjs';
import { semanticHandlerFor } from './muse-wiring-semantics.mjs';

export const WIRE10_IDS = Object.freeze(Object.keys(COLLISION_EXEMPT_71));

const VIA = 'batch72-wire10';
const NOT_ACCEPTED = 'not-formally-accepted';

function errorSummary(error) {
  try {
    if (error && typeof error.message === 'string' && error.message) {
      return error.message.slice(0, 240);
    }
    return String(error).slice(0, 240);
  } catch {
    return '未知异常';
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function rejected(id, reason, stripped = [], invalid = [], state = 'rejected') {
  return {
    ok: false,
    state,
    id,
    reason,
    stripped: [...stripped],
    invalid: [...invalid],
    via: VIA,
    acceptance: NOT_ACCEPTED
  };
}

function prepFailure(prep) {
  return rejected(
    prep.id,
    prep.reason,
    prep.stripped,
    prep.invalid,
    prep.state === 'ready' ? 'rejected' : prep.state
  );
}

function normalize(id, result, prep) {
  try {
    if (
      !isPlainObject(result) ||
      typeof result.ok !== 'boolean' ||
      typeof result.state !== 'string'
    ) {
      return rejected(
        id,
        '派发结果形态非法，不报通过',
        prep.stripped,
        prep.invalid
      );
    }

    const state = result.state.trim();
    if (
      state !== 'executed' &&
      state !== 'partial' &&
      state !== 'missing' &&
      state !== 'rejected' &&
      state !== 'invalid'
    ) {
      return rejected(
        id,
        '派发结果形态非法，不报通过',
        prep.stripped,
        prep.invalid
      );
    }

    if (
      result.id !== null &&
      result.id !== undefined &&
      result.id !== id
    ) {
      return rejected(
        id,
        '派发结果编号串项，不报通过',
        prep.stripped,
        prep.invalid
      );
    }

    const deniedState =
      state === 'rejected' ||
      state === 'missing' ||
      state === 'invalid';
    const normalized = {
      ...result,
      state,
      ok: deniedState && result.ok === true ? false : result.ok,
      stripped: [...prep.stripped],
      invalid: [...prep.invalid],
      via: VIA,
      acceptance: NOT_ACCEPTED
    };

    return normalized;
  } catch {
    return rejected(
      id,
      '派发结果形态非法，不报通过',
      prep.stripped,
      prep.invalid
    );
  }
}

function isSharedGateBlock(result, prep) {
  try {
    return (
      result.state === 'rejected' &&
      typeof result.reason === 'string' &&
      /入口\s*gate拒绝/.test(result.reason) &&
      prep.stripped.length > 0
    );
  } catch {
    return false;
  }
}

function markCentralIntegration(result, prep) {
  return {
    ...result,
    ...(isSharedGateBlock(result, prep)
      ? {
          blockedBy: 'shared-entry-gate',
          centralIntegration: 'pending'
        }
      : {
          centralIntegration: 'not-required'
        })
  };
}

export function prepareWire10(id, payload) {
  if (typeof id !== 'string' || id.trim() === '') {
    return {
      ok: false,
      state: 'rejected',
      id: typeof id === 'string' ? id : null,
      reason: '编号必须是非空字符串',
      stripped: [],
      invalid: [],
      gatePayload: payload
    };
  }

  if (payload !== null && payload !== undefined && typeof payload !== 'object') {
    return {
      ok: false,
      state: 'rejected',
      id,
      reason: '载荷必须是对象、null 或 undefined',
      stripped: [],
      invalid: [],
      gatePayload: payload
    };
  }

  try {
    const s = stripValidatedCollisions(id, payload);
    const g = gate71(id, payload);
    return {
      ok: g.ok === true,
      state: g.ok ? 'ready' : (g.state || 'rejected'),
      empty: !!g.empty,
      id,
      reason: g.ok ? null : (g.reason || '入口gate拒绝'),
      stripped: [...s.stripped],
      invalid: [...s.invalid],
      gatePayload: s.payload
    };
  } catch (error) {
    return {
      ok: false,
      state: 'rejected',
      id,
      reason: `载荷不可读，fail-closed：${errorSummary(error)}`,
      stripped: [],
      invalid: [],
      gatePayload: payload
    };
  }
}

export function dispatchWire10(id, payload, handler) {
  try {
    if (typeof handler !== 'function') {
      return rejected(
        typeof id === 'string' ? id : null,
        '须注入语义 handler；中央集成时请传入 checks 层'
      );
    }

    const prep = prepareWire10(id, payload);
    if (!prep.ok) return prepFailure(prep);

    try {
      return normalize(id, handler(payload), prep);
    } catch (error) {
      return rejected(
        id,
        `语义校验异常：${errorSummary(error)}`,
        prep.stripped,
        prep.invalid
      );
    }
  } catch (error) {
    return rejected(
      typeof id === 'string' ? id : null,
      `语义校验异常：${errorSummary(error)}`
    );
  }
}

export function dispatch423Wire10(id, payload) {
  try {
    const prep = prepareWire10(id, payload);
    if (!prep.ok) return prepFailure(prep);

    try {
      const result = normalize(id, dispatch423(id, payload), prep);
      return markCentralIntegration(result, prep);
    } catch (error) {
      return {
        ...rejected(
          id,
          `语义校验异常：${errorSummary(error)}`,
          prep.stripped,
          prep.invalid
        ),
        centralIntegration: 'not-required'
      };
    }
  } catch (error) {
    return {
      ...rejected(
        typeof id === 'string' ? id : null,
        `语义校验异常：${errorSummary(error)}`
      ),
      centralIntegration: 'not-required'
    };
  }
}

export function semanticWire10(binding, payload) {
  let id = null;

  try {
    if (!isPlainObject(binding)) {
      return rejected(null, 'binding 必须是普通对象且包含非空编号');
    }

    const bindingCopy = {
      id: binding.id,
      module: binding.module,
      title: binding.title
    };

    id = bindingCopy.id;
    if (typeof id !== 'string' || id.trim() === '') {
      return rejected(
        typeof id === 'string' ? id : null,
        'binding 必须是普通对象且包含非空编号'
      );
    }

    let handler;
    try {
      handler = semanticHandlerFor(bindingCopy);
    } catch (error) {
      return rejected(
        id,
        `获取语义 handler 异常：${errorSummary(error)}`
      );
    }

    if (typeof handler !== 'function') {
      return rejected(
        id,
        '该编号无逐项语义 handler，不冒充完成',
        [],
        [],
        'missing'
      );
    }

    const prep = prepareWire10(id, payload);
    if (!prep.ok) return prepFailure(prep);

    try {
      const result = normalize(id, handler(payload), prep);
      return markCentralIntegration(result, prep);
    } catch (error) {
      return {
        ...rejected(
          id,
          `语义校验异常：${errorSummary(error)}`,
          prep.stripped,
          prep.invalid
        ),
        centralIntegration: 'not-required'
      };
    }
  } catch (error) {
    return rejected(
      id,
      `语义校验异常：${errorSummary(error)}`
    );
  }
}

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire10PayloadRejection = payloadRejection;
