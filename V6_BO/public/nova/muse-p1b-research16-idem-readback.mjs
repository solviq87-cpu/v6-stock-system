// P1-B research 后台 handler 16：幂等 + 回读 + 隔离专层（#1149 本地
// 新建，未推送/未合并/未部署/不签收，零真实 POST——本文件无任何
// 网络调用，执行只委托 p1b82 隔离内存后端）。
// 编号真源：docs/validation/fayo-224-reclassify-20261219.md §P1-B
// 「research 后台 handler 16（复杂）」与 fayo-369 同组；路由/action
// 取 p1b82Contract，不另抄一份防漂移。本层在 p1b82 基础幂等之上
// 补 research16 专属契约（224 验收口径：隔离 POST→GET 回读一致、
// 重放不重复执行、错身份全拒、countsAsReal:false）：
//  1) POST 定性：逐 handler 标 compute/import/write；不论定性，
//     16 条统一要求幂等键（计算防重复跑、导入/写防重复落隔离账）。
//  2) 幂等键命名空间 = 账号 × handler：同键用于不同 handler 互不
//     冲突（内层键加 handler 前缀）；同账号同 handler 同键异载荷
//     一律 conflict 拒绝且不执行；同键同载荷重放返回原收据
//     （replayed:true, executed:false），revision 不增、不重跑。
//     校验失败/版本冲突不占键，修正后同键可重试。
//  3) 回读契约（#1149 隔离内定版，不声称真实后端已有此 GET）：
//     GET 同路由 + receiptId；须可信 ctx.accountId 且具本人 E
//     字母（补 p1b82 readback 无权限门的缺口）；跨账号与不存在
//     同报 receipt-not-found，不泄露存在性。
//  4) 收据防篡改：payload 指纹 + 逐账号序号 + 前收据哈希链 +
//     receiptHash；verifyReceipt 对出示收据复算并与账本比对，
//     POST 收据与 GET 回读核心字段逐项全等才算回读一致。
//  5) 隔离与有界：载荷自报 actor/permissions/accountId 与密钥类
//     字段剥离后才算指纹；非 JSON 值（NaN/undefined/函数/循环等）
//     拒绝，防指纹碰撞蒙混重放；账本满时拒绝新键而非淘汰旧键
//     （淘汰即破坏幂等），满时重放仍可用；返回一律深拷贝，
//     调用方改返回值/原载荷不污染账本。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0、
// acceptance 恒 not-formally-accepted；导入类只接收与校验（内层），
// 不冒充真实落库/真实回包；真实后端执行、正式入口、签收归外部。
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { isolatedOwnerPermissions } from './muse-wiring-permissions.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { p1b82Contract, createP1b82IsolatedBackend }
  from './muse-p1b82-isolation.mjs';

// 顺序与 224/369 文档清单一致。
export const RESEARCH16_IDS = Object.freeze([
  'FN095', 'FN096', 'FN099', 'FN103', 'FN104', 'FN106', 'FN109',
  'FN111', 'FN113', 'FN116', 'FN117', 'FN090', 'FN115', 'FN110',
  'FN114', 'FN107']);
// POST 定性：compute=只算不落业务状态（仅隔离收据）；
// import=导入接收与校验；write=更新隔离状态。
const NATURE = Object.freeze({
  FN095: 'compute', FN096: 'compute', FN099: 'write',
  FN103: 'import', FN104: 'import', FN106: 'compute',
  FN109: 'compute', FN111: 'import', FN113: 'compute',
  FN116: 'import', FN117: 'import', FN090: 'import',
  FN115: 'compute', FN110: 'write', FN114: 'compute',
  FN107: 'write' });
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  externalRemainder: '真实后端执行/真实回包/正式入口集成/主工程签收' });
const SECRET_KEY = /pass(word)?|token|secret|credential|private|api[-_]?key/i;
const MAX_PAYLOAD_CANON = 1_000_000;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
function hash53(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
    ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
    ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0))
    .toString(16).padStart(14, '0');
}
const fpOf = v => `${hash53(canon(v), 1)}-${hash53(canon(v), 2)}`;

