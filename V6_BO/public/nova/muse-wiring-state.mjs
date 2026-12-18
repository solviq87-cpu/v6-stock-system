// 状态语义单一真源（架构根因整改）：反复出现的「空/否定/拒绝报正常」
// 源于各模块自写 truthiness/meaningful 判定。统一收敛于此，禁止再各写一份。
export function isMeaningfulValue(v, seen = new WeakSet()) {
  if (v == null) return false;
  if (typeof v === 'string') return /[\p{L}\p{N}]/u.test(v);
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'boolean') return true;
  if (Array.isArray(v)) {
    if (seen.has(v)) return false;
    seen.add(v);
    const r = v.some((x) => isMeaningfulValue(x, seen));
    seen.delete(v);
    return r;
  }
  if (typeof v === 'object') {
    if (v instanceof Date) return Number.isFinite(v.getTime());
    if (seen.has(v)) return false;
    seen.add(v);
    const r = Object.values(v).some((x) => isMeaningfulValue(x, seen));
    seen.delete(v);
    return r;
  }
  return false;
}
// ok 字段存在且非明确真值一律拒绝（0/-1/'fail'/'false'/null/{} 等）
export const isRejectedOk = (p) => !!p && typeof p === 'object' && 'ok' in p &&
  !(p.ok === true || p.ok === 1 ||
    ['true', '1', 'yes', 'ok', 'success', 'succeeded'].includes(String(p.ok).trim().toLowerCase()));
// 判断依据的否定语：出现即不算依据
export const isNegativeBasisText = (t) =>
  /未判定|待判定|无证据|没有依据|无依据|依据不足|证据不足|证据不充分|缺乏证据|缺失|未知|暂无|暂缺|待核实|待验证|未验证|未通过|不成立|已失效|无信号|未满足|无数据|没有数据|无法判断|无法确认|不确定|insufficient evidence|no evidence|no data|not verified|pending|unverified|missing|unknown|none|null|undefined|n\/a|^\s*(无|-{1,2})\s*$/i
    .test(String(t));
// 严格日期：YYYY-MM-DD，可带 T/空格 HH:MM[:SS]，拒绝垃圾后缀与非法日历日
export function isStrictDateString(v) {
  const s = String(v ?? '');
  const m = s.match(/^(\d{4})-\d{2}-\d{2}(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])(\d{2}):?(\d{2}))?)?$/);
  if (!m || m[1] === '0000') return false;
  if (m[2] !== undefined && (+m[2] > 23 || +m[3] > 59 ||
      (m[4] !== undefined && +m[4] > 59))) return false;
  if (m[5] !== undefined && (+m[6] > 14 || +m[7] > 59 ||
      (+m[6] === 14 && +m[7] !== 0))) return false;
  return new Date(s.slice(0, 10) + 'T00:00:00Z').toISOString().slice(0, 10) ===
    s.slice(0, 10);
}

// 拒绝语义单一真源：后端用 ok/error/locked/stale/status/success/denied/
// httpStatus/errno/ret 任一表达拒绝/锁定/过期，前端都不得报正常。
// 架构收敛：键名与值统一归一（大小写/全角/零宽/同形字），递归全部嵌套
// 对象/数组（不再只认白名单嵌套键），getter 抛错降级为 error 不崩溃。
// 契约：数组元素是业务行，行内 status/state/code 是行字段不算信封拒绝，
// 但行内 ok/success/error/locked 等强信封标志仍判拒绝。
const HOMO = { 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'i','ј':'j','ѕ':'s','һ':'h','к':'k','м':'m','н':'h','т':'t','в':'b','ο':'o','α':'a','е':'e' };
const normText = (v) => String(v).replace(/[\u200b-\u200d\ufeff]/g, '')
  .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .split('').map((c) => HOMO[c] || HOMO[c.toLowerCase()] || c).join('')
  .trim().toLowerCase();
