// 任务F · P1-B82 真实执行层（2026-12-19，#1149 本地新建，未推送/
// 未合并/未部署/不签收）。
// 根因：82 项（research38 + research handler16 + 账本/路由28）此前
// 同步派发只判定/贴标（classified-isolated-contract），隔离状态机
// 虽已存在（research16 幂等回读、账本16 深闭环、权威/路由12 严格
// 契约、research38 样本管线），但无统一执行入口、无本地持久化，
// 重启即丢、回读无据，永远转不了完整。
// 本层只做执行与持久化，不重写业务判定：
//  1) 分组真源：research38=P1B82_RESEARCH_IDS、handler16=
//     RESEARCH16_IDS、ledgerRoute28=P1B_LEDGER_IDS(16)+
//     P1B_AUTHORITY_ROUTE_IDS(12)；三组互斥且并集恰 P1B82_IDS，
//     构造时自检，漂移即抛错暴露，不静默错派。
//  2) 执行委托现有模块：research38→ingestP1b82Samples（可信门槛
//     只认 ctx.trusted 宿主注入）、handler16→research16.post、
//     账本16→ledger.dispatch、权威/路由12→authority.dispatch。
//     权限/路由/幂等/乐观并发等判定全归委托层，本层不放宽。
//  3) 本地持久化：宿主注入 localStorage 式同步适配器
//     {getItem,setItem,removeItem}；每次成功执行追加一条日志
//     （脱敏载荷+可信 ctx 最小集+收据+哈希链）并落盘后才报成功。
//     未注入适配器时用内存适配器并明示 persistence:'memory-only'，
//     不冒充跨重启持久化。落盘失败→实例毒化 fail-closed，后续
//     派发全拒，须以存储重建实例，不报假成功。
//  4) 重启恢复：新建实例读日志、验哈希链、逐条重放委托层重建
//     状态并与日志收据核心字段比对；日志损坏/篡改/重放不一致
//     一律 fail-closed（status corrupt、派发/回读全拒），绝不
//     静默清空重来。ctx.nowMs/today 在派发时捕获并入日志，保证
//     预检令牌/结算日期等时点判定重放确定性。
//  5) 回读幂等：执行层幂等命名空间=账号×编号×键（覆盖委托层
//     无幂等的研究38/路由/读动作）；同键同载荷重放回原收据
//     replayed:true 不重复执行、不追加日志；同键异载荷冲突拒绝。
//     写类（research38/handler16/账本写/权威写/RT POST）强制
//     idempotencyKey；纯读可缺省（缺省则无重放保护并明示）。
//     拒绝/样本不足不占键、不入日志，修正后同键可重试。
//     readback 须同一所有者账号+E 权限，跨账号与不存在同报 not-found。
// wave13 账本面（C2d holdings/paper 16，2026-12-19）：只改账本段
// + snapshot 毒化/分歧最小守卫（与 12 路 handler 面同文件，共享段
// 改动仅此守卫，特此声明）：①账本委托收据此前被 payloadRejection
// 嵌套扫描误杀：FN032 巡检 result.status=incomplete（缺价/缺资金/
// 缺阈值如实呈现）误报 delegate-envelope-rejected 并丢弃 alerts/
// missingPrices，FN029/FN028 锁仓 result.holding.locked=true 同样
// 误杀（写已在委托层生效却报拒绝、不入日志，重启即丢且 revision
// 已推进）。现账本面信封判定只看顶层 ok/success/error，result 内
// 业务状态不误杀、原样入日志回读（巡检 ok 仍恒按
// status==='ok'，incomplete 不报正常）；
// ②同 storage 双实例（双标签页）后写覆盖先写、重启丢账：账本
// 派发前比对存储原文与本实例 lastRaw，分歧即毒化 fail-closed
// 拒绝覆盖，须以存储重建实例；③落盘失败毒化后 snapshot 此前仍
// ok:true 回显未落盘持仓，现毒化/分歧 snapshot 一律拒绝。
// handler/research 面同类分歧守卫不在本路范围，留 12 路/中央。
// countsAsReal 边界（如实）：本地持久化只证明「本地真执行+落盘+
// 回读一致」，不证明服务端记录、真实账户、真实全集样本或正式
// 入口，故 countsAsReal 恒 false、proof='local-persisted-isolated'、
// realPost:false、signoffDelta:0、acceptance 恒
// not-formally-accepted。转完整仍须真实回包+中央裁决（见
// docs/validation/fayo-rootcause-F-p1b82-20261219.md）。
import { P1B82_IDS, P1B82_RESEARCH_IDS, p1b82Contract,
  ingestP1b82Samples } from './muse-p1b82-isolation.mjs';
