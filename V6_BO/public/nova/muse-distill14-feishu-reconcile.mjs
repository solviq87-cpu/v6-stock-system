// muse-distill14-feishu-reconcile.mjs — 14号再下一波：飞书五类卡真实
// 证据回包逐卡对账（2026-12-18 真实值喂卡，缺段未判定核对）。
// 真实值来源（已归档凭据，非本模块新取数、不冒充后端回包）：
// - docs/validation/fayo-real-batch-A-20261219.md
// - docs/validation/fayo-326-real-batch-20261219b.md
// 新浪/腾讯双源交叉（12股现价差全0）、东财 push2ex 三池、新浪行业
// 板块49、新浪 MoneyFlow 日级（厂商按成交单大小分档，无盘中时点）。
// 红线：只构建+对账，恒 not_sent，不发真实通知；后端真值未供的段
// （策略状态/候选真源/风险等级/持仓）一律未判定，不用外部池冒充、
// 不填零、不下买卖指令；历史收盘明示非盘中实时。

import { buildFeishuCard, FEISHU_CARD_TYPES }
  from './muse-distill14-feishu-cards.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

const CLOSE = '2026-12-18T15:00:00+08:00';
const DAY = '2026-12-18'; // 日级证据只给日期，不臆造盘中时点
const GENERATED_AT = '2026-12-19T22:36:00+08:00';

// 12-18 真实证据束（逐值可回溯上列凭据）
export const REAL_EVIDENCE_1218 = Object.freeze([
  { label: '上证指数', value: 3619.74, changePct: 0.10,
    source: 'sina+tencent-crossVerified', asOf: CLOSE },
  { label: '深证成指', value: 10722.548, changePct: -0.84,
    source: 'sina+tencent-crossVerified', asOf: CLOSE },
  { label: '创业板指', value: 2338.389, changePct: -1.19,
    source: 'sina+tencent-crossVerified', asOf: CLOSE },
  { label: '涨停池', value: 50, source: 'eastmoney-push2ex', asOf: CLOSE },
  { label: '炸板池', value: 17, source: 'eastmoney-push2ex', asOf: CLOSE },
  { label: '跌停池', value: 12, source: 'eastmoney-push2ex', asOf: CLOSE },
  { label: '行业板块涨幅前三', value: '造纸+1.61%、酒店旅游+1.45%、酿酒+1.39%',
    source: 'sina-industry-49', asOf: DAY },
  { label: '600000收盘', value: 10.41, source: 'sina-kline', asOf: CLOSE },
  { label: '600000日K量(股)', value: 49476486, source: 'sina-kline', asOf: CLOSE },
  { label: '600000 MA20(自算computed)', value: 10.4185,
    source: 'tencent-unadjusted-kline-computed', asOf: DAY },
  { label: '600000主力净额日级(元,厂商分档)', value: 25520048,
    source: 'sina-moneyflow-daily', asOf: DAY },
]);

const ev = (...labels) => REAL_EVIDENCE_1218
  .filter((e) => labels.includes(e.label))
  .map(({ label, value, source, asOf }) => ({ label, value, source, asOf }));

const TREND = '上证3619.74（+0.10%）、深证成指10722.548（-0.84%）、创业板指2338.389（-1.19%）';
const SECTORS = '行业板块49个，涨幅前三：造纸+1.61%、酒店旅游+1.45%、酿酒+1.39%';
const LEVELS = '600000收盘10.41，MA20 10.4185（自算computed，仅价位证据，非买卖点）';
const POOL_RISK = '炸板17只、跌停12只（东财push2ex外部池，非后端候选真源）';