// 非 JSON 值会让指纹碰撞（NaN 与 null 同形）或深拷贝变形，一律拒绝。
function jsonDomainError(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean')
    return null;
  if (typeof v === 'number')
    return Number.isFinite(v) ? null : 'payload-not-json';
  if (Array.isArray(v) || isObj(v)) {
    if (seen.has(v)) return 'payload-not-json';
    if (isObj(v) && Object.getPrototypeOf(v) !== Object.prototype
      && Object.getPrototypeOf(v) !== null) return 'payload-not-json';
    seen.add(v);
    for (const x of Array.isArray(v) ? v : Object.values(v)) {
      const e = jsonDomainError(x, seen);
      if (e) return e;
    }
    seen.delete(v);
    return null;
  }
  return 'payload-not-json';
}
function sanitize(v, stripped) {
  if (Array.isArray(v)) return v.map(x => sanitize(x, stripped));
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (SECRET_KEY.test(k)
      || ['actor', 'permissions', 'accountId'].includes(k)) {
      stripped.push(k); continue;
    }
    // __proto__ 等键用 defineProperty 落为普通自有属性，防污染原型。
    Object.defineProperty(out, k, { value: sanitize(x, stripped),
      enumerable: true, writable: true, configurable: true });
  }
  return out;
}

export function research16Contract(id) {
  if (!RESEARCH16_IDS.includes(id)) return null;
  const c = p1b82Contract(id);
  if (!c || c.group !== 'research') return null; // 与 p1b82 漂移即暴露
  return { id, method: 'POST', route: c.route, action: c.action,
    nature: NATURE[id], letter: c.letter,
    idempotencyKeyRequired: true,
    readback: { method: 'GET', route: c.route, key: 'receiptId',
      contractDefinedIn: '#1149-isolated' },
    ...BASE };
}

const CORE_KEYS = ['id', 'route', 'action', 'nature', 'revision', 'seq',
  'result', 'payloadFingerprint', 'idempotencyKeyFingerprint',
  'prevReceiptHash', 'receiptId'];
const coreOf = r => Object.fromEntries(
  CORE_KEYS.map(k => [k, clone(r?.[k])]));

