// 状态语义单一真源（架构根因整改）：反复出现的「空/否定/拒绝报正常」
// 源于各模块自写 truthiness/meaningful 判定。统一收敛于此，禁止再各写一份。
export function isMeaningfulValue(v, seen = new WeakSet()) {
  if (v == null) return false;
  if (typeof v === 'string') return /[\p{L}\p{N}]/u.test(v);
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'boolean') return true;
  if (typeof v === 'bigint') return true;
  if (v instanceof Error) return true;
  if (Array.isArray(v)) {
    if (seen.has(v)) return false;
    seen.add(v);
    const r = v.some((x) => isMeaningfulValue(x, seen));
    seen.delete(v);
    return r;
  }
  if (typeof v === 'object') {
    if (v instanceof Date) return Number.isFinite(v.getTime());
    if (v instanceof Map || v instanceof Set) return v.size > 0;
    if (seen.has(v)) return false;
    seen.add(v);
    const r = Object.values(v).some((x) => isMeaningfulValue(x, seen));
    seen.delete(v);
    return r;
  }
  return false;
}
// ok 字段存在且非明确真值一律拒绝（0/-1/'fail'/'false'/null/{} 等）；
// 数组/对象/bigint/function 冒充真值（ok:['true']）同样拒绝，只认标量真值。
export const isRejectedOk = (p) => !!p && typeof p === 'object' && 'ok' in p &&
  !(p.ok === true || p.ok === 1 ||
    (typeof p.ok === 'string' &&
      ['true', '1', 'yes', 'ok', 'success', 'succeeded']
        .includes(normalizeConfusableText(p.ok).trim().toLowerCase())));
// 判断依据的否定语：出现即不算依据
export const isNegativeBasisText = (t) =>
  /未判定|待判定|无证据|没有证据|没有依据|无依据|依据不足|证据不足|证据不充分|缺乏证据|缺乏依据|待确认|未确认|无法核实|无法验证|尚待确认|证据缺失|依据缺失|缺失|未知|暂无|暂缺|待核实|待验证|未验证|未通过|不成立|已失效|无信号|未满足|无数据|没有数据|无法判断|无法确认|不确定|依据不充分|证据尚不充分|样本不足|数据不足|尚无结论|结论待定|未核实|尚未核实|未经验证|没有通过|依据薄弱|证据欠缺|依据欠缺|尚未证实|未证实|有待观察|无法得出结论|不能确认|缺少依据|缺少证据|依据未明|证据未明|暂不能判断|不能判断|结论不明确|结论未明|尚不能确认|inconclusive|not enough evidence|awaiting verification|tbd|insufficient[-\s]evidence|insufficient[-\s]data|no[-\s]evidence|no[-\s]conclusive[-\s]evidence|evidence[-\s]is[-\s]weak|weak[-\s]evidence|insufficient[-\s]basis|no[-\s]basis|unconfirmed|pending[-\s]confirmation|no data|not verified|pending|unverified|missing|unknown|none|null|undefined|n\/a|^\s*(无|-{1,2})\s*$/i
    .test(normalizeConfusableText(t));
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
const HOMO = { 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'i','ј':'j','ѕ':'s','һ':'h','к':'k','м':'m','н':'h','т':'t','в':'b','ο':'o','α':'a','е':'e','τ':'t','κ':'k','ν':'v','ρ':'p','χ':'x','ω':'w','ι':'i','ѕ':'s','ԁ':'d','ɡ':'g','ⅼ':'l' };
// Unicode 归一单一真源：NFKC（𝐨𝐤/ⓞⓚ/全角→ok）+ 去重音（ók/töken/pässword/
// fàiled→ok/token/password/failed）+ 零宽剥离 + 同形字表。信封键/值、
// 敏感键、脱敏文本同口径共用，禁止各模块自写一份。
export const normalizeConfusableText = (v) => String(v)
  .normalize('NFKC')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u200b-\u200d\ufeff]/g, '')
  .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .split('').map((c) => HOMO[c] || HOMO[c.toLowerCase()] || c).join('');
