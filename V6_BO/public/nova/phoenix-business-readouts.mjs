import {readableSection,receiptOk} from './muse-wiring-state.mjs';
import {readProducerStrategyEvaluation} from './producer-strategy-evaluation.mjs';
import {PRODUCER_LABELS} from './producer-review-contract.mjs';
// 凤凰业务展示投影：只读现有接口字段，缺失标未判定/待后台补齐，不编数值。
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const arr = v => (Array.isArray(v) ? v : []);
export function bjTime(v) {
  const t = typeof v === 'number' ? v : Date.parse(v ?? '');
  return Number.isSafeInteger(t) && t > 0 && t <= 8640000000000000 - 28800000 ? new Date(t + 28800000).toISOString().slice(0, 19).replace('T', ' ') + ' 北京时间' : '未判定';
}
const MISSING = '未判定 · 待后台补齐';

// learnHistory 日期归一：后端流水 date 可能是 YYYYMMDD 或 YYYY-MM-DD，
// 只认这两种形状，其余不猜、不归入任何一天。
export function normalizeLearnDate(v) {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (!m || ![8, 10].includes(v.trim().length)) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const at = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === day ? day : null;
}
// learnHistory 中实际存在的日期（降序去重），供日期切换器只列有记录的日子。
export function learnHistoryDates(learnHistory) {
  return [...new Set(arr(learnHistory).map(h => normalizeLearnDate(h?.date)).filter(Boolean))]
    .sort().reverse();
}
// 按选定日期过滤 learnHistory；selectedDate 缺省/无效时不冒充某一天，返回空并由调用方明示。
export function learnHistoryForDate(learnHistory, selectedDate) {
  const day = normalizeLearnDate(selectedDate);
  if (!day) return [];
  return arr(learnHistory).filter(h => h && normalizeLearnDate(h.date) === day);
}

export function learningHistoryRow(learnHistory, selectedDate) {
  const day = normalizeLearnDate(selectedDate);
  const hist = day ? learnHistoryForDate(learnHistory, day).slice(0, 8) : [];
  return ['学习日报 · 历史学习记录' + (day ? `（${day}）` : ''),
    !day ? '未选定日期，不把全部流水冒充当日记录；请按可切换日期选择'
      : hist.length ? hist.map(h => `${normalizeLearnDate(h.date) || ''} ${h.time || ''} ${txt(h.kind) || ''} ${txt(h.item) || ''}`.trim()).join('；')
      : `${day} 暂无记录（按日日报存档` + MISSING + '）'];
}

