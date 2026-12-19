// muse-source-tencent-extra.mjs — 腾讯行情“扩展面”隔离适配器（不接生产、不写仓库其他文件）
// 实测日期：2026-12-19（周六，行情为 2026-12-18 收盘快照）。小量公开请求，结论分三级：
// verified = 本机实测拿到真实回包
// falsified = 实测证伪（不要再冒充可用）
// unverified = 未能验证（如实标注，不填假值）
//
//
// 1. 批量报价主通道改走 UTF-8 镜像：https://web.sqt.gtimg.cn/utf8/q=sh600519,sz000001,bj920002
// - qt.gtimg.cn / sqt.gtimg.cn（裸域）/ proxy.finance.qq.com 在本机（境外出口）全部连接超时；
// web.sqt.gtimg.cn 与 web.ifzq.gtimg.cn / ifzq.gtimg.cn 可达。国内出口是否同样如此未验。
// - 注意：utf8 通道名称可能截断（实测 "XD贵州茅"，smartbox 给全名 "贵州茅台"），名称以码表为准。
// - 单请求 800 个代码实测成功（713/800 有效，347KB，无截断）；无效代码整行缺席（不是空行），
// 必须用请求集减响应集求 missing，不能靠空行判断。
// - 推荐分片 200/请求（URL≈1.8KB、响应≈90KB），全市场 ~5582 只 ≈28 请求；并发≤2、片间隔≥300ms。
// 限频阈值未实测（不做压力测试）；ifzq 系有公开报告称单入口约 600 次后返空 JSON，须做空响应熔断+冷却。
// 2. 板块/概念报价：pt 代码走同一 q= 通道，如 q=pt01801081 → 半导体（字段 [51] 附近标 BK-HY-2=行业二级）。
// - 但 pt 代码表无公开枚举入口：smartbox 搜不到板块、搜不到北交所（920002/899050/万达轴承均返 N）。
// - 板块排行 rank/pt/getRank 只在 proxy.finance.qq.com 上（本机超时），搬到 ifzq 域返 {"code":11,"msg":"URL illeagal"}。
// → 板块“排行/成分”在本环境 unverified；已有 pt 代码时报价 verified。概念板块（BK-GN 类）代码未取得样本，unverified。
// 3. 北交所：新代码 bj920002（万达轴承）、指数 bj899050（北证50）报价/分时 verified；
// 旧代码 bj835185、bj430047 返回“僵尸行”：名称保留、价=昨收、量=0、时间=当日090000、涨跌停=-1。
// → 必须按 stale 识别并剔除，绝不能当实时价。smartbox 不收录北交所，码表须另备。
// 4. 分钟K（ifzq mkline）：param=sh600519,m1,,800 / m5；行=[YYYYMMDDHHMM,开,收,高,低,量(手),{},换手基点‱]。
// - 无成交额字段！第7字段是换手率基点（万分之，实测 2283手/流通≈0.0183% → 1.83），当成交额用差数量级。
// - m1 每日 241 根：含 0930（集合竞价）与 1500（收盘竞价，量显著放大）；午间 1130→1301 跳变。
// 时间戳为 bar 标签原样保留，不要自行 ±1 分钟平移；做 240 根口径时须显式处理 0930/1500 两根竞价 bar。
// - 北交所 mkline 返回空数组（m1/m5 均空，qt 仍内嵌）→ 北交所分钟K falsified，改用 minute/query 分时。
// - newfqkline 多代码 “;” 拼接返 param error → K线只能一码一请求（全市场分钟K不可行，只做重点股）。
// 5. 分时 minute/query：沪深行="HHMM 价 累计量(手) 累计额(元)"；北交所行只有 "HHMM 价 累计量"，无累计额，
// 且结构多一层 date 字段。北交所分时成交额只能估算并标注 estimated，不得冒充源字段。
// 6. 主力替代字段（源内无主力净流入，ff_ 已证伪见下）：可用的是
// - 外盘[7]/内盘[8]（手）→ 主动买占比 = 外/(外+内)；委差[50]（手）；量比[49]；均价[51]；
// - s_pk<code> 返 4 个 0~1 小数（如 0.461~0.096~0.338~0.105），语义未证实（与外盘占比 0.557 对不上），
// 只透传 raw 并标 unverified，禁止命名为“大单占比/主力占比”上线。
// - 以上均为“替代指标 derived/proxy”，与东财主力净流入不是同一口径，界面与信号不得混称。
// 7. 涨速榜/异动：腾讯无原生涨速/异动榜接口（rank 域不可达、ifzq 无此路由）。
// 只能本地派生：全市场批量快照差分（5分钟涨速=两轮快照价差）或重点股 m1 收盘差分；
// 异动=快照差分阈值扫描。派生结果必须标 derived + 快照时点，盘中时效受批量轮次间隔限制。
//
// - ff_<code> 资金流：utf8 通道整行缺席（与此前结论一致），不可用。
// - qt.gtimg.cn 裸域、proxy.finance.qq.com 在本机超时（环境相关，国内出口待复验，不等于源站停服）。
// - 北交所 mkline 分钟K、smartbox 北交所/板块检索、K线多码拼接。
//
// - 板块排行/成分股、概念板块代码表、s_pk 字段语义、qt 限频阈值、盘中实时性（本次为周六收盘快照）。