// 五类卡入参：有真实证据才填；后端真值未供字段故意缺席，由对账核对
// 其被列入 missing 且对应段未判定，禁止用外部池/行情冒充。
export function feishuCardInputs1218() {
  return {
    strategy: {
      cardType: 'strategy', generatedAt: GENERATED_AT,
      // strategyStatus：后端策略真值未供 → 缺席（未判定）
      data: { summary: '涨停50只、炸板17只、跌停12只（外部池口径）',
        dataTime: CLOSE },
      dashboard: { trend: TREND, levels: LEVELS, risk: POOL_RISK,
        checklist: ['核对后端策略状态真值', '核对六形态/十四/36正式口径'] },
      evidence: ev('上证指数', '涨停池', '炸板池', '跌停池', '600000收盘'),
      keyNumbers: [{ label: '涨停池', value: 50 }, { label: '炸板池', value: 17 },
        { label: '跌停池', value: 12 }, { label: '上证', value: 3619.74 }],
    },
    stock_selection: {
      cardType: 'stock_selection', generatedAt: GENERATED_AT,
      // resultStatus/resultCount：后端候选真源未供，涨停池50≠选股结果 → 缺席
      data: { dataTime: CLOSE },
      dashboard: { trend: SECTORS, risk: POOL_RISK,
        checklist: ['核对后端候选清单真源', '外部池成员资格待后端核验'] },
      evidence: ev('涨停池', '炸板池', '行业板块涨幅前三'),
      keyNumbers: [{ label: '涨停池(外部)', value: 50 },
        { label: '选股结果数', value: null }],
    },
    market_risk: {
      cardType: 'market_risk', generatedAt: GENERATED_AT, severity: 'warning',
      // riskLevel：无正式阈值裁决 → 缺席，不凭跌幅自创等级
      data: { marketScope: 'A股（指数/三池口径）',
        summary: '创业板指-1.19%、深证成指-0.84%，跌停12只', dataTime: CLOSE },
      dashboard: { trend: TREND, risk: POOL_RISK,
        checklist: ['核对正式风险阈值裁决', '下一交易日盘中复核'] },
      evidence: ev('上证指数', '深证成指', '创业板指', '跌停池'),
      keyNumbers: [{ label: '创业板指', value: 2338.389 },
        { label: '跌停池', value: 12 }, { label: '风险等级', value: null }],
    },
    position_risk: {
      cardType: 'position_risk', generatedAt: GENERATED_AT,
      // riskLevel/affectedCount/summary：持仓真值未供 → 全部缺席
      data: { dataTime: CLOSE },
      dashboard: { trend: TREND,
        risk: '持仓真值未供，个股持仓风险未判定',
        checklist: ['登录后核对真实持仓', '核对双账与可卖量'] },
      evidence: ev('上证指数', '创业板指'),
      keyNumbers: [{ label: '受影响持仓', value: null },
        { label: '上证', value: 3619.74 }],
    },
    daily_review: {
      cardType: 'daily_review', generatedAt: GENERATED_AT,
      data: { reviewDate: DAY,
        marketSummary: `${TREND}；涨停50只、炸板17只、跌停12只`,
        dataStatus: 'partial：真实行情已供，后端回包未供' },
      dashboard: {
        conclusion: '2026-12-18收盘：上证+0.10%，创业板-1.19%，涨停50/炸板17/跌停12',
        trend: SECTORS, levels: LEVELS, risk: POOL_RISK,
        // catalyst：公告/新闻证据未供 → 缺席（未判定）
        checklist: ['复盘T+1样本待首次提示凭据', '催化证据待公告源接入'] },
      evidence: ev('上证指数', '深证成指', '创业板指', '涨停池', '炸板池',
        '跌停池', '行业板块涨幅前三', '600000收盘',
        '600000主力净额日级(元,厂商分档)'),
      keyNumbers: [{ label: '上证', value: 3619.74 }, { label: '涨停池', value: 50 },
        { label: '炸板池', value: 17 }, { label: '跌停池', value: 12 }],
    },
  };
}

