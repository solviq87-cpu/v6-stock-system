// P3-A69 本地后端写执行（任务G，2026-12-19，#1149 本地源）。
// 根因：69 条（B5 19=lock4+query15、pool35、sensitive15）此前
// 同步派发只分类贴标，异步入口只跑每跑新建的隔离 mock/契约仓
// 展示，无持久本地后端状态、无隔离账号注册表与归属权限校验，
// 「执行→落状态→回读核对」不在同一后端实例上闭环。
// 本模块补本地后端：隔离账号注册表（宿主注入 ctx，账号须已
// 注册且 ctx.role 与注册角色一致，view/未注册/角色冒充零落库）、
// 每账号持久状态（待审批/设备/查询执行记录/pool 守卫仓/
// sensitive 四仓），execute 真改本地状态后立即 readback 并逐项
// 核对（lock 复用 verifyLockReadback、pool 复用守卫仓+
// verifyPool35Strict、sensitive 复用 p3a58 四仓、query 按
// QUERY_CASES 绑定核对实际本地状态而非 mock 常量期望）。
// 幂等：同账号同键同载荷重放原 ack 不重复 apply，同键异载荷
// conflict；跨账号回读 forbidden、串读恒拒。敏感值不回显：
// 改锁明文/授权码 secret 永不进 ack/readback/结果。
// 零真实 POST：本文件无 fetch/client/外链，全部内存本地执行；
// proof:'isolated'、countsAsReal:false、realPost:false、
// acceptance:'not-formally-accepted'、signoffDelta:0。本地闭环
// 可转完整仅指隔离层执行完整，真实后端契约/正式签收仍待主工程。
// wave07 B5 19 逐条复核补：query15 正文必填/类型严格校验
// （此前 FN093 factorIds 非数组抛 TypeError、缺 code/modelId
// 仍 ok 造值）、隔离种子未知代码/模型 not-found、pending 空
// 时行字段 missing，均零落库可同键重试；FD064/065 allow:false
// 不再 approved:true，已处理反结论 conflict；pending-list
// 独立回读现取当前状态而非执行时快照冒充现值。
import { P3A77_GROUPS, QUERY_CASES, POOL_CASES, SENSITIVE_ROUTES,
  extractPath } from './muse-p3a-write-closeout.mjs';
import { verifyLockReadback, payloadFingerprint }
  from './muse-p3a77-write-loop.mjs';
import { createPool35GuardedStore, verifyPool35Strict }
  from './muse-p3a50-task11-pool35.mjs';
import { P3A58_SENSITIVE15_IDS, P3A58_FIELD,
  createResearchCaptureStore, createLockChangeStore,
  createAuthCodeStore, createConfigStore }
  from './muse-p3a58-sensitive-isolated.mjs';
import { P3A69_IDS, p3a69Group } from './muse-p3a69-entry-display.mjs';
import { checkP3aClaims, ownClaimValue } from './muse-p3a-role-gate.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { isValidIdempotencyKey } from './muse-wiring-envelope.mjs';

export const P3A69_LOCAL_IDS = P3A69_IDS;
export const P3A69_LOCAL_WIRING = Object.freeze({
  total: 69, wired19: 19, pool35: 35, sensitive15: 15,
  execution: 'local-backend', proof: 'isolated',
  countsAsReal: false, realPost: false,
  acceptance: 'not-formally-accepted', signoffDelta: 0,
  convertibleToComplete: 'isolated-layer-only',
});
const LOCK_IDS = P3A77_GROUPS.lockDryRun;
const QUERY_IDS = P3A77_GROUPS.queryRead;
const POOL_IDS = P3A77_GROUPS.poolResponse;
const ROUTE = {};
for (const id of LOCK_IDS) ROUTE[id] = {
  FD064: '/api/lock/pending-approve',
  FD065: '/api/lock/pending-approve',
  FD085: '/api/lock/devices', FD086: '/api/lock/revoke' }[id];
