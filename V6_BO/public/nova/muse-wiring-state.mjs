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
    ['true', '1', 'yes', 'ok'].includes(String(p.ok).trim().toLowerCase()));
// 判断依据的否定语：出现即不算依据
export const isNegativeBasisText = (t) =>
  /未判定|待判定|无证据|没有依据|证据不足|缺失|未知|暂无|暂缺|待核实|未通过|不成立|已失效|无信号|未满足|无数据|无法判断|不确定|no evidence|pending|unverified|missing|unknown|none|n\/a|^\s*无\s*$/i
    .test(String(t));
// 严格日期：YYYY-MM-DD，可带 T/空格 HH:MM[:SS]，拒绝垃圾后缀与非法日历日
export function isStrictDateString(v) {
  const s = String(v ?? '');
  const m = s.match(/^\d{4}-\d{2}-\d{2}(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  if (!m) return false;
  if (m[1] !== undefined && (+m[1] > 23 || +m[2] > 59 ||
      (m[3] !== undefined && +m[3] > 59))) return false;
  return new Date(s.slice(0, 10) + 'T00:00:00Z').toISOString().slice(0, 10) ===
    s.slice(0, 10);
}

// 拒绝语义单一真源：后端用 ok/error/locked/stale/status/success/denied/
// httpStatus/errno/ret 任一表达拒绝/锁定/过期，前端都不得报正常。
export function payloadRejection(p, depth = 0) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const norm = (v) => String(v).replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - (c <= 'ｚ' ? 0xfee0 : 0xfee0)))
    .trim().toLowerCase();
  const truthy = (v) => v === true || v === 1 ||
    (typeof v === 'string' && ['true','1','yes'].includes(norm(v)));
  if (truthy(p.locked) || truthy(p.isLocked)) return 'locked';
  if (truthy(p.stale) || truthy(p.isStale) || truthy(p.expired)) return 'stale';
  if (truthy(p.failed) || truthy(p.isError) || truthy(p.hasError) ||
      truthy(p.denied)) return 'rejected';
  for (const key of ['status', 'state', 'result']) {
    const v = p[key];
    if (v === false || v === 0 || (typeof v === 'number' && v < 0))
      return 'rejected';
    if (typeof v === 'number' && v >= 400) return 'rejected';
    if (typeof v === 'string') {
      const st = norm(v);
      if (st === 'locked') return 'locked';
      if (['stale','expired','timeout'].includes(st)) return 'stale';
      if (['error','failed','failure','fail','rejected','denied',
           'permission-denied','invalid','missing','unauthorized',
           'forbidden','cancelled','canceled','blocked','not-found',
           'notfound'].includes(st) || /^\d{3}$/.test(st) && +st >= 400)
        return 'rejected';
    }
  }
  if ('success' in p && !(p.success === true || p.success === 1 ||
      ['true','1','yes','ok'].includes(norm(p.success))))
    return 'rejected';
  const num = (v) => typeof v === 'number' && Number.isFinite(v) ? v
    : (typeof v === 'string' && /^\s*-?\d+(\.\d+)?/.test(v)
        ? Number(v.match(/^\s*-?\d+(\.\d+)?/)[0]) : null);
  const http = num(p.httpStatus ?? p.statusCode);
  if (http !== null && http >= 400) return 'rejected';
  for (const key of ['errno','errCode','errorCode']) {
    if (!(key in p) || p[key] == null || p[key] === '' || p[key] === 0 ||
        p[key] === '0') continue;
    return 'rejected';
  }
  const ret = num(p.ret); if (ret !== null && ret < 0) return 'rejected';
  if ('code' in p) {
    const c = p.code;
    if (typeof c === 'number' && Number.isFinite(c) && c !== 0 && c !== 200 &&
        !/^\d{6}$/.test(String(c))) return 'rejected';
    if (typeof c === 'string') {
      const cs = norm(c);
      if (/^(error|failed|failure|denied|invalid|unauthorized|forbidden|rejected)$/.test(cs) ||
          /^err[_-]/.test(cs) ||
          (/^-?\d+$/.test(cs) && cs !== '0' && cs !== '200' &&
           !/^\d{6}$/.test(cs))) return 'rejected';
    }
  }
  if (isRejectedOk(p)) return 'rejected';
  if (isMeaningfulValue(p.error) && norm(p.error) !== 'none' &&
      p.error !== false) return 'rejected';
  if (depth === 0) for (const key of ['data','result']) {
    const inner = p[key];
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      const r = payloadRejection(inner, 1);
      if (r) return r;
    }
  }
  return null;
}
export const todayShanghai = () => {
  try { return new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
};