import { RESEARCH16_IDS, createResearch16Isolated }
  from './muse-p1b-research16-idem-readback.mjs';
import { P1B_LEDGER_IDS, createP1bLedgerIsolation }
  from './muse-p1b-ledger-isolation.mjs';
import { P1B_AUTHORITY_ROUTE_IDS, createAuthorityLedger }
  from './muse-p1b-authority-route-contract.mjs';
import { sha256Hex } from './muse-p3bc21-authority.mjs';
import { isolatedOwnerPermissions } from './muse-wiring-permissions.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const P1B82_HANDLER16_IDS = RESEARCH16_IDS;
export const P1B82_LEDGER_ROUTE28_IDS = Object.freeze(
  [...P1B_LEDGER_IDS, ...P1B_AUTHORITY_ROUTE_IDS]);
export const P1B82_GROUPS = Object.freeze({
  research38: P1B82_RESEARCH_IDS,
  handler16: P1B82_HANDLER16_IDS,
  ledgerRoute28: P1B82_LEDGER_ROUTE28_IDS });
const GROUP_OF = new Map();
for (const [group, ids] of Object.entries(P1B82_GROUPS))
  for (const id of ids) {
    if (GROUP_OF.has(id)) throw new Error(`p1b82-group-overlap:${id}`);
    GROUP_OF.set(id, group);
  }
if (GROUP_OF.size !== 82
  || P1B82_IDS.some(id => !GROUP_OF.has(id)))
  throw new Error('p1b82-group-partition-drift');
export const p1b82GroupOf = id => GROUP_OF.get(id) ?? null;

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  proof: 'local-persisted-isolated', realPost: false,
  formallyAcceptedNew: 0, signoffDelta: 0,
  acceptance: 'not-formally-accepted',
  externalRemainder: '服务端记录/真实回包/真实全集样本/正式入口集成/主工程签收' });
const SECRET_KEY = /pass(word)?|token|secret|credential|private|api[-_]?key/i;
const MAX_PAYLOAD_CANON = 1_000_000;

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
const fpOf = v => sha256Hex(canon(v));
// 日志载荷脱敏：密钥键与自报身份不落盘（previewToken 为本层批次
// 指纹非凭据，保留供 FN045 重放）。委托层先以原载荷判定（权威层
// 对自报字段是拒绝而非剥离），成功后才脱敏入日志，不弱化判定。
function sanitize(v) {
  if (Array.isArray(v)) return v.map(sanitize);
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k !== 'previewToken' && SECRET_KEY.test(k)) continue;
    if (['actor', 'permissions', 'accountId'].includes(k)) continue;
    Object.defineProperty(out, k, { value: sanitize(x),
      enumerable: true, writable: true, configurable: true });
  }
  return out;
}
// 收据核心比对：重放/回读/剥离清单等过程字段不参与。
const coreOf = r => {
  const c = clone(r) ?? {};
  for (const k of ['replayed', 'readback', 'strippedSelfReported',
    'executed']) delete c[k];
  return c;
};

// localStorage 式内存适配器（测试/无持久化宿主用，明示 memory-only）
export function createP1b82MemoryStorage() {
  const m = new Map();
  return { getItem: k => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); } };
}

