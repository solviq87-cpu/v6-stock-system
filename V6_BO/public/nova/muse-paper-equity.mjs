// 并行线J batch49j: 模拟盘双账净值历史 -> peakEquity 离线派生
// 此前 peakEquity 无证据来源, pipeline drawdown 判定一直缺位。
// 本模块只认双侧(/api/paper 与 /api/paper/ledger 提取侧)净值历史
// 逐日对账一致的点: 单侧缺日不补点/不插值/不沿用前值, 同日金额
// 冲突整组停显(conflict), 未来日/乱序/重复/非法整组 invalid。
// kind=calculated, 金额整数分比较; 回撤百分比沿 pipeline 口径为
// 负值或 0。独立模块不改共享文件, 供主工程集成时接 drawdown。
// API sol 骨架要点: today 显式传入, 并列峰值取首次日期,
// maxDrawdown 逐点相对截至该点历史峰值。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) && s >= '2000-01-01' && s <= '2099-12-31' &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const base = (status, accountId) => ({status, accountId: accountId ?? null,
  kind: 'calculated', source: 'paper-dual-ledger-equity-history',
  points: 0, peakEquity: null, peakDate: null, currentEquity: null,
  currentDate: null, drawdownPct: null, maxDrawdownPct: null});

function sideRows(side) {
  if (!side || typeof side !== 'object' || Array.isArray(side)) return null;
  // batch86: equityHistory 与 history 双字段并存且不一致此前
  // 静默取前者,另一份冲突账被隐藏;双存须逐点一致。
  if (Array.isArray(side.equityHistory) && Array.isArray(side.history)) {
    const a = side.equityHistory, b = side.history;
    if (a.length !== b.length || a.some((r, i) =>
        r?.date !== b[i]?.date ||
        Math.round((r?.equity ?? NaN) * 100) !==
          Math.round((b[i]?.equity ?? NaN) * 100)))
      return 'conflict';
    return a;
  }
  const rows = Array.isArray(side.equityHistory) ? side.equityHistory
    : Array.isArray(side.history) ? side.history : null;
  return rows;
}
function validateRows(rows, today) {
  if (rows.length > 2000) return 'invalid';
  let prev = null;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r) ||
        !dateOk(r.date) || r.date > today ||
        (prev !== null && r.date <= prev) ||
        typeof r.equity !== 'number' || !Number.isFinite(r.equity) ||
        // batch77: 亚分净值四舍五入为 0 后回撤 NaN 仍报 ok。
        Math.round(r.equity * 100) <= 0 || r.equity > 1e12 ||
        payloadRejection(r) || simulatedMarker(r)) return 'invalid';
    prev = r.date;
  }
  return 'ok';
}

export function derivePaperPeakEquity(sideA, sideB, today) {
  const idA = sideA?.accountId ?? sideA?.account ?? null;
  const idB = sideB?.accountId ?? sideB?.account ?? null;
  if (!dateOk(today)) return base('invalid', idA);
  // batch77: 账户标识须字符串/数值;对象标识 String() 同为
  // [object Object] 此前可绕过串户核对。
  const idOk = v => (typeof v === 'string' && v.length > 0) ||
    (typeof v === 'number' && Number.isFinite(v));
  if ((idA != null && !idOk(idA)) || (idB != null && !idOk(idB)))
    return base('invalid', null);
  if (idA == null || idB == null) return base('missing', idA ?? idB);
  if (String(idA) !== String(idB)) return base('conflict', null);
  if (payloadRejection(sideA) || payloadRejection(sideB) ||
      simulatedMarker(sideA) || simulatedMarker(sideB))
    return base('invalid', idA);
  const rowsA = sideRows(sideA), rowsB = sideRows(sideB);
  if (rowsA === 'conflict' || rowsB === 'conflict')
    return base('conflict', idA);
  if (!rowsA || !rowsB || !rowsA.length || !rowsB.length)
    return base('missing', idA);
  if (validateRows(rowsA, today) !== 'ok' ||
      validateRows(rowsB, today) !== 'ok') return base('invalid', idA);
  // 日期集合必须完全一致: 单侧多日 = missing, 不补点不沿用
  if (rowsA.length !== rowsB.length ||
      rowsA.some((r, i) => r.date !== rowsB[i].date))
    return base('missing', idA);
  // 同日金额整数分不一致 = conflict, 停显全部净值指标
  for (let i = 0; i < rowsA.length; i++) {
    if (Math.round(rowsA[i].equity * 100) !== Math.round(rowsB[i].equity * 100))
      return base('conflict', idA);
  }
  let peakCents = -1, peakDate = null, maxDdPct = 0;
  for (const r of rowsA) {
    const cents = Math.round(r.equity * 100);
    if (cents > peakCents) { peakCents = cents; peakDate = r.date; }
    const dd = (cents / peakCents - 1) * 100;
    if (dd < maxDdPct) maxDdPct = dd;
  }
  const last = rowsA[rowsA.length - 1];
  const currentCents = Math.round(last.equity * 100);
  // 侧带当前净值时须与历史末点一致, 防陈旧末点冒充当前
  for (const side of [sideA, sideB]) {
    // batch86: currentEquity 别名字段此前不核,陈旧当前净值可藏。
    for (const v of [side.equity, side.currentEquity]) {
      if (v != null &&
          (typeof v !== 'number' || !Number.isFinite(v) ||
           Math.round(v * 100) !== currentCents))
        return base('conflict', idA);
    }
  }
  // batch77: 末点距 today 超 14 天标 stale(周末/长假容忍内),
  // 陈旧净值不以 current 名义进回撤判定;指标仍如实暴露。
  const ageDays = (Date.parse(today) - Date.parse(last.date)) / 86400000;
  const out = {...base(ageDays > 14 ? 'stale' : 'ok', idA),
    points: rowsA.length, ageDays,
    peakEquity: peakCents / 100, peakDate,
    currentEquity: currentCents / 100, currentDate: last.date,
    drawdownPct: (currentCents / peakCents - 1) * 100,
    maxDrawdownPct: maxDdPct};
  // status=stale 为合法状态而非载荷拒绝,判定真源会误杀,先放行再查。
  if (payloadRejection({...out, status: 'ok'})) return base('invalid', idA);
  return out;
}
