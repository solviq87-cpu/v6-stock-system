// 09 再下一波：五期限绩效面（T+1/3/5/10/20）接本页的纯计算层。
// 输入只认已取 pick-review 回包（result.day/status/asOf/rows[]，
// rows[].code/freezeHash/price/windows[] 为既有字段契约），不取数。
//
// 首次提示凭据门（本波核心口径）：历史成功率/收益只能从实际确认
// 提示时刻起算，提示前涨幅不得计入。windows[].change 是后端算好的
// 涨跌幅，本层无期限价可复算其起点，故一行样本要进绩效统计必须
// 同时带齐显式凭据，缺一即「未判定」剔除并计数，绝不默认 change
// 已剔除提示前涨幅：
//   1) freezeHash 非空（冻结身份，同 code 不同 freezeHash 是不同
//      样本分别计，不按 code 去重丢行）；
//   2) 首次提示时点 firstSignalAt / firstPromptAt / confirmedAt
//      之一为可解析时点，且不晚于回包 asOf/今日（未来凭据拒绝）；
//   3) 首次提示价 firstSignalPrice / firstPromptPrice / freezePrice
//      / entryPrice 之一为正有限数（rows[].price 是最新/收盘未分，
//      不冒充提示价）；
//   4) 涨跌幅起点申报 changeBasis（行级或窗级）为
//      'from-first-signal' | 'first-signal' | 'post-signal'，
//      明示 change 自首次提示起算；未申报/其它口径一律未判定。
// 未到期 pending、无法估值 unvaluable、缺窗 missing、同窗冲突
// conflict 与无凭据 excluded 分列计数，互不并入分母；零变化是
// observed 子标记。绩效只报样本数/均值/中位/胜率（change>0），
// 样本为 0 时恒未判定不填零；不下健康/失效结论（归核心链健康门）。
import { visibleWindow } from './daily-pick-review.mjs';
import { isStrictDateString, payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

export const REVIEW_HORIZONS = Object.freeze([1, 3, 5, 10, 20]);
const BASIS_OK = new Set(['from-first-signal', 'first-signal', 'post-signal']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const nonEmpty = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const dayOk = (s) => typeof s === 'string' && s.length === 10 && isStrictDateString(s);
function clock(value) {
  if (Number.isSafeInteger(value) && value > 0 && value < 253402272000000)
    return new Date(value).toISOString();
  const stamp = nonEmpty(value);
  return stamp && isStrictDateString(stamp) &&
    (dayOk(stamp) || /(?:Z|[+-]\d\d:?\d\d)$/.test(stamp)) &&
    Number.isFinite(Date.parse(stamp)) ? stamp : null;
}
const chinaDay = (stamp) => new Date(Date.parse(stamp) + 8*3600000).toISOString().slice(0,10);

// 首次提示时点：只认显式字段，须可解析且带日期；纯日期亦可。
function firstSignalAt(row) {
  for (const k of ['firstSignalAt', 'firstPromptAt', 'confirmedAt']) {
    const v = row[k];
    if (v == null) continue;
    return clock(v); // 字段在场但畸形：不猜其它字段
  }
  return null;
}
function firstSignalPrice(row) {
  for (const k of ['firstSignalPrice', 'firstPromptPrice',
    'freezePrice', 'entryPrice']) {
    if (row[k] == null) continue;
    const p = fin(row[k]);
    return p !== null && p > 0 && p <= 1e6 ? p : null;
  }
  return null;
}
// 凭据判定：返回缺失项清单，空清单才可进绩效分母。
export function firstSignalCredential(row, { asOfDay = null, cutoff = null, originDay = null } = {}) {
  if (!isObj(row)) return { ok: false, missing: ['row'] };
  const missing = [];
  if (!nonEmpty(row.freezeHash)) missing.push('freezeHash');
  const at = firstSignalAt(row);
  if (!at) missing.push('firstSignalAt');
  else if (originDay && (dayOk(at) || chinaDay(at) !== originDay))
    missing.push('firstSignalAt-origin');
  else if ((dayOk(asOfDay) && chinaDay(at) > asOfDay) ||
      (cutoff !== null && Date.parse(at) > cutoff))
    missing.push('firstSignalAt-after-asOf');
  if (firstSignalPrice(row) === null) missing.push('firstSignalPrice');
  return { ok: missing.length === 0, missing,
    freezeHash: nonEmpty(row.freezeHash), firstSignalAt: at,
    firstSignalPrice: firstSignalPrice(row) };
}

function windowState(win) {
  if (!isObj(win)) return 'unvaluable';
  if (win.status === 'pending-close' || win.status === 'notDue' || win.status === 'pending' ||
      Object.is(win.due, false)) return 'pending';
  if (win.status === 'conflict') return 'conflict';
  if (win.status !== 'observed' || Object.is(win.valuable, false) ||
      fin(win.change) === null) return 'unvaluable';
  return 'observed';
}
const horizonDays = (win) => {
  const raw = win?.days ?? win?.window ?? win?.horizon;
  if (Number.isSafeInteger(raw) && raw > 0) return raw;
  if (typeof raw === 'string' && /^T\+(\d+)$/i.test(raw.trim()))
    return Number(raw.trim().slice(2));
  return null;
};

const emptyHorizon = (days) => ({ days, label: `T+${days}`,
  status: 'undetermined', samples: 0, meanPct: null, medianPct: null,
  winRatePct: null, zeroChange: 0,
  counts: { observed: 0, pending: 0, unvaluable: 0, missing: 0,
    conflict: 0, noCredential: 0, duplicate: 0 } });

// pickReviewPayload + {day(期望信号日), today} → 五期限绩效视图。
// day 与 result.day 不符整组 dayMismatch 不统计（旧日不冒充目标日）；
// 模拟/被拒信封整组 undetermined。countsAsReal 恒 false：本面是
// 已取回包的展示统计，真实回包/签收另计。
export function reviewHorizonPerformance(payload, opts = {}) {
  const horizons = REVIEW_HORIZONS.map(emptyHorizon);
  const base = { status: 'undetermined', originDay: null, asOf: null,
    rows: 0, credentialedRows: 0, horizons, countsAsReal: false,
    reason: null };
  if (!isObj(payload)) return { ...base, reason: 'payload-missing' };
  if (payloadRejection(payload) || simulatedMarker(payload))
    return { ...base, reason: 'payload-rejected-or-simulated' };
  const r = isObj(payload.result) ? payload.result : payload;
  const originDay = dayOk(r.day) ? r.day : null;
  const asOf = clock(r.asOf);
  const asOfDay = dayOk(opts.today) ? opts.today : asOf && chinaDay(asOf);
  if (opts.day && originDay && opts.day !== originDay)
    return { ...base, originDay, asOf, reason: 'dayMismatch' };
  if (!originDay || !Array.isArray(r.rows))
    return { ...base, originDay, asOf,
      reason: !originDay ? 'originDay-missing' : 'rows-missing' };

  if (!asOf || dayOk(asOf) || chinaDay(asOf) < originDay)
    return { ...base, originDay, asOf, reason: 'asOf-invalid' };
  const cutoff = Date.parse(asOf);
  const values = new Map(REVIEW_HORIZONS.map((d) => [d, new Map()]));
  // 同 code|freezeHash 同期限异值：整键该期限冲突剔除；同值去重计数。
  let credentialedRows = 0;
  for (const row of r.rows) {
    if (!isObj(row) || !/^\d{6}$/.test(String(row.code ?? ''))) continue;
    if (row.role != null && row.role !== 'selected') continue;
    base.rows++;
    const cred = firstSignalCredential(row, { asOfDay, cutoff, originDay });
    if (cred.ok) credentialedRows++;
    const byDays = new Map();
    for (const win of Array.isArray(row.windows) ? row.windows : []) {
      const days = horizonDays(win);
      if (!REVIEW_HORIZONS.includes(days)) continue;
      const entry = { state: windowState(visibleWindow(row, win)), change: fin(win?.change),
        basis: nonEmpty(win?.changeBasis) ?? nonEmpty(row.changeBasis) };
      const prev = byDays.get(days);
      if (!prev) { byDays.set(days, entry); continue; }
      if (prev.state === entry.state && prev.change === entry.change &&
          prev.basis === entry.basis) continue;
      byDays.set(days, { state: 'conflict', change: null, basis: null });
    }
    for (const h of horizons) {
      const win = byDays.get(h.days);
      if (!win) { h.counts.missing++; continue; }
      const group = values.get(h.days);
      const key = cred.freezeHash && row.code + '|' + cred.freezeHash;
      const prev = key && group.get(key);
      // Same freeze with divergent prompts, prices, or withdrawn evidence:
      // remove it entirely regardless of which receipt arrived first.
      const issue = win.state !== 'observed' ? win.state
        : win.change < -100 || win.change > 10000 ? 'unvaluable'
        : !cred.ok || !BASIS_OK.has(win.basis ?? '') ? 'noCredential' : null;
      if (issue) h.counts[issue]++;
      if (!key) continue;
      const entry = issue ? null : { change:win.change,
        at:Date.parse(cred.firstSignalAt), price:cred.firstSignalPrice };
      if (prev === undefined) group.set(key, entry);
      else if (prev && entry && prev.change === entry.change &&
          prev.at === entry.at && prev.price === entry.price) h.counts.duplicate++;
      else if (prev || entry) {
        group.set(key, null);
        h.counts.conflict++;
      }
    }
  }
  base.credentialedRows = credentialedRows;
  for (const h of horizons) {
    const arr = [...values.get(h.days).values()].filter(Boolean).map(v => v.change);
    h.counts.observed = arr.length;
    h.samples = arr.length;
    h.zeroChange = arr.filter((v) => v === 0).length;
    if (!arr.length) continue;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    h.status = 'observed';
    h.meanPct = arr.reduce((s, v) => s + v, 0) / arr.length;
    h.medianPct = sorted.length % 2
      ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    h.winRatePct = arr.filter((v) => v > 0).length / arr.length * 100;
  }
  base.originDay = originDay;
  base.asOf = asOf;
  base.status = horizons.some((h) => h.samples > 0)
    ? 'observed' : 'undetermined';
  base.reason = base.status === 'observed' ? null
    : (base.rows === 0 ? 'no-rows'
      : credentialedRows === 0 ? 'first-signal-credential-missing'
        : 'no-credentialed-observed-window');
  return base;
}

const pct = (v) => (v === null ? '未判定'
  : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`);
// 本页展示行（纯文本，页面负责转义）：每期限一行，凭据剔除明示。
export function formatReviewHorizonPerformance(view) {
  if (!isObj(view) || !Array.isArray(view.horizons))
    return ['五期限绩效：未判定（无视图）'];
  const head = `五期限绩效（信号日=${view.originDay ?? '—'}，行=${view.rows}` +
    `，带首次提示凭据=${view.credentialedRows}；无凭据/起点未申报` +
    '不计提示前涨幅、未判定剔除）';
  const lines = view.horizons.map((h) => {
    const c = h.counts;
    const stats = h.samples > 0
      ? `样本=${h.samples} 均值=${pct(h.meanPct)} 中位=${pct(h.medianPct)}` +
        ` 胜率=${h.winRatePct.toFixed(1)}% 零变化=${h.zeroChange}`
      : '样本=0 均值/中位/胜率=未判定';
    return `${h.label}：${stats}｜未到期=${c.pending} 无法估值=` +
      `${c.unvaluable} 缺窗=${c.missing} 冲突=${c.conflict} ` +
      `无凭据剔除=${c.noCredential} 重复=${c.duplicate}`;
  });
  return [head, ...lines];
}
