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
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(s)) return false;
  return new Date(s.slice(0, 10) + 'T00:00:00Z').toISOString().slice(0, 10) ===
    s.slice(0, 10);
}

// 拒绝语义单一真源：后端用 ok/error/locked/stale/status/success/denied/
// httpStatus/errno/ret 任一表达拒绝/锁定/过期，前端都不得报正常。
export function payloadRejection(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  if (p.locked) return 'locked';
  if (p.stale) return 'stale';
  const st = typeof p.status === 'string' ? p.status.trim().toLowerCase() : '';
  if (st === 'locked') return 'locked';
  if (st === 'stale' || st === 'expired') return 'stale';
  if (['error','failed','failure','rejected','denied','permission-denied',
       'invalid','missing','unauthorized','forbidden'].includes(st))
    return 'rejected';
  if (p.denied) return 'rejected';
  if ('success' in p && !(p.success === true || p.success === 1 ||
      ['true','1','yes','ok'].includes(String(p.success).trim().toLowerCase())))
    return 'rejected';
  const http = p.httpStatus ?? p.statusCode;
  if (typeof http === 'number' && http >= 400) return 'rejected';
  if (typeof p.errno === 'number' && p.errno !== 0) return 'rejected';
  if (typeof p.ret === 'number' && p.ret < 0) return 'rejected';
  if (isRejectedOk(p)) return 'rejected';
  if (isMeaningfulValue(p.error)) return 'rejected';
  return null;
}
export const todayShanghai = () => {
  try { return new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
};
