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
import { dispatch423, SPECS_423, featureRetentionIssue } from './muse-semantics-423.mjs';
import { CARD_REGISTRY } from './muse-wiring-registry.mjs';
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层;证据嵌套状态是数据)
import { mod0912Check } from './muse-semantics-mod0912.mjs';
import {
  denominatorIssuesFor, isolatedEntryIssuesFor, verifyEvidenceArtifact,
} from './muse-p3bc21-authority.mjs';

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

// 390 剩余 P3-BC36 = 中等28 + 复杂8（简单13 已转代码完整等集成）。
// 权威分母取仓内真源，不取载荷/调用方自报：40 卡注册表、423 表模块 01–12。
export const P3BC_AUTHORITATIVE = Object.freeze({
  cards: CARD_REGISTRY.length,
  cardIds: Object.freeze(CARD_REGISTRY.map(c => c.id)),
  modules: Object.freeze([...new Set(SPECS_423.map(s => s.module))].sort()),
});
export const P3BC_REMAINING36_IDS = Object.freeze(
  Object.entries(P3BC_CLASSIFICATION)
    .filter(([, v]) => v.tier !== 'simple').map(([id]) => id));
export const P3BC_COUNTS = Object.freeze({
  total: 49, simple: 13, medium: 28, complex: 8, remaining36: 36,
});
export function p3bcRemaining() {
  const by = tier => Object.entries(P3BC_CLASSIFICATION)
    .filter(([, v]) => v.tier === tier).map(([id]) => id);
  return { total: 49, simpleCodeComplete: by('simple'), medium: by('medium'),
    complex: by('complex'), remaining36: P3BC_REMAINING36_IDS,
    acceptance: 'not-formally-accepted' };
}
// 复杂8：载荷自报永不构成送审证据，外部条件未满足恒 unmet。
const COMPLEX_EXTERNAL = {
  ACT11: '横屏K线须真机双端实操，载荷自报宽高不构成真机证据（外部）',
  ACT17: '原生日期控件须真机实操，载荷自报 inputType 不构成真机证据（外部）',
  UI05: '市场→池→个股→K线须正式入口真实回包+真机复跑，载荷自报同日同股不构成实测（外部）',
  REPORT08: '手机/电脑双端验收须真机实操，realDevice 自报不构成真机证据（外部）',
  '80.p': '运行证据哈希未与签名/权威账本绑定（外部）',
  REPORT06: '策略有效性须长周期真实样本外证据，载荷自报期望不构成有效性证明（外部）',
  REPORT10: '长期运行与性能须长周期真实监控，载荷自报 uptime/预算不构成长稳证明（外部）',
  OUT06: '正式验收须权威签收，authorityRef 自报不构成验收引用（外部）',
};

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
      const u = [];
      if (typeof p.query !== 'string' || !p.query.trim())
        u.push('查询串为空，未证明搜索操作');
      if (!Number.isSafeInteger(p.generation) || p.generation <= 0)
        u.push('generation 非正整数，搜索代次证据不足');
      if (/^\d+$/.test(String(p.query ?? '')) && Array.isArray(p.items) &&
          p.items.length && p.items.every(x => typeof x?.code === 'string') &&
          !p.items.some(x => x.code.includes(String(p.query))))
        u.push('搜索结果行代码与数字查询无一匹配，命中证据不足');
      if (Array.isArray(p.items) && !p.items.length)
        u.push('搜索结果为空，未证明搜索可用');
      if (Array.isArray(p.items) &&
          !uniq(p.items.map(x => x?.code).filter(c => typeof c === 'string')))
        return { reject: '搜索结果行代码重复（未去重）' };
      return u.length ? { unmet: u } : null;
    }
    case 'ACT02': {
      const u = [];
      if (!isObj(p.filters) || !Object.keys(p.filters).length)
        u.push('filters 为空，未证明筛选操作');
      if (!(p.beforeCount > 0)) u.push('筛选前行数为零，筛选收窄未证明');
      if (Array.isArray(p.items) && fin(p.afterCount) && p.items.length !== p.afterCount)
        return { reject: '筛选后行数与 afterCount 不一致' };
      if (Array.isArray(p.items) &&
          !uniq(p.items.map(x => x?.code).filter(c => typeof c === 'string')))
        return { reject: '筛选结果行代码重复（未去重）' };
      return u.length ? { unmet: u } : null;
    }
    case 'ACT03': {
      const u = [];
      if (fin(p.receivedAt) && fin(p.quoteAtAfter) && p.receivedAt < p.quoteAtAfter)
        return { reject: '接收时点早于行情时点（时间倒流）' };
      if (fin(p.quoteAtBefore) && fin(p.quoteAtAfter) && p.quoteAtAfter < p.quoteAtBefore)
        return { reject: '刷新后行情时点早于刷新前（时间倒流）' };
      if ((fin(p.quoteAtAfter) && p.quoteAtAfter > opt.nowMs + 300000) ||
          (fin(p.receivedAt) && p.receivedAt > opt.nowMs + 300000))
        return { reject: '行情/接收时点在未来（超出时钟漂移容忍）' };
      if (Object.is(p.claimedRefreshed, false) || p.quoteAtAfter === p.quoteAtBefore)
        u.push('行情时点未推进，刷新未证明（诚实未刷新不等于刷新可用）');
      return u.length ? { unmet: u } : null;
    }
    case 'ACT06': {
      const u = [];
      if (!Array.isArray(p.stack) || p.stack.length < 2)
        u.push('跳转栈不足两级，未证明 from→to 跳转路径');
      else {
        if (p.stack[0] !== p.from) u.push('跳转栈首级不是 from，路径证据不足');
        if (!uniq(p.stack)) return { reject: '跳转栈重复冒充多级路径' };
      }
      return u.length ? { unmet: u } : null;
    }
    case 'ACT07': {
      const u = [];
      if (!Array.isArray(p.stack) || !p.stack.length)
        u.push('返回栈为空，未证明返回恢复路径');
      else if (!uniq(p.stack)) return { reject: '返回栈重复冒充多级路径' };
      if (!isObj(p.savedState) || !Object.keys(p.savedState).length ||
          !isObj(p.restoredState) || !Object.keys(p.restoredState).length)
        u.push('保存/恢复状态为空对象，状态恢复未证明');
      return u.length ? { unmet: u } : null;
    }
    case 'ACT13': {
      const u = [];
      if (!Array.isArray(p.sequence) || !uniq(p.sequence))
        return { reject: '连切序列重复，未证明连切三股' };
      if (!Object.is(p.staleShown, false)) u.push('staleShown 未明确为 false，旧股未展示未证明');
      if (!/^\d{6}$/.test(String(p.displayedCode ?? '')) ||
          !/^\d{6}$/.test(String(p.lastCode ?? '')))
        u.push('显示/末股代码非六位，串股核对证据不足');
      return u.length ? { unmet: u } : null;
    }
    case 'UI07': {
      const u = [];
      const rows = [...(Array.isArray(p.ledgerRows) ? p.ledgerRows : []),
        ...(Array.isArray(p.rejectedRows) ? p.rejectedRows : [])];
      if (!Number.isSafeInteger(p.total) || p.total < 0)
        u.push('total 非非负整数，分页分母无效');
      else {
        if (p.total > 0 && !rows.length)
          u.push('total>0 但账本/拒单行皆空，分页内容未证明');
        if (fin(p.page) && fin(p.pageSize) && p.total > 0 &&
            (p.page - 1) * p.pageSize >= p.total)
          return { reject: '页码超出 total 分页范围' };
      }
      if (fin(p.pageSize) && rows.length > p.pageSize)
        return { reject: '本页行数超过 pageSize' };
      const rowIds = rows.map(x => x?.id).filter(x => typeof x === 'string');
      if (!uniq(rowIds)) return { reject: '账本/拒单行 id 重复' };
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT04': {
      // P3-BC21：分母须与主工程注入的权威名册真源对账（ids 全集+
      // 指纹重算），裸数字 expectedIndicators 不再构成对账。
      // 326波01：名册真源未注入=权威分母 missing（不填零、不借
      // 载荷自报分母），与名册已注入但对账不符（unmet）分开标注，
      // 供 21 项逐编号判定映射为 missing；state 兼容封顶 partial。
      const { issues, source } =
        denominatorIssuesFor('REPORT04', p.indicatorsTotal, opt);
      return issues.length
        ? { unmet: issues, authorityMissing: !source } : null;
    }
    case 'REPORT11': {
      if (!Array.isArray(p.removed))
        return { reject: 'removed 须为数组（非数组冒充零移除）' };
      const { issues, source } =
        denominatorIssuesFor('REPORT11', p.featuresBefore, opt);
      if (!issues.length && source) {
        const reason = featureRetentionIssue(p, source.ids);
        if (reason) return { reject: reason };
      }
      return issues.length
        ? { unmet: issues, authorityMissing: !source } : null;
    }
    case 'ACT08': case 'ACT17': case 'UI09': {
      const d = p.selectedDay || p.dataDay || p.value || p.archiveDay;
      return futureDay(d) ? { unmet: [`日期 ${d} 在未来，未证明真实操作`] } : null;
    }
    case 'ACT09': {
      const u = [];
      if (p.today !== today)
        u.push(`载荷 today=${p.today} 与权威时点 ${today} 不符，今日自报不计`);
      if (typeof p.historyDay === 'string' && p.historyDay >= today)
        u.push('历史日不早于权威今日，历史回看未证明');
      return u.length ? { unmet: u } : null;
    }
    case 'ACT10': {
      const u = [];
      if (!Array.isArray(p.bars) || p.bars.length < 2)
        u.push('K线 bars 不足两根，周期切换未证明');
      else {
        const days = p.bars.map(b => b?.day).filter(d => typeof d === 'string');
        if (days.length === p.bars.length) {
          if (!uniq(days)) return { reject: 'K线 bars 日期重复' };
          if (days.some((d, i) => i > 0 && d < days[i - 1]))
            return { reject: 'K线 bars 日期未升序' };
          if (days.some(d => d > today)) u.push('K线 bars 含未来日，真实行情未证明');
        }
        if (p.bars.some(b => b?.code !== undefined && b.code !== p.code))
          return { reject: 'K线 bars 含异股行（串股）' };
      }
      if (typeof p.previousPeriod === 'string' && p.previousPeriod === p.period)
        u.push('切换前后周期相同，周期切换未证明');
      return u.length ? { unmet: u } : null;
    }
    case 'ACT12': {
      const u = [];
      if (typeof p.mode !== 'string' || !p.mode.trim())
        u.push('mode 为空，模式切换未证明');
      if (typeof p.previousMode !== 'string' || !p.previousMode.trim() ||
          p.previousMode === p.mode)
        u.push('缺切换前模式或前后相同，模式切换未证明（仅显示一致不算切换）');
      if (futureDay(p.dataDay)) u.push(`数据日 ${p.dataDay} 在未来，未证明真实操作`);
      return u.length ? { unmet: u } : null;
    }
    case 'UI02': {
      const u = [];
      if (!fin(p.checksTotal) || p.checksTotal <= 0) u.push('检查总数为零，分母无效');
      else if (p.checksPassed < p.checksTotal)
        u.push(`PR 检查未全过（${p.checksPassed}/${p.checksTotal}）`);
      return u.length ? { unmet: u } : null;
    }
    case 'UI04': {
      const u = [];
      if (p.modules !== P3BC_AUTHORITATIVE.modules.length)
        u.push(`模块数 ${p.modules}≠仓内权威模块名册 ${P3BC_AUTHORITATIVE.modules.length}（01–12），逐模块退出演示未证明`);
      if (fin(opt.expectedModules) &&
          opt.expectedModules !== P3BC_AUTHORITATIVE.modules.length)
        u.push(`opts.expectedModules=${opt.expectedModules} 与仓内权威名册不符，自报分母不计`);
      return u.length ? { unmet: u } : null;
    }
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
      if (p.cardsTotal !== P3BC_AUTHORITATIVE.cards)
        u.push(`卡片分母 ${p.cardsTotal}≠仓内权威卡注册表 ${P3BC_AUTHORITATIVE.cards}，逐卡验收未证明`);
      if (fin(opt.expectedCards) && opt.expectedCards !== P3BC_AUTHORITATIVE.cards)
        u.push(`opts.expectedCards=${opt.expectedCards} 与仓内权威卡注册表不符，自报分母不计`);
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
      const kinds = (p.categories || []).map(c => c?.kind);
      if (!uniq(kinds)) return { reject: '四类样本 kind 重复冒充多类' };
      const zero = (p.categories || []).filter(c => !(c.count > 0)).map(c => c.kind);
      return zero.length ? { unmet: [`四类样本有空类：${zero.join('、')}`] } : null;
    }
    case '80.p': {
      const items = p.items || [];
      if (items.some(x => typeof x?.id !== 'string' || !x.id.trim()))
        return { unmet: ['评价项缺 id，追溯链断裂'] };
      const hashes = items.map(x => x.runLogHash);
      if (!uniq(hashes)) return { reject: '多项共用同一运行日志哈希（串证）' };
      return null; // 外部未达标由 complex 层统一标注
    }
    case 'REPORT01': {
      const u = [];
      const names = (p.modules || []).map(x => x?.name);
      if (!uniq(names)) return { reject: '体检模块重名冒充多模块' };
      if (names.length !== P3BC_AUTHORITATIVE.modules.length)
        u.push(`体检模块 ${names.length}≠仓内权威模块名册 ${P3BC_AUTHORITATIVE.modules.length}（01–12），底层体检未全覆盖`);
      if (fin(opt.expectedModules) &&
          opt.expectedModules !== P3BC_AUTHORITATIVE.modules.length)
        u.push(`opts.expectedModules=${opt.expectedModules} 与仓内权威名册不符，自报分母不计`);
      // 模块名若用 01–12 编号，须恰覆盖名册（防 12 个任意名冒充）
      if (names.every(n => /^\d{2}$/.test(String(n))) &&
          names.some(n => !P3BC_AUTHORITATIVE.modules.includes(n)))
        u.push('体检模块编号不在 01–12 权威名册内');
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT02': {
      const u = [];
      if ((p.sources || []).some(x => !(x.coveragePct > 0)))
        u.push('有源覆盖率为零，真实数据质量未达标');
      if ((p.sources || []).some(x => x.staleRatePct >= 100 || x.conflictRatePct >= 100))
        u.push('有源过期/冲突率 100%，真实数据质量未达标');
      if ((p.sources || []).some(x => !x.asOf)) u.push('逐源缺 asOf 时点，新鲜度未证明');
      if (!uniq((p.sources || []).map(x => x?.id)))
        return { reject: '行情源 id 重复冒充多源' };
      if ((p.sources || []).some(x => x.coveragePct > 100 || x.staleRatePct < 0 ||
          x.conflictRatePct < 0))
        return { reject: '覆盖/过期/冲突率超出 0–100 值域' };
      if ((p.sources || []).some(x => typeof x.asOf === 'string' &&
          x.asOf.slice(0, 10) > today))
        u.push('有源 asOf 在未来，新鲜度未证明');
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
      if (flows.some(x => !(x.steps > 0) || x.passedSteps !== x.steps))
        return { unmet: ['有流程步数为空或未全过，完整业务流程未证明'] };
      if (fin(opt.maxAgeMs) && flows.some(x => opt.nowMs - x.ranAt > opt.maxAgeMs))
        return { unmet: ['流程 ranAt 超出主工程时效窗，实际运行证据过期'] };
      return null;
    }
    case 'REPORT10': {
      if (fin(p.cpuPct) && p.cpuPct > 100) return { reject: 'cpuPct>100，指标口径错误' };
      const u = [];
      if (isObj(p.budgets) && p.budgets.maxCpuPct > 100) u.push('自设 CPU 预算超过 100%，预算无效');
      if (isObj(p.budgets) && !(p.budgets.minUptimeMs > 0)) u.push('最短运行时长预算为零，长稳未证明');
      return u.length ? { unmet: u } : null;
    }
    case 'REPORT12': {
      const u = [];
      if (!uniq((p.issues || []).map(x => x?.id)))
        return { reject: '问题 id 重复冒充多问题' };
      if ((p.issues || []).some(x => x.verified !== true))
        u.push('有问题未验证，问题闭环未证明');
      if ((p.issues || []).some(x => x.verified === true &&
          !(typeof x.evidenceRef === 'string' && x.evidenceRef.trim()) &&
          !(typeof x.evidenceHash === 'string' && x.evidenceHash.trim())))
        u.push('已验证问题缺证据引用，自报验证不计达标');
      return u.length ? { unmet: u } : null;
    }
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
      // P3-BC21：entryRef 须在主工程注入的隔离入口注册表中解析
      // （环境/版本/有效期/关键路径逐步对账），自报引用不计。
      // 注册表未注入/entryRef 缺失=权威输入 missing，单独标注。
      const issues = isolatedEntryIssuesFor(p, opt);
      const authorityMissing = !opt.isolatedEntries ||
        !(typeof p.entryRef === 'string' && p.entryRef.trim());
      return issues.length ? { unmet: issues, authorityMissing } : null;
    }
    case 'OUT01': {
      if (Array.isArray(p.testedSteps) && !uniq(p.testedSteps))
        return { reject: '受测步骤重复冒充多步' };
      if (typeof p.rollbackPlan === 'string' && p.rollbackPlan.trim().length < 10)
        return { unmet: ['回退说明过短，不构成可执行回退方案'] };
      if (!/^[a-f0-9]{64}$/i.test(String(p.packageHash ?? '')))
        return { unmet: ['packageHash 非 64 位十六进制，包哈希证据不足'] };
      if (!Array.isArray(p.testedSteps) || p.testedSteps.length < 2)
        return { unmet: ['受测步骤不足两步，可部署包验证未证明'] };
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
  const cls = Object.hasOwn(P3BC_CLASSIFICATION, id) ? P3BC_CLASSIFICATION[id] : null; // batch84 原型链编号不误判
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
  if (out.computed.selfReported === true || Object.is(out.computed.injectionVerified, false))
    unmet.push('基础层标注自报/真实故障注入未验，不计送审');
  if (cls.tier === 'complex') unmet.push(COMPLEX_EXTERNAL[id]);
  out.state = 'partial'; // 封顶：离线证据再齐也不冒充 executed/签收
  if (unmet.length) {
    out.computed = { ...out.computed, unmet: true, unmetReasons: unmet,
      ...(s?.authorityMissing
        ? { authorityMissing: true, missingReasons: [...(s.unmet || [])] }
        : {}) };
    out.reason = `未达标（不计通过）：${unmet.join('；')}`;
  } else {
    out.computed = { ...out.computed, unmet: false };
    out.closeoutReady = true;
    out.reason = '离线严格复核通过，可交主工程复核（未正式验收）';
  }
  return out;
}

