// 逐项语义层（任务B + 1229 全量口径）：
// 红方结论（整改前）：329 编号只映射 43 类通用 handler，同 handler 不同编号喂同一载荷
// 输出无区别（如 rolePermission 103 条、strategyHealth 40 条、reconcileLedgers 35 条），
// 入参不校验该编号的业务语义——贴编号。
// 蓝方整改：高风险模块 01行情/04规则/07模拟/11稳定 共 171 条逐条建 handler，
// 每条有自己的参数域、计算复核与状态判定；其余 329 条如实标 partial/generic，
// 423 条中 FD235 标 partial（字段渲染语义）、其余 generic/missing，D24 与未入仓的
// 453 条已签收台账标 missing（本仓无清单可核，不冒充）。generic 不得冒充完成。
// 状态口径：executed=该条判定程序跑完且通过；partial=入参校验/复核通过但真实
// 动作/研究/后端未执行；missing=必需入参缺失；rejected=入参违反参数域/串项/权限不符。
// 层级口径：full=纯判定可由入参完全决定；partial=结构/权限/证据/复核可判，
// 外部真伪或后端执行未验；generic=仅通用 handler；missing=无可核实现/清单。
import * as T1 from './takeover-01.mjs';
import * as T2 from './takeover-02.mjs';
import * as T3 from './takeover-03.mjs';
import * as T4 from './takeover-04.mjs';
import * as T6 from './takeover-06.mjs';
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';
import { MOD0912_SPECS, isOriginalTaskId } from './muse-semantics-mod0912.mjs';
import { MOD060302_SPECS } from './muse-semantics-mod060302.mjs';
import { MOD050810_SPECS } from './muse-semantics-mod050810.mjs';
import { SEMANTICS_423_IDS } from './muse-semantics-423.mjs';
import { semanticsEntryGate } from './muse-wiring-envelope.mjs';

// 非高风险模块 158 条逐项语义（02/03/05/06/08/09/10/12），与高风险 171 条合计覆盖 C329 全部。
export const EXTRA_SPECS = { ...MOD0912_SPECS, ...MOD060302_SPECS, ...MOD050810_SPECS };