// 1. 每日学习日报：learn-status / learn-fused / learnall-status / agent-status / learnHistory
// selectedDate 为日期切换选定日（优先于 today）；两者都缺省时只列可切换日期，不把全部流水冒充当日。
export function learningDailyRows({ learnStatus, learnFused, learnall, agent, learnHistory, today, selectedDate, now = Date.now() } = {}) {
  const rows = [];
  const counts = learnStatus?.status?.counts || {};
  const asOf = Number.isSafeInteger(now) && now > 0 && now <= 8640000000000000 - 28800000 ? now : null;
  const validClock = t => Number.isSafeInteger(t) && t > 0 && t <= asOf;
  const validCount = n => Number.isSafeInteger(n) && n >= 0;
  const countText = n => validCount(n) ? n : '未判定';
  const audit = learnFused?.report?.audit || {};
  rows.push(['学习日报 · 有效样本',
    validCount(counts.matured) && (!validCount(counts.total) || counts.matured + (validCount(counts.pending) ? counts.pending : 0) <= counts.total)
      ? `已成熟 ${counts.matured} 条记录 · 待回验 ${countText(counts.pending)} · 总记录 ${countText(counts.total)} · 未核独立样本数` : MISSING]);
  rows.push(['学习日报 · 剔除情况',
    validCount(audit.included)
      ? `纳入 ${audit.included} · 无效 ${countText(audit.invalid)} · 作废 ${countText(audit.voided)} · 事后 ${countText(audit.posthoc)} · 退役 ${countText(audit.retired)} · 待成熟 ${countText(audit.pending)}`
      : MISSING]);
  // mineRules already emits percentage points for both targets. A value below
  // one is a small percentage too. labelZt also accepts intraday near-limits.
  const up = arr(learnall?.rulesUp3?.single), near = arr(learnall?.rulesZt?.single);
  const threshold = num(learnall?.labelThr);
  const upLabel = threshold != null ? `次日涨幅≥${threshold}%` : '次日涨幅达标';
  function ruleLine(label, rule) {
    const hasSample = validCount(rule?.n) && rule.n > 0;
    const rate = num(rule?.rate), lift = num(rule?.lift);
    const pct = hasSample && rate != null && rate >= 0 && rate <= 100 ? rate.toFixed(1) + '%' : null;
    const ratio = pct && lift != null && lift >= 0 ? `为基准的 ${lift} 倍` : '基准倍数未判定';
    return `${label} · ${txt(rule?.txt) || '规律未判定'}（样本 ${countText(rule?.n)} · 命中率 ${pct || '未判定'} · ${ratio}）`;
  }
  const rules = [];
  for (let i = 0; i < Math.max(up.length, near.length) && rules.length < 5; i++) {
    if (i < up.length) rules.push(ruleLine(upLabel, up[i]));
    if (i < near.length && rules.length < 5) rules.push(ruleLine('次日近涨停（含盘中）', near[i]));
  }
  rows.push(['学习日报 · 当前规律（非今日新增）',
    rules.length ? rules.join('；') : '未取得规律榜单 · 今日新增/掉出规律' + MISSING]);
  rows.push(['学习日报 · 当日新增样本', MISSING + '（后台未下发当日新增计数）']);
  const shadow = txt(agent?.agent?.shadowStatus) || txt(agent?.shadowStatus);
  rows.push(['学习日报 · 因子衰减与淘汰',
    shadow ? `影子状态 ${shadow} · 衰减因子与淘汰原因明细${MISSING}` : MISSING]);
  rows.push(['学习日报 · 候选验证',
    learnFused?.report ? `历史频率校验（非独立样本外验证）· 融合样本 ${countText(learnFused.report.fusedN)} · 就绪 ${learnFused.report.ready === true ? '是' : learnFused.report.ready === false ? '否' : '未判定'} · 候选级验证明细${MISSING}`
      : MISSING]);
  const op = learnStatus?.status?.operation || {};
  // A failure has an end clock too. The historical replay clock and the
  // database write clock cannot replace a successful operation receipt.
  const finished = op.state === 'success' && validClock(op.finishedAt) &&
    (op.startedAt === undefined || validClock(op.startedAt) && op.startedAt <= op.finishedAt);
  const state = ({failed: '处理失败', running: '处理中', idle: '尚无处理记录'})[op.state];
  const operation = finished ? `最近一次处理完成 ${bjTime(op.finishedAt)}${op.newOutcomes === 0 ? ' · 未净增成熟标签' : ''}`
    : `${state || '处理时钟待核对'} · 学习完成时间未判定`;
  const lastDay = normalizeLearnDate(learnall?.lastDay);
  const stored = validClock(learnall?.updatedAt) && lastDay && lastDay <= bjTime(learnall.updatedAt).slice(0, 10);
  rows.push(['学习日报 · 学习完成时间',
    `${operation} · 全市场学习入库日 ${stored ? lastDay : '未判定'} · 落盘 ${stored ? bjTime(learnall.updatedAt) : '未判定'}`]);
  const dates = learnHistoryDates(learnHistory);
  const day = normalizeLearnDate(selectedDate) || normalizeLearnDate(today);
  rows.push(['学习日报 · 可切换日期',
    dates.length ? dates.slice(0, 14).join('、') + (dates.length > 14 ? ` 等共 ${dates.length} 天` : '') +
      '（仅 learnHistory 已有记录的日期；按日日报存档实体' + MISSING + '）'
      : 'learnHistory 无可识别日期记录（按日日报存档' + MISSING + '）']);
  rows.push(learningHistoryRow(learnHistory, day));
  return rows;
}

