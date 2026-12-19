// P3-B(28)+P3-C(21) 收口 overlay（2026-12-19，独占新文件，不改共享层）。
// 背景：batch70 已修极性/过宽/signoff 注水，但最新代码探针仍有
// 「结构自洽即 partial、未达标不标注」的假通过面（如 UI02 检查 0/10、
// REPORT03 已查 0/40、REPORT08 非真机、REPORT02 覆盖 0/过期 100、
// REPORT07 ranAt=0/未来、OUT06 自报 accepted）。本模块在既有
// dispatch423 / mod0912Check 之上做严格复核：
//   - 结构矛盾（时间倒流、重名冒充多步、状态枚举外、cpu>100 等）→ rejected
//   - 证据不足/未达标（非真机、未查完、分母自报、未来日等）→ partial+unmet
//     （采纳 API sol 复核：不误杀合法场景，但绝不冒充达标）
//   - 全部通过也只封顶 partial、closeoutReady=true 仅表示「可交主工程
//     复核」，acceptance 恒 not-formally-accepted，永不自签。
// 正式入口集成、真机、权威名册/签名、长稳与正式签收仍归主工程/外部。
import { dispatch423 } from './muse-semantics-423.mjs';
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层;证据嵌套状态是数据)
import { mod0912Check } from './muse-semantics-mod0912.mjs';

export const P3B_IDS = Object.freeze([
  'ACT01', 'ACT02', 'ACT06', 'ACT07', 'ACT08', 'ACT09', 'ACT10', 'ACT11',
  'ACT12', 'ACT13', 'ACT17', 'UI11', 'ACT03', 'ACT04', 'ACT05', 'ACT16',
  'UI02', 'UI03', 'UI04', 'UI05', 'UI07', 'UI08', 'UI09', 'UI10',
  'REPORT03', 'REPORT04', 'REPORT08', 'REPORT11',
]);
export const P3C_IDS = Object.freeze([
  '80.i', '80.p', 'REPORT01', 'REPORT02', 'REPORT06', 'REPORT07', 'REPORT10',
  'REPORT12', 'REPORT13', 'REPORT14', 'STATE01', 'STATE02', 'STATE03',
  'STATE04', 'STATE05', 'STATE06', 'STATE08', 'SITE05', 'OUT01', 'OUT04',
  'OUT06',
]);

// 分类口径（按剩余工作/证据依赖，非开发难度）：
// simple=离线严判可闭环，只差正式入口集成；
// medium=需真实回包/权威名册/规范阶段集等可组装证据；
// complex=需真机/盘中/长周期/权威签收等外部条件。
const SIMPLE = new Set([
  'ACT04', 'ACT05', 'ACT16', 'UI02', 'UI03', 'UI04', 'UI08', 'UI09',
  'UI10', 'UI11', 'REPORT13', 'REPORT14', 'OUT04',
]);
const COMPLEX = new Set([
  'ACT11', 'ACT17', 'UI05', 'REPORT08',
  '80.p', 'REPORT06', 'REPORT10', 'OUT06',
]);
const REMAINING = {
  simple: '正式入口集成后原反例复跑',
  medium: '真实回包/权威名册/规范证据组装 + 正式入口复跑',
  complex: '真机/盘中/长周期/权威签收（外部）',
};
export const P3BC_CLASSIFICATION = Object.freeze(Object.fromEntries(
  [...P3B_IDS.map(id => [id, 'P3-B']), ...P3C_IDS.map(id => [id, 'P3-C'])]
    .map(([id, bucket]) => {
      const tier = SIMPLE.has(id) ? 'simple' : COMPLEX.has(id) ? 'complex' : 'medium';
      return [id, Object.freeze({ bucket, tier, remaining: REMAINING[tier] })];
    }),
));

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const dayStr = ms => new Date(ms).toISOString().slice(0, 10);
const uniq = a => new Set(a).size === a.length;
// 规范阶段集：任意 a/b 阶段名不构成全链证据（medium 项，集成时主工程可扩表）。
const CANON_STAGES = new Set([
  'quote', 'signal', 'decision', 'tracking', 'review', 'notify', 'route',
  'display', 'pool', 'risk', 'ledger', 'report',
]);
const CANCEL_STATES = new Set([
  'cancel-requested', 'cancel-pending', 'cancelling', 'cancelled',
  'stopped', 'queried',
]);