export const HIGH_RISK_MODULES = ['01', '04', '07', '11'];
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const dayOk = v => typeof v === 'string' &&
  ((/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
    new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v) ||
   (/^\d{8}$/.test(v) && dayOk(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`)));
const hash64 = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);

function result(spec, state, reason, computed = null, checks = []) {
  return {
    ok: state === 'executed', state, level: spec.level, kind: spec.kind,
    reason, computed: stripSensitive(computed), checks,
    acceptance: 'not-formally-accepted',
  };
}
const missing = (spec, fields) => result(spec, 'missing', `必需入参缺失：${fields.join('、')}`, { missingFields: fields });
const rejected = (spec, reason, computed = null, checks = []) => result(spec, 'rejected', reason, computed, checks);
const passed = (spec, computed, checks = []) =>
  result(spec, spec.passState || 'executed', spec.passReason || '语义校验通过', computed, checks);

// 通用证据契约（研究类）：样本分母/分子/来源/首次可知≤决策时点，率值复核。
function studyCheck(spec, p) {
  const s = p.sample ?? p.evidence;
  if (!isObj(s)) return missing(spec, ['sample{denominator,numerator,source,firstKnownAt,decisionAt}']);
  const need = ['denominator', 'numerator', 'source', 'firstKnownAt', 'decisionAt', ...(spec.extra || [])];
  const miss = need.filter(k => s[k] === undefined || s[k] === null || s[k] === '');
  if (miss.length) return missing(spec, miss.map(k => `sample.${k}`));
  if (!Number.isSafeInteger(s.denominator) || s.denominator <= 0) return rejected(spec, '分母须为正整数');
  if (!Number.isSafeInteger(s.numerator) || s.numerator < 0 || s.numerator > s.denominator)
    return rejected(spec, '分子须在 0–分母之间');
  if (!fin(s.firstKnownAt) || !fin(s.decisionAt)) return rejected(spec, '首次可知/决策时点须为 epoch ms');
  if (s.firstKnownAt > s.decisionAt) return rejected(spec, '首次可知晚于决策时点：未来函数');
  if (s.decisionAt > Date.now() + 86400000) return rejected(spec, '决策时点在未来：未来函数');
  if (typeof s.source !== 'string' || !s.source.trim() ||
      /无证据|没有来源|无来源|unknown|none/i.test(s.source))
    return rejected(spec, '样本来源须为明确字符串');
  for (const k of spec.extra || []) {
    const v = s[k];
    if (/day|date/i.test(k) && !dayOk(v)) return rejected(spec, `sample.${k} 须为合法日期`);
    if (/count|size|roster/i.test(k) && !(Number.isSafeInteger(v) && v >= 0))
      return rejected(spec, `sample.${k} 须为非负整数`);
  }
  if (spec.strategyKind && s.strategyKind !== spec.strategyKind)
    return rejected(spec, `策略类别串项：应为 ${spec.strategyKind}，实际 ${s.strategyKind ?? '未标'}`);
  const ratePct = s.numerator / s.denominator * 100;
  if (fin(s.claimedRatePct) && Math.abs(s.claimedRatePct - ratePct) > 0.11)
    return rejected(spec, `声称率 ${s.claimedRatePct}% 与复核 ${ratePct.toFixed(2)}% 不符`, { ratePct });
  return passed(spec, { metric: spec.metric, denominator: s.denominator, numerator: s.numerator, ratePct },
    [{ name: 'rate-recompute', ok: true }, { name: 'no-lookahead', ok: true }]);
}

// batch70 身份矛盾：自报 role 与会话角色冲突、未认证却自报角色，一律拒绝。
function identityConflict(p) {
  if (p.sessionRole !== undefined && p.role !== undefined &&
      normalizeRole(p.sessionRole) !== normalizeRole(p.role))
    return `身份矛盾：会话角色 ${p.sessionRole} 与自报 role ${p.role} 不符`;
  if (Object.is(p.authenticated, false) && p.role !== undefined)
    return '身份矛盾：authenticated=false 却自报 role';
  return null;
}
// batch70 受控源码路径：解码后白名单前缀（仓库相对受控路径），
// 拒编码穿越、..、反斜杠、双斜杠、控制字符与白名单外绝对路径（如 /etc/passwd）。
const SOURCE_PREFIXES = ['/V6_BO/', '/docs/'];
function controlledSourcePath(v) {
  if (typeof v !== 'string' || !v || v.includes('\\')) return null;
  let d = v;
  for (let i = 0; i < 3; i++) {
    let next;
    try { next = decodeURIComponent(d); } catch { return null; }
    if (next === d) break;
    d = next;
  }
  if (d.includes('\\') || d.includes('//') || /[\u0000-\u001f\u007f]/.test(d)) return null;
  if (d.split('/').some(seg => seg === '..' || seg === '.')) return null;
  if (!SOURCE_PREFIXES.some(pre => d.startsWith(pre) && d.length > pre.length)) return null;
  return d;
}

// 路由权限类（RT）：按标题期望字母核前端守卫矩阵；查看者越权=泄漏拒绝，
// 写路由未入前端白名单=预览禁写（partial 并标注），不冒充后端权限已验。
function routeCheck(spec, p) {
  // batch70 三份 routeCheck 收敛口径：route 串项拒绝、method 非字符串拒绝
  // 且 trim 后大写（与 permissionFor 一致）、身份矛盾字段拒绝；
  // 矩阵核对至多 partial（仅矩阵审计），不得产出 executed/ok=true。
  if (p.route !== undefined && p.route !== spec.route)
    return rejected(spec, `路由串项：本条 ${spec.route}，入参 ${p.route}`);
  if (p.method !== undefined && typeof p.method !== 'string')
    return rejected(spec, 'method 须为字符串（非字符串不强转）');
  const idErr = identityConflict(p);
  if (idErr) return rejected(spec, idErr);
  if (p.role === undefined && p.audit !== true)
    return missing(spec, ['role（或 audit=true 做权限矩阵审计）']);
  const matrix = spec.pairs.map(({ method, letter }) => ({
    method, letter, route: spec.route,
    view: permissionFor('view', method, spec.route).allow,
    edit: permissionFor('edit', method, spec.route).allow,
    unknown: permissionFor('unknown', method, spec.route).allow,
  }));
  const leaks = matrix.filter(m => (m.letter === 'E' || m.letter === 'T') && m.view);
  if (leaks.length) return rejected(spec, `查看角色越权可达编辑路由：${spec.route}`, { matrix });
  if (matrix.some(m => m.unknown)) return rejected(spec, '未知角色可达：默认拒绝失效', { matrix });
  if (p.role !== undefined || p.method !== undefined) {
    const method = (p.method === undefined ? spec.pairs[0].method : p.method.trim().toUpperCase());
    const pair = spec.pairs.find(x => x.method === method);
    if (!pair) return rejected(spec, `方法串项：${method} 不在该条 ${spec.pairs.map(x => x.method).join('/')}`, { matrix });
    const role = normalizeRole(p.role);
    const expectAllow = pair.letter === 'V' || pair.letter === 'M' || pair.letter === 'A'
      ? role !== 'unknown' : role === 'edit';
    if (!expectAllow) return rejected(spec, `角色 ${p.role ?? '未标'} 无权 ${method} ${spec.route}（期望 ${pair.letter}）`, { matrix });
  }
  const frontendBlocked = matrix.filter(m => m.letter !== 'A' && !m.edit);
  const authExternal = matrix.some(m => m.letter === 'A');
  const stricter = matrix.filter(m => (m.letter === 'V' || m.letter === 'M') && !m.view);
  return result(spec, 'partial',
    frontendBlocked.length ? '仅矩阵审计：后端期望权限已核，但该路由未入前端白名单（预览禁写/未接线），后端权限未验'
      : stricter.length ? '仅矩阵审计：前端守卫严于期望字母（查看角色不可达），后端权限未验'
      : authExternal ? '仅矩阵审计：匿名/受信路由由登录流程承接，前端守卫默认拒绝，后端权限未验'
      : '仅矩阵审计：期望权限与前端守卫一致；无真实请求/回包，后端权限未验', { matrix });
}

// 动作类（FN）：必须带本条 action 标识（串项拒绝），按动作参数域校验，
// 写动作只验计划不执行（partial）；带回读证据且与计划一致才 executed。
const ACTION_DOMAIN = {
  add: p => code6(p.code) && Number.isSafeInteger(p.qty) && p.qty > 0 && fin(p.cost) && p.cost > 0
    ? null : 'add 须 code(六位)+qty(正整数)+cost(正数)',
  update: p => code6(p.code) && (p.qty === undefined || (Number.isSafeInteger(p.qty) && p.qty >= 0)) &&
    (p.cost === undefined || (fin(p.cost) && p.cost > 0)) && (p.qty !== undefined || p.cost !== undefined)
    ? null : 'update 须 code + qty/cost 至少一项合法',
  remove: p => code6(p.code) ? null : 'remove 须 code(六位)',
  removeMany: p => Array.isArray(p.codes) && p.codes.length > 0 && p.codes.every(code6) &&
    new Set(p.codes).size === p.codes.length ? null : 'removeMany 须 codes 非空、六位、无重复',
  clear: p => p.confirm === true && typeof p.scope === 'string' && p.scope ? null : 'clear 须 confirm=true+scope',
  mute: p => typeof p.muted === 'boolean' ? null : 'mute 须 muted 布尔（回读口径）',
  setlocked: p => typeof p.locked === 'boolean' ? null : 'setlocked 须 locked 布尔',
  lock: p => code6(p.code) && typeof p.locked === 'boolean' ? null : 'lock 须 code+locked 布尔',
  capital: p => fin(p.capital) && p.capital > 0 ? null : 'capital 须为正数（元）',
  cfg: p => isObj(p.cfg) && Object.entries(p.cfg).every(([k, v]) =>
    !k.endsWith('Pct') || (fin(v) && v >= 0 && v <= 100)) && Object.keys(p.cfg).length > 0
    ? null : 'cfg 须非空对象且 *Pct 在 0–100',
  check: p => p.confirm === true ? null : 'check 可能实发通知，须 confirm=true 才可计划',
  reset: p => typeof p.account === 'string' && !!p.account && p.confirm === true ? null : 'reset 须 account+confirm',
  setInitial: p => fin(p.initial) && p.initial > 0 && p.confirm === true ? null : 'setInitial 须 initial>0+confirm（清空）',
  setInitialKeep: p => fin(p.initial) && p.initial > 0 ? null : 'setInitialKeep 须 initial>0（保留持仓）',
  repairPositions: p => Array.isArray(p.positions) && isObj(p.ledger) ? null : 'repairPositions 须 positions[]+ledger',
  archivePhantomTrades: p => Array.isArray(p.tradeIds) && p.tradeIds.length > 0 ? null : '须 tradeIds 非空',
  read: p => typeof p.account === 'string' && !!p.account ? null : 'read 须 account',
  audit: p => typeof p.account === 'string' && !!p.account ? null : 'audit 须 account',
  configure: p => isObj(p.limits) && Object.values(p.limits).every(v => fin(v) && v >= 0)
    ? null : 'configure 须 limits 对象且值非负',
  settle: p => fin(p.equity) && p.equity >= 0 && dayOk(p.date) ? null : 'settle 须 equity≥0+合法 date',
  'preview-risk-evidence-import': p => Array.isArray(p.evidence) && p.evidence.length > 0
    ? null : '预检须 evidence 非空数组',
  'import-risk-evidence-batch': p => typeof p.previewId === 'string' && !!p.previewId &&
    Array.isArray(p.evidence) && p.evidence.length > 0 &&
    (p.evidenceCount === undefined || p.evidenceCount === p.evidence.length)
    ? null : '提交须 previewId+evidence 且条数与预检一致',
  'risk-evidence-status': p => typeof p.account === 'string' && !!p.account ? null : '须 account',
  historicalPaper: p => dayOk(p.date) && typeof p.account === 'string' && !!p.account
    ? null : '历史研究账户须 date+account（不得借现价）',
  historyRefresh: p => dayOk(p.from) && dayOk(p.to) && String(p.from) <= String(p.to)
    ? null : 'historyRefresh 须 from≤to 合法日期',
  breadth: p => dayOk(p.day) ? null : 'breadth 须合法 day',
  strategy36Observe: p => code6(p.code) && dayOk(p.date) ? null : '36规则观察须 code+date',
  ruleComparison: p => Array.isArray(p.systems) && p.systems.length >= 2 && !!p.sampleId
    ? null : '四体系对照须 systems≥2+同一 sampleId',
  source: p => controlledSourcePath(p.path)
    ? null : 'source 须解码后白名单前缀内受控路径（/V6_BO/、/docs/），拒穿越/编码/反斜杠',
  sourceAll: p => p.confirm === true &&
    (p.path === undefined || controlledSourcePath(p.path))
    ? null : '完整源码须 confirm=true 且 path（如给出）在白名单前缀内',
  sourceSave: p => typeof p.path === 'string' && hash64(p.hash) ? null : 'sourceSave 须 path+sha256 hash',
  devicePrune: p => p.confirm === true ? null : '清理设备须 confirm=true',
  pendingApprove: p => !!p.req && ['allowed', 'denied'].includes(p.decision) && p.confirm === true
    ? null : '审批须 req+decision(allowed/denied)+confirm',
  revoke: p => typeof p.deviceId === 'string' && p.deviceId.length >= 8 && p.confirm === true
    ? null : '撤销须完整 deviceId（禁短前缀）+confirm',
  authCode: p => ['edit', 'view'].includes(p.targetRole) ? null : '授权码须 targetRole edit/view',
  password: p => p.purpose === 'change-password' && !!p.ticket ? null : '改密须 purpose=change-password+ticket',
  viewPassword: p => p.purpose === 'change-password' && p.targetRole === 'view' && !!p.ticket
    ? null : '观看密码须 purpose+targetRole=view+ticket',
  bindPhone: p => typeof p.masked === 'string' && p.masked.includes('*') ? null : '绑手机只收脱敏 masked',
  config: p => Number.isSafeInteger(p.revision) && p.revision >= 0 && isObj(p.cfg)
    ? null : '保存配置须 revision(非负整数)+cfg 对象',
  unlock: p => p.purpose === 'unlock' ? null : '登录须 purpose=unlock（不收明文口令入参）',
  trust: p => typeof p.deviceId === 'string' && p.deviceId.length >= 8 ? null : '信任设备须完整 deviceId',
  setup: p => p.confirm === true ? null : '首次配置须 confirm=true',
  redeem: p => p.purpose === 'redeem' ? null : '授权码登录须 purpose=redeem',
  forgot: p => p.purpose === 'forgot' && typeof p.masked === 'string' && p.masked.includes('*')
    ? null : '找回须 purpose=forgot+脱敏 masked',
  verifyCode: p => ['forgot', 'bind-phone', 'change-password'].includes(p.purpose) && !!p.ticket
    ? null : '验码须 purpose 与 ticket 绑定（防串用）',
  resetPassword: p => p.purpose === 'reset-password' && !!p.ticket ? null : '重置须 purpose=reset-password+ticket',
};
function actionCheck(spec, p) {
  const action = p.action;
  if (action === undefined) return missing(spec, [`action（须为 ${spec.action}，无标识不分发）`]);
  if (action !== spec.action && action !== spec.action.split('.').pop())
    return rejected(spec, `动作串项：本条为 ${spec.action}，入参 ${action}`);
  const idErr = identityConflict(p);
  if (idErr) return rejected(spec, idErr);
  if (p.method !== undefined &&
      (typeof p.method !== 'string' || p.method.trim().toUpperCase() !== spec.method))
    return rejected(spec, `方法串项：本条 ${spec.method}，入参 ${p.method}`);
  if (p.route !== undefined && p.route !== spec.route)
    return rejected(spec, `路由串项：本条 ${spec.route}，入参 ${p.route}`);
  const role = normalizeRole(p.role);
  // batch70 FN051/FN052 源码读 GET 同样须 edit（与 C34 口径一致）
  const sensitiveRead = ['source', 'sourceAll'].includes(spec.action.split('.').pop());
  if ((spec.method === 'POST' || sensitiveRead) && role !== 'edit')
    return rejected(spec, `${sensitiveRead && spec.method !== 'POST' ? '受控源码读' : '写动作'}须 edit 角色，实际 ${p.role ?? '未标'}`);
  const domain = ACTION_DOMAIN[spec.action.split('.').pop()];
  const err = domain ? domain(p) : '该动作参数域未定义';
  if (err) return rejected(spec, err);
  if (spec.action === 'holdings.add' || spec.action === 'authority.read') {
    // 附带双账时做对账复核（旧契约 a/b 仍可达，但必须先过 action 标识）
    if (isObj(p.a) && isObj(p.b)) {
      const rec = T4.reconcileLedgers(p.a, p.b);
      if (!rec.ok) return rejected(spec, `双账对账不平：${rec.reason}`, rec);
      return passed(spec, { action: spec.action, route: spec.route, reconciled: true, diff: rec.diff });
    }
  }
  if (isObj(p.readback)) {
    const keys = ['code', 'qty', 'muted', 'locked', 'capital', 'initial', 'account', 'revision'];
    const mismatch = keys.filter(k => p[k] !== undefined && p.readback[k] !== undefined && p[k] !== p.readback[k]);
    if (mismatch.length) return rejected(spec, `回读不一致：${mismatch.join('、')}`);
    if (keys.some(k => p[k] !== undefined && p.readback[k] === p[k]))
      return passed(spec, { action: spec.action, route: spec.route, readbackVerified: true });
  }
  return result(spec, 'partial', '动作参数域校验通过；未真实执行/未回读，不冒充已完成',
    { action: spec.action, route: spec.route, frontendWhitelisted: permissionFor('edit', spec.method, spec.route).allow });
}

// 敏感字段类（FD057 等）：只验存在/格式/用途绑定，绝不回显原值。
function sensitiveFieldCheck(spec, p) {
  const v = p.value ?? p[spec.field];
  if (v === undefined || v === null || v === '') return missing(spec, [spec.field]);
  if (typeof v !== 'string' || v.length < 4) return rejected(spec, `${spec.field} 格式异常`);
  if (spec.field === 'code' && !/^\d{6}$/.test(v)) return rejected(spec, '授权码须六位数字');
  return result(spec, 'partial', '敏感字段存在且格式合法（原值不回显）；后端签发真伪未验',
    { field: spec.field, route: spec.route, masked: '•••已绑定' });
}

// ---- 逐条显式规格：研究类（metric/extra/strategyKind 逐条不同）----
const STUDY = {
  '04.a': { metric: '历史名册扫描覆盖率', extra: ['tradeDay', 'rosterCount'] },
  '04.b': { metric: '特殊状态覆盖率', extra: ['categories'] },
  '17.a': { metric: '冲高回落/假突破后效', extra: ['pattern'] },
  '27.a': { metric: '策略×环境矩阵格覆盖', extra: ['regimes', 'strategies'] },
  '28.a': { metric: '极端环境策略存活率', extra: ['regime'] },
  '31.a': { metric: '正式策略独立验证命中率', extra: ['strategies'], strategyKind: 'formal' },
  '31.b': { metric: '研究策略独立验证命中率', extra: ['strategies'], strategyKind: 'research' },
  '32.j': { metric: '六大形态可成交表现', extra: ['patterns', 'tradability'] },
  'STR05': { metric: '共振增益（同一样本对照）', extra: ['singleRatePct', 'combinedRatePct'] },
  '11.a': { metric: '普跌日策略集体退化', extra: ['breadthPct'] },
  '11.b': { metric: '普跌风险暴露/误选率', extra: ['exposurePct'] },
  '13.a': { metric: '普涨涨停排队买不进率', extra: ['limitUpCount'] },
  '14.b': { metric: '连续阴跌重复推荐失效率', extra: ['repeatCount'] },
  '30.d': { metric: '板块恢复顺序一致性', extra: ['sectors'] },
  '30.f': { metric: '核心股恢复顺序一致性', extra: ['codes'] },
  '30.g': { metric: '策略信号恢复顺序一致性', extra: ['strategies'] },
  '40.a': { metric: '容量/可成交执行率', extra: ['liquidityTier'] },
};

// ---- 逐条显式校验器（计算复核/状态判定）；level 逐条标注 ----
const V = (level, fn, passState) => ({ level, fn, passState });
const CUSTOM = {
  // 模块01 行情
  MD01: V('partial', (s, p) => {
    if (!Array.isArray(p.sources) || !p.sources.length) return missing(s, ['sources[]']);
    const bad = p.sources.filter(x => !x?.id || x.cost !== 'free' || x.license !== 'explicit' ||
      !fin(x.quotaUsed) || !fin(x.quotaLimit) || x.quotaUsed < 0 || x.quotaLimit <= 0);
    if (bad.length) return rejected(s, `逐源授权/额度未核清：${bad.map(x => x?.id ?? '?').join('、')}`);
    return passed(s, { sources: p.sources.length, allFreeLicensed: true });
  }),
  MD02: V('partial', (s, p) => {
    const r = T3.screenSources(p.sources);
    if (!Array.isArray(p.sources) || !p.sources.length) return missing(s, ['sources[]']);
    const noCoverage = p.sources.filter(x => !x?.markets?.length || !x?.exchanges?.length);
    if (noCoverage.length) return rejected(s, `覆盖维度缺失：${noCoverage.map(x => x?.id ?? '?').join('、')}`, r);
    return passed(s, { accepted: r.accepted.length, rejected: r.rejected.length });
  }),
  MD03: V('partial', (s, p) => {
    if (!Array.isArray(p.sources) || !p.sources.length) return missing(s, ['sources[]']);
    const bad = p.sources.filter(x => !fin(x?.freqMs) || x.freqMs <= 0 || !fin(x?.successRate) ||
      x.successRate < 0 || x.successRate > 1 || !Number.isSafeInteger(x?.consecutiveFailures) || x.consecutiveFailures < 0);
    if (bad.length) return rejected(s, '频率/成功率/连续故障参数域异常');
    return passed(s, { sources: p.sources.length, worstSuccessRate: Math.min(...p.sources.map(x => x.successRate)) });
  }),
  MD04: V('full', (s, p) => {
    const r = T1.splitLatency(p);
    if (!r.ok) return rejected(s, r.reason, r);
    if (fin(p.claimedTotalMs) && p.claimedTotalMs !== r.totalMs)
      return rejected(s, `声称总耗时 ${p.claimedTotalMs}≠复核 ${r.totalMs}`, r);
    return passed(s, r);
  }),
  MD05: V('full', (s, p) => {
    if (!Array.isArray(p.rows) || !p.rows.length) return missing(s, ['rows[]']);
    const r = T1.qualityRates(p.rows);
    if (r.judged === 0) return result(s, 'missing', '无有判据样本，过期率不显0', r);
    if (fin(p.claimedStaleRate) && Math.abs(p.claimedStaleRate - r.staleRate) > 1e-9)
      return rejected(s, '声称过期率与复核不符', r);
    return passed(s, r);
  }),
  MD06: V('full', (s, p) => {
    if (!Array.isArray(p.sources) || !p.sources.length) return missing(s, ['sources[]']);
    const r = T1.rankSources(p.sources);
    if (r.every(x => x.score === null)) return result(s, 'missing', '全部源质量判据缺失，不排序冒充', { ranked: r });
    return passed(s, { order: r.map(x => x.id ?? null), scores: r.map(x => x.score) });
  }),
  MD07: V('full', (s, p) => {
    if (!isObj(p.primary) && !isObj(p.backup)) return missing(s, ['primary/backup']);
    const r = T1.pickFresher(p.primary, p.backup, p.now, p.maxAgeMs);
    if (!r.value) return rejected(s, `主备均不可用：${r.reason}`, r);
    return passed(s, { from: r.from, code: r.value.code, quoteAt: r.value.quoteAt });
  }),
  MD08: V('full', (s, p) => {
    if (!Array.isArray(p.quotes) || !p.quotes.length) return missing(s, ['quotes[]']);
    const upstreams = new Set(p.quotes.map(q => q?.upstream ?? q?.source));
    if (p.quotes.length > 1 && upstreams.size < 2)
      return rejected(s, '校验源与主源同上游，未隔离，不算独立确认');
    const r = T3.fuseQuotes(p.quotes, p.now, p.tolPct, p.code);
    if (r.kind === 'missing') return rejected(s, `融合失败：${r.reason}`, r);
    return passed(s, r);
  }),
  MD09: V('full', (s, p) => {
    if (!isObj(p.state) || !['success', 'failure', 'probe'].includes(p.event)) return missing(s, ['state', 'event']);
    const r = T1.circuitStep(p.state, p.event === 'probe' ? undefined : p.event, p.now, p.opts);
    return passed(s, r);
  }),
  MD10: V('full', (s, p) => {
    if (!fin(p.used) || !fin(p.limit)) return missing(s, ['used', 'limit']);
    const gate = T1.quotaGate(p);
    const backoff = T1.backoffMs(p.attempt ?? 0, p.opts);
    if (!gate.allow) return result(s, 'executed', '额度门禁拒绝撞源（判定已执行）', { gate, backoffMs: backoff });
    return passed(s, { gate, backoffMs: backoff });
  }),
  MD11: V('partial', (s, p) => {
    if (!Array.isArray(p.snapshots) || p.snapshots.length < 2) return missing(s, ['snapshots[≥2]']);
    const key = x => `${x?.code}|${x?.day}|${x?.quoteAt}`;
    if (new Set(p.snapshots.map(key)).size !== 1)
      return rejected(s, '跨模块/设备快照口径不一致（代码/日/时点）');
    if (!code6(p.snapshots[0].code) || !dayOk(p.snapshots[0].day)) return rejected(s, '快照代码/日参数域异常');
    return passed(s, { shared: key(p.snapshots[0]), consumers: p.snapshots.length });
  }),
  MD12: V('full', (s, p) => {
    if (!Array.isArray(p.rows) || !p.rows.length) return missing(s, ['rows[]']);
    const r = T1.dedupeBatch(p.rows);
    return passed(s, { kept: r.kept.length, isolated: r.isolated.map(x => x.key), dedupRemoved: r.dedupRemoved });
  }),
  MD13: V('partial', (s, p) => {
    if (!fin(p.lastAt) || !fin(p.now) || !Number.isSafeInteger(p.rosterCount) || p.rosterCount <= 0 ||
        !Number.isSafeInteger(p.coveredCount) || p.coveredCount < 0)
      return missing(s, ['lastAt', 'now', 'rosterCount', 'coveredCount']);
    if (p.coveredCount > p.rosterCount) return rejected(s, '覆盖数超过名册数');
    const due = T3.scheduleDue(p.lastAt, p.now, 'full');
    const coveragePct = p.coveredCount / p.rosterCount * 100;
    if (fin(p.claimedCoveragePct) && Math.abs(p.claimedCoveragePct - coveragePct) > 0.11)
      return rejected(s, '声称覆盖率与复核不符', { coveragePct, due });
    return passed(s, { coveragePct, due, intervalMs: 600000 });
  }),
  MD14: V('full', (s, p) => {
    if (!Array.isArray(p.pages) || !fin(p.expectedTotal)) return missing(s, ['pages[]', 'expectedTotal']);
    const r = T1.pageGaps(p.pages, p.expectedTotal);
    if (r.missingPages === null) return rejected(s, r.reason, r);
    return passed(s, r);
  }),
  MD17: V('partial', (s, p) => {
    if (!Array.isArray(p.sources) || !p.sources.length) return missing(s, ['sources[]']);
    const bad = p.sources.filter(x => !x?.docUrl || x.license !== 'explicit' || x.cost !== 'free' ||
      !Number.isSafeInteger(x?.sampleSize) || x.sampleSize <= 0);
    if (bad.length) return rejected(s, '官方文档/授权/小样本证据不全');
    return passed(s, { sources: p.sources.length });
  }),
  MD18: V('partial', (s, p) => {
    if (!Array.isArray(p.tradingDays) || !Array.isArray(p.barDays) || !p.tradingDays.length)
      return missing(s, ['tradingDays[]', 'barDays[]']);
    if (!p.tradingDays.every(dayOk) || !p.barDays.every(dayOk)) return rejected(s, '日期参数域异常');
    const bars = new Set(p.barDays.map(d => String(d).replaceAll('-', '')));
    const gaps = p.tradingDays.filter(d => !bars.has(String(d).replaceAll('-', '')));
    return passed(s, { tradingDays: p.tradingDays.length, gaps, continuityPct: (1 - gaps.length / p.tradingDays.length) * 100 });
  }),
  MD26: V('full', (s, p) => {
    if (!Array.isArray(p.cases) || !p.cases.length) return missing(s, ['cases[{input,expected}]']);
    const wrong = p.cases.filter(c => T1.classifyState(c?.input) !== c?.expected);
    if (wrong.length) return rejected(s, `八态分态不符 ${wrong.length} 例`, { wrong: wrong.map(c => c.expected) });
    return passed(s, { cases: p.cases.length, states: [...new Set(p.cases.map(c => c.expected))] });
  }),
  MD27: V('partial', (s, p) => {
    if (!Array.isArray(p.indicators) || !p.indicators.length) return missing(s, ['indicators[]']);
    const bad = p.indicators.filter(x => !x?.id || !Array.isArray(x.deps) || !x.interface || !x.calc || !x.impact);
    if (bad.length) return rejected(s, '指标依赖/接口/计算/影响反查不全');
    const ids = new Set(p.indicators.map(x => x.id));
    const dangling = p.indicators.flatMap(x => x.deps.filter(d => !ids.has(d) && !String(d).startsWith('ext:')));
    if (dangling.length) return rejected(s, `依赖悬空：${dangling.join('、')}`);
    return passed(s, { indicators: p.indicators.length });
  }),
  SYS01: V('full', (s, p) => {
    if (typeof p.isTradingDay !== 'boolean' || (p.isTradingDay && !fin(p.minutes)))
      return missing(s, ['isTradingDay', 'minutes']);
    if (p.date !== undefined && !dayOk(p.date)) return rejected(s, '日期参数域异常');
    return passed(s, { phase: T1.sessionPhase(p) });
  }),
  SYS02: V('full', (s, p) => {
    if (!p.dataDay || !p.targetDay) return missing(s, ['dataDay', 'targetDay']);
    const r = T1.crossDayGuard(p);
    return result(s, 'executed', r.allow ? '同日且交易日，放行' : `拦截：${r.reason}`, r);
  }),
  SYS03: V('partial', (s, p) => {
    if (!Array.isArray(p.securities) || !p.securities.length) return missing(s, ['securities[]']);
    const seen = new Map();
    for (const x of p.securities) {
      if (!code6(x?.code) || !x?.name || !x?.market) return rejected(s, '证券标识须 code+name+market');
      const k = `${x.market}|${x.code}`;
      if (seen.has(k) && seen.get(k) !== x.name) return rejected(s, `同市场同代码异名：${k}`);
      seen.set(k, x.name);
    }
    return passed(s, { securities: p.securities.length });
  }),
  SYS04: V('partial', (s, p) => {
    if (!Array.isArray(p.roster) || !p.roster.length || !dayOk(p.day)) return missing(s, ['roster[]', 'day']);
    const bad = p.roster.filter(x => !code6(x?.code) || !dayOk(x?.validFrom) ||
      (x.validTo != null && (!dayOk(x.validTo) || String(x.validTo) < String(x.validFrom))) ||
      !['listed', 'ST', 'suspended', 'delisted'].includes(x?.status));
    if (bad.length) return rejected(s, '名册有效期/状态参数域异常');
    const active = p.roster.filter(x => String(x.validFrom) <= String(p.day) &&
      (x.validTo == null || String(p.day) <= String(x.validTo)));
    return passed(s, { roster: p.roster.length, activeOnDay: active.length });
  }),
  SYS13: V('partial', (s, p) => {
    if (!Array.isArray(p.anomalies) || !p.anomalies.length) return missing(s, ['anomalies[]']);
    const bad = p.anomalies.filter(x => !['quote', 'interface', 'indicator', 'strategy'].includes(x?.kind) ||
      x.isolated !== true || !x.reason);
    if (bad.length) return rejected(s, '异常未隔离或类别/原因缺失');
    return passed(s, { anomalies: p.anomalies.length, allIsolated: true });
  }),
  SYS38: V('partial', (s, p) => {
    if (!isObj(p.entry) || !fin(p.now)) return missing(s, ['entry', 'now']);
    if (p.entry.version !== undefined && p.currentVersion !== undefined && p.entry.version !== p.currentVersion)
      return rejected(s, '后台版本已变化，缓存不得复用');
    const r = T3.cacheGet(p.entry, p.now, p.ttl);
    if (r.kind === 'missing') return rejected(s, `缓存不可用：${r.reason}`, r);
    return passed(s, r);
  }),
  // 模块04 规则
  SYS05: V('partial', (s, p) => {
    if (!p.strategyVersion || !hash64(p.paramsHash) || !hash64(p.inputHash) || !hash64(p.outputHash) ||
        !hash64(p.replayOutputHash)) return missing(s, ['strategyVersion', 'paramsHash', 'inputHash', 'outputHash', 'replayOutputHash']);
    if (p.outputHash !== p.replayOutputHash) return rejected(s, '同输入复现输出不一致');
    return passed(s, { strategyVersion: p.strategyVersion, reproducible: true });
  }),
  SYS06: V('partial', (s, p) => {
    const need = ['signalId', 'code', 'day', 'hitCriteria', 'excludeCriteria', 'riskCriteria', 'notifyCriteria', 'freezeHash'];
    const miss = need.filter(k => p[k] === undefined || p[k] === null || p[k] === '');
    if (miss.length) return missing(s, miss);
    if (!code6(p.code) || !dayOk(p.day) || !hash64(p.freezeHash)) return rejected(s, '冻结信号代码/日/摘要参数域异常');
    return passed(s, { signalId: p.signalId, frozen: true });
  }),
  STR01: V('full', (s, p) => {
    if (!Array.isArray(p.items) || !p.items.length) return missing(s, ['items[{value,threshold,op,expected}]']);
    const judged = T2.judgeEvidence(p.items);
    const wrong = judged.filter((j, i) => p.items[i].expected !== undefined && j.status !== p.items[i].expected);
    if (wrong.length) return rejected(s, `命中/排除复算不符 ${wrong.length} 条`, { judged });
    if (judged.some(j => j.status === 'unknown'))
      return result(s, 'partial', '存在未知判据，不报命中结论', { judged });
    return passed(s, { judged, combined: T2.combineEvidence(judged) });
  }),
  EV01: V('partial', (s, p) => {
    if (!Array.isArray(p.patterns) || !Array.isArray(p.conditions)) return missing(s, ['patterns[]', 'conditions[]']);
    if (p.patterns.length !== 6) return rejected(s, `六大形态应为6，实际 ${p.patterns.length}`);
    if (p.conditions.length !== 6) return rejected(s, `量化六条件应为6，实际 ${p.conditions.length}`);
    const overlap = p.patterns.filter(x => p.conditions.includes(x));
    if (overlap.length) return rejected(s, `形态与条件混同：${overlap.join('、')}`);
    return passed(s, { patterns: 6, conditions: 6, separated: true });
  }),
  FLOW02: V('partial', (s, p) => chainCheck(s, p, ['scan', 'strategy'])),
  // 模块07 模拟/风险
  '12.a': V('partial', (s, p) => {
    if (!['buy', 'sell'].includes(p.side) || !fin(p.price)) return missing(s, ['side', 'price', 'limitUp', 'limitDown', 'volume']);
    const r = T4.limitFill(p.side, p.price, p.limitUp, p.limitDown, p.volume);
    if (r.reason === 'input-invalid') return rejected(s, '限价或成交量无效', r);
    if (r.fillable === null) return result(s, 'missing', '价量或成交依据不足，暂不放行', r);
    return result(s, 'executed', r.fillable ? '可成交判定通过' : `不可成交：${r.reason}`, r);
  }),
  C09: V('partial', (s, p) => {
    if (typeof p.muted !== 'boolean') return missing(s, ['muted（回读布尔）']);
    if (p.evidenceComplete !== true && p.claimSafe === true)
      return rejected(s, '风险证据缺失时不得报安全');
    if (p.patrolChecked !== true || p.notifyChecked !== true)
      return result(s, 'partial', '巡检与通知须分别核对，尚未齐', { muted: p.muted });
    return passed(s, { muted: p.muted, patrolChecked: true, notifyChecked: true });
  }),
  C27: V('partial', (s, p) => {
    if (!Array.isArray(p.ledgers) || p.ledgers.length < 2) return missing(s, ['ledgers[≥2]']);
    const kinds = p.ledgers.map(x => x?.kind);
    const ALLOWED = ['paper', 'declared', 'broker', 'research'];
    if (kinds.some(k => !ALLOWED.includes(k))) return rejected(s, '账本类别不在白名单 paper/declared/broker/research');
    if (new Set(kinds).size !== kinds.length) return rejected(s, '账本类别重复，疑似拼接');
    if (p.ledgers.some(x => x?.crossWrite === true)) return rejected(s, '账本间互写禁止');
    // 同账户/同日/同 revision/同指纹才可比;缺失不冒充已核
    for (const k of ['account', 'date', 'revision', 'fingerprint']) {
      const vals = p.ledgers.map(x => x?.[k] ?? x?.[k + 'Id']);
      if (vals.some(v => v == null || v === '')) return missing(s, [`ledgers[].${k}`]);
      if (new Set(vals.map(String)).size !== 1) return rejected(s, `账本 ${k} 不一致,不可比对`);
    }
    if (!hash64(String(p.ledgers[0].fingerprint))) return rejected(s, '账本指纹格式异常');
    return passed(s, { kinds, accountBound: true });
  }),
  C28: V('partial', (s, p) => {
    if (!p.previewId || !Array.isArray(p.evidence)) return missing(s, ['previewId', 'evidence[]']);
    const ids = p.evidence.map(x => x?.id);
    if (ids.some(x => !x) || new Set(ids).size !== ids.length) return rejected(s, '风险证据 id 缺失/重复提交');
    if (p.submittedPreviewId !== undefined && p.submittedPreviewId !== p.previewId)
      return rejected(s, '提交与预检身份不一致');
    return passed(s, { evidence: ids.length });
  }),
  SYS29: V('partial', (s, p) => {
    const need = ['cash', 'marketValue', 'equity', 'positionPct', 'maxPositionPct'];
    const miss = need.filter(k => !fin(p[k]));
    if (miss.length) return missing(s, miss);
    if ([p.cash, p.marketValue, p.equity].some(v => v < 0))
      return rejected(s, '资金字段负数');
    if (Math.abs(p.cash + p.marketValue - p.equity) >= 0.005)
      return rejected(s, `资金不守恒：cash+mv=${p.cash + p.marketValue}≠equity=${p.equity}`);
    const recomputed = p.equity > 0 ? p.marketValue / p.equity * 100 : null;
    if (recomputed == null || Math.abs(recomputed - p.positionPct) > 0.11)
      return rejected(s, `仓位自报 ${p.positionPct}%≠复算 ${recomputed == null ? '不可算' : recomputed.toFixed(2) + '%'}`);
    if (recomputed > p.maxPositionPct) return rejected(s, '仓位超上限');
    if (p.t1Violated === true) return rejected(s, 'T+1 约束被违反');
    return passed(s, { conserved: true, positionPct: p.positionPct });
  }),
  SYS41: V('partial', (s, p) => {
    if (!Array.isArray(p.positions) || !fin(p.netAssets)) return missing(s, ['positions[]', 'netAssets']);
    const r = T4.concentration(p.positions, p.netAssets);
    if (r.kind === 'missing') return rejected(s, `集中度不可算：${r.reason}`, r);
    if (p.announcementRiskChecked !== true)
      return result(s, 'partial', '集中度已复核，公告风险联动未核', r);
    return passed(s, r);
  }),
  STR03: V('full', (s, p) => {
    if (!Array.isArray(p.nav) || p.nav.length < 2 || !p.nav.every(v => fin(v) && v > 0))
      return missing(s, ['nav[≥2 正数]']);
    let peak = p.nav[0], peakIdx = 0, maxDd = 0, troughIdx = 0, ddPeakIdx = 0;
    p.nav.forEach((v, i) => {
      if (v > peak) { peak = v; peakIdx = i; }
      const dd = (v / peak - 1) * 100;
      if (dd < maxDd) { maxDd = dd; troughIdx = i; ddPeakIdx = peakIdx; }
    });
    if (fin(p.claimedMaxDrawdownPct) && Math.abs(p.claimedMaxDrawdownPct - maxDd) > 0.01)
      return rejected(s, `声称最大回撤 ${p.claimedMaxDrawdownPct}%≠复核 ${maxDd.toFixed(2)}%`, { maxDd });
    return passed(s, { maxDrawdownPct: maxDd, peakIdx: ddPeakIdx, troughIdx });
  }),
  STR06: V('partial', (s, p) => {
    if (!isObj(p.position) || !dayOk(p.today) || !fin(p.amount) || !['buy', 'sell'].includes(p.side))
      return missing(s, ['position', 'today', 'amount', 'side']);
    const sellable = T4.sellableQty(p.position, p.today);
    if (sellable === null) return rejected(s, 'T+1 可卖量不可判（入参异常）');
    if (p.suspended === true || p.limitLocked === true)
      return result(s, 'executed', '停牌/涨跌停锁定：不可成交', { sellable, fillable: false });
    const cost = T4.tradeCost(p.amount, p.side, p.rates || {});
    if (cost.kind === 'missing') return rejected(s, `费用不可算：${cost.reason}`);
    return passed(s, { sellable, cost: cost.value, commission: cost.commission, stamp: cost.stamp });
  }),
  EV05: V('partial', (s, p) => {
    if (!Array.isArray(p.alerts) || !p.alerts.length) return missing(s, ['alerts[]']);
    const bad = p.alerts.filter(x => !code6(x?.code) || !x?.source || !fin(x?.quoteAt) || !fin(x?.calcAt) || x.calcAt < x.quoteAt);
    if (bad.length) return rejected(s, '风险提示未逐笔绑定行情/来源/计算时点');
    return passed(s, { alerts: p.alerts.length });
  }),
  FLOW06: V('partial', (s, p) => chainCheck(s, p, ['evidence', 'risk'])),
  // 模块11 稳定/安全
  C13: V('partial', (s, p) => {
    const role = normalizeRole(p.role);
    if (p.role === undefined) return missing(s, ['role']);
    if (role === 'unknown') return rejected(s, '未知角色默认拒绝');
    if (p.action === 'logout' && p.clearedProtectedState !== true)
      return rejected(s, '退出后未清除受保护状态');
    if (p.staleResponseRestored === true) return rejected(s, '旧请求恢复了旧身份数据');
    return passed(s, { role, action: p.action ?? 'read' });
  }),
  C14: V('partial', (s, p) => {
    // batch70：须 edit（normalizeRole 口径，owner 不提权）且 steps 非空
    // 完整顺序才 partial；空 steps 不通过。判定未真实执行，不产 executed。
    if (normalizeRole(p.role) !== 'edit') return rejected(s, '口令安全流程须 edit 角色');
    const steps = ['verify-current', 'otp', 'change'];
    if (!Array.isArray(p.steps)) return missing(s, ['steps[]']);
    if (!p.steps.length) return rejected(s, '改密 steps 为空，不通过');
    if (JSON.stringify(p.steps) !== JSON.stringify(steps.slice(0, p.steps.length)))
      return rejected(s, '改密步骤乱序');
    if (p.claimedSuccess === true && p.steps.length < 3) return rejected(s, '未完成验证不得提示修改成功');
    if (p.purpose !== undefined && p.purpose !== 'change-password') return rejected(s, '验证码用途串用');
    return result(s, 'partial', '改密步骤顺序与角色校验通过；真实改密未执行/未回读', { stepsDone: p.steps.length });
  }),
  C15: V('partial', (s, p) => {
    if (!['approve', 'deny', 'revoke', 'prune'].includes(p.action)) return missing(s, ['action']);
    if (p.confirm !== true) return rejected(s, '设备变更须二次确认');
    if (!p.targetId || (p.action === 'revoke' && String(p.targetId).length < 8))
      return rejected(s, '目标标识缺失/短前缀');
    if (!Number.isSafeInteger(p.affectedCount) || p.affectedCount !== 1)
      return rejected(s, '返回计数应为1且须回读');
    if (p.readback !== true) return result(s, 'partial', '已确认计数，未回读设备列表', { action: p.action });
    return passed(s, { action: p.action, affectedCount: 1, readback: true });
  }),
  C16: V('partial', (s, p) => {
    if (typeof p.bound !== 'boolean') return missing(s, ['bound']);
    if (p.bound && (typeof p.masked !== 'string' || !p.masked.includes('*')))
      return rejected(s, '绑定手机只显脱敏');
    if (p.ownershipVerified === true) return rejected(s, 'ownershipVerified 契约恒 false');
    if (p.sentRealCode === true) return rejected(s, '隔离验证禁止实发验证码');
    return passed(s, { bound: p.bound, masked: p.masked ?? null });
  }),
  C34: V('partial', (s, p) => {
    if (normalizeRole(p.role) !== 'edit') return rejected(s, '受控源码仅 edit');
    const path = controlledSourcePath(p.path);
    if (!path)
      return rejected(s, '源码路径须解码后白名单前缀内（/V6_BO/、/docs/），拒 /etc/passwd、编码穿越、..、反斜杠');
    if (p.savedAsExample === true) return rejected(s, '不得抓取受控源码作页面示例/附件');
    return result(s, 'partial', '受控源码路径与角色校验通过；真实读取未执行', { path });
  }),
  C35: V('partial', (s, p) => {
    // batch70：须 edit 且 requests 非空、每项为对象且含 command 字符串才 partial。
    if (normalizeRole(p.role) !== 'edit') return rejected(s, '发布收件箱须 edit 角色');
    if (p.enqueued === true || p.commandTriggered === true)
      return rejected(s, '本阶段只对照流程，禁止入发布队列/触发命令');
    if (!Array.isArray(p.requests)) return missing(s, ['requests[]']);
    if (!p.requests.length ||
        !p.requests.every(r => isObj(r) && typeof r.command === 'string' && r.command.trim()))
      return rejected(s, 'requests 须非空且每项为含 command 字符串的对象');
    return result(s, 'partial', '发布请求结构与角色校验通过；未入队/未触发命令',
      { requests: p.requests.length, deployer: 'WorkBuddy-only' });
  }),
};
function chainCheck(spec, p, stages) {
  if (!p.sampleId || !Array.isArray(p.chain)) return missing(spec, ['sampleId', 'chain[]']);
  const byStage = new Map(p.chain.map(x => [x?.stage, x?.sampleId]));
  const bad = stages.filter(st => byStage.get(st) !== p.sampleId);
  if (bad.length) return rejected(spec, `全链标识不一致阶段：${bad.join('、')}`);
  return passed(spec, { sampleId: p.sampleId, stages });
}
// SYS 稳定类逐条证据规格（模块11 其余 26 条）
const SYS11 = {
  SYS07: ['recordId', 'version', 'firstKnownAt'], SYS09: ['idempotencyKey', 'attempts'],
  SYS10: ['checkpointId', 'resumedFrom', 'stateHash'], SYS11: ['backgroundRunning', 'lastScanAt'],
  SYS12: ['backlog', 'scanLatencyMs', 'starved'], SYS15: ['logSample'],
  SYS16: ['schemaVersion', 'slowQueries'], SYS17: ['archiveCount', 'capacityLimit', 'deduped'],
  SYS18: ['manifest'], SYS19: ['restoredAccount', 'restoredDevices'],
  SYS20: ['restoredRecords', 'restoredStrategies'], SYS21: ['seen', 'key', 'digest'],
  SYS22: ['writeConsistent', 'recoveredAt'], SYS25: ['editSession', 'viewSession'],
  SYS26: ['deviceA', 'deviceB', 'decision'], SYS27: ['deviceId', 'actorRole'],
  SYS28: ['realAccountIsolated', 'paperIsolated', 'notifyIsolated'],
  SYS30: ['cpuPct', 'memMb', 'diskMb', 'uptimeMs'], SYS31: ['entry', 'now'],
  SYS32: ['current', 'baseline'], SYS33: ['current', 'baseline'],
  SYS34: ['version', 'rollbackAvailable'], SYS35: ['bindingId', 'templateReadback'],
  SYS36: ['archiveBusy', 'homeBudgetMs'], SYS44: ['oldPackageMb', 'pathsChecked', 'secretsSeparated'],
  SYS49: ['current', 'baseline', 'timeoutCause'],
};
function sys11Check(spec, p) {
  const need = SYS11[spec.id] || [];
  const miss = need.filter(k => p[k] === undefined || p[k] === null || p[k] === '');
  if (miss.length) return missing(spec, miss);
  // batch70 值域：SYS07/SYS35 业务记录 ID 只验非空字符串（不再要求等于编号）；
  // SYS11 后台未运行不通过；SYS25 edit/view 会话须不同且非 expired。
  if (spec.id === 'SYS07' && !(typeof p.recordId === 'string' && p.recordId.trim()))
    return rejected(spec, 'recordId 须为非空字符串');
  if (spec.id === 'SYS35' && !(typeof p.bindingId === 'string' && p.bindingId.trim()))
    return rejected(spec, 'bindingId 须为非空字符串');
  if (spec.id === 'SYS11' && p.backgroundRunning !== true)
    return rejected(spec, 'backgroundRunning=false：关两端后后台未运行，不通过');
  if (spec.id === 'SYS25') {
    const okSess = v => typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'expired';
    if (!okSess(p.editSession) || !okSess(p.viewSession))
      return rejected(spec, 'edit/view 会话须为非空且非 expired');
    if (p.editSession === p.viewSession)
      return rejected(spec, 'edit/view 同一会话，角色隔离未证');
  }
  switch (spec.id) {
    case 'SYS09': {
      if (!Number.isSafeInteger(p.attempts) || p.attempts < 1) return rejected(spec, 'attempts 须正整数');
      const r = T6.idempotency(p.seen || {}, p.idempotencyKey, p.digest || 'd');
      return passed(spec, { attempts: p.attempts, idempotency: r.decision });
    }
    case 'SYS15': {
      const masked = T6.maskSensitive(isObj(p.logSample) ? p.logSample : { sample: p.logSample });
      return passed(spec, { masked: masked.value });
    }
    case 'SYS18': {
      const r = T6.backupManifest(p.manifest);
      if (!r.recoverable) return rejected(spec, '备份清单不可恢复', r);
      if (p.encrypted !== true || p.rotationChecked !== true)
        return result(spec, 'partial', '清单可恢复，加密/轮换未核', r);
      return passed(spec, r);
    }
    case 'SYS21': {
      const r = T6.idempotency(p.seen, p.key, p.digest);
      if (r.decision === 'reject' || r.decision === 'conflict') return rejected(spec, `幂等判定：${r.decision}`, r);
      return passed(spec, r);
    }
    case 'SYS26':
      if (p.deviceA === p.deviceB) return rejected(spec, '同出口设备未隔离');
      if (!['allowed', 'denied'].includes(p.decision)) return rejected(spec, '审批缺决策应拒绝');
      return passed(spec, { isolated: true, decision: p.decision });
    case 'SYS27':
      if (String(p.deviceId).length < 8) return rejected(spec, '禁止短前缀跨设备撤销');
      if (normalizeRole(p.actorRole) !== 'edit') return rejected(spec, '异常身份不得签码/撤销');
      return passed(spec, { deviceId: '•••', actorRole: 'edit' });
    case 'SYS28':
      if (!(p.realAccountIsolated && p.paperIsolated && p.notifyIsolated))
        return rejected(spec, '真实/模拟/通知/生产权限未隔离');
      return passed(spec, { isolated: true });
    case 'SYS31': {
      const r = T3.cacheGet(p.entry, p.now, p.ttl);
      if (r.kind === 'missing') return rejected(spec, `长稳缓存不可用：${r.reason}`, r);
      return passed(spec, r);
    }
    case 'SYS32': case 'SYS33': case 'SYS49': {
      const r = T4.regressionVerdict(p.current, p.baseline);
      if (!r.pass) return rejected(spec, `回归未通过：${r.reason}`, r);
      return passed(spec, r);
    }
    case 'SYS36':
      if (!fin(p.homeBudgetMs) || p.homeBudgetMs > 5000) return rejected(spec, '首页预算应 ≤5000ms');
      return passed(spec, { homeBudgetMs: p.homeBudgetMs, archiveBusy: p.archiveBusy });
    case 'SYS44':
      if (p.secretsSeparated !== true) return rejected(spec, '凭据与持仓未分存');
      if (!fin(p.oldPackageMb) || !Number.isSafeInteger(p.pathsChecked)) return rejected(spec, '旧包体积/路径核对参数域异常');
      return passed(spec, { oldPackageMb: p.oldPackageMb, pathsChecked: p.pathsChecked });
    default:
      return passed(spec, { evidenceFields: need });
  }
}

// ---- 规格构建：171 条高风险逐条 handler ----
export function semanticSpecFor(binding) {
  if (!binding) return null;
  if (!HIGH_RISK_MODULES.includes(binding.module)) {
    const extra = EXTRA_SPECS[binding.id];
    if (!extra) return null;
    return { id: binding.id, module: binding.module, title: binding.title,
      kind: 'extra', level: extra.level, passState: extra.passState };
  }
  const { id, title } = binding;
  const base = { id, module: binding.module, title };
  if (STUDY[id]) return { ...base, kind: 'study', level: 'partial', passState: 'partial',
    passReason: '样本证据与率值复核通过；研究本身未重跑，不冒充结论', ...STUDY[id] };
  if (CUSTOM[id]) return { ...base, kind: 'custom', level: CUSTOM[id].level,
    passState: CUSTOM[id].passState || 'executed' }; // 判定跑完=executed；层级partial另标，不等于正式验收
  if (SYS11[id]) return { ...base, kind: 'sys11', level: ['SYS32', 'SYS33'].includes(id) ? 'full' : 'partial',
    passState: 'executed' };
  const rt = title.match(/^(\/api\/\S+)\s+路由权限及异常边界\s+(.*)$/);
  if (rt) {
    const pairs = [...rt[2].matchAll(/(GET|POST)\s+([A-Z])/g)].map(m => ({ method: m[1], letter: m[2] }));
    return { ...base, kind: 'route', level: 'partial', route: rt[1], pairs };
  }
  const fd = title.match(/^(?:C\d+(?:、C\d+)*)\s+(GET|POST)\s+(\/api\/\S+)\s+(\S+)$/);
  if (fd) return { ...base, kind: 'sensitive-field', level: 'partial', method: fd[1], route: fd[2], field: fd[3] };
  const act = title.match(/^([A-Za-z][\w.-]*)\s*·.*?\b(GET|POST)\s+(\/api\/\S+)/);
  if (act) return { ...base, kind: 'action', level: 'partial', action: act[1], method: act[2], route: act[3] };
  return { ...base, kind: 'unclassified', level: 'generic' };
}

export function semanticHandlerFor(binding) {
  const spec = semanticSpecFor(binding);
  if (!spec) return null;
  const handler = (payload = {}) => {
    // batch21 B-H2：handler 内置 gate，不可绕过 dispatch 直调 handler
    // 喂信封拒绝/串项/模拟/矛盾载荷判通过。
    // batch70 窄豁免：SYS07.recordId/SYS35.bindingId 是业务记录 ID（非任务
    // 身份）、SYS26.decision='denied' 是合法拒绝证据——三字段先抽出由本条
    // 校验器按值域核，其余字段仍全量过 gate，不放宽其他信封/串项检查。
    let gatePayload = payload;
    if (isObj(payload)) {
      const exempt = { SYS07: 'recordId', SYS35: 'bindingId', SYS26: 'decision' }[spec.id];
      if (exempt && exempt in payload) {
        gatePayload = { ...payload };
        delete gatePayload[exempt];
      }
    }
    if (payload && typeof payload === 'object') {
      const gate = semanticsEntryGate(spec.id, gatePayload);
      if (!gate.ok) return rejected(spec, `入口gate拒绝：${gate.reason}`);
    } else if (payload != null && payload !== undefined) {
      return rejected(spec, '载荷必须是普通对象');
    }
    const p = isObj(payload) ? payload : {};
    if (p.itemId !== undefined && p.itemId !== spec.id)
      return rejected(spec, `编号串项：本条 ${spec.id}，入参 ${p.itemId}`);
    try {
      switch (spec.kind) {
        case 'study': return studyCheck(spec, p);
        case 'route': return routeCheck(spec, p);
        case 'action': return actionCheck(spec, p);
        case 'sensitive-field': return sensitiveFieldCheck(spec, p);
        case 'extra': return EXTRA_SPECS[spec.id].check(spec, p,
          { result, missing, rejected, passed, permissionFor, normalizeRole });
        case 'custom': return CUSTOM[spec.id].fn(spec, p);
        case 'sys11': return sys11Check(spec, p);
        default: return result(spec, 'missing', '该条尚未建逐项语义（generic），不冒充完成');
      }
    } catch (e) {
      return result(spec, 'rejected', `语义校验异常：${String(e?.message || e)}`);
    }
  };
  handler.spec = spec;
  return handler;
}

// 非高风险 329 条层级：独占 handler=partial（判定具体但未逐项核），共享=generic。
export function levelFor329(binding, handlerCounts) {
  const spec = semanticSpecFor(binding);
  if (spec) return spec.level;
  const n = handlerCounts?.get(`${binding.file}/${binding.handler}`) ?? 2;
  return n === 1 ? 'partial' : 'generic';
}
const validBinding = b => !!b && typeof b === 'object' &&
  !Array.isArray(b) && typeof b.file === 'string' &&
  typeof b.handler === 'string';
export function handlerCountsOf(bindings) {
  const m = new Map();
  // batch94: null/字符串/畸形条目此前抛错或把字符当绑定计数。
  if (!Array.isArray(bindings)) return m;
  for (const b of bindings) {
    if (!validBinding(b)) continue;
    m.set(`${b.file}/${b.handler}`, (m.get(`${b.file}/${b.handler}`) || 0) + 1);
  }
  return m;
}
export function semanticDistribution329(bindings) {
  const counts = handlerCountsOf(bindings);
  const dist = { full: 0, partial: 0, generic: 0, missing: 0 };
  const byModule = {};
  const rows = Array.isArray(bindings) ? bindings : [];
  let invalidEntries = Array.isArray(bindings) ? 0 : 1;
  for (const b of rows) {
    if (!validBinding(b)) { invalidEntries++; continue; }
    const lv = levelFor329(b, counts);
    dist[lv]++;
    byModule[b.module] ??= { full: 0, partial: 0, generic: 0, missing: 0, total: 0 };
    byModule[b.module][lv]++; byModule[b.module].total++;
  }
  return { total: rows.length - (invalidEntries -
      (Array.isArray(bindings) ? 0 : 1)), dist, byModule, invalidEntries };
}

// D 类 24 条外部阻断（docs/validation/fayo-takeover-batch1-20261218.md 逐条清单）
export const D24_ITEMS = [
  ['MD15', '01'], ['MD16', '01'], ['MD34', '02'], ['MD35', '02'], ['MD36', '02'],
  ['R24', '06'], ['FN063', '08'], ['FD008', '08'], ['FD009', '08'], ['FD010', '08'],
  ['FD011', '08'], ['FD012', '08'], ['SYS48', '08'], ['STR12', '08'], ['SYS46', '09'],
  ['SYS47', '10'], ['FN065', '11'], ['FN066', '11'], ['SYS43', '11'], ['SYS45', '11'],
  ['SITE01', '12'], ['SITE02', '12'], ['SITE03', '12'], ['SITE04', '12'],
].map(([id, module]) => ({ id, module, level: 'missing', reason: '外部阻断（授权/真机/自然交易/长周期），不冒充完成' }));

// 交接范围包括 423（A/B）、329（C）、24（D）及原表已签项。
// 423 分层：FD235=partial（字段渲染语义已挂载）；非 FD 188 条（generic148+missing40）
// 已逐项建语义规格并挂载 render423（muse-semantics-423.mjs，第二批）=partial；
// 真实回包/真机/后端执行未验，partial 不冒充正式签收。
const SEM423 = new Set(SEMANTICS_423_IDS);
export function audit1229(input = {}) {
  // batch94 防御 + 独立审查B originalRows 逐号对账合并：null/
  // 非数组清单降空计 invalidEntries；无原表时 signedCount
  // 非法回退 453 登记口径（batch94），带原表对账时 signedCount
  // 必须是非负安全整数否则抛错（B，防错数冒充对账通过）。
  let { fourStateItems = [], bindings329 = [], signedCount = 453,
    originalRows } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  let invalidEntries = 0;
  if (!Array.isArray(fourStateItems)) { invalidEntries++; fourStateItems = []; }
  if (!Array.isArray(bindings329)) { invalidEntries++; bindings329 = []; }
  if (!Number.isSafeInteger(signedCount) || signedCount < 0 ||
      signedCount > 5000) {
    if (originalRows !== undefined)
      throw new TypeError('已签汇总数必须是非负安全整数');
    signedCount = 453;
  }
  const items = [];
  for (const x of fourStateItems) {
    if (!x || typeof x !== 'object' || typeof x.id !== 'string') {
      invalidEntries++; continue;
    }
    const isFd = x.id.startsWith('FD');
    const level = isFd || SEM423.has(x.id) ? 'partial' : x.state === 'done-view' ? 'generic' : 'missing';
    items.push({ id: x.id, module: x.module, ledger: '423', state423: x.state, level,
      reason: isFd ? '字段来源/含义/类型/单位/时效元数据+渲染校验已挂载；后端真伪/实发未验'
        : SEM423.has(x.id) ? '逐项语义规格+专属复核+挂载渲染已实现；真实回包/真机/后端未验'
        : level === 'generic' ? '已完成视图层但未逐项语义核查，generic 不冒充完成'
        : `${x.state}：未实现/未验证` });
  }
  const counts = handlerCountsOf(bindings329);
  for (const b of bindings329) {
    if (!validBinding(b) || typeof b.id !== 'string') {
      invalidEntries++; continue;
    }
    const level = levelFor329(b, counts);
    items.push({ id: b.id, module: b.module, ledger: '329', handler: `${b.file}/${b.handler}`, level,
      reason: HIGH_RISK_MODULES.includes(b.module) ? '高风险模块逐条语义 handler'
        : level === 'partial' ? '独占 handler，判定具体但未逐项核'
        : '共享通用 handler，未逐项语义核，generic 不冒充完成' });
  }
  for (const d of D24_ITEMS) items.push({ ...d, ledger: 'D24' });
  const byId = new Map();
  for (const item of items) {
    if (typeof item.id !== 'string' || !item.id.trim() || item.id !== item.id.trim())
      throw new TypeError('任务缺少有效原编号');
    if (byId.has(item.id)) throw new Error('任务分组存在重复编号：' + item.id);
    byId.set(item.id, item);
  }

  // 兼容只传汇总数的旧调用。无原表时只保留未核汇总，不能生成逐号记录。
  let unresolvedSignedCount = signedCount;
  if (originalRows !== undefined) {
    if (!Array.isArray(originalRows)) throw new TypeError('原始台账必须是行数组');
    const seen = new Set();
    let signed = 0;
    for (const row of originalRows) {
      const id = row?.['编号'];
      const criterion = row?.['独立验收对象'];
      const status = row?.['核对状态'];
      if (typeof id !== 'string' || !/^(?:[A-Z]+[0-9]+|[0-9]+\.[a-z]+)$/.test(id)
        || typeof criterion !== 'string' || !criterion.trim()
        || typeof status !== 'string' || !status.trim())
        throw new TypeError('原始行缺少有效编号、验收对象或核对状态');
      if (seen.has(id)) throw new Error('原始台账编号重复：' + id);
      seen.add(id);
      const item = byId.get(id);
      if (status === '正式验收') {
        if (!isOriginalTaskId(id)) throw new Error('已签编号不在原表：' + id);
        if (item) throw new Error('已签编号与待核分组冲突：' + id);
        signed++;
        items.push({ id, module: null, ledger: 'signed453', level: 'missing',
          criterion, sourceStatus: status, reason: '沿用原表签收范围，本次未重验原业务' });
      } else {
        if (!item) throw new Error('原编号未列入待核分组：' + id);
        item.criterion = criterion;
        item.sourceStatus = status;
      }
    }
    for (const id of byId.keys())
      if (!seen.has(id)) throw new Error('待核分组包含原表以外编号：' + id);
    if (signed !== signedCount)
      throw new Error('原表已签数与交接汇总不符：' + signed + ' / ' + signedCount);
    unresolvedSignedCount = 0;
  }
  const dist = { full: 0, partial: 0, generic: 0, missing: 0 };
  const byLedger = {};
  for (const it of items) {
    dist[it.level]++;
    byLedger[it.ledger] ??= { full: 0, partial: 0, generic: 0, missing: 0, total: 0 };
    byLedger[it.ledger][it.level]++; byLedger[it.ledger].total++;
  }
  if (unresolvedSignedCount) {
    dist.missing += unresolvedSignedCount;
    byLedger.signed453 = { full: 0, partial: 0, generic: 0,
      missing: unresolvedSignedCount, total: unresolvedSignedCount };
  }
  return {
    total: items.length + unresolvedSignedCount, identifiedCount: items.length,
    identityStatus: originalRows === undefined ? 'unverified-no-original-rows' : 'matched-supplied-rows',
    unresolvedSignedCount, dist, byLedger, items, invalidEntries,
    note: '分布统计含未逐号核对的历史汇总。full 仅指判定规格层，正式签收归主工程。',
  };
}

// 红方探针：同 handler 兄弟编号喂同一载荷，输出（除编号/标题外）是否可区分。
export function probeIndistinguishable(bindings, dispatchFn, payload) {
  const groups = new Map();
  if (!Array.isArray(bindings) || typeof dispatchFn !== 'function')
    return [];
  for (const b of bindings) {
    if (!validBinding(b)) continue;
    const k = `${b.file}/${b.handler}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  const strip = r => JSON.stringify({ state: r.state, ok: r.ok, output: r.output ?? r.computed ?? null, reason: r.reason });
  const rows = [];
  for (const [handler, bs] of groups) {
    if (bs.length < 2) continue;
    const rs = bs.map(b => dispatchFn(b.id, structuredClone(payload)));
    rows.push({ handler, count: bs.length, executed: rs.filter(r => r.state === 'executed').length,
      distinctOutputs: new Set(rs.map(strip)).size });
  }
  return rows.sort((a, b) => b.count - a.count);
}
