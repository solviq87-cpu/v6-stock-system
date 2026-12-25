// 凤凰业务展示投影：只读现有接口字段，缺失标未判定/待后台补齐，不编数值。
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const arr = v => (Array.isArray(v) ? v : []);
export function bjTime(v) {
  const t = typeof v === 'number' ? v : Date.parse(v ?? '');
  return Number.isFinite(t) && t > 0 ? new Date(t + 28800000).toISOString().slice(0, 19).replace('T', ' ') + ' 北京时间' : '未判定';
}
const MISSING = '未判定 · 待后台补齐';

// 1. 每日学习日报：learn-status / learn-fused / learnall-status / agent-status / learnHistory
export function learningDailyRows({ learnStatus, learnFused, learnall, agent, learnHistory, today } = {}) {
  const rows = [];
  const counts = learnStatus?.status?.counts || {};
  const audit = learnFused?.report?.audit || {};
  rows.push(['学习日报 · 有效样本',
    num(counts.matured) != null ? `已成熟 ${counts.matured} · 待回验 ${counts.pending ?? '未判定'} · 总记录 ${counts.total ?? '未判定'}` : MISSING]);
  rows.push(['学习日报 · 剔除情况',
    num(audit.included) != null
      ? `纳入 ${audit.included} · 无效 ${audit.invalid ?? '未判定'} · 作废 ${audit.voided ?? '未判定'} · 事后 ${audit.posthoc ?? '未判定'} · 退役 ${audit.retired ?? '未判定'} · 待成熟 ${audit.pending ?? '未判定'}`
      : MISSING]);
  const rules = [...arr(learnall?.rulesUp3?.single), ...arr(learnall?.rulesZt?.single)].slice(0, 5);
  rows.push(['学习日报 · 当前规律（非今日新增）',
    rules.length ? rules.map(r => `${txt(r.txt) || '规律'}（样本 ${r.n ?? '未判定'} · 命中率 ${num(r.rate) != null ? (r.rate * 100).toFixed(1) + '%' : '未判定'} · 提升 ${r.lift ?? '未判定'}）`).join('；')
      : '未取得规律榜单 · 今日新增/掉出规律' + MISSING]);
  rows.push(['学习日报 · 当日新增样本', MISSING + '（后台未下发当日新增计数）']);
  const shadow = txt(agent?.agent?.shadowStatus) || txt(agent?.shadowStatus);
  rows.push(['学习日报 · 因子衰减与淘汰',
    shadow ? `影子状态 ${shadow} · 衰减因子与淘汰原因明细${MISSING}` : MISSING]);
  rows.push(['学习日报 · 候选验证',
    learnFused?.report ? `历史频率校验（非独立样本外验证）· 融合样本 ${learnFused.report.fusedN ?? '未判定'} · 就绪 ${learnFused.report.ready === true ? '是' : '否'} · 候选级验证明细${MISSING}`
      : MISSING]);
  const op = learnStatus?.status?.operation || {};
  rows.push(['学习日报 · 学习完成时间',
    `信号学习 ${op.finishedAt ? bjTime(op.finishedAt) : '未判定'} · 全市场学习入库日 ${txt(learnall?.lastDay) || '未判定'} · 落盘 ${learnall?.updatedAt ? bjTime(learnall.updatedAt) : '未判定'}`]);
  const hist = arr(learnHistory).filter(h => h && (!today || h.date === today)).slice(0, 8);
  rows.push(['学习日报 · 历史学习记录',
    hist.length ? hist.map(h => `${h.date || ''} ${h.time || ''} ${txt(h.kind) || ''} ${txt(h.item) || ''}`.trim()).join('；') : '暂无当日记录（按日日报存档' + MISSING + '）']);
  return rows;
}