// 每条严格规则：返回 {reject} 结构矛盾 / {unmet:[...]} 证据不足 / null 通过。
function strict(id, p, opt) {
  const today = opt.today || dayStr(opt.nowMs);
  const futureDay = d => typeof d === 'string' && d > today;
  switch (id) {
    case 'ACT01': {
      // 数字查询且行带 code 时，行代码须含查询串（串股/无关行不算命中证据）
      if (/^\d+$/.test(String(p.query ?? '')) && Array.isArray(p.items) &&
          p.items.length && p.items.every(x => typeof x?.code === 'string') &&
          !p.items.some(x => x.code.includes(String(p.query))))
        return { unmet: ['搜索结果行代码与数字查询无一匹配，命中证据不足'] };
      if (Array.isArray(p.items) && !p.items.length)
        return { unmet: ['搜索结果为空，未证明搜索可用'] };
      return null;
    }
    case 'ACT02':
      if (Array.isArray(p.items) && fin(p.afterCount) && p.items.length !== p.afterCount)
        return { reject: '筛选后行数与 afterCount 不一致' };
      return null;
    case 'ACT03': {
      const u = [];
      if (fin(p.receivedAt) && fin(p.quoteAtAfter) && p.receivedAt < p.quoteAtAfter)
        return { reject: '接收时点早于行情时点（时间倒流）' };
      if (p.claimedRefreshed === false || p.quoteAtAfter === p.quoteAtBefore)
        u.push('行情时点未推进，刷新未证明（诚实未刷新不等于刷新可用）');
      return u.length ? { unmet: u } : null;
    }
    case 'ACT07':
      if (!Array.isArray(p.stack) || !p.stack.length)
        return { unmet: ['返回栈为空，未证明返回恢复路径'] };
      return null;
    case 'ACT08': case 'ACT12': case 'ACT17': case 'UI09': {
      const d = p.selectedDay || p.dataDay || p.value || p.archiveDay;
      return futureDay(d) ? { unmet: [`日期 ${d} 在未来，未证明真实操作`] } : null;
    }
    case 'ACT09':
      if (p.isHistoricalLabel === true && p.historyDay >= p.today)
        return { unmet: ['历史日不早于今日却标历史，历史回看未证明'] };
      return null;
    case 'ACT10':
      if (!Array.isArray(p.bars) || !p.bars.length)
        return { unmet: ['K线 bars 为空，周期切换未证明'] };
      return null;
    case 'UI02': {
      const u = [];
      if (!fin(p.checksTotal) || p.checksTotal <= 0) u.push('检查总数为零，分母无效');
      else if (p.checksPassed < p.checksTotal)
        u.push(`PR 检查未全过（${p.checksPassed}/${p.checksTotal}）`);
      return u.length ? { unmet: u } : null;
    }
    case 'UI04':
      if (!fin(p.modules) || p.modules <= 0)
        return { unmet: ['模块数为零，退出演示数据未证明'] };
      if (fin(opt.expectedModules) && p.modules !== opt.expectedModules)
        return { unmet: [`模块数 ${p.modules}≠权威名册 ${opt.expectedModules}`] };
      return null;
    case 'UI08':
      if (!CANCEL_STATES.has(p.cancelState))
        return { reject: `cancelState 枚举外：${p.cancelState}` };
      if (p.cancelState === 'queried')
        return { unmet: ['仅查询取消状态，未证明取消请求已发出'] };
      return null;
    case 'UI10':
      if (!(p.deleted === true && p.replayed === true && p.replayRejected === true))
        return { unmet: ['删除/重放/拒绝未全发生，删除重放场景未证明'] };
      return null;
    case 'REPORT03': {
      const u = [];
      if (p.cardsChecked < p.cardsTotal || p.unchecked > 0)
        u.push(`卡片未逐项查完（${p.cardsChecked}/${p.cardsTotal}，未查 ${p.unchecked}）`);
      if (fin(opt.expectedCards) && p.cardsTotal !== opt.expectedCards)
        u.push(`卡片分母 ${p.cardsTotal}≠权威名册 ${opt.expectedCards}`);
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT08': {
      const u = [];
      if (p.realDevice !== true) u.push('非真机，双端验收未证明');
      if (p.desktopChecked !== true || p.mobileChecked !== true)
        u.push('手机/电脑未双端齐查');
      return u.length ? { unmet: u } : null;
    }
    case '80.i': {
      const zero = (p.categories || []).filter(c => !(c.count > 0)).map(c => c.kind);
      return zero.length ? { unmet: [`四类样本有空类：${zero.join('、')}`] } : null;
    }
    case '80.p': {
      const items = p.items || [];
      if (items.some(x => typeof x?.id !== 'string' || !x.id.trim()))
        return { unmet: ['评价项缺 id，追溯链断裂'] };
      const hashes = items.map(x => x.runLogHash);
      if (!uniq(hashes)) return { reject: '多项共用同一运行日志哈希（串证）' };
      return { unmet: ['运行证据哈希未与签名/权威账本绑定（外部）'] };
    }
    case 'REPORT01':
      if (!fin(opt.expectedModules))
        return { unmet: ['模块分母自报，未与权威名册对账'] };
      if (p.modules.length !== opt.expectedModules)
        return { unmet: [`体检模块 ${p.modules.length}≠权威名册 ${opt.expectedModules}`] };
      return null;
    case 'REPORT02': {
      const u = [];
      if ((p.sources || []).some(x => !(x.coveragePct > 0)))
        u.push('有源覆盖率为零，真实数据质量未达标');
      if ((p.sources || []).some(x => x.staleRatePct >= 100 || x.conflictRatePct >= 100))
        u.push('有源过期/冲突率 100%，真实数据质量未达标');
      if ((p.sources || []).some(x => !x.asOf)) u.push('逐源缺 asOf 时点，新鲜度未证明');
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT06': {
      const u = [];
      const totalN = (p.strategies || []).reduce((a, x) => a + (x.samples || 0), 0);
      const w = totalN ? (p.strategies || [])
        .reduce((a, x) => a + x.samples * x.expectancyPct, 0) / totalN : 0;
      if (totalN && w <= 0) u.push(`样本加权期望 ${w.toFixed(2)}≤0，有效性未证明`);
      if ((p.strategies || []).some(x => x.samples < 30)) u.push('有策略样本不足 30');
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT07': {
      const flows = p.flows || [];
      if (!uniq(flows.map(x => x.name))) return { reject: '流程重名冒充多流程' };
      if (flows.some(x => !(x.ranAt > 0))) return { unmet: ['流程 ranAt 为零/缺失，实际运行未证明'] };
      if (flows.some(x => x.ranAt > opt.nowMs + 300000))
        return { reject: '流程 ranAt 在未来（超出时钟漂移容忍）' };
      return null;
    }
    case 'REPORT10': {
      if (fin(p.cpuPct) && p.cpuPct > 100) return { reject: 'cpuPct>100，指标口径错误' };
      const u = [];
      if (isObj(p.budgets) && p.budgets.maxCpuPct > 100) u.push('自设 CPU 预算超过 100%，预算无效');
      if (isObj(p.budgets) && !(p.budgets.minUptimeMs > 0)) u.push('最短运行时长预算为零，长稳未证明');
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT12':
      if ((p.issues || []).some(x => x.verified === true && !x.evidenceRef && !x.evidenceHash))
        return { unmet: ['已验证问题缺证据引用，自报验证不计达标'] };
      return null;
    case 'REPORT13': case 'OUT04': {
      const rows = p.items || p.batches || [];
      const overdue = rows.filter(x => typeof x.nextWindow === 'string' &&
        /^\d{4}-\d{2}-\d{2}/.test(x.nextWindow) && x.nextWindow.slice(0, 10) < today);
      return overdue.length
        ? { unmet: [`复验窗口已过期：${overdue.map(x => x.id).join('、')}`] } : null;
    }
    case 'REPORT14':
      // fingerprint 复算/签名绑定归主工程送审环节，不在此冒充已验；
      // 本层只拦跳过项冒充全覆盖。
      return p.testStats?.skipped > 0
        ? { unmet: [`有 ${p.testStats.skipped} 项跳过，未全覆盖`] } : null;
    case 'STATE01': case 'STATE02': case 'STATE03': case 'STATE04':
    case 'STATE05': case 'STATE06': case 'STATE08': {
      const bad = (p.trace || []).map(x => x?.stage).filter(st => !CANON_STAGES.has(st));
      return bad.length
        ? { unmet: [`trace 阶段不在规范集：${bad.join('、')}，全链覆盖未证明`] } : null;
    }
    case 'SITE05': {
      const names = (p.steps || []).map(x => x.name);
      if (!uniq(names)) return { reject: '关键路径步骤重名冒充多步' };
      return null;
    }
    case 'OUT01': {
      if (Array.isArray(p.testedSteps) && !uniq(p.testedSteps))
        return { reject: '受测步骤重复冒充多步' };
      if (typeof p.rollbackPlan === 'string' && p.rollbackPlan.trim().length < 10)
        return { unmet: ['回退说明过短，不构成可执行回退方案'] };
      return null;
    }
    case 'OUT06': {
      const acc = (p.items || []).filter(x => x.accepted === true);
      if (acc.some(x => !x.authorityRef))
        return { unmet: ['accepted 为自报、无权威验收引用，不计正式验收'] };
      return null;
    }
    default:
      return null;
  }
}

/**
 * P3-B/C 严格复核入口。options: {nowMs, today, expectedModules, expectedCards}
 * 返回封顶 partial；closeoutReady=true 仅表示离线证据齐、可交主工程复核。
 */
export function p3bcCheck(id, payload, options = {}) {
  const cls = P3BC_CLASSIFICATION[id];
  if (!cls) return { id, ok: false, state: 'rejected', reason: `非 P3-B/C 编号：${id}`,
    acceptance: 'not-formally-accepted', closeoutReady: false };
  const p = isObj(payload) ? payload : {};
  if (isRejectedOk(payload))
    return { id, bucket: cls.bucket, tier: cls.tier, remaining: cls.remaining,
      ok: false, state: 'rejected', reason: '载荷被判定真源拒绝，不复核通过',
      acceptance: 'not-formally-accepted', closeoutReady: false };
  const opt = { nowMs: fin(options.nowMs) ? options.nowMs : Date.now(), ...options };
  const base = cls.bucket === 'P3-B' ? dispatch423(id, p) : mod0912Check(id, p);
  const out = { id, bucket: cls.bucket, tier: cls.tier, remaining: cls.remaining,
    ok: false, state: base.state, reason: base.reason,
    computed: { ...(isObj(base.computed) ? base.computed : {}), baseState: base.state },
    acceptance: 'not-formally-accepted', closeoutReady: false };
  if (base.state !== 'partial' && base.state !== 'executed') return out;
  let s = null;
  try { s = strict(id, p, opt); } catch (e) {
    return { ...out, state: 'rejected', reason: `严格复核异常：${e?.message || e}` };
  }
  if (s?.reject) return { ...out, state: 'rejected', reason: s.reject,
    computed: { ...out.computed, unmet: true } };
  const unmet = [...(out.computed.unmet ? ['基础层未达标'] : []), ...(s?.unmet || [])];
  out.state = 'partial'; // 封顶：离线证据再齐也不冒充 executed/签收
  if (unmet.length) {
    out.computed = { ...out.computed, unmet: true, unmetReasons: unmet };
    out.reason = `未达标（不计通过）：${unmet.join('；')}`;
  } else {
    out.computed = { ...out.computed, unmet: false };
    out.closeoutReady = true;
    out.reason = '离线严格复核通过，可交主工程复核（未正式验收）';
  }
  return out;
}

/**
 * P3-C 证据组装（不自签）：expectedIds 由主工程权威名册提供。
 * 缺项/未知/重复/证据引用缺失/revision 不一致一律 fail-closed；
 * readyForMainReview=true 也只表示可送审，signoffAllowed 恒 false。
 */
export function assembleP3CEvidence({ expectedIds, items, revision } = {}) {
  const fail = (reason, extra = {}) => ({ ok: false, readyForMainReview: false,
    signoffAllowed: false, acceptance: 'not-formally-accepted', reason, ...extra });
  if (!Array.isArray(expectedIds) || !expectedIds.length ||
      expectedIds.some(x => typeof x !== 'string' || !x.trim()) || !uniq(expectedIds))
    return fail('expectedIds 须为非空去重编号名册（权威名册缺失，fail-closed）');
  if (!Array.isArray(items)) return fail('items 须为数组');
  if (items.some(x => isRejectedOk(x)))
    return fail('证据项含被判定真源拒绝的载荷，不送审');
  const ids = items.map(x => x?.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  const missing = expectedIds.filter(x => !ids.includes(x));
  const unknown = ids.filter(x => !expectedIds.includes(x));
  const noEvidence = items.filter(x => !x?.evidenceRef && !x?.evidenceHash)
    .map(x => x?.id ?? '?');
  const revBad = revision
    ? items.filter(x => x?.revision !== revision).map(x => x?.id ?? '?') : [];
  const notPassed = items.filter(x => x?.status !== 'passed').map(x => x?.id ?? '?');
  const problems = { duplicates: [...new Set(dup)], missing, unknown,
    noEvidence, revisionMismatch: revBad, notPassed };
  if (Object.values(problems).some(a => a.length))
    return fail('证据组装未齐（缺/未知/重复/无证据/串版/未通过），不送审', problems);
  return { ok: false, readyForMainReview: true, signoffAllowed: false,
    acceptance: 'not-formally-accepted',
    reason: '证据与名册逐项对齐，可交主工程签收复核（本模块不自签）',
    total: expectedIds.length, revision: revision || null };
}