for (const id of QUERY_IDS) ROUTE[id] = QUERY_CASES[id].route;
for (const id of POOL_IDS) ROUTE[id] = POOL_CASES[id].route;
for (const id of P3A58_SENSITIVE15_IDS) ROUTE[id] = SENSITIVE_ROUTES[id];
const FIELD = { FD064: 'approved', FD065: 'name',
  FD085: 'prunedIds', FD086: 'removed' };
for (const id of QUERY_IDS) FIELD[id] = QUERY_CASES[id].field;
for (const id of POOL_IDS) FIELD[id] = POOL_CASES[id].field;
for (const id of P3A58_SENSITIVE15_IDS) FIELD[id] = P3A58_FIELD[id];

const copy = (v) => JSON.parse(JSON.stringify(v));
const isPlain = (v) => !!v && typeof v === 'object'
  && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype
    || Object.getPrototypeOf(v) === null);
const validAccountId = (a) => typeof a === 'string'
  && a.length <= 128 && /^[^\s\u0000-\u001f\u007f]+$/.test(a);
// 正文单遍纯数据快照：访问器/循环/非普通对象一律 null，校验与
// 落库同一份快照，不产生二次读分叉。
function snapshotPlain(v, depth = 0, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean')
    return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'object' || depth > 20 || seen.has(v)) return null;
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, i);
        if (!d || !('value' in d)) return null;
        const item = snapshotPlain(d.value, depth + 1, seen);
        if (item === null && d.value !== null) return null;
        out.push(item);
      }
      return out;
    }
    if (!isPlain(v)) return null;
    const out = {};
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string') return null;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return null;
      const item = snapshotPlain(d.value, depth + 1, seen);
      if (item === null && d.value !== null) return null;
      out[k] = item;
    }
    return out;
  } finally { seen.delete(v); }
}
const base = (id) => ({ id, tier: p3a69Group(id)?.tier ?? null,
  group: p3a69Group(id)?.group ?? null, route: ROUTE[id] ?? null,
  field: FIELD[id] ?? null, execution: 'local-backend',
  proof: 'isolated', countsAsReal: false, realPost: false,
  acceptance: 'not-formally-accepted', signoffDelta: 0 });
const fail = (id, state, reason, extra = {}) => ({ ...base(id),
  ok: false, state, reason, applyCount: 0, replayed: false,
  writeState: 'not-executed', ...extra });

// 每账号持久本地状态（隔离种子，非真实数据）。
function freshAccountState(accountId, now) {
  return {
    pending: [
      { req: 'r1', name: 'dev-a', ts: 1766100000000 },
      { req: 'r2', name: 'dev-b', ts: 1766100060000 },
      { req: 'r3', name: 'dev-c', ts: 1766100120000 }],
    recent: [{ req: 'r0' }],
    approved: new Map(),
    devices: [{ id: 'd1', retired: false },
      { id: 'd-old', retired: true }, { id: 'd2', retired: false }],
    queryLog: new Map(), execSeq: 0,
    pool: createPool35GuardedStore(),
    research: createResearchCaptureStore(),
    lockChange: createLockChangeStore(accountId),
    currentLockSeed: 'isolated-initial-lock', lockSeq: 0,
    authCode: createAuthCodeStore(now),
    config: createConfigStore(),
    ledger: new Map(), // key -> {id, fp, result}
    lastResult: new Map(), // id -> {ack, readback, body, key}
    applyTotal: 0,
  };
}

/**
 * 本地后端工厂。accounts: [{accountId, role:'edit'|'view'}]
 * 宿主注册隔离账号；ctx 由宿主注入（服务端会话口径），正文
 * 自报 accountId/role/id 一律拒绝，不认载荷身份。
 * execute(id, body?, ctx, opts?) / readback(id, ctx, opts?) /
 * summary(ctx) / stats()。body 缺省用各条隔离种子正文。
 */
