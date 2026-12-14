import {h} from './ui.js';

// Eight-centre information architecture for the existing authenticated home.
// This is presentation only: every value is projected from the same state
// already consumed by the terminal workbench. Missing evidence stays
// explicitly unknown; no fetch, scan, notification or trade is started here.
const finite = value => typeof value === 'number' && Number.isFinite(value);
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const text = value => typeof value === 'string' && value.trim() ? value.trim() : null;

export const COCKPIT_CENTER_ROUTES = Object.freeze([
  ['market', '市场分析中心', 'pulse', 'market-overview'],
  ['picks', '智能选股中心', 'opportunities', 'ranked'],
  ['decision', '智能决策中心', 'lab', 'desk'],
  ['review', '成绩与复盘中心', 'pulse', 'review'],
  ['twin', '数字孪生中心', 'lab', 'records'],
  ['quant', '量化研究中心', 'lab', 'models'],
  ['risk', '风险管理中心', 'assets', 'risk'],
  ['system', '系统运行中心', 'settings', 'diagnostics']
]);

export function projectCockpitCenters({
  state = {}, summary = {}, coverage = {}, digest = {}, picks = {},
  role = null, marketDay = null, referenceDay = null
} = {}) {
  const reviewRows = count(summary.rows?.length);
  const reported = count(coverage.source?.reportedCount);
  const analyzed = count(coverage.analyzed);
  const coverageRatio = reported > 0 && analyzed !== null
    ? Math.max(0, Math.min(1, analyzed / reported)) : null;
  const pickCount = count(picks.items?.length);
  const decisionTotal = count(digest.total);
  const riskCount = count(state.dashboard?.counts?.risk);
  const readiness = state.systemReadiness?.protocol === 'fayo-system-readiness-v1'
    && Array.isArray(state.systemReadiness.components)
    ? state.systemReadiness.components : null;
  const readinessNormal = readiness
    ? readiness.filter(row => row?.status === 'normal').length : null;
  const snapshot = state.trading === false || state.isSnapshot === true
    || state.dashboard?.isSnapshot === true;
  const restricted = role !== 'edit';

  const byId = {
    market: {
      status: marketDay ? (snapshot ? 'partial' : 'ready') : 'unknown',
      value: marketDay || '交易日未知',
      detail: snapshot ? '最近交易日快照 · 非实时信号' : '逐项核对原始报价时点',
      evidence: text(state.dashboard?.source) || '大盘快照'
    },
    picks: {
      status: pickCount === null ? 'unknown' : pickCount > 0 ? 'partial' : 'empty',
      value: pickCount === null ? '候选未知' : `${pickCount} 只首页候选`,
      detail: '正式入选与研究观察在原机会池分层',
      evidence: referenceDay ? `参考交易日 ${referenceDay}` : '原始交易日待核验'
    },
    decision: {
      status: decisionTotal === null ? 'unknown' : decisionTotal > 0 ? 'partial' : 'empty',
      value: decisionTotal === null ? '证据未知' : `${decisionTotal} 只逐股证据`,
      detail: decisionTotal
        ? `研究标签 买入 ${count(digest.counts?.buy) ?? '未知'} · 观察 ${count(digest.counts?.watch) ?? '未知'} · 卖出 ${count(digest.counts?.sell) ?? '未知'}`
        : '无有效概率或评价样本时不编造分数',
      evidence: digest.marketDay ? `原始行情日 ${digest.marketDay}` : '原始行情日待核验'
    },
    review: {
      status: reviewRows === null ? 'unknown'
        : reported !== null && analyzed !== null && analyzed < reported ? 'partial'
        : reviewRows > 0 ? 'ready' : 'empty',
      value: reviewRows === null ? '复盘未知' : `${reviewRows} 条复盘明细`,
      detail: reported !== null
        ? `源端 ${reported} 只 · 明细 ${analyzed ?? '未知'} 只`
        : '源端总数未核验，不冒充全市场',
      evidence: text(state.review?.date) || '复盘日期待核验',
      ratio: coverageRatio,
      ratioLabel: coverageRatio === null ? null
        : `明细覆盖 ${Math.round(coverageRatio * 100)}%`
    },
    twin: {
      status: 'unknown',
      value: '研究档案入口',
      detail: '首页未收到实验摘要；真实、合成与隔离结果在原档案区分',
      evidence: '未验证候选不进入正式选股'
    },
    quant: {
      status: 'unknown',
      value: '研究资料入口',
      detail: '首页未收到量化摘要；样本、成本与基准在原研究页核对',
      evidence: '研究结论不自动改正式权重'
    },
    risk: restricted ? {
      status: 'restricted', value: '需编辑权限',
      detail: '账户与持仓风险不在只读首页展示', evidence: '沿用原权限边界'
    } : {
      status: riskCount === null ? 'unknown' : riskCount > 0 ? 'partial' : 'ready',
      value: riskCount === null ? '风险计数未知' : `${riskCount} 项风险计数`,
      detail: '旧报价、缺失来源或未认证数据不升格为交易信号',
      evidence: '原风控入口'
    },
    system: restricted ? {
      status: 'restricted', value: '需编辑权限',
      detail: '运行诊断不在只读首页展示', evidence: '沿用原权限边界'
    } : {
      status: readiness ? (readinessNormal === readiness.length ? 'ready' : 'partial') : 'unknown',
      value: readiness ? `${readinessNormal}/${readiness.length} 项有正常回执` : '运行回执未知',
      detail: '回执不等于数据授权、策略有效或生产健康',
      evidence: '原系统就绪度'
    }
  };

  return COCKPIT_CENTER_ROUTES.map(([id, label, view, sub], index) => ({
    id, label, view, sub, index: index + 1, ...byId[id]
  }));
}