export function createP1b82Execution(rawOpts = {}) {
  // batch92:null/非对象 opts 此前读 .storage 抛错，降为空配置
  // （内存适配器明示 memory-only，不冒充持久化）。
  const opts = isObj(rawOpts) ? rawOpts : {};
  const storage = opts.storage ?? null;
  const injected = storage && typeof storage.getItem === 'function'
    && typeof storage.setItem === 'function';
  if (storage && !injected)
    throw new Error('p1b82-storage-adapter-invalid');
  const store = injected ? storage : createP1b82MemoryStorage();
  // batch92:storageKey 超长/maxEntries 天文此前照单全收，日志
  // 内存与落盘体积无界；钳制在本地日志语义内。
  const storageKey = (str(opts.storageKey)?.slice(0, 128))
    ?? 'fayo-p1b82-execution-v1';
  const maxEntries = Number.isSafeInteger(opts.maxEntries)
    && opts.maxEntries > 0 ? Math.min(opts.maxEntries, 50000) : 5000;
  const persistence = injected ? 'injected-storage' : 'memory-only';

  const research16 = createResearch16Isolated();
  const ledger = createP1bLedgerIsolation();
  const authority = createAuthorityLedger();

  let journal = [];       // 已落盘日志条目
  let corrupt = null;     // 损坏原因（fail-closed）
  let poisoned = null;    // 落盘失败/账本分歧后毒化
  let lastRaw = null;     // 本实例最后确认的存储原文（分歧比对）
  const byKey = new Map();     // acct\0id\0key -> entry
  const byReceipt = new Map(); // executionReceiptId -> entry

  const reject = (id, error, extra = {}) => ({ id, ...BASE,
    ok: false, state: 'rejected', executed: false, persisted: false,
    persistence, error, ...extra });

  // 委托执行（不做持久化/幂等）：返回委托层原始结果。
  function delegate(id, req, ctx) {
    const group = GROUP_OF.get(id);
    if (group === 'research38')
      return ingestP1b82Samples(id, req.payload ?? {},
        isObj(ctx.trusted) ? ctx.trusted : {});
    if (group === 'handler16') return research16.post(id, req, ctx);
    if (P1B_LEDGER_IDS.includes(id)) return ledger.dispatch(id, req, ctx);
    return authority.dispatch(id, req, ctx);
  }
  const ACCEPTED = new Set(['executed-isolated', 'unchanged-isolated',
    'patrol-isolated', 'allowed-isolated', 'computed']);
  const okOf = r => r.state === 'computed'
    || r.state === 'executed-isolated'
    || r.state === 'unchanged-isolated'
    || r.state === 'allowed-isolated'
    || (r.state === 'patrol-isolated'
      && r.result?.status === 'ok');

  function indexEntry(entry) {
    byReceipt.set(entry.executionReceiptId, entry);
    if (entry.idempotencyKey)
      byKey.set(`${entry.accountId}\0${entry.id}\0${entry.idempotencyKey}`,
        entry);
  }
  function envelope(entry, extra = {}) {
    return { ...clone(entry.receipt), id: entry.id, group: entry.group,
      ...BASE, ok: okOf(entry.receipt), executed: true,
      persisted: true, persistence,
      executionReceiptId: entry.executionReceiptId,
      journalSeq: entry.seq, journalHash: entry.hash,
      idempotency: entry.idempotencyKey ? 'keyed' : 'not-supplied',
      ...extra };
  }

  // ---- 启动恢复：读日志→验链→重放→比对，任一失败 fail-closed ----
  (function restore() {
    let raw;
    try { raw = store.getItem(storageKey); }
    catch { corrupt = 'storage-read-failed'; return; }
    lastRaw = raw ?? null;
    if (raw === null || raw === undefined || raw === '') return;
    let doc;
    try { doc = JSON.parse(raw); } catch {
      corrupt = 'journal-not-json'; return; }
    if (!isObj(doc) || doc.version !== 1
      || !Array.isArray(doc.entries)) {
      corrupt = 'journal-shape-invalid'; return; }
    let prevHash = 'genesis';
    for (const [i, e] of doc.entries.entries()) {
      const { hash, ...rest } = e ?? {};
      if (!isObj(e) || e.seq !== i + 1 || e.prevHash !== prevHash
        || fpOf(rest) !== hash || !GROUP_OF.has(e.id)
        || e.group !== GROUP_OF.get(e.id)) {
        corrupt = `journal-chain-invalid:${i + 1}`; return; }
      const got = delegate(e.id, clone(e.req), clone(e.ctx));
      const matched = ACCEPTED.has(got.state)
        && canon(coreOf(got)) === canon(coreOf(e.receipt));
      if (!matched && !authority.matchesArchivedRead(e.id, e.req, e.ctx, e.receipt)) {
        corrupt = `journal-replay-mismatch:${e.seq}`; return; }
      prevHash = hash;
      journal.push(e); indexEntry(e);
    }
  })();

  function persist() {
    const raw = JSON.stringify({ version: 1, entries: journal });
    store.setItem(storageKey, raw);
    lastRaw = raw;
  }
  // wave13 账本面：存储原文与本实例不一致=另一实例已写（或外部
  // 改动/清空），本实例账本状态已过期，继续写会整表覆盖丢账。
  function journalDiverged() {
    try { return (store.getItem(storageKey) ?? null) !== lastRaw; }
    catch { return true; }
  }

  // dispatch(id, req, ctx)：req={method?,route?,action?,payload,
  // idempotencyKey?,expectedRevision?}，method/route/action 缺省
  // 按契约补齐（RT 方法决定权限字母，必须显式给出）；
  // ctx={accountId,permissions[],trusted?,nowMs?,today?} 可信注入。
  function dispatch(id, req = {}, ctx = {}) {
    const group = GROUP_OF.get(id);
    if (!group) return { id, ...BASE, ok: false,
      state: 'out-of-scope', executed: false, persisted: false,
      persistence, error: 'not-in-p1b82-82' };
    if (corrupt) return reject(id, 'execution-journal-corrupt',
      { corruptReason: corrupt });
    if (poisoned) return reject(id,
      'persistence-failed-instance-poisoned',
      { reason: '落盘失败后实例已毒化，须以存储重建实例' });
    // wave13 账本面：账本写/巡检前查分歧，过期实例拒绝覆盖
    // 另一实例已落盘的账（幂等重放同样拒绝，状态已过期）。
    if (P1B_LEDGER_IDS.includes(id) && journalDiverged()) {
      poisoned = 'journal-diverged-external-write';
      return reject(id, 'execution-journal-diverged',
        { reason: '存储已被另一实例写入，本实例账本已过期，须以存储重建实例' });
    }
    if (!isObj(req)) req = {};
    if (!isObj(ctx)) ctx = {};
    if (!str(ctx.accountId))
      return reject(id, 'account-context-missing');
    const perms = isolatedOwnerPermissions(ctx);
    // Gate all groups before even looking up a prior receipt. A replay
    // cannot substitute the previous caller's authorization for this one.
    if (!perms.includes('E'))
      return reject(id, 'permission-denied', { requiredLetter: 'E' });
    const contract = p1b82Contract(id);
    const isRoute = contract?.group === 'route';
    if (isRoute && !str(req.method))
      return reject(id, 'method-required-for-route-contract');
    const method = str(req.method) ?? contract?.method ?? 'POST';
    if (isRoute && contract.methods[method] === 'M' && !perms.includes('M'))
      return reject(id, 'permission-denied', { requiredLetter: 'M' });
    const route = str(req.route) ?? contract?.route ?? null;
    const action = str(req.action) ?? contract?.action;
    const payload = req.payload ?? {};
    if (!isObj(payload) && group !== 'research38')
      return reject(id, 'payload-not-object');
    // 写类强制幂等键；纯读（V 动作/RT GET/FN032 巡检）可缺省。
    const readOnly = method === 'GET' || id === 'FN032'
      || contract?.letter === 'V';
    const key = str(req.idempotencyKey);
    if (!readOnly && !key)
      return reject(id, 'idempotency-key-required');
    if (key && key.length > 128)
      return reject(id, 'idempotency-key-too-long');
    let cleanPayload;
    try { cleanPayload = sanitize(clone(payload)); }
    catch { return reject(id, 'payload-not-json'); }
    if (canon(cleanPayload).length > MAX_PAYLOAD_CANON)
      return reject(id, 'payload-too-large');
    // 指纹不含 expectedRevision：同键同载荷重试（哪怕 revision
    // 已推进）应重放原收据，与账本/research16 幂等口径一致。
    const payloadFp = fpOf({ id, method, route, action,
      payload: cleanPayload });
    if (key) {
      const prior = byKey.get(`${ctx.accountId}\0${id}\0${key}`);
      if (prior) {
        if (prior.payloadFingerprint !== payloadFp)
          return reject(id, 'idempotency-key-conflict');
        return envelope(prior, { replayed: true, executed: false });
      }
    }
    if (journal.length >= maxEntries)
      return reject(id, 'execution-journal-full',
        { maxEntries, reason: '日志满拒绝新执行不淘汰旧键（淘汰即破坏幂等）' });
    // 时点捕获入日志，保证重放确定性（预检令牌/结算日期）。
    const nowMs = fin(ctx.nowMs) ? ctx.nowMs : Date.now();
    const today = str(ctx.today)
      ?? new Date(nowMs).toISOString().slice(0, 10);
    const trusted = isObj(ctx.trusted) ? clone(ctx.trusted) : undefined;
    const ctxMin = { accountId: ctx.accountId, permissions: [...perms],
      nowMs, today, ...(trusted ? { trusted } : {}) };
    const fullReq = { method, route,
      ...(action ? { action } : {}), payload,
      ...(key ? { idempotencyKey: key } : {}),
      ...(req.expectedRevision !== undefined
        ? { expectedRevision: req.expectedRevision } : {}) };
    const got = delegate(id, fullReq, ctxMin);
    // 判定真源：委托结果信封被拒绝/锁定（ok:false/status 错误等）
    // 即使 state 在接受集，也不入日志、不报执行成功。
    // wave13 账本面：委托收据信封只看顶层 ok/success/error；
    // result 内 locked=true/status=incomplete 等业务状态不是
    // 信封拒绝，嵌套扫描会误杀已生效的账本写（见文件头）。
    const gotRejection = P1B_LEDGER_IDS.includes(id)
      ? payloadRejection({ ok: got.ok, success: got.success,
          error: got.error })
      : payloadRejection(got);
    if (gotRejection && ACCEPTED.has(got.state))
      return reject(id, `delegate-envelope-rejected:${gotRejection}`,
        { delegateState: got.state });
    if (!ACCEPTED.has(got.state)) {
      // 拒绝/样本不足：不入日志、不占键，如实透传委托层结果。
      return { ...clone(got), id, group, ...BASE, ok: false,
        executed: false, persisted: false, persistence };
    }
    const seq = journal.length + 1;
    const entry = { seq, id, group, accountId: ctx.accountId,
      idempotencyKey: key, payloadFingerprint: payloadFp,
      req: { method, route, ...(action ? { action } : {}),
        payload: cleanPayload,
        ...(key ? { idempotencyKey: key } : {}),
        ...(req.expectedRevision !== undefined
          ? { expectedRevision: req.expectedRevision } : {}) },
      ctx: ctxMin, receipt: clone(got),
      executionReceiptId: fpOf({ acct: ctx.accountId, id, seq,
        payloadFp }),
      prevHash: journal.length
        ? journal[journal.length - 1].hash : 'genesis' };
    entry.hash = fpOf(entry);
    journal.push(entry);
    try { persist(); }
    catch {
      journal.pop();
      poisoned = 'storage-write-failed';
      return reject(id, 'persistence-write-failed', {
        executedLocally: true,
        reason: '委托层已执行但落盘失败，不报成功；实例毒化，须以存储重建' });
    }
    indexEntry(entry);
    return envelope(entry, { replayed: false });
  }

  // 回读：同一所有者账号+E，验据存在于日志；跨账号/不存在同报。
  function readback(executionReceiptId, ctx = {}) {
    if (corrupt) return reject(null, 'execution-journal-corrupt',
      { corruptReason: corrupt });
    if (!isObj(ctx)) ctx = {};
    const perms = isolatedOwnerPermissions(ctx);
    if (!perms.includes('E'))
      return reject(null, 'permission-denied',
        { requiredLetter: 'E' });
    if (!str(ctx.accountId))
      return reject(null, 'account-context-missing');
    const entry = byReceipt.get(executionReceiptId);
    if (!entry || entry.accountId !== ctx.accountId)
      return reject(null, 'receipt-not-found');
    return envelope(entry, { readback: true, executed: false,
      replayed: false });
  }

  // 快照：委托层状态 + 日志计数（不回显载荷/幂等键原文）。
  function snapshot(ctx = {}) {
    if (corrupt) return reject(null, 'execution-journal-corrupt',
      { corruptReason: corrupt });
    // wave13 共享守卫：毒化实例的委托状态含未落盘变更、分歧
    // 实例状态已过期，快照拒绝回显，不冒充已持久化账面。
    if (poisoned) return reject(null,
      'persistence-failed-instance-poisoned',
      { reason: '实例已毒化，快照不回显未落盘/过期状态，须以存储重建' });
    if (journalDiverged()) return reject(null,
      'execution-journal-diverged',
      { reason: '存储已被另一实例写入，快照已过期，须以存储重建实例' });
    if (!isObj(ctx)) ctx = {};
    const perms = isolatedOwnerPermissions(ctx);
    if (!perms.includes('E'))
      return reject(null, 'permission-denied',
        { requiredLetter: 'E' });
    if (!str(ctx.accountId))
      return reject(null, 'account-context-missing');
    const mine = journal.filter(e => e.accountId === ctx.accountId);
    const byGroup = { research38: 0, handler16: 0, ledgerRoute28: 0 };
    for (const e of mine) byGroup[e.group]++;
    return { ...BASE, ok: true, state: 'snapshot-local-persisted',
      persistence, journalEntries: mine.length, byGroup,
      journalHead: journal.length
        ? journal[journal.length - 1].hash : null,
      ledger: ledger.snapshot(ctx),
      authority: authority.snapshot(ctx),
      research16: research16.snapshot(ctx) };
  }

  function status() {
    const byGroup = { research38: 0, handler16: 0, ledgerRoute28: 0 };
    for (const e of journal) byGroup[e.group]++;
    return { ...BASE, persistence, storageKey,
      state: corrupt ? 'corrupt' : poisoned ? 'poisoned' : 'ready',
      ...(corrupt ? { corruptReason: corrupt } : {}),
      journalEntries: journal.length, byGroup, maxEntries,
      groups: { research38: 38, handler16: 16, ledgerRoute28: 28 },
      total: 82 };
  }

  return { dispatch, readback, snapshot, status };
}