/**
 * P3-C 证据组装（不自签）：名册以仓内 P3C_IDS(21) 为权威真源。
 * - expectedIds 省略=全 21 条；自选子集只算 assembledSubset，永不 ready；
 *   含名册外编号直接 fail-closed。
 * - revision 必填且逐项一致；每项须带 payload 并经 p3bcCheck 逐项复核
 *   closeoutReady，status/evidenceRef 自报不算通过（原反例：21 份
 *   {status:'passed',evidenceRef:'e'} 曾可送审）。
 * - 复杂项（80.p/REPORT06/REPORT10/OUT06）与 STATE 自报 trace 在外部
 *   条件满足前恒 notReady，组装如实报缺口，不自签。
 * options 透传 p3bcCheck（nowMs/today/denominators 权威名册/
 * isolatedEntries 入口注册表）；每项另经证据原件校验
 * （options.artifactResolver 取原件重算哈希，P3-BC21）。
 */
export function assembleP3CEvidence(input = {}) {
  // batch94: null 入参解构 TypeError、options=null 深处读
  // .revision TypeError,均掩盖 fail-closed 不送审结论。
  let { expectedIds, items, revision, options = {} } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (!options || typeof options !== 'object' || Array.isArray(options))
    options = {};
  const fail = (reason, extra = {}) => ({ ok: false, readyForMainReview: false,
    assembledSubset: false, signoffAllowed: false,
    acceptance: 'not-formally-accepted', reason, ...extra });
  const roster = expectedIds === undefined ? [...P3C_IDS] : expectedIds;
  if (!Array.isArray(roster) || !roster.length ||
      roster.some(x => typeof x !== 'string' || !x.trim()) || !uniq(roster))
    return fail('expectedIds 须为非空去重编号名册（权威名册缺失，fail-closed）');
  const outside = roster.filter(x => !P3C_IDS.includes(x));
  if (outside.length)
    return fail('expectedIds 含 P3-C 权威名册外编号，不送审', { unknown: outside });
  if (typeof revision !== 'string' || !revision.trim())
    return fail('revision 必填（证据须绑定受测版本，缺失 fail-closed）');
  if (!Array.isArray(items)) return fail('items 须为数组');
  if (items.some(x => isRejectedOk(x) || isRejectedOk(x?.payload)))
    return fail('证据项含被判定真源拒绝的载荷，不送审');
  const ids = items.map(x => x?.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  const missing = roster.filter(x => !ids.includes(x));
  const unknown = ids.filter(x => !roster.includes(x));
  const noEvidence = items.filter(x =>
    !(typeof x?.evidenceRef === 'string' && x.evidenceRef.trim()) &&
    !(typeof x?.evidenceHash === 'string' && x.evidenceHash.trim()))
    .map(x => x?.id ?? '?');
  const revBad = items.filter(x => x?.revision !== revision).map(x => x?.id ?? '?');
  // P3-BC21 原件校验：逐项按 evidenceRef 取原件重算哈希+绑定核对；
  // resolver 未注入/原件缺失/哈希不符一律 notReady（不看来源标注）。
  const artifactIssues = Object.fromEntries(items
    .filter(x => roster.includes(x?.id))
    .map(x => [x.id, verifyEvidenceArtifact(x,
      { revision, artifactResolver: options.artifactResolver })])
    .filter(([, v]) => v.length));
  // 逐项复核：payload 缺失或未 closeoutReady 一律 notReady，不看自报 status。
  const checkOpts = { ...options, revision: options.revision ?? revision };
  const checks = items.filter(x => roster.includes(x?.id)).map(x => {
    const r = isObj(x.payload) ? p3bcCheck(x.id, x.payload, checkOpts)
      : { id: x.id, state: 'missing', closeoutReady: false,
          reason: '证据项缺 payload，未逐项复核' };
    const art = artifactIssues[x.id] || [];
    return { id: x.id, state: r.state,
      closeoutReady: r.closeoutReady === true && !art.length,
      artifactIssues: art,
      reason: art.length ? art.join('；') : r.reason };
  });
  const notReady = checks.filter(c => !c.closeoutReady).map(c => c.id);
  const problems = { duplicates: [...new Set(dup)], missing, unknown,
    noEvidence, revisionMismatch: revBad, notReady,
    artifactIssues: Object.keys(artifactIssues) };
  const fullRoster = roster.length === P3C_IDS.length;
  if (Object.values(problems).some(a => a.length))
    return fail('证据组装未齐（缺/未知/重复/无证据/串版/逐项复核未达标），不送审',
      { ...problems, checks, scope: fullRoster ? 'full' : 'subset' });
  if (!fullRoster)
    return { ok: false, readyForMainReview: false, assembledSubset: true,
      signoffAllowed: false, acceptance: 'not-formally-accepted',
      reason: '子集证据逐项复核齐备，但非 P3-C 全名册，不算可送审',
      total: roster.length, revision, checks, scope: 'subset' };
  return { ok: false, readyForMainReview: true, assembledSubset: false,
    signoffAllowed: false, acceptance: 'not-formally-accepted',
    reason: '证据与权威名册逐项对齐且逐项复核通过，可交主工程签收复核（本模块不自签）',
    total: roster.length, revision, checks, scope: 'full' };
}
