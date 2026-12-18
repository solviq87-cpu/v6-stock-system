import {isSensitiveKey,redactText,maskSensitiveValue,isSensitiveScalar} from './muse-wiring-sensitive.mjs';
// muse-wiring-batch12.mjs

const isPresent = (value) => value !== null && value !== undefined;

const isScalar = (value) =>
  typeof value === 'string' ||
  typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value));

const scalarText = (value) => String(value);

export function createPreviewSession() {
  let generation = 0;
  let snapshot = null;
  let roleBound = false;
  let invalidationReason = null;

  return {
    begin(ctx = {}) {
      generation += 1;
      snapshot = {
        code: isPresent(ctx.code) ? ctx.code : null,
        date: isPresent(ctx.date) ? ctx.date : null,
        role: isPresent(ctx.role) ? ctx.role : null
      };
      roleBound = isPresent(ctx.role);
      invalidationReason = null;
      return generation;
    },

    bindRole(gen, role) {
      if (gen !== generation || snapshot === null || !isPresent(role)) {
        return false;
      }

      if (roleBound) {
        return snapshot.role === role;
      }

      snapshot = {...snapshot, role};
      roleBound = true;
      return true;
    },

    isCurrent(gen, ctx = {}) {
      if (gen !== generation || snapshot === null) {
        return false;
      }

      const code = isPresent(ctx.code) ? ctx.code : null;
      const date = isPresent(ctx.date) ? ctx.date : null;

      if (snapshot.code !== code || snapshot.date !== date) {
        return false;
      }

      if (roleBound) {
        const role = isPresent(ctx.role) ? ctx.role : null;
        return snapshot.role === role;
      }

      return true;
    },

    invalidate(reason) {
      generation += 1;
      snapshot = null;
      roleBound = false;
      invalidationReason = isPresent(reason) ? reason : null;
      return generation;
    },

    current() {
      return snapshot === null ? null : {...snapshot};
    }
  };
}

export function safeDisplay(value, keyHint = null) {
  if (keyHint != null && isSensitiveKey(keyHint) &&
      !(typeof value === 'boolean' && /^(has|is)[A-Z_]/.test(String(keyHint)))) {
    return maskSensitiveValue(value);
  }
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'number' && !Number.isFinite(value))
  ) {
    return '—';
  }

  if (isScalar(value)) {
    if (isSensitiveScalar(value)) return '•••';
    return typeof value === 'string' ? redactText(value) : scalarText(value);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '0 行（真实空）';
    }

    const fields = [];

    for (let i = 0; i < Math.min(value.length, 3); i += 1) {
      const row = value[i];

      if (isScalar(row)) {
        fields.push(`${i}=${typeof row === 'string' ? redactText(row) : scalarText(row)}`);
        continue;
      }

      if (row && typeof row === 'object' && !Array.isArray(row)) {
        for (const [key, fieldValue] of Object.entries(row)) {
          if (isScalar(fieldValue)) {
            fields.push(`${key}=${safeDisplay(fieldValue, key)}`);
          }
        }
      }
    }

    return fields.length > 0
      ? fields.join('；')
      : '—（无可展示标量）';
  }

  if (typeof value === 'object') {
    const fields = Object.entries(value)
      .filter(([, fieldValue]) => isScalar(fieldValue))
      .slice(0, 6)
      .map(([key, fieldValue]) => `${key}=${safeDisplay(fieldValue, key)}`);

    return fields.length > 0
      ? fields.join('；')
      : '—（无可展示标量）';
  }

  return '—';
}

function errorMessage(error) {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = error.message;

    if (message && typeof message === 'object') {
      return safeDisplay(message);
    }

    if (isPresent(message)) {
      return redactText(String(message));
    }
  }

  if (error && typeof error === 'object') {
    return safeDisplay(error);
  }

  return redactText(String(error));
}

export function classifyRequestError(error) {
  const status =
    error && typeof error === 'object'
      ? error.status ?? error.response?.status ?? null
      : null;

  const message = errorMessage(error);
  const networkLike =
    error instanceof TypeError ||
    /network|fetch|failed/i.test(message);

  if (status === 401 || status === 403) {
    return {
      kind: 'identity',
      label: '身份失效',
      message,
      retryable: false
    };
  }

  if (status === 404) {
    return {
      kind: 'missing',
      label: '资源不存在',
      message,
      retryable: false
    };
  }

  if (status === 429 || (status >= 500 && status <= 599)) {
    return {
      kind: 'server',
      label: '服务异常',
      message,
      retryable: true
    };
  }

  if (!isPresent(status) && networkLike) {
    return {
      kind: 'network',
      label: '网络异常',
      message,
      retryable: true
    };
  }

  return {
    kind: 'unknown',
    label: '未知错误',
    message,
    retryable: false
  };
}
