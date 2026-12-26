// muse-distill14-feishu-cards.mjs — 14号下一波蒸馏：DSA 报告/飞书卡版式
// 蒸馏来源（只借版式与字段序，独立实现，未复制外部代码、未下载运行）：
// - daily_stock_analysis (ZhuLinsen/daily_stock_analysis, MIT)：决策仪表盘
//   字段序（核心结论→评分/趋势→买卖点→风险→催化→检查清单）、飞书卡片
//   渲染/超长截断/一行披露降级语义。
// 绯曜红线内适配：
// - 评分/买卖点一律换真实证据：证据完整度只由带 source+asOf 的真实证据
//   条数复算；模型自报 score/buyPoint/sellPoint/llm* 字段直接拒绝整卡，
//   禁模型编分。缺证据=未判定，不填零、不显 0 分、不下买卖指令。
// - 五类卡（策略/选股/市场风险/持仓风险/每日复盘）字段结构与层级按
//   冻结交接规范 §10.1/§C.2：严重度+类型+时间→一句话结论→关键数字
//   2–4 项→影响对象/触发依据→唯一主按钮→次要详情折叠；持仓风险卡
//   不下直接买卖指令；禁用必涨/必买/稳赚等绝对词。
// - 只构建卡片载荷，恒 delivery.state='not_sent'，不发真实通知、不含
//   webhook/密钥；敏感值出现在入参即拒绝且不回显。真实发送待本人配置
//   通道后由主工程集成，本模块不冒充已实发/已送达。

import { payloadRejection } from './muse-wiring-state.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const UNDECIDED = '未判定';

export const FEISHU_CARD_TYPES = Object.freeze({
  strategy:        { label: '策略通知',   primaryAction: '查看策略',
    required: ['strategyStatus', 'summary', 'dataTime'] },
  stock_selection: { label: '选股通知',   primaryAction: '查看候选清单',
    required: ['resultStatus', 'resultCount', 'dataTime'] },
  market_risk:     { label: '市场风险',   primaryAction: '查看风险',
    required: ['riskLevel', 'marketScope', 'summary', 'dataTime'] },
  position_risk:   { label: '持仓风险',   primaryAction: '查看持仓风险',
    required: ['riskLevel', 'affectedCount', 'summary', 'dataTime'] },
  daily_review:    { label: '复盘通知',   primaryAction: '开始复盘',
    required: ['reviewDate', 'marketSummary', 'dataStatus'] },
});

// DSA 仪表盘字段序 → 绯曜真实证据段（顺序固定，缺段显未判定不跳过造假完整）
export const DASHBOARD_FIELD_ORDER = Object.freeze([
  'conclusion',   // 核心结论（须有证据支撑，否则未判定）
  'evidence',     // 评分→证据完整度（真实证据条数复算，非模型分）
  'trend',        // 趋势（真实指标证据）
  'levels',       // 买卖点→关键价位证据（无真实价位=未判定，不给指令）
  'risk',         // 风险
  'catalyst',     // 催化（公告/新闻证据，带发布时间防未来）
  'checklist',    // 检查清单
]);

const BANNED = /必涨|必买|稳赚| guaranteed|稳赚不赔|包赚/;
const SENSITIVE_KEY = /webhook|secret|token|password|api[_-]?key/i;
const MODEL_SCORE_KEY = /^(score|rating|buyPoint|sellPoint|targetPrice|llm.*|model.*)$/i;

function scanKeys(v, seen = new Set()) {
  if (!v || typeof v !== 'object' || seen.has(v)) return null;
  seen.add(v);
  for (const [k, val] of Object.entries(v)) {
    if (SENSITIVE_KEY.test(k)) return 'sensitive-field';
    if (MODEL_SCORE_KEY.test(k) && val !== null && val !== undefined)
      return 'model-score-forbidden';
    const r = scanKeys(val, seen);
    if (r) return r;
  }
  return null;
}

const trunc = (s, n) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// 证据条目：必须带 source + asOf（真实时点）才计入；无源/无时点不计、
// 不升级结论。未来时点（>generatedAt）拒绝计入，防未来函数。
function auditEvidence(list, generatedAt) {
  const items = Array.isArray(list) ? list : [];
  let valid = 0; const rejected = [];
  for (const e of items) {
    if (!isObj(e) || !e.source || !e.asOf || Number.isNaN(Date.parse(e.asOf))) {
      rejected.push('evidence-missing-source-or-asof'); continue;
    }
    if (generatedAt && Date.parse(e.asOf) > Date.parse(generatedAt)) {
      rejected.push('evidence-from-future'); continue;
    }
    valid += 1;
  }
  return { total: items.length, valid, rejected };
}

const fmtVal = (v) => (v === null || v === undefined || v === '' ? UNDECIDED
  : isNum(v) ? String(v) : trunc(v, 60));

/**
 * 构建飞书五类卡载荷（不发送）。
 * input: { cardType, title, severity?, generatedAt, data:{...必填/可选},
 *          dashboard:{ conclusion, trend, levels, risk, catalyst, checklist },
 *          evidence:[{label,value,source,asOf}], keyNumbers:[{label,value}] }
 * 返回 { ok, state:'built'|'rejected'|'undetermined', card?, markdown?,
 *        missing:[], delivery:{state:'not_sent'}, countsAsReal:false }
 */
