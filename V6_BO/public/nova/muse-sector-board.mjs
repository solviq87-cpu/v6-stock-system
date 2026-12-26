// 第二十六轮：新浪行业板块异动原生接核心链（API sol 骨架，判定真源修正）。
// 此前板块异动无真实来源（东财 push2 502、概念板块 404，均如实放弃）。
// 2026-12-19 隔离实测 newSinaHy.php：49 行业，字段 key,name,count,
// avgPrice,avgChange,changePct,volume,amountYuan,leaderKey,
// leaderChangePct,leaderPrice,leaderChange,leaderName；涨跌幅复算
// avgChange/(avgPrice-avgChange)*100 与回包差 <1e-13，领涨股复算
// 差 <0.001。回包无日期字段：date=null 如实标无时点，只作板块异动
// 证据进链，不升级裁决、不冒充当日数据。GBK 编码须 arrayBuffer 解码。
import {payloadRejection} from './muse-wiring-state.mjs';
const NUM = /^-?\d+(?:\.\d+)?$/;
const num = v => (typeof v === 'string' && NUM.test(v) && Number.isFinite(Number(v))) ? Number(v) : null;
const base = (status, extra = {}) => ({ status, boardCount: 0, up: 0, down: 0, flat: 0,
  top: null, bottom: null, kind: 'native', source: 'sina-industry', date: null, ...extra });

export function parseSinaIndustryBoards(text) {
  if (typeof text !== 'string' || !text.trim()) return base('missing');
  if (text.length > 1048576) return base('invalid'); // batch77 解析层体积上限
  const m = text.match(/=\s*(\{[\s\S]*\})\s*;?\s*$/);
  if (!m) return base('invalid');
  let raw;
  try { raw = JSON.parse(m[1]); } catch { return base('invalid'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base('invalid');
  if (payloadRejection(raw)) return base('invalid');
  const entries = Object.entries(raw);
  if (entries.length < 10) return base('missing');
  if (entries.length > 200) return base('invalid'); // 红方:超大回包上限
  const boards = [];
  const seenNames = new Set();
  for (const [outerKey, value] of entries) {
    if (typeof value !== 'string') return base('invalid');
    const f = value.split(',');
    if (f.length !== 13) return base('invalid');
    const [key, name, countT, avgT, avgChT, pctT, volT, amtT,
      leaderKey, leaderPctT, leaderPriceT, leaderChT, leaderName] = f;
    if (key !== outerKey || !name || !leaderName ||
        // batch86: 板块/领涨名巨型字符串此前原样进证据展示。
        name.length > 64 || leaderName.length > 64 ||
        !/^[1-9]\d*$/.test(countT) || !/^(sh|sz|bj)\d{6}$/.test(leaderKey))
      return base('invalid');
    const [avgPrice, avgChange, changePct, volume, amountYuan,
      leaderChangePct, leaderPrice, leaderChange] =
      [avgT, avgChT, pctT, volT, amtT, leaderPctT, leaderPriceT, leaderChT].map(num);
    // batch77: 板块均涨幅/领涨涨幅超出A股单日合理域(±35%含
    // 北交所30%+舍入)、量额零值矛盾、板块重名=拼包整组 invalid;
    // 此前复算自洽的 +500% 板块可报 ok 进异动证据。
    if (seenNames.has(name)) return base('invalid');
    seenNames.add(name);
    if ([avgPrice, avgChange, changePct, volume, amountYuan,
      leaderChangePct, leaderPrice, leaderChange].some(v => v === null) ||
      avgPrice <= 0 || avgPrice > 1e6 || leaderPrice <= 0 || leaderPrice > 1e6 ||
      volume < 0 || amountYuan < 0 ||
      // batch86: 量额均价天文数字(字段错位)此前复算自洽仍 ok;
      // 额/量须在均价千倍域内(股/手单位差异容忍)。
      (volume > 0 && amountYuan > 0 &&
        (amountYuan / volume < avgPrice / 1000 ||
         amountYuan / volume > avgPrice * 1000)) ||
      (volume > 0) !== (amountYuan > 0) ||
      Math.abs(changePct) > 35 || Math.abs(leaderChangePct) > 35 ||
      volume > 1e15 || amountYuan > 1e15 || Number(countT) > 10000 ||
      avgPrice - avgChange <= 0 || leaderPrice - leaderChange <= 0)
      return base('invalid');
    // 涨跌幅复算不一致整组 invalid，不静默挑行不改值
    if (Math.abs(avgChange / (avgPrice - avgChange) * 100 - changePct) > 0.01 ||
        Math.abs(leaderChange / (leaderPrice - leaderChange) * 100 - leaderChangePct) > 0.02)
      return base('invalid');
    boards.push({ key, name, count: Number(countT), changePct, amountYuan,
      leaderKey, leaderName, leaderChangePct });
  }
  const sorted = [...boards].sort((a, b) => b.changePct - a.changePct);
  return base('ok', { boardCount: boards.length,
    up: boards.filter(b => b.changePct > 0).length,
    down: boards.filter(b => b.changePct < 0).length,
    flat: boards.filter(b => b.changePct === 0).length,
    top: sorted[0], bottom: sorted[sorted.length - 1] });
}

export async function fetchSinaIndustryBoards(input = {}) {
  // batch94: null 入参此前解构 TypeError,降空如实 missing。
  const { fetchImpl } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (typeof fetchImpl !== 'function') return base('missing');
  try {
    const r = await fetchImpl('https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php',
      { method: 'GET', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!r || r.ok !== true || typeof r.arrayBuffer !== 'function') return base('missing');
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 1048576) return base('invalid'); // 红方:响应体上限,真实约6.5KB
    return parseSinaIndustryBoards(new TextDecoder('gbk').decode(buf));
  } catch { return base('missing'); }
}
