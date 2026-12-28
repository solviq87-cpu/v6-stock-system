// 并行线G：十四条件离线复算核对（2026-12-19 周六离线）。
// 背景：fourteenView（batch10）只按 val/op/threshold 复算单项，
// 探针实测结构缺陷仍判 ready：i 全重复/0-13、tradeDate=2026-13-45、
// at 未来一周、name 全空。core-chain 按 fourteen-${i} 组 id，
// i 重复时 pipeline 去重后只剩 1 条+13 unknown，与 view 的
// ready/14 可判自相矛盾。本模块独立复算+结构核对，并与
// fourteenView 交叉比对（viewOverclaims），不改冻结守卫、
// 不改策略阈值（op/threshold 仍由主工程回包传入）、不升级裁决。
// API sol 核对清单：恰好14条无缺号、必填字段类型、op 白名单、
// val/threshold 有限可比、时区与边界统一。
import { payloadRejection, observationSimulated, simulatedMarker, nativeFourteenReview } from './muse-wiring-state.mjs';
import { fourteenView, nativeComparison, lateReviewClock } from './muse-wiring-batch10.mjs';

const OPS = {
  '>=': (a, b) => a >= b, '>': (a, b) => a > b,
  '<=': (a, b) => a <= b, '<': (a, b) => a < b,
  '==': (a, b) => a === b,
};
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
// 真实日历日期：2026-13-45 这类正则过关但不存在的日期拒绝
const dateOk = s => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    s < '2000-01-01' || s > '2099-12-31') return false;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
// 时点转上海日期（at 可为 epoch 毫秒或 ISO 字符串；无时区字符串不猜）
function shanghaiDay(at) {
  let t = null;
  if (fin(at)) t = at;
  else if (typeof at === 'string' && at.includes('T') &&
    /(Z|[+-]\d{2}:?\d{2})$/.test(at.trim())) t = Date.parse(at);
  if (!fin(t)) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
      .format(new Date(t));
  } catch { return null; }
}

const base = (status, code) => ({
  status, code: code ?? null, kind: 'recheck', source: 'fourteen-offline-recheck',
  tradeDate: null, total: 0, judged: 0, hit: 0, miss: 0, unknown: 0,
  issues: [], items: [], viewState: null, viewJudged: null,
  viewOverclaims: false,
});