export function buildFeishuCard(input) {
  const reject = (reason) => ({ ok: false, state: 'rejected', reason,
    missing: [], delivery: { state: 'not_sent' }, countsAsReal: false });
  if (!isObj(input)) return reject('input-not-object');
  // 判定真源：拒绝信封（ok:false/error 等）不构建卡片冒充正常通知
  const env = {};
  for (const k of ['ok', 'success', 'error']) if (k in input) env[k] = input[k];
  if (payloadRejection(env)) return reject('envelope-rejected');
  const bad = scanKeys(input);
  if (bad) return reject(bad); // 不回显敏感值/模型分原文
  const spec = FEISHU_CARD_TYPES[input.cardType];
  if (!spec) return reject('unknown-card-type');
  if (input.isDemo === true) return reject('demo-not-sendable');

  const data = isObj(input.data) ? input.data : {};
  const missing = spec.required.filter((f) =>
    data[f] === null || data[f] === undefined || data[f] === '');
  // 合法零：resultCount/affectedCount 真实为 0 不算缺失（上面已放行 0）
  const ev = auditEvidence(input.evidence, input.generatedAt);
  const dash = isObj(input.dashboard) ? input.dashboard : {};

  // 结论无有效证据支撑 → 未判定，不照抄调用方结论冒充已核验
  const conclusion = ev.valid > 0 && dash.conclusion
    ? trunc(dash.conclusion, 120) : UNDECIDED;
  const evidenceLine = ev.total === 0 ? UNDECIDED
    : `真实证据 ${ev.valid}/${ev.total} 条（带来源与时点）`;
  const seg = (v) => (v === null || v === undefined || v === ''
    ? UNDECIDED : trunc(Array.isArray(v) ? v.join('；') : v, 200));
  const sections = {
    conclusion,
    evidence: evidenceLine,
    trend: seg(dash.trend),
    levels: seg(dash.levels), // 关键价位证据；缺=未判定，永不生成买卖指令
    risk: seg(dash.risk ?? data.riskNote),
    catalyst: seg(dash.catalyst),
    checklist: seg(dash.checklist),
  };
  if (BANNED.test(Object.values(sections).join(' ')) ||
      BANNED.test(String(input.title ?? '')))
    return reject('banned-absolute-wording');

  const keyNumbers = (Array.isArray(input.keyNumbers) ? input.keyNumbers : [])
    .slice(0, 4)
    .map((k) => ({ label: trunc(k?.label ?? '', 20), value: fmtVal(k?.value) }));
  const severity = ['info', 'warning', 'high'].includes(input.severity)
    ? input.severity : 'info';
  const title = trunc(input.title || spec.label, 32);
  const dataTime = data.dataTime ?? data.reviewDate ?? null;
  // 历史收盘数据不得冒充盘中实时：数据日期早于生成日期须明示。
  // 日期按 ISO 日期部分比较（入参时点带 +08:00 口径）；不可解析=未判定。
  const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? ''))
    ? String(v).slice(0, 10) : null);
  const dataDay = dayOf(dataTime); const genDay = dayOf(input.generatedAt);
  const dataFreshness = !dataDay || !genDay ? UNDECIDED
    : dataDay < genDay ? 'historical-close' : 'same-day';
  const undecidedSections = DASHBOARD_FIELD_ORDER
    .filter((k) => sections[k] === UNDECIDED);

  const lines = [
    `**${spec.label}** · ${severity} · 数据时间 ${fmtVal(dataTime)}` +
      (dataFreshness === 'historical-close' ? '（历史收盘，非盘中实时）' : ''),
    `结论：${sections.conclusion}`,
    ...(keyNumbers.length
      ? [keyNumbers.map((k) => `${k.label} ${k.value}`).join('｜')] : []),
    `证据：${sections.evidence}`,
    `趋势：${sections.trend}`,
    `关键价位：${sections.levels}`,
    `风险：${sections.risk}`,
    `催化：${sections.catalyst}`,
    `检查清单：${sections.checklist}`,
    ...(missing.length ? [`缺失字段（未判定）：${missing.join('、')}`] : []),
  ];
  const markdown = trunc(lines.join('\n'), 4000); // 超长截断（DSA 渲染语义）

  const card = {
    msg_type: 'interactive',
    card: {
      header: { title: { tag: 'plain_text', content: title },
        template: severity === 'high' ? 'red'
          : severity === 'warning' ? 'orange' : 'blue' },
      elements: [
        { tag: 'markdown', content: markdown },
        { tag: 'action', actions: [{ tag: 'button',
          text: { tag: 'plain_text', content: spec.primaryAction },
          type: 'primary', value: { cardType: input.cardType } }] },
      ],
    },
  };
  return {
    ok: missing.length === 0 && ev.valid > 0,
    state: missing.length === 0 && ev.valid > 0 ? 'built' : 'undetermined',
    cardType: input.cardType, fieldOrder: [...DASHBOARD_FIELD_ORDER],
    sections, keyNumbers, missing, undecidedSections, dataFreshness,
    // built 只表示载荷可构建；段完整度另计，缺段未判定不得称整卡完整
    segmentCompleteness: {
      decided: DASHBOARD_FIELD_ORDER.length - undecidedSections.length,
      total: DASHBOARD_FIELD_ORDER.length,
    },
    evidenceAudit: ev, card, markdown,
    delivery: { state: 'not_sent' }, // 只构建不发送，无回执不显已送达
    countsAsReal: false,
  };
}
