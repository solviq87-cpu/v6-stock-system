// 官方日频披露三时点守卫 (wave3 官方关联路, 2026-12-19).
// 两融/龙虎榜/大宗/沪深港通/期指前20 均为盘前或盘后披露,
// 第一性风险是未来函数: 必须同时带 tradeDate(数据所属交易日)、
// disclosureTs(官方公布时刻)、availableTs(系统可使用时刻),
// 决策时刻 < availableTs 一律 undetermined, 不得提前使用.
// 北向实时净流入已于 2024-05-13 取消盘中实时、2024-08-19 起
// 仅盘后汇总: 任何声称 northbound realtime net 的行直接拒绝.
// 本模块不抓取任何站点, 只做时点与口径守卫; 公布时刻为公开
// 资料口径, 实测前调用方须传真实 disclosureTs, 缺失即未判定.
import { payloadRejection } from './muse-wiring-state.mjs';
export const OFFICIAL_DAILY_SOURCE = 'official-daily-disclosure';
export const OFFICIAL_DATASETS = Object.freeze({
  margin: { label: '融资融券', timing: 'T+1开盘前可用(T日数据)' },
  dragonTiger: { label: '龙虎榜', timing: 'T日盘后可用' },
  blockTrade: { label: '大宗交易', timing: 'T日盘后可用' },
  stockConnect: { label: '沪深港通盘后汇总', timing: 'T日盘后可用,无北向实时净流入' },
  cffexTop20: { label: '中金所前20名净持仓', timing: 'T日盘后可用' },
});
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ts = v => (typeof v === 'number' && Number.isFinite(v)) ? v
  : (typeof v === 'string' && v.trim() ? Date.parse(v) : NaN);
export function guardOfficialDaily(row, { decisionTs = Date.now() } = {}) {
  const und = note => ({ status: 'undetermined', note, usable: false,
    source: OFFICIAL_DAILY_SOURCE, row: null });
  if (!row || typeof row !== 'object' || Array.isArray(row))
    return und('official-row-not-object');
  if (payloadRejection(row)) return und('official-payload-rejected');
  if (!Object.hasOwn(OFFICIAL_DATASETS, row.dataset ?? ''))
    return und('official-dataset-unknown');
  if (row.dataset === 'stockConnect' &&
      (row.northboundRealtimeNet != null || row.realtime === true))
    return { status: 'invalid', usable: false, source: OFFICIAL_DAILY_SOURCE,
      note: 'northbound-realtime-net-abolished-2024-not-official', row: null };
  if (!DATE.test(row.tradeDate ?? '')) return und('trade-date-missing');
  const disclosureTs = ts(row.disclosureTs);
  const availableTs = ts(row.availableTs);
  if (!Number.isFinite(disclosureTs)) return und('disclosure-ts-missing');
  if (!Number.isFinite(availableTs)) return und('available-ts-missing');
  if (availableTs < disclosureTs) return und('available-before-disclosure');
  const decision = ts(decisionTs);
  if (!Number.isFinite(decision)) return und('decision-ts-invalid');
  if (decision < availableTs)
    return und('not-yet-available-future-function-guard');
  return { status: 'ok', usable: true, source: OFFICIAL_DAILY_SOURCE,
    dataset: row.dataset, tradeDate: row.tradeDate,
    disclosureTs, availableTs, kind: 'official-daily-disclosure',
    note: OFFICIAL_DATASETS[row.dataset].timing, row };
}