export function createResearch16Isolated(opts = {}) {
  const maxReceipts = Number.isSafeInteger(opts.maxReceiptsPerAccount)
    && opts.maxReceiptsPerAccount > 0 ? opts.maxReceiptsPerAccount : 1000;
  const inner = createP1b82IsolatedBackend();
  const accounts = new Map(); // accountId -> {seq,headHash,byKey,byReceipt}
  const stateOf = acct => {
    if (!accounts.has(acct)) accounts.set(acct,
      { seq: 0, headHash: null, byKey: new Map(), byReceipt: new Map() });
    return accounts.get(acct);
  };
  const reject = (id, error, extra = {}) =>
    ({ id, ...BASE, state: 'rejected', executed: false, error, ...extra });

  // post(id, req, ctx)：req={method,route,payload,idempotencyKey,
  // expectedRevision?}；ctx={accountId,permissions[]} 可信注入。
  // 同步执行：单线程内查键→执行→记账原子完成，无并发重放窗口。
  function post(id, req = {}, ctx = {}) {
    const c = research16Contract(id);
    if (!c) return { id, ...BASE, state: 'out-of-scope', executed: false,
      error: 'not-in-research16' };
    if (req.method !== 'POST') return reject(id, 'method-not-allowed');
    if (req.route !== c.route) return reject(id, 'route-mismatch');
    if (!str(ctx.accountId)) return reject(id, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).includes('E'))
      return reject(id, 'permission-denied', { requiredLetter: 'E' });
    if (!str(req.idempotencyKey))
      return reject(id, 'idempotency-key-required');
    if (!isObj(req.payload)) return reject(id, 'payload-not-object');
    const env = {}; for (const k of ['ok', 'success', 'error']) if (k in req.payload) env[k] = req.payload[k];
    if (payloadRejection(env)) return reject(id, 'envelope-rejected-by-truth-source');
    const domainErr = jsonDomainError(req.payload);
    if (domainErr) return reject(id, domainErr);
    const stripped = [];
    const payload = sanitize(clone(req.payload), stripped);
    if (canon(payload).length > MAX_PAYLOAD_CANON)
      return reject(id, 'payload-too-large');
    const payloadFp = fpOf({ id, payload });
    const keyFp = fpOf(req.idempotencyKey);
    const st = stateOf(ctx.accountId);
    const ledgerKey = `${id}\0${req.idempotencyKey}`;
    const prior = st.byKey.get(ledgerKey);
    if (prior) {
      if (prior.payloadFingerprint !== payloadFp)
        return reject(id, 'idempotency-key-conflict');
      return { ...clone(prior.receipt), replayed: true, executed: false };
    }
    if (st.byReceipt.size >= maxReceipts)
      return reject(id, 'idempotency-ledger-full',
        { maxReceiptsPerAccount: maxReceipts });
    const got = inner.dispatch(id,
      { method: 'POST', route: c.route, action: c.action, payload,
        idempotencyKey: `${id}:${req.idempotencyKey}`,
        expectedRevision: req.expectedRevision },
      { accountId: ctx.accountId, permissions: isolatedOwnerPermissions(ctx) });
    if (got.state !== 'executed-isolated')
      return reject(id, got.error ?? 'execution-rejected',
        got.currentRevision !== undefined
          ? { currentRevision: got.currentRevision } : {});
    st.seq += 1;
    const core = { id, route: c.route, action: c.action,
      nature: c.nature, revision: got.revision, seq: st.seq,
      result: clone(got.result), payloadFingerprint: payloadFp,
      idempotencyKeyFingerprint: keyFp, prevReceiptHash: st.headHash,
      receiptId: fpOf({ acct: ctx.accountId, id, keyFp, payloadFp,
        seq: st.seq }) };
    const receipt = { ...core, ...BASE, state: 'executed-isolated',
      executed: true, replayed: false, receiptHash: fpOf(core),
      ...(stripped.length
        ? { strippedSelfReported: [...new Set(stripped)] } : {}) };
    st.headHash = receipt.receiptHash;
    const entry = { payloadFingerprint: payloadFp, receipt: clone(receipt) };
    st.byKey.set(ledgerKey, entry);
    st.byReceipt.set(receipt.receiptId, entry);
    return clone(receipt);
  }

  // readback(id, receiptId, req, ctx)：隔离 GET 回读契约。
  function readback(id, receiptId, req = {}, ctx = {}) {
    const c = research16Contract(id);
    if (!c) return { id, ...BASE, state: 'out-of-scope', executed: false,
      error: 'not-in-research16' };
    if (req.method !== 'GET') return reject(id, 'method-not-allowed');
    if (req.route !== c.route) return reject(id, 'route-mismatch');
    if (!str(ctx.accountId)) return reject(id, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).includes('E'))
      return reject(id, 'permission-denied', { requiredLetter: 'E' });
    const entry = accounts.get(ctx.accountId)?.byReceipt.get(receiptId);
    // 跨账号、串 handler、不存在同报，不泄露存在性。
    if (!entry || entry.receipt.id !== id)
      return reject(id, 'receipt-not-found');
    if (fpOf(coreOf(entry.receipt)) !== entry.receipt.receiptHash)
      return reject(id, 'receipt-integrity-failed');
    return { ...clone(entry.receipt), state: 'readback-isolated',
      readback: true, executed: false, replayed: false };
  }

  // 出示收据复核：哈希自洽 + 本账号账本同哈希同载荷指纹。
  function verifyReceipt(receipt, ctx = {}) {
    const id = receipt?.id ?? null;
    if (!isObj(receipt) || !str(ctx.accountId))
      return reject(id, 'receipt-or-account-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(id, 'permission-denied');
    if (fpOf(coreOf(receipt)) !== receipt.receiptHash)
      return reject(id, 'receipt-hash-mismatch');
    const entry = accounts.get(ctx.accountId)
      ?.byReceipt.get(receipt.receiptId);
    if (!entry || entry.receipt.receiptHash !== receipt.receiptHash
      || entry.payloadFingerprint !== receipt.payloadFingerprint)
      return reject(id, 'receipt-not-in-account-ledger');
    return { id, ...BASE, state: 'receipt-verified', executed: false,
      receiptId: receipt.receiptId, seq: receipt.seq };
  }

  // POST 收据与 GET 回读核心字段全等判定（状态/标志字段不参与）。
  function receiptsMatch(a, b) {
    return isObj(a) && isObj(b)
      && canon(coreOf(a)) === canon(coreOf(b))
      && a.receiptHash === b.receiptHash;
  }

  // 审计快照：只给计数/链头，不回显载荷、结果、幂等键原文。
  function snapshot(ctx = {}) {
    if (!str(ctx.accountId))
      return reject(null, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(null, 'permission-denied');
    const st = accounts.get(ctx.accountId);
    const byHandler = {};
    for (const e of st?.byReceipt.values() ?? [])
      byHandler[e.receipt.id] = (byHandler[e.receipt.id] ?? 0) + 1;
    return { ...BASE, state: 'snapshot-isolated',
      receiptCount: st?.byReceipt.size ?? 0, seq: st?.seq ?? 0,
      headReceiptHash: st?.headHash ?? null, byHandler,
      maxReceiptsPerAccount: maxReceipts };
  }

  return { post, readback, verifyReceipt, receiptsMatch, snapshot };
}
