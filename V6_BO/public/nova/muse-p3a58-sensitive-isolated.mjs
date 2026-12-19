// P3-A58 待契约隔离补齐（2026-12-19，#1149 本地源，零真实 POST）。
// 224 重分口径：58 = pool35 + sensitive15 内部可自解 50 + 外部 8。
// pool35 复用 muse-p3a-pool-contract 提议契约隔离仓（不重写）；
// 本文件补 sensitive15 的隔离闭环逻辑（此前仅 fail-closed 零调用
// 闸门）：research 采集/封存 4、改锁 4、授权码 2、配置 5，全部
// actor 作用域、幂等/冲突/回读绑定、错身份全拒、敏感值不回显
// 不落明文（只存指纹）。外部 8（绑手机 3 + 忘记/验证码 5）标题
// 成立依赖真实手机号/短信通道，恒 pending-external 零调用，
// 不用占位验证码/自报手机号冒充。全部 proof:'isolated'、
// countsAsReal:false、realPost:false、writeState 待契约、
// acceptance not-formally-accepted、签收新增 0。本文件无
// fetch/client，不扩写白名单，隔离账号不冒充真实身份。
// 中央集成：摘要复用 muse-p3bc21-authority 纯 JS SHA-256（与
// node:crypto 同摘要值），去掉 node:crypto 使本模块可被浏览器
// 候选页经集成 hub 加载，不降级为弱指纹。
import { sha256Hex } from './muse-p3bc21-authority.mjs';
import { p3aRoleGate, checkP3aClaims } from './muse-p3a-role-gate.mjs';
import { POOL35_IDS, runPool35ContractAll }
  from './muse-p3a-pool-contract.mjs';
import { SENSITIVE_ROUTES, extractPath }
  from './muse-p3a-write-closeout.mjs';
import { payloadFingerprint } from './muse-p3a77-write-loop.mjs';
import { isValidIdempotencyKey } from './muse-wiring-envelope.mjs';

export const P3A58_RESEARCH_IDS = Object.freeze(
  ['FN078', 'FN082', 'FN083', 'FN077']);
export const P3A58_LOCK_IDS = Object.freeze(
  ['FD054', 'FD055', 'FD056', 'FD058']);
export const P3A58_AUTHCODE_IDS = Object.freeze(['FD088', 'FD089']);
export const P3A58_CONFIG_IDS = Object.freeze(
  ['FD264', 'FD265', 'FD266', 'FD267', 'FD268']);
export const P3A58_SENSITIVE15_IDS = Object.freeze([
  ...P3A58_RESEARCH_IDS, ...P3A58_LOCK_IDS,
  ...P3A58_AUTHCODE_IDS, ...P3A58_CONFIG_IDS]);
export const P3A58_EXTERNAL8_IDS = Object.freeze(
  ['FD074', 'FD075', 'FD076', 'FD067', 'FD068', 'FD069', 'FD070',
    'FD073']);
export const P3A58_IDS = Object.freeze([...POOL35_IDS,
  ...P3A58_SENSITIVE15_IDS, ...P3A58_EXTERNAL8_IDS]);
// 每条字段证据路径（与 batch15 标题字段一致），回读逐项绑定。
export const P3A58_FIELD = Object.freeze({
  FN078: 'captured', FN082: 'captured', FN083: 'captured',
  FN077: 'sealed', FD054: 'ok', FD055: 'role', FD056: 'unchanged',
  FD058: 'purpose', FD088: 'role', FD089: 'expMin',
  FD264: 'revision', FD265: 'writable', FD266: 'investmentAssistant',
  FD267: 'cfgSet', FD268: 'cfgRange',
  FD074: 'bound', FD075: 'masked', FD076: 'ownershipVerified',
  FD067: 'expiresIn', FD068: 'resendAfter', FD069: 'deliveryStatus',
  FD070: 'deliveryChannel', FD073: 'expiresIn',
});
const base = (id) => ({ id, route: SENSITIVE_ROUTES[id] ?? null,
  field: P3A58_FIELD[id] ?? null, proof: 'isolated',
  countsAsReal: false, realPost: false,
  writeState: 'pending-backend-contract',
  acceptance: 'not-formally-accepted', signoffDelta: 0 });
