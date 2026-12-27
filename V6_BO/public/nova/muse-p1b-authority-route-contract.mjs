// P1-B 权威账本 + 路由权限契约（任务8，2026-12-19，#1149 本地隔离
// 新建，未推送/未合并/未部署/不签收）。范围 12 条：
//   权威账本 FN040/FN042/FN043/FN044/FN045/FN046/FN097（7）
//   路由权限 RT041/RT042/RT011/RT065/RT071（5）
// 标题/路由/字母真源：muse-wiring-runtime C329_BINDINGS 逐条标题 +
// docs/validation/fayo-224-reclassify-20261219.md「账本写链+路由契约」
// （隔离/模拟账本内闭环、字母已明示、错路由/自报身份全拒、不操作
// 真实账户、模拟账本不冒充真实持仓、真实数据导入不做）。
//
// 与 muse-p1b82-isolation 的关系：那层是 82 条通用隔离（自报身份
// 剥离、expectedRevision 可选、结算可重复同日/负市值、FN097 任意
// rows、RT 无载荷契约且不查 accountId、FN046 可用载荷自报
// requiredKinds 凑齐备）。本层是这 12 条的专用严格契约，主工程
// 接线时以本层为准；不改旧文件，避免影响其余 70 条。
// 严格化要点（fail-closed，宁拒不放）：
//  1) 自报身份/权限/密钥字段一律拒绝（不剥离后放行）；未知载荷
//     字段一律拒绝（逐动作 schema），防夹带。
//  2) 写操作强制 idempotencyKey + expectedRevision（乐观并发），
//     同键同载荷重放回原收据不重复执行、异载荷冲突；revision
//     只在真实变更时 +1，预检/读不涨。
//  3) 结算：真实日历日、不晚于可信 today、同日重复拒绝（更正须
//     supersedes+reason 显式留痕）、市值非负、权益勾稽、positions
//     逐股汇总与市值勾稽；历史日期倒序插入拒绝。
//  4) 风险证据：预检令牌绑定 account+revision+证据指纹+过期时间，
//     单次消费；预检后账本被改（revision 变化）令牌失效；提交
//     证据须与预检逐字一致；requiredKinds 只增不减（防缩小分母
//     凑齐备）；FN046 只认账本内 requiredKinds，未建立恒未齐备。
//  5) FN097 历史研究账户：逐行 date/code6/qty/price + 逐日
//     cash/equity 勾稽 + 同日同股去重冲突拒绝；与权威结算/真实
//     持仓物理隔离存储，重复导入同指纹拒绝。
//  6) RT 五条：原字母仅用于契约比对。现行访问一律须 E，RT041
//     GET 另须 M。RT042 POST 仅限不改变状态的 ack/query。
//     accountId 可信 ctx 必备，逐路由载荷
//     校验（雷达 intent/代码、决策管线阶段顺序、东财宽度家数
//     勾稽且 source 不得冒充）。路由+方法不能唯一确定编号时
//     （如 POST /api/research/decision-pipeline 同属 RT065 与
//     FN114）resolveRouteContract 明示 ambiguous，不猜。
//  7) 审计哈希链：每次真实变更 append {seq,id,revision,载荷指纹,
//     prevHash,hash(SHA-256)}，verifyChain 可重算；读/快照不回显
//     证据 ref 原文与密钥，只给 kind 计数+指纹。
// FN040/FN046 的 V 动作字母与 RT078 的 E 路由字母按原表留档。
// contractFor 仍显示原冲突。现行派发和回读均仅接受本人 E 权限。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0、
// acceptance 恒 not-formally-accepted；不操作真实账户、不发通知、
// 不落真实账。真实回包/正式入口/主工程签收仍属外部层。
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { isolatedOwnerPermissions } from './muse-wiring-permissions.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { sha256Hex } from './muse-p3bc21-authority.mjs';
import { permissionFor } from './muse-wiring-permissions.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  externalRemainder: '真实回包/正式入口集成/主工程签收' });

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
const fpOf = v => sha256Hex(canon(v));

// 真实日历日校验：格式 + 月份天数（含闰年），2026-02-30 拒绝。
function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