export function createP3a69LocalBackend(opts = {}) {
  const accountsOpt = ownClaimValue(opts, 'accounts');
  const nowOpt = ownClaimValue(opts, 'now');
  if (accountsOpt.accessor || nowOpt.accessor
      || (nowOpt.present && typeof nowOpt.value !== 'function'))
    throw new TypeError('p3a69 local backend opts 非法');
  const now = nowOpt.present ? nowOpt.value : () => Date.now();
  const accounts = accountsOpt.present ? accountsOpt.value : [
    { accountId: 'isolated-owner', role: 'edit' },
    { accountId: 'isolated-viewer', role: 'view' }];
  if (!Array.isArray(accounts) || !accounts.length)
    throw new TypeError('accounts 须为非空数组');
  const registry = new Map();
  for (const a of accounts) {
    const snap = snapshotPlain(a);
    if (!snap || !validAccountId(snap.accountId)
        || !['edit', 'view'].includes(snap.role)
        || registry.has(snap.accountId))
      throw new TypeError('隔离账号注册非法/重复');
    registry.set(snap.accountId, Object.freeze({
      accountId: snap.accountId, role: snap.role,
      state: freshAccountState(snap.accountId, now) }));
  }
  // 权限校验：ctx 只经描述符读；账号须注册、ctx.role 须与注册
  // 角色一致（冒充 edit 拒）；write 另须 edit。
  function authorize(ctx, write) {
    if (!isPlain(ctx)) return { reason: 'ctx 缺失/非法，零执行' };
    const acc = ownClaimValue(ctx, 'accountId');
    const role = ownClaimValue(ctx, 'role');
    if (acc.accessor || role.accessor)
      return { reason: 'ctx 访问器声明拒绝' };
    const reg = validAccountId(acc.value)
      ? registry.get(acc.value) : null;
    if (!reg) return { reason: '隔离账号未注册，零执行' };
    if (role.value !== reg.role)
      return { reason: 'ctx.role 与注册角色不一致（冒充拒绝）' };
    if (write && reg.role !== 'edit')
      return { reason: 'view 账号只读，写执行拒绝零落库' };
    return { reg };
  }
  const defaultBody = (id, st) => {
    if (id === 'FD064') return { req: 'r1', allow: true };
    if (id === 'FD065') return { req: 'r2', allow: true };
    if (id === 'FD085') return { action: 'prune' };
    if (id === 'FD086') return { id: 'd1' };
    if (QUERY_IDS.includes(id)) return copy(QUERY_CASES[id].body);
    if (POOL_IDS.includes(id)) return { tradeDay: '20261219' };
    const research = { FN078: { code: '600000' },
      FN082: { sector: '银行' },
      FN083: { sector: '银行', codes: ['600000', '601398'] },
      FN077: { workspaceId: 'ws-1', payload: { note: '复核' } } };
    if (research[id]) return research[id];
    if (['FD054', 'FD055', 'FD056', 'FD058'].includes(id))
      return { currentLock: st.currentLockSeed,
        newLock: `isolated-new-lock-${st.lockSeq + 1}`,
        purpose: 'rotate' };
    if (id === 'FD088' || id === 'FD089')
      return { purpose: 'login', expMin: 5, role: 'edit' };
    return { revision: st.config.readback().revision,
      writable: true, investmentAssistant: { enabled: true },
      cfgSet: { maxPosPct: 30 },
      cfgRange: { maxPosPct: { min: 0, max: 100 } } };
  };
  // ---- lock4：真改 pending/devices，ack 带 caseId 绑定 ----
  function execLock(id, body, st) {
    if (id === 'FD064' || id === 'FD065') {
      if (typeof body.req !== 'string' || !body.req.trim()
          || typeof body.allow !== 'boolean'
          || Object.keys(body).some((k) => !['req', 'allow'].includes(k)))
        return fail(id, 'invalid', '正文须 {req,allow}，未知字段拒绝');
      const prior = st.approved.get(body.req);
      if (prior && prior.allow !== body.allow)
        return fail(id, 'conflict',
          '该 req 本账号已处理且结论不同，拒绝改判零落库');
      if (prior)
        return { ack: { ok: true, caseId: id, req: body.req,
          allow: body.allow, approved: body.allow,
          name: prior.name }, applied: false };
      const idx = st.pending.findIndex((x) => x.req === body.req);
      if (idx < 0) return fail(id, 'not-found',
        '待审批 req 不存在于本账号，零落库');
      const [item] = st.pending.splice(idx, 1);
      st.approved.set(body.req, { allow: body.allow, name: item.name });
      st.recent.unshift({ req: body.req });
      return { ack: { ok: true, caseId: id, req: body.req,
        allow: body.allow, approved: body.allow, name: item.name },
        applied: true };
    }
    if (id === 'FD085') {
      if (body.action !== 'prune'
          || Object.keys(body).some((k) => k !== 'action'))
        return fail(id, 'invalid', '正文须 {action:prune}');
      const pruned = st.devices.filter((d) => d.retired)
        .map((d) => d.id);
      st.devices = st.devices.filter((d) => !d.retired);
      return { ack: { ok: true, caseId: id, prunedIds: pruned,
        prunedCount: pruned.length,
        remainingCount: st.devices.length, removed: pruned.length > 0 },
        applied: pruned.length > 0 };
    }
    if (typeof body.id !== 'string' || !body.id.trim()
        || Object.keys(body).some((k) => k !== 'id'))
      return fail(id, 'invalid', '正文须 {id}');
    const idx = st.devices.findIndex((d) => d.id === body.id);
    if (idx < 0) return fail(id, 'not-found',
      '设备 id 不存在于本账号，零落库');
    st.devices.splice(idx, 1);
    return { ack: { ok: true, caseId: id, id: body.id,
      removed: true }, applied: true };
  }
  // lock 回读不带 stats.pending 碰撞叶（真实形态待主工程契约，
  // 见 p3a19 碰撞登记）；pending 计数证据在 query15 本地回读。
  const lockReadback = (id, st) => (id === 'FD064' || id === 'FD065')
    ? { ok: true, list: copy(st.pending), recent: copy(st.recent) }
    : { ok: true, items: copy(st.devices) };
  // ---- query15：对本地状态执行查询/计算并登记执行记录 ----
  // 正文必填/类型严格校验（wave07）：缺字段/错类型/未知种子
  // 一律 fail-closed 零登记，不抛错、不造值冒充 ok。
  const pendingResp = (st) => ({ ok: true, list: copy(st.pending),
    stats: { pending: st.pending.length },
    recent: copy(st.recent) });
  function execQuery(id, body, st) {
    const c = QUERY_CASES[id];
    const allowed = Object.keys(c.body);
    if (Object.keys(body).some((k) => !allowed.includes(k))
        || allowed.some((k) => !(k in body)))
      return fail(id, 'invalid', '查询正文须与契约字段全等，缺失/未知拒绝');
    let resp;
    if (c.route === '/api/lock/pending-list') {
      if (['FD059', 'FD060', 'FD061'].includes(id)
          && !st.pending.length)
        return fail(id, 'missing',
          '本账号待审批为空，行字段缺失如实报，不填假行');
      resp = pendingResp(st);
    } else if (id === 'FN086' || id === 'FN087') {
      if (typeof body.code !== 'string'
          || !/^\d{6}$/.test(body.code))
        return fail(id, 'invalid', 'code 须为 6 位数字字符串');
      if (body.code !== '600000')
        return fail(id, 'not-found',
          '隔离种子无此代码上下文，缺失如实报不造板块/联动');
      resp = id === 'FN086'
        ? { ok: true, code: body.code,
            publicContext: { sector: '银行' } }
        : { ok: true, code: body.code,
            linkedIntelligence: [{ code: '601398' }] };
    } else if (['FD093', 'FD094', 'FD095'].includes(id))
      resp = { ok: true, result: { templates: [{ id: 't1' }] } };
    else if (id === 'FN093') {
      const dayOk = typeof body.day === 'string'
        && /^\d{4}-\d{2}-\d{2}$/.test(body.day)
        && !Number.isNaN(Date.parse(`${body.day}T00:00:00Z`))
        && new Date(`${body.day}T00:00:00Z`).toISOString()
          .slice(0, 10) === body.day;
      if (!Array.isArray(body.factorIds) || !body.factorIds.length
          || body.factorIds.length > 64
          || body.factorIds.some((f) => typeof f !== 'string'
            || !f.trim())
          || new Set(body.factorIds).size !== body.factorIds.length
          || !dayOk)
        return fail(id, 'invalid',
          'factorIds 须非空唯一字符串数组、day 须真实日期');
      resp = { ok: true, day: body.day,
        factors: body.factorIds.map((f) => ({ id: f, value: 0.5 })) };
    } else if (id === 'FN108')
      resp = { ok: true, scannedFiles: 8, totalFiles: 10 };
    else if (id === 'FN101') {
      if (typeof body.modelId !== 'string' || !body.modelId.trim())
        return fail(id, 'invalid', 'modelId 须为非空字符串');
      if (body.modelId !== 'm1')
        return fail(id, 'not-found',
          '隔离种子无此模型，probe 结果缺失如实报不造 probeOk');
      resp = { ok: true, modelId: body.modelId, probeOk: true };
    } else resp = { ok: true, scannedEntries: 3, totalEntries: 5 };
    st.queryLog.set(id, { body: copy(body), resp: copy(resp),
      execSeq: ++st.execSeq });
    return { ack: resp, applied: true };
  }
  function verifyQuery(id, body, resp) {
    const c = QUERY_CASES[id];
    const fieldValue = extractPath(resp, c.field);
    const chk = c.check ? c.check(resp, body) : true;
    const ok = resp?.ok === true && !payloadRejection(resp)
      && fieldValue !== undefined && chk === true;
    return { ok, fieldValue: copy(fieldValue ?? null),
      checked: ok ? `${c.field} 本地状态绑定成立`
        : String(chk === true ? '字段缺失/信封拒绝' : chk) };
  }
  // ---- sensitive15：复用 p3a58 四仓（每账号持久实例）----
  function execSensitive(id, body, key, accountId, st) {
    if (['FN078', 'FN082', 'FN083', 'FN077'].includes(id)) {
      const ack = st.research.capture(id, body, key, accountId);
      if (!ack.ok) return fail(id, ack.state, ack.reason);
      const keyField = { FN078: 'code', FN082: 'sector',
        FN083: 'sector', FN077: 'workspaceId' }[id];
      const back = st.research.readback(id, body[keyField], accountId);
      return { ack, readback: back,
        applied: ack.replayed !== true,
        verification: { ok: !!back
          && back.recordDigest === ack.recordDigest
          && extractPath(back, FIELD[id]) === true,
          checked: '采集回读 digest 绑定' } };
    }
    if (['FD054', 'FD055', 'FD056', 'FD058'].includes(id)) {
      const ack = st.lockChange.change(body, key, accountId);
      if (!ack.ok) return fail(id, ack.state, ack.reason);
      if (ack.replayed !== true) {
        st.currentLockSeed = body.newLock; st.lockSeq++;
      }
      const back = st.lockChange.readback(accountId);
      const leak = JSON.stringify([ack, back])
        .includes(body.newLock ?? '\0');
      return { ack, readback: back,
        applied: ack.replayed !== true,
        verification: { ok: !!back && back.revision === ack.revision
          && !leak, checked: '改锁回读 revision 绑定且明文不回显' } };
    }
    if (id === 'FD088' || id === 'FD089') {
      const issued = st.authCode.issue(body, accountId);
      if (!issued.ok) return fail(id, issued.state, issued.reason);
      const { _isolatedSecret, ...ack } = issued;
      const redeemed = st.authCode.redeem(issued.codeId,
        _isolatedSecret, accountId, body.purpose);
      const replay = st.authCode.redeem(issued.codeId,
        _isolatedSecret, accountId, body.purpose);
      const back = { ok: true, role: ack.role, expMin: ack.expMin,
        codeId: ack.codeId, redeemed: redeemed.ok === true };
      return { ack, readback: back, applied: true,
        verification: { ok: redeemed.ok === true
          && replay.state === 'conflict'
          && !JSON.stringify([ack, back]).includes(_isolatedSecret),
          checked: '授权码核销一次+重放拒绝+码值不回显' } };
    }
    const ack = st.config.write(body, accountId);
    if (!ack.ok && ack.state) return fail(id, ack.state, ack.reason);
    const back = st.config.readback();
    return { ack, readback: back, applied: true,
      verification: { ok: JSON.stringify(ack) === JSON.stringify(back)
        && extractPath(back, FIELD[id]) !== undefined,
        checked: '配置回读与 ack 全等（revision CAS）' } };
  }

  function execute(id, body, ctx, opts = {}) {
    const u = typeof id === 'string' ? id.trim().toUpperCase() : null;
    if (!u || !P3A69_IDS.includes(u))
      return fail(u, 'not-p3a69', '非 P3-A69 编号，零执行');
    const auth = authorize(ctx, true);
    if (!auth.reg) return fail(u, 'forbidden', auth.reason);
    const { accountId, role, state: st } = auth.reg;
    const keyOpt = ownClaimValue(opts ?? {}, 'idempotencyKey');
    if (keyOpt.accessor) return fail(u, 'invalid', '幂等键访问器拒绝');
    const key = keyOpt.present ? keyOpt.value
      : `p3a69-local-${u.toLowerCase()}-${accountId}`;
    if (!isValidIdempotencyKey(key))
      return fail(u, 'invalid', '幂等键缺失/格式非法，零落库');
    const prior = st.ledger.get(key);
    if (body === undefined && prior && prior.id === u)
      return { ...copy(prior.result), replayed: true, applyCount: 0 };
    const rawBody = body === undefined ? defaultBody(u, st) : body;
    // 正文身份声明守卫：自报 id/role 串项拒绝（authcode 正文
    // role=edit 为签发参数，与 ctx 一致时放行，仓内再核）。
    // FD086 正文 id 为设备 id（业务字段非编号声明），剔除后核余部。
    const claimBody = u === 'FD086' && isPlain(rawBody)
      ? Object.fromEntries(Object.entries(rawBody)
          .filter(([k]) => k !== 'id')) : rawBody;
    const claim = checkP3aClaims({ payload: claimBody,
      opts: { role: 'edit' }, id: u });
    if (!claim.ok) return fail(u, 'rejected', claim.reason);
    const snap = snapshotPlain(rawBody);
    if (!snap || !isPlain(snap))
      return fail(u, 'invalid', '正文须为纯数据普通对象');
    if (Object.keys(snap).some((k) => ['accountId', 'actor',
        'ownerAccountId'].includes(k)))
      return fail(u, 'rejected', '正文自报账号身份拒绝，只认宿主 ctx');
    const fp = payloadFingerprint(`${ROUTE[u]}#${u}`, snap);
    const seen = st.ledger.get(key);
    if (seen) {
      if (seen.fp !== fp || seen.id !== u)
        return fail(u, 'conflict',
          '同幂等键载荷/编号冲突，停手核对不换键绕过');
      return { ...copy(seen.result), replayed: true, applyCount: 0 };
    }
    let out;
    if (LOCK_IDS.includes(u)) {
      const r = execLock(u, snap, st);
      if (r.state) return r;
      const back = lockReadback(u, st);
      const v = verifyLockReadback(u, snap, r.ack, back);
      out = { ack: r.ack, readback: back, applied: r.applied,
        state: 'done', verification: v };
    } else if (QUERY_IDS.includes(u)) {
      const r = execQuery(u, snap, st);
      if (r.state) return r;
      const back = copy(st.queryLog.get(u).resp);
      out = { ack: r.ack, readback: back, applied: true,
        state: 'isolated-query-ok',
        verification: verifyQuery(u, snap, back) };
    } else if (POOL_IDS.includes(u)) {
      const ack = st.pool.post(ROUTE[u], snap, key, accountId);
      if (!ack.ok) return fail(u, ack.state ?? 'invalid',
        ack.reason ?? 'pool 本地执行拒绝');
      const back = st.pool.get(ROUTE[u], snap.tradeDay,
        accountId, key);
      const v = verifyPool35Strict(u, snap, ack, back);
      out = { ack, readback: back, applied: ack.replayed !== true,
        state: v.state, verification: v };
    } else {
      const r = execSensitive(u, snap, key, accountId, st);
      if (r.state && !r.ack) return r;
      out = { ...r, state: 'isolated-ok' };
    }
    // 信封层判定真源：业务叶（hasLock/unchanged 等）不误杀，
    // 逐项绑定由 verification 核（同 pool strict envOf 口径）。
    const envOf = (x) => { const env = {};
      if (x && typeof x === 'object')
        for (const k of ['ok', 'success', 'error'])
          if (k in x) env[k] = x[k];
      return env; };
    const ok = out.verification?.ok === true
      && !payloadRejection(envOf(out.ack))
      && !payloadRejection(envOf(out.readback));
    const result = { ...base(u), ok,
      state: ok ? out.state : 'readback-mismatch',
      writeState: 'local-isolated-executed',
      applyCount: out.applied ? 1 : 0, replayed: !out.applied,
      permission: { accountId, role, checked: true },
      ack: copy(out.ack), readback: copy(out.readback),
      fieldValue: copy(extractPath(out.readback, FIELD[u])
        ?? extractPath(out.ack, FIELD[u]) ?? null),
      verification: copy(out.verification) };
    if (out.applied) st.applyTotal++;
    st.ledger.set(key, { id: u, fp, result: copy(result) });
    st.lastResult.set(u, { ack: copy(out.ack),
      readback: copy(out.readback), body: snap, key });
    return copy(result);
  }

  function readback(id, ctx, opts = {}) {
    const u = typeof id === 'string' ? id.trim().toUpperCase() : null;
    if (!u || !P3A69_IDS.includes(u))
      return fail(u, 'not-p3a69', '非 P3-A69 编号');
    const auth = authorize(ctx, false);
    if (!auth.reg) return fail(u, 'forbidden', auth.reason);
    const ownerOpt = ownClaimValue(opts ?? {}, 'ownerAccountId');
    if (ownerOpt.accessor)
      return fail(u, 'invalid', 'owner 访问器拒绝');
    const owner = ownerOpt.present ? ownerOpt.value
      : auth.reg.accountId;
    if (owner !== auth.reg.accountId)
      return fail(u, 'forbidden', '跨账号回读拒绝（归属校验）');
    if (P3A58_SENSITIVE15_IDS.includes(u)
        && auth.reg.role !== 'edit')
      return fail(u, 'forbidden', 'sensitive15 回读须 edit 账号');
    const st = auth.reg.state;
    const last = st.lastResult.get(u);
    if (!last) return fail(u, 'readback-missing',
      '本账号尚无该条本地执行记录，不冒充空结果');
    // 回读现取本地状态再核，不只回放执行时快照。
    let back = last.readback;
    if (LOCK_IDS.includes(u)) back = lockReadback(u, st);
    else if (QUERY_IDS.includes(u)
        && QUERY_CASES[u].route === '/api/lock/pending-list')
      back = pendingResp(st); // 现取当前待审批，不回放旧快照冒充现值
    else if (QUERY_IDS.includes(u))
      back = copy(st.queryLog.get(u)?.resp ?? null);
    else if (POOL_IDS.includes(u))
      back = st.pool.get(ROUTE[u], last.body.tradeDay,
        auth.reg.accountId, last.key);
    else if (['FD264', 'FD265', 'FD266', 'FD267', 'FD268']
        .includes(u)) back = st.config.readback();
    else if (['FD054', 'FD055', 'FD056', 'FD058'].includes(u))
      back = st.lockChange.readback(auth.reg.accountId);
    if (!back) return fail(u, 'readback-missing', '本地回读缺失');
    // lock 后续条目会再改同一状态（如 FD086 撤销后 FD085 的
    // remainingCount 与现状态不等），独立回读核后置条件而非
    // ack 时刻快照全等；执行时刻已用 verifyLockReadback 全核。
    const lockPost = () => {
      if (payloadRejection(back)) return { ok: false,
        checked: '回读信封被判定真源拒绝' };
      if (u === 'FD064' || u === 'FD065')
        return { ok: !back.list.some((x) => x.req === last.body.req),
          checked: '已处理 req 回读仍缺席' };
      if (u === 'FD085')
        return { ok: last.ack.prunedIds.every((pid) =>
            !back.items.some((x) => x.id === pid)),
          checked: '已清理设备回读仍缺席' };
      return { ok: !back.items.some((x) => x.id === last.body.id),
        checked: '已撤销设备回读仍缺席' };
    };
    const v = LOCK_IDS.includes(u) ? lockPost()
      : QUERY_IDS.includes(u) ? verifyQuery(u, last.body, back)
      : POOL_IDS.includes(u)
        ? verifyPool35Strict(u, last.body, last.ack, back)
        : { ok: extractPath(back, FIELD[u]) !== undefined
              || extractPath(last.ack, FIELD[u]) !== undefined,
            checked: '敏感字段 ack/回读在场（unchanged/purpose 在 ack）' };
    return { ...base(u), ok: v.ok === true,
      state: v.ok ? 'readback-ok' : 'readback-mismatch',
      writeState: 'local-isolated-executed', applyCount: 0,
      replayed: false,
      permission: { accountId: auth.reg.accountId,
        role: auth.reg.role, checked: true },
      ack: copy(last.ack), readback: copy(back),
      fieldValue: copy(extractPath(back, FIELD[u])
        ?? extractPath(last.ack, FIELD[u]) ?? null),
      verification: copy(v) };
  }

  function summary(ctx) {
    const results = P3A69_IDS.map((id) => execute(id, undefined, ctx));
    const byTier = {}; const byState = {};
    for (const r of results) {
      byTier[r.tier] = (byTier[r.tier] ?? 0) + 1;
      byState[r.state] = (byState[r.state] ?? 0) + 1;
    }
    return { total: results.length, byTier, byState,
      okCount: results.filter((r) => r.ok).length,
      applyCount: results.reduce((s, r) => s + r.applyCount, 0),
      proof: 'isolated', countsAsReal: false, realPost: false,
      execution: 'local-backend',
      acceptance: 'not-formally-accepted', signoffDelta: 0,
      convertibleToComplete: 'isolated-layer-only', results };
  }
  function stats() {
    return Object.freeze(Object.fromEntries(
      [...registry.values()].map((r) => [r.accountId,
        Object.freeze({ role: r.role,
          applyTotal: r.state.applyTotal,
          ledgerSize: r.state.ledger.size,
          pool: r.state.pool.stats() })])));
  }
  return Object.freeze({ execute, readback, summary, stats,
    accountIds: Object.freeze([...registry.keys()]) });
}