const copy = (v) => JSON.parse(JSON.stringify(v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const validActor = (a) => typeof a === 'string' && !!a.trim()
  && !a.includes('\0');
const digest = (s) => sha256Hex(String(s));
// 正文单遍快照：普通对象 + 字段白名单（含 Symbol/不可枚举），
// getter 抛错/翻转不产生校验与落库分叉；敏感字段只进指纹。
function snapshotBody(body, allowed) {
  try {
    if (!isObj(body)) return null;
    const proto = Object.getPrototypeOf(body);
    if (proto !== Object.prototype && proto !== null) return null;
    if (Reflect.ownKeys(body).some((k) => !allowed.includes(k)))
      return null;
    const out = {};
    for (const k of allowed)
      if (Object.hasOwn(body, k)) out[k] = copy(body[k]);
    return out;
  } catch { return null; }
}
const reject = (state, reason) => ({ ok: false, state, reason });

// ---- research 采集/封存：actor 作用域记录，封存后不可改 ----
const RESEARCH_SPEC = {
  FN078: { kind: 'capture', keyField: 'code',
    valid: (b) => /^\d{6}$/.test(b.code ?? '') },
  FN082: { kind: 'capture', keyField: 'sector',
    valid: (b) => typeof b.sector === 'string' && !!b.sector.trim() },
  FN083: { kind: 'capture', keyField: 'sector',
    valid: (b) => typeof b.sector === 'string' && !!b.sector.trim()
      && Array.isArray(b.codes) && b.codes.length > 0
      && b.codes.every((c) => /^\d{6}$/.test(c))
      && new Set(b.codes).size === b.codes.length },
  FN077: { kind: 'seal', keyField: 'workspaceId',
    valid: (b) => typeof b.workspaceId === 'string'
      && !!b.workspaceId.trim() && isObj(b.payload) },
};
export function createResearchCaptureStore() {
  const records = new Map(); // actor\0id\0key -> {fp, ack, sealed}
  const byIdem = new Map();  // actor\0idem -> fp
  const stats = { applyCount: 0, replayCount: 0, conflictCount: 0 };
  return {
    stats,
    capture(id, body, key, actor) {
      const spec = RESEARCH_SPEC[id];
      if (!spec) return reject('not-research', '非 research 采集编号');
      if (!validActor(actor))
        return reject('invalid', 'actor 缺失，fail-closed 不入共享桶');
      if (!isValidIdempotencyKey(key))
        return reject('invalid', '幂等键缺失/格式非法');
      const b = snapshotBody(body,
        [spec.keyField, 'codes', 'payload', 'note']);
      if (!b || !spec.valid(b))
        return reject('invalid', '正文非法/未知字段，未落库不消耗键');
      const fp = payloadFingerprint(SENSITIVE_ROUTES[id], b);
      const idemKey = `${actor}\0${key}`;
      if (byIdem.has(idemKey) && byIdem.get(idemKey) !== fp) {
        stats.conflictCount++;
        return reject('conflict', '同幂等键载荷冲突，停手核对');
      }
      const recKey = `${actor}\0${id}\0${b[spec.keyField]}`;
      const old = records.get(recKey);
      if (old) {
        if (old.fp === fp) { stats.replayCount++;
          return { ...copy(old.ack), replayed: true }; }
        stats.conflictCount++;
        return reject('conflict', old.sealed
          ? '已封存记录不可改（封存后改写拒绝）'
          : '同键记录已存在且载荷不同，冲突拒绝不覆盖');
      }
      const ack = { ok: true, id, [spec.keyField]: b[spec.keyField],
        captured: true, sealed: spec.kind === 'seal',
        recordDigest: digest(fp).slice(0, 16) };
      records.set(recKey, { fp, ack: copy(ack),
        sealed: spec.kind === 'seal' });
      byIdem.set(idemKey, fp);
      stats.applyCount++;
      return copy(ack);
    },
    readback(id, keyValue, actor) {
      if (!validActor(actor) || !RESEARCH_SPEC[id]) return null;
      const r = records.get(`${actor}\0${id}\0${keyValue}`);
      return r ? copy(r.ack) : null; // 异 actor 串读恒 null
    },
  };
}

// ---- 改锁：只存新锁指纹，回读永不回显明文；purpose 枚举 ----
// FD054 ok / FD055 role / FD056 unchanged / FD058 purpose。
export const LOCK_PURPOSES = Object.freeze(
  ['rotate', 'compromised', 'forgot-reset']);
export function createLockChangeStore(ownerActor) {
  let lockDigest = digest('isolated-initial-lock');
  let revision = 0;
  const stats = { applyCount: 0, replayCount: 0 };
  const seen = new Map(); // actor\0key -> {fp, ack}
  return {
    stats,
    change(body, key, actor) {
      if (!validActor(actor) || actor !== ownerActor)
        return reject('forbidden', '非锁主身份，改锁拒绝零落库');
      if (!isValidIdempotencyKey(key))
        return reject('invalid', '幂等键缺失/格式非法');
      const b = snapshotBody(body,
        ['currentLock', 'newLock', 'purpose']);
      if (!b || typeof b.currentLock !== 'string' || !b.currentLock
          || typeof b.newLock !== 'string' || b.newLock.length < 8
          || !LOCK_PURPOSES.includes(b.purpose))
        return reject('invalid',
          '正文非法（purpose 须枚举、新锁长度不足），未落库');
      const fp = payloadFingerprint('/api/lock/change',
        { purpose: b.purpose, nd: digest(b.newLock) });
      const idemKey = `${actor}\0${key}`;
      const hit = seen.get(idemKey);
      if (hit) {
        if (hit.fp !== fp)
          return reject('conflict', '同幂等键载荷冲突');
        stats.replayCount++;
        return { ...copy(hit.ack), replayed: true };
      }
      if (digest(b.currentLock) !== lockDigest)
        return reject('forbidden', '当前锁校验不通过，拒绝且不消耗键');
      const unchanged = digest(b.newLock) === lockDigest;
      if (!unchanged) { lockDigest = digest(b.newLock); revision++; }
      const ack = { ok: true, role: 'edit', unchanged,
        purpose: b.purpose, revision };
      seen.set(idemKey, { fp, ack: copy(ack) });
      stats.applyCount++;
      return copy(ack);
    },
    readback(actor) {
      if (actor !== ownerActor) return null;
      return { ok: true, role: 'edit', revision,
        hasLock: true }; // 无明文/无指纹回显
    },
  };
}

// ---- 授权码：签发只回 role/expMin/codeId，码值不回显；
// 一次性核销、过期/错 actor/错 purpose 全拒。FD088/089。----
export function createAuthCodeStore(now = () => Date.now()) {
  const codes = new Map(); // codeId -> {actor,purpose,expAt,used,digest}
  let seq = 0;
  const stats = { issueCount: 0, redeemCount: 0 };
  return {
    stats,
    issue(body, actor) {
      if (!validActor(actor))
        return reject('invalid', 'actor 缺失，fail-closed');
      const b = snapshotBody(body, ['purpose', 'expMin', 'role']);
      if (!b || b.role !== 'edit'
          || typeof b.purpose !== 'string' || !b.purpose.trim()
          || !Number.isInteger(b.expMin)
          || b.expMin < 1 || b.expMin > 60)
        return reject('invalid',
          '签发须 role=edit、purpose 非空、expMin 1–60 整数');
      const codeId = `iso-code-${++seq}`;
      const secret = digest(`${actor}\0${b.purpose}\0${seq}\0${now()}`);
      codes.set(codeId, { actor, purpose: b.purpose,
        expAt: now() + b.expMin * 60000, used: false,
        digest: digest(secret) });
      stats.issueCount++;
      // 隔离核销句柄仅供本仓 redeem 演示，真实码值不进 ack/日志；
      // ack 只带字段证据 role/expMin。
      return { ok: true, role: 'edit', expMin: b.expMin, codeId,
        _isolatedSecret: secret };
    },
    redeem(codeId, secret, actor, purpose) {
      const c = codes.get(codeId);
      if (!c || c.actor !== actor || c.purpose !== purpose)
        return reject('forbidden', '授权码归属/purpose 不符，拒绝');
      if (c.used) return reject('conflict', '授权码已核销，重放拒绝');
      if (now() > c.expAt) return reject('expired', '授权码已过期');
      if (typeof secret !== 'string' || digest(secret) !== c.digest)
        return reject('forbidden', '授权码校验不通过');
      c.used = true;
      stats.redeemCount++;
      return { ok: true, redeemed: true, purpose: c.purpose };
    },
  };
}

// ---- 配置：revision CAS + writable + cfgSet/cfgRange 同键复核 ----
// FD264 revision / 265 writable / 266 investmentAssistant /
// 267 cfgSet / 268 cfgRange。内键形状为提议契约，待主工程确认。
export function createConfigStore(initial = {}) {
  let state = { revision: 0, writable: true,
    investmentAssistant: { enabled: false },
    cfgSet: { maxPosPct: 20 }, cfgRange: { maxPosPct: { min: 0, max: 100 } },
    ...copy(initial) };
  const stats = { applyCount: 0, conflictCount: 0 };
  const validate = (next) => {
    if (typeof next.writable !== 'boolean') return 'writable 须布尔';
    if (!isObj(next.investmentAssistant)
        || typeof next.investmentAssistant.enabled !== 'boolean')
      return 'investmentAssistant.enabled 须布尔（提议内键）';
    if (!isObj(next.cfgSet) || !isObj(next.cfgRange))
      return 'cfgSet/cfgRange 须对象';
    for (const [k, v] of Object.entries(next.cfgSet)) {
      const r = next.cfgRange[k];
      if (!isObj(r) || !Number.isFinite(r.min)
          || !Number.isFinite(r.max) || r.min > r.max)
        return `cfgRange.${k} 缺失/倒置，拒绝`;
      if (!Number.isFinite(v) || v < r.min || v > r.max)
        return `cfgSet.${k} 超出 cfgRange，拒绝不落库`;
    }
    for (const k of Object.keys(next.cfgRange))
      if (!(k in next.cfgSet)) return `cfgRange.${k} 无对应 cfgSet`;
    return null;
  };
  return {
    stats,
    readback() { return copy(state); },
    write(body, actor) {
      if (!validActor(actor))
        return reject('invalid', 'actor 缺失，fail-closed');
      const b = snapshotBody(body, ['revision', 'writable',
        'investmentAssistant', 'cfgSet', 'cfgRange']);
      if (!b || !Number.isInteger(b.revision))
        return reject('invalid', '正文非法/未知字段，未落库');
      if (state.writable !== true)
        return reject('forbidden', '配置当前不可写（writable=false）');
      if (b.revision !== state.revision) {
        stats.conflictCount++;
        return reject('conflict',
          `revision 冲突（提交 ${b.revision}≠当前 ${state.revision}），停手回读`);
      }
      const next = { ...copy(state), ...b,
        revision: state.revision + 1 };
      const err = validate(next);
      if (err) return reject('invalid', err);
      state = next;
      stats.applyCount++;
      return copy(state);
    },
  };
}

// ---- 单条隔离场景（白名单，role 门同 hub 口径）----
export const P3A58_SCENARIOS = Object.freeze(['ok', 'replay',
  'conflict', 'cross-actor', 'sealed-mutate', 'expired',
  'stale-revision', 'out-of-range', 'readonly', 'wrong-owner']);
let seq = 0;
const uniqKey = (id) => `p3a58-${id.toLowerCase()}-${++seq}`;
export function runSensitive15Isolated(id, scenario = 'ok', opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return { ...base(id), scenario, ok: false,
    state: 'rejected', role: gate.role, reason: gate.reason, calls: 0 };
  if (!P3A58_SENSITIVE15_IDS.includes(id))
    return { ...base(id), scenario, ok: false,
      state: 'not-sensitive15', calls: 0 };
  if (!P3A58_SCENARIOS.includes(scenario))
    return { ...base(id), scenario:
      typeof scenario === 'string' ? scenario : typeof scenario,
      ok: false, state: 'unsupported-scenario', calls: 0,
      reason: '不支持场景，零调用' };
  const finish = (ok, state, ack, extra = {}) => {
    const fieldValue = ack ? extractPath(ack, P3A58_FIELD[id]) : null;
    return { ...base(id), scenario, ok, state, calls: 0,
      fieldValue: copy(fieldValue ?? null), ack: ack ? copy(ack) : null,
      ...extra };
  };
  if (P3A58_RESEARCH_IDS.includes(id)) {
    const store = createResearchCaptureStore();
    const body = { FN078: { code: '600000' },
      FN082: { sector: '银行' },
      FN083: { sector: '银行', codes: ['600000', '601398'] },
      FN077: { workspaceId: 'ws-1', payload: { note: '复核' } } }[id];
    const keyValue = body[RESEARCH_SPEC[id].keyField];
    const ack = store.capture(id, body, uniqKey(id), 'u1');
    const back = store.readback(id, keyValue, 'u1');
    if (scenario === 'ok')
      return finish(ack.ok && back?.recordDigest === ack.recordDigest
        && extractPath(back, P3A58_FIELD[id]) === true,
        'isolated-ok', back, { stats: { ...store.stats } });
    if (scenario === 'replay') {
      const again = store.capture(id, body, uniqKey(id), 'u1');
      return finish(again.replayed === true
        && store.stats.applyCount === 1, 'replayed', again);
    }
    if (scenario === 'cross-actor')
      return finish(store.readback(id, keyValue, 'u2') === null,
        'cross-actor-isolated', back);
    if (scenario === 'sealed-mutate' || scenario === 'conflict') {
      const mutated = id === 'FN077'
        ? { workspaceId: 'ws-1', payload: { note: '篡改' } }
        : { ...body, note: '篡改' };
      const r = store.capture(id, mutated, uniqKey(id), 'u1');
      const still = store.readback(id, keyValue, 'u1');
      return finish(r.state === 'conflict'
        && still.recordDigest === ack.recordDigest,
        r.state, still, { reason: r.reason });
    }
    return finish(false, 'unsupported-for-tier', null);
  }
  if (P3A58_LOCK_IDS.includes(id)) {
    const store = createLockChangeStore('u1');
    const body = { currentLock: 'isolated-initial-lock',
      newLock: 'isolated-new-lock-1', purpose: 'rotate' };
    if (scenario === 'wrong-owner') {
      const r = store.change(body, uniqKey(id), 'u2');
      return finish(r.state === 'forbidden'
        && store.stats.applyCount === 0, r.state, null,
        { reason: r.reason });
    }
    const ack = store.change(body, uniqKey(id), 'u1');
    const back = store.readback('u1');
    // 字段证据：FD056 unchanged=false（真换锁）、余从 ack 绑定，
    // 明文新锁不得出现在 ack/readback 序列化中。
    const leak = JSON.stringify([ack, back])
      .includes('isolated-new-lock-1');
    if (scenario === 'ok')
      return finish(ack.ok && !leak && back.revision === ack.revision
        && extractPath(ack, P3A58_FIELD[id]) !== undefined,
        'isolated-ok', ack, { secretLeaked: leak });
    if (scenario === 'replay') {
      const k = uniqKey(id);
      const s2 = createLockChangeStore('u1');
      s2.change(body, k, 'u1');
      const again = s2.change(body, k, 'u1');
      return finish(again.replayed === true
        && s2.stats.applyCount === 1, 'replayed', again);
    }
    if (scenario === 'conflict') {
      const k = uniqKey(id);
      const s2 = createLockChangeStore('u1');
      s2.change(body, k, 'u1');
      const r = s2.change({ ...body, newLock: 'isolated-other-lock' },
        k, 'u1');
      return finish(r.state === 'conflict', r.state, null,
        { reason: r.reason });
    }
    return finish(false, 'unsupported-for-tier', null);
  }
  if (P3A58_AUTHCODE_IDS.includes(id)) {
    let nowMs = 1766100000000;
    const store = createAuthCodeStore(() => nowMs);
    const issued = store.issue(
      { purpose: 'login', expMin: 5, role: 'edit' }, 'u1');
    const { _isolatedSecret, ...ack } = issued;
    if (scenario === 'ok') {
      const redeemed = store.redeem(issued.codeId,
        _isolatedSecret, 'u1', 'login');
      const replay = store.redeem(issued.codeId,
        _isolatedSecret, 'u1', 'login');
      return finish(ack.ok && redeemed.ok
        && replay.state === 'conflict'
        && !JSON.stringify(ack).includes(_isolatedSecret),
        'isolated-ok', ack, { replayState: replay.state });
    }
    if (scenario === 'expired') {
      nowMs += 6 * 60000;
      const r = store.redeem(issued.codeId, _isolatedSecret,
        'u1', 'login');
      return finish(r.state === 'expired', r.state, ack);
    }
    if (scenario === 'cross-actor') {
      const r = store.redeem(issued.codeId, _isolatedSecret,
        'u2', 'login');
      return finish(r.state === 'forbidden', r.state, ack);
    }
    return finish(false, 'unsupported-for-tier', null);
  }
  // config 5
  const store = createConfigStore();
  const body = { revision: 0, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 30 },
    cfgRange: { maxPosPct: { min: 0, max: 100 } } };
  if (scenario === 'ok') {
    const ack = store.write(body, 'u1');
    const back = store.readback();
    return finish(ack.revision === 1
      && JSON.stringify(ack) === JSON.stringify(back)
      && extractPath(back, P3A58_FIELD[id]) !== undefined,
      'isolated-ok', back);
  }
  if (scenario === 'stale-revision' || scenario === 'conflict') {
    store.write(body, 'u1');
    const r = store.write(body, 'u1'); // 旧 revision 重提
    return finish(r.state === 'conflict'
      && store.readback().revision === 1, r.state, store.readback(),
      { reason: r.reason });
  }
  if (scenario === 'out-of-range') {
    const r = store.write({ ...body, cfgSet: { maxPosPct: 130 } },
      'u1');
    return finish(r.state === 'invalid'
      && store.readback().revision === 0, r.state, store.readback(),
      { reason: r.reason });
  }
  if (scenario === 'readonly') {
    const ro = createConfigStore({ writable: false });
    const r = ro.write(body, 'u1');
    return finish(r.state === 'forbidden', r.state, ro.readback(),
      { reason: r.reason });
  }
  return finish(false, 'unsupported-for-tier', null);
}

// ---- 外部 8：恒 pending，零调用，字段值 null 不冒充已绑/已发 ----
export function runP3a58ExternalGate(id, opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return { ...base(id), ok: false, state: 'rejected',
    role: gate.role, reason: gate.reason, calls: 0 };
  if (!P3A58_EXTERNAL8_IDS.includes(id))
    return { ...base(id), ok: false, state: 'not-external8', calls: 0 };
  return { ...base(id), ok: false, gateOk: true,
    state: 'pending-external-channel', calls: 0, fieldValue: null,
    reason: '标题成立依赖真实手机号/短信通道（E2），隔离干跑替代不了；'
      + '不用占位验证码/自报手机号冒充' };
}

// ---- 58 聚合：50 隔离闭环 + 8 外部 pending，分开报不混签收 ----
export async function runP3a58Isolated(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected',
    role: gate.role, reason: gate.reason, results: [],
    proof: 'isolated', countsAsReal: false, realPost: false };
  const pool = await runPool35ContractAll({ role: 'edit' });
  const sensitive = P3A58_SENSITIVE15_IDS.map((id) =>
    runSensitive15Isolated(id, 'ok', { role: 'edit' }));
  const external = P3A58_EXTERNAL8_IDS.map((id) =>
    runP3a58ExternalGate(id, { role: 'edit' }));
  const results = [...pool, ...sensitive, ...external];
  return { ok: pool.every((r) => r.ok)
      && sensitive.every((r) => r.ok)
      && external.every((r) => r.gateOk && !r.ok && r.calls === 0),
    total: 58, internal: 50, external: 8,
    poolOk: pool.filter((r) => r.ok).length,
    sensitiveOk: sensitive.filter((r) => r.ok).length,
    externalPending: external.length,
    proof: 'isolated', countsAsReal: false, realPost: false,
    writeState: 'pending-backend-contract',
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '58=pool35+sensitive15 隔离闭环 50 + 外部 8 pending；'
      + '隔离 ok 不计真实写/签收，契约待主工程确认',
    results };
}
export function p3a58Reconcile() {
  return { total: P3A58_IDS.length,
    unique: new Set(P3A58_IDS).size,
    pool: POOL35_IDS.length,
    sensitive15: P3A58_SENSITIVE15_IDS.length,
    external8: P3A58_EXTERNAL8_IDS.length,
    disjoint: P3A58_IDS.length === 58
      && new Set(P3A58_IDS).size === 58 };
}
import { payloadRejection } from './muse-wiring-state.mjs';
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