// 逐卡期望对账表：missing 必填缺失、undecided 未判定段、values 须在
// markdown 原样出现的真实值。任一不符即对账失败，不放行冒充。
export const RECONCILE_EXPECT_1218 = Object.freeze({
  strategy: { missing: ['strategyStatus'],
    undecided: ['conclusion', 'catalyst'],
    values: ['3619.74', '涨停池 50', '炸板池 17', '跌停池 12', '10.4185'] },
  stock_selection: { missing: ['resultCount', 'resultStatus'],
    undecided: ['conclusion', 'levels', 'catalyst'],
    values: ['造纸+1.61%', '涨停池(外部) 50', '选股结果数 未判定'] },
  market_risk: { missing: ['riskLevel'],
    undecided: ['conclusion', 'levels', 'catalyst'],
    values: ['2338.389', '-1.19%', '跌停池 12', '风险等级 未判定'] },
  position_risk: { missing: ['affectedCount', 'riskLevel', 'summary'],
    undecided: ['conclusion', 'levels', 'catalyst'],
    values: ['受影响持仓 未判定', '3619.74'] },
  daily_review: { missing: [], undecided: ['catalyst'],
    values: ['3619.74', '涨停50/炸板17/跌停12', '造纸+1.61%', '10.41'] },
});

const sorted = (a) => [...a].sort();

/** 逐卡对账：返回每卡状态/缺失/未判定段/证据审计/校验结果。
 *  恒 not_sent、countsAsReal=false；built≠整卡完整（看段完整度）。 */
export function reconcileFeishuCards1218() {
  if (payloadRejection({ ok: true })) throw new Error('判定真源异常');
  const inputs = feishuCardInputs1218();
  const cards = {};
  for (const type of Object.keys(FEISHU_CARD_TYPES)) {
    const r = buildFeishuCard(inputs[type]);
    const exp = RECONCILE_EXPECT_1218[type];
    const checks = {
      notSent: r.delivery?.state === 'not_sent',
      historicalClose: r.dataFreshness === 'historical-close'
        && r.markdown.includes('历史收盘，非盘中实时'),
      missingMatches: JSON.stringify(sorted(r.missing ?? []))
        === JSON.stringify(sorted(exp.missing)),
      undecidedMatches: JSON.stringify(sorted(r.undecidedSections ?? []))
        === JSON.stringify(sorted(exp.undecided)),
      evidenceAllValid: r.evidenceAudit.valid === r.evidenceAudit.total
        && r.evidenceAudit.valid > 0,
      realValuesPresent: exp.values.every((v) => r.markdown.includes(v)),
      noFakeDelivery: !/已送达|已发送|发送成功/.test(r.markdown),
      noTradeInstruction: !/建议买入|建议卖出|立即买入|立即卖出/.test(r.markdown),
      // 唯一主按钮与冻结规范一致（持仓卡仅「查看持仓风险」，不下指令）
      primaryActionMatches: r.card?.card?.elements?.[1]?.actions?.[0]
        ?.text?.content === FEISHU_CARD_TYPES[type].primaryAction,
    };
    cards[type] = {
      label: FEISHU_CARD_TYPES[type].label, state: r.state,
      missing: r.missing, undecidedSections: r.undecidedSections,
      segmentCompleteness: r.segmentCompleteness,
      evidenceAudit: r.evidenceAudit, dataFreshness: r.dataFreshness,
      delivery: r.delivery, countsAsReal: false,
      checks, pass: Object.values(checks).every(Boolean),
      markdown: r.markdown,
    };
  }
  const list = Object.values(cards);
  return {
    tradeDay: DAY, generatedAt: GENERATED_AT, cards,
    summary: {
      total: list.length,
      built: list.filter((c) => c.state === 'built').length,
      undetermined: list.filter((c) => c.state === 'undetermined').length,
      rejected: list.filter((c) => c.state === 'rejected').length,
      undecidedSegmentTotal: list
        .reduce((n, c) => n + c.undecidedSections.length, 0),
      allChecksPass: list.every((c) => c.pass),
    },
    delivery: { state: 'not_sent' }, countsAsReal: false,
  };
}
