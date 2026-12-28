// muse-source-efunds-indexhub.mjs — 隔离适配器（未接正式入口、未推送、未注册）
// 来源：易方达基金「指数直通车」AI Skills v3（基金公司官方数据开放）。
// 授权：个人在微信「指数直通车」小程序 AI Skills 页申请 API Key，每日 500 次免费调用。
// 合规约束（官方 skill 条款）：所有数据访问必须经官方 scripts/api_client.py，
// 禁止自编 HTTP 直连数据服务。故本模块不发任何网络请求、不保存/不读取 Key 值，
// 只做：批次规划（额度守卫）、api_client 调用描述构造、响应归一化（缺失保持 null，不填零）。
// 未验：quote/stock/list 单批上限官方 catalog 未公开数字，下方 50 为保守假设（参照 quote/etf/list 上限 50），
// 拿到 Key 后须以 catalog/实测为准再调；字段名以 catalog 为准，归一化做防御式多名兼容。

import { payloadRejection } from './muse-wiring-state.mjs';
export const EFUNDS_INDEXHUB = Object.freeze({
  sourceId: 'efunds-indexhub',
  provider: '易方达基金·指数直通车 AI Skills v3',
  dailyQuota: 500, // 官方公开：每位用户每日 500 次免费 API 调用
  assumedStockBatch: 50, // 未验假设，见上
  endpoints: Object.freeze({
    stockList: 'quote/stock/list', // 批量个股最新价/涨跌幅/行情时间（body builders[]）
    etfList: 'quote/etf/list', // 批量 ETF 精简行情，上限 50
    indexList: 'quote/index/list', // 批量指数点位/涨跌/成交/昨收/精确行情时间+分钟序列
  }),
  keyEnvName: 'INDEX_HUB_API_KEY', // 仅名称；本模块不读取其值
});

// 额度守卫：给定重点股数量与刷新间隔，估算单日调用是否超 500。
// 盘中 4 小时 = 14400 秒。例：50 只重点股、60 秒刷新 => 240 次/日，可行；
// 15 秒刷新 => 960 次/日，超额。仅适合重点股低频备用，不适合全市场/高频主力。
export function planEfundsUsage({ symbolCount = 0, intervalSec = 60, tradingSec = 14400 } = {}) {
  const batch = EFUNDS_INDEXHUB.assumedStockBatch;
  const callsPerRound = Math.max(0, Math.ceil(symbolCount / batch));
  const rounds = intervalSec > 0 ? Math.floor(tradingSec / intervalSec) : 0;
  const dailyCalls = callsPerRound * rounds;
  return {
    symbolCount, intervalSec, callsPerRound, rounds, dailyCalls,
    dailyQuota: EFUNDS_INDEXHUB.dailyQuota,
    withinQuota: dailyCalls <= EFUNDS_INDEXHUB.dailyQuota,
    minIntervalSec: callsPerRound > 0
      ? Math.ceil((callsPerRound * tradingSec) / EFUNDS_INDEXHUB.dailyQuota) : null,
  };
}

// 构造官方 api_client 调用描述（由宿主在用户已安装官方 skill 且已配置 Key 后执行）。
// 本模块不执行、不联网；skillDir 由用户安装位置决定，不写死。
export function buildApiClientCall({ skillDir, endpoint, method = 'POST', body = null, query = null } = {}) {
  if (!skillDir || !endpoint) return { ok: false, reason: 'missing_skill_dir_or_endpoint' };
  const args = [`${skillDir}/scripts/api_client.py`, '--method', method, '--path', `/skill/v3/${endpoint}`];
  if (query) args.push('--query', JSON.stringify(query));
  if (body) args.push('--body', JSON.stringify(body));
  return { ok: true, program: 'python3', args, note: '须经官方 api_client 执行；Key 由官方配置读取，本模块不接触' };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pick = (o, names) => { for (const n of names) if (o && o[n] != null) return o[n]; return null; };

// 归一化 quote/stock/list 响应：只映射已公开字段语义（最新价/涨跌幅/行情时间），
// 其余字段（主力/涨速/异动/量额）官方未公开提供 => 一律 null + missing 标记，绝不填零或推算冒充。
export function normalizeEfundsStockList(payload) {
  if (payloadRejection(payload)) return [];
  const rows = Array.isArray(payload?.data) ? payload.data
    : Array.isArray(payload?.data?.list) ? payload.data.list : [];
  return rows.map((r) => {
    const price = num(pick(r, ['lastPrice', 'price', 'latestPrice']));
    const changeRate = num(pick(r, ['changeRate', 'changePct', 'pctChange']));
    const quoteTime = pick(r, ['quoteTime', 'timeStamp', 'date']);
    return {
      code: pick(r, ['stockCode', 'code', 'securityCode']),
      price, changeRate, quoteTime: quoteTime ?? null,
      mainForceNet: null, speed: null, anomaly: null, volume: null, amount: null,
      missing: ['mainForceNet', 'speed', 'anomaly', 'volume', 'amount',
        ...(price == null ? ['price'] : []), ...(changeRate == null ? ['changeRate'] : [])],
      source: EFUNDS_INDEXHUB.sourceId,
      freshness: quoteTime ? 'as_reported' : 'unknown', // 非交易时段不得称实时
    };
  });
}