export const normalizeEnvelopeKey = (k) => normalizeConfusableText(k).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
// 负向标志真值单一真源：标志存在且非明确否定值即视为成立（locked:2/-1/'blocked!' 不漏）；
// 明确否定词表按标志语义给出（unlocked/fresh/allowed/passed 等不误伤）。
const FLAG_FALSEY = new Set(['false','0','no','n','off','none','null','undefined','','ok','success','succeeded','passed','pass','allowed','granted','unlocked','notlocked','fresh','notstale','notexpired','valid','unblocked','notblocked','notdenied','notfailed','enabled','available','正常','未锁定','未过期','已通过','成功']);
export function isTruthyFlag(v) {
  if (v == null || v === false || v === 0) return false;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'string') {
    const t = normalizeConfusableText(v).trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    return t !== '' && !FLAG_FALSEY.has(t);
  }
  if (typeof v === 'boolean') return v;
  if (typeof v === 'bigint') return v !== 0n; // locked:1n/revoked:1n 非布尔真值不漏
  if (typeof v === 'function' || typeof v === 'symbol') return true; // denied:()=>true 存在即成立
  if (Array.isArray(v)) return v.some((x) => isTruthyFlag(x));
  if (typeof v === 'object') return isMeaningfulValue(v);
  return false;
}
export function isExplicitFalseFlag(v) {
  if (v === false || v === 0) return true;
  if (typeof v === 'number') return Number.isFinite(v) && v === 0;
  if (Array.isArray(v)) return v.length > 0 && v.every((x) => isExplicitFalseFlag(x));
  if (typeof v === 'string') {
    const raw = normalizeConfusableText(v).trim().toLowerCase();
    if (/^-?0+(\.0+)?$/.test(raw)) return true;
    const t = raw.replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    return ['false','0','no','n','off','none','notapplied','unchanged','notchanged',
      '未生效','未应用','尚未生效','尚未应用','未改变','无变化','没有生效'].includes(t);
  }
  return false;
}
const normText = (v) => normalizeConfusableText(v).trim().toLowerCase();
const normKey = (k) => normText(k).replace(/[^a-z0-9]/g, '');
// 模拟标记单一真源：任意嵌套层 simulated/dryRun/mock/provenance=simulated
// 都不得作真实数据/真实回读。深度超限 fail-closed 视为模拟不可见。
// provenance/source 值判定：字符串 token（demo/test/fake/synthetic/sample-data）
// 与嵌套形态（{kind:simulated}/['simulated']）同口径；深扫字符串值。
const SIM_TOKENS = new Set(['simulated','simulation','mock','demo','test','fake',
  'synthetic','fixture','sample','sampledata','dryrun','sim','sandbox','staging-demo','模拟','演示','测试数据','样本数据']);