const normKey = (k) => normText(k).replace(/[^a-z0-9]/g, '');
export function payloadRejection(p, depth = 0, seen = new WeakSet(), inRow = false) {
  if (Array.isArray(p)) {
    if (depth > 12 || seen.has(p)) return null;
    seen.add(p);
    try {
      for (const x of p) { const r = payloadRejection(x, depth + 1, seen, true); if (r) return r; }
      return null;
    } finally { seen.delete(p); }
  }
  if (!p || typeof p !== 'object') return null;
  if (depth > 12 || seen.has(p)) return null;
  seen.add(p);
  try {
    // 归一键视图：OK/Status/全角/零宽键名与小写等价；getter 抛错即拒绝
    const view = {};
    let keys = [];
    try { keys = Object.keys(p); } catch { return 'error'; }
    for (const k of keys) {
      let v; try { v = p[k]; } catch { return 'error'; }
      const nk = normKey(k);
      if (!(nk in view)) view[nk] = v;
    }
    // 不可枚举 getter 同样探：信封键直读，抛错即 error
    for (const k of ['ok','error','locked','stale','status','success','allowed','denied','expired','failed']) {
      if (k in view) continue;
      let v; try { v = p[k]; } catch { return 'error'; }
      if (v !== undefined) view[k] = v;
    }
    const norm = normText;
    const truthy = (v, words = []) => v === true || v === 1 ||
      (typeof v === 'string' && ['true','1','yes','y','on', ...words].includes(norm(v)));
    if (truthy(view.locked, ['locked']) || truthy(view.islocked, ['locked'])) return 'locked';
    if (truthy(view.stale, ['stale']) || truthy(view.isstale, ['stale']) ||
        truthy(view.expired, ['expired','stale'])) return 'stale';
    if (truthy(view.failed, ['failed','failure']) || truthy(view.iserror, ['error']) ||
        truthy(view.haserror, ['error']) || truthy(view.errorflag, ['error']) ||
        truthy(view.denied, ['denied']) || truthy(view.permissiondenied, ['denied']) ||
        truthy(view.unauthorized, ['unauthorized']) || truthy(view.forbidden, ['forbidden']) ||
        truthy(view.blocked, ['blocked'])) return 'rejected';
    if ('allowed' in view && view.allowed !== undefined && !(view.allowed === true || view.allowed === 1 ||
        ['true','1','yes'].includes(norm(view.allowed)))) return 'rejected';
    for (const key of inRow ? [] : ['status', 'state', 'result']) {
      const v = view[key];
      if (v === false || v === 0 || (typeof v === 'number' && v < 0)) return 'rejected';
      if (typeof v === 'number' && v >= 400) return 'rejected';
      if (typeof v === 'string') {
        const raw = v.trim();
        if (/已锁定|账户锁定|账号锁定/.test(raw)) return 'locked';
        if (/已过期|过期|超时/.test(raw)) return 'stale';
        if (/失败|无权限|拒绝|未授权|禁止|错误|异常/.test(raw)) return 'rejected';
        const st = norm(v).replace(/[_\s]+/g, '-').replace(/[!。.:：]+$/, '');
        if (/(^|-)locked(-|$)|account-locked/.test(st)) return 'locked';
        if (/(^|-)(stale|expired|timeout|timed-out)(-|$)/.test(st)) return 'stale';
        const httpM = st.match(/^(?:http-?)?(\d{3})(?:-|$|:)/);
        if (httpM && +httpM[1] >= 400) return 'rejected';
        if (/(^|-)(error|errors|failed|failure|fail|rejected|denied|permission-denied|access-denied|invalid|missing|unauthorized|unauthorised|forbidden|cancelled|canceled|blocked|not-found|exception|err|not-ok|unsuccessful)(-|$|:)/.test(st))
          return 'rejected';
      }
    }
    if ('success' in view && view.success !== undefined && !(view.success === true || view.success === 1 ||
        ['true','1','yes','ok','success','succeeded','成功'].includes(norm(view.success))))
      return 'rejected';
    if ('ok' in view && view.ok !== undefined && !(view.ok === true || view.ok === 1 ||
        ['true','1','yes','ok','success','succeeded','成功'].includes(norm(view.ok))))
      return 'rejected';
    const num = (v) => typeof v === 'number' && Number.isFinite(v) ? v
      : (typeof v === 'string' && /^\s*-?\d+(\.\d+)?/.test(v)
          ? Number(v.match(/^\s*-?\d+(\.\d+)?/)[0])
          : (typeof v === 'string' && /(\d{3})/.test(v) && /http/i.test(v)
              ? Number(v.match(/(\d{3})/)[1]) : null));
    const http = num(view.httpstatus ?? view.statuscode);
    if (http !== null && http >= 400) return 'rejected';
    for (const key of ['errno','errcode','errorcode']) {
      if (!(key in view) || view[key] == null || view[key] === '' || view[key] === false ||
          view[key] === 0 || view[key] === '0' || view[key] === '0.0') continue;
      return 'rejected';
    }
    const ret = inRow ? null : num(view.ret); if (ret !== null && ret < 0) return 'rejected';
    if (!inRow && 'code' in view) {
      const c = view.code;
      if (typeof c === 'number' && Number.isFinite(c) && c !== 0 &&
          !(c >= 200 && c <= 299) && !/^\d{6}$/.test(String(c))) return 'rejected';
      if (typeof c === 'string') {
        const cs = norm(c);
        if (/^(error|failed|failure|denied|invalid|unauthorized|unauthorised|forbidden|rejected|timeout|timed-out|exception)$/.test(cs) ||
            /^e(rr)?[_-]/.test(cs) || /^e(rr)?\d+$/.test(cs) ||
            (/^-?\d+$/.test(cs) && cs !== '0' && !(+cs >= 200 && +cs <= 299) &&
             !/^\d{6}$/.test(cs))) return 'rejected';
      }
    }
    const err = view.error;
    if (err !== false && err !== 0 && err != null &&
        !(typeof err === 'string' && ['none','null','0','false',''].includes(norm(err))) &&
        isMeaningfulValue(err)) return 'rejected';
    // 递归全部嵌套对象/数组（信封外嵌套拒绝同样不得报正常）
    for (const k of keys) {
      let inner; try { inner = p[k]; } catch { return 'error'; }
      if (inner && typeof inner === 'object') {
        const r = payloadRejection(inner, depth + 1, seen, inRow);
        if (r) return r;
      }
    }
    return null;
  } finally { seen.delete(p); }
}
export const todayShanghai = () => {
  try { return new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
};