// 2. 策略与因子评价：producerStrategyEvaluation / strategy dashboard / evolution
export function strategyEvalRows({ evaluation, asOf, producerReceipt=false, dashboard, agent } = {}) {
  const rows = [];
  const central=evaluation?.mode==='original-frozen-strategy-evidence-v1';
  // A malformed independent receipt must never fall through to the legacy
  // presentation. The cutoff is supplied by the enclosing review.
  const independent=producerReceipt || (evaluation?.mode!=null && !central);
  const checked=independent?readProducerStrategyEvaluation(evaluation,{asOf}):null;
  const unavailable=['source-unavailable','calendar-unknown'].includes(evaluation?.status) ||
    evaluation?.sourceUnavailableDays>0 ||
    ((central||evaluation?.sourceStatus!=null)&&evaluation?.sourceStatus!=='available');
  const unbound=(central||evaluation?.asOf!=null)&&(!Number.isSafeInteger(asOf)||asOf<=0||evaluation?.asOf!==asOf);
  const authorityClaim=['canTrade','canApprove','canNotify','changesWeights','changesProduction','rankingCertified']
    .some(k=>evaluation?.[k]===true);
  if(independent&&!checked)rows.push(['策略评价','原策略版本、查阅时点或分组凭据未能核对']);
  if(checked){
    const v=checked.raw;
    rows.push(['独立发布范围',`已读分组 ${v.groups.length}/${v.totalGroups}`+
      (v.truncatedGroups?` · ${v.truncatedGroups} 组未返回`:'')+
      (unavailable?' · 原来源或交易日历待核验':'')+' · '+bjTime(asOf)]);
  }
  const groups=independent?(checked?.groups||[]):arr(evaluation?.groups).map(raw=>({raw}));
  for(const entry of groups){
    const g=entry.raw;
    if(!g||entry.valid===false){
      rows.push(['策略评价 · 分组待核验','原始计数或分母待核对']);continue;
    }
    const label=independent?(entry.identity?PRODUCER_LABELS[g.producer]:'原策略待核验'):
      txt(g.label)||txt(g.strategy)||txt(g.id)||'策略';
    const version=independent&&!entry.identity?null:txt(g.strategyVersion);
    const fingerprint=independent?g.originalRuleFingerprint:g.ruleFingerprint;
    const title=[label,version?'原版本 '+version:'原版本待核验',
      [1,3,5,10,20].includes(g.horizon)?'T+'+g.horizon:'期限待核验',txt(g.source),
      typeof fingerprint==='string'&&/^[a-f0-9]{64}$/.test(fingerprint)?'原规则 '+fingerprint.slice(0,12):null].filter(Boolean).join(' · ');
    const mean=unavailable||unbound||authorityClaim||(central&&g.versionVerified!==true)?null:
      independent?entry.mean:num(g.meanCompleteDayGrossPct);
    rows.push(['策略评价 · '+title,
      `样本 ${g.observed ?? '未判定'}/${g.expectedSamples ?? '未判定'} · 收高 ${g.up ?? '未判定'} · 收低 ${g.down ?? '未判定'} · 持平 ${g.flat ?? '未判定'}`+
      ` · 待收盘 ${g.pending ?? '未判定'} · 未知 ${g.unknown ?? '未判定'} · 完整日 ${g.completeDays ?? '未判定'}/${g.selectedDays ?? '未判定'}`+
      ` · 完整日等权毛变动 ${mean != null ? mean.toFixed(2) + '%（未扣费）' : '未判定'} · 净收益/胜率/回撤${MISSING}`]);
  }
  if (!groups.length&&(!independent||checked)) rows.push(['策略评价', MISSING + '（未取得策略成熟证据）']);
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
  // C20 串联：本地因子表是浏览器内导入 CSV 计算，与后台因子评价层分开标注，
  // 不把本地胜率/研究权重冒充后台评价。入口为既有 lab/learning 历史K线样本分区。
  rows.push(['本地因子表入口',
    '历史K线样本因子表（训练样本/胜率95%区间/盈亏比/大亏比例/研究权重）为本地导入计算、非后台因子评价层；' +
    '入口 /nova/index.html#/lab/learning（历史K线样本），导入 CSV 后在本机计算，不发送服务器']);
  const regime = txt(dashboard?.regime?.label) || txt(dashboard?.regime);
  rows.push(['市场环境', regime ? `当前 ${regime} · 逐策略适用范围见策略竞争证据（单环境不外推）` : '未判定']);
  if (agent?.agent?.shadowStatus) rows.push(['影子研究状态', agent.agent.shadowStatus]);
  return rows;
}

