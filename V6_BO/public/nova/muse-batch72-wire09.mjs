import { payloadRejection } from './muse-wiring-state.mjs';
// batch72 线09 离线适配：把 batch71 write-guard（键保留>=24h 对齐
// 服务端 TTL / unknown quarantine 禁换键 / proof 六级归一）接到注入
// 的写执行器（executeWrite 形状）上。离线口径：本模块不发任何请求，
// 无注入 executor / 未开启写 / 未确认一律 POST 前拒绝且不烧键；
// 真实接线由中央集成注入 executeWrite 并开启 writeEnabled。
// channel 为适配器配置（构造时定），不采信 outcome 自报 proof。
import {
  createWriteIntentGuard,
  classifyWriteOutcome,
  normalizeWriteProof
} from './muse-batch71-line09-write-guard.mjs';
import { idempotencyScope } from './muse-wiring-envelope.mjs';

export const PRE_POST_STATES = Object.freeze([
  'disabled',
  'needs-confirm',
  'invalid',
  'unauthorized',
  'read-not-write',
  'duplicate-in-flight',
  'capacity'
]);

const PRE_POST_STATE_SET = new Set(PRE_POST_STATES);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function withoutIdempotencyKey(body) {
  const copy = { ...body };
  delete copy.idempotencyKey;
  return copy;
}

function bytesToHex(bytes) {
  let result = '';
  for (const byte of bytes) result += byte.toString(16).padStart(2, '0');
  return result;
}

function classificationKind(classification) {
  if (typeof classification === 'string') return classification;
  if (!isRecord(classification)) return 'unknown';
  return classification.kind ??
    classification.classification ??
    classification.state ??
    'unknown';
}

function policyFromClassification(classification) {
  const kind = classificationKind(classification);
  const source = isRecord(classification) ? classification : {};

  const defaults = {
    success: {
      allowNewKey: true,
      allowSameKeyProbe: false,
      quarantine: false
    },
    'known-not-applied': {
      allowNewKey: true,
      allowSameKeyProbe: false,
      quarantine: false
    },
    unknown: {
      allowNewKey: false,
      allowSameKeyProbe: true,
      quarantine: true
    },
    'in-progress': {
      allowNewKey: false,
      allowSameKeyProbe: true,
      quarantine: true
    },
    conflict: {
      allowNewKey: false,
      allowSameKeyProbe: false,
      quarantine: true
    }
  }[kind] ?? {
    allowNewKey: false,
    allowSameKeyProbe: false,
    quarantine: true
  };

  return {
    allowNewKey: source.allowNewKey ?? defaults.allowNewKey,
    allowSameKeyProbe:
      source.allowSameKeyProbe ?? defaults.allowSameKeyProbe,
    quarantine: source.quarantine ?? defaults.quarantine
  };
}

function readNested(record, name) {
  if (!isRecord(record)) return undefined;
  if (record[name] !== undefined) return record[name];
  if (isRecord(record.result)) return record.result[name];
  return undefined;
}