function provenanceSimulated(v, depth = 0) {
  if (depth > 6) return true;
  if (typeof v === 'string') {
    const t = normText(v);
    if (/simulat|mock|模拟|演示|fixture/.test(t)) return true;
    return t.split(/[^a-z0-9\u4e00-\u9fff]+/).filter(Boolean)
      .some((tok) => SIM_TOKENS.has(tok)) || SIM_TOKENS.has(t.replace(/[^a-z0-9]/g, ''));
  }
  if (Array.isArray(v)) return v.some((x) => provenanceSimulated(x, depth + 1));
  if (v && typeof v === 'object')
    return Object.values(v).some((x) => provenanceSimulated(x, depth + 1));
  return false;
}
export function simulatedMarker(p, depth = 0, seen = new WeakSet()) {
  if (!p || typeof p !== 'object') return false;
  if (depth > 12) return true;
  if (seen.has(p)) return false;
  seen.add(p);
  try {
    if (Array.isArray(p)) return p.some((x) => simulatedMarker(x, depth + 1, seen));
    for (const k of Object.keys(p)) {
      let v; try { v = p[k]; } catch { return true; }
      const nk = normKey(k);
      if (['simulated','issimulated','simulation','issimulation','simulationmode',
        'simulateddata','issimulateddata','dryrun','isdryrun','dryrunmode',
        'mock','ismock','mockmode','mockdata','noop','isnoop',
        'demo','isdemo','demomode','fake','isfake','fakemode','synthetic',
        'issynthetic','syntheticdata','testdata','istestdata','testmode'].includes(nk) &&
          isTruthyFlag(v)) return true;
      if (['provenance','source','origin','dataprovenance','datasource','mode','kind','environment','env','datakind','origintype','channel','venue','dataset','datamode'].includes(nk) &&
          provenanceSimulated(v, depth)) return true;
      if (v && typeof v === 'object' && simulatedMarker(v, depth + 1, seen)) return true;
    }
    return false;
  } finally { seen.delete(p); }
}
export function payloadRejection(p, depth = 0, seen = new WeakSet(), inRow = false, parentKey = '') {
  if (Array.isArray(p)) {
    if (seen.has(p)) return null;
    if (depth > 12) return 'error'; // 深嵌拒绝不可见：fail-closed，不再返回 null 放行
    seen.add(p);
    try {
      for (const x of p) { const r = payloadRejection(x, depth + 1, seen, true, parentKey); if (r) return r; }
      return null;
    } finally { seen.delete(p); }
  }
  if (!p || typeof p !== 'object') return null;
  if (seen.has(p)) return null;
  if (depth > 12) return 'error';
  seen.add(p);
  try {
    // 归一键视图：OK/Status/全角/零宽键名与小写等价；getter 抛错即拒绝
    const view = Object.create(null);
    let keys = [];
    try { keys = Object.keys(p); } catch { return 'error'; }
    // 非枚举 own 键 + 原型链继承键 + symbol 描述键同口径直探：
    // httpStatus/code/data 不可枚举、inherited lockedFlag、Symbol('ok') 不漏。
    const probeKeys = [...keys];
    try {
      let node = p;
      while (node && node !== Object.prototype) {
        for (const k of Object.getOwnPropertyNames(node))
          if (!probeKeys.includes(k)) probeKeys.push(k);
        for (const sym of Object.getOwnPropertySymbols(node)) {
          const d = sym.description ?? '';
          if (d && !probeKeys.some((k) => typeof k === 'symbol' && k.description === d))
            probeKeys.push(sym);
        }
        node = Object.getPrototypeOf(node);
      }
    } catch { return 'error'; }
    for (const k of probeKeys) {
      let v; try { v = p[k]; } catch { return 'error'; }
      const nk = normKey(typeof k === 'symbol' ? (k.description ?? '') : k);
      if (nk && nk in view) {
        let same = false;
        try { same = JSON.stringify(view[nk]) === JSON.stringify(v); } catch { same = view[nk] === v; }
        if (!same) return 'rejected'; // 归一化重复键值矛盾（ok:true+OK:false 任一顺序）信封不可信
      } else if (nk) view[nk] = v;
    }
    // 信封键直读兜底（getter 定义在更深原型/代理等）：抛错即 error
    for (const k of ['ok','error','locked','stale','status','state','result','success',
      'allowed','denied','expired','failed','httpStatus','statusCode','code','data',
      'ret','errno','errcode','errorcode','freshness','lockedFlag']) {
      const nk = normKey(k);
      if (nk in view) continue;
      let v; try { v = p[k]; } catch { return 'error'; }
      if (v !== undefined) view[nk] = v;
    }
    const norm = normText;
    const truthy = (v) => isTruthyFlag(v);
    if (truthy(view.locked) || truthy(view.islocked) || truthy(view.accountlocked)) return 'locked';
    const staleFlag = (v) => {
      // expired:'2999-01-01' 是到期日不是标志：未来日期不 stale，过去日期 stale
      if (typeof v === 'string' && isStrictDateString(v.trim()))
        return Date.parse(v.trim()) <= Date.now();
      return truthy(v);
    };
    if (staleFlag(view.stale) || staleFlag(view.isstale) ||
        staleFlag(view.expired) || staleFlag(view.isexpired)) return 'stale';
    if (['halted','ishalted','paused','ispaused','throttled','isthrottled'].some((k) => truthy(view[k]))) return 'rejected';
    if (['failed','isfail','isfailed','hasfailed','failedflag','failure','iserror','haserror',
      'errorflag','errored','denied','isdenied','permissiondenied','accessdenied',
      'unauthorized','isunauthorized','forbidden','isforbidden','blocked','isblocked',
      'rejected','isrejected'].some((k) => truthy(view[k]))) return 'rejected';
    // 标志键后缀/前缀归一：lockedFlag/isAccountLocked/hasExpired/dataStale/
    // authDenied 等任意组合，truthy 即成立（falsey 值由 isTruthyFlag 守卫）
    for (const [k, v] of Object.entries(view)) {
      if (!isTruthyFlag(v)) continue;
      if (/locked|frozen|suspended/.test(k) && !/unlocked/.test(k)) return 'locked';
      if (/stale|expired/.test(k) && !/notstale|notexpired/.test(k)) {
        if (typeof v === 'string' && isStrictDateString(v.trim()) &&
            Date.parse(v.trim()) > Date.now()) continue;
        return 'stale';
      }
      if (/denied|forbidden|unauthorized|unauthorised|blocked|rejected/.test(k) &&
          !/notdenied|notblocked|notrejected/.test(k)) return 'rejected';
    }
    if (typeof view.freshness === 'string' &&
        /stale|expired|outdated|delayed|lagging|(^|[-_\s])old($|[-_\s])|过期|陈旧|过旧/i.test(normText(view.freshness))) return 'stale';
    if ('allowed' in view && view.allowed !== undefined && !(view.allowed === true || view.allowed === 1 ||
        (typeof view.allowed === 'string' && ['true','1','yes'].includes(norm(view.allowed))))) return 'rejected';
    for (const key of inRow ? [] : ['status', 'state', 'result']) {
      const v = view[key];
      if (v === false || v === 0 || (typeof v === 'number' && v < 0)) return 'rejected';
      if (typeof v === 'number' && v >= 400) return 'rejected';
      if (typeof v === 'string') {
        const raw = v.trim();
        if (/已锁定|账户锁定|账号锁定|已冻结|账户冻结|账号冻结|已停用|已禁用/.test(raw)) return 'locked';
        if (/已过期|过期|超时/.test(raw)) return 'stale';
        if (/失败|无权限|拒绝|未授权|禁止|错误|异常|权限不足|登录已失效|登录失效|会话失效|操作未成功|未成功|不可用|维护中|服务异常|已拒绝|访问被拒/.test(raw)) return 'rejected';
        const st = norm(String(v).replace(/([a-z0-9])([A-Z])/g, '$1-$2'))
          .replace(/[_\s]+/g, '-').replace(/[!。.:：]+$/, '');
        if (/(^|-)locked(-|$)|account-locked/.test(st)) return 'locked';
        if (/(^|-)(stale|expired|timeout|timed-out)(-|$)/.test(st)) return 'stale';
        if (/(^|-)(frozen|suspended|locked|disabled)(-|$)/.test(st)) return 'locked';
        const httpM = st.match(/^(?:http-?)?(\d{3})(?:\.|-|$|:)/);
        if (httpM && +httpM[1] >= 400) return 'rejected';
        const eM = st.match(/^e(?:rr)?-?(\d{3})$/);
        if (eM && +eM[1] >= 400) return 'rejected'; // status E500
        if (/(^|-)(error|errors|failed|failure|fail|rejected|denied|permission-denied|access-denied|invalid|missing|unauthorized|unauthorised|unauthenticated|not-authorized|no-permission|authentication-required|login-required|rate-limited|too-many-requests|quota-exceeded|degraded|offline|down|unhealthy|revoked|banned|declined|refused|aborted|crashed|fatal|errored|restricted|access-restricted|insufficient-balance|forbidden|cancelled|canceled|blocked|not-found|exception|err|not-ok|unsuccessful|unavailable|maintenance|server-error|timed-out|timeout)(-|$|:)/.test(st))
          return 'rejected';
        // 弱状态 pending/queued/unknown/warning：仅信封层（顶层/data·result·
        // meta·detail·info 包装）拒绝；outcome:{result:'pending'} 等业务嵌套
        // 字段是业务状态不误杀（业务行 status 豁免同口径）。
        const envelopeLayer = depth === 0 ||
          ['data','result','meta','detail','info'].includes(parentKey);
        if (envelopeLayer &&
            /(^|-)(pending|queued|unknown|warning|partial|incomplete|throttled|busy|not-ready|delayed|unverified|halted|paused|partial-success|busy-retry)(-|$|:)/.test(st))
          return 'rejected';
      }
    }
    const strictTrue = (v) => v === true || v === 1 ||
      (typeof v === 'string' && ['true','1','yes','ok','success','succeeded','成功'].includes(norm(v)));
    if ('success' in view && view.success !== undefined && !strictTrue(view.success))
      return 'rejected';
    if ('ok' in view && view.ok !== undefined && !strictTrue(view.ok))
      return 'rejected';
    const num = (v) => typeof v === 'number' && Number.isFinite(v) ? v
      : (typeof v === 'string' && /^\s*-?\d+(\.\d+)?/.test(v)
          ? Number(v.match(/^\s*-?\d+(\.\d+)?/)[0])
          : (typeof v === 'string' && /(\d{3})/.test(v) && /http/i.test(v)
              ? Number(v.match(/(\d{3})/)[1]) : null));
    let http = num(view.httpstatus ?? view.statuscode);
    if (http === null && typeof (view.httpstatus ?? view.statuscode) === 'string') {
      const m = String(view.httpstatus ?? view.statuscode).match(/(\d{3})/);
      if (m) http = Number(m[1]);
    }
    if (http !== null && http >= 400) return 'rejected';
    for (const key of ['errno','errcode','errorcode']) {
      if (!(key in view) || view[key] == null || view[key] === '' || view[key] === false ||
          view[key] === 0 || view[key] === '0' || view[key] === '0.0') continue;
      return 'rejected';
    }
    // ret 非零（含 ret:1）为拒绝口径，但仅信封层（顶层/data·result 包装）；
    // metrics.ret 收益等业务嵌套字段不误杀。
    const ret = (inRow || !(depth === 0 ||
      ['data','result','meta','detail','info'].includes(parentKey))) ? null : num(view.ret);
    if (ret !== null && ret !== 0) return 'rejected';
    if (!inRow && typeof view.ret === 'string' &&
        /error|fail|denied|invalid|错误|失败|拒绝/i.test(view.ret)) return 'rejected';
    if (!inRow && 'code' in view) {
      const c = view.code;
      if (typeof c === 'number' && Number.isFinite(c) && c !== 0 &&
          !(c >= 200 && c <= 299) && !/^\d{6}$/.test(String(c))) return 'rejected';
      if (typeof c === 'string') {
        const cs = norm(c);
        const csn = cs.replace(/_/g, '-');
        if (/^(error|failed|failure|fail|denied|invalid|unauthorized|unauthorised|unauthenticated|not-authorized|no-permission|authentication-required|login-required|rate-limited|too-many-requests|quota-exceeded|degraded|offline|down|unhealthy|revoked|banned|declined|refused|aborted|crashed|fatal|errored|restricted|access-restricted|insufficient-balance|forbidden|rejected|timeout|timed-out|exception|permission-denied|access-denied|not-found|unavailable)$/.test(csn) ||
            ((depth === 0 || ['data','result','meta','detail','info'].includes(parentKey)) &&
             /^(pending|queued|unknown|warning|partial|incomplete|throttled|busy|not-ready|delayed|unverified|halted|paused)$/.test(csn)) ||
            /^e(rr)?[_-]/.test(cs) || /^e(rr)?\d+$/.test(cs) ||
            (/^-?\d+(\.0+)?$/.test(cs) && +cs !== 0 && !(+cs >= 200 && +cs <= 299) &&
             !/^\d{6}$/.test(cs)) ||
            (/^http[-_]?(\d{3})$/.test(cs) && +cs.match(/(\d{3})/)[1] >= 400)) return 'rejected';
      }
    }
    const err = view.error;
    if (err !== false && err !== 0 && err != null &&
        !(typeof err === 'string' && ['none','null','0','false',''].includes(norm(err))) &&
        isMeaningfulValue(err)) return 'rejected';
    // 递归全部嵌套对象/数组（信封外嵌套拒绝同样不得报正常）
    for (const k of probeKeys) {
      let inner; try { inner = p[k]; } catch { return 'error'; }
      if (inner && typeof inner === 'object') {
        const r = payloadRejection(inner, depth + 1, seen, false,
          typeof k === 'symbol' ? '' : normKey(k));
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
