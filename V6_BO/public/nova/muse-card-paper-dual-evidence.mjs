// 40卡组 C10模拟盘/C27权威账本 逐指标证据核对（2026-12-19）
// 原始需求：C10 按独立模拟账户及原始交易日核委托、成交和拒绝，
// 杜绝切换后显示上一账户结果；note：sim 当前返回 null，模拟账务
// 取 paper.pool、paper.pre 分别显示，申报持仓不能补模拟账本。
// C27 以各自权威账本为准，模拟/申报/正式不可拼接或互写。
// 本模块只组装展示模型：双账对账走 paperView（/api/paper +
// /api/paper/ledger 两侧独立提取、ready 才合并展示金额），逐指标
// 标 evidenced/missing/conflict/withheld/single-side/no-contract/
// external，绝不把单侧值、note 字段名、隔离回放冒充真实证据。
// countsAsReal 恒 false、responseVerified 恒 false：真实登录回包
// 逐卡核验前不计完成、不计签收。
import { paperView } from './muse-wiring-batch10.mjs';
import { classifyCard } from './muse-card-wiring-tiers.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// 每账户（pool/pre）逐指标：field=展示指标，basis=证据依据。
// reconciled=true 表示 paperView 双侧对账覆盖该字段；
// single-side 表示仅账户侧取值、账本侧未核，不得称对账一致。
export const PAPER_DUAL_INDICATORS = [
  { field: 'accountId', label: '模拟账户ID', reconciled: true },
  { field: 'day', label: '原始交易日', reconciled: true },
  { field: 'cashEvidenceStatus', label: '对账状态(reconciled)', reconciled: true },
  { field: 'revision', label: '账本版本revision', reconciled: true },
  { field: 'fingerprint', label: '账本指纹fingerprint', reconciled: true },
  { field: 'checkedAt', label: '对账时点checkedAt', reconciled: true },
  { field: 'availableCash', label: '可用现金', reconciled: true },
  { field: 'reservedCash', label: '冻结/预留现金', reconciled: true },
  { field: 'cash', label: '现金合计(可用+预留勾稽)', reconciled: true },
  { field: 'equity', label: '权益/净值(现金+市值勾稽)', reconciled: true },
  { field: 'marketValue', label: '持仓市值', reconciled: true },
  { field: 'initial', label: '初始资金', reconciled: true },
  { field: 'positions', label: '持仓行(代码/股数/成本/可卖)', reconciled: true },
  { field: 'trades', label: '成交行(id/代码/股数/金额)', reconciled: true,
    partialBasis: '仅 id:code:shares:amount 四元组对账，成交价/成交日/状态未核' },
  { field: 'totalPnl', label: '累计盈亏', reconciled: false },
  { field: 'totalPct', label: '累计收益率%', reconciled: false },
  { field: 'eventCount', label: '账本事件数', reconciled: false },
  { field: 'pxBasis', label: '估值价格口径pxBasis', reconciled: false },
];

// C10 原始需求中页面/双账尚无证据面的指标（不以成交行冒充委托/拒绝）。
export const PAPER_CARD_GAPS = [
  { field: 'orders', label: '委托(挂单/撤单)', state: 'missing',
    note: 'paperView 不提取委托行；/api/paper 契约字段未登记，委托证据缺失' },
  { field: 'rejections', label: '拒绝(拒单及原因)', state: 'missing',
    note: '无拒单行提取与原因字段契约，不得以无成交冒充无拒绝' },
  { field: 'displayedAccountId', label: '切换账户防串显', state: 'missing',
    note: '页面无模拟账户切换面，displayedAccountId 与 accountId 一致性未验' },
  { field: 'sim', label: 'sim 字段', state: 'external',
    note: 'note 登记 sim 当前返回 null；真实回包未到，不以 null 判正常' },
  { field: '/api/paper/execution-score', label: '执行评分路由', state: 'no-contract',
    note: 'edit-only 路由无契约字段，未登记前不自动调用、不展示分数' },
  { field: '/api/paper/execution-report', label: '执行报告路由', state: 'no-contract',
    note: 'edit-only 路由无契约字段，未登记前不自动调用、不展示报告' },
];

function indicatorState(view, ind) {
  if (!isObj(view)) return 'missing';
  const conflicts = Array.isArray(view.conflicts) ? view.conflicts : [];
  const missing = Array.isArray(view.missing) ? view.missing : [];
  if (conflicts.some(c => c === ind.field || c.startsWith(ind.field + '.')
      || (ind.field === 'cash' && c === 'cashSum')
      || (ind.field === 'equity' && c === 'equitySum')
      || (ind.field === 'cashEvidenceStatus'
        && (c === 'status' || c.startsWith('cashEvidence'))))) return 'conflict';
  if (missing.some(m => m === ind.field
      || (ind.field === 'cashEvidenceStatus'
        && (m === 'reconciledStatus' || m === 'cashEvidence')))) return 'missing';
  if (view.state === 'missing' || view.state === 'error') return 'missing';
  if (view.state === 'conflict') return 'withheld';
  const value = ind.field === 'positions' ? view.positions
    : ind.field === 'trades' ? view.trades : view[ind.field];
  if (value == null) return view.state === 'partial' ? 'withheld' : 'missing';
  if (!ind.reconciled) return 'single-side';
  return ind.partialBasis ? 'partial-basis' : 'evidenced';
}