// payload 为 /api/analyze 回包形状；expect {code, date?}
export function recheckFourteen(payload, expect = {}) {
  const code = expect && typeof expect === 'object' ? expect.code : undefined; // batch78: expect=null 不抛错
  if (typeof code !== 'string' || !/^\d{6}$/.test(code))
    return { ...base('invalid', code), issues: ['expect-code-invalid'] };
  if (!isObj(payload)) return { ...base('missing', code), issues: ['payload-missing'] };
  if (observationSimulated('/api/analyze',payload))
    return { ...base('simulated', code), issues: ['simulated-payload'] };
  if (payloadRejection(payload))
    return { ...base('invalid', code), issues: ['payload-rejected'] };
  const r = isObj(payload.fourteenReview) ? payload.fourteenReview : null;
  if (!r) return { ...base('missing', code), issues: ['fourteenReview-missing'] };

  const issues = [];
  const structural = [];
  // 模块14: 顶层与 review 任一异股即串股，不能只认 review.code。
  if (r.code == null && payload.code == null) structural.push('code-missing');
  if ((r.code != null && String(r.code) !== code) ||
      (payload.code != null && String(payload.code) !== code))
    structural.push('code-mismatch');
  if (!dateOk(r.tradeDate)) structural.push('tradeDate-invalid');
  else if (expect.date && !dateOk(String(expect.date).slice(0, 10)))
    structural.push('expect-date-invalid'); // batch78: 期望日垃圾不冒充 mismatch
  else if (expect.date && String(expect.date).slice(0, 10) !== r.tradeDate)
    structural.push('tradeDate-mismatch');
  if (r.status !== 'available') structural.push(`status-${r.status ?? 'missing'}`);

  const native = nativeFourteenReview(r);
  const raw = Array.isArray(r.items) ? r.items : [];
  if (raw.length !== 14) structural.push(`count-${raw.length}-not-14`);
  const seenI = new Set(), seenName = new Set();
  const items = raw.map((x, idx) => {
    const itemIssues = [];
    if (!isObj(x)) {
      structural.push(`item-${idx + 1}-not-object`);
      return { i: null, name: null, recomputed: 'unknown', conflict: false, issues: ['not-object'] };
    }
    if (simulatedMarker(x) || (!native && payloadRejection(x))) itemIssues.push('simulated-or-rejected');
    const i = x.i;
    if (!Number.isInteger(i) || i < 1 || i > 14) structural.push(`i-invalid-${String(i)}`);
    else if (seenI.has(i)) structural.push(`i-duplicate-${i}`);
    else seenI.add(i);
    // 红方：零宽字符伪装同名绕去重，先剥零宽/控制符再判唯一
    const name = typeof x.name === 'string'
      ? x.name.replace(/[\u200B-\u200D\uFEFF\u0000-\u001F]/g, '').trim() || null
      : null;
    if (!name) structural.push(`name-missing-${String(i)}`);
    else if (seenName.has(name)) structural.push(`name-duplicate-${name}`);
    else seenName.add(name);
    // 单项复算：类型不符不强转（字符串数值判 unknown，不猜）
    let recomputed = 'unknown';
    if (x.unknown === true || x.status === 'unknown') itemIssues.push('declared-unknown');
    else if (native) {
      const check=nativeComparison(x,r);
      if (!check) itemIssues.push('invalid-comparisons');
      else recomputed=check.pass?'hit':'miss';
    }
    else if (!fin(x.val) || !fin(x.threshold)) itemIssues.push('val-or-threshold-not-finite-number');
    // batch88: op='constructor' 取继承函数判 hit、'__proto__' 直接
    // 抛错;只认自有 op。ok 非布尔('false' 字符串)此前被忽略仍 hit。
    else if (!Object.hasOwn(OPS, x.op)) itemIssues.push(`op-unsupported-${String(x.op)}`);
    else recomputed = OPS[x.op](x.val, x.threshold) ? 'hit' : 'miss';
    // ok 自报与复算冲突：不采信任一，降 unknown 并留痕
    let conflict = false;
    if (x.ok !== undefined && typeof x.ok !== 'boolean') {
      recomputed = 'unknown'; itemIssues.push('ok-not-boolean');
    } else if (recomputed !== 'unknown' && typeof x.ok === 'boolean' &&
      x.ok !== (recomputed === 'hit')) {
      conflict = true; recomputed = 'unknown'; itemIssues.push('ok-conflict-recomputed');
    }
    // 时点：晚于 tradeDate 为未来证据（lookahead），早于为陈旧证据
    const at = x.at ?? x.observedAt ?? (isObj(x.evidence) ? x.evidence.observedAt : null) ?? null;
    // batch78: 无时点证据此前直接判 hit/miss;无 at 不知新旧,
    // 降 unknown(结构不阻断,核心链仍按 view 接通并如实报复算)。
    if (at == null) { itemIssues.push('at-missing'); recomputed = 'unknown'; }
    else if (dateOk(r.tradeDate)) {
      const day = shanghaiDay(at);
      // 04形态策略: 时点不可解析/无时区与无时点同口径降 unknown,
      // 此前只留痕仍判 hit/miss,未知新旧的证据冒充可判。
      if (!day) { itemIssues.push('at-unparseable-or-no-timezone'); recomputed = 'unknown'; }
      else if (day > r.tradeDate && !(native && lateReviewClock(x,r))) { itemIssues.push('at-after-tradeDate-lookahead'); recomputed = 'unknown'; }
      else if (day < r.tradeDate) { itemIssues.push('at-before-tradeDate-stale'); recomputed = 'unknown'; }
    }
    if (itemIssues.includes('simulated-or-rejected')) recomputed = 'unknown';
    return { i: Number.isInteger(i) ? i : null, name, recomputed, conflict, issues: itemIssues };
  });
  if (raw.length === 14 && seenI.size !== 14)
    structural.push(`i-set-incomplete-${seenI.size}/14`);
  issues.push(...structural);
  for (const it of items) for (const s of it.issues) issues.push(`item-${it.i ?? '?'}:${s}`);

  // batch79: 结构性 invalid(i/name 重复等)此前 judged/hit 仍计 14,
  // 与 invalid 状态自相矛盾,下游按 hit 数会误判全命中
  const structuralBad = structural.length > 0;
  const hit = structuralBad ? 0 : items.filter(x => x.recomputed === 'hit').length;
  const miss = structuralBad ? 0 : items.filter(x => x.recomputed === 'miss').length;
  const unknown = items.length - hit - miss;
  const status = structural.length ? 'invalid'
    : unknown > 0 ? 'partial' : 'ok';
  // 与 fourteenView 交叉比对：view 判 ready 而复算非 ok 即过报
  let viewState = null, viewJudged = null;
  try {
    const view = fourteenView(payload, { code });
    viewState = view.state; viewJudged = view.judged;
  } catch { /* view 异常不掩盖复算结论 */ }
  return {
    ...base(status, code),
    tradeDate: dateOk(r.tradeDate) ? r.tradeDate : null,
    total: items.length, judged: hit + miss, hit, miss, unknown,
    issues, items, viewState, viewJudged,
    viewOverclaims: viewState === 'ready' && status !== 'ok',
  };
}