// 2b. C21 公开因子：注册表来自 agent-status.catalog（GET 只读），
// 计算结果来自显式 POST /api/research/public-factors 的既有回包。
// 本投影不触发计算：无计算回包时明示未执行，不把注册表冒充因子值。
export function publicFactorRows({ agent, publicFactors } = {}) {
  const rows = [];
  const catalog = arr(agent?.catalog).length ? arr(agent.catalog)
    : arr(publicFactors?.result?.catalog).length ? arr(publicFactors.result.catalog)
    : arr(publicFactors?.catalog);
  if (catalog.length) {
    for (const f of catalog.slice(0, 12)) {
      if (!f || typeof f !== 'object') continue;
      rows.push([`公开因子注册表 · ${txt(f.label) || txt(f.id) || '因子'}`,
        [`id ${txt(f.id) || '未判定'}`, f.version ? `版本 ${f.version}` : null,
         txt(f.formula) ? `公式 ${txt(f.formula)}` : null,
         num(f.minBars) != null ? `最少日线 ${f.minBars}` : null,
         arr(f.requiredFields).length ? `所需字段 ${arr(f.requiredFields).join('、')}` : null,
         txt(f.unit) ? `单位 ${txt(f.unit)}` : null,
         txt(f.orientation) ? `方向 ${txt(f.orientation)}（未验证不作信号）` : null,
         txt(f.sourceLicense) ? `许可 ${txt(f.sourceLicense)}` : null,
        ].filter(Boolean).join(' · ')]);
    }
  } else rows.push(['公开因子注册表', MISSING + '（agent-status 未下发 catalog）']);
  const result = publicFactors?.result && typeof publicFactors.result === 'object'
    ? publicFactors.result : publicFactors;
  const observations = arr(result?.observations);
  if (!observations.length) {
    rows.push(['公开因子计算',
      '未执行计算（POST /api/research/public-factors 为显式计算，导航/开卡不自动触发；请在因子工作台核对逐股缺项后计算）']);
    return rows;
  }
  for (const ob of observations.slice(0, 8)) {
    if (!ob || typeof ob !== 'object') continue;
    const parts = arr(ob.factors).map(f => {
      if (!f || typeof f !== 'object') return null;
      const id = txt(f.id) || '因子';
      if (f.status === 'available' && num(f.value) != null) return `${id} ${f.value}`;
      const reasons = arr(f.reasons).filter(r => typeof r === 'string' && r.trim());
      return `${id} 未判定${reasons.length ? '（' + reasons.join('、') + '）' : ''}`;
    }).filter(Boolean);
    rows.push([`公开因子计算 · ${txt(ob.symbol) || txt(ob.code) || '证券'}`,
      (txt(ob.asOf) ? `截至 ${txt(ob.asOf)} · ` : '') +
      (parts.length ? parts.join(' · ') : '回包无逐因子结果，未判定') +
      ' · 仅研究，不交易、不自动晋级']);
  }
  return rows;
}