export function paperDualEvidence(paperPayload, ledgerPayload, ctx = {}) {
  const role = typeof ctx?.role === 'string' ? ctx.role : 'unknown';
  const rejected = payloadRejection(paperPayload)
    || payloadRejection(ledgerPayload)
    || simulatedMarker(paperPayload) || simulatedMarker(ledgerPayload);
  const views = rejected ? [] : paperView(paperPayload, ledgerPayload);
  const accounts = ['pool', 'pre'].map((key, i) => {
    const view = views[i] ?? null;
    const rows = PAPER_DUAL_INDICATORS.map(ind => ({
      field: ind.field, label: ind.label,
      state: rejected ? 'rejected' : indicatorState(view, ind),
      basis: ind.reconciled
        ? (ind.partialBasis ?? '双侧对账(/api/paper 与 /api/paper/ledger)')
        : '仅账户侧取值，账本侧未核',
      // 金额/持仓仅 ready 对账一致时 paperView 才给出，此处原样透传，
      // partial/conflict 时为 null 显示未判定，绝不补零、不拼申报持仓。
      value: !rejected && view?.state === 'ready'
        ? (ind.field === 'positions' ? view.positionsCount
          : ind.field === 'trades' ? (view.trades?.length ?? null)
          : view[ind.field] ?? null)
        : null,
    }));
    return { key, name: view?.name ?? null, state: rejected
        ? 'rejected' : (view?.state ?? 'missing'),
      note: rejected ? '回包被判定真源拒绝/模拟标记，不展示账目'
        : (view?.note ?? '账户数据缺失，如实显示不补零'),
      conflicts: view?.conflicts ?? [], missing: view?.missing ?? [],
      rows };
  });
  const c10 = classifyCard('C10'), c27 = classifyCard('C27');
  const count = state => accounts.reduce((n, a) =>
    n + a.rows.filter(r => r.state === state).length, 0);
  return {
    cardIds: ['C10', 'C27'], role,
    verdict: accounts.every(a => a.state === 'ready')
      ? 'dual-ledger-ready-pending-real-payload' : 'not-ready',
    countsAsReal: false, responseVerified: false, signoffDelta: 0,
    acceptance: 'not-formally-accepted',
    accounts, gaps: PAPER_CARD_GAPS.map(g => ({ ...g })),
    summary: { evidenced: count('evidenced'),
      partialBasis: count('partial-basis'), singleSide: count('single-side'),
      withheld: count('withheld'), missing: count('missing'),
      conflict: count('conflict'), rejected: count('rejected'),
      total: accounts.length * PAPER_DUAL_INDICATORS.length },
    contract: { c10: { routes: c10.routeCount,
        contractFields: c10.contractFieldCount, noteFields: c10.noteFieldCount,
        routesWithoutFields: c10.routesWithoutFields },
      c27: { routes: c27.routeCount,
        contractFields: c27.contractFieldCount, noteFields: c27.noteFieldCount,
        routesWithoutFields: c27.routesWithoutFields } },
    external: [
      '本人登录 edit 会话真实 /api/paper + /api/paper/ledger 回包逐指标核验',
      'execution-score/execution-report 契约字段登记（主工程）',
      '委托/拒绝行字段契约与账户切换防串显真机验证',
      '盘中落账后双账 revision/fingerprint 推进回读',
    ],
  };
}

const STATE_LABEL = { evidenced: '双账证据齐', 'partial-basis': '部分口径对账',
  'single-side': '仅单侧未对账', withheld: '未对账不展示',
  missing: '缺失未判定', conflict: '双账冲突', rejected: '回包拒绝',
  'no-contract': '无契约字段', external: '外部待验' };

export function formatPaperDualEvidence(model) {
  const lines = [`C10模拟盘/C27权威账本 双账逐指标：${model.verdict}` +
    `（双账证据齐 ${model.summary.evidenced}/${model.summary.total}，` +
    `真实回包未验 responseVerified=false，不计签收）`];
  for (const a of model.accounts) {
    lines.push(`[${a.key}${a.name ? ' ' + a.name : ''}] 状态=${a.state} ${a.note}`);
    for (const r of a.rows) lines.push(
      `  ${r.label} ${r.field}: ${STATE_LABEL[r.state] ?? r.state}` +
      (r.value != null ? ` = ${r.value}` : '') + `（${r.basis}）`);
  }
  for (const g of model.gaps) lines.push(
    `  缺口 ${g.label} ${g.field}: ${STATE_LABEL[g.state] ?? g.state}（${g.note}）`);
  lines.push('外部清单：' + model.external.join('；'));
  return lines.join('\n');
}
