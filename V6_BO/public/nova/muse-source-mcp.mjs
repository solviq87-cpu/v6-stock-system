// AI/MCP 行情服务隔离适配器（2026-12-19 第4轮公开文档核查）。
// 只做 MCP Streamable HTTP 的 JSON-RPC 构造/解析与额度护栏，不注册、
// 不索取/不落盘 Key、不自动调用。Key 由账号本人注册后经调用方注入，
// 本模块不写日志、不进 URL。返回内容多为厂商计算/自然语言结构化文本，
// kind 一律 vendor-calculated，上游未披露者 independence='unproven'，
// 不得冒充独立源；缺失保持 null/undetermined，不填零、不拿旧值冒充实时。
// 盘中延迟/新鲜度未经真实 Key 验收，全部待本人注册后盘中验证。

export const MCP_PROVIDERS = Object.freeze({
  // 开合 OpenBox：免费 1000 积分/天，股票报价免费一次最多 200 只，
  // 120 次/分；主力资金估算/涨停观察为会员工具（免费 token 回 403）。
  // 上游未公开披露（回包带 source 字段，须实测核对是否封装东财/新浪）。
  openbox: Object.freeze({
    endpoint: 'https://api.openboxskill.cn/mcp', authHeader: 'Authorization',
    authPrefix: 'Bearer ', upstream: null, independence: 'unproven',
    freeQuotaPerDay: 1000, ratePerMinute: 120, batchMax: 200,
    memberTools: Object.freeze(['openbox_stock_institution',
      'openbox_stock_limit_observer', 'openbox_stock_capital_board',
      'openbox_stock_screen', 'openbox_stock_sector_observer']),
  }),
  // 悟道 Wudao：免费 50 次/天且 09:15-10:30 暂停，付费 ¥1000/年起。
  // 含 intraday_main_flow/capital_flow 工具名，上游未披露。
  wudao: Object.freeze({
    endpoint: 'https://stock.quicktiny.cn/api/mcp', authHeader: 'Authorization',
    authPrefix: 'Bearer ', upstream: null, independence: 'unproven',
    freeQuotaPerDay: 50, ratePerMinute: 30, batchMax: null,
    freeMorningPause: Object.freeze([9 * 60 + 15, 10 * 60 + 30]),
    memberTools: Object.freeze([]),
  }),
  // 东财妙想 MCP：上游即东方财富 Choice，与主链东财同源，不算独立；
  // 单次批量 500 只，按数据单元格扣积分，免费额度未公开数值。
  'eastmoney-miaoxiang': Object.freeze({
    endpoint: 'https://mxapi.eastmoney.com/mxds/mcp', authHeader: 'em_api_key',
    authPrefix: '', upstream: 'eastmoney-choice', independence: 'same-as-main',
    freeQuotaPerDay: null, ratePerMinute: null, batchMax: 500,
    memberTools: Object.freeze([]),
  }),
  // 同花顺 iFinD MCP：上游同花顺自有库，相对腾讯/新浪/东财独立；
  // 免费试用 2000 次永久额度（不刷新），免费并发 2，query 主体建议<=10。
  'ifind-stock': Object.freeze({
    endpoint: 'https://api-mcp.51ifind.com:8643/ds-mcp-servers/hexin-ifind-ds-stock-mcp',
    authHeader: 'Authorization', authPrefix: 'Bearer ',
    upstream: 'ths-ifind', independence: 'independent',
    freeQuotaPerDay: null, freeQuotaTotal: 2000, ratePerMinute: null,
    batchMax: 10, memberTools: Object.freeze([]),
  }),
  // 万得 AIFin Market：上游 Wind 自有库（独立），积分制、免费额度数值
  // 未公开，windcode 仅单标的（不支持数组）；公开文档未给出可直连的
  // MCP endpoint（经 Skill/连接器分发），endpoint=null 时拒绝发请求。
  'wind-aifin': Object.freeze({
    endpoint: null, authHeader: 'Authorization', authPrefix: 'Bearer ',
    upstream: 'wind', independence: 'independent',
    freeQuotaPerDay: null, ratePerMinute: null, batchMax: 1,
    memberTools: Object.freeze([]),
  }),
  // 今日投资 Investoday：Key 须放 URL 查询串（官方文档形态），会进日志/
  // 历史记录，本模块拒绝此类接入，待官方支持请求头后再评估。
  investoday: Object.freeze({
    endpoint: 'https://data-api.investoday.net/data/mcp', authHeader: null,
    authPrefix: '', upstream: null, independence: 'unproven',
    freeQuotaPerDay: null, ratePerMinute: null, batchMax: null,
    keyInUrl: true, memberTools: Object.freeze([]),
  }),
});

import { payloadRejection } from './muse-wiring-state.mjs';
const und = (note, extra = {}) => ({ status: 'undetermined', note, ...extra });
let seq = 0;

