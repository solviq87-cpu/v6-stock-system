// EasyTick 免Key体验档隔离守卫 (wave4 新服务路, 2026-12-19).
// 公开文档口径(未实测): 免Key按IP滚动24h计额, 整篮子快照
// baskets=["CN_Stock"] 每天10次, 按代码查快照60次/24h, 批量单次
// 最多10只; 注册免费版反而无整篮子, 整篮子需基础版99元/月.
// 上游与交易所授权未公开: 本模块只做额度/新鲜度/口径守卫与
// 字段归一, 不抓取、不冒充独立上游、不进盘中主链. 定位仅为
// 收盘后全市场快照交叉校验候选(每天10次撑不起盘中轮询).
// 主力/涨速/异动: 官方事实页明确只有行情快照/K线/分时/五档/
// 复权因子/WS推送, 无资金流——三缺口一律不得由本源填充.
import { payloadRejection } from './muse-wiring-state.mjs';
export const EASYTICK_SOURCE = 'easytick-nokey-trial';
export const EASYTICK_QUOTA = Object.freeze({
  basketPer24h: 10,          // 整篮子快照
  symbolsPer24h: 60,         // 按代码查快照
  batchMaxSymbols: 10,       // 免Key批量单次上限
  windowMs: 24 * 3600 * 1000, // 滚动24h, 非自然日
});
const SYMBOL = /^\d{6}\.(SH|SZ|BJ)$/;
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;

// 滚动窗口额度判定: calls 为过去调用时刻(ms)数组.
export function guardEasyTickQuota(calls, kind, { now = Date.now() } = {}) {
  const limit = kind === 'basket' ? EASYTICK_QUOTA.basketPer24h
    : kind === 'symbols' ? EASYTICK_QUOTA.symbolsPer24h : null;
  if (limit == null) return { status: 'undetermined', usable: false, note: 'easytick-kind-unknown' };
  if (!Array.isArray(calls)) return { status: 'undetermined', usable: false, note: 'easytick-call-log-missing' };
  const inWindow = calls.filter(t => Number.isFinite(t) && now - t < EASYTICK_QUOTA.windowMs && t <= now);
  if (inWindow.length >= limit) {
    const retryAfterMs = Math.min(...inWindow) + EASYTICK_QUOTA.windowMs - now;
    return { status: 'quota-exhausted', usable: false, kind, limit,
      used: inWindow.length, retryAfterMs, note: 'easytick-nokey-24h-quota-exhausted' };
  }
  return { status: 'ok', usable: true, kind, limit, used: inWindow.length,
    remaining: limit - inWindow.length, note: 'easytick-nokey-trial-only-not-intraday-main' };
}

// 快照行归一: 必须带数据时刻, 过期/无时刻一律未判定, 不填零.
export function normalizeEasyTickQuote(row, { now = Date.now(), maxAgeMs = 15 * 60 * 1000 } = {}) {
  const und = note => ({ status: 'undetermined', usable: false, source: EASYTICK_SOURCE, note, row: null });
  if (!row || typeof row !== 'object' || Array.isArray(row)) return und('easytick-row-not-object');
  if (payloadRejection(row)) return und('easytick-payload-rejected');
  if (!SYMBOL.test(row.symbol ?? '')) return und('easytick-symbol-invalid');
  // 三缺口字段若出现说明口径被误标, 直接拒绝而非采信.
  if (row.mainForceNet != null || row.speed != null || row.anomaly != null)
    return { status: 'invalid', usable: false, source: EASYTICK_SOURCE,
      note: 'easytick-has-no-fundflow-speed-anomaly-field', row: null };
  const ts = typeof row.quoteTs === 'number' ? row.quoteTs
    : (typeof row.quoteTs === 'string' ? Date.parse(row.quoteTs) : NaN);
  if (!Number.isFinite(ts)) return und('easytick-quote-ts-missing');
  if (now - ts > maxAgeMs) return und('easytick-quote-stale');
  if (ts - now > 60 * 1000) return und('easytick-quote-ts-in-future');
  const last = num(row.last), volume = num(row.volume), amount = num(row.amount);
  if (last == null || last <= 0) return und('easytick-last-missing-not-zero-filled');
  return { status: 'ok', usable: true, source: EASYTICK_SOURCE,
    kind: 'postclose-crosscheck-only', upstream: 'undisclosed-not-independent',
    symbol: row.symbol, last, volume, amount, quoteTs: ts,
    note: 'easytick-nokey-trial-upstream-undisclosed' };
}
