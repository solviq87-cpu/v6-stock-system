// Wave4 亚洲市场联动源（隔离适配器，未接正式入口，未推送）。
// 结论先行：免费且可合法程序化接入的只有“日终/日参考”层；
// 港交所延时>=15分且再分发需牌照，新交所A50/日交所实时收费，
// MSCI/FTSE指数本体需授权。iTick/AllTick免费层需注册密钥且个人用途，
// 本模块不内嵌任何密钥：无密钥时如实 missing，绝不冒充实时。
// TWSE OpenAPI: 免费无密钥，OGDL-Taiwan-1.0，最新交易日日终（非盘中）。
// Frankfurter/ECB: 免费无密钥，日参考 CNY（在岸口径参考，非离岸CNH实时）。

import { payloadRejection } from './muse-wiring-state.mjs';
export const ASIA_LINKAGE_CATALOG = Object.freeze([
  {id:'twse-openapi', venue:'TWSE', instruments:['0061','006205','006206','006207','00636','00637L','00639','00643'],
   latency:'eod-latest-trading-day', auth:'none', quota:'not-stated', license:'OGDL-Taiwan-1.0', usable:'eod-only'},
  {id:'frankfurter-ecb', venue:'ECB-reference', instruments:['USD/CNY-reference'],
   latency:'daily-1600-CET', auth:'none', quota:'no-published-cap', license:'free-with-attribution', usable:'daily-reference-only-not-CNH'},
  {id:'hkex-delayed', venue:'HKEX', instruments:['2823','3188','MSCI-China-A50-Connect-futures'],
   latency:'>=15min-delayed', auth:'vendor-licence', quota:'licence-fee', license:'HKEX-IS', usable:'blocked-licence'},
  {id:'sgx-a50', venue:'SGX', instruments:['FTSE-China-A50-futures-CN','USD/CNH-futures'],
   latency:'realtime-paid', auth:'direct-feed-licence', quota:'SGD700-1200/mo-non-display', license:'SGX-Market-Data-Policy', usable:'blocked-fee'},
  {id:'jpx-jquants', venue:'JPX', instruments:['TSE-China-ETF'],
   latency:'free-12-weeks-delayed', auth:'api-key', quota:'free-tier', license:'individual-only', usable:'blocked-latency'},
  {id:'msci-ftse-index', venue:'MSCI/FTSE-Russell', instruments:['MSCI-China','FTSE-China-A50'],
   latency:'realtime-licensed', auth:'index-licence', quota:'contract', license:'proprietary', usable:'blocked-licence'},
  {id:'itick-free', venue:'iTick-aggregator', instruments:['CHN50-SG','USDCNH-forex','HK-ETF'],
   latency:'claimed-realtime', auth:'free-api-key-personal', quota:'5-REST/min,1-WS,3-subs', license:'personal-only', usable:'needs-owner-key'},
  {id:'alltick-free', venue:'AllTick-aggregator', instruments:['CHA50-CFD-not-SGX-future'],
   latency:'claimed-realtime', auth:'free-api-key', quota:'10/min,10-demo-symbols,7-days', license:'trial', usable:'demo-only-no-A50'},
]);

const TWSE_CODES = new Set(ASIA_LINKAGE_CATALOG[0].instruments);
const num = v => (typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v) && Number.isFinite(Number(v))) ? Number(v) : null;

// 民国纪年 1151218 -> 2026-12-18；非法返回 null
export function rocDate(s) {
  if (typeof s !== 'string' || !/^\d{7}$/.test(s)) return null;
  const iso = `${Number(s.slice(0,3)) + 1911}-${s.slice(3,5)}-${s.slice(5,7)}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d) || d.toISOString().slice(0,10) !== iso ? null : iso;
}

export function parseTwseChinaEtfs(rows, expectedDate) {
  const base = (status, extra={}) => ({status, kind:'native', source:'twse-openapi',
    latency:'eod', realtime:false, date:null, etfs:[], ...extra});
  if (!Array.isArray(rows) || rows.length === 0) return base('missing');
  if (payloadRejection(rows)) return base('invalid');
  if (rows.length > 20000) return base('invalid');
  const etfs = [], seen = new Set();
  for (const r of rows) {
    if (!r || typeof r !== 'object' || !TWSE_CODES.has(r.Code)) continue;
    if (seen.has(r.Code)) return base('invalid');
    seen.add(r.Code);
    const date = rocDate(r.Date);
    const [open, high, low, close, volume, value, change] =
      [r.OpeningPrice, r.HighestPrice, r.LowestPrice, r.ClosingPrice,
       r.TradeVolume, r.TradeValue, r.Change].map(num);
    if (!date || [open,high,low,close,volume,value,change].some(v=>v===null) ||
        close <= 0 || low > high || close < low || close > high || volume < 0)
      return base('invalid');
    etfs.push({code:r.Code, name:typeof r.Name==='string'?r.Name:null, date,
      open, high, low, close, volume, value, change, currency:'TWD'});
  }
  if (etfs.length === 0) return base('missing');
  const dates = new Set(etfs.map(e=>e.date));
  if (dates.size !== 1) return base('invalid', {etfs});
  const date = etfs[0].date;
  if (expectedDate && date !== expectedDate) return base('stale', {date, etfs});
  return base('ok', {date, etfs});
}

export async function fetchTwseChinaEtfs(fetchImpl, expectedDate) {
  if (typeof fetchImpl !== 'function') return {status:'missing', reason:'no-fetch', etfs:[]};
  const res = await fetchImpl('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL');
  if (!res || !res.ok) return {status:'missing', reason:`http-${res?.status ?? 'none'}`, etfs:[]};
  return parseTwseChinaEtfs(await res.json(), expectedDate);
}

// Frankfurter v2 形态防御式解析：只接受带 date 与 CNY 数值汇率的对象，
// 明确标注 reference / not-CNH / not-realtime，防把日参考当离岸实时价。
export function parseFrankfurterCny(payload) {
  const base = status => ({status, kind:'native', source:'frankfurter-ecb',
    latency:'daily-reference', realtime:false, offshoreCnh:false, rate:null, date:null});
  if (!payload || typeof payload !== 'object') return base('missing');
  if (payloadRejection(payload)) return base('invalid');
  const rate = payload.rates?.CNY ?? payload.rate ?? null;
  const date = typeof payload.date === 'string' ? payload.date : null;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0 || !date ||
      Number.isNaN(new Date(`${date}T00:00:00Z`))) return base('invalid');
  return {...base('ok'), rate, date, pair:'USD/CNY-reference'};
}

// 需密钥的聚合源：无密钥不发请求、不造数。
export function keyedSourceStatus(sourceId, apiKey) {
  const entry = ASIA_LINKAGE_CATALOG.find(e => e.id === sourceId);
  if (!entry) return {status:'invalid', reason:'unknown-source'};
  if (!apiKey || typeof apiKey !== 'string')
    return {status:'missing', reason:'owner-api-key-required', source:sourceId,
      quota:entry.quota, license:entry.license, realtime:false};
  return {status:'ready-unverified', source:sourceId, quota:entry.quota,
    license:entry.license, note:'须盘中实测时延与授权范围后才可标 realtime'};
}
