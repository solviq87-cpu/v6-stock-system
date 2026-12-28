// 行情源第6轮扩围适配层 (2026-12-19, 8路核查).
// 结论: 无新增免费+授权明确+盘中+批量+独立上游; 分字段单项纳入:
// - 连板网 lianban.net: CC BY 4.0 免费商用须署名, MCP/opendata 复盘层.
// - wmshare/ApocData/ashareapi: 免注册候选, 上游/授权 pending 不作主源.
// - 天勤TqSdk免费版: 期指/中金所股指期权tick, 待本人注册 pending.
// - ETF折溢价/AH溢价: 自算 calculated, 输入时点必须对齐.
// - 事件证据: 公告日生效防前视, 龙虎榜/大宗T日盘后.
// 本模块不抓取、不注册、不付费; pending 源一律不冒充接通.
import { payloadRejection } from './muse-wiring-state.mjs';

export const WAVE6_SOURCES = Object.freeze([
  { id: 'lianban-ccby', label: '连板网复盘(CC BY 4.0)', upstreamFamily: 'lianban-aggregate',
    fields: ['limitUpReview', 'ladder', 'theme', 'dragonTiger', 'hotMoney'],
    status: 'ready-attribution-required', attribution: '数据来源：连板网 lianban.net (CC BY 4.0)' },
  { id: 'wmshare', label: 'wmshare开放平台', upstreamFamily: 'undisclosed',
    fields: ['mainForceDaily', 'batchSnapshot', 'screening'], status: 'pending-verify' },
  { id: 'apocdata', label: '天启至数ApocData(延迟15分钟)', upstreamFamily: 'undisclosed',
    fields: ['mainForceDelayed', 'sectorFlowDelayed'], status: 'pending-verify' },
  { id: 'ashareapi-free', label: 'A-Share Data API免费层', upstreamFamily: 'undisclosed',
    fields: ['breadth', 'hotRank', 'quoteFocus5'], status: 'pending-verify' },
  { id: 'tqsdk-free', label: '天勤TqSdk免费版', upstreamFamily: 'tqsdk',
    fields: ['indexFuturesTick', 'indexOptionTick', 'basis', 'pcr'],
    status: 'pending-owner-register' },
  { id: 'levistock-cls-kph', label: 'levistock(财联社/开盘红端点目录)', upstreamFamily: 'cls-kph',
    fields: ['emotion', 'sectorMainFlow', 'eventStream'], status: 'pending-license-check' },
  { id: 'aliyun-mcp-market', label: '阿里云市场MCP行情三件套', upstreamFamily: 'undisclosed',
    fields: ['limitUpBoard', 'sentiment', 'sector'], status: 'pending-owner-login-check' },
  { id: 'modelscope-stocka', label: '魔搭StockA日线数据集', upstreamFamily: 'dataset-snapshot',
    fields: ['dailyHistory', 'adjFactor'], status: 'daily-retained' },
]);
const byId = new Map(WAVE6_SOURCES.map(s => [s.id, s]));
export function wave6Source(id) { return byId.get(id) ?? null; }
// pending 源永不作 primary; 只有 ready/daily-retained 可在适用场景参与.
export function wave6UsableAsPrimary(id) {
  const s = byId.get(id);
  return !!s && (s.status === 'ready-attribution-required' || s.status === 'daily-retained');
}
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
const und = note => ({ status: 'undetermined', usable: false, note, value: null });

// ETF折溢价自算: (价-IOPV)/IOPV; IOPV缺失(货币ETF等)不填0;
// 跨境底层休市时IOPV陈旧, 必须标记 staleUnderlying.
export function etfPremium({ price, iopv, priceTs, iopvTs, underlyingOpen } = {}) {
  const p = num(price), v = num(iopv);
  if (p == null || v == null || v <= 0) return und('etf-iopv-or-price-missing');
  if (!Number.isFinite(priceTs) || !Number.isFinite(iopvTs)) return und('etf-ts-missing');
  if (Math.abs(priceTs - iopvTs) > 60_000) return und('etf-ts-misaligned');
  return { status: 'ok', usable: true, kind: 'calculated', value: (p - v) / v * 100,
    unit: 'percent', staleUnderlying: underlyingOpen === false,
    note: underlyingOpen === false ? 'underlying-closed-iopv-stale' : 'etf-premium-calculated' };
}
// AH单股溢价自算: A价/(H价*HKD_CNY)-1; 非恒生官方指数, 时点须对齐.
export function ahPremium({ aPrice, hPrice, hkdCny, aTs, hTs, fxTs } = {}) {
  const a = num(aPrice), h = num(hPrice), fx = num(hkdCny);
  if (a == null || h == null || fx == null || h <= 0 || fx <= 0) return und('ah-input-missing');
  const tss = [aTs, hTs, fxTs];
  if (!tss.every(Number.isFinite)) return und('ah-ts-missing');
  if (Math.max(...tss) - Math.min(...tss) > 120_000) return und('ah-ts-misaligned');
  return { status: 'ok', usable: true, kind: 'calculated', value: (a / (h * fx) - 1) * 100,
    unit: 'percent', note: 'ah-premium-calculated-not-hsi-official' };
}
// 事件证据守卫: 生效时刻=披露时刻, 决策早于披露一律未判定(防前视).
export function guardEventEvidence(row, { decisionTs = Date.now() } = {}) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return und('event-row-not-object');
  if (payloadRejection(row)) return und('event-payload-rejected');
  const publishTs = typeof row.publishTs === 'number' ? row.publishTs : Date.parse(row.publishTs ?? '');
  if (!Number.isFinite(publishTs)) return und('event-publish-ts-missing');
  if (!row.source || !row.sourceId) return und('event-source-or-id-missing');
  if (decisionTs < publishTs) return und('event-not-yet-published-lookahead-guard');
  return { status: 'ok', usable: true, kind: 'event-evidence', value: row,
    publishTs, note: 'effective-at-disclosure' };
}
// 连板网行必须带署名才可用(CC BY 4.0).
export function guardLianbanRow(row) {
  if (!row || typeof row !== 'object') return und('lianban-row-not-object');
  if (payloadRejection(row)) return und('lianban-payload-rejected');
  return { status: 'ok', usable: true, kind: 'vendor-aggregate', value: row,
    attribution: byId.get('lianban-ccby').attribution };
}