import { withSourceDeadline, sourceResponseOk } from './muse-source-deadline.mjs';
import { isStrictDateString, payloadRejection } from './muse-wiring-state.mjs';
export const CAPABILITIES = Object.freeze({
batchQuoteUtf8: 'verified', plateQuoteByPtCode: 'verified',
plateRank: 'unverified', plateConstituents: 'unverified', conceptPlateCodes: 'unverified',
bseNewCodeQuote: 'verified', bseLegacyCodeQuote: 'falsified-stale-row',
bseMinuteKline: 'falsified-empty', bseIntraday: 'verified-no-amount',
minuteKlineSHSZ: 'verified', klineMultiCode: 'falsified-param-error',
smartboxBSE: 'falsified', smartboxPlate: 'falsified',
fundFlowFF: 'falsified-absent', mainForceNetInflow: 'absent-use-proxy',
sPkSemantics: 'unverified', surgeRankNative: 'absent-derived-only',
anomalyNative: 'absent-derived-only', rateLimitThreshold: 'unverified',
});

const num = (s) => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  if (typeof s !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(s.trim())) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};
const validStamp = s => typeof s === 'string' && /^\d{14}$/.test(s) &&
  isStrictDateString(s.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5:$6'));

// 代码归一：显式前缀透传；裸 6 位按号段推断，旧北交所号段打 legacy 标记。
export function normalizeCode(input) {
const raw = String(input).trim().toLowerCase();
const m = raw.match(/^(sh|sz|bj|pt)(\d{6,8})$/);
if (m) return { code: raw, market: m[1], digits: m[2], legacyBse: m[1] === 'bj' && /^(43|83|87|88)/.test(m[2])};
if (!/^\d{6}$/.test(raw)) return null;
if (/^(920|899)/.test(raw)) return { code: 'bj' + raw, market: 'bj', digits: raw, legacyBse: false};
if (/^(43|83|87|88)/.test(raw)) return { code: 'bj' + raw, market: 'bj', digits: raw, legacyBse: true};
if (/^[659]/.test(raw)) return { code: 'sh' + raw, market: 'sh', digits: raw, legacyBse: false};
if (/^[0123]/.test(raw)) return { code: 'sz' + raw, market: 'sz', digits: raw, legacyBse: false};
return null;
}

// 解析 q= 文本（utf8 或 GBK 解码后均可）。返回 Map<code, quote>；缺席代码不在 Map 中。
export function parseQuotesText(text) {
const out = new Map(), seen = new Set();
for (const line of String(text).split(/[;\r\n]+/)) {
const m = line.trim().match(/^v_([a-z0-9_]+)="([^"]*)"$/i);
if (!m) continue;
if (seen.has(m[1])) { out.delete(m[1]); continue; }
seen.add(m[1]);
if (!m[2]) continue;
const f = m[2].split('~');
if (f.length < 35) {
  if (m[1].startsWith('s_')) out.set(m[1], { code: m[1], raw: f, kind: 'short'});
  continue;
}
if (!/^(?:(?:sh|sz|bj)\d{6}|pt\d{6,8})$/.test(m[1]) ||
    m[1].slice(2) !== f[2] || !validStamp(f[30]) || !(num(f[3]) > 0)) continue;
const q = {
code: m[1], kind: m[1].startsWith('pt')? 'plate': 'stock',
name: f[1], digits: f[2], price: num(f[3]), prevClose: num(f[4]), open: num(f[5]),
volumeLots: num(f[6]), outerLots: num(f[7]), innerLots: num(f[8]),
bids: [0, 1, 2, 3, 4].map((i) => ({ price: num(f[9 + i * 2]), lots: num(f[10 + i * 2])})),
asks: [0, 1, 2, 3, 4].map((i) => ({ price: num(f[19 + i * 2]), lots: num(f[20 + i * 2])})),
quoteTime: f[30] || null, change: num(f[31]), changePct: num(f[32]),
high: num(f[33]), low: num(f[34]), amountWan: num(f[37]), turnoverPct: num(f[38]),
pe: num(f[39]), amplitudePct: num(f[43]), circMcapYi: num(f[44]), totalMcapYi: num(f[45]),
pb: num(f[46]), limitUp: num(f[47]), limitDown: num(f[48]),
volumeRatio: num(f[49]), entrustDiffLots: num(f[50]), avgPrice: num(f[51]),
raw: f,
};
// 僵尸行识别（旧北交所代码实测形态）：量0 + 时间停在 090000，或量0且价=昨收且涨跌停=-1
q.stale = (q.volumeLots === 0 && /090000$/.test(q.quoteTime || '')) ||
(q.volumeLots === 0 && q.price === q.prevClose && q.limitUp === -1);
// 主力替代（proxy，非主力净流入）
const tot = q.outerLots != null && q.innerLots != null && q.outerLots >= 0 && q.innerLots >= 0
  ? q.outerLots + q.innerLots : null;
q.proxy = {
activeBuyRatio: tot > 0? q.outerLots / tot: null,
entrustDiffLots: q.entrustDiffLots, volumeRatio: q.volumeRatio,
kind: 'proxy-not-main-force-net-inflow',
};
out.set(m[1], q);
}
return out;
}