// 2. 策略与因子评价：producerStrategyEvaluation / strategy dashboard / evolution
export function strategyEvalRows({ evaluation, dashboard, agent } = {}) {
  const rows = [];
  for (const g of arr(evaluation?.groups).slice(0, 12)) {
    rows.push([`策略评价 · ${txt(g.label) || txt(g.id) || '策略'}`,
      `样本 ${g.observed ?? '未判定'}/${g.expectedSamples ?? '未判定'} · 收高 ${g.up ?? '未判定'} · 收低 ${g.down ?? '未判定'} · 持平 ${g.flat ?? '未判定'} · 完整日等权毛变动 ${num(g.meanCompleteDayGrossPct) != null ? g.meanCompleteDayGrossPct.toFixed(2) + '%（未扣费）' : '未判定'} · 净收益/胜率/回撤${MISSING}`]);
  }
  if (!rows.length) rows.push(['策略评价', MISSING + '（未取得策略成熟证据）']);
  const items = arr(dashboard?.items);
  const weights = [];
  for (const it of items) for (const r of arr(it.rulesByStrategy)) {
    if (num(r.weight) != null && !weights.some(w => w[0] === r.name)) weights.push([txt(r.name) || '策略', r.weight]);
  }
  rows.push(['正式权重（现行评分）',
    weights.length ? weights.slice(0, 12).map(([n, w]) => `${n} ${w}`).join(' · ') + ' · 正式/影子身份与生效版本' + MISSING : MISSING]);
  rows.push(['影子候选权重', MISSING + '（仅有候选状态，无权重数值；未经验证不修改正式策略）']);
  rows.push(['权重变更前后与原因', MISSING]);
  rows.push(['审批状态', '未自动晋级 · 真实审批流' + MISSING]);
  rows.push(['因子评价', MISSING + '（命中/样本/胜率/收益/回撤/排名/环境适用性均无真实字段）']);
  const regime = txt(dashboard?.regime?.label) || txt(dashboard?.regime);
  rows.push(['市场环境', regime ? `当前 ${regime} · 逐策略适用范围见策略竞争证据（单环境不外推）` : '未判定']);
  if (agent?.agent?.shadowStatus) rows.push(['影子研究状态', agent.agent.shadowStatus]);
  return rows;
}

// 4. 真实刷新状态：只读 /api/state 已下发字段，不自造倒计时
export function refreshStatusRows(state, now = Date.now()) {
  const s = state || {};
  const clock = s.marketClock || {};
  const rows = [];
  if (clock.trading === false) {
    rows.push(['刷新状态', `休市${clock.nextOpenAt ? ' · 下一开市 ' + bjTime(clock.nextOpenAt) : ''} · 不循环假刷新`]);
  } else if (clock.trading === true) {
    rows.push(['刷新状态', '盘中采集']);
  } else rows.push(['刷新状态', '交易时段未判定']);
  rows.push(['上次成功更新 · 全市场', s.stocksAt ? bjTime(s.stocksAt) : '未判定']);
  rows.push(['上次成功更新 · 板块', s.sectorsAt ? bjTime(s.sectorsAt) : '未判定']);
  rows.push(['上次成功更新 · 重点层', s.loop?.lastTick ? bjTime(s.loop.lastTick) + (s.loop.running ? ' · 采集中' : '') : '未判定']);
  if (s.loop?.lastError) rows.push(['采集异常', String(s.loop.lastError).slice(0, 120)]);
  rows.push(['下一次刷新倒计时', MISSING + '（后台未下发下次刷新时点，不自造固定倒计时）']);
  return rows;
}

// 3. 可折叠卡片状态记忆（只存折叠布尔，不存敏感值）
export const FOLD_KEY = 'fayo-card-fold-v1';
export function readFoldState(storage) {
  try { const v = JSON.parse(storage?.getItem(FOLD_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; }
  catch { return {}; }
}
export function writeFoldState(storage, id, open) {
  if (!storage || typeof id !== 'string' || !id) return;
  const state = readFoldState(storage);
  state[id] = open === true;
  try { storage.setItem(FOLD_KEY, JSON.stringify(state)); } catch { /* 本机偏好不可用时静默 */ }
}