function readServerExpiresAt(outcome) {
  let value =
    readNested(outcome, 'serverExpiresAt') ??
    readNested(outcome, 'expiresAt');

  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    value = Number.isFinite(parsed) ? parsed : undefined;
  }

  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function readServerTtlMs(outcome) {
  const value =
    readNested(outcome, 'serverTtlMs') ??
    readNested(outcome, 'ttlMs');

  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function wasPosted(outcome) {
  if (!isRecord(outcome)) return true;
  if (outcome.notApplied === true) return false;
  return !PRE_POST_STATE_SET.has(outcome.state);
}

function hasDifferentKey(outcome, expectedKey) {
  if (!isRecord(outcome)) return false;
  const receivedKey = outcome.idempotencyKey;
  return receivedKey !== undefined &&
    receivedKey !== null &&
    receivedKey !== expectedKey;
}

function rejectedBeginOutcome(begun, channel, probeAllowed) {
  const state = begun?.state ?? 'invalid';
  const normalized = normalizeExecutorOutcome(
    {
      ok: false,
      state,
      idempotencyKey: begun?.idempotencyKey,
      deadline: begun?.deadline,
      reason: begun?.reason,
      notApplied: true
    },
    { channel, posted: false }
  );

  const quarantine = state === 'unknown-quarantine';

  return {
    ...normalized,
    // begin 拒绝分类不走 outcome 分类（posted=false 会误判
    // known-not-applied）：隔离中仍是 unknown 未决，本次未发。
    classification: { kind: quarantine ? 'unknown' : 'known-not-applied',
      state, releaseKey: false, quarantine,
      allowSameKeyProbe: quarantine && !Object.is(probeAllowed, false),
      allowNewKey: false },
    allowNewKey: false,
    // duplicate-in-flight 须等在途终态，不是可立即同键探查；
    // conflict 隔离（probeAllowed=false）禁止探查。
    allowSameKeyProbe: quarantine && !Object.is(probeAllowed, false),
    quarantine,
    deadline: begun?.deadline
  };
}

export async function hashWriteScope({ actor, route, body }) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new Error('Web Crypto subtle 不可用，拒绝计算写入作用域');
  }

  if (!isPlainObject(body)) {
    throw new TypeError('body 必须是普通对象');
  }

  const canonicalScope = idempotencyScope(
    actor,
    route,
    withoutIdempotencyKey(body)
  );
  const encoded = new TextEncoder().encode(canonicalScope);
  const digest = await subtle.digest('SHA-256', encoded);

  return bytesToHex(new Uint8Array(digest));
}

export function normalizeExecutorOutcome(
  outcome,
  { channel = 'frontend', posted = true } = {}
) {
  const normalizedOutcome = isRecord(outcome)
    ? { ...outcome }
    : { ok: false, state: 'invalid-ack' };

  if (typeof normalizedOutcome.ok !== 'boolean') {
    normalizedOutcome.ok = false;
  }
  if (typeof normalizedOutcome.state !== 'string') {
    normalizedOutcome.state = 'invalid-ack';
  }

  const result = isRecord(normalizedOutcome.result)
    ? normalizedOutcome.result
    : {};
  if (isRecord(normalizedOutcome.result)) {
    // 嵌套 result 自报 proof/trusted/countsAsReal 同样剥除，
    // 消费者只读顶层归一字段，不被嵌套伪造误导。
    normalizedOutcome.result = { ...result };
    delete normalizedOutcome.result.proof;
    delete normalizedOutcome.result.trusted;
    delete normalizedOutcome.result.countsAsReal;
  }

  const durability =
    normalizedOutcome.durability ?? result.durability;
  const replayed =
    normalizedOutcome.replayed ?? result.replayed;

  const proofFields = normalizeWriteProof({
    channel,
    ok: normalizedOutcome.ok,
    state: normalizedOutcome.state,
    durability,
    replayed,
    proof: normalizedOutcome.proof
  });

  const classification = classifyWriteOutcome(normalizedOutcome, { posted });
  const policy = policyFromClassification(classification);

  return {
    ...normalizedOutcome,
    ...proofFields,
    proof: proofFields.proof,
    countsAsReal: proofFields.countsAsReal,
    trusted: false,
    replayed: proofFields.replayed,
    durability: proofFields.durability,
    forgedProofIgnored: proofFields.forgedProofIgnored,
    classification,
    ...policy
  };
}