export function chunk(codes, size = 200) {
if (!Number.isSafeInteger(size) || size <= 0) throw new RangeError('invalid-shard-size');
const r = []; for (let i = 0; i < codes.length; i += size) r.push(codes.slice(i, i + size)); return r;
}

// 全市场批量：分片 200、并发 2、片间隔 300ms；空响应熔断（疑似限频）不重试轰炸。
export async function fetchQuotesBatch(codes, {
shardSize = 200, concurrency = 2, intervalMs = 300, timeoutMs = 8000,
fetchImpl = fetch, host = 'https://web.sqt.gtimg.cn/utf8/q=',
sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
const wanted = [...new Set(codes.map((c) => normalizeCode(c)?.code).filter(Boolean))];
const shards = chunk(wanted, shardSize);
if (!Number.isSafeInteger(concurrency) || concurrency <= 0) throw new RangeError('invalid-concurrency');
const quotes = new Map();
let emptyShards = 0, failedShards = 0, idx = 0;
async function worker() {
  while (idx < shards.length) {
    const shard = shards[idx++];
    try {
      const text = await withSourceDeadline(async signal => {
        const res = await fetchImpl(host + shard.join(','), {
          signal, headers: { Referer: 'https://gu.qq.com/'}
        });
        // 支持只有 text() 的离线读取器。HTTP 响应必须是成功状态。
        if (!res || typeof res.text !== 'function' ||
            (('ok' in res || 'status' in res) && !sourceResponseOk(res)))
          throw new Error('invalid-response');
        return res.text();
      }, timeoutMs);
      const parsed = parseQuotesText(text);
      let found = 0;
      for (const k of shard) {
        if (!parsed.has(k)) continue;
        quotes.set(k, parsed.get(k));
        found++;
      }
      if (!found) emptyShards++;
    } catch {
      failedShards++;
    }
    if (intervalMs) await sleep(intervalMs);
  }
}
await Promise.all(Array.from({ length: Math.min(concurrency, shards.length)}, worker));
const missing = wanted.filter((c) =>!quotes.has(c)); // 无效/退市/ff_ 类整行缺席
const stale = [...quotes.values()].filter((q) => q.stale).map((q) => q.code);
return { quotes, missing, stale, emptyShards, failedShards, requests: shards.length, shardSize};
}

// mkline 分钟K：沪深 verified；北交所返空数组（调用方须判空降级到分时）。无成交额字段。
export function parseMkline(json, code, period) {
if (payloadRejection(json)) return { bars: [], empty: true, reason: 'payload-rejected'};
const rows = json?.data?.[code]?.[period];
if (!Array.isArray(rows)) return { bars: [], empty: true, reason: 'no-rows'};
return {
empty: rows.length === 0,
bars: rows.map((r) => ({
tsLabel: r[0], // YYYYMMDDHHMM，bar 标签原样（m1 含 0930/1500 竞价 bar，每日 241 根）
open: num(r[1]), close: num(r[2]), high: num(r[3]), low: num(r[4]),
volumeLots: num(r[5]), turnoverBp: num(r[7]), // ‱ 基点，不是成交额
amount: null, amountKind: 'absent-in-source',
})),
};
}

// minute/query 分时：沪深含累计额，北交所无累计额（amount=null，禁止填 0）。
export function parseMinuteQuery(json, code) {
if (payloadRejection(json)) return { date: null, points: [], reason: 'payload-rejected'};
const node = json?.data?.[code]?.data;
const lines = node?.data || [];
return {
date: node?.date || null,
points: lines.map((l) => {
const p = l.split(' ');
return { hhmm: p[0], price: num(p[1]), cumVolumeLots: num(p[2]),
cumAmountYuan: p.length > 3? num(p[3]): null};
}),
};
}

// 派生涨速（derived）：m1 收盘价 N 分钟涨幅；无原生涨速榜，勿冒充源字段。
export function derivedSurgePct(bars, minutes = 5) {
if (!bars?.length || bars.length <= minutes) return null;
const last = bars[bars.length - 1], base = bars[bars.length - 1 - minutes];
if (!last?.close ||!base?.close) return null;
return { pct: (last.close / base.close - 1) * 100, fromTs: base.tsLabel, toTs: last.tsLabel, kind: 'derived-from-m1'};
}

// 派生异动（derived）：两轮全市场快照差分扫描。prev/cur 为 Map<code,quote>。
export function derivedAnomalyScan(prev, cur, { surgePct = 2, dropPct = -2} = {}) {
const hits = [];
for (const [code, q] of cur) {
const p = prev.get(code);
if (!p?.price ||!q?.price || q.stale || p.stale) continue;
const pct = (q.price / p.price - 1) * 100;
if (pct >= surgePct || pct <= dropPct)
hits.push({ code, pct, fromTime: p.quoteTime, toTime: q.quoteTime, kind: 'derived-snapshot-diff'});
}
return hits.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}