const STATUS_LABELS = Object.freeze({
  ready: '已有证据', partial: '部分可用', empty: '暂无记录',
  unknown: '待核验', restricted: '权限受限'
});

export function renderCockpitCenters(ctx, projection) {
  const centers = projectCockpitCenters(projection);
  return h('section', {
    class: 'fy-cockpit-centers',
    'data-fy-card-kind': 'workspace',
    'aria-label': '八大功能中心驾驶舱'
  },
  h('header', {class: 'fy-cockpit-head'},
    h('div', {},
      h('span', {class: 'fy-cockpit-eyebrow'}, 'FAYO COCKPIT'),
      h('h2', {}, '八大功能中心')),
    h('p', {}, '同一批真实状态分层呈现；缺失不补零，研究不冒充正式信号。')),
  h('div', {class: 'fy-cockpit-grid'}, centers.map(center => {
    const restricted = center.status === 'restricted';
    return h('button', {
      type: 'button',
      class: 'fy-cockpit-card',
      'data-center': center.id,
      'data-status': center.status,
      disabled: restricted,
      'aria-label': `${center.label}，${STATUS_LABELS[center.status]}，${center.value}`,
      onClick: restricted ? null : () => ctx.navigate(center.view, center.sub)
    },
    h('span', {class: 'fy-cockpit-card-top'},
      h('b', {}, String(center.index).padStart(2, '0')),
      h('em', {}, STATUS_LABELS[center.status])),
    h('strong', {}, center.label),
    h('span', {class: 'fy-cockpit-value'}, center.value),
    h('small', {}, center.detail),
    finite(center.ratio)
      ? h('span', {class: 'fy-cockpit-meter', role: 'img', 'aria-label': center.ratioLabel},
          h('i', {style: `width:${Math.round(center.ratio * 100)}%`}))
      : null,
    h('span', {class: 'fy-cockpit-evidence'}, center.evidence),
    h('span', {class: 'fy-cockpit-enter'}, restricted ? '原权限控制' : '进入中心 ›'));
  })));
}