// 自报身份/权限与密钥：出现即拒（深层扫描，防嵌套夹带）。
const IDENTITY_KEY = /^(actor|accountId|permissions?|role|isAdmin|admin|owner|userId|uid)$/i;
const SECRET_KEY = /pass(word)?|token|secret|credential|private|api[-_]?key|sharecode/i;
// previewToken 是本层签发的批次指纹（非凭据），唯一例外。
function findForbidden(v, path = '', depth = 0) {
  // 深嵌套载荷不得靠爆栈绕过/打崩守卫：超深一律拒绝。
  if (depth > 32) return 'payload-too-deep';
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const hit = findForbidden(v[i], `${path}[${i}]`, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (!isObj(v)) return null;
  for (const [k, x] of Object.entries(v)) {
    if (IDENTITY_KEY.test(k)) return `self-reported-identity:${path}${k}`;
    if (k !== 'previewToken' && SECRET_KEY.test(k))
      return `secret-field:${path}${k}`;
    const hit = findForbidden(x, `${path}${k}.`, depth + 1);
    if (hit) return hit;
  }
  return null;
}
const unknownKeys = (p, allowed) =>
  Object.keys(p).filter(k => !allowed.includes(k));

// ---- 契约表：[route, action, letter, write]；RT 为逐方法字母 ----
const FN_CONTRACTS = {
  FN040: ['/api/research/order-account', 'read', 'V', false],
  FN042: ['/api/research/order-account', 'configure', 'E', true],
  FN043: ['/api/research/order-account', 'settle', 'E', true],
  FN044: ['/api/research/order-account', 'preview-risk-evidence-import', 'E', true],
  FN045: ['/api/research/order-account', 'import-risk-evidence-batch', 'E', true],
  FN046: ['/api/research/order-account', 'risk-evidence-status', 'V', false],
  FN097: ['/api/research/paper-account', 'historicalPaper', 'E', true],
};
const RT_CONTRACTS = {
  RT041: ['/api/opportunity-radar', { GET: 'M', POST: 'E' }],
  RT042: ['/api/opportunity-radar/receiver', { GET: 'V', POST: 'V' }],
  RT011: ['/api/decision-center/account-summary', { GET: 'E' }],
  RT065: ['/api/research/decision-pipeline', { POST: 'E' }],
  RT071: ['/api/research/eastmoney-breadth', { POST: 'E' }],
};
// 同路由同方法在 1229 内还有别的编号（路由不能反推编号的证据）。
const ROUTE_ALSO = {
  'POST /api/research/decision-pipeline': ['FN114'],
  'POST /api/research/order-account': ['RT078'],
  'POST /api/research/paper-account': ['RT079'],
  'GET /api/research/paper-account': ['RT079'],
};
export const P1B_AUTHORITY_ROUTE_IDS = Object.freeze(
  [...Object.keys(FN_CONTRACTS), ...Object.keys(RT_CONTRACTS)]);

export function contractFor(id) {
  if (FN_CONTRACTS[id]) {
    const [route, action, letter, write] = FN_CONTRACTS[id];
    return { id, group: 'authority-ledger', method: 'POST', route, action,
      letter, write,
      ...(letter === 'V' ? { routeLetterConflict:
        '动作字母 V 与路由级字母 E（RT078）冲突，待主工程裁决' } : {}) };
  }
  if (RT_CONTRACTS[id]) {
    const [route, methods] = RT_CONTRACTS[id];
    return { id, group: 'route-permission', route, methods: { ...methods } };
  }
  return null;
}

// 路由+方法 → 候选编号；多于一个即 ambiguous，调用方必须带 id。
export function resolveRouteContract(route, method) {
  const ids = [];
  for (const [id, [r]] of Object.entries(FN_CONTRACTS))
    if (r === route && method === 'POST') ids.push(id);
  for (const [id, [r, methods]] of Object.entries(RT_CONTRACTS))
    if (r === route && methods[method]) ids.push(id);
  const also = ROUTE_ALSO[`${method} ${route}`] ?? [];
  const all = [...new Set([...ids, ...also])];
  return { route, method, candidates: all,
    ambiguous: all.length !== 1,
    ...(all.length === 0 ? { error: 'route-not-in-contract' } : {}) };
}

// ---- 后端契约真值核对（326 第14路，2026-12-19）----
// 仓内可核真源只有三层，均非生产后端回包：①C329_BINDINGS 标题
// （路由/动作/字母，测试侧逐条对标题）②muse-wiring-permissions
// permissionFor 前端守卫白名单（view/edit 两角色）③p1b82 契约表
// （与本层同源抄录，不构成独立真值）。生产后端对这 12 条的真实
// 载荷形状/字母语义/幂等契约仓内无回包样本，缺真值如实登记，
// 本审计只报冲突不改判定（dispatch 仍 fail-closed 隔离执行）。
// 字母→角色映射仅 V=view、E=edit 有仓内依据（p1b82 注释）；
// M 无对应角色，语义未明示，不发明映射。
const LETTER_ROLE = { V: 'view', E: 'edit' };
export function guardTruthAudit() {
  const checks = [];
  const check = (id, method, route, letter) => {
    const view = permissionFor('view', method, route);
    const edit = permissionFor('edit', method, route);
    let verdict;
    if (!LETTER_ROLE[letter]) verdict = 'letter-semantics-undefined';
    else if (!view.allow && !edit.allow)
      verdict = 'route-missing-from-guard-whitelist';
    else if (letter === 'V' && !view.allow) verdict = 'conflict';
    else if (letter === 'E' && (view.allow || !edit.allow))
      verdict = 'conflict';
    else verdict = 'consistent';
    checks.push({ id, method, route, letter, verdict,
      guard: { view: view.allow ? 'allow' : view.reason,
        edit: edit.allow ? 'allow' : edit.reason } });
  };
  for (const [id, [route, , letter]] of Object.entries(FN_CONTRACTS))
    check(id, 'POST', route, letter);
  for (const [id, [route, methods]] of Object.entries(RT_CONTRACTS))
    for (const [method, letter] of Object.entries(methods))
      check(id, method, route, letter);
  const summary = {};
  for (const c of checks) summary[c.verdict] = (summary[c.verdict] ?? 0) + 1;
  return { ...BASE, state: 'guard-truth-audit-isolated',
    truthSource: 'muse-wiring-permissions.permissionFor（前端守卫，'
      + '非生产后端回包）',
    backendPayloadTruth: 'missing-in-repo',
    checks, summary,
    note: 'consistent 只表示与前端守卫不冲突，不等于后端放行/转完整' };
}

// 风控上限白名单与物理域（未知键拒绝，主工程扩展须改白名单留痕）。
const LIMIT_SPECS = {
  maxExposurePct: [0, 100], maxPositionPct: [0, 100], maxPosPct: [0, 100],
  maxDrawdownPct: [0, 100], maxSingleOrderPct: [0, 100],
  maxDailyLossPct: [0, 100], minCashPct: [0, 100], maxLeverage: [0, 10],
};
const PREVIEW_TTL_MS = 15 * 60 * 1000;
const TOL = 0.01;

export function createAuthorityLedger() {
  const accounts = new Map();
  const stateOf = acct => {
    if (!accounts.has(acct)) accounts.set(acct, {
      revision: 0, limits: {}, settlements: [], evidence: [],
      requiredKinds: [], previews: new Map(), historical: [],
      historicalFingerprints: new Set(), chain: [], receipts: new Map(),
      idem: new Map() });
    return accounts.get(acct);
  };
  const reject = (id, code, extra = {}) => ({ id, ...BASE,
    state: 'rejected', error: code, ...extra });
  const todayOf = ctx => validDate(ctx.today) ? ctx.today
    : new Date(ctx.nowMs ?? Date.now()).toISOString().slice(0, 10);
  const nowOf = ctx => fin(ctx.nowMs) ? ctx.nowMs : Date.now();

  function appendChain(st, id, payload) {
    const prevHash = st.chain.length
      ? st.chain[st.chain.length - 1].hash : 'genesis';
    const entry = { seq: st.chain.length + 1, id, revision: st.revision,
      payloadFingerprint: fpOf(payload), prevHash };
    entry.hash = fpOf(entry);
    st.chain.push(entry);
    return entry.hash;
  }

  // ---- FN 动作实现：返回 {error} 或 {result, mutated} ----
  function applyFn(id, st, p, ctx) {
    const action = FN_CONTRACTS[id][1];
    switch (action) {
      case 'read': { // FN040
        const bad = unknownKeys(p, ['limit', 'beforeDate']);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        if (p.limit !== undefined
          && (!Number.isInteger(p.limit) || p.limit < 1 || p.limit > 500))
          return { error: 'limit-invalid' };
        if (p.beforeDate !== undefined && !validDate(p.beforeDate))
          return { error: 'beforeDate-invalid' };
        const rows = st.settlements
          .filter(r => !p.beforeDate || r.date < p.beforeDate)
          .slice(-(p.limit ?? 100));
        const kinds = {};
        for (const e of st.evidence) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
        return { mutated: false, result: {
          limits: clone(st.limits), settlements: clone(rows),
          settlementCount: st.settlements.length,
          evidenceKindCounts: kinds, evidenceCount: st.evidence.length,
          requiredKinds: [...st.requiredKinds],
          historical: { batches: st.historical.length,
            rows: st.historical.reduce((n, b) => n + b.rowCount, 0),
            accountKind: 'historical-isolated' },
          chainLength: st.chain.length,
          chainHead: st.chain.length
            ? st.chain[st.chain.length - 1].hash : null } };
      }
      case 'configure': { // FN042
        const bad = unknownKeys(p, ['limits']);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        if (!isObj(p.limits) || !Object.keys(p.limits).length)
          return { error: 'limits-required' };
        for (const [k, v] of Object.entries(p.limits)) {
          const spec = LIMIT_SPECS[k];
          if (!spec) return { error: `limit-unknown:${k}` };
          if (!fin(v) || v < spec[0] || v > spec[1])
            return { error: `limit-out-of-range:${k}` };
        }
        const merged = { ...st.limits, ...p.limits };
        if (fin(merged.minCashPct) && fin(merged.maxExposurePct)
          && merged.minCashPct + merged.maxExposurePct > 100 + 1e-9)
          return { error: 'limits-inconsistent:minCash+maxExposure>100' };
        st.limits = merged;
        return { mutated: true, result: { limits: clone(merged) } };
      }
      case 'settle': { // FN043
        const bad = unknownKeys(p, ['date', 'cash', 'marketValue', 'equity',
          'positions', 'supersedes', 'reason']);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        if (!validDate(p.date)) return { error: 'date-invalid' };
        if (p.date > todayOf(ctx)) return { error: 'date-in-future' };
        if (![p.cash, p.marketValue, p.equity].every(fin))
          return { error: 'settle-fields-required' };
        if (p.marketValue < 0) return { error: 'marketValue-negative' };
        if (Math.abs(p.equity - p.cash - p.marketValue) > TOL)
          return { error: 'equity-mismatch' };
        if (p.positions !== undefined) {
          if (!Array.isArray(p.positions) || p.positions.length > 10000)
            return { error: 'positions-invalid' };
          const seen = new Set(); let sum = 0;
          for (const x of p.positions) {
            if (!isObj(x) || !code6(x.code) || !fin(x.qty) || x.qty < 0
              || !fin(x.price) || x.price <= 0
              || unknownKeys(x, ['code', 'qty', 'price']).length)
              return { error: 'position-invalid' };
            if (seen.has(x.code)) return { error: 'position-duplicate' };
            seen.add(x.code); sum += x.qty * x.price;
          }
          if (Math.abs(sum - p.marketValue)
            > Math.max(TOL, Math.abs(p.marketValue) * 0.001))
            return { error: 'positions-marketValue-mismatch' };
        }
        const idx = st.settlements.findIndex(r => r.date === p.date);
        const latest = st.settlements.length
          ? st.settlements[st.settlements.length - 1].date : null;
        if (idx >= 0 && p.supersedes !== true)
          return { error: 'settlement-date-duplicate' };
        if (idx < 0 && latest && p.date < latest)
          return { error: 'settlement-date-out-of-order' };
        if (p.supersedes === true && idx < 0)
          return { error: 'supersedes-target-not-found' };
        if (idx >= 0 && !str(p.reason))
          return { error: 'supersedes-reason-required' };
        const row = { date: p.date, cash: p.cash,
          marketValue: p.marketValue, equity: p.equity,
          ...(p.positions ? { positions: clone(p.positions) } : {}),
          ...(idx >= 0 ? { superseded: true, reason: str(p.reason) } : {}) };
        if (idx >= 0) st.settlements[idx] = row;
        else st.settlements.push(row);
        return { mutated: true, result: { settlement: clone(row),
          settlementCount: st.settlements.length } };
      }
      case 'preview-risk-evidence-import': { // FN044（不涨 revision）
        const bad = unknownKeys(p, ['evidence', 'requiredKinds']);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        const v = validateEvidence(p.evidence, p.requiredKinds);
        if (v.error) return v;
        // 过期/已消费令牌及时清退，防 previews 无界堆积；未消费
        // 令牌设上限，超限拒绝而非静默驱逐他人预检。
        for (const [t, pv] of st.previews)
          if (pv.consumed || nowOf(ctx) > pv.expiresAt)
            st.previews.delete(t);
        if (st.previews.size >= 100)
          return { error: 'preview-too-many-pending' };
        const expiresAt = nowOf(ctx) + PREVIEW_TTL_MS;
        const token = fpOf({ acct: str(ctx.accountId),
          revision: st.revision, evidence: v.evidence,
          requiredKinds: v.requiredKinds, expiresAt });
        st.previews.set(token, { evidence: clone(v.evidence),
          requiredKinds: v.requiredKinds, revision: st.revision,
          expiresAt, consumed: false });
        const have = new Set(v.evidence.map(e => e.kind));
        return { mutated: false, preview: true, result: {
          previewToken: token, expiresAt,
          evidenceCount: v.evidence.length,
          missingKinds: v.requiredKinds.filter(k => !have.has(k)) } };
      }
      case 'import-risk-evidence-batch': { // FN045
        const bad = unknownKeys(p, ['previewToken', 'evidence']);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        const pv = st.previews.get(p.previewToken);
        if (!pv) return { error: 'preview-not-found' };
        if (pv.consumed) return { error: 'preview-already-consumed' };
        if (nowOf(ctx) > pv.expiresAt) return { error: 'preview-expired' };
        if (pv.revision !== st.revision)
          return { error: 'preview-stale-revision' };
        if (!Array.isArray(p.evidence)
          || canon(p.evidence.map(e => isObj(e)
            ? { ...e, kind: str(e.kind) ?? e.kind,
                ref: str(e.ref) ?? e.ref } : e))
            !== canon(pv.evidence))
          return { error: 'evidence-differs-from-preview' };
        const existing = new Map(st.evidence.map(e => [`${e.kind}\0${e.ref}`, e]));
        for (const e of pv.evidence) {
          const old = existing.get(`${e.kind}\0${e.ref}`);
          if (old) return { error: canon(old) === canon(e)
            ? 'evidence-duplicate' : 'evidence-conflict' };
        }
        pv.consumed = true;
        st.evidence.push(...clone(pv.evidence));
        // requiredKinds 只增不减：防用更小分母凑齐备。
        st.requiredKinds = [...new Set(
          [...st.requiredKinds, ...pv.requiredKinds])];
        return { mutated: true, result: {
          imported: pv.evidence.length,
          evidenceCount: st.evidence.length,
          requiredKinds: [...st.requiredKinds] } };
      }
      case 'risk-evidence-status': { // FN046：只认账本内分母
        const bad = unknownKeys(p, []);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        const have = new Set(st.evidence.map(e => e.kind));
        const missingKinds = st.requiredKinds.filter(k => !have.has(k));
        return { mutated: false, result: {
          complete: st.requiredKinds.length > 0 && missingKinds.length === 0,
          ...(st.requiredKinds.length === 0
            ? { reason: 'required-kinds-not-established' } : {}),
          requiredKinds: [...st.requiredKinds], missingKinds,
          evidenceCount: st.evidence.length } };
      }
      case 'historicalPaper': { // FN097
        const bad = unknownKeys(p, ['rows', 'sourceRef']);
        if (bad.length) return { error: `unknown-field:${bad[0]}` };
        if (!Array.isArray(p.rows) || !p.rows.length)
          return { error: 'rows-required' };
        if (p.rows.length > 50000) return { error: 'rows-too-many-must-shard' };
        if (p.sourceRef !== undefined && !str(p.sourceRef))
          return { error: 'sourceRef-invalid' };
        const byDate = new Map(); const seen = new Set();
        for (const r of p.rows) {
          if (!isObj(r) || !validDate(r.date) || !code6(r.code)
            || !fin(r.qty) || r.qty < 0 || !fin(r.price) || r.price <= 0
            || unknownKeys(r, ['date', 'code', 'qty', 'price', 'cash',
              'equity']).length)
            return { error: 'row-invalid' };
          if (r.date > todayOf(ctx)) return { error: 'date-in-future' };
          const key = `${r.date}\0${r.code}`;
          if (seen.has(key)) return { error: 'row-duplicate-date-code' };
          seen.add(key);
          if (!byDate.has(r.date)) byDate.set(r.date,
            { marketValue: 0, cash: null, equity: null });
          const g = byDate.get(r.date);
          g.marketValue += r.qty * r.price;
          for (const f of ['cash', 'equity']) {
            if (r[f] === undefined) continue;
            if (!fin(r[f])) return { error: `row-${f}-invalid` };
            if (g[f] !== null && Math.abs(g[f] - r[f]) > TOL)
              return { error: `row-${f}-inconsistent-same-date` };
            g[f] = r[f];
          }
        }
        for (const [date, g] of byDate)
          if (g.cash !== null && g.equity !== null
            && Math.abs(g.equity - g.cash - g.marketValue)
              > Math.max(TOL, Math.abs(g.marketValue) * 0.001))
            return { error: `equity-mismatch:${date}` };
        const fingerprint = fpOf(p.rows.map(r => fpOf(r)).sort());
        if (st.historicalFingerprints.has(fingerprint))
          return { error: 'historical-batch-duplicate' };
        st.historicalFingerprints.add(fingerprint);
        const batch = { rowCount: p.rows.length,
          dates: [...byDate.keys()].sort(), fingerprint,
          ...(p.sourceRef ? { sourceRef: p.sourceRef.trim() } : {}),
          accountKind: 'historical-isolated' };
        st.historical.push(batch);
        return { mutated: true, result: { ...batch,
          note: '历史研究账户隔离存储，不并入权威结算/真实持仓' } };
      }
      default: return { error: 'unhandled' };
    }
  }
  function validateEvidence(evidence, requiredKinds) {
    if (!Array.isArray(evidence) || !evidence.length)
      return { error: 'evidence-required' };
    if (evidence.length > 1000)
      return { error: 'evidence-too-many-must-shard' };
    const seen = new Set(); const normalized = [];
    for (const e of evidence) {
      if (!isObj(e) || !str(e.kind) || !str(e.ref)
        || unknownKeys(e, ['kind', 'ref', 'hash', 'asOf']).length)
        return { error: 'evidence-item-invalid' };
      if (e.hash !== undefined && !/^[0-9a-f]{64}$/i.test(String(e.hash)))
        return { error: 'evidence-hash-invalid' };
      if (e.asOf !== undefined && !validDate(e.asOf))
        return { error: 'evidence-asOf-invalid' };
      // kind/ref 去空白后存储：' risk ' 与分母 'risk' 必须同义，
      // 否则齐备判定假阴性；去重也按归一值。
      const item = { kind: e.kind.trim(), ref: e.ref.trim(),
        ...(e.hash !== undefined
          ? { hash: String(e.hash).toLowerCase() } : {}),
        ...(e.asOf !== undefined ? { asOf: e.asOf } : {}) };
      const key = `${item.kind}\0${item.ref}`;
      if (seen.has(key)) return { error: 'evidence-duplicate-in-batch' };
      seen.add(key); normalized.push(item);
    }
    if (!Array.isArray(requiredKinds) || !requiredKinds.length
      || requiredKinds.some(k => !str(k)))
      return { error: 'required-kinds-required' };
    const kinds = [...new Set(requiredKinds.map(k => k.trim()))];
    return { requiredKinds: kinds, evidence: normalized };
  }

  // ---- RT 载荷契约：返回 {error} 或 {result} ----
  function applyRoute(id, req, ctx) {
    const p = isObj(req.payload) ? req.payload : {};
    if (req.payload !== undefined && !isObj(req.payload))
      return { error: 'payload-not-object' };
    const bad = allowed => unknownKeys(p, allowed);
    switch (id) {
      case 'RT041': { // 机会雷达 GET M / POST E
        if (req.method === 'GET') {
          if (bad(['limit', 'since']).length)
            return { error: `unknown-field:${bad(['limit', 'since'])[0]}` };
          if (p.limit !== undefined && (!Number.isInteger(p.limit)
            || p.limit < 1 || p.limit > 200)) return { error: 'limit-invalid' };
          if (p.since !== undefined && (!fin(Date.parse(p.since))
            || (/^\d{4}-\d{2}-\d{2}$/.test(p.since)
              && !validDate(p.since))))
            return { error: 'since-invalid' };
          return { result: { limit: p.limit ?? 50 } };
        }
        if (bad(['intent', 'codes']).length)
          return { error: `unknown-field:${bad(['intent', 'codes'])[0]}` };
        if (!['scan', 'refresh'].includes(p.intent))
          return { error: 'intent-invalid' };
        if (p.codes !== undefined && (!Array.isArray(p.codes)
          || p.codes.length > 500 || !p.codes.every(code6)
          || new Set(p.codes).size !== p.codes.length))
          return { error: 'codes-invalid' };
        return { result: { intent: p.intent,
          codeCount: p.codes?.length ?? null, dispatched: 'isolated-only' } };
      }
      case 'RT042': { // 雷达接收端 GET V / POST V：POST 限非变更
        if (req.method === 'GET') {
          if (bad(['limit']).length)
            return { error: `unknown-field:${bad(['limit'])[0]}` };
          if (p.limit !== undefined && (!Number.isInteger(p.limit)
            || p.limit < 1 || p.limit > 200)) return { error: 'limit-invalid' };
          return { result: { limit: p.limit ?? 50 } };
        }
        if (bad(['eventId', 'ack', 'query']).length)
          return { error: `unknown-field:${bad(['eventId', 'ack', 'query'])[0]}` };
        if (!str(p.eventId) && p.ack !== true && !str(p.query))
          return { error: 'receiver-payload-empty' };
        if (p.ack !== undefined && typeof p.ack !== 'boolean')
          return { error: 'ack-not-boolean' };
        return { result: { accepted: 'isolated-ack-only', mutated: false } };
      }
      case 'RT011': { // 决策中心账户摘要 GET E：无载荷，响应须脱敏
        if (Object.keys(p).length)
          return { error: `unknown-field:${Object.keys(p)[0]}` };
        return { result: { responseContract: {
          requiredLetter: 'E',
          mustRedact: ['accountId', 'evidenceRefs', 'secrets'],
          note: '账户摘要只对 E 开放，V/M 不得代读' } } };
      }
      case 'RT065': { // 决策管线 POST E：阶段顺序不可倒退/跳步
        if (bad(['stages', 'datasetId', 'window']).length)
          return { error: `unknown-field:${bad(['stages', 'datasetId', 'window'])[0]}` };
        const stages = ['market', 'scan', 'judgement', 'pool', 'evidence'];
        if (!Array.isArray(p.stages) || !p.stages.length
          || p.stages.some((s, i) => s !== stages[i]))
          return { error: 'stage-order-invalid' };
        if (p.window !== undefined && (!isObj(p.window)
          || !validDate(p.window.from) || !validDate(p.window.to)
          || p.window.from > p.window.to)) return { error: 'window-invalid' };
        return { result: { stages: [...p.stages],
          complete: p.stages.length === stages.length,
          dispatched: 'isolated-only' } };
      }
      case 'RT071': { // 东财宽度 POST E：家数勾稽、来源不冒充
        const fields = ['date', 'total', 'up', 'down', 'flat',
          'limitUp', 'limitDown', 'source'];
        if (bad(fields).length)
          return { error: `unknown-field:${bad(fields)[0]}` };
        if (!validDate(p.date)) return { error: 'date-invalid' };
        if (p.date > todayOf(ctx)) return { error: 'date-in-future' };
        if (p.source !== undefined && p.source !== 'eastmoney')
          return { error: 'source-mismatch' };
        for (const f of ['total', 'up', 'down', 'flat'])
          if (!Number.isInteger(p[f]) || p[f] < 0)
            return { error: `count-invalid:${f}` };
        if (p.total === 0) return { error: 'total-zero' };
        if (p.up + p.down + p.flat !== p.total)
          return { error: 'breadth-count-mismatch' };
        if (p.limitUp !== undefined && (!Number.isInteger(p.limitUp)
          || p.limitUp < 0 || p.limitUp > p.up))
          return { error: 'limitUp-invalid' };
        if (p.limitDown !== undefined && (!Number.isInteger(p.limitDown)
          || p.limitDown < 0 || p.limitDown > p.down))
          return { error: 'limitDown-invalid' };
        return { result: { date: p.date, total: p.total,
          breadthPct: p.up / p.total * 100,
          source: 'eastmoney', countsAsReal: false } };
      }
      default: return { error: 'unhandled' };
    }
  }

  // dispatch(id, req, ctx)：req={method,route,action?,payload,
  // idempotencyKey?,expectedRevision?}；ctx={accountId,permissions[],
  // nowMs?,today?} 为可信注入（服务端真值，非载荷自报）。
  function dispatch(id, req = {}, ctx = {}) {
    return evaluate(id, req, ctx, false);
  }

  // Only recompute a pre-change, non-mutating receipt. Do not issue a
  // session, return its contents or alter any stored data or permissions.
  function matchesArchivedRead(id, req, ctx, receipt) {
    const original = id === 'RT041' && req?.method === 'GET' ? 'M'
      : ['RT042', 'FN040', 'FN046'].includes(id) ? 'V' : null;
    if (!original || !req || typeof req !== 'object' || !Array.isArray(ctx?.permissions) ||
        !ctx.permissions.includes(original)) return false;
    const actual = evaluate(id, req, ctx, true);
    return ['allowed-isolated', 'executed-isolated'].includes(actual.state)
      && canon(actual) === canon(receipt);
  }

  function evaluate(id, req, ctx, archivedRead) {
    if (!str(ctx.accountId)) return reject(id, 'account-context-missing');
    // 可信 ctx 给了坏 today/nowMs 不得静默回退系统时钟（会把
    // 未来日/过期判定悄悄改口径）：明示拒绝。
    if (ctx.today !== undefined && !validDate(ctx.today))
      return reject(id, 'trusted-today-invalid');
    if (ctx.nowMs !== undefined && !fin(ctx.nowMs))
      return reject(id, 'trusted-now-invalid');
    const perms = isolatedOwnerPermissions(ctx);
    ctx = { ...ctx, accountId: ctx.accountId.trim() };
    const envPayload = req.payload && typeof req.payload === 'object' && !Array.isArray(req.payload) ? req.payload : {};
    const env = {}; for (const k of ['ok', 'success', 'error']) if (k in envPayload) env[k] = envPayload[k];
    if (payloadRejection(env)) return reject(id, 'envelope-rejected-by-truth-source');
    const forbidden = findForbidden(req.payload ?? {});
    if (forbidden) return reject(id, forbidden);

    if (RT_CONTRACTS[id]) {
      const [route, methods] = RT_CONTRACTS[id];
      if (req.route !== route) return reject(id, 'route-mismatch');
      const letter = methods[req.method]; // 精确字母，不设层级代偿
      if (!letter) return reject(id, 'method-not-allowed');
      const requiredLetter = letter === 'V' ? 'E' : letter;
      if (!archivedRead && !perms.includes(requiredLetter))
        return reject(id, 'permission-denied', { requiredLetter });
      const applied = applyRoute(id, req, ctx);
      if (applied.error) return reject(id, applied.error);
      return { id, ...BASE, state: 'allowed-isolated', route,
        method: req.method, letter, result: applied.result };
    }

    const c = FN_CONTRACTS[id];
    if (!c) return { id, ...BASE, state: 'out-of-scope',
      error: 'not-in-p1b-authority-route12' };
    const [route, action, letter, write] = c;
    if (req.method !== 'POST') return reject(id, 'method-not-allowed');
    if (req.route !== route) return reject(id, 'route-mismatch');
    if (req.action !== action) return reject(id, 'action-mismatch');
    if (!archivedRead && !perms.includes('E'))
      return reject(id, 'permission-denied', { requiredLetter: 'E' });
    if (req.payload !== undefined && !isObj(req.payload))
      return reject(id, 'payload-not-object');
    const payload = req.payload ?? {};
    const st = stateOf(ctx.accountId);

    if (write) {
      if (!str(req.idempotencyKey)
        || req.idempotencyKey.trim().length > 128)
        return reject(id, 'idempotency-key-required');
      const idemKey = req.idempotencyKey.trim();
      const fp = fpOf({ id, action, payload,
        expectedRevision: req.expectedRevision ?? null });
      const prior = st.idem.get(idemKey);
      if (prior) {
        if (prior.fingerprint !== fp)
          return reject(id, 'idempotency-key-conflict');
        return { ...clone(prior.receipt), replayed: true };
      }
      if (!Number.isInteger(req.expectedRevision))
        return reject(id, 'expected-revision-required',
          { currentRevision: st.revision });
      if (req.expectedRevision !== st.revision)
        return reject(id, 'revision-conflict',
          { currentRevision: st.revision });
      const applied = applyFn(id, st, payload, ctx);
      if (applied.error) return reject(id, applied.error);
      if (applied.mutated) st.revision++;
      const chainHash = applied.mutated
        ? appendChain(st, id, payload) : null;
      const receipt = { id, ...BASE, state: 'executed-isolated', route,
        action, revision: st.revision, result: applied.result,
        ...(chainHash ? { chainHash } : {}) };
      receipt.receiptId = fpOf({ acct: ctx.accountId, id,
        rev: st.revision, payload, key: idemKey });
      st.receipts.set(receipt.receiptId, clone(receipt));
      st.idem.set(idemKey,
        { fingerprint: fp, receipt: clone(receipt) });
      return receipt;
    }

    // 读动作：可选 expectedRevision 作陈旧读防护。
    if (req.expectedRevision !== undefined
      && req.expectedRevision !== st.revision)
      return reject(id, 'revision-conflict',
        { currentRevision: st.revision });
    const applied = applyFn(id, st, payload, ctx);
    if (applied.error) return reject(id, applied.error);
    return { id, ...BASE, state: 'executed-isolated', route, action,
      revision: st.revision, result: applied.result };
  }

  function readback(receiptId, ctx = {}) {
    if (!str(ctx.accountId)) return reject(null, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(null, 'permission-denied');
    const r = accounts.get(ctx.accountId.trim())?.receipts.get(receiptId);
    return r ? { ...clone(r), readback: true }
      : reject(null, 'receipt-not-found');
  }
  function snapshot(ctx = {}) {
    if (!str(ctx.accountId)) return reject(null, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(null, 'permission-denied');
    const st = stateOf(ctx.accountId.trim());
    return { ...BASE, state: 'snapshot-isolated', revision: st.revision,
      limits: clone(st.limits), settlements: clone(st.settlements),
      evidenceCount: st.evidence.length,
      requiredKinds: [...st.requiredKinds],
      historicalBatches: st.historical.length,
      chainLength: st.chain.length };
  }
  function verifyChain(ctx = {}) {
    if (!str(ctx.accountId)) return reject(null, 'account-context-missing');
    if (!isolatedOwnerPermissions(ctx).length) return reject(null, 'permission-denied');
    const st = stateOf(ctx.accountId.trim());
    let prevHash = 'genesis';
    for (const e of st.chain) {
      if (e.prevHash !== prevHash) return { ...BASE, ok: false,
        error: 'chain-prev-mismatch', seq: e.seq };
      const { hash, ...rest } = e;
      if (fpOf(rest) !== hash) return { ...BASE, ok: false,
        error: 'chain-hash-mismatch', seq: e.seq };
      prevHash = hash;
    }
    return { ...BASE, ok: true, chainLength: st.chain.length,
      chainHead: prevHash === 'genesis' ? null : prevHash };
  }
  return { dispatch, readback, snapshot, verifyChain, matchesArchivedRead };
}

export function authorityRouteStatus() {
  return { ...BASE, ids: [...P1B_AUTHORITY_ROUTE_IDS], total: 12,
    ledgerIds: Object.keys(FN_CONTRACTS),
    routeIds: Object.keys(RT_CONTRACTS),
    guardTruthSummary: guardTruthAudit().summary,
    backendPayloadTruth: 'missing-in-repo',
    note: '隔离契约闭环不等于正式签收；真实回包/入口/签收待主工程' };
}