// 2c. selection-command/context 三种既有回包（资金窗口/条件/收盘日线）的
// 前端可接呈现：字段存在才显，缺失不补零、不把覆盖数冒充全市场。
export function selectionContextRows(reply) {
  const d = reply && typeof reply === 'object' ? reply : null;
  if (!d) return [];
  const rows = [];
  const push = (label, value) => { if (value != null && value !== '') rows.push([label, String(value)]); };
  if (!readableSection(d)) {
    push('选股上下文', receiptOk(d)===false ? txt(d.error) || txt(d.status) || '未取得' : '未取得');
    return rows;
  }
  push('选股上下文 · 交易日', txt(d.day));
  push('选股上下文 · 状态', txt(d.status));
  if (num(d.days) != null) push('选股上下文 · 资金窗口', `${d.days} 个交易日`);
  if (arr(d.expectedDays).length)
    push('选股上下文 · 期望交易日', arr(d.expectedDays).join('、'));
  const cov = d.coverage && typeof d.coverage === 'object' ? d.coverage : null;
  if (cov) {
    const parts = [
      num(cov.total) != null ? `候选 ${cov.total}` : null,
      num(cov.returned) != null ? `返回 ${cov.returned}` : null,
      num(cov.complete) != null ? `资金完整 ${cov.complete}` : null,
      num(cov.missing) != null ? `缺失 ${cov.missing}` : null,
      num(cov.rejectedRecords) != null ? `拒绝记录 ${cov.rejectedRecords}` : null,
      cov.truncated === true ? '已截断（非全量）' : null,
      txt(cov.scope) ? `范围 ${txt(cov.scope)}` : null,
    ].filter(Boolean);
    if (parts.length) push('选股上下文 · 覆盖', parts.join(' · '));
  }
  if (d.byCode && typeof d.byCode === 'object')
    push('选股上下文 · 条件依据', `${Object.keys(d.byCode).length} 只已有条件字段（字段存在才判，缺失为未知）`);
  if (d.financialByCode && typeof d.financialByCode === 'object')
    push('选股上下文 · 财务依据', `${Object.keys(d.financialByCode).length} 只已有财务证据投影`);
  if (num(d.until) != null) push('选股上下文 · 依据截止', bjTime(d.until));
  if (txt(d.scope)) push('选股上下文 · 范围', txt(d.scope) + (d.retrospective === true ? ' · 回顾性' : ''));
  if (num(d.listed) != null || num(d.stored) != null || num(d.reviewed) != null)
    push('选股上下文 · 收盘日线',
      [`名册 ${d.listed ?? '未判定'}`, `缓存 ${d.stored ?? '未判定'}`,
       `本批核对 ${d.reviewed ?? '未判定'}`, `可核 ${arr(d.items).length}`].join(' · '));
  const gaps = d.gaps && typeof d.gaps === 'object' ? d.gaps : null;
  if (gaps) {
    const parts = [['history', '历史不足'], ['identity', '身份待核'],
      ['session', '连续性异常'], ['excluded', '范围排除']]
      .filter(([k]) => num(gaps[k]) != null).map(([k, label]) => `${label} ${gaps[k]}`);
    if (parts.length) push('选股上下文 · 缺项', parts.join(' · '));
  }
  push('选股上下文 · 说明', txt(d.note));
  if (d.canTrade === false) push('选股上下文 · 边界', '仅研究观察，不构成交易依据');
  return rows;
}

// 2d. state.indexWindowResearch（edit+盘中才下发）前端可接呈现：
// 字段存在才显；无字段（只读/休市未下发）返回空，不冒充无异动。
export function indexWindowRows(view) {
  const d = view && typeof view === 'object' ? view : null;
  if (!d) return [];
  const rows = [];
  const parts = [
    txt(d.mode) ? `模式 ${txt(d.mode)}` : null,
    num(d.priorDaysObserved) != null || num(d.priorDaysRequired) != null
      ? `可比历史日 ${d.priorDaysObserved ?? '未判定'}/${d.priorDaysRequired ?? '未判定'}` : null,
    Array.isArray(d.events) ? `当前窗口异动 ${d.events.length} 条` : null,
    Array.isArray(d.continuity) ? `连续性版本 ${d.continuity.length} 条` : null,
    d.canTrade === false ? '仅研究线索，原因待核，不构成交易依据' : null,
  ].filter(Boolean);
  if (parts.length) rows.push(['指数窗口研究', parts.join(' · ')]);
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