export function createGuardedWriteExecutor(input = {}) {
  // batch96: input=null 解构抛错;写守卫工厂须降空走 disabled。
  const { executor = null, guard = null, channel = 'frontend',
    now, storage, generateKey } =
    input && typeof input === 'object' ? input : {};
  const activeGuard = guard ?? createWriteIntentGuard({
    now,
    storage,
    generateKey
  });

  if (guard === null && typeof activeGuard.restore === 'function') {
    activeGuard.restore();
  }

  async function execute(argsInput = {}) {
    const args = isRecord(argsInput) ? argsInput : {};
    if (args.writeEnabled !== true) {
      return normalizeExecutorOutcome(
        {
          ok: false,
          state: 'disabled',
          notApplied: true
        },
        { channel, posted: false }
      );
    }

    if (args.confirmed !== true) {
      return normalizeExecutorOutcome(
        {
          ok: false,
          state: 'needs-confirm',
          notApplied: true
        },
        { channel, posted: false }
      );
    }

    if (typeof executor !== 'function') {
      return normalizeExecutorOutcome(
        {
          ok: false,
          state: 'disabled',
          notApplied: true,
          reason: '离线适配器未注入写执行器'
        },
        { channel, posted: false }
      );
    }

    if (!isPlainObject(args.body)) {
      return normalizeExecutorOutcome(
        {
          ok: false,
          state: 'invalid',
          notApplied: true,
          reason: 'body 不是普通对象，无法安全守卫'
        },
        { channel, posted: false }
      );
    }

    const explicitKey = args.body.idempotencyKey ?? null;
    const actor =
      args.actor ??
      args.session?.sub ??
      args.role ??
      'anonymous';

    let scopeHash, begun;
    try {
      scopeHash = await hashWriteScope({
        actor,
        route: args.route,
        body: args.body
      });
      begun = activeGuard.begin({ scopeHash, explicitKey });
    } catch (error) {
      // 作用域哈希/守卫异常：未发写 fail-closed 拒绝，不裸抛、
      // 不绕过守卫直发 executor。
      return normalizeExecutorOutcome(
        { ok: false, state: 'invalid', notApplied: true,
          reason: '写作用域守卫失败，未发出：' +
            String(error?.message || error) },
        { channel, posted: false });
    }

    if (!begun?.ok) {
      const peeked = typeof activeGuard.peek === 'function'
        ? activeGuard.peek(scopeHash) : null;
      return {
        ...rejectedBeginOutcome(begun, channel, peeked?.probeAllowed),
        scopeHash
      };
    }

    let outcome;
    let posted;

    try {
      outcome = await executor({
        ...args,
        body: {
          ...args.body,
          idempotencyKey: begun.idempotencyKey
        }
      });
      posted = wasPosted(outcome);
    } catch (error) {
      outcome = {
        ok: false,
        state: 'error-unknown',
        reason: String(error?.message || error)
      };
      posted = true;
    }

    if (!isRecord(outcome)) {
      outcome = {
        ok: false,
        state: 'invalid-ack'
      };
      posted = true;
    } else {
      outcome = { ...outcome };
    }

    if (hasDifferentKey(outcome, begun.idempotencyKey)) {
      outcome = {
        ok: false,
        state: 'error-unknown',
        reason: '执行器返回的幂等键不一致',
        result: outcome.result
      };
      posted = true;
    }

    const serverExpiresAt = readServerExpiresAt(outcome);
    const serverTtlMs = readServerTtlMs(outcome);

    let settled;
    try {
      settled = activeGuard.settle({
        scopeHash,
        outcome,
        posted,
        serverExpiresAt,
        serverTtlMs
      });
    } catch (error) {
      settled = {
        ok: false,
        kind: 'unknown-scope',
        reason: String(error?.message || error)
      };
    }

    const normalized = normalizeExecutorOutcome(outcome, {
      channel,
      posted
    });

    const settleFailed = settled?.ok !== true;
    const guardResult = {
      kind: settled?.kind ?? 'unknown',
      quarantine: settleFailed ? true : Boolean(settled.quarantine),
      allowNewKey: settleFailed ? false : Boolean(settled.allowNewKey),
      allowSameKeyProbe:
        settleFailed ? true : Boolean(settled.allowSameKeyProbe),
      deadline: settled?.deadline ?? begun.deadline,
      aligned: settled?.aligned,
      beginState: begun.state
    };

    return {
      ...normalized,
      ...(settleFailed
        ? {
            guardSettleFailed: true,
            allowNewKey: false,
            allowSameKeyProbe: true,
            quarantine: true
          }
        : {
            allowNewKey: guardResult.allowNewKey,
            allowSameKeyProbe: guardResult.allowSameKeyProbe,
            quarantine: guardResult.quarantine
          }),
      idempotencyKey: begun.idempotencyKey,
      guard: guardResult,
      scopeHash
    };
  }

  return {
    execute,
    guard: activeGuard,
    channel
  };
}

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire09PayloadRejection = payloadRejection;