export function buildMcpCall(providerId, tool, args = {}) {
  const p = MCP_PROVIDERS[providerId];
  if (!p) return und('unknown-provider');
  if (!p.endpoint) return und('endpoint-not-public', { provider: providerId });
  if (p.keyInUrl) return und('key-in-url-refused', { provider: providerId });
  if (typeof tool !== 'string' || !/^[a-z0-9_]+$/i.test(tool))
    return { status: 'invalid', note: 'tool-name-invalid' };
  // 只读护栏：拒绝疑似写入/交易工具（悟道自选股写入等）。
  if (/(^|_)(add|remove|delete|update|create|order|trade|buy|sell)(_|$)/i.test(tool))
    return und('write-tool-refused', { tool });
  if (p.memberTools.includes(tool))
    return und('member-tool-not-free', { tool, provider: providerId });
  const codes = args?.codes ?? args?.symbols ?? args?.thscodes;
  if (Array.isArray(codes) && p.batchMax != null && codes.length > p.batchMax)
    return { status: 'invalid', note: 'batch-over-provider-max',
      batchMax: p.batchMax, got: codes.length };
  return { status: 'ok', provider: providerId, endpoint: p.endpoint,
    independence: p.independence, upstream: p.upstream,
    body: { jsonrpc: '2.0', id: ++seq, method: 'tools/call',
      params: { name: tool, arguments: args } } };
}

// 悟道免费档早盘暂停窗（北京时间分钟数入参，调用方负责时区换算）。
export function wudaoFreePaused(beijingMinutes) {
  const [a, b] = MCP_PROVIDERS.wudao.freeMorningPause;
  return Number.isFinite(beijingMinutes) && beijingMinutes >= a
    && beijingMinutes < b;
}

// 全市场快照额度测算：calls=ceil(标的/批量)，与免费日额度对比。
// 批量/额度任一未公开 => undetermined，不把未知当无限额。
export function planSnapshotQuota(providerId, symbolCount, snapshotsPerDay) {
  const p = MCP_PROVIDERS[providerId];
  if (!p || !(symbolCount > 0) || !(snapshotsPerDay > 0))
    return und('bad-input');
  if (p.batchMax == null || p.freeQuotaPerDay == null)
    return und('batch-or-quota-unpublished', { provider: providerId,
      batchMax: p.batchMax, freeQuotaPerDay: p.freeQuotaPerDay });
  const callsPerSnapshot = Math.ceil(symbolCount / p.batchMax);
  const callsPerDay = callsPerSnapshot * snapshotsPerDay;
  return { status: 'ok', provider: providerId, callsPerSnapshot, callsPerDay,
    freeQuotaPerDay: p.freeQuotaPerDay,
    withinFreeQuota: callsPerDay <= p.freeQuotaPerDay,
    independence: p.independence };
}

// 解析 MCP 回包：纯 JSON 或 SSE（data: 行）两种形态。
// 工具级 isError / JSON-RPC error / HTTP 401/403/429 一律 undetermined，
// 不把错误文本当数据；成功时原样保留 content 并标注 vendor-calculated。
export function parseMcpResponse(text, httpStatus = 200) {
  if (httpStatus === 401) return und('unauthorized-key-missing-or-invalid');
  if (httpStatus === 403) return und('member-required-or-forbidden');
  if (httpStatus === 429) return und('rate-or-quota-limited');
  if (httpStatus !== 200) return und('http-' + httpStatus);
  if (typeof text !== 'string' || !text.trim()) return und('empty-body');
  let payload = null;
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try { payload = JSON.parse(trimmed); } catch { return { status: 'invalid', note: 'json-parse-failed' }; }
  } else {
    for (const line of trimmed.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      try { const v = JSON.parse(line.slice(5).trim());
        if (v && (v.result || v.error)) payload = v; } catch { /* 跳过坏行 */ }
    }
    if (!payload) return { status: 'invalid', note: 'sse-no-jsonrpc-payload' };
  }
  if (payload.error) return und('jsonrpc-error', {
    code: payload.error.code ?? null,
    message: typeof payload.error.message === 'string'
      ? payload.error.message.slice(0, 200) : null });
  const r = payload.result;
  if (!r || typeof r !== 'object') return { status: 'invalid', note: 'result-missing' };
  if (payloadRejection(r)) return und('payload-rejected');
  if (r.isError) return und('tool-error', {
    message: JSON.stringify(r.content ?? null).slice(0, 200) });
  return { status: 'ok', kind: 'vendor-calculated',
    content: r.content ?? null, structured: r.structuredContent ?? null };
}

// 发起一次调用。fetchFn 可注入（测试/隔离环境）；apiKey 仅进请求头，
// 不落盘不回显。无 Key 直接 undetermined，不发匿名请求冒充已接通。
export async function callMcpTool(providerId, tool, args, opts = {}) {
  const built = buildMcpCall(providerId, tool, args);
  if (built.status !== 'ok') return built;
  const p = MCP_PROVIDERS[providerId];
  if (!opts.apiKey || typeof opts.apiKey !== 'string')
    return und('api-key-not-provided', { provider: providerId });
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') return und('no-fetch-available');
  let res;
  try {
    res = await fetchFn(built.endpoint, { method: 'POST',
      headers: { 'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        [p.authHeader]: p.authPrefix + opts.apiKey },
      body: JSON.stringify(built.body) });
  } catch { return und('network-error', { provider: providerId }); }
  const text = await res.text();
  return { ...parseMcpResponse(text, res.status), provider: providerId,
    independence: p.independence, upstream: p.upstream };
}
